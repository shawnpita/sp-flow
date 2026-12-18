import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.webgpu.min.mjs";

const SAMPLE_RATE = 44100;
const N_FFT = 4096;
const HOP_SIZE = 1024;
const CHUNK_SIZE = 485100;
const OVERLAP = 2048;
const STRIDE = CHUNK_SIZE - OVERLAP;
const N_FREQS = N_FFT / 2 + 1;
const TARGET_FRAMES = 476;
const TARGET_PADDED = (TARGET_FRAMES - 1) * HOP_SIZE + N_FFT;
const PLANE_SIZE = N_FREQS * TARGET_FRAMES;
const MODEL_URL = "https://huggingface.co/elicwhite/scnet-browser-onnx/resolve/main/scnet_base.onnx";
const MODEL_VERSION = "scnet_base_onnx_v1";
const MODEL_CACHE_NAME = "sp-scnet-model-v1";
const SOURCES = ["drums", "bass", "other", "vocals"];

// Precompute FFT bit-reversal, twiddle factors, and fixed overlap-add inverse window once.
const FFT_BITS = Math.round(Math.log2(N_FFT));
const FFT_BIT_REVERSE = new Uint16Array(N_FFT);
const FFT_COS = new Float32Array(N_FFT / 2);
const FFT_SIN = new Float32Array(N_FFT / 2);
for (let i = 0; i < N_FFT; i++) {
  let reversed = 0;
  for (let bit = 0; bit < FFT_BITS; bit++) reversed = (reversed << 1) | ((i >> bit) & 1);
  FFT_BIT_REVERSE[i] = reversed;
}
for (let i = 0; i < N_FFT / 2; i++) {
  const angle = (-2 * Math.PI * i) / N_FFT;
  FFT_COS[i] = Math.cos(angle);
  FFT_SIN[i] = Math.sin(angle);
}

const ISTFT_WINDOW_INV = new Float32Array(TARGET_PADDED);
{
  const counts = new Float32Array(TARGET_PADDED);
  for (let frame = 0; frame < TARGET_FRAMES; frame++) {
    const offset = frame * HOP_SIZE;
    for (let sample = 0; sample < N_FFT; sample++) counts[offset + sample] += 1;
  }
  for (let i = 0; i < TARGET_PADDED; i++) {
    ISTFT_WINDOW_INV[i] = counts[i] > 0 ? 1 / counts[i] : 0;
  }
}

let modelSession = null;
let activeExecutionProvider = "wasm";
let activeWasmThreads = 1;
let activeJobId = null;
let jobQueue = Promise.resolve();
const cancelledIds = new Set();

// Reusable scratch buffers (lazily allocated once per worker) to minimize GC churn across chunks and runs.
let scratch = null;
function getScratch() {
  if (scratch) return scratch;
  scratch = {
    fftReal: new Float32Array(N_FFT),
    fftImag: new Float32Array(N_FFT),
    leftPad: new Float32Array(TARGET_PADDED),
    rightPad: new Float32Array(TARGET_PADDED),
    modelInputData: new Float32Array(4 * PLANE_SIZE),
    istftOutLeft: new Float32Array(TARGET_PADDED),
    istftOutRight: new Float32Array(TARGET_PADDED),
  };
  return scratch;
}

const send = (id, type, fields = {}, transfer = []) => {
  self.postMessage({ id, type, ...fields }, transfer);
};

function createAbortError(message = "Local SCNet separation canceled.") {
  const err = new Error(message);
  err.name = "AbortError";
  return err;
}

function throwIfCancelled(id) {
  if (cancelledIds.has(id)) {
    throw createAbortError();
  }
}

