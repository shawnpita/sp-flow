// Local image conversion engine. Each WebAssembly codec is loaded only when selected.
const CODEC_URLS = Object.freeze({
  jpg: "https://esm.sh/@jsquash/jpeg@1.6.0?bundle",
  png: "https://esm.sh/@jsquash/png@3.1.1?bundle",
  webp: "https://esm.sh/@jsquash/webp@1.5.0?bundle",
  avif: "https://esm.sh/@jsquash/avif@2.1.1?bundle",
  jxl: "https://esm.sh/@jsquash/jxl@1.3.0?bundle",
  qoi: "https://esm.sh/@jsquash/qoi@1.1.0?bundle",
});
const MIME = Object.freeze({
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif",
  jxl: "image/jxl", tiff: "image/tiff", bmp: "image/bmp", gif: "image/gif",
  qoi: "image/qoi", ico: "image/x-icon",
});
const codecCache = new Map();

// Heavy compatibility decoder, loaded only when native/JSquash decoders cannot read
// a source. The Wasm runtime stays inside this Worker and user files never leave it.
let magickRuntimePromise = null;
async function getMagickRuntime() {
  if (!magickRuntimePromise) {
    magickRuntimePromise = (async () => {
      progress(18, "compatibility", "Loading broad ImageMagick WebAssembly decoder");
      const module = await import("https://esm.sh/@imagemagick/magick-wasm@0.0.47?bundle");
      await module.initializeImageMagick(
        new URL("https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.47/dist/x86/magick.wasm"),
      );
      return module;
    })().catch((error) => {
      magickRuntimePromise = null;
      throw new Error("The broad ImageMagick decoder could not initialize: " + (error?.message || error));
    });
  }
  return magickRuntimePromise;
}

async function decodeWithMagick(file) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    throw new Error("ImageMagick fallback requires ImageBitmap and OffscreenCanvas support in this browser.");
  }
  const { ImageMagick, MagickFormat } = await getMagickRuntime();
  progress(52, "compatibility", "Decoding this image with ImageMagick WebAssembly");
  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  const pngBytes = await ImageMagick.read(sourceBytes, async (image) =>
    image.write(MagickFormat.Png, (data) => new Uint8Array(data))
  );
  if (!pngBytes?.byteLength) throw new Error("ImageMagick could not produce a readable raster frame.");
  const bitmap = await createImageBitmap(new Blob([pngBytes], { type: "image/png" }));
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Could not create a pixel surface for the decoded image.");
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close?.();
  }
}


function progress(value, phase, label) {
  self.postMessage({ type: "progress", progress: value, phase, label });
}

async function loadCodec(format) {
  const url = CODEC_URLS[format];
  if (!url) throw new Error("No WebAssembly codec is registered for " + format.toUpperCase() + ".");
  if (!codecCache.has(format)) {
    codecCache.set(format, import(url).catch((error) => {
      codecCache.delete(format);
      throw new Error("Could not load the " + format.toUpperCase() + " WebAssembly codec from the public codec CDN: " + (error?.message || error));
    }));
  }
  return codecCache.get(format);
}

async function decodeWithUTIF(file) {
  const mod = await import("https://esm.sh/utif@3.1.0?bundle");
  const UTIF = mod.default || mod;
  const buffer = await file.arrayBuffer();
  const directories = UTIF.decode(buffer);
  if (!directories?.length) throw new Error("No readable image directory was found in the TIFF file.");
  UTIF.decodeImage(buffer, directories[0]);
  const ifd = directories[0];
  const rgba = UTIF.toRGBA8(ifd);
  if (!ifd.width || !ifd.height || !rgba?.length) throw new Error("The TIFF decoder returned an empty image.");
  return new ImageData(new Uint8ClampedArray(rgba), ifd.width, ifd.height);
}

async function decodeWithCodec(file, sourceFormat) {
  if (sourceFormat === "tiff" || sourceFormat === "tif") return decodeWithUTIF(file);
  const codecName = sourceFormat === "jpeg" || sourceFormat === "jpe" ? "jpg" : sourceFormat;
  const codec = await loadCodec(codecName);
  const decoded = await codec.decode(await file.arrayBuffer());
  if (!decoded?.data || !decoded.width || !decoded.height) throw new Error("The " + codecName.toUpperCase() + " decoder returned invalid image data.");
  return decoded instanceof ImageData
    ? decoded
    : new ImageData(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height);
}

