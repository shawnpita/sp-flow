let cvPromise = null;
let cvLibrary = null;
let lamaSessionPromise = null;

const LAMA_MODEL_URL = "https://huggingface.co/othytenk/lama-int4-int8/resolve/b52ebb642126086fe3da1524a3b1d7629ae4c6a9/lama_int4_int8_r4.onnx";
const ORT_BASE_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const LAMA_SIZE = 512;
const LAMA_STEP = 448;

function loadOpenCV() {
  if (cvLibrary?.Mat) return Promise.resolve(cvLibrary);
  if (cvPromise) return cvPromise;
  cvPromise = new Promise((resolve, reject) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      if (value?.Mat) {
        settled = true;
        cvLibrary = value;
        resolve(value);
      }
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error || "OpenCV did not initialize.")));
    };
    const timeout = setTimeout(() => fail(new Error("OpenCV WebAssembly did not initialize in time.")), 90000);
    self.Module = {
      locateFile: (path) => "https://docs.opencv.org/4.13.0/" + path,
      onRuntimeInitialized: () => {
        clearTimeout(timeout);
        finish(self.cv || self.Module);
        if (!cvLibrary) fail(new Error("OpenCV loaded without its image-processing API."));
      },
      onAbort: (reason) => {
        clearTimeout(timeout);
        fail(new Error("OpenCV WebAssembly aborted: " + reason));
      }
    };
    try {
      importScripts("https://docs.opencv.org/4.13.0/opencv.js");
      const candidate = self.cv || self.Module;
      if (candidate?.Mat) {
        clearTimeout(timeout);
        finish(candidate);
      } else if (candidate && typeof candidate.then === "function") {
        candidate.then((value) => {
          clearTimeout(timeout);
          finish(value || candidate);
        }).catch((error) => {
          clearTimeout(timeout);
          fail(error);
        });
      }
    } catch (error) {
      clearTimeout(timeout);
      fail(error);
    }
  }).catch((error) => {
    cvPromise = null;
    throw error;
  });
  return cvPromise;
}

async function loadLamaSession() {
  if (lamaSessionPromise) return lamaSessionPromise;
  lamaSessionPromise = (async () => {
    if (!self.ort) {
      importScripts(ORT_BASE_URL + "ort.webgpu.min.js");
    }
    const ort = self.ort;
    if (!ort?.InferenceSession || !ort?.Tensor) {
      throw new Error("ONNX Runtime Web did not initialize.");
    }
    ort.env.wasm.wasmPaths = ORT_BASE_URL;
    const isolated = Boolean(self.crossOriginIsolated);
    const cores = Number(self.navigator?.hardwareConcurrency || 2);
    ort.env.wasm.numThreads = isolated ? Math.max(1, Math.min(4, cores)) : 1;
    const response = await fetch(LAMA_MODEL_URL, { mode: "cors", cache: "force-cache" });
    if (!response.ok) throw new Error("LaMa model download failed (" + response.status + ").");
    const modelBuffer = await response.arrayBuffer();
    if (modelBuffer.byteLength < 30000000) throw new Error("The LaMa model download was incomplete.");

    const extra = { session: { disable_quant_qdq: "1" } };
    if (self.navigator?.gpu) {
      try {
        const session = await ort.InferenceSession.create(modelBuffer, {
          executionProviders: ["webgpu"],
          extra
        });
        return { ort, session, provider: "WebGPU" };
      } catch (webgpuError) {
        // GPU support is device/browser dependent. Keep the local WASM path available.
      }
    }
    const session = await ort.InferenceSession.create(modelBuffer, {
      executionProviders: ["wasm"],
      extra
    });
    return { ort, session, provider: "WASM" };
  })().catch((error) => {
    lamaSessionPromise = null;
    throw error;
  });
  return lamaSessionPromise;
}