async function fetchModelBytesWithCache(id) {
  let cache = null;
  try {
    if (self.caches?.open) {
      cache = await self.caches.open(MODEL_CACHE_NAME);
      const cachedResponse = await cache.match(MODEL_URL);
      if (cachedResponse?.ok) {
        const buffer = await cachedResponse.arrayBuffer();
        if (buffer.byteLength > 1024 * 1024) {
          return { bytes: new Uint8Array(buffer), modelCached: true };
        }
      }
    }
  } catch {
    cache = null;
  }

  throwIfCancelled(id);
  const response = await fetch(MODEL_URL);
  if (!response.ok) {
    throw new Error(`Could not download the SCNet model (HTTP ${response.status}).`);
  }
  if (cache) {
    try {
      await cache.put(MODEL_URL, response.clone());
    } catch {
      // Cache storage quota or private mode may prevent persisting; continue with fetched bytes.
    }
  }
  const buffer = await response.arrayBuffer();
  return { bytes: new Uint8Array(buffer), modelCached: false };
}

async function getSession(id) {
  if (modelSession) {
    const reusedSession = {
      session: modelSession,
      modelInitMs: 0,
      modelCached: true,
      modelSessionReused: true,
      executionProvider: activeExecutionProvider,
      wasmThreads: activeWasmThreads,
      crossOriginIsolated: Boolean(self.crossOriginIsolated),
    };
    send(id, "progress", {
      stage: "engine-ready",
      executionProvider: reusedSession.executionProvider,
      wasmThreads: reusedSession.wasmThreads,
      crossOriginIsolated: reusedSession.crossOriginIsolated,
      modelCached: reusedSession.modelCached,
      modelSessionReused: reusedSession.modelSessionReused,
    });
    return reusedSession;
  }

  const initStartedAt = performance.now();
  send(id, "progress", { stage: "model", cached: false });

  ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/";
  ort.env.wasm.simd = true;
  const cores = Number(self.navigator?.hardwareConcurrency) || 2;
  activeWasmThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, cores)) : 1;
  ort.env.wasm.numThreads = activeWasmThreads;

  let canUseWebGPU = false;
  if (self.navigator?.gpu?.requestAdapter) {
    try {
      const adapter = await self.navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (adapter?.requestDevice) {
        const probeDevice = await adapter.requestDevice();
        canUseWebGPU = Boolean(probeDevice);
        probeDevice?.destroy?.();
      }
    } catch {
      canUseWebGPU = false;
    }
  }

  let modelSource = MODEL_URL;
  let modelCached = false;
  let loadedBytes = null;
  try {
    const cachedResult = await fetchModelBytesWithCache(id);
    loadedBytes = cachedResult.bytes;
    modelSource = loadedBytes;
    modelCached = cachedResult.modelCached;
    if (modelCached) {
      send(id, "progress", { stage: "model", cached: true });
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // Fallback to direct URL load if manual fetch/cache is unavailable
    modelSource = MODEL_URL;
    modelCached = false;
  }

  throwIfCancelled(id);
  const providers = canUseWebGPU ? ["webgpu", "wasm"] : ["wasm"];
  let nextSession;
  try {
    nextSession = await ort.InferenceSession.create(modelSource, {
      executionProviders: providers,
      graphOptimizationLevel: "all",
      enableCpuMemArena: true,
      enableMemPattern: true,
    });
    activeExecutionProvider = canUseWebGPU ? "WebGPU preferred + WASM fallback" : "wasm";
  } catch (error) {
    if (!canUseWebGPU) {
      loadedBytes = null;
      throw error;
    }
    send(id, "progress", { stage: "model-fallback", cached: modelCached });
    nextSession = await ort.InferenceSession.create(modelSource, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
      enableCpuMemArena: true,
      enableMemPattern: true,
    });
    activeExecutionProvider = "WASM fallback";
  } finally {
    // Allow GC of the ~45 MB raw weight array once ORT has materialized its session.
    loadedBytes = null;
    modelSource = null;
  }

  if (!nextSession.inputNames.includes("spectrogram") || !nextSession.outputNames.includes("separated")) {
    await nextSession.release();
    throw new Error("The SCNet model does not expose the expected spectrogram/separated tensors.");
  }

  modelSession = nextSession;
  const readySession = {
    session: modelSession,
    modelInitMs: Math.round(performance.now() - initStartedAt),
    modelCached,
    modelSessionReused: false,
    executionProvider: activeExecutionProvider,
    wasmThreads: activeWasmThreads,
    crossOriginIsolated: Boolean(self.crossOriginIsolated),
  };
  send(id, "progress", {
    stage: "engine-ready",
    executionProvider: readySession.executionProvider,
    wasmThreads: readySession.wasmThreads,
    crossOriginIsolated: readySession.crossOriginIsolated,
    modelCached: readySession.modelCached,
    modelSessionReused: readySession.modelSessionReused,
  });
  return readySession;
}

