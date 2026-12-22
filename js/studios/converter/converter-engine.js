// Local-first Converter engine. User media stays in the browser; FFmpeg runtime assets are fetched lazily.
import { convertWithFFmpeg, getSupportedFFmpegFormats, terminateFFmpegRuntime } from "./ffmpeg-runtime.js";
const IMAGE_OUTPUT_PROFILES = Object.freeze({
  jpg: { mime: "image/jpeg", label: "JPG · JPEG" },
  png: { mime: "image/png", label: "PNG" },
  webp: { mime: "image/webp", label: "WebP" },
  avif: { mime: "image/avif", label: "AVIF" },
  jxl: { mime: "image/jxl", label: "JPEG XL" },
  tiff: { mime: "image/tiff", label: "TIFF" },
  bmp: { mime: "image/bmp", label: "BMP" },
  gif: { mime: "image/gif", label: "GIF · single frame" },
  qoi: { mime: "image/qoi", label: "QOI" },
  ico: { mime: "image/x-icon", label: "ICO · PNG-backed" },
});
const AUDIO_EXTENSIONS = new Set(["wav", "mp3", "m4a", "m4b", "m4p", "aac", "ogg", "oga", "opus", "flac", "weba", "wma", "aif", "aiff", "aifc", "alac", "ac3", "amr", "ape", "mka", "caf", "au", "wv", "3ga", "ra", "ram", "voc", "mpc", "tak"]);
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "jfif", "jif", "webp", "avif", "heic", "heif", "jxl", "gif", "bmp", "tif", "tiff", "qoi", "ico", "icns", "svg", "psd", "psb", "tga", "targa", "dds", "exr", "hdr", "jp2", "j2k", "j2c", "pcx", "sgi", "ppm", "pgm", "pbm", "pnm", "pam", "xcf", "dng", "cr2", "cr3", "nef", "nrw", "arw", "orf", "raf", "rw2", "pef", "srw", "3fr", "iiq"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "webm", "mkv", "avi", "m4v", "ogv", "ogm", "3gp", "3g2", "flv", "f4v", "wmv", "asf", "rm", "rmvb", "vob", "mpg", "mpeg", "mpe", "m1v", "m2v", "m2p", "m2t", "ts", "mts", "m2ts", "mxf", "dv", "nut"]);

export const CONVERTER_LIMITS = Object.freeze({
  maxInputBytes: 120 * 1024 * 1024,
  maxVideoInputBytes: 180 * 1024 * 1024,
  maxImagePixels: 40_000_000,
  maxOutputBytes: 512 * 1024 * 1024,
  maxAudioOutputBytes: 96 * 1024 * 1024,
});

export function getFileExtension(name = "") {
  const match = String(name).toLowerCase().match(/\.([a-z0-9]{1,10})$/);
  return match ? match[1] : "";
}

const OUTPUT_FORMAT_ALIASES = Object.freeze({
  image: Object.freeze({ jpeg: "jpg", jpe: "jpg", tif: "tiff" }),
  audio: Object.freeze({ oga: "ogg" }),
  video: Object.freeze({ m4v: "mp4" }),
});

export function getAlternativeOutputFormats(kind, inputFormat, formats = []) {
  const aliases = OUTPUT_FORMAT_ALIASES[kind] || {};
  const normalize = (format) => {
    const value = String(format || "").toLowerCase().replace(/^\./, "");
    return aliases[value] || value;
  };
  const source = normalize(inputFormat);
  return (Array.isArray(formats) ? formats : []).filter((entry) => {
    if (!entry?.value) return false;
    return normalize(entry.value) !== source;
  });
}

function matchesBytes(bytes, offset, expected) {
  return expected.every((value, index) => bytes[offset + index] === value);
}

