// Compress large, non-animated public image uploads without changing GIF behavior.
export const PUBLIC_IMAGE_OPTIMIZE_THRESHOLD_BYTES = 512 * 1024;
export const PUBLIC_IMAGE_MAX_DIMENSION = 2400;

export function shouldOptimizePublicImage(file) {
  return Boolean(
    file &&
    (file.type === "image/jpeg" || file.type === "image/png") &&
    Number(file.size) > PUBLIC_IMAGE_OPTIMIZE_THRESHOLD_BYTES
  );
}

async function isAnimatedPng(file) {
  if (file.type !== "image/png" || typeof file.slice !== "function") return false;
  try {
    // APNG's acTL chunk appears before image data; skip it to preserve animation.
    const prefix = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
    for (let i = 8; i + 4 <= prefix.length; i++) {
      if (prefix[i] === 0x61 && prefix[i + 1] === 0x63 &&
          prefix[i + 2] === 0x54 && prefix[i + 3] === 0x4c) return true;
    }
  } catch { /* If the header cannot be inspected, keep the original file. */ }
  return false;
}

export async function optimizePublicImage(file) {
  if (!shouldOptimizePublicImage(file)) return file;
  if (typeof createImageBitmap !== "function" || typeof File === "undefined") return file;
  if (typeof OffscreenCanvas === "undefined" && typeof document === "undefined") return file;
  if (await isAnimatedPng(file)) return file;

  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
    const maxDimension = Math.max(bitmap.width, bitmap.height);
    if (!maxDimension) return file;

    const scale = Math.min(1, PUBLIC_IMAGE_MAX_DIMENSION / maxDimension);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(width, height)
      : document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);

    let optimizedBlob;
    if (typeof canvas.convertToBlob === "function") {
      optimizedBlob = await canvas.convertToBlob({ type: "image/webp", quality: 0.84 });
    } else if (typeof canvas.toBlob === "function") {
      optimizedBlob = await new Promise((resolve) => {
        canvas.toBlob(resolve, "image/webp", 0.84);
      });
    }

    // Some browsers cannot encode WebP via canvas. Keep the original in that case.
    if (!optimizedBlob || optimizedBlob.type !== "image/webp") return file;
    if (optimizedBlob.size >= Number(file.size) * 0.9) return file;

    const originalName = String(file.name || "image").replace(/\\.[^.]+$/, "");
    return new File([optimizedBlob], originalName + ".webp", {
      type: "image/webp",
      lastModified: Number(file.lastModified) || Date.now(),
    });
  } catch {
    // Uploads must remain possible in browsers without a reliable image encoder.
    return file;
  } finally {
    bitmap?.close?.();
  }
}
