// Off-main-thread image decoder and Canvas encoder for Converter.
self.onmessage = async (event) => {
  const { file, format, mime, quality, maxDimension, background, maxPixels, maxBytes } = event.data || {};
  let bitmap = null;
  try {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
      throw new Error("This browser does not support image conversion in a background worker.");
    }
    self.postMessage({ type: "progress", progress: 10, phase: "decode", label: "Decoding image in a Worker" });
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const sourcePixels = bitmap.width * bitmap.height;
    if (!bitmap.width || !bitmap.height || sourcePixels > maxPixels) {
      throw new Error("Image dimensions are too large for safe browser conversion.");
    }
    const scale = maxDimension > 0 ? Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height)) : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    self.postMessage({ type: "progress", progress: 35, phase: "render", label: "Preparing " + width + " × " + height });
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { alpha: format !== "jpg" && format !== "jpeg" });
    if (!context) throw new Error("The browser could not create an image canvas.");
    if (format === "jpg" || format === "jpeg") {
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(bitmap, 0, 0, width, height);
    self.postMessage({ type: "progress", progress: 70, phase: "encode", label: "Encoding " + format.toUpperCase() });
    const blob = await canvas.convertToBlob({ type: mime, quality: Math.max(0.1, Math.min(1, Number(quality) || 0.9)) });
    if (blob.type !== mime) throw new Error(format.toUpperCase() + " encoding is not supported by this browser. Choose another output format.");
    if (blob.size > maxBytes) throw new Error("The converted image is too large to keep in browser memory.");
    self.postMessage({
      type: "done",
      blob,
      width,
      height,
      sourceWidth: bitmap.width,
      sourceHeight: bitmap.height,
      note: /\.(gif|webp)$/i.test(file.name || "")
        ? "Animation and embedded metadata are not retained; this export contains a still frame."
        : "Canvas export does not retain EXIF or other embedded metadata.",
    });
  } catch (error) {
    self.postMessage({ type: "error", error: String(error?.message || error) });
  } finally {
    bitmap?.close?.();
  }
};