async function decodeImage(file, sourceFormat) {
  let nativeError = null;
  if (typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined") {
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      if (!bitmap.width || !bitmap.height) throw new Error("The image has no pixel dimensions.");
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Could not create an image decoding canvas.");
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height);
    } catch (error) {
      nativeError = error;
    } finally {
      bitmap?.close?.();
    }
  }
  let codecError = null;
  try {
    if (!["heic", "heif", "psd", "tga", "dds", "exr", "hdr", "jp2", "j2k", "pcx", "sgi", "dng", "cr2", "cr3", "nef", "nrw", "arw", "orf", "raf", "rw2", "pef", "srw", "3fr", "iiq"].includes(sourceFormat)) {
      return await decodeWithCodec(file, sourceFormat);
    }
  } catch (error) {
    codecError = error;
  }
  try {
    return await decodeWithMagick(file);
  } catch (magickError) {
    const details = [
      nativeError ? "browser decoder: " + nativeError.message : "",
      codecError ? "dedicated decoder: " + codecError.message : "",
      "ImageMagick: " + magickError.message,
    ].filter(Boolean).join(" · ");
    throw new Error("This image could not be decoded by the available local engines (" + details + ").");
  }
}

function resizeImageData(source, maxDimension, scaleFactor = 1) {
  const factor = Math.max(1, Math.min(4, Number(scaleFactor) || 1));
  const scale = factor > 1
    ? factor
    : (maxDimension > 0 ? Math.min(1, maxDimension / Math.max(source.width, source.height)) : 1);
  if (scale === 1) return source;
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  if (typeof OffscreenCanvas !== "undefined") {
    const input = new OffscreenCanvas(source.width, source.height);
    const inputContext = input.getContext("2d");
    if (!inputContext) throw new Error("Could not prepare the image for resizing.");
    inputContext.putImageData(source, 0, 0);
    const output = new OffscreenCanvas(width, height);
    const outputContext = output.getContext("2d", { willReadFrequently: true });
    if (!outputContext) throw new Error("Could not create a resized image surface.");
    outputContext.imageSmoothingEnabled = true;
    outputContext.imageSmoothingQuality = "high";
    outputContext.drawImage(input, 0, 0, width, height);
    return outputContext.getImageData(0, 0, width, height);
  }
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(source.height - 1, Math.floor(y / scale));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(source.width - 1, Math.floor(x / scale));
      const from = (sy * source.width + sx) * 4;
      const to = (y * width + x) * 4;
      pixels[to] = source.data[from];
      pixels[to + 1] = source.data[from + 1];
      pixels[to + 2] = source.data[from + 2];
      pixels[to + 3] = source.data[from + 3];
    }
  }
  return new ImageData(pixels, width, height);
}

function flattenAlpha(imageData, background) {
  const data = new Uint8ClampedArray(imageData.data);
  const hex = /^#([0-9a-f]{6})$/i.exec(String(background || ""));
  const bg = hex
    ? [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)]
    : [255, 255, 255];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    if (alpha < 1) {
      data[i] = Math.round(data[i] * alpha + bg[0] * (1 - alpha));
      data[i + 1] = Math.round(data[i + 1] * alpha + bg[1] * (1 - alpha));
      data[i + 2] = Math.round(data[i + 2] * alpha + bg[2] * (1 - alpha));
      data[i + 3] = 255;
    }
  }
  return new ImageData(data, imageData.width, imageData.height);
}

function encodeBmp(imageData, background) {
  const width = imageData.width, height = imageData.height;
  const rowBytes = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowBytes * height;
  const buffer = new ArrayBuffer(54 + pixelBytes);
  const view = new DataView(buffer);
  view.setUint16(0, 0x4d42, true);
  view.setUint32(2, buffer.byteLength, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelBytes, true);
  const hex = /^#([0-9a-f]{6})$/i.exec(String(background || ""));
  const bg = hex
    ? [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)]
    : [255, 255, 255];
  const pixels = imageData.data;
  for (let y = 0; y < height; y++) {
    const outY = height - 1 - y;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = 54 + outY * rowBytes + x * 3;
      const alpha = pixels[from + 3] / 255;
      view.setUint8(to, Math.round(pixels[from + 2] * alpha + bg[2] * (1 - alpha)));
      view.setUint8(to + 1, Math.round(pixels[from + 1] * alpha + bg[1] * (1 - alpha)));
      view.setUint8(to + 2, Math.round(pixels[from] * alpha + bg[0] * (1 - alpha)));
    }
  }
  return new Uint8Array(buffer);
}

