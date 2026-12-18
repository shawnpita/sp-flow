// Single-thread FFmpeg.wasm worker for GitHub Pages (no SharedArrayBuffer required).
// Core bytes are fetched only after the user chooses an FFmpeg-backed conversion.
const TYPES = Object.freeze({
  LOAD: "LOAD", EXEC: "EXEC", WRITE_FILE: "WRITE_FILE",
  READ_FILE: "READ_FILE", STAT_FILE: "STAT_FILE", DELETE_FILE: "DELETE_FILE",
  ERROR: "ERROR", LOG: "LOG", PROGRESS: "PROGRESS",
  DOWNLOAD_PROGRESS: "DOWNLOAD_PROGRESS",
});
const CORE_BASE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
let ffmpeg = null;
let coreBlobUrl = "";
let wasmBlobUrl = "";

function post(type, data, id) {
  self.postMessage({ id, type, data });
}

async function responseToBlobUrl(url, mimeType, phase) {
  const response = await fetch(url, {
    mode: "cors",
    credentials: "omit",
    cache: "force-cache",
  });
  if (!response.ok) throw new Error("Could not download the FFmpeg " + phase + " (" + response.status + ").");
  const total = Number(response.headers.get("content-length") || 0);
  const reader = response.body?.getReader?.();
  if (reader) {
    const chunks = [];
    let loaded = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      chunks.push(next.value);
      loaded += next.value.byteLength;
      post(TYPES.DOWNLOAD_PROGRESS, {
        phase,
        progress: total ? Math.min(100, Math.round(loaded / total * 100)) : 0,
        loaded,
        total,
      });
    }
    if (!loaded) throw new Error("The FFmpeg " + phase + " download was empty.");
    return URL.createObjectURL(new Blob(chunks, { type: mimeType }));
  }
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength) throw new Error("The FFmpeg " + phase + " download was empty.");
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

async function loadCore() {
  if (ffmpeg) return true;
  post(TYPES.DOWNLOAD_PROGRESS, { phase: "engine", progress: 0, label: "Downloading FFmpeg core" });
  coreBlobUrl = await responseToBlobUrl(CORE_BASE + "/ffmpeg-core.js", "text/javascript", "core script");
  try {
    wasmBlobUrl = await responseToBlobUrl(CORE_BASE + "/ffmpeg-core.wasm", "application/wasm", "WebAssembly core");
    const imported = await import(coreBlobUrl);
    const createFFmpegCore = imported.default || imported.createFFmpegCore;
    if (typeof createFFmpegCore !== "function") throw new Error("The downloaded FFmpeg core did not expose its module factory.");
    const locationHint = coreBlobUrl + "#" + btoa(JSON.stringify({ wasmURL: wasmBlobUrl, workerURL: "" }));
    ffmpeg = await createFFmpegCore({ mainScriptUrlOrBlob: locationHint });
    if (!ffmpeg?.FS || typeof ffmpeg.exec !== "function") throw new Error("The FFmpeg core initialized without the expected filesystem or command API.");
    ffmpeg.setLogger?.((event) => post(TYPES.LOG, event));
    ffmpeg.setProgress?.((event) => post(TYPES.PROGRESS, event));
    URL.revokeObjectURL(coreBlobUrl);
    URL.revokeObjectURL(wasmBlobUrl);
    coreBlobUrl = "";
    wasmBlobUrl = "";
    return true;
  } catch (error) {
    if (coreBlobUrl) URL.revokeObjectURL(coreBlobUrl);
    if (wasmBlobUrl) URL.revokeObjectURL(wasmBlobUrl);
    coreBlobUrl = "";
    wasmBlobUrl = "";
    ffmpeg = null;
    throw error;
  }
}

function execute(args, timeout = -1) {
  if (!ffmpeg) throw new Error("FFmpeg is not loaded.");
  ffmpeg.setTimeout(timeout);
  ffmpeg.exec(...args);
  const result = ffmpeg.ret;
  ffmpeg.reset();
  return result;
}

self.onmessage = async (event) => {
  const { id, type, data = {} } = event.data || {};
  try {
    let result;
    switch (type) {
      case TYPES.LOAD:
        result = await loadCore();
        break;
      case TYPES.EXEC:
        result = execute(data.args || [], data.timeout ?? -1);
        break;
      case TYPES.WRITE_FILE:
        if (!ffmpeg) throw new Error("FFmpeg is not loaded.");
        ffmpeg.FS.writeFile(data.path, data.bytes);
        result = true;
        break;
      case TYPES.READ_FILE:
        if (!ffmpeg) throw new Error("FFmpeg is not loaded.");
        result = ffmpeg.FS.readFile(data.path, { encoding: "binary" });
        break;
      case TYPES.STAT_FILE:
        if (!ffmpeg) throw new Error("FFmpeg is not loaded.");
        result = ffmpeg.FS.stat(data.path).size;
        break;
      case TYPES.DELETE_FILE:
        if (!ffmpeg) throw new Error("FFmpeg is not loaded.");
        try { ffmpeg.FS.unlink(data.path); } catch { /* already removed */ }
        result = true;
        break;
      default:
        throw new Error("Unknown FFmpeg worker command: " + type);
    }
    const transfer = result instanceof Uint8Array ? [result.buffer] : [];
    self.postMessage({ id, type, data: result }, transfer);
  } catch (error) {
    post(TYPES.ERROR, error?.message || String(error), id);
  }
};