export async function sniffMediaFormat(file) {
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (matchesBytes(head, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: "image", format: "png" };
  if (matchesBytes(head, 0, [0xff, 0xd8, 0xff])) return { kind: "image", format: "jpg" };
  if (String.fromCharCode(...head.slice(0, 6)) === "GIF87a" || String.fromCharCode(...head.slice(0, 6)) === "GIF89a") return { kind: "image", format: "gif" };
  if (String.fromCharCode(...head.slice(0, 4)) === "RIFF" && String.fromCharCode(...head.slice(8, 12)) === "WEBP") return { kind: "image", format: "webp" };
  if (String.fromCharCode(...head.slice(0, 2)) === "BM") return { kind: "image", format: "bmp" };
  if (matchesBytes(head, 0, [0x49, 0x49, 0x2a, 0x00]) || matchesBytes(head, 0, [0x4d, 0x4d, 0x00, 0x2a])) {
    const extHint = getFileExtension(file.name);
    const rawFormats = new Set(["dng", "cr2", "cr3", "nef", "nrw", "arw", "orf", "pef", "rw2", "srw", "3fr", "iiq"]);
    return { kind: "image", format: rawFormats.has(extHint) ? extHint : "tiff" };
  }
  if (String.fromCharCode(...head.slice(0, 4)) === "8BPS") return { kind: "image", format: "psd" };
  if (String.fromCharCode(...head.slice(0, 4)) === "qoif") return { kind: "image", format: "qoi" };
  if (matchesBytes(head, 0, [0x00, 0x00, 0x01, 0x00])) return { kind: "image", format: "ico" };
  if (matchesBytes(head, 0, [0x76, 0x2f, 0x31, 0x01])) return { kind: "image", format: "exr" };
  if (matchesBytes(head, 0, [0xff, 0x0a])) return { kind: "image", format: "jxl" };

  if (String.fromCharCode(...head.slice(0, 4)) === "fLaC") return { kind: "audio", format: "flac" };
  if (String.fromCharCode(...head.slice(0, 4)) === "OggS") {
    const extHint = getFileExtension(file.name);
    if (extHint === "ogv") return { kind: "video", format: "ogv" };
    return { kind: "audio", format: extHint === "opus" ? "opus" : "ogg" };
  }
  if (String.fromCharCode(...head.slice(0, 4)) === "RIFF" && String.fromCharCode(...head.slice(8, 12)) === "WAVE") return { kind: "audio", format: "wav" };
  if (head[0] === 0xff && (head[1] === 0xf1 || head[1] === 0xf9)) return { kind: "audio", format: "aac" };
  if (String.fromCharCode(...head.slice(0, 3)) === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return { kind: "audio", format: "mp3" };

  if (matchesBytes(head, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    const extHint = getFileExtension(file.name);
    return AUDIO_EXTENSIONS.has(extHint)
      ? { kind: "audio", format: extHint }
      : { kind: "video", format: extHint || "webm" };
  }
  if (String.fromCharCode(...head.slice(4, 8)) === "ftyp") {
    const brand = String.fromCharCode(...head.slice(8, 12)).toLowerCase();
    if (brand.includes("avif") || brand.includes("avis")) return { kind: "image", format: "avif" };
    if (brand.includes("jxl")) return { kind: "image", format: "jxl" };
    const extHint = getFileExtension(file.name);
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand) || ["heic", "heif"].includes(extHint)) {
      return { kind: "image", format: extHint || (brand.startsWith("heic") ? "heic" : "heif") };
    }
    if (AUDIO_EXTENSIONS.has(extHint) || ["m4a ", "m4b ", "f4a ", "f4b ", "mp4a"].includes(brand)) return { kind: "audio", format: extHint || "m4a" };
    if (brand === "qt  " || extHint === "m4v") return { kind: "video", format: extHint || "mov" };
    return { kind: "video", format: extHint || "mp4" };
  }

  const ext = getFileExtension(file.name);
  if (IMAGE_EXTENSIONS.has(ext)) return { kind: "image", format: ext };
  if (AUDIO_EXTENSIONS.has(ext)) return { kind: "audio", format: ext };
  if (VIDEO_EXTENSIONS.has(ext)) return { kind: "video", format: ext };
  const type = String(file.type || "").toLowerCase();
  if (type.startsWith("image/")) return { kind: "image", format: type.slice(6) };
  if (type.startsWith("audio/")) return { kind: "audio", format: type.slice(6) };
  if (type.startsWith("video/")) return { kind: "video", format: type.slice(6) };
  return { kind: "unknown", format: "" };
}

export async function detectMediaFile(file) {
  if (!file || typeof file.slice !== "function") throw new Error("Choose a valid file first.");
  const detected = await sniffMediaFormat(file);
  if (detected.kind === "unknown") throw new Error("The file format could not be identified safely.");
  const maxBytes = detected.kind === "video" ? CONVERTER_LIMITS.maxVideoInputBytes : CONVERTER_LIMITS.maxInputBytes;
  if (file.size > maxBytes) {
    const limitLabel = detected.kind === "video" ? "180 MB video" : "120 MB image/audio";
    throw new Error("This browser-first Converter currently accepts files up to " + limitLabel + " per file.");
  }
  const ext = getFileExtension(file.name);
  const isKnownExt = IMAGE_EXTENSIONS.has(ext) || AUDIO_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext);
  if (ext && isKnownExt) {
    const extKind = IMAGE_EXTENSIONS.has(ext) ? "image" : AUDIO_EXTENSIONS.has(ext) ? "audio" : "video";
    const aliases = { jpeg: "jpg", jpe: "jpg", tif: "tiff", oga: "ogg", dng: "dng", cr2: "cr2", cr3: "cr3", nef: "nef", nrw: "nrw", arw: "arw", orf: "orf", pef: "pef", rw2: "rw2", srw: "srw", "3fr": "3fr", iiq: "iiq" };
    const expectedFormat = aliases[ext] || ext;
    if (detected.kind !== extKind || (detected.format && detected.format !== expectedFormat)) {
      throw new Error("The file contents do not match its ." + ext + " extension.");
    }
  }
  return detected;
}

