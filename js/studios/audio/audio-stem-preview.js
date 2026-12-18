let nextId = 0;

export function separateInstantPreviewInBrowser(channels, {
  sampleRate = 44100,
  signal = null,
  onProgress = null,
} = {}) {
  if (!Array.isArray(channels) || !channels[0]?.length) {
    return Promise.reject(new Error("No audio was supplied for the quick stem preview."));
  }
  if (signal?.aborted) {
    const error = new Error("Quick stem preview canceled.");
    error.name = "AbortError";
    return Promise.reject(error);
  }

  const left = channels[0] instanceof Float32Array ? channels[0].slice() : Float32Array.from(channels[0]);
  const rightSource = channels[1] || channels[0];
  const right = rightSource instanceof Float32Array ? rightSource.slice() : Float32Array.from(rightSource);
  if (left.length !== right.length) {
    return Promise.reject(new Error("The left and right preview channels have different lengths."));
  }

  return new Promise((resolve, reject) => {
    const id = ++nextId;
    let worker;
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener?.("abort", onAbort);
      worker?.terminate();
      worker = null;
    };
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const onAbort = () => {
      try { worker?.postMessage({ type: "cancel", id }); } catch { /* worker may already be closed */ }
      const error = new Error("Quick stem preview canceled.");
      error.name = "AbortError";
      finish(reject, error);
    };

    try {
      worker = new Worker(new URL("./audio-stem-preview-worker.js", import.meta.url), {
        type: "module",
        name: "sp-flow-audio-preview",
      });
      worker.addEventListener("message", (event) => {
        const message = event.data || {};
        if (message.id !== id || settled) return;
        if (message.type === "progress") {
          onProgress?.(message);
        } else if (message.type === "done") {
          const stems = Object.fromEntries(
            Object.entries(message.stems || {}).map(([name, pair]) => [
              name,
              pair.map((buffer) => new Float32Array(buffer)),
            ])
          );
          finish(resolve, {
            model: "fast_preview",
            modelVersion: "spectral_preview_v1",
            sampleRate: Number(message.sampleRate) || sampleRate,
            stems,
            metrics: { previewMs: Number(message.previewMs) || 0, executionProvider: "cpu-preview" },
          });
        } else if (message.type === "error") {
          finish(reject, new Error(message.message || "Quick stem preview failed."));
        }
      });
      worker.addEventListener("error", (event) => {
        finish(reject, new Error(event.message || "The quick stem preview worker stopped unexpectedly."));
      });
      signal?.addEventListener?.("abort", onAbort, { once: true });
      worker.postMessage({ type: "run", id, left: left.buffer, right: right.buffer, sampleRate }, [left.buffer, right.buffer]);
    } catch (error) {
      finish(reject, error);
    }
  });
}
