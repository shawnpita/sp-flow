// Main-thread client for the local FFmpeg.wasm Worker.
// No user media is fetched or uploaded: only the pinned FFmpeg runtime assets are fetched.
const CORE_VERSION = "0.12.10";
const CORE_BASE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@" + CORE_VERSION + "/dist/esm";
const ENCODER_NAMES = Object.freeze([
  "libx264", "libvpx", "libvpx-vp9", "libtheora", "gif",
  "libmp3lame", "aac", "libvorbis", "libopus", "flac", "pcm_s16le",
]);
const AUDIO_PROFILES = Object.freeze({
  wav: { label: "WAV · 16-bit PCM", encoder: "pcm_s16le", extension: "wav" },
  mp3: { label: "MP3", encoder: "libmp3lame", extension: "mp3" },
  m4a: { label: "M4A · AAC", encoder: "aac", extension: "m4a" },
  ogg: { label: "OGG · Vorbis", encoder: "libvorbis", extension: "ogg" },
  opus: { label: "OPUS", encoder: "libopus", extension: "opus" },
  flac: { label: "FLAC", encoder: "flac", extension: "flac" },
});
const VIDEO_PROFILES = Object.freeze({
  mp4: { label: "MP4 · H.264", encoder: "libx264", extension: "mp4" },
  webm: { label: "WebM · VP8/VP9", encoder: "libvpx", extension: "webm" },
  ogv: { label: "OGV · Theora", encoder: "libtheora", extension: "ogv" },
  gif: { label: "GIF · animated", encoder: "gif", extension: "gif" },
});

let sharedClient = null;
let sharedLoadPromise = null;
let supportedFormatsCache = null;
let sharedFormatsPromise = null;

function makeAbortError() {
  return new DOMException("Conversion cancelled.", "AbortError");
}

function assertNotAborted(signal) {
  if (signal?.aborted) throw makeAbortError();
}

class FFmpegWorkerClient {
  constructor() {
    this.worker = new Worker(new URL("./ffmpeg.worker.js", import.meta.url), { type: "module" });
    this.nextId = 1;
    this.pending = new Map();
    this.loaded = false;
    this.onProgress = null;
    this.onLog = null;
    this.worker.onmessage = (event) => this.handleMessage(event.data || {});
    this.worker.onerror = (event) => this.terminate(new Error(event.message || "FFmpeg Worker failed to start."));
    this.worker.onmessageerror = () => this.terminate(new Error("FFmpeg Worker returned an unreadable message."));
  }

  handleMessage(message) {
    if (message.type === "DOWNLOAD_PROGRESS") {
      this.onProgress?.({ ...message.data, phase: "download", asset: message.data?.phase || "engine" });
      return;
    }
    if (message.type === "LOG") {
      this.onLog?.(message.data?.message || "");
      return;
    }
    if (message.type === "PROGRESS") {
      this.onProgress?.({ phase: "transcode", ...message.data });
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    pending.cleanup();
    if (message.type === "ERROR") {
      pending.reject(new Error(message.data || "FFmpeg operation failed."));
      return;
    }
    if (message.type === "LOAD") this.loaded = true;
    pending.resolve(message.data);
  }

  failAll(error) {
    this.pending.forEach((pending) => {
      pending.cleanup();
      pending.reject(error);
    });
    this.pending.clear();
  }

  send(type, data = {}, { signal, transfer = [] } = {}) {
    assertNotAborted(signal);
    if (!this.worker) return Promise.reject(new Error("FFmpeg Worker is no longer available."));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const onAbort = () => this.terminate(makeAbortError());
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      this.pending.set(id, { resolve, reject, cleanup });
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        this.worker.postMessage({ id, type, data }, transfer);
      } catch (error) {
        this.pending.delete(id);
        cleanup();
        reject(error);
      }
    });
  }

  async load({ signal, onProgress } = {}) {
    if (this.loaded) return true;
    this.onProgress = onProgress || null;
    const result = await this.send("LOAD", {
      coreURL: CORE_BASE + "/ffmpeg-core.js",
      wasmURL: CORE_BASE + "/ffmpeg-core.wasm",
    }, { signal });
    this.loaded = Boolean(result);
    return this.loaded;
  }

  async exec(args, { signal, onProgress, onLog } = {}) {
    assertNotAborted(signal);
    this.onProgress = onProgress || null;
    this.onLog = onLog || null;
    try {
      return await this.send("EXEC", { args, timeout: -1 }, { signal });
    } finally {
      this.onProgress = null;
      this.onLog = null;
    }
  }

  async writeFile(path, bytes, { signal } = {}) {
    return this.send("WRITE_FILE", { path, bytes }, {
      signal,
      transfer: bytes instanceof Uint8Array ? [bytes.buffer] : [],
    });
  }

  async readFile(path, { signal } = {}) {
    return this.send("READ_FILE", { path }, { signal });
  }

  async statFile(path, { signal } = {}) {
    return this.send("STAT_FILE", { path }, { signal });
  }

  async deleteFile(path) {
    if (!this.worker || !this.loaded) return;
    try { await this.send("DELETE_FILE", { path }); } catch { /* worker may already be terminated */ }
  }

  terminate(error = new Error("FFmpeg Worker terminated.")) {
    const worker = this.worker;
    this.worker = null;
    this.loaded = false;
    worker?.terminate();
    this.failAll(error);
    if (sharedClient === this) {
      sharedClient = null;
      sharedLoadPromise = null;
      supportedFormatsCache = null;
      sharedFormatsPromise = null;
    }
  }
}