function abortError() {
  return new DOMException("Conversion cancelled.", "AbortError");
}

function assertNotAborted(signal) {
  if (signal?.aborted) throw abortError();
}

function canvasToBlob(canvas, type, quality) {
  if (typeof canvas.convertToBlob === "function") return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not encode this image.")), type, quality);
  });
}

export async function getSupportedImageOutputFormats() {
  // Dedicated local codecs, rather than the browser's Canvas encoder list,
  // determine the image targets offered by Converter.
  return Object.entries(IMAGE_OUTPUT_PROFILES).map(([value, profile]) => ({
    value,
    label: profile.label,
    mime: profile.mime,
  }));
}

function runImageWorker(file, {
  format, quality, maxDimension, scaleFactor = 1, background, upscaleMode = "resample", sourceFormat, signal, onProgress,
  workerPath = "./image-wasm.worker.js",
}) {
  const worker = new Worker(new URL(workerPath, import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const onAbort = () => finish(reject, abortError());
    signal?.addEventListener("abort", onAbort, { once: true });
    worker.onerror = (event) => finish(reject, new Error(event.message || "Image codec Worker failed to start."));
    worker.onmessage = (event) => {
      const message = event.data || {};
      if (message.type === "progress") {
        onProgress({ phase: message.phase, progress: message.progress, label: message.label });
      } else if (message.type === "error") {
        finish(reject, new Error(message.error || "Image conversion failed."));
      } else if (message.type === "done") {
        finish(resolve, message);
      }
    };
    try {
      worker.postMessage({
        file,
        format,
        quality,
        maxDimension,
        scaleFactor,
        background,
        upscaleMode,
        sourceFormat,
        maxPixels: CONVERTER_LIMITS.maxImagePixels,
        maxBytes: CONVERTER_LIMITS.maxOutputBytes,
      });
    } catch (error) {
      finish(reject, error);
    }
  });
}

async function convertImageWithNativeFallback(file, {
  format, mime, quality, maxDimension, scaleFactor = 1, background, signal, onProgress,
}) {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new Error("This browser does not provide the native image decoder and canvas fallback.");
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    assertNotAborted(signal);
    const sourcePixels = bitmap.width * bitmap.height;
    if (!bitmap.width || !bitmap.height || sourcePixels > 20_000_000) {
      throw new Error("The lightweight browser fallback is limited to 20 megapixels. Try the local codec engine on a supported browser.");
    }
    const factor = Math.max(1, Math.min(4, Number(scaleFactor) || 1));
    const scale = factor > 1 ? factor : (maxDimension > 0 ? Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height)) : 1);
    if (Math.round(bitmap.width * scale) * Math.round(bitmap.height * scale) > CONVERTER_LIMITS.maxImagePixels) {
      throw new Error("This upscale would exceed the 40-megapixel output safety limit. Choose 2× or use a smaller source image.");
    }
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: format !== "jpg" });
    if (!context) throw new Error("The browser could not create an image canvas.");
    if (format === "jpg") {
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(bitmap, 0, 0, width, height);
    assertNotAborted(signal);
    onProgress({ phase: "encode", progress: 72, label: "Encoding with the browser fallback" });
    const blob = await canvasToBlob(canvas, mime, Math.max(0.1, Math.min(1, Number(quality) || 0.9)));
    assertNotAborted(signal);
    if (blob.type !== mime) throw new Error(format.toUpperCase() + " encoding is not available in this browser.");
    if (blob.size > CONVERTER_LIMITS.maxOutputBytes) throw new Error("The converted image exceeds the 512 MB browser output limit.");
    return {
      blob,
      width,
      height,
      sourceWidth: bitmap.width,
      sourceHeight: bitmap.height,
      note: "Converted locally with the browser fallback. EXIF and embedded metadata are not copied.",
    };
  } finally {
    bitmap.close?.();
  }
}

