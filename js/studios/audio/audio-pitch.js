import { timeStretchChannels } from "./audio-stretch.js";

// Reads x at `step` samples per output sample (linear interpolation). step > 1 = shorter and higher.
export function resample(x, step) {
  if (!x.length || Math.abs(step - 1) < 1e-9) return x.slice();
  const n = Math.max(1, Math.floor((x.length - 1) / step) + 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * step, j = Math.floor(p), f = p - j;
    out[i] = x[j] + ((x[j + 1] ?? x[j]) - x[j]) * f;
  }
  return out;
}

// Independent controls: tempo 2 = twice as fast, semitones +12 = one octave up. Either can change alone.
// Stretch by tempo/pitch, then resample by pitch: pitch moves by `pitch`, duration ends at 1/tempo.
export function transformAudio(channels, { tempo = 1, semitones = 0 } = {}) {
  const pitch = 2 ** (semitones / 12);
  const rate = tempo / pitch;
  let out = Math.abs(rate - 1) > 1e-6 ? timeStretchChannels(channels, rate) : channels;
  if (Math.abs(pitch - 1) > 1e-6) out = out.map((c) => resample(c, pitch));
  return out === channels ? channels.map((c) => c.slice()) : out;
}
