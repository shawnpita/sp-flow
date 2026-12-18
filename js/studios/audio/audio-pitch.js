import { timeStretchChannels } from "./audio-stretch.js";

// Windowed-sinc resampling avoids the high-frequency loss and aliasing caused by linear interpolation.
// A compact Blackman-windowed kernel keeps offline rendering practical for full songs.
const SINC_RADIUS = 8;
const TWO_PI = 2 * Math.PI;

function sinc(value) {
  if (Math.abs(value) < 1e-8) return 1;
  const angle = Math.PI * value;
  return Math.sin(angle) / angle;
}

export function resample(x, step) {
  if (!x?.length) return new Float32Array(0);
  if (!(step > 0) || !Number.isFinite(step)) throw new RangeError("Resample step must be a positive finite number");
  if (Math.abs(step - 1) < 1e-9) return x.slice();

  const outputLength = Math.max(1, Math.floor((x.length - 1) / step) + 1);
  const output = new Float32Array(outputLength);
  const cutoff = Math.min(1, 1 / step);
  const radius = SINC_RADIUS / cutoff;

  for (let i = 0; i < outputLength; i++) {
    const position = i * step;
    const center = Math.floor(position);
    const first = Math.max(0, Math.ceil(position - radius));
    const last = Math.min(x.length - 1, Math.floor(position + radius));
    let weighted = 0;
    let weightSum = 0;

    for (let sample = first; sample <= last; sample++) {
      const distance = position - sample;
      const normalized = distance / radius;
      if (Math.abs(normalized) >= 1) continue;
      const window = 0.42 + 0.5 * Math.cos(Math.PI * normalized) + 0.08 * Math.cos(TWO_PI * normalized);
      const weight = cutoff * sinc(distance * cutoff) * window;
      weighted += x[sample] * weight;
      weightSum += weight;
    }
    output[i] = Math.abs(weightSum) > 1e-8 ? weighted / weightSum : (x[center] || 0);
  }
  return output;
}

// Tempo and pitch remain independent: time-stretch first, then high-quality pitch resampling.
export function transformAudio(channels, { tempo = 1, semitones = 0 } = {}) {
  if (!Array.isArray(channels) || !channels.length) return [];
  const safeTempo = Number(tempo);
  const safeSemitones = Number(semitones);
  if (!(safeTempo > 0) || !Number.isFinite(safeTempo) || !Number.isFinite(safeSemitones)) {
    throw new RangeError("Tempo and pitch must be finite values, and tempo must be positive");
  }
  const pitch = 2 ** (Math.max(-24, Math.min(24, safeSemitones)) / 12);
  const stretchRate = safeTempo / pitch;
  let output = Math.abs(stretchRate - 1) > 1e-6
    ? timeStretchChannels(channels, stretchRate)
    : channels.map((channel) => channel.slice());
  if (Math.abs(pitch - 1) > 1e-6) output = output.map((channel) => resample(channel, pitch));
  return output;
}