export async function convertImageFile(file, {
  format = "webp",
  quality = 0.9,
  maxDimension = 0,
  scaleFactor = 1,
  upscaleMode = "resample",
  background = "#ffffff",
  sourceFormat = "",
  signal,
  onProgress = () => {},
} = {}) {
  const target = String(format || "").toLowerCase();
  const profile = IMAGE_OUTPUT_PROFILES[target];
  if (!profile) throw new Error("Choose one of the listed image output formats.");
  assertNotAborted(signal);
  const outputName = String(file.name || "image").replace(/\.[^.]+$/, "") + "." + target;
  const qualityPercent = Number(quality) <= 1
    ? Math.round(Number(quality) * 100)
    : Math.round(Number(quality) || 90);
  onProgress({ phase: "prepare", progress: 4, label: "Preparing the local image codec" });

  try {
    const result = await runImageWorker(file, {
      format: target,
      quality: qualityPercent,
      maxDimension,
      scaleFactor,
      background,
      upscaleMode,
      sourceFormat,
      signal,
      onProgress,
    });
    assertNotAborted(signal);
    return {
      file: new File([result.blob], outputName, { type: profile.mime, lastModified: Date.now() }),
      width: result.width,
      height: result.height,
      sourceWidth: result.sourceWidth,
      sourceHeight: result.sourceHeight,
      note: result.note || "Converted locally using a dedicated WebAssembly image codec.",
    };
  } catch (codecError) {
    if (signal?.aborted || codecError?.name === "AbortError") throw codecError;
    if (!["jpg", "png", "webp", "avif"].includes(target)) {
      throw new Error("Local " + target.toUpperCase() + " conversion failed: " + (codecError?.message || "image codec unavailable."));
    }
    try {
      const fallback = await convertImageWithNativeFallback(file, {
        format: target,
        mime: profile.mime,
        quality: qualityPercent / 100,
        maxDimension,
        scaleFactor,
        background,
        signal,
        onProgress,
      });
      return {
        file: new File([fallback.blob], outputName, { type: profile.mime, lastModified: Date.now() }),
        width: fallback.width,
        height: fallback.height,
        sourceWidth: fallback.sourceWidth,
        sourceHeight: fallback.sourceHeight,
        note: fallback.note,
      };
    } catch (fallbackError) {
      throw new Error(
        "Image conversion failed in the local codec (" + (codecError?.message || "unknown codec error") +
        ") and browser fallback (" + (fallbackError?.message || "unknown browser error") + ")."
      );
    }
  }
}

async function encodeWavInWorker(audioBuffer, { signal, onProgress }) {
  if (typeof Worker === "undefined") throw new Error("This browser does not support the audio encoding worker required for safe conversion.");
  const sampleCount = audioBuffer.length || 0;
  const channelCount = audioBuffer.numberOfChannels || 0;
  const estimatedBytes = 44 + sampleCount * channelCount * 2;
  if (!sampleCount || estimatedBytes > CONVERTER_LIMITS.maxAudioOutputBytes) {
    throw new Error("The WAV output would exceed the Stage 1 browser-memory limit of 96 MB. Try a shorter audio file.");
  }

  // Copy PCM in small chunks and yield between them so the UI can keep painting.
  const channels = [];
  const chunkSize = 262_144;
  for (let channelIndex = 0; channelIndex < channelCount; channelIndex++) {
    assertNotAborted(signal);
    const source = audioBuffer.getChannelData(channelIndex);
    const target = new Float32Array(source.length);
    for (let offset = 0; offset < source.length; offset += chunkSize) {
      const end = Math.min(source.length, offset + chunkSize);
      target.set(source.subarray(offset, end), offset);
      if (offset && offset % (chunkSize * 4) === 0) {
        onProgress({ phase: "prepare", progress: 42 + Math.round((channelIndex + offset / source.length) / channelCount * 10), label: "Preparing audio channel " + (channelIndex + 1) });
        await new Promise((resolve) => setTimeout(resolve, 0));
        assertNotAborted(signal);
      }
    }
    channels.push(target);
  }

  onProgress({ phase: "encode", progress: 55, label: "Encoding WAV in a background worker" });
  const worker = new Worker(new URL("./wav-encode.worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const onAbort = () => finish(reject, abortError());
    signal?.addEventListener("abort", onAbort, { once: true });
    worker.onerror = (event) => finish(reject, new Error(event.message || "WAV worker failed."));
    worker.onmessage = (event) => {
      if (event.data?.error) return finish(reject, new Error(event.data.error));
      finish(resolve, event.data.buffer);
    };
    try {
      worker.postMessage({
        channels: channels.map((channel) => channel.buffer),
        sampleRate: audioBuffer.sampleRate,
      }, channels.map((channel) => channel.buffer));
    } catch (error) {
      finish(reject, error);
    }
  });
}

