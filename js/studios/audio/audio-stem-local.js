let worker = null;
let requestId = 0;
const pending = new Map();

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
    if (message.type === "error") {
      pending.delete(message.id);
      item.reject(new Error(message.message || "Local Demucs separation failed."));
      return;
    }
    if (message.type === "done") {
      pending.delete(message.id);
      const stems = Object.fromEntries(Object.entries(message.stems || {}).map(([name, channels]) => [
        name,
        channels.map((buffer) => new Float32Array(buffer))
      ]));
      item.resolve({ model: message.model, sampleRate: message.sampleRate, stems });
    }
  });
  worker.addEventListener("error", (event) => {
    const error = new Error(event.message || "The local Demucs worker stopped unexpectedly.");
    rejectPending(error);
    worker?.terminate();
    worker = null;
  });
  return worker;
}

export function separateDemucsInBrowser(channels, model = "htdemucs", onProgress = null) {
  if (!["htdemucs", "htdemucs_6s"].includes(model)) {
    return Promise.reject(new Error("Choose a supported local Demucs model."));
  }
  if (!Array.isArray(channels) || !channels[0]?.length) {
    return Promise.reject(new Error("No audio was supplied for local separation."));
  }

  // Transfer the existing buffers whenever possible. The caller does not need
  // them after this request, and avoiding another full-song copy saves RAM.
  const left = channels[0] instanceof Float32Array ? channels[0] : Float32Array.from(channels[0]);
  const rightSource = channels[1] || channels[0];
  const right = rightSource instanceof Float32Array ? rightSource : Float32Array.from(rightSource);
  if (left.length !== right.length) {
    return Promise.reject(new Error("The left and right audio channels have different lengths."));
  }

  const id = ++requestId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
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