function getClient() {
  if (!sharedClient) sharedClient = new FFmpegWorkerClient();
  return sharedClient;
}

async function ensureLoaded({ signal, onProgress } = {}) {
  assertNotAborted(signal);
  const client = getClient();
  if (client.loaded) return client;
  if (!sharedLoadPromise) {
    sharedLoadPromise = client.load({ signal, onProgress }).catch((error) => {
      if (sharedClient === client) client.terminate(error);
      throw error;
    }).finally(() => {
      sharedLoadPromise = null;
    });
  }
  await sharedLoadPromise;
  assertNotAborted(signal);
  return client;
}

export function parseFFmpegEncoders(output = "") {
  const found = new Set();
  const text = String(output);
  for (const name of ENCODER_NAMES) {
    if (new RegExp("(^|\\s)" + name + "(\\s|$)", "im").test(text)) found.add(name);
  }
  const audio = Object.entries(AUDIO_PROFILES)
    .filter(([, profile]) => found.has(profile.encoder))
    .map(([value, profile]) => ({ value, label: profile.label }));
  const video = Object.entries(VIDEO_PROFILES)
    .filter(([value, profile]) => value === "webm"
      ? found.has("libvpx") || found.has("libvpx-vp9")
      : found.has(profile.encoder))
    .map(([value, profile]) => ({ value, label: profile.label }));
  return { audio, video, encoders: [...found] };
}

export async function getSupportedFFmpegFormats({ signal, onProgress } = {}) {
  if (supportedFormatsCache) return supportedFormatsCache;
  if (!sharedFormatsPromise) {
    sharedFormatsPromise = (async () => {
      const client = await ensureLoaded({ signal, onProgress });
      const lines = [];
      const code = await client.exec(["-hide_banner", "-encoders"], {
        signal,
        onProgress,
        onLog: (line) => lines.push(String(line)),
      });
      assertNotAborted(signal);
      if (code !== 0) throw new Error("FFmpeg could not inspect its available encoders.");
      const formats = parseFFmpegEncoders(lines.join("\n"));
      if (!formats.audio.length && !formats.video.length) {
        throw new Error("The FFmpeg core loaded but did not report any supported output encoders.");
      }
      supportedFormatsCache = formats;
      return formats;
    })().finally(() => {
      sharedFormatsPromise = null;
    });
  }
  return sharedFormatsPromise;
}

