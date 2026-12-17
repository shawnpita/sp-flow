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

export async function optimizePublicImage(file) {
  if (!shouldOptimizePublicImage(file)) return file;
  if (typeof createImageBitmap !== "function" || typeof File === "undefined") return file;
  if (typeof OffscreenCanvas === "undefined" && typeof document === "undefined") return file;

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
    } else {
      optimizedBlob = await new Promise((resolve) => {
        canvas.toBlob(resolve, "image/webp", 0.84);
      });
    }

    // Some browsers cannot encode WebP via canvas. Keep the original in that case.
    if (!optimizedBlob || optimizedBlob.type !== "image/webp") return file;
    if (optimizedBlob.size >= Number(file.size) * 0.9) return file;

    const originalName = String(file.name || "image").replace(/\.[^.]+$/, "");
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
