import { transformAudio, resample } from "./audio-pitch.js";

function prepare(clip, sr) {
  let ch = clip.channels;
  if (clip.tempo !== 1 || clip.semitones !== 0) ch = transformAudio(ch, { tempo: clip.tempo, semitones: clip.semitones });
  return clip.sampleRate === sr ? ch : ch.map((c) => resample(c, clip.sampleRate / sr));
}

// Offline mixdown to stereo. Mute/solo, volume, balance-law pan, clip gain and equal-power fades are applied.
export function renderProject(project, { limit = true } = {}) {
  const sr = project.sampleRate;
  const solo = project.tracks.some((t) => t.solo);
  const plans = [];
  let total = 0;
  for (const t of project.tracks) {
    if (t.mute || (solo && !t.solo)) continue;
    for (const c of t.clips) {
      const ch = prepare(c, sr), start = Math.max(0, Math.round(c.start * sr));
      plans.push({ t, c, ch, start });
      total = Math.max(total, start + ch[0].length);
    }
  }
  const L = new Float32Array(total), R = new Float32Array(total);
  for (const { t, c, ch, start } of plans) {
    const left = ch[0], right = ch[1] || ch[0], n = left.length;
    const gain = t.gain * c.gain;
    const pl = t.pan > 0 ? 1 - t.pan : 1, pr = t.pan < 0 ? 1 + t.pan : 1;
    const fi = Math.round(c.fadeIn * sr), fo = Math.round(c.fadeOut * sr);
    for (let i = 0; i < n; i++) {
      let g = gain;
      if (i < fi) g *= Math.sin((Math.PI / 2) * (i / fi));
      if (i >= n - fo) g *= Math.cos((Math.PI / 2) * ((i - (n - fo)) / fo));
      L[start + i] += left[i] * g * pl;
      R[start + i] += right[i] * g * pr;
    }
  }
  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  if (limit && peak > 1) for (let i = 0; i < total; i++) { L[i] /= peak; R[i] /= peak; }
  return { channels: [L, R], sampleRate: sr, length: total, peak };
}