export function buildFFmpegArgs({ kind, inputPath, outputPath, format, quality = 90, maxVideoHeight = 0, videoScaleFactor = 1, videoSharpen = true, encoders = [] }) {
  const available = new Set(encoders);
  const q = Math.max(10, Math.min(100, Number(quality) || 90));
  const audioBitrate = Math.round(96 + q * 1.6) + "k";
  if (kind === "audio") {
    const profile = AUDIO_PROFILES[format];
    if (!profile || !available.has(profile.encoder)) throw new Error("That audio output format is not available in this FFmpeg build.");
    const args = ["-i", inputPath, "-vn", "-c:a", profile.encoder];
    if (format === "mp3" || format === "m4a" || format === "opus") args.push("-b:a", audioBitrate);
    if (format === "ogg") args.push("-q:a", String(Math.max(1, Math.min(9, Math.round(q / 10)))));
    if (format === "wav") args.push("-sample_fmt", "s16");
    args.push(outputPath);
    return args;
  }
  if (kind !== "video") throw new Error("FFmpeg conversion only supports audio or video files.");
  const profile = VIDEO_PROFILES[format];
  if (!profile || (format === "webm" ? !available.has("libvpx") && !available.has("libvpx-vp9") : !available.has(profile.encoder))) throw new Error("That video output format is not available in this FFmpeg build.");
  const args = ["-i", inputPath, "-map", "0:v:0", "-map", "0:a?"];
  const maxHeight = Number(maxVideoHeight) || 0;
  const upscale = Math.max(1, Math.min(2, Number(videoScaleFactor) || 1));
  if (upscale > 1) {
    const filters = [
      "scale=trunc(iw*" + upscale + "/2)*2:trunc(ih*" + upscale + "/2)*2:flags=lanczos",
    ];
    if (videoSharpen) filters.push("unsharp=5:5:0.55:3:3:0.25");
    args.push("-vf", filters.join(","));
  } else if (maxHeight > 0) {
    args.push("-vf", "scale=-2:min(" + maxHeight + "\\,ih):flags=lanczos");
  }
  if (format === "mp4") {
    args.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", String(Math.round(40 - q * 0.22)), "-pix_fmt", "yuv420p");
    if (available.has("aac")) args.push("-c:a", "aac", "-b:a", audioBitrate); else args.push("-an");
    args.push("-movflags", "+faststart");
  } else if (format === "webm") {
    args.push("-c:v", available.has("libvpx-vp9") ? "libvpx-vp9" : "libvpx", "-deadline", "realtime", "-cpu-used", "5", "-crf", String(Math.round(45 - q * 0.25)), "-b:v", "0");
    if (available.has("libopus")) args.push("-c:a", "libopus", "-b:a", audioBitrate);
    else if (available.has("libvorbis")) args.push("-c:a", "libvorbis", "-q:a", String(Math.max(1, Math.min(9, Math.round(q / 10)))));
    else args.push("-an");
  } else if (format === "ogv") {
    args.push("-c:v", "libtheora", "-q:v", String(Math.max(1, Math.min(10, Math.round(q / 10)))));
    if (available.has("libvorbis")) args.push("-c:a", "libvorbis", "-q:a", "4");
    else args.push("-an");
  } else if (format === "gif") {
    const fps = Math.max(8, Math.min(24, Math.round(8 + q * 0.16)));
    const width = maxHeight > 0 ? Math.min(1280, maxHeight * 2) : 960;
    args.push("-an", "-vf", "fps=" + fps + ",scale=" + width + ":-1:flags=lanczos", "-loop", "0");
  }
  args.push(outputPath);
  return args;
}

function extensionFor(name) {
  const match = String(name || "").toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1] : "bin";
}

