import test from "node:test";
import assert from "node:assert/strict";
import { createProject, MAX_SONGS, clipDuration } from "../js/studios/audio/audio-project.js";
import { renderProject } from "../js/studios/audio/audio-renderer.js";
import { separateStems, mixSelectedStems, createDefaultStemMask } from "../js/studios/audio/audio-stems.js";
import { analyzeAudioFeatures, computePass1BlendPlan, tuneVoiceRecording } from "../js/studios/audio/audio-ai-blender.js";
import { createHistory } from "../js/studios/audio/audio-history.js";
import { createAdapterRegistry } from "../js/studios/core/adapter-registry.js";
import { createToolRegistry } from "../js/studios/core/tool-registry.js";
import { registerAudioEngine } from "../js/studios/audio/audio-engine.js";

const SR = 22050;
const sine = (f, sec = 1, amp = 0.4) =>
  Float32Array.from({ length: Math.round(SR * sec) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));
const rmsOf = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length));

test("max 5 songs limit enforced while recording track stays allowed", () => {
  const p = createProject({ sampleRate: SR });
  for (let i = 1; i <= MAX_SONGS; i++) {
    const tr = p.addTrack(`Song ${i}`);
    p.addClip(tr, { channels: [sine(220 + i * 20, 0.5)], sampleRate: SR });
  }
  assert.equal(p.songCount(), 5);
  assert.equal(p.canAddSong(), false);
  assert.throws(() => p.addTrack("Song 6"), /Maximum 5 songs/);

  const rec = p.addTrack("Voice Take 1", { role: "recording" });
  p.addClip(rec, { channels: [sine(330, 0.4)], sampleRate: SR });
  assert.equal(p.songCount(), 5);
  assert.equal(p.tracks.length, 6);
});

test("stem separation isolates bass vs main vocal bands and rebuilds active masks cleanly", () => {
  const bassOnly = sine(95, 0.8, 0.5);
  const vocalMid = sine(1100, 0.8, 0.5);
  const mix = Float32Array.from({ length: bassOnly.length }, (_, i) => bassOnly[i] + vocalMid[i]);

  const stems = separateStems([mix, mix], SR);
  const bassIsolated = mixSelectedStems([mix, mix], stems, { ...createDefaultStemMask(false), bass: true });
  const mainIsolated = mixSelectedStems([mix, mix], stems, { ...createDefaultStemMask(false), mainVoice: true });

  // Bass-only mask should retain strong low-end while vocal-only energy drops cleanly on pure low bass
  assert.ok(rmsOf(bassIsolated[0]) > 0.25);
  assert.ok(rmsOf(mainIsolated[0]) > 0.2);

  // Confirm pure 95Hz input has much higher energy in bass stem than mainVoice stem
  const pureBassStems = separateStems([bassOnly, bassOnly], SR);
  assert.ok(rmsOf(pureBassStems.bass[0]) > rmsOf(pureBassStems.mainVoice[0]) * 3);
});

test("timeline split, segment delete leaves silent gap, drag moveClip avoids overlap, and history restores", () => {
  const p = createProject({ sampleRate: SR });
  const h = createHistory(p);
  const tr = p.addTrack("Track 1");
  p.addClip(tr, { channels: [sine(440, 3.0, 0.4)], sampleRate: SR });

  h.commit();
  const split = p.splitClipAt(tr.id, tr.clips[0].id, 1.0);
  assert.ok(split && tr.clips.length === 2);
  assert.ok(Math.abs(split[0].delay - 0) < 0.01);
  assert.ok(Math.abs(split[1].delay - 1.0) < 0.02);

  // Delete first segment (0..1s) leaving a silent gap before second segment at 1.0s
  h.commit();
  assert.equal(p.removeClip(tr.id, split[0].id), true);
  assert.equal(tr.clips.length, 1);

  p.arrange("layer");
  const out = renderProject(p);
  const earlySlice = out.channels[0].slice(0, Math.round(SR * 0.85));
  assert.equal(rmsOf(earlySlice), 0);

  // Drag remaining segment further right to 2.2s
  p.moveClip(tr.id, tr.clips[0].id, 2.2);
  assert.equal(tr.clips[0].delay, 2.2);

  // Undo deletion brings both segments back
  assert.equal(h.undo(), true);
  assert.equal(tr.clips.length, 2);
});

test("2-pass AI blender estimates BPM, computes groove plan, tunes mic recording, and limits peak safely", async () => {
  const adapters = createAdapterRegistry(), reg = createToolRegistry(adapters);
  registerAudioEngine(adapters, reg);

  // Build rhythmic pulse @ 120 BPM (beat every 0.5s)
  const makePulse = (bpm, sec = 3.0) => {
    const arr = new Float32Array(Math.round(SR * sec));
    const step = Math.round((60 / bpm) * SR);
    for (let pos = 0; pos < arr.length; pos += step) {
      for (let k = 0; k < Math.min(400, arr.length - pos); k++) {
        arr[pos + k] = 0.7 * Math.sin((2 * Math.PI * 160 * k) / SR) * Math.exp(-k / 120);
      }
    }
    return arr;
  };

  const feat = analyzeAudioFeatures([makePulse(120)], SR);
  assert.ok(feat.bpm >= 72 && feat.bpm <= 168);

  const p = createProject({ sampleRate: SR });
  const t1 = p.addTrack("Song A");
  p.addClip(t1, { channels: [makePulse(120, 2.0)], sampleRate: SR });
  const t2 = p.addTrack("Song B");
  p.addClip(t2, { channels: [makePulse(105, 2.0)], sampleRate: SR });
  const vox = p.addTrack("Voice Take 1", { role: "recording" });
  p.addClip(vox, { channels: [sine(280, 1.0, 0.08)], sampleRate: SR, delay: 0.5 });

  const plan = computePass1BlendPlan(p);
  assert.equal(plan.trackPlans.length, 3);
  assert.ok(plan.trackPlans[1].tempoFactor >= 0.86 && plan.trackPlans[1].tempoFactor <= 1.16);

  const tuned = tuneVoiceRecording([sine(280, 0.5, 0.05)], SR);
  assert.ok(rmsOf(tuned[0]) > 0.05);

  const engine = reg.getAdapter("sp.audio.engine");
  const pass2 = await engine.run({ capability: "audio.ai_blend", input: { project: p, pass: 2 } });
  assert.equal(pass2.aiPass, 2);
  assert.ok(pass2.length > SR);
  assert.ok(pass2.peak <= 0.961);
});
