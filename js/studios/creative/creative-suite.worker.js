let cvPromise = null;
let cvLibrary = null;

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

  try {
    const cv = await loadOpenCV();
    const rgbaImage = new ImageData(image, width, height);
    const srcRgba = cv.matFromImageData(rgbaImage);
    const srcRgb = new cv.Mat();
    const maskMat = new cv.Mat(height, width, cv.CV_8UC1);
    const dstRgb = new cv.Mat();
    const dstRgba = new cv.Mat();
    try {
      maskMat.data.set(mask);
      cv.cvtColor(srcRgba, srcRgb, cv.COLOR_RGBA2RGB);
      const method = message.method === "ns" ? cv.INPAINT_NS : cv.INPAINT_TELEA;
      cv.inpaint(srcRgb, maskMat, dstRgb, Math.max(2, Math.min(12, Number(message.radius) || 4)), method);
      cv.cvtColor(dstRgb, dstRgba, cv.COLOR_RGB2RGBA);
      const result = new Uint8ClampedArray(dstRgba.data);
      for (let i = 0; i < width * height; i++) result[i * 4 + 3] = image[i * 4 + 3];
      return { image: result.buffer, engine: "OpenCV.js · Telea / Navier–Stokes" };
    } finally {
      srcRgba.delete();
      srcRgb.delete();
      maskMat.delete();
      dstRgb.delete();
      dstRgba.delete();
    }
  } catch (error) {
    if (message.allowFallback === false) throw error;
    const fallback = fallbackFill(image, maskBytes, width, height, Number(message.radius) || 4);
    return {
      image: fallback.buffer,
      engine: "basic edge-colour fallback",
      warning: "OpenCV was unavailable; the basic fallback is only suitable for small marks on simple backgrounds."
    };
  }
}

self.onmessage = async (event) => {
  const message = event.data || {};
  if (message.type === "ping") {
    self.postMessage({ type: "pong", id: message.id });
    return;
  }
  try {
    const result = await runInpaint(message);
    self.postMessage({ id: message.id, image: result.image, engine: result.engine, warning: result.warning || "" }, [result.image]);
  } catch (error) {
    self.postMessage({ id: message.id, error: error?.message || "Inpainting failed." });
  }
};