function makeAxisStarts(total) {
  if (total <= LAMA_SIZE) return [0];
  const starts = [];
  for (let start = 0; start < total; start += LAMA_STEP) {
    starts.push(start);
    if (start + LAMA_SIZE >= total) break;
  }
  return starts;
}

function buildLamaTiles(maskBytes, width, height, bounds) {
  const xs = makeAxisStarts(width);
  const ys = makeAxisStarts(height);
  const tiles = [];
  for (const y of ys) {
    for (const x of xs) {
      if (x > bounds.maxX || y > bounds.maxY || x + LAMA_SIZE <= bounds.minX || y + LAMA_SIZE <= bounds.minY) continue;
      let hasMask = false;
      const maxY = Math.min(height, y + LAMA_SIZE);
      const maxX = Math.min(width, x + LAMA_SIZE);
      for (let sy = y; sy < maxY && !hasMask; sy++) {
        const row = sy * width;
        for (let sx = x; sx < maxX; sx++) {
          if (maskBytes[(row + sx) * 4 + 3] > 0) {
            hasMask = true;
            break;
          }
        }
      }
      if (hasMask) tiles.push({ x, y });
    }
  }
  return tiles;
}

async function runLama(message, image, maskBytes, width, height, id) {
  const { ort, session, provider } = await loadLamaSession();
  const pixelCount = width * height;
  const outputImage = new Uint8ClampedArray(image);
  const bestWeights = new Uint8Array(pixelCount);
  const bounds = { minX: width, minY: height, maxX: 0, maxY: 0 };
  let maskCount = 0;
  for (let index = 0; index < pixelCount; index++) {
    if (maskBytes[index * 4 + 3] <= 0) continue;
    const x = index % width;
    const y = Math.floor(index / width);
    bounds.minX = Math.min(bounds.minX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.maxY = Math.max(bounds.maxY, y);
    maskCount++;
  }
  if (!maskCount) throw new Error("The selection mask is empty.");

  const tiles = buildLamaTiles(maskBytes, width, height, bounds);
  if (!tiles.length) throw new Error("No AI-fill tiles intersect the selected area.");
  const tilePixels = LAMA_SIZE * LAMA_SIZE;

  for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++) {
    const { x: tileX, y: tileY } = tiles[tileIndex];
    const imageTensorData = new Float32Array(tilePixels * 3);
    const maskTensorData = new Float32Array(tilePixels);
    for (let tileYpx = 0; tileYpx < LAMA_SIZE; tileYpx++) {
      const sourceY = Math.min(height - 1, tileY + tileYpx);
      const tileRow = tileYpx * LAMA_SIZE;
      const sourceRow = sourceY * width;
      for (let tileXpx = 0; tileXpx < LAMA_SIZE; tileXpx++) {
        const sourceX = Math.min(width - 1, tileX + tileXpx);
        const tileIndexPx = tileRow + tileXpx;
        const sourceIndex = (sourceRow + sourceX) * 4;
        imageTensorData[tileIndexPx] = image[sourceIndex] / 255;
        imageTensorData[tilePixels + tileIndexPx] = image[sourceIndex + 1] / 255;
        imageTensorData[tilePixels * 2 + tileIndexPx] = image[sourceIndex + 2] / 255;
        if (tileX + tileXpx < width && tileY + tileYpx < height && maskBytes[sourceIndex + 3] > 0) {
          maskTensorData[tileIndexPx] = 1;
        }
      }
    }

    const result = await session.run({
      image: new ort.Tensor("float32", imageTensorData, [1, 3, LAMA_SIZE, LAMA_SIZE]),
      mask: new ort.Tensor("float32", maskTensorData, [1, 1, LAMA_SIZE, LAMA_SIZE])
    });
    const output = result.output || result[session.outputNames?.[0] || "output"];
    if (!output?.data || output.data.length !== tilePixels * 3) throw new Error("LaMa returned an unexpected output tensor.");
    const predicted = output.data;

    for (let tileYpx = 0; tileYpx < LAMA_SIZE && tileY + tileYpx < height; tileYpx++) {
      const sourceY = tileY + tileYpx;
      for (let tileXpx = 0; tileXpx < LAMA_SIZE && tileX + tileXpx < width; tileXpx++) {
        const sourceX = tileX + tileXpx;
        const pixel = sourceY * width + sourceX;
        const sourceIndex = pixel * 4;
        if (maskBytes[sourceIndex + 3] <= 0) continue;
        // Prefer the result from the tile whose prediction is furthest from its edge.
        let weight = 255;
        if (tileX > 0) weight = Math.min(weight, Math.round(Math.min(1, tileXpx / 64) * 255));
        if (tileX + LAMA_SIZE < width) weight = Math.min(weight, Math.round(Math.min(1, (LAMA_SIZE - 1 - tileXpx) / 64) * 255));
        if (tileY > 0) weight = Math.min(weight, Math.round(Math.min(1, tileYpx / 64) * 255));
        if (tileY + LAMA_SIZE < height) weight = Math.min(weight, Math.round(Math.min(1, (LAMA_SIZE - 1 - tileYpx) / 64) * 255));
        weight = Math.max(1, weight);
        if (weight <= bestWeights[pixel]) continue;
        bestWeights[pixel] = weight;
        const tilePixel = tileYpx * LAMA_SIZE + tileXpx;
        outputImage[sourceIndex] = Math.max(0, Math.min(255, Math.round(predicted[tilePixel])));
        outputImage[sourceIndex + 1] = Math.max(0, Math.min(255, Math.round(predicted[tilePixels + tilePixel])));
        outputImage[sourceIndex + 2] = Math.max(0, Math.min(255, Math.round(predicted[tilePixels * 2 + tilePixel])));
      }
    }

    self.postMessage({
      id,
      progress: Math.round(((tileIndex + 1) / tiles.length) * 100),
      label: "AI fill · tile " + (tileIndex + 1) + " of " + tiles.length + " · " + provider
    });
  }

  return {
    image: outputImage.buffer,
    engine: "LaMa AI inpainting · " + provider,
    warning: ""
  };
}

