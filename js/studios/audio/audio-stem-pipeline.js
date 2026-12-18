// Pure Phase 1 helpers for AI audio stem separation, manifests, recovery, quality metrics, and benchmarking.

export const STEM_BUCKET = "sp-audio-stems";

export const PROCESSING_STATES = Object.freeze({
  IDLE: "idle",
  PREPARING_AUDIO: "preparing_audio",
  LOADING_MODEL: "loading_model",
  SEPARATING: "separating",
  SAVING_STEMS: "saving_stems",
  RESTORING_CACHED_STEMS: "restoring_cached_stems",
  COMPLETED: "completed",
  RECOVERABLE_FAILURE: "recoverable_failure",
  PERMANENT_FAILURE: "permanent_failure",
  CANCELED: "canceled",
});

export const PROCESSING_STATE_LABELS = Object.freeze({
  [PROCESSING_STATES.IDLE]: "Ready",
  [PROCESSING_STATES.PREPARING_AUDIO]: "Preparing audio",
  [PROCESSING_STATES.LOADING_MODEL]: "Loading model",
  [PROCESSING_STATES.SEPARATING]: "Separating",
  [PROCESSING_STATES.SAVING_STEMS]: "Saving stems",
  [PROCESSING_STATES.RESTORING_CACHED_STEMS]: "Restoring cached stems",
  [PROCESSING_STATES.COMPLETED]: "Completed",
  [PROCESSING_STATES.RECOVERABLE_FAILURE]: "Recoverable failure",
  [PROCESSING_STATES.PERMANENT_FAILURE]: "Permanent failure",
  [PROCESSING_STATES.CANCELED]: "Canceled",
});

export const SEPARATION_MODELS = Object.freeze({
  fast_preview: Object.freeze({
    id: "fast_preview",
    label: "Quick Preview · spectral split (4 approximate stems · instant, on device)",
    shortLabel: "Quick Preview · approximate",
    version: "spectral_preview_v1",
    executionMode: "local",
    runtime: "browser-worker",
    stems: Object.freeze(["vocals", "drums", "bass", "other"]),
    keyMap: Object.freeze({ vocals: "mainVoice", drums: "drums", bass: "bass", other: "guitarKeys" }),
    stemLabels: Object.freeze({
      mainVoice: "Vocal focus · approx.",
      drums: "Percussion focus · approx.",
      bass: "Low end · approx.",
      guitarKeys: "Other instruments · approx.",
    }),
    maxFileBytes: 50 * 1024 * 1024,
    maxDurationSec: 8 * 60,
  }),
  scnet: Object.freeze({
    id: "scnet",
    label: "AI Local · SCNet (4 AI stems · on device)",
    shortLabel: "AI Local · SCNet",
    version: "scnet_base_onnx_v1",
    executionMode: "local",
    runtime: "browser-worker",
    stems: Object.freeze(["vocals", "drums", "bass", "other"]),
    keyMap: Object.freeze({
      vocals: "mainVoice",
      drums: "drums",
      bass: "bass",
      other: "guitarKeys",
    }),
    stemLabels: Object.freeze({
      mainVoice: "Vocals",
      drums: "Drums",
      bass: "Bass",
      guitarKeys: "Other Instruments",
    }),
    maxFileBytes: 50 * 1024 * 1024,
    maxDurationSec: 8 * 60,
  }),
  htdemucs_ft: Object.freeze({
    id: "htdemucs_ft",
    label: "Studio Quality · Demucs fine-tuned (4 stems · self-hosted worker)",
    shortLabel: "Studio Quality · Demucs Fine-Tuned",
    version: "demucs_htdemucs_ft",
    executionMode: "hosted",
    runtime: "supabase-edge-self-hosted-demucs",
    stems: Object.freeze(["vocals", "drums", "bass", "other"]),
    keyMap: Object.freeze({
      vocals: "mainVoice",
      drums: "drums",
      bass: "bass",
      other: "guitarKeys",
    }),
    stemLabels: Object.freeze({
      mainVoice: "Vocals",
      drums: "Drums",
      bass: "Bass",
      guitarKeys: "Other Instruments",
    }),
    maxFileBytes: 100 * 1024 * 1024,
    maxDurationSec: 25 * 60,
  }),
  htdemucs_6s: Object.freeze({
    id: "htdemucs_6s",
    label: "Studio Quality · Demucs 6-stem (6 stems · self-hosted worker)",
    shortLabel: "Studio Quality · Demucs 6-Stem",
    version: "demucs_htdemucs_6s",
    executionMode: "hosted",
    runtime: "supabase-edge-self-hosted-demucs",
    stems: Object.freeze(["vocals", "drums", "bass", "other", "guitar", "piano"]),
    keyMap: Object.freeze({
      vocals: "mainVoice",
      drums: "drums",
      bass: "bass",
      other: "guitarKeys",
      guitar: "backingVoice",
      piano: "piano",
    }),
    stemLabels: Object.freeze({
      mainVoice: "Vocals",
      drums: "Drums",
      bass: "Bass",
      guitarKeys: "Other Instruments",
      backingVoice: "Guitar",
      piano: "Piano",
    }),
    maxFileBytes: 100 * 1024 * 1024,
    maxDurationSec: 25 * 60,
  }),
});

