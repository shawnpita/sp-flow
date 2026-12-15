import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/ort.min.mjs";

const SAMPLE_RATE = 44100;
const SEGMENT_SAMPLES = Math.round(7.8 * SAMPLE_RATE);
const OVERLAP = Math.floor(SEGMENT_SAMPLES / 4);
const STRIDE = SEGMENT_SAMPLES - OVERLAP;
const MODEL_URLS = {
  htdemucs: "https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx",
  htdemucs_6s: "https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/main/htdemucs_6s_fp16weights.onnx"
};
const SOURCES = {
  htdemucs: ["drums", "bass", "other", "vocals"],
  htdemucs_6s: ["drums", "bass", "other", "vocals", "guitar", "piano"]
};

let modelSession = null;
let activeModel = "";
let jobQueue = Promise.resolve();

const send = (id, type, fields = {}, transfer = []) => {
  self.postMessage({ id, type, ...fields }, transfer);
};

async function getSession(id, model) {
  if (!MODEL_URLS[model]) throw new Error("Unsupported local Demucs model.");
  if (modelSession && activeModel === model) return modelSession;

  if (modelSession) {
    try { await modelSession.release(); } catch { /* release old graph */ }
    modelSession = null;
    activeModel = "";
  }

  send(id, "progress", { stage: "model", model });
  ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/";
  const cores = Number(self.navigator?.hardwareConcurrency) || 2;
  ort.env.wasm.numThreads = self.crossOriginIsolated
    ? Math.max(1, Math.min(4, cores))
    : 1;

  const nextSession = await ort.InferenceSession.create(MODEL_URLS[model], {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all"
  });
  if (!nextSession.inputNames.includes("mix") || !nextSession.outputNames.includes("stems")) {
    await nextSession.release();
    throw new Error("The downloaded ONNX model does not expose the expected Demucs inputs and outputs.");
  }
  modelSession = nextSession;
  activeModel = model;
  return modelSession;
}

function makeTransitionWindow() {
  const window = new Float32Array(SEGMENT_SAMPLES).fill(1);
  for (let i = 0; i < OVERLAP; i++) {
    const fade = i / OVERLAP;
    window[i] = fade;
    window[SEGMENT_SAMPLES - 1 - i] = fade;
  }
  return window;
}

async function separateJob(job) {
  const { id, model } = job;
  if (!job.left || !job.right) throw new Error("The source audio buffers were not received.");
  const left = new Float32Array(job.left);
  const right = new Float32Array(job.right);
  if (!left.length || left.length !== right.length) throw new Error("The source audio is empty or has mismatched channels.");

  const session = await getSession(id, model);
  const sources = SOURCES[model];
  const totalLength = left.length;
  const chunkCount = Math.max(1, Math.ceil(totalLength / STRIDE));
  const output = Object.fromEntries(sources.map((name) => [
    name,
    [new Float32Array(totalLength), new Float32Array(totalLength)]
  ]));
  const weights = new Float32Array(totalLength);
  const window = makeTransitionWindow();
  const chunkBuffer = new Float32Array(2 * SEGMENT_SAMPLES);

  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
    const start = chunkIndex * STRIDE;
    const end = Math.min(start + SEGMENT_SAMPLES, totalLength);
    const chunkLength = end - start;
    chunkBuffer.fill(0);
    chunkBuffer.set(left.subarray(start, end), 0);
    chunkBuffer.set(right.subarray(start, end), SEGMENT_SAMPLES);

    send(id, "progress", {
      stage: "chunk",
      chunk: chunkIndex + 1,
      total: chunkCount,
      model
    });

    const inputTensor = new ort.Tensor("float32", chunkBuffer, [1, 2, SEGMENT_SAMPLES]);
    let result;
    try {
      result = await session.run({ mix: inputTensor });
    } finally {
      inputTensor.dispose?.();
    }

    const stemTensor = result?.stems;
    const dimensions = stemTensor?.dims || [];
    if (!stemTensor?.data || dimensions.length !== 4 || dimensions[1] !== sources.length || dimensions[2] !== 2 || dimensions[3] !== SEGMENT_SAMPLES) {
      stemTensor?.dispose?.();
      throw new Error("Demucs returned an unexpected stem layout.");
    }
    const stemData = stemTensor.data;
    const rowSize = 2 * SEGMENT_SAMPLES;

    for (let row = 0; row < sources.length; row++) {
      const pair = output[sources[row]];
      for (let channel = 0; channel < 2; channel++) {
        const base = row * rowSize + channel * SEGMENT_SAMPLES;
        const target = pair[channel];
        for (let sample = 0; sample < chunkLength; sample++) {
          target[start + sample] += stemData[base + sample] * window[sample];
        }
      }
    }
    for (let sample = 0; sample < chunkLength; sample++) {
      weights[start + sample] += window[sample];
    }
    stemTensor.dispose?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  for (const name of sources) {
    for (const channel of output[name]) {
      for (let sample = 0; sample < totalLength; sample++) {
        channel[sample] /= Math.max(weights[sample], 1e-8);
      }
    }
  }

  const transferable = {};
  const transferList = [];
  for (const name of sources) {
    transferable[name] = output[name].map((channel) => {
      transferList.push(channel.buffer);
      return channel.buffer;
    });
  }
  send(id, "done", { model, stems: transferable, sampleRate: SAMPLE_RATE }, transferList);
}

self.onmessage = (event) => {
  const job = event.data || {};
  jobQueue = jobQueue
    .then(() => separateJob(job))
    .catch((error) => {
      send(job.id, "error", { message: error?.message || "Local Demucs separation failed." });
    });
};
