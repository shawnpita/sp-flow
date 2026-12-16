import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.webgpu.min.mjs";

const SAMPLE_RATE = 44100;
const N_FFT = 4096;
const HOP_SIZE = 1024;
const CHUNK_SIZE = 485100;
const OVERLAP = 2048;
const STRIDE = CHUNK_SIZE - OVERLAP;
const N_FREQS = N_FFT / 2 + 1;
const TARGET_PADDED = (476 - 1) * HOP_SIZE + N_FFT;
const MODEL_URL = "https://huggingface.co/elicwhite/scnet-browser-onnx/resolve/main/scnet_base.onnx";
const SOURCES = ["drums", "bass", "other", "vocals"];

// Cache the FFT permutation and twiddle factors once. Recomputing sin/cos inside
// every frame was an avoidable CPU cost and did not improve separation quality.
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
  const angle = -2 * Math.PI * i / N_FFT;
  FFT_COS[i] = Math.cos(angle);
  FFT_SIN[i] = Math.sin(angle);
}

let modelSession = null;
let activeExecutionProvider = "wasm";
let modelLoadElapsedMs = 0;
let activeJobId = null;
let jobQueue = Promise.resolve();

const send = (id, type, fields = {}, transfer = []) => {
  self.postMessage({ id, type, ...fields }, transfer);
};

async function getSession(id) {
  if (modelSession) {
    modelLoadElapsedMs = 0;
    send(id, "progress", { stage: "model-ready", elapsedMs: 0, cached: true, executionProvider: activeExecutionProvider });
    return modelSession;
  }

  const modelStartedAt = performance.now();
  send(id, "progress", { stage: "model" });
  ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/";
  ort.env.wasm.simd = true;
  const cores = Number(self.navigator?.hardwareConcurrency) || 2;
  ort.env.wasm.numThreads = self.crossOriginIsolated
    ? Math.max(1, Math.min(4, cores))
    : 1;

  const canUseWebGPU = Boolean(self.navigator?.gpu);
  const providers = canUseWebGPU ? ["webgpu", "wasm"] : ["wasm"];
  let nextSession;
  try {
    nextSession = await ort.InferenceSession.create(MODEL_URL, {
      executionProviders: providers,
      graphOptimizationLevel: "all",
      enableCpuMemArena: true,
      enableMemPattern: true
    });
    activeExecutionProvider = canUseWebGPU ? "webgpu + wasm fallback" : "wasm";
  } catch (error) {
    if (!canUseWebGPU) throw error;
    send(id, "progress", { stage: "model-fallback" });
    nextSession = await ort.InferenceSession.create(MODEL_URL, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
      enableCpuMemArena: true,
      enableMemPattern: true
    });
    activeExecutionProvider = "wasm fallback";
  }

  if (!nextSession.inputNames.includes("spectrogram") || !nextSession.outputNames.includes("separated")) {
    await nextSession.release();
    throw new Error("The SCNet model does not expose the expected spectrogram/separated tensors.");
  }
  modelSession = nextSession;
  modelLoadElapsedMs = performance.now() - modelStartedAt;
  send(id, "progress", {
    stage: "model-ready",
    elapsedMs: modelLoadElapsedMs,
    cached: false,
    executionProvider: activeExecutionProvider
  });
  return modelSession;
}

