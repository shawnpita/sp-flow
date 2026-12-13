import test from "node:test";
import assert from "node:assert/strict";
import { computePeaks } from "../js/studios/audio/audio-waveform.js";
import { createHistory } from "../js/studios/audio/audio-history.js";
import { createProject } from "../js/studios/audio/audio-project.js";
import { renderProject } from "../js/studios/audio/audio-renderer.js";

test("waveform peaks keep the loudest sample of each bucket", () => {
  const x = new Float32Array(1000); x[10] = 0.8; x[990] = -0.6;
  const p = computePeaks([x], 10);
  assert.equal(p.length, 20);
  assert.ok(Math.abs(p[1] - 0.8) < 1e-6 && Math.abs(p[18] + 0.6) < 1e-6);
});

test("history undoes and redoes setting changes and track removal", () => {
  const p = createProject({ sampleRate: 8000 }), h = createHistory(p);
  const t = p.addTrack("a"); p.addClip(t, { channels: [new Float32Array(100)], sampleRate: 8000 });
  h.commit(); t.gain = 0.5;
  h.commit(); p.removeTrack(t.id);
  assert.equal(p.tracks.length, 0);
  assert.ok(h.undo()); assert.equal(p.tracks.length, 1); assert.equal(p.tracks[0].gain, 0.5);
  assert.ok(h.undo()); assert.equal(p.tracks[0].gain, 1);
  assert.ok(h.redo()); assert.equal(p.tracks[0].gain, 0.5);
});

test("layer mode honours each clip's start delay; sequence mode ignores it", () => {
  const p = createProject({ sampleRate: 1000 });
  p.addClip(p.addTrack("a"), { channels: [new Float32Array(1000).fill(0.1)], sampleRate: 1000, delay: 2 });
  p.arrange("layer"); assert.equal(renderProject(p).length, 3000);
  p.arrange("sequence", 0); assert.equal(renderProject(p).length, 1000);
});