function fallbackFill(image, mask, width, height, radius) {
  const output = new Uint8ClampedArray(image);
  const marked = new Uint8Array(width * height);
  let hasMask = false;
  for (let i = 0; i < marked.length; i++) {
    marked[i] = mask[i * 4 + 3] > 8 ? 1 : 0;
    if (marked[i]) hasMask = true;
  }
  if (!hasMask) throw new Error("The selection mask is empty.");
  const r = Math.max(4, Math.min(30, Math.round(radius * 2)));
  const directions = [[-r, 0], [r, 0], [0, -r], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (!marked[index]) continue;
      let red = 0, green = 0, blue = 0, alpha = 0, samples = 0;
      for (const direction of directions) {
        let sx = x + direction[0], sy = y + direction[1];
        while (sx >= 0 && sy >= 0 && sx < width && sy < height && marked[sy * width + sx]) {
          sx += Math.sign(direction[0]);
          sy += Math.sign(direction[1]);
        }
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
        const si = (sy * width + sx) * 4;
        red += image[si]; green += image[si + 1]; blue += image[si + 2]; alpha += image[si + 3]; samples++;
      }
      if (samples) {
        const di = index * 4;
        output[di] = red / samples;
        output[di + 1] = green / samples;
        output[di + 2] = blue / samples;
        output[di + 3] = alpha / samples;
      }
    }
  }
  return output;
}