export async function convertAudioToWav(file, {
  signal,
  onProgress = () => {},
} = {}) {
  assertNotAborted(signal);
  const AudioContextCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioContextCtor) throw new Error("This browser does not provide the Web Audio API required for audio conversion.");
  onProgress({ phase: "decode", progress: 12, label: "Decoding audio in this browser" });
  const context = new AudioContextCtor();
  let buffer;
  const closeOnAbort = () => { context.close().catch(() => {}); };
  signal?.addEventListener("abort", closeOnAbort, { once: true });
  try {
    const data = await file.arrayBuffer();
    assertNotAborted(signal);
    buffer = await context.decodeAudioData(data.slice(0));
    assertNotAborted(signal);
  } catch (error) {
    if (signal?.aborted) throw abortError();
    throw new Error("This browser could not decode the audio file. The format or codec may not be supported here.");
  } finally {
    signal?.removeEventListener("abort", closeOnAbort);
    try { if (context.state !== "closed") await context.close(); } catch { /* already closed */ }
  }
  onProgress({ phase: "decoded", progress: 38, label: buffer.numberOfChannels + " channels · " + Math.round(buffer.duration) + " sec" });
  const wav = await encodeWavInWorker(buffer, { signal, onProgress });
  assertNotAborted(signal);
  const blob = new Blob([wav], { type: "audio/wav" });
  const outputName = String(file.name || "audio").replace(/\.[^.]+$/, "") + ".wav";
  onProgress({ phase: "verify", progress: 94, label: "Checking WAV header" });
  if (blob.size < 44 || new DataView(wav).getUint32(0, false) !== 0x52494646 || new DataView(wav).getUint32(8, false) !== 0x57415645) {
    throw new Error("The encoded WAV failed output validation.");
  }
  return {
    file: new File([blob], outputName, { type: "audio/wav", lastModified: Date.now() }),
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    duration: buffer.duration,
    note: "Decoded by this browser and exported as 16-bit PCM WAV. The browser decoder may resample to its AudioContext sample rate.",
  };
}

export async function convertMediaFile(file, options = {}) {
  const detected = await detectMediaFile(file);
  if (detected.kind === "image") {
    return { kind: "image", detected, ...(await convertImageFile(file, { ...options, sourceFormat: detected.format })) };
  }
  if (detected.kind === "audio") {
    const requestedFormat = String(options.format || "wav").toLowerCase();
    if (requestedFormat !== "wav") {
      return {
        kind: "audio",
        detected,
        ...(await convertWithFFmpeg(file, { ...options, kind: "audio", format: requestedFormat })),
      };
    }
    try {
      return { kind: "audio", detected, ...(await convertAudioToWav(file, options)) };
    } catch (error) {
      if (error?.name === "AbortError" || options.signal?.aborted) throw error;
      options.onProgress?.({ phase: "engine", progress: 8, label: "Browser decoder unavailable · switching to local FFmpeg" });
      return {
        kind: "audio",
        detected,
        ...(await convertWithFFmpeg(file, { ...options, kind: "audio", format: "wav" })),
      };
    }
  }
  if (detected.kind === "video") {
    return {
      kind: "video",
      detected,
      ...(await convertWithFFmpeg(file, { ...options, kind: "video", format: options.format || "mp4" })),
    };
  }
  throw new Error("This media type is not supported.");
}

export { getSupportedFFmpegFormats, terminateFFmpegRuntime };
