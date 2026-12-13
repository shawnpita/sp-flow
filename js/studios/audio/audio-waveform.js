// Min/max peaks per bucket, so a waveform can be drawn at any width.
export function computePeaks(channels, buckets) {
  const n = channels[0].length, out = new Float32Array(buckets * 2);
  for (let b = 0; b < buckets; b++) {
    const a = Math.floor((b * n) / buckets), e = Math.min(n, Math.max(a + 1, Math.floor(((b + 1) * n) / buckets)));
    let lo = 0, hi = 0;
    for (const ch of channels) for (let i = a; i < e; i++) { const v = ch[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    out[b * 2] = lo; out[b * 2 + 1] = hi;
  }
  return out;
}

// One pixel column per bucket, drawn in the canvas's own text colour so it suits light and dark themes.
export function drawWaveform(canvas, peaks) {
  const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height, mid = h / 2;
  g.clearRect(0, 0, w, h);
  g.fillStyle = getComputedStyle(canvas).color;
  for (let x = 0; x < w; x++) {
    const lo = peaks[x * 2] ?? 0, hi = peaks[x * 2 + 1] ?? 0;
    g.fillRect(x, mid - hi * mid, 1, Math.max(1, (hi - lo) * mid));
  }
}
