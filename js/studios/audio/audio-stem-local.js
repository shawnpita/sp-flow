let worker = null;
let requestId = 0;
const pending = new Map();

const SAMPLE_RATE = 44100;
const SOURCES = ["drums", "bass", "other", "vocals"];
const CHUNK_SIZE = 485100;
const OVERLAP = 2048;
const STRIDE = CHUNK_SIZE - OVERLAP;

function createAbortError(message = "Local SCNet separation canceled.") {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function rejectPending(error) {
  for (const item of pending.values()) {
    item.cleanupSignal?.();
    item.stems = null;
    item.weights = null;
    item.reject(error);
  }
  pending.clear();
}

function releaseJobBuffers(item) {
  if (!item) return;
  item.cleanupSignal?.();
  item.stems = null;
  item.weights = null;
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./audio-stem-worker.js", import.meta.url), {
    type: "module",
    name: "sp-flow-local-scnet",
  });

  worker.addEventListener("message", (event) => {
    const message = event.data || {};
    const item = pending.get(message.id);
    if (!item) return;

    if (message.type === "progress") {
      item.stage = message.stage || item.stage;
      item.onProgress?.(message);
      return;
    }

    if (message.type === "canceled") {
      pending.delete(message.id);
      releaseJobBuffers(item);
      item.reject(createAbortError(message.message || "Local SCNet separation canceled."));
      return;
    }

    if (message.type === "chunk") {
      try {
        if (!item.stems || !item.weights) return;
        const weights = new Float32Array(message.weights);
        for (const name of item.sources) {
          const pair = message.stems?.[name];
          if (!pair || pair.length !== 2) {
            throw new Error("SCNet did not return both channels for the " + name + " stem.");
          }
          for (let channel = 0; channel < 2; channel++) {
            const values = new Float32Array(pair[channel]);
            const destination = item.stems[name][channel];
            for (let sample = 0; sample < message.chunkLength; sample++) {
              destination[message.start + sample] += values[sample];
            }
          }
        }
        for (let sample = 0; sample < message.chunkLength; sample++) {
          item.weights[message.start + sample] += weights[sample];
        }
        item.chunksReceived++;
        item.onProgress?.({
          stage: "merge",
          chunk: item.chunksReceived,
          total: item.chunkCount,
        });
      } catch (error) {
        pending.delete(message.id);
        releaseJobBuffers(item);
        item.reject(error);
      }
      return;
    }

    if (message.type === "error") {
      pending.delete(message.id);
      releaseJobBuffers(item);
      item.reject(new Error(message.message || "SCNet source separation failed."));
      return;
    }

    if (message.type === "done") {
      pending.delete(message.id);
      item.cleanupSignal?.();
      try {
        if (item.chunksReceived !== item.chunkCount) {
          throw new Error("SCNet finished without returning every audio chunk.");
        }
        for (const name of item.sources) {
          for (const channel of item.stems[name]) {
            for (let sample = 0; sample < item.totalLength; sample++) {
              channel[sample] /= Math.max(item.weights[sample], 1e-8);
            }
          }
        }
        const finishedStems = item.stems;
        const totalLength = item.totalLength;
        item.weights = null;
        item.stems = null;
        item.resolve({
          model: "scnet",
          modelVersion: message.modelVersion || "scnet_base_onnx_v1",
          sampleRate: message.sampleRate || SAMPLE_RATE,
          stems: finishedStems,
          metrics: {
            ...(message.metrics || {}),
            totalLength,
            audioDurationSec: totalLength / (message.sampleRate || SAMPLE_RATE),
          },
        });
      } catch (error) {
        releaseJobBuffers(item);
        item.reject(error);
      }
    }
  });

  worker.addEventListener("messageerror", () => {
    const error = new Error("SCNet returned data the browser could not decode. Reload the studio and try again.");
    rejectPending(error);
    worker?.terminate();
    worker = null;
  });

  worker.addEventListener("error", (event) => {
    const details = [event.message, event.filename, event.lineno ? "line " + event.lineno : ""]
      .filter(Boolean)
      .join(" · ");
    const stage = Array.from(pending.values()).map((item) => item.stage || "startup")[0] || "startup";
    const error = new Error(
      details
        ? "SCNet worker crashed during " + stage + ": " + details
        : "SCNet's browser worker stopped during " + stage + ". Chrome did not provide a more specific error. This points to a browser/ONNX runtime failure, not the length of your song."
    );
    rejectPending(error);
    worker?.terminate();
    worker = null;
  });

  return worker;
}

export function hasActiveSCNetJob() {
  return pending.size > 0;
}

export function cancelSCNetJob(id) {
  const item = pending.get(id);
  if (!item) return false;
  pending.delete(id);
  releaseJobBuffers(item);
  try {
    worker?.postMessage({ type: "cancel", id });
  } catch { /* ignore */ }
  item.reject(createAbortError("Local SCNet separation canceled."));
  return true;
}

export function cancelAllSCNetJobs() {
  for (const id of [...pending.keys()]) {
    cancelSCNetJob(id);
  }
}

export function separateSCNetInBrowser(channels, optionsOrProgress = null) {
  if (!Array.isArray(channels) || !channels[0]?.length) {
    return Promise.reject(new Error("No audio was supplied for local SCNet separation."));
  }
  if (pending.size > 0) {
    return Promise.reject(
      new Error("A local SCNet separation is already running. Wait for it to finish or cancel it before starting another track.")
    );
  }

  const onProgress = typeof optionsOrProgress === "function"
    ? optionsOrProgress
    : optionsOrProgress?.onProgress || null;
  const signal = typeof optionsOrProgress === "object" && optionsOrProgress ? optionsOrProgress.signal || null : null;
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }

  const left = channels[0] instanceof Float32Array ? channels[0] : Float32Array.from(channels[0]);
  const rightSource = channels[1] || channels[0];
  const right = rightSource instanceof Float32Array ? rightSource : Float32Array.from(rightSource);
  if (left.length !== right.length) {
    return Promise.reject(new Error("The left and right audio channels have different lengths."));
  }

  const id = ++requestId;
  const totalLength = left.length;
  const chunkCount = Math.max(1, Math.ceil((totalLength - CHUNK_SIZE) / STRIDE) + 1);
  const stems = Object.fromEntries(
    SOURCES.map((name) => [name, [new Float32Array(totalLength), new Float32Array(totalLength)]])
  );
  const weights = new Float32Array(totalLength);

  return new Promise((resolve, reject) => {
    const item = {
      resolve,
      reject,
      onProgress,
      sources: SOURCES,
      stems,
      weights,
      totalLength,
      chunkCount,
      chunksReceived: 0,
      stage: "startup",
      cleanupSignal: null,
    };

    if (signal && typeof signal.addEventListener === "function") {
      const onAbort = () => cancelSCNetJob(id);
      signal.addEventListener("abort", onAbort, { once: true });
      item.cleanupSignal = () => signal.removeEventListener("abort", onAbort);
    }

    pending.set(id, item);
    try {
      getWorker().postMessage(
        {
          id,
          left: left.buffer,
          right: right.buffer,
        },
        [left.buffer, right.buffer]
      );
    } catch (error) {
      pending.delete(id);
      releaseJobBuffers(item);
      reject(error);
    }
  });
}

export function disposeSCNetWorker() {
  if (worker) worker.terminate();
  worker = null;
  rejectPending(new Error("Local SCNet processing stopped because the Audio Remix Studio closed."));
}
