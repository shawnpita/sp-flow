// WSOLA time stretching: changes duration without changing pitch.
// Frame alignment is searched on the mono mix so stereo channels stay phase-coherent.
const FRAME = 2048, HOP = FRAME / 2, SEARCH = 96;
const hann = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));

function framePositions(mono, rate, outLen) {
  const positions = [];
  let prev = 0;
  for (let k = 0; k * HOP < outLen; k++) {
    let pos = Math.round(k * HOP * rate);
    const target = prev + HOP; // natural continuation of the previous frame
    if (k > 0 && target + HOP <= mono.length) {
      let best = pos, bestScore = -Infinity;
      for (let c = pos - SEARCH; c <= pos + SEARCH; c += 2) {
        if (c < 0 || c + HOP > mono.length) continue;
        let dot = 0, targetEnergy = 0, candidateEnergy = 0;
        for (let i = 0; i < HOP; i += 4) {
          const a = mono[target + i];
          const b = mono[c + i];
          dot += a * b;
          targetEnergy += a * a;
          candidateEnergy += b * b;
        }
        const correlation = dot / Math.sqrt(targetEnergy * candidateEnergy + 1e-12);
        const localityPenalty = Math.abs(c - pos) / SEARCH * 0.012;
        const score = correlation - localityPenalty;
        if (score > bestScore) { bestScore = score; best = c; }
      }
      pos = best;
    }
    positions.push(pos);
    prev = pos;
  }
  return positions;
}

// rate 2 = twice as fast (half as long), 0.5 = half speed. Pitch is preserved.
export function timeStretchChannels(channels, rate) {
  if (!(rate > 0.05 && rate < 20)) throw new RangeError("Stretch rate is out of range");
  if (Math.abs(rate - 1) < 1e-6) return channels.map((c) => c.slice());
  const n = channels[0].length;
  const outLen = Math.max(1, Math.round(n / rate));
  const mono = channels.length === 1 ? channels[0] : channels[0].map((v, i) => (v + channels[1][i]) / 2);
  const positions = framePositions(mono, rate, outLen);
  return channels.map((x) => {
    const y = new Float32Array(outLen + FRAME), norm = new Float32Array(outLen + FRAME);
    positions.forEach((pos, k) => {
      const o = k * HOP;
      for (let i = 0; i < FRAME; i++) {
        const xi = pos + i;
        y[o + i] += (xi < n ? x[xi] : 0) * hann[i];
        norm[o + i] += hann[i];
      }
    });
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) out[i] = norm[i] > 1e-3 ? y[i] / norm[i] : 0;
    return out;
  });
}