async function encodeImage(imageData, format, quality, background) {
  if (format === "bmp") return encodeBmp(imageData, background);
  if (format === "tiff") {
    const mod = await import("https://esm.sh/utif@3.1.0?bundle");
    const UTIF = mod.default || mod;
    return new Uint8Array(UTIF.encodeImage(imageData.data.buffer, imageData.width, imageData.height));
  }
  if (format === "gif") {
    const mod = await import("https://esm.sh/gifenc@1.0.3?bundle");
    const palette = mod.quantize(imageData.data, 256);
    const index = mod.applyPalette(imageData.data, palette);
    const gif = mod.GIFEncoder();
    gif.writeFrame(index, imageData.width, imageData.height, { palette, delay: 0 });
    gif.finish();
    return gif.bytes();
  }
  if (format === "ico") {
    const png = await encodeImage(imageData, "png", quality, background);
    const output = new Uint8Array(22 + png.byteLength);
    const view = new DataView(output.buffer);
    view.setUint16(0, 0, true);
    view.setUint16(2, 1, true);
    view.setUint16(4, 1, true);
    output[6] = imageData.width >= 256 ? 0 : imageData.width;
    output[7] = imageData.height >= 256 ? 0 : imageData.height;
    output[8] = 0;
    output[9] = 0;
    view.setUint16(10, 1, true);
    view.setUint16(12, 32, true);
    view.setUint32(14, png.byteLength, true);
    view.setUint32(18, 22, true);
    output.set(png, 22);
    return output;
  }

  const codec = await loadCodec(format);
  const options = format === "jpg" || format === "webp"
    ? { quality }
    : format === "avif"
      ? { quality, speed: 8 }
      : format === "jxl"
        ? { quality, effort: 5 }
        : {};
  const result = await codec.encode(format === "jpg" ? flattenAlpha(imageData, background) : imageData, options);
  return result instanceof Uint8Array ? result : new Uint8Array(result);
}

self.onmessage = async (event) => {
  const {
    file, format, quality = 90, maxDimension = 0, scaleFactor = 1, background = "#ffffff",
    sourceFormat = "", maxPixels = 40_000_000, maxBytes = 512 * 1024 * 1024,
  } = event.data || {};
  try {
    if (!file || !["jpg","png","webp","avif","jxl","tiff","bmp","gif","qoi","ico"].includes(format)) {
      throw new Error("A valid source file and output format are required.");
    }
    progress(8, "decode", "Decoding source image locally");
    const source = await decodeImage(file, sourceFormat || String(file.name || "").split(".").pop().toLowerCase());
    const sourceWidth = source.width, sourceHeight = source.height;
    const sourcePixels = sourceWidth * sourceHeight;
    if (!sourceWidth || !sourceHeight || sourcePixels > maxPixels) {
      throw new Error("This image exceeds the safe local limit of " + maxPixels.toLocaleString() + " pixels.");
    }
    progress(38, "resize", "Preparing " + sourceWidth + " × " + sourceHeight);
    const outputData = resizeImageData(source, Number(maxDimension) || 0, scaleFactor);
    if (outputData.width * outputData.height > maxPixels) {
      throw new Error("This upscale would exceed the 40-megapixel output safety limit. Choose 2× or use a smaller source image.");
    }
    progress(62, "encode", "Encoding " + format.toUpperCase() + " with local codecs");
    const bytes = await encodeImage(outputData, format, Math.max(1, Math.min(100, Number(quality) || 90)), background);
    if (!bytes?.byteLength) throw new Error("The image encoder returned an empty output.");
    if (bytes.byteLength > maxBytes) throw new Error("The converted image exceeds the 512 MB browser output limit.");
    const blob = new Blob([bytes], { type: MIME[format] });
    if (blob.size < 16) throw new Error("The encoded image is too small to be a valid output.");
    self.postMessage({
      type: "done",
      blob,
      width: outputData.width,
      height: outputData.height,
      sourceWidth,
      sourceHeight,
      note: Number(scaleFactor) > 1
        ? "Upscaled locally with high-quality browser resampling. This increases pixel dimensions but cannot recreate detail absent from the source; original EXIF and embedded metadata are not copied."
        : (/.(gif|webp|avif)$/i.test(file.name || "") ? "The source is exported as a still frame; animation metadata is not preserved." : "Image pixels were converted locally. Original EXIF and embedded metadata are not copied."),
    });
  } catch (error) {
    self.postMessage({ type: "error", error: String(error?.message || error) });
  }
};