export async function convertWithFFmpeg(file, {
  kind,
  format,
  quality = 90,
  maxVideoHeight = 0,
  videoScaleFactor = 1,
  signal,
  onProgress = () => {},
} = {}) {
  assertNotAborted(signal);
  const formats = await getSupportedFFmpegFormats({
    signal,
    onProgress: (event) => onProgress({
      phase: event.phase === "download" ? "engine" : "inspect",
      progress: event.phase === "download" ? Math.round((event.progress || 0) * 0.16) : 18,
      label: event.phase === "download"
        ? "Loading FFmpeg " + (event.asset || "engine") + " · " + (event.progress || 0) + "%"
        : "Checking available codecs",
    }),
  });
  const selectedFormats = kind === "video" ? formats.video : formats.audio;
  const selected = selectedFormats.find((entry) => entry.value === format);
  if (!selected) throw new Error("The selected output format is not supported by this FFmpeg build. Load the engine again to refresh the available formats.");
  const client = await ensureLoaded({ signal, onProgress });
  const inputExt = extensionFor(file.name);
  const inputPath = "spflow_input." + inputExt;
  const outputPath = "spflow_output." + selected.value;
  const outputName = String(file.name || "media").replace(/\.[^.]+$/, "") + "." + selected.value;
  const encoders = formats.encoders;
  let wroteInput = false;
  try {
    onProgress({ phase: "prepare", progress: 20, label: "Preparing media in the local Worker" });
    const bytes = new Uint8Array(await file.arrayBuffer());
    assertNotAborted(signal);
    await client.writeFile(inputPath, bytes, { signal });
    wroteInput = true;
    const qualityPercent = Number(quality) <= 1
      ? Math.round(Number(quality) * 100)
      : Number(quality);
    const args = buildFFmpegArgs({
      kind, inputPath, outputPath, format: selected.value, quality: qualityPercent, maxVideoHeight, videoScaleFactor, encoders,
    });
    onProgress({ phase: "transcode", progress: 25, label: "Transcoding locally · estimated progress" });
    const code = await client.exec(args, {
      signal,
      onProgress: (event) => {
        const estimate = Number(event.progress);
        onProgress({
          phase: "transcode",
          progress: Number.isFinite(estimate) ? Math.max(25, Math.min(90, 25 + Math.round(estimate * 65))) : 35,
          label: "Transcoding locally · estimated progress",
        });
      },
      onLog: () => {},
    });
    assertNotAborted(signal);
    if (code !== 0) throw new Error("FFmpeg could not convert this file. This input codec or the selected output options may not be supported.");
    const outputBytes = Number(await client.statFile(outputPath, { signal }));
    if (!Number.isFinite(outputBytes) || outputBytes <= 0) throw new Error("FFmpeg did not create a usable output file.");
    if (outputBytes > 512 * 1024 * 1024) throw new Error("The converted file exceeds the 512 MB browser output safety limit.");
    const data = await client.readFile(outputPath, { signal });
    assertNotAborted(signal);
    if (!(data instanceof Uint8Array) || !data.byteLength) throw new Error("FFmpeg returned an empty output file.");
    const mime = selected.value === "mp4" || selected.value === "m4a" ? (selected.value === "mp4" ? "video/mp4" : "audio/mp4")
      : selected.value === "webm" ? "video/webm"
      : selected.value === "ogv" ? "video/ogg"
      : selected.value === "gif" ? "image/gif"
      : selected.value === "mp3" ? "audio/mpeg"
      : selected.value === "ogg" ? "audio/ogg"
      : selected.value === "opus" ? "audio/opus"
      : selected.value === "flac" ? "audio/flac"
      : selected.value === "wav" ? "audio/wav"
      : "application/octet-stream";
    const resultFile = new File([data], outputName, { type: mime, lastModified: Date.now() });
    onProgress({ phase: "verify", progress: 96, label: "Checking converted output" });
    if (resultFile.size < 64) throw new Error("The converted output is too small to be a valid media file.");
    return {
      file: resultFile,
      note: "Converted in FFmpeg.wasm on this device. FFmpeg progress is an estimate; codec and quality depend on the selected profile.",
    };
  } finally {
    if (wroteInput) await client.deleteFile(inputPath);
    await client.deleteFile(outputPath);
  }
}

export function terminateFFmpegRuntime() {
  sharedClient?.terminate();
  sharedClient = null;
  sharedLoadPromise = null;
  supportedFormatsCache = null;
  sharedFormatsPromise = null;
}
