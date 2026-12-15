let worker = null;
let requestId = 0;
const pending = new Map();

const MODEL_SOURCES = {
  htdemucs: ["drums", "bass", "other", "vocals"],
  htdemucs_6s: ["drums", "bass", "other", "vocals", "guitar", "piano"]
};

function rejectPending(error) {
  for (const item of pending.values()) item.reject(error);
  pending.clear();
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./audio-stem-worker.js", import.meta.url), {
    type: "module",
    name: "sp-flow-local-demucs"
  });
  worker.addEventListener("message", (event) => {
    const message = event.data || {};
    const item = pending.get(message.id);
    if (!item) return;

    if (message.type === "progress") {
      item.onProgress?.(message);
      return;
    }
    if (message.type === "chunk") {
      try {
        const weights = new Float32Array(message.weights);
        for (const name of item.sources) {
          const pair = message.stems?.[name];
          if (!pair || pair.length !== 2) throw new Error("The " + name + " stem chunk was missing.");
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
        item.onProgress?.({
          stage: "merge",
          chunk: item.chunksReceived + 1,
          total: item.chunkCount
        });
        item.chunksReceived++;
      } catch (error) {
        pending.delete(message.id);
        item.reject(error);
      }
      return;
    }
    if (message.type === "error") {
      pending.delete(message.id);
      item.reject(new Error(message.message || "Local Demucs separation failed."));
      return;
    }
    if (message.type === "done") {
      pending.delete(message.id);
      try {
        if (item.chunksReceived !== item.chunkCount) {
          throw new Error("Demucs finished without returning every audio chunk.");
        }
        for (const name of item.sources) {
          for (const channel of item.stems[name]) {
            for (let sample = 0; sample < item.totalLength; sample++) {
              channel[sample] /= Math.max(item.weights[sample], 1e-8);
            }
          }
        }
        item.resolve({
          model: message.model,
          sampleRate: message.sampleRate,
          stems: item.stems
        });
      } catch (error) {
        item.reject(error);
      }
    }
  });
  worker.addEventListener("messageerror", () => {
    const error = new Error("The Demucs worker sent data the browser could not decode. Try a shorter song or reload the studio.");
    rejectPending(error);
    worker?.terminate();
    worker = null;
  });
  worker.addEventListener("error", (event) => {
    const details = [event.message, event.filename, event.lineno ? "line " + event.lineno : ""]
      .filter(Boolean).join(" · ");
    const error = new Error(details
      ? "Demucs worker crashed: " + details
      : "The browser terminated the Demucs worker. This can happen when the model or audio exceeds available memory; close other tabs and retry with a shorter song.");
    rejectPending(error);
    worker?.terminate();
    worker = null;
  });
  return worker;
}

export function separateDemucsInBrowser(channels, model = "htdemucs", onProgress = null) {
  if (!MODEL_SOURCES[model]) {
    return Promise.reject(new Error("Choose a supported local Demucs model."));
  }
  if (!Array.isArray(channels) || !channels[0]?.length) {
    return Promise.reject(new Error("No audio was supplied for local separation."));
  }

  // Transfer the existing buffers whenever possible. This avoids making a
  // second full-song copy before the worker starts.
  const left = channels[0] instanceof Float32Array ? channels[0] : Float32Array.from(channels[0]);
  const rightSource = channels[1] || channels[0];
  const right = rightSource instanceof Float32Array ? rightSource : Float32Array.from(rightSource);
  if (left.length !== right.length) {
    return Promise.reject(new Error("The left and right audio channels have different lengths."));
  }

  const id = ++requestId;
  const totalLength = left.length;
  const sources = MODEL_SOURCES[model];
  const chunkCount = Math.max(1, Math.ceil(totalLength / (Math.round(7.8 * 44100) * 0.75)));
  const stems = Object.fromEntries(sources.map((name) => [
    name,
    [new Float32Array(totalLength), new Float32Array(totalLength)]
  ]));
  const weights = new Float32Array(totalLength);

  return new Promise((resolve, reject) => {
    pending.set(id, {
      resolve,
      reject,
      onProgress,
      sources,
      stems,
      weights,
      totalLength,
      chunkCount,
      chunksReceived: 0
    });
    try {
      getWorker().postMessage({
        id,
        model,
        left: left.buffer,
        right: right.buffer
      }, [left.buffer, right.buffer]);
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}

export function disposeDemucsBrowserWorker() {
  if (worker) worker.terminate();
  worker = null;
  rejectPending(new Error("Local Demucs was stopped because the Audio Remix Studio closed."));
}