export const STEM_RESTORE_PROBE_ORDER = Object.freeze([
  "htdemucs_6s",
  "htdemucs_ft",
  "scnet",
]);

export function safeStemModel(model = "scnet") {
  const clean = String(model || "").trim();
  return Object.prototype.hasOwnProperty.call(SEPARATION_MODELS, clean) ? clean : "scnet";
}

export function getSeparationModelMeta(model = "scnet") {
  return SEPARATION_MODELS[safeStemModel(model)];
}

export function isHostedModel(model = "scnet") {
  return getSeparationModelMeta(model).executionMode === "hosted";
}

export function hostedStemNames(model = "scnet") {
  return [...getSeparationModelMeta(model).stems];
}

export function stemKeyMap(model = "scnet") {
  return { ...getSeparationModelMeta(model).keyMap };
}

export function stemLabelsForModel(model = "scnet") {
  return { ...getSeparationModelMeta(model).stemLabels };
}

export function stemAssetPath(userId, projectId, sourceId, model, stem) {
  return `${userId}/${projectId}/${sourceId}/${safeStemModel(model)}/stems/${stem}.wav`;
}

export function stemManifestPath(userId, projectId, sourceId, model) {
  return `${userId}/${projectId}/${sourceId}/${safeStemModel(model)}/manifest.json`;
}

export function stemFolderPrefix(userId, projectId, sourceId, model) {
  return `${userId}/${projectId}/${sourceId}/${safeStemModel(model)}/stems`;
}

export function buildStemCompletionManifest({
  sourceId,
  projectId,
  model,
  modelVersion,
  sampleRate,
  storagePaths = {},
  stemSizes = {},
  predictionId = null,
  status = "complete",
  createdAt = new Date().toISOString(),
  updatedAt = new Date().toISOString(),
} = {}) {
  const safeModel = safeStemModel(model);
  const meta = getSeparationModelMeta(safeModel);
  const expected = meta.stems;
  const cleanPaths = {};
  const availableStems = [];

  for (const stem of expected) {
    const rawPath = storagePaths?.[stem];
    const path = typeof rawPath === "string"
      ? rawPath
      : rawPath && typeof rawPath.path === "string"
        ? rawPath.path
        : "";
    if (path) {
      cleanPaths[stem] = path;
      availableStems.push(stem);
    }
  }

  const allPresent = expected.every((stem) => Boolean(cleanPaths[stem]));
  const finalStatus = status === "complete" && !allPresent
    ? (availableStems.length > 0 ? "partial" : "failed")
    : status;

  return {
    schemaVersion: 1,
    sourceId: String(sourceId || ""),
    projectId: String(projectId || ""),
    model: safeModel,
    modelVersion: String(modelVersion || meta.version),
    executionMode: meta.executionMode,
    runtime: meta.runtime,
    availableStems,
    expectedStems: [...expected],
    stemKeys: { ...meta.keyMap },
    stemLabels: { ...meta.stemLabels },
    sampleRate: Math.max(8000, Number(sampleRate) || 44100),
    status: finalStatus,
    storagePaths: cleanPaths,
    stemSizes: { ...(stemSizes && typeof stemSizes === "object" ? stemSizes : {}) },
    predictionId: predictionId ? String(predictionId) : null,
    createdAt: String(createdAt),
    updatedAt: String(updatedAt),
  };
}