function fft(real, imag, size) {
  for (let i = 0; i < size; i++) {
    const j = FFT_BIT_REVERSE[i];
    if (i < j) {
      let temp = real[i]; real[i] = real[j]; real[j] = temp;
      temp = imag[i]; imag[i] = imag[j]; imag[j] = temp;
    }
  }

  for (let length = 2; length <= size; length *= 2) {
    const half = length / 2;
    const tableStride = N_FFT / length;
    for (let i = 0; i < size; i += length) {
      for (let k = 0; k < half; k++) {
        const tableIndex = k * tableStride;
        const wr = FFT_COS[tableIndex], wi = FFT_SIN[tableIndex];
        const index1 = i + k, index2 = i + k + half;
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
  for (let i = 0; i < size; i++) {
    real[i] /= size;
    imag[i] = -imag[i] / size;
  }
}

function stft(signal) {
  const frameCount = Math.floor((signal.length - N_FFT) / HOP_SIZE) + 1;
  const realPart = new Float32Array(N_FREQS * frameCount);
  const imagPart = new Float32Array(N_FREQS * frameCount);
  const scale = 1 / Math.sqrt(N_FFT);
  const real = new Float32Array(N_FFT);
  const imag = new Float32Array(N_FFT);

  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * HOP_SIZE;
    real.fill(0);
    imag.fill(0);
    for (let sample = 0; sample < N_FFT; sample++) real[sample] = signal[offset + sample];
    fft(real, imag, N_FFT);
    for (let bin = 0; bin < N_FREQS; bin++) {
      realPart[bin * frameCount + frame] = real[bin] * scale;
      imagPart[bin * frameCount + frame] = imag[bin] * scale;
    }
  }
  return { real: realPart, imag: imagPart, nFreqs: N_FREQS, nFrames: frameCount };
}

function istft(realPart, imagPart, frameCount) {
  const outputLength = (frameCount - 1) * HOP_SIZE + N_FFT;
  const output = new Float32Array(outputLength);
  const windowSum = new Float32Array(outputLength);
  const scale = 1 / Math.sqrt(N_FFT);
  const real = new Float32Array(N_FFT);
  const imag = new Float32Array(N_FFT);

  for (let frame = 0; frame < frameCount; frame++) {
    const offset = frame * HOP_SIZE;
    real.fill(0);
    imag.fill(0);
    for (let bin = 0; bin < N_FREQS; bin++) {
      real[bin] = realPart[bin * frameCount + frame];
      imag[bin] = imagPart[bin * frameCount + frame];
    }
    for (let bin = 1; bin < N_FREQS - 1; bin++) {
      real[N_FFT - bin] = real[bin];
      imag[N_FFT - bin] = -imag[bin];
    }
    ifft(real, imag, N_FFT);
    for (let sample = 0; sample < N_FFT; sample++) {
      output[offset + sample] += real[sample] * scale * N_FFT;
      windowSum[offset + sample] += 1;
    }
  }

  for (let i = 0; i < outputLength; i++) {
    if (windowSum[i] > 0) output[i] /= windowSum[i];
  }
  return output;
}

function makeModelInput(leftStft, rightStft) {
  const frameCount = leftStft.nFrames;
  const planeSize = N_FREQS * frameCount;
  const data = new Float32Array(4 * planeSize);
  data.set(leftStft.real, 0);
  data.set(leftStft.imag, planeSize);
  data.set(rightStft.real, planeSize * 2);
  data.set(rightStft.imag, planeSize * 3);
  return { data, dims: [1, 4, N_FREQS, frameCount] };
}

function extractStem(output, sourceIndex, frameCount, padding) {
  const planeSize = N_FREQS * frameCount;
  const base = sourceIndex * 4 * planeSize;
  const left = istft(
    output.subarray(base, base + planeSize),
    output.subarray(base + planeSize, base + 2 * planeSize),
    frameCount
  );
  const right = istft(
    output.subarray(base + 2 * planeSize, base + 3 * planeSize),
    output.subarray(base + 3 * planeSize, base + 4 * planeSize),
    frameCount
  );
  const trimLength = Math.max(0, left.length - padding);
  return {
    left: left.subarray(0, trimLength),
    right: right.subarray(0, trimLength)
  };
}

async function separateJob(job) {
  const id = job.id;
  activeJobId = id;
  if (!job.left || !job.right) throw new Error("The source audio buffers were not received.");

  const left = new Float32Array(job.left);
  const right = new Float32Array(job.right);
  if (!left.length || left.length !== right.length) {
    throw new Error("The source audio is empty or has mismatched channels.");
  }

  const workerStartedAt = performance.now();
  const session = await getSession(id);
  const totalLength = left.length;
  const chunkCount = Math.max(1, Math.ceil((totalLength - CHUNK_SIZE) / STRIDE) + 1);
  let totalStftMs = 0;
  let totalInferenceMs = 0;

  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
    const start = chunkIndex * STRIDE;
    const chunkLength = Math.min(CHUNK_SIZE, totalLength - start);
    const leftPad = new Float32Array(TARGET_PADDED);
    const rightPad = new Float32Array(TARGET_PADDED);
    leftPad.set(left.subarray(start, start + chunkLength));
    rightPad.set(right.subarray(start, start + chunkLength));
    const padding = TARGET_PADDED - chunkLength;

    send(id, "progress", {
      stage: "stft",
      chunk: chunkIndex + 1,
      total: chunkCount
    });

    const stftStartedAt = performance.now();
    const leftStft = stft(leftPad);
    const rightStft = stft(rightPad);
    const modelInput = makeModelInput(leftStft, rightStft);
    const inputTensor = new ort.Tensor("float32", modelInput.data, modelInput.dims);
    const stftMs = performance.now() - stftStartedAt;
    totalStftMs += stftMs;
    send(id, "progress", {
      stage: "stft-ready",
      chunk: chunkIndex + 1,
      total: chunkCount,
      elapsedMs: stftMs
    });

    send(id, "progress", {
      stage: "inference",
      chunk: chunkIndex + 1,
      total: chunkCount
    });

    let result;
    const inferenceStartedAt = performance.now();
    try {
      result = await session.run({ spectrogram: inputTensor });
    } finally {
      inputTensor.dispose?.();
    }
    const inferenceMs = performance.now() - inferenceStartedAt;
    totalInferenceMs += inferenceMs;
    send(id, "progress", {
      stage: "inference-ready",
      chunk: chunkIndex + 1,
      total: chunkCount,
      elapsedMs: inferenceMs
    });

    const separated = result?.separated;
    const frameCount = leftStft.nFrames;
    const expectedLength = SOURCES.length * 4 * N_FREQS * frameCount;
    if (!separated?.data || separated.data.length !== expectedLength) {
      separated?.dispose?.();
      throw new Error("SCNet returned an unexpected tensor layout.");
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

    const chunkStems = {};
    const transferList = [];
    for (let sourceIndex = 0; sourceIndex < SOURCES.length; sourceIndex++) {
      const extracted = extractStem(output, sourceIndex, frameCount, padding);
      const stemLeft = new Float32Array(chunkLength);
      const stemRight = new Float32Array(chunkLength);
      for (let sample = 0; sample < chunkLength; sample++) {
        stemLeft[sample] = extracted.left[sample] * weights[sample];
        stemRight[sample] = extracted.right[sample] * weights[sample];
      }
      transferList.push(stemLeft.buffer, stemRight.buffer);
      chunkStems[SOURCES[sourceIndex]] = [stemLeft.buffer, stemRight.buffer];
    }

    const chunkWeights = weights;
    transferList.push(chunkWeights.buffer);
    separated.dispose?.();

    send(id, "chunk", {
      start,
      chunkLength,
      totalLength,
      stems: chunkStems,
      weights: chunkWeights.buffer
    }, transferList);

    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  send(id, "done", {
    model: "scnet",
    executionProvider: activeExecutionProvider,
    sampleRate: SAMPLE_RATE,
    totalLength,
    metrics: {
      workerElapsedMs: performance.now() - workerStartedAt,
      stftMs: totalStftMs,
      inferenceMs: totalInferenceMs,
      chunkCount,
      modelLoadMs: modelLoadElapsedMs
    }
  });
  activeJobId = null;
}

self.addEventListener("unhandledrejection", (event) => {
  const message = event.reason?.message || String(event.reason || "Unknown worker rejection.");
  if (activeJobId !== null) {
    send(activeJobId, "error", { message: "SCNet worker error: " + message });
    activeJobId = null;
  }
});

self.onmessage = (event) => {
  const job = event.data || {};
  jobQueue = jobQueue
    .then(() => separateJob(job))
    .catch((error) => {
      send(job.id, "error", { message: error?.message || "SCNet source separation failed." });
      if (activeJobId === job.id) activeJobId = null;
    });
};