async function runOpenCV(message, image, mask, width, height) {
  const cv = await loadOpenCV();
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (mask[row + x] <= 8) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX || maxY < minY) throw new Error("The selection mask is empty.");
  // OpenCV only needs local context around the hole. Restricting it to the padded mask
  // avoids converting and processing an entire 8–16 MP photo for a small object.
  const pad = Math.max(24, Math.ceil((Number(message.radius) || 4) * 6));
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width, maxX + pad + 1);
  const y1 = Math.min(height, maxY + pad + 1);
  const roiWidth = Math.max(1, x1 - x0);
  const roiHeight = Math.max(1, y1 - y0);
  const roiImage = new Uint8ClampedArray(roiWidth * roiHeight * 4);
  const roiMask = new Uint8Array(roiWidth * roiHeight);
  for (let y = 0; y < roiHeight; y++) {
    const sourceStart = ((y0 + y) * width + x0) * 4;
    const targetStart = y * roiWidth * 4;
    roiImage.set(image.subarray(sourceStart, sourceStart + roiWidth * 4), targetStart);
    roiMask.set(mask.subarray((y0 + y) * width + x0, (y0 + y) * width + x1), y * roiWidth);
  }

  const srcRgba = cv.matFromImageData(new ImageData(roiImage, roiWidth, roiHeight));
  const srcRgb = new cv.Mat();
  const maskMat = new cv.Mat(roiHeight, roiWidth, cv.CV_8UC1);
  const dstRgb = new cv.Mat();
  const dstRgba = new cv.Mat();
  try {
    maskMat.data.set(roiMask);
    cv.cvtColor(srcRgba, srcRgb, cv.COLOR_RGBA2RGB);
    const method = message.method === "ns" ? cv.INPAINT_NS : cv.INPAINT_TELEA;
    cv.inpaint(srcRgb, maskMat, dstRgb, Math.max(2, Math.min(12, Number(message.radius) || 4)), method);
    cv.cvtColor(dstRgb, dstRgba, cv.COLOR_RGB2RGBA);
    const output = new Uint8ClampedArray(image);
    for (let y = 0; y < roiHeight; y++) {
      for (let x = 0; x < roiWidth; x++) {
        const local = y * roiWidth + x;
        if (roiMask[local] <= 8) continue;
        const sourcePixel = ((y0 + y) * width + x0 + x) * 4;
        const localPixel = local * 4;
        output[sourcePixel] = dstRgba.data[localPixel];
        output[sourcePixel + 1] = dstRgba.data[localPixel + 1];
        output[sourcePixel + 2] = dstRgba.data[localPixel + 2];
        output[sourcePixel + 3] = image[sourcePixel + 3];
      }
    }
    return {
      image: output.buffer,
      engine: "OpenCV.js ROI · " + (message.method === "ns" ? "Navier–Stokes" : "Telea"),
      warning: ""
    };
  } finally {
    srcRgba.delete();
    srcRgb.delete();
    maskMat.delete();
    dstRgb.delete();
    dstRgba.delete();
  }
}

function dilateBinaryMask(mask,width,height,radius) {
  const r=Math.max(0,Math.min(14,Math.round(radius||0)));
  if(!r)return mask;
  const horizontal=new Uint8Array(mask.length);
  const output=new Uint8Array(mask.length);
  for(let y=0;y<height;y++){
    const row=y*width;let count=0;
    for(let x=0;x<=Math.min(r,width-1);x++)if(mask[row+x])count++;
    for(let x=0;x<width;x++){
      horizontal[row+x]=count?255:0;
      const remove=x-r,add=x+r+1;
      if(remove>=0&&mask[row+remove])count--;
      if(add<width&&mask[row+add])count++;
    }
  }
  for(let x=0;x<width;x++){
    let count=0;
    for(let y=0;y<=Math.min(r,height-1);y++)if(horizontal[y*width+x])count++;
    for(let y=0;y<height;y++){
      output[y*width+x]=count?255:0;
      const remove=y-r,add=y+r+1;
      if(remove>=0&&horizontal[remove*width+x])count--;
      if(add<height&&horizontal[add*width+x])count++;
    }
  }
  return output;
}