export function validateStemCompletionManifest(manifest, expected = {}) {
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, reason: "Missing manifest object.", missingStems: [] };
  }
  const model = safeStemModel(expected.model || manifest.model);
  const meta = getSeparationModelMeta(model);
  if (manifest.model !== model) {
    return { valid: false, reason: `Manifest model mismatch (${manifest.model} vs ${model}).`, missingStems: [...meta.stems] };
  }
  if (expected.projectId && manifest.projectId && manifest.projectId !== expected.projectId) {
    return { valid: false, reason: "Manifest project mismatch.", missingStems: [...meta.stems] };
  }
  if (expected.sourceId && manifest.sourceId && manifest.sourceId !== expected.sourceId) {
    return { valid: false, reason: "Manifest source mismatch.", missingStems: [...meta.stems] };
  }
  if (!(Number(manifest.sampleRate) >= 8000)) {
    return { valid: false, reason: "Invalid sample rate in manifest.", missingStems: [...meta.stems] };
  }

  const storagePaths = manifest.storagePaths && typeof manifest.storagePaths === "object"
    ? manifest.storagePaths
    : {};
  const availableSet = new Set(Array.isArray(manifest.availableStems) ? manifest.availableStems : []);
  const missingStems = meta.stems.filter((stem) => !storagePaths[stem] || !availableSet.has(stem));

  if (manifest.status !== "complete" || missingStems.length > 0) {
    return {
      valid: false,
      reason: missingStems.length
        ? `Incomplete stems: missing ${missingStems.join(", ")}.`
        : `Manifest status is ${manifest.status}.`,
      missingStems,
    };
  }
  return { valid: true, reason: null, missingStems: [] };
}

export function getMissingStemNames(existing, model = "scnet") {
  const expected = hostedStemNames(model);
  if (!existing) return expected;
  if (existing instanceof Set) {
    return expected.filter((stem) => !existing.has(stem) && !existing.has(`${stem}.wav`));
  }
  if (Array.isArray(existing)) {
    const normalized = new Set(existing.map((item) => String(item).replace(/\.wav$/i, "")));
    return expected.filter((stem) => !normalized.has(stem));
  }
  if (typeof existing === "object") {
    return expected.filter((stem) => {
      const val = existing[stem];
      if (!val) return true;
      if (typeof val === "string") return val.length === 0;
      if (typeof val === "object") return !val.path;
      return false;
    });
  }
  return expected;
}

export function computeRtf(totalMs, sourceDurationSec) {
  const ms = Number(totalMs);
  const dur = Number(sourceDurationSec);
  if (!Number.isFinite(ms) || ms < 0 || !Number.isFinite(dur) || dur <= 0) return null;
  return Number((ms / 1000 / dur).toFixed(4));
}

