import { transformAudio, resample } from "./audio-pitch.js";
import { mixSelectedStems } from "./audio-stems.js";
import { computePass1BlendPlan, tuneVoiceRecording, applyPass2MasterGlue } from "./audio-ai-blender.js";

function prepare(clip, track, sr, { aiBlend = false, aiPass = 0 } = {}) {
  let ch = clip.channels;
  if (track.role !== "recording" && clip.stems && track.enabledStems) {
    ch = mixSelectedStems(ch, clip.stems, track.enabledStems);
  }
  if (aiBlend && aiPass >= 2 && track.role === "recording") {
    ch = tuneVoiceRecording(ch, clip.sampleRate);
  }
  const effectiveTempo = Math.max(0.25, (clip.tempo || 1) * (aiBlend ? (clip.aiTempoRatio || 1) : 1));
  if (Math.abs(effectiveTempo - 1) > 1e-4 || clip.semitones !== 0) {
    ch = transformAudio(ch, { tempo: effectiveTempo, semitones: clip.semitones });
  }
  return clip.sampleRate === sr ? ch : ch.map((c) => resample(c, clip.sampleRate / sr));
}

// Offline mixdown to stereo. Preserves exact math by default; enables 2-pass AI tempo/stem/vocal blend when `aiBlend` is active.
export function renderProject(project, { limit = true, aiBlend = Boolean(project?.aiBlendEnabled), aiPass = project?.aiPass || 0 } = {}) {
  const sr = project.sampleRate;
  const solo = project.tracks.some((t) => t.solo);
  const blendPlan = aiBlend ? computePass1BlendPlan(project, { applyTempo: true }) : null;

  const plans = [];
  let total = 0;
  for (const t of project.tracks) {
    if (t.mute || (solo && !t.solo)) continue;
    for (const c of t.clips) {
      const ch = prepare(c, t, sr, { aiBlend, aiPass });
      const start = Math.max(0, Math.round(c.start * sr));
      plans.push({ t, c, ch, start });
      total = Math.max(total, start + ch[0].length);
    }
  }

  const L = new Float32Array(total);
  const R = new Float32Array(total);
  // Track lead vocal / voice-recording energy across samples for Pass 2 vocal pocket ducking
  const vocalEnv = aiBlend && aiPass >= 2 ? new Float32Array(total) : null;

  if (vocalEnv) {
    for (const { t, ch, start } of plans) {
      const isLeadSource = t.role === "recording" || t.enabledStems?.mainVoice !== false;
      if (!isLeadSource) continue;
      const left = ch[0], n = left.length;
      const weight = t.role === "recording" ? 1.0 : 0.35;
      for (let i = 0; i < n; i++) {
        vocalEnv[start + i] += Math.abs(left[i]) * weight;
      }
    }
  }

  const microFadeSamp = aiBlend ? Math.min(Math.round(sr * 0.015), 660) : 0;

  for (const { t, c, ch, start } of plans) {
    const left = ch[0], right = ch[1] || ch[0], n = left.length;
    const autoGain = aiBlend ? (t.aiAutoGain ?? 1) : 1;
    const gain = t.gain * c.gain * autoGain;
    const effectivePan = Math.max(-1, Math.min(1, t.pan + (aiBlend ? (t.aiPocketPan ?? 0) : 0)));
    const pl = effectivePan > 0 ? 1 - effectivePan : 1;
    const pr = effectivePan < 0 ? 1 + effectivePan : 1;

    const fi = Math.max(microFadeSamp, Math.round(c.fadeIn * sr));
    const fo = Math.max(microFadeSamp, Math.round(c.fadeOut * sr));
    const duckMusicBed = Boolean(vocalEnv && t.role !== "recording");

    for (let i = 0; i < n; i++) {
      let g = gain;
      if (fi > 0 && i < fi) g *= Math.sin((Math.PI / 2) * (i / fi));
      if (fo > 0 && i >= n - fo) g *= Math.cos((Math.PI / 2) * ((i - (n - fo)) / fo));
      if (duckMusicBed) {
        const v = vocalEnv[start + i];
        if (v > 0.05) g *= Math.max(0.68, 1 - Math.min(0.32, (v - 0.05) * 0.9));
      }
      L[start + i] += left[i] * g * pl;
      R[start + i] += right[i] * g * pr;
    }
  }

  if (aiBlend && aiPass >= 2 && total > 0) {
    const mastered = applyPass2MasterGlue([L, R], sr, { vocalActivity: vocalEnv });
    return {
      channels: mastered.channels,
      sampleRate: sr,
      length: total,
      peak: mastered.peak,
      aiPlan: blendPlan,
      aiPass,
    };
  }

  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const ceiling = aiBlend ? 0.96 : 1;
  if (limit && peak > ceiling) {
    const scale = ceiling / peak;
    for (let i = 0; i < total; i++) { L[i] *= scale; R[i] *= scale; }
    peak = ceiling;
  }
  return { channels: [L, R], sampleRate: sr, length: total, peak, aiPlan: blendPlan, aiPass };
}

export function computeMasteringMetrics(channels, sampleRate = 44100) {
  const L = channels[0];
  const R = channels[1] || L;
  const n = L.length;
  if (!n) return { peakDbfs: -99, rmsDbfs: -99, lufsEstimate: -99, truePeak: 0, isClipping: false };

  let peak = 0, sumSq = 0;
  for (let i = 0; i < n; i++) {
    const pl = Math.abs(L[i]);
    const pr = Math.abs(R[i]);
    const p = Math.max(pl, pr);
    if (p > peak) peak = p;
    sumSq += 0.5 * (L[i] * L[i] + R[i] * R[i]);
  }
  const rms = Math.sqrt(sumSq / n);
  const peakDbfs = peak > 0 ? 20 * Math.log10(peak) : -96;
  const rmsDbfs = rms > 0 ? 20 * Math.log10(rms) : -96;
  const lufsEstimate = Number((rmsDbfs - 0.69).toFixed(1));
  const truePeak = Number((peak * 1.05).toFixed(3));
  const isClipping = peak > 0.99;

  return {
    peakDbfs: Number(peakDbfs.toFixed(1)),
    rmsDbfs: Number(rmsDbfs.toFixed(1)),
    lufsEstimate: Number(Math.max(-60, lufsEstimate).toFixed(1)),
    truePeak,
    isClipping,
  };
}

