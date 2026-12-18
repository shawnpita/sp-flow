// WSOLA time stretching: changes duration without changing pitch.
// Stereo alignment is calculated from a mono reference, then applied identically to both channels.
const FRAME = 2048;
const HOP = 512;
const SEARCH = 192;
const hann = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));

function normalizedCorrelation(reference, candidate, startA, startB, length) {
  let dot = 0;
  let energyA = 1e-12;
  let energyB = 1e-12;
  // Decimate the correlation probe to keep the search inexpensive.
  for (let i = 0; i < length; i += 4) {
    const a = reference[startA + i];
    const b = candidate[startB + i];
    dot += a * b;
    energyA += a * a;
    energyB += b * b;
  }
  return dot / Math.sqrt(energyA * energyB);
}

function framePositions(mono, rate, outLen) {
  const positions = [];
  let previous = 0;
  for (let frame = 0; frame * HOP < outLen; frame++) {
    if (frame === 0) {
      positions.push(0);
      continue;
    }

    // WSOLA searches around the expected analysis hop from the actual previous frame.
    const expected = previous + HOP * rate;
    const referenceStart = previous + HOP;
    const min = Math.max(0, Math.round(expected - SEARCH));
    const max = Math.min(mono.length - HOP, Math.round(expected + SEARCH));
    let best = Math.max(0, Math.min(mono.length - HOP, Math.round(expected)));
    let bestScore = -Infinity;

    if (referenceStart + HOP <= mono.length) {
      for (let candidate = min; candidate <= max; candidate += 2) {
        const score = normalizedCorrelation(mono, mono, referenceStart, candidate, HOP);
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
    }
    positions.push(best);
    previous = best;
  }
  return positions;
}

// rate 2 = twice as fast (half as long), 0.5 = half speed. Pitch is preserved.
export function timeStretchChannels(channels, rate) {
  if (!(rate > 0.05 && rate < 20)) throw new RangeError("Stretch rate is out of range");
  if (!Array.isArray(channels) || !channels[0]?.length) return channels.map(() => new Float32Array(0));
  if (Math.abs(rate - 1) < 1e-6) return channels.map((channel) => channel.slice());

  const inputLength = channels[0].length;
  const outLen = Math.max(1, Math.round(inputLength / rate));
  const right = channels[1] || channels[0];
  const mono = new Float32Array(inputLength);
  for (let i = 0; i < inputLength; i++) mono[i] = (channels[0][i] + right[i]) * 0.5;
  const positions = framePositions(mono, rate, outLen);

  return channels.map((channel) => {
    const output = new Float32Array(outLen + FRAME);
    const normalization = new Float32Array(outLen + FRAME);
    for (let frame = 0; frame < positions.length; frame++) {
      const sourceStart = positions[frame];
      const outputStart = frame * HOP;
      const available = Math.min(FRAME, Math.max(0, inputLength - sourceStart), Math.max(0, outLen - outputStart));
      for (let i = 0; i < available; i++) {
        const weight = hann[i];
        output[outputStart + i] += channel[sourceStart + i] * weight;
        normalization[outputStart + i] += weight;
      }
    }
    const result = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      result[i] = normalization[i] > 1e-5 ? output[i] / normalization[i] : 0;
    }
    return result;
  });
}