export function summarizeLocalChunkProgress({
  completedChunks = 0,
  totalChunks = 1,
  averageChunkMs = 0,
  executionProvider = "wasm",
  wasmThreads = 1,
} = {}) {
  const parsedTotal = Number(totalChunks);
  const total = Number.isFinite(parsedTotal) ? Math.max(1, Math.floor(parsedTotal)) : 1;
  const parsedCompleted = Number(completedChunks);
  const completed = Number.isFinite(parsedCompleted)
    ? Math.min(total, Math.max(0, Math.floor(parsedCompleted)))
    : 0;
  const parsedAverage = Number(averageChunkMs);
  const average = Number.isFinite(parsedAverage) ? Math.max(0, parsedAverage) : 0;
  const parsedThreads = Number(wasmThreads);
  const threads = Number.isFinite(parsedThreads) ? Math.max(1, Math.floor(parsedThreads)) : 1;
  const provider = String(executionProvider || "wasm");
  const engine = /webgpu/i.test(provider)
    ? "WebGPU"
    : `WebAssembly · ${threads} thread${threads === 1 ? "" : "s"}`;

  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
    estimatedRemainingMs: Math.ceil(average * (total - completed)),
    engine,
  };
}

export function detectBrowserExecutionInfo(env = globalThis) {
  const nav = env?.navigator || {};
  const hasWebGPU = Boolean(nav?.gpu);
  const isolated = Boolean(env?.crossOriginIsolated);
  const cores = Number(nav?.hardwareConcurrency) || 1;
  return {
    userAgent: typeof nav?.userAgent === "string" ? nav.userAgent : "unknown",
    hardwareConcurrency: cores,
    crossOriginIsolated: isolated,
    wasmThreadsSupported: isolated,
    webgpuAvailable: hasWebGPU,
  };
}

export function createStemBenchmarkEntry({
  model = "scnet",
  modelVersion = null,
  sourceId = "",
  fileName = "",
  sourceDurationSec = 0,
  fileBytes = 0,
  decodeMs = 0,
  resampleMs = 0,
  modelInitMs = 0,
  stftMs = 0,
  inferenceMs = 0,
  istftMs = 0,
  encodeMs = 0,
  uploadMs = 0,
  downloadMs = 0,
  pollMs = 0,
  totalMs = 0,
  modelCached = false,
  cachedOutputsUsed = false,
  executionProvider = null,
  browserInfo = null,
  status = "completed",
  failureStage = null,
  error = null,
  completedAt = new Date().toISOString(),
  extra = null,
} = {}) {
  const safeModel = safeStemModel(model);
  const meta = getSeparationModelMeta(safeModel);
  const cleanTotalMs = Math.max(0, Math.round(Number(totalMs) || 0));
  const cleanDurationSec = Math.max(0, Number(sourceDurationSec) || 0);
  const rtf = computeRtf(cleanTotalMs, cleanDurationSec);
  const inferenceOnlyMs = Math.max(0, Math.round(Number(inferenceMs) || 0));
  return {
    model: safeModel,
    modelLabel: meta.shortLabel,
    modelVersion: String(modelVersion || meta.version),
    executionMode: meta.executionMode,
    executionProvider: String(
      executionProvider || (meta.executionMode === "hosted" ? "self-hosted-demucs" : "wasm")
    ),
    sourceId: String(sourceId || ""),
    fileName: String(fileName || ""),
    sourceDurationSec: Number(cleanDurationSec.toFixed(3)),
    audioSeconds: Number(cleanDurationSec.toFixed(3)),
    fileBytes: Math.max(0, Number(fileBytes) || 0),
    decodeMs: Math.max(0, Math.round(Number(decodeMs) || 0)),
    resampleMs: Math.max(0, Math.round(Number(resampleMs) || 0)),
    modelInitMs: Math.max(0, Math.round(Number(modelInitMs) || 0)),
    stftMs: Math.max(0, Math.round(Number(stftMs) || 0)),
    inferenceMs: inferenceOnlyMs,
    istftMs: Math.max(0, Math.round(Number(istftMs) || 0)),
    encodeMs: Math.max(0, Math.round(Number(encodeMs) || 0)),
    uploadMs: Math.max(0, Math.round(Number(uploadMs) || 0)),
    downloadMs: Math.max(0, Math.round(Number(downloadMs) || 0)),
    pollMs: Math.max(0, Math.round(Number(pollMs) || 0)),
    totalMs: cleanTotalMs,
    elapsedMs: cleanTotalMs,
    rtf,
    ratio: rtf,
    inferenceRtf: computeRtf(inferenceOnlyMs, cleanDurationSec),
    modelCached: Boolean(modelCached),
    cachedOutputsUsed: Boolean(cachedOutputsUsed),
    coldRun: !modelCached && !cachedOutputsUsed,
    browserInfo: browserInfo || detectBrowserExecutionInfo(),
    status: String(status || "completed"),
    failureStage: failureStage ? String(failureStage) : null,
    error: error ? String(error) : null,
    completedAt: String(completedAt),
    ...(extra && typeof extra === "object" ? { extra } : {}),
  };
}

