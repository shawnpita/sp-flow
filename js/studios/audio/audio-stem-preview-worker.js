import { separateStems } from "./audio-stems.js";

const send = (id, type, fields = {}, transfer = []) => {
  self.postMessage({ id, type, ...fields }, transfer);
};

self.addEventListener("message", (event) => {
  const message = event.data || {};
  if (message.type !== "run") return;
  const { id, left, right, sampleRate = 44100 } = message;

  // Yield once so the UI can show the preview state before DSP begins.
  setTimeout(() => {
    try {
      if (!left || !right) throw new Error("The preview audio buffers were not received.");
      const L = new Float32Array(left);
      const R = new Float32Array(right);
      if (!L.length || L.length !== R.length) {
        throw new Error("The preview audio is empty or has mismatched channels.");
      }

      send(id, "progress", { stage: "preview", sampleRate });
      const startedAt = performance.now();
      const separated = separateStems([L, R], Number(sampleRate) || 44100);
      const otherLeft = new Float32Array(L.length);
      const otherRight = new Float32Array(L.length);
      const backing = separated.backingVoice;
      const harmonic = separated.guitarKeys;
      for (let i = 0; i < L.length; i++) {
        otherLeft[i] = backing[0][i] + harmonic[0][i];
        otherRight[i] = backing[1][i] + harmonic[1][i];
      }

      const stems = {
        vocals: separated.mainVoice,
        drums: separated.drums,
        bass: separated.bass,
        other: [otherLeft, otherRight],
      };
      const transfer = [];
      const buffers = {};
      for (const [name, pair] of Object.entries(stems)) {
        buffers[name] = pair.map((channel) => {
          transfer.push(channel.buffer);
          return channel.buffer;
        });
      }
      send(id, "done", {
        sampleRate: Number(sampleRate) || 44100,
        previewMs: Math.round(performance.now() - startedAt),
        stems: buffers,
      }, transfer);
    } catch (error) {
      send(id, "error", { message: error?.message || "Quick stem preview failed." });
    }
  }, 0);
});