async function runInpaint(message) {
  const width = Number(message.width), height = Number(message.height);
  if (!width || !height || width * height > 18000000) throw new Error("Image exceeds the inpainting memory limit.");
  const image = new Uint8ClampedArray(message.image);
  const maskBytes = new Uint8ClampedArray(message.mask);
  if (image.length !== width * height * 4 || maskBytes.length !== width * height * 4) throw new Error("Image and mask dimensions do not match.");
  const mask = new Uint8Array(width * height);
  let maskCount = 0;
  for (let i = 0; i < mask.length; i++) {
    if (maskBytes[i * 4 + 3] > 8) {
      mask[i] = 255;
      maskCount++;
    }
  }
  if (!maskCount) throw new Error("Paint or select the area to remove first.");

  // Expand the inpainting region a few source pixels so the original object's edge fringe
  // is removed too. A separable binary dilation keeps this close to O(width × height).
  const edgeRadius = Math.max(1,Math.min(12,Math.round(message.edgeExpand || 4)));
  const expandedMask = dilateBinaryMask(mask,width,height,edgeRadius);
  const expandedMaskBytes = new Uint8ClampedArray(image.length);
  for(let index=0;index<expandedMask.length;index++){
    if(expandedMask[index]){
      const offset=index*4;
      expandedMaskBytes[offset]=255;expandedMaskBytes[offset+1]=255;expandedMaskBytes[offset+2]=255;expandedMaskBytes[offset+3]=255;
    }
  }
  const mayUseBasicFallback = maskCount <= Math.max(400,Math.floor(width*height*0.00015));
  const lowDetailFallbackError = () => new Error("High-quality AI fill and OpenCV were unavailable. A low-detail fallback was skipped because this removal area is too large to fill cleanly. Download the LaMa AI Fill resource and retry.");

  if (message.method === "lama") {
    try {
      return await runLama(message,image,expandedMaskBytes,width,height,message.id);
    } catch (lamaError) {
      try {
        const result=await runOpenCV(Object.assign({},message,{method:"telea"}),image,expandedMask,width,height);
        result.warning="LaMa could not run ("+(lamaError?.message||"model unavailable")+"); OpenCV Telea was used. The expanded edge mask was applied.";
        return result;
      } catch (cvError) {
        if(!mayUseBasicFallback)throw lowDetailFallbackError();
        const fallback=fallbackFill(image,expandedMaskBytes,width,height,Number(message.radius)||4);
        return {image:fallback.buffer,engine:"basic edge-colour fallback",warning:"LaMa and OpenCV were unavailable. The basic fallback is only suitable for very small marks on simple backgrounds."};
      }
    }
  }

  try {
    return await runOpenCV(message,image,expandedMask,width,height);
  } catch (error) {
    if(message.allowFallback===false||!mayUseBasicFallback)throw lowDetailFallbackError();
    const fallback=fallbackFill(image,expandedMaskBytes,width,height,Number(message.radius)||4);
    return {image:fallback.buffer,engine:"basic edge-colour fallback",warning:"OpenCV was unavailable; the basic fallback is only suitable for very small marks on simple backgrounds."};
  }
}

self.onmessage = async (event) => {
  const message = event.data || {};
  if (message.type === "ping") {
    self.postMessage({ type: "pong", id: message.id });
    return;
  }
  if (message.type === "preload-lama") {
    try {
      const session = await loadLamaSession();
      self.postMessage({ id: message.id, preloaded: true, provider: session.provider });
    } catch (error) {
      self.postMessage({ id: message.id, error: error?.message || "Could not preload the AI fill model." });
    }
    return;
  }
  try {
    const result = await runInpaint(message);
    self.postMessage({ id: message.id, image: result.image, engine: result.engine, warning: result.warning || "" }, [result.image]);
  } catch (error) {
    self.postMessage({ id: message.id, error: error?.message || "Inpainting failed." });
  }
};