/**
 * Stepped polling backoff for hosted Demucs jobs to avoid excessive requests
 * while staying responsive for short songs.
 */
export function nextPollDelayMs(attempt = 0) {
  const n = Math.max(0, Math.floor(Number(attempt) || 0));
  if (n === 0) return 1500;
  if (n === 1) return 2200;
  if (n <= 4) return 3200;
  if (n <= 10) return 4500;
  if (n <= 20) return 6000;
  return 7500;
}

export function classifySeparationError(error, stage = "separating") {
  const msg = String(error?.message || error || "Audio separation failed.");
  const lower = msg.toLowerCase();

  if (error?.name === "AbortError" || lower.includes("cancel") || lower.includes("aborted")) {
    return {
      kind: PROCESSING_STATES.CANCELED,
      stage,
      message: msg,
      canRetry: true,
      canSwitchMode: true,
    };
  }

  const permanentHints = [
    "does not support",
    "accepts source audio files up to",
    "accepts source files up to",
    "currently supports tracks up to",
    "sign in to sp-flow",
    "not configured",
    "choose a supported",
    "invalid",
    "empty or has mismatched",
    "unexpected tensor layout",
    "could not decode",
    "not read this audio file",
    "expired",
  ];
  const isPermanent = permanentHints.some((hint) => lower.includes(hint));

  return {
    kind: isPermanent ? PROCESSING_STATES.PERMANENT_FAILURE : PROCESSING_STATES.RECOVERABLE_FAILURE,
    stage,
    message: msg,
    canRetry: !isPermanent || lower.includes("expired") || lower.includes("sign in"),
    canSwitchMode: true,
  };
}

/**
 * Computes objective Signal-to-Distortion Ratio (SDR) and Scale-Invariant SDR (SI-SDR) in dB
 * between a reference signal and an estimated signal of matching length.
 * Used when synthetic/reference stems exist; never invents scores if signals are silent or mismatched.
 */
export function computeSeparationMetricsDb(reference, estimate) {
  if (!reference?.length || !estimate?.length || reference.length !== estimate.length) {
    return { sdrDb: null, siSdrDb: null };
  }
  let refEnergy = 0;
  let dot = 0;
  let errEnergy = 0;
  for (let i = 0; i < reference.length; i++) {
    const r = reference[i];
    const e = estimate[i];
    const diff = r - e;
    refEnergy += r * r;
    dot += r * e;
    errEnergy += diff * diff;
  }
  if (refEnergy <= 1e-12) {
    return { sdrDb: null, siSdrDb: null };
  }

  const sdrDb = errEnergy <= 1e-12 ? 60 : Number((10 * Math.log10(refEnergy / errEnergy)).toFixed(2));
  const alpha = dot / refEnergy;
  let targetEnergy = 0;
  let noiseEnergy = 0;
  for (let i = 0; i < reference.length; i++) {
    const t = alpha * reference[i];
    const n = estimate[i] - t;
    targetEnergy += t * t;
    noiseEnergy += n * n;
  }
  const siSdrDb = targetEnergy <= 1e-12
    ? null
    : noiseEnergy <= 1e-12
      ? 60
      : Number((10 * Math.log10(targetEnergy / noiseEnergy)).toFixed(2));

  return { sdrDb, siSdrDb };
}