function fft(real, imag, size) {
  for (let i = 0; i < size; i++) {
    const j = FFT_BIT_REVERSE[i];
    if (i < j) {
      let temp = real[i];
      real[i] = real[j];
      real[j] = temp;
      temp = imag[i];
      imag[i] = imag[j];
      imag[j] = temp;
    }
  }

  for (let length = 2; length <= size; length *= 2) {
    const half = length / 2;
    const tableStride = N_FFT / length;
    for (let i = 0; i < size; i += length) {
      for (let k = 0; k < half; k++) {
        const tableIndex = k * tableStride;
        const wr = FFT_COS[tableIndex];
        const wi = FFT_SIN[tableIndex];
        const index1 = i + k;
        const index2 = i + k + half;
        const tr = wr * real[index2] - wi * imag[index2];
        const ti = wr * imag[index2] + wi * real[index2];
        real[index2] = real[index1] - tr;
        imag[index2] = imag[index1] - ti;
        real[index1] += tr;
        imag[index1] += ti;
      }
    }
  }
}

function ifft(real, imag, size) {
  for (let i = 0; i < size; i++) imag[i] = -imag[i];
  fft(real, imag, size);
  const invSize = 1 / size;
  for (let i = 0; i < size; i++) {
    real[i] *= invSize;
    imag[i] = -imag[i] * invSize;
  }
}

function stftInto(signal, outReal, outImag, fftReal, fftImag, onProgress = null) {
  const scale = 1 / Math.sqrt(N_FFT);
  for (let frame = 0; frame < TARGET_FRAMES; frame++) {
    const offset = frame * HOP_SIZE;
    fftImag.fill(0);
    for (let sample = 0; sample < N_FFT; sample++) {
      fftReal[sample] = signal[offset + sample];
    }
    fft(fftReal, fftImag, N_FFT);
    for (let bin = 0; bin < N_FREQS; bin++) {
      const idx = bin * TARGET_FRAMES + frame;
      outReal[idx] = fftReal[bin] * scale;
      outImag[idx] = fftImag[bin] * scale;
    }
    if (onProgress && (frame % 24 === 0 || frame === TARGET_FRAMES - 1)) onProgress(frame + 1);
  }
}

function istftInto(realPart, imagPart, output, fftReal, fftImag) {
  output.fill(0);
  const scale = Math.sqrt(N_FFT); // (1 / sqrt(N_FFT)) * N_FFT
  for (let frame = 0; frame < TARGET_FRAMES; frame++) {
    const offset = frame * HOP_SIZE;
    fftReal[0] = realPart[frame];
    fftImag[0] = imagPart[frame];
    for (let bin = 1; bin < N_FREQS - 1; bin++) {
      const idx = bin * TARGET_FRAMES + frame;
      const r = realPart[idx];
      const im = imagPart[idx];
      fftReal[bin] = r;
      fftImag[bin] = im;
      fftReal[N_FFT - bin] = r;
      fftImag[N_FFT - bin] = -im;
    }
    const nyqIdx = (N_FREQS - 1) * TARGET_FRAMES + frame;
    fftReal[N_FREQS - 1] = realPart[nyqIdx];
    fftImag[N_FREQS - 1] = imagPart[nyqIdx];

    ifft(fftReal, fftImag, N_FFT);
    for (let sample = 0; sample < N_FFT; sample++) {
      output[offset + sample] += fftReal[sample] * scale;
    }
  }

  for (let i = 0; i < TARGET_PADDED; i++) {
    output[i] *= ISTFT_WINDOW_INV[i];
  }
}

