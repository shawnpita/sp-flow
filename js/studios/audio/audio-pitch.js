import { timeStretchChannels } from "./audio-stretch.js";

const SINC_PHASES = 1024;
const SINC_RADIUS = 12;
const SINC_TAPS = SINC_RADIUS * 2;

const sinc = (value) => {
  if (Math.abs(value) < 1e-8) return 1;
  const x = Math.PI * value;
  return Math.sin(x) / x;
};

function createResampleKernel(step) {
  // A lower cutoff prevents high frequencies folding back when pitch-up decimates audio.
  const cutoff = Math.min(1, 1 / Math.max(step, 1e-8)) * 0.94;
  const table = new Float32Array(SINC_PHASES * SINC_TAPS);
  for (let phase = 0; phase < SINC_PHASES; phase++) {
    const fraction = phase / SINC_PHASES;
    const offset = phase * SINC_TAPS;
    let sum = 0;
    for (let tap = 0; tap < SINC_TAPS; tap++) {
      const distance = tap - SINC_RADIUS + 1 - fraction;
      const normalized = Math.abs(distance) / SINC_RADIUS;
      const window = normalized >= 1
        ? 0
        : 0.42 + 0.5 * Math.cos(Math.PI * normalized) + 0.08 * Math.cos(2 * Math.PI * normalized);
      const coefficient = cutoff * sinc(cutoff * distance) * window;
      table[offset + tap] = coefficient;
      sum += coefficient;
    }
    if (Math.abs(sum) > 1e-9) {
      for (let tap = 0; tap < SINC_TAPS; tap++) table[offset + tap] /= sum;
    }
  }
  return table;
}

function mirrorIndex(index, length) {
  if (length <= 1) return 0;
  let value = index;
  while (value < 0 || value >= length) {
    if (value < 0) value = -value;
    if (value >= length) value = 2 * length - value - 2;
  }
  return value;
}

// Band-limited resampling avoids the aliasing and graininess caused by linear interpolation.
export function resample(input, step) {
  if (!Number.isFinite(step) || step <= 0) throw new RangeError("Resample step must be positive.");
  if (!input.length || Math.abs(step - 1) < 1e-9) return input.slice();

  const outputLength = Math.max(1, Math.floor((input.length - 1) / step) + 1);
  const output = new Float32Array(outputLength);
  const kernel = createResampleKernel(step);

  for (let i = 0; i < outputLength; i++) {
    const position = i * step;
    const center = Math.floor(position);
    let phase = Math.round((position - center) * SINC_PHASES);
    let base = center;
    if (phase >= SINC_PHASES) {
      phase = 0;
      base++;
    }
    const kernelOffset = phase * SINC_TAPS;
    let value = 0;
    for (let tap = 0; tap < SINC_TAPS; tap++) {
      const sourceIndex = mirrorIndex(base + tap - SINC_RADIUS + 1, input.length);
      value += input[sourceIndex] * kernel[kernelOffset + tap];
    }
    output[i] = value;
  }
  return output;
}

// Independent controls: tempo 2 = twice as fast, semitones +12 = one octave up.
export function transformAudio(channels, { tempo = 1, semitones = 0 } = {}) {
  if (!Array.isArray(channels) || !channels.length || !channels[0]?.length) {
    return (channels || []).map((channel) => channel.slice());
  }
  const safeTempo = Math.max(0.25, Math.min(4, Number(tempo) || 1));
  const safeSemitones = Math.max(-24, Math.min(24, Number(semitones) || 0));
  const pitch = 2 ** (safeSemitones / 12);
  const rate = safeTempo / pitch;
  let out = Math.abs(rate - 1) > 1e-6 ? timeStretchChannels(channels, rate) : channels;
  if (Math.abs(pitch - 1) > 1e-6) out = out.map((channel) => resample(channel, pitch));
  return out === channels ? channels.map((channel) => channel.slice()) : out;
}