async function separateJob(job) {
  const id = job.id;
  if (cancelledIds.has(id)) {
    cancelledIds.delete(id);
    send(id, "canceled", {});
    return;
  }

  activeJobId = id;
  const workerStartedAt = performance.now();
  let stftMs = 0;
  let inferenceMs = 0;
  let istftMs = 0;

  try {
    if (!job.left || !job.right) {
      throw new Error("The source audio buffers were not received.");
    }

    const left = new Float32Array(job.left);
    const right = new Float32Array(job.right);
    if (!left.length || left.length !== right.length) {
      throw new Error("The source audio is empty or has mismatched channels.");
    }

    const sessionInfo = await getSession(id);
    throwIfCancelled(id);

    const session = sessionInfo.session;
    const buf = getScratch();
    const totalLength = left.length;
    const chunkCount = Math.max(1, Math.ceil((totalLength - CHUNK_SIZE) / STRIDE) + 1);

    const leftRealPlane = buf.modelInputData.subarray(0, PLANE_SIZE);
    const leftImagPlane = buf.modelInputData.subarray(PLANE_SIZE, PLANE_SIZE * 2);
    const rightRealPlane = buf.modelInputData.subarray(PLANE_SIZE * 2, PLANE_SIZE * 3);
    const rightImagPlane = buf.modelInputData.subarray(PLANE_SIZE * 3, PLANE_SIZE * 4);
    const inputDims = [1, 4, N_FREQS, TARGET_FRAMES];

    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
      throwIfCancelled(id);
      const chunkStartedAt = performance.now();
      const start = chunkIndex * STRIDE;
      const chunkLength = Math.min(CHUNK_SIZE, totalLength - start);

      buf.leftPad.fill(0);
      buf.rightPad.fill(0);
      buf.leftPad.set(left.subarray(start, start + chunkLength));
      buf.rightPad.set(right.subarray(start, start + chunkLength));

      send(id, "progress", {
        stage: "stft",
        chunk: chunkIndex + 1,
        total: chunkCount,
      });

      const stftStart = performance.now();
      stftInto(buf.leftPad, leftRealPlane, leftImagPlane, buf.fftReal, buf.fftImag, (frame) => {
        send(id, "progress", { stage: "stft-progress", chunk: chunkIndex + 1, total: chunkCount, progress: Math.round((frame / TARGET_FRAMES) * 50) });
      });
      stftInto(buf.rightPad, rightRealPlane, rightImagPlane, buf.fftReal, buf.fftImag, (frame) => {
        send(id, "progress", { stage: "stft-progress", chunk: chunkIndex + 1, total: chunkCount, progress: 50 + Math.round((frame / TARGET_FRAMES) * 50) });
      });
      stftMs += performance.now() - stftStart;

      throwIfCancelled(id);
      send(id, "progress", {
        stage: "inference",
        chunk: chunkIndex + 1,
        total: chunkCount,
      });

      const inputTensor = new ort.Tensor("float32", buf.modelInputData, inputDims);
      const inferStart = performance.now();
      let result;
      try {
        result = await session.run({ spectrogram: inputTensor });
      } finally {
        inputTensor.dispose?.();
      }
      inferenceMs += performance.now() - inferStart;

      const separated = result?.separated;
      const expectedLength = SOURCES.length * 4 * PLANE_SIZE;
      if (!separated?.data || separated.data.length !== expectedLength) {
        separated?.dispose?.();
        throw new Error("SCNet returned an unexpected tensor layout.");
      }

      if (cancelledIds.has(id)) {
        separated.dispose?.();
        throw createAbortError();
      }

      const output = separated.data;
      const fadeLength = Math.min(OVERLAP, chunkLength);
      const weights = new Float32Array(chunkLength).fill(1);
      if (start > 0) {
        for (let i = 0; i < fadeLength; i++) weights[i] = (i + 1) / (fadeLength + 1);
      }
      if (start + chunkLength < totalLength) {
        for (let i = 0; i < fadeLength; i++) {
          weights[chunkLength - fadeLength + i] = 1 - ((i + 1) / (fadeLength + 1));
        }
      }

      const istftStart = performance.now();
      const chunkStems = {};
      const transferList = [];
      try {
        for (let sourceIndex = 0; sourceIndex < SOURCES.length; sourceIndex++) {
          const base = sourceIndex * 4 * PLANE_SIZE;
          istftInto(
            output.subarray(base, base + PLANE_SIZE),
            output.subarray(base + PLANE_SIZE, base + 2 * PLANE_SIZE),
            buf.istftOutLeft,
            buf.fftReal,
            buf.fftImag
          );
          istftInto(
            output.subarray(base + 2 * PLANE_SIZE, base + 3 * PLANE_SIZE),
            output.subarray(base + 3 * PLANE_SIZE, base + 4 * PLANE_SIZE),
            buf.istftOutRight,
            buf.fftReal,
            buf.fftImag
          );

          const stemLeft = new Float32Array(chunkLength);
          const stemRight = new Float32Array(chunkLength);
          for (let sample = 0; sample < chunkLength; sample++) {
            const w = weights[sample];
            stemLeft[sample] = buf.istftOutLeft[sample] * w;
            stemRight[sample] = buf.istftOutRight[sample] * w;
          }
          transferList.push(stemLeft.buffer, stemRight.buffer);
          chunkStems[SOURCES[sourceIndex]] = [stemLeft.buffer, stemRight.buffer];
        }
      } finally {
        separated.dispose?.();
      }
      istftMs += performance.now() - istftStart;

      transferList.push(weights.buffer);
      send(
        id,
        "chunk",
        {
          start,
          chunkLength,
          totalLength,
          stems: chunkStems,
          weights: weights.buffer,
        },
        transferList
      );
      send(id, "progress", {
        stage: "chunk-complete",
        chunk: chunkIndex + 1,
        total: chunkCount,
        durationMs: Math.round(performance.now() - chunkStartedAt),
      });

      // Yield briefly so cancel messages and progress events stay responsive between chunks.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const workerTotalMs = Math.round(performance.now() - workerStartedAt);
    send(id, "done", {
      model: "scnet",
      modelVersion: MODEL_VERSION,
      executionProvider: sessionInfo.executionProvider,
      wasmThreads: sessionInfo.wasmThreads,
      crossOriginIsolated: sessionInfo.crossOriginIsolated,
      modelCached: sessionInfo.modelCached,
      modelSessionReused: sessionInfo.modelSessionReused,
      sampleRate: SAMPLE_RATE,
      totalLength,
      metrics: {
        modelInitMs: sessionInfo.modelInitMs,
        stftMs: Math.round(stftMs),
        inferenceMs: Math.round(inferenceMs),
        istftMs: Math.round(istftMs),
        workerTotalMs,
        modelCached: sessionInfo.modelCached,
        modelSessionReused: sessionInfo.modelSessionReused,
        executionProvider: sessionInfo.executionProvider,
        wasmThreads: sessionInfo.wasmThreads,
        crossOriginIsolated: sessionInfo.crossOriginIsolated,
      },
    });
  } catch (error) {
    if (error?.name === "AbortError" || cancelledIds.has(id)) {
      send(id, "canceled", { message: error?.message || "Local SCNet separation canceled." });
    } else {
      throw error;
    }
  } finally {
    cancelledIds.delete(id);
    if (activeJobId === id) activeJobId = null;
  }
}

self.addEventListener("unhandledrejection", (event) => {
  const message = event.reason?.message || String(event.reason || "Unknown worker rejection.");
  if (activeJobId !== null) {
    send(activeJobId, "error", { message: "SCNet worker error: " + message });
    activeJobId = null;
  }
});

self.onmessage = (event) => {
  const data = event.data || {};
  if (data.type === "cancel") {
    if (data.id != null) cancelledIds.add(data.id);
    return;
  }

  jobQueue = jobQueue
    .then(() => separateJob(data))
    .catch((error) => {
      if (error?.name === "AbortError") {
        send(data.id, "canceled", { message: error.message });
      } else {
        send(data.id, "error", { message: error?.message || "SCNet source separation failed." });
      }
      if (activeJobId === data.id) activeJobId = null;
    });
};
