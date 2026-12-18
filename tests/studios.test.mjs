import test from "node:test";
import assert from "node:assert/strict";
import { validateManifest } from "../js/studios/core/tool-manifest.js";
import { createAdapterRegistry } from "../js/studios/core/adapter-registry.js";
import { createToolRegistry } from "../js/studios/core/tool-registry.js";
import { validateTaskGraph } from "../js/studios/core/task-graph.js";
import { createScheduler } from "../js/studios/core/task-scheduler.js";
import { transformAudio } from "../js/studios/audio/audio-pitch.js";
import { createProject } from "../js/studios/audio/audio-project.js";
import { renderProject } from "../js/studios/audio/audio-renderer.js";
import { encodeWav } from "../js/studios/audio/audio-export.js";
import { registerAudioEngine, AUDIO_MANIFEST } from "../js/studios/audio/audio-engine.js";
import { detectMediaFile, getFileExtension, CONVERTER_LIMITS } from "../js/studios/converter/converter-engine.js";

const SR = 22050;
const sine = (f, sec = 1, amp = 0.5) => Float32Array.from({ length: Math.round(SR * sec) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));
const freqOf = (x) => { const a = Math.floor(x.length * 0.1), b = Math.floor(x.length * 0.9); let first = -1, last = -1, n = 0; for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) { if (first < 0) first = i; last = i; n++; } return ((n - 1) * SR) / (last - first); };
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * b, `${a} is not within ${tol * 100}% of ${b}`);
const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const manifest = (over = {}) => ({ id: "t-a", name: "A", version: "1.0.0", type: "native", category: "utility", capabilities: ["util.run"], adapter: "mock.adapter", execution: { runtime: "browser", resourceClass: "light", maxConcurrent: 1 }, ...over });

function world() {
  const adapters = createAdapterRegistry(), reg = createToolRegistry(adapters);
  const log = { starts: [], active: {}, maxActive: {} };
  adapters.register({ id: "mock.adapter", capabilities: ["util.run"], async run({ stepId, tool, input, inputs }) {
    log.starts.push(stepId);
    log.active[tool.id] = (log.active[tool.id] || 0) + 1;
    log.maxActive[tool.id] = Math.max(log.maxActive[tool.id] || 0, log.active[tool.id]);
    await new Promise((r) => setTimeout(r, 8));
    log.active[tool.id]--;
    if (input.fail) throw new Error("boom");
    return { saw: Object.keys(inputs) };
  } });
  for (const id of ["t-a", "t-b", "t-c", "t-d"]) reg.register(manifest({ id }));
  return { adapters, reg, log };
}

test("manifest: accepts the spec example, rejects bad ids and executable payloads", () => {
  assert.ok(validateManifest(AUDIO_MANIFEST).ok);
  assert.ok(!validateManifest(manifest({ id: "Bad Id" })).ok);
  assert.ok(!validateManifest(manifest({ script: "alert(1)" })).ok);
  assert.ok(!validateManifest(manifest({ execution: { runtime: "browser", maxConcurrent: 0 } })).ok);
});

test("registry: needs a registered adapter that implements every capability; cards resolve only by registryId", () => {
  const adapters = createAdapterRegistry(), reg = createToolRegistry(adapters);
  assert.throws(() => reg.register(manifest()), /not registered/);
  adapters.register({ id: "mock.adapter", capabilities: ["util.run"], run: async () => ({}) });
  assert.throws(() => reg.register(manifest({ capabilities: ["util.other"] })), /does not implement/);
  reg.register(manifest());
  assert.equal(reg.resolveCard({ id: "t-a", name: "Just a card" }), null);
  assert.equal(reg.resolveCard({ registryId: "missing" }), null);
  assert.equal(reg.resolveCard({ registryId: "t-a" }).id, "t-a");
});

test("scheduler: three tools in order, maxConcurrent=1 respected, failures skip dependents only", async () => {
  const w = world();
  const steps = [
    { id: "s1", tool: "t-a", capability: "util.run", input: {} },
    { id: "s2", tool: "t-b", capability: "util.run", after: ["s1"] },
    { id: "s3", tool: "t-c", capability: "util.run", after: ["s2"] },
    { id: "s4", tool: "t-a", capability: "util.run", input: {} },
  ];
  const res = await createScheduler(w.reg).run({ id: "g", steps });
  assert.equal(res.status, "done");
  assert.ok(w.log.starts.indexOf("s1") < w.log.starts.indexOf("s2") && w.log.starts.indexOf("s2") < w.log.starts.indexOf("s3"));
  assert.equal(w.log.maxActive["t-a"], 1);
  assert.deepEqual(res.steps.s2.output.saw, ["s1"]);
  const bad = await createScheduler(w.reg).run({ id: "f", steps: [
    { id: "x1", tool: "t-a", capability: "util.run", input: { fail: true } },
    { id: "x2", tool: "t-b", capability: "util.run", after: ["x1"] },
    { id: "x3", tool: "t-c", capability: "util.run" } ] });
  assert.deepEqual([bad.status, bad.steps.x1.status, bad.steps.x2.status, bad.steps.x3.status], ["failed", "failed", "skipped", "done"]);
});

test("task graph: rejects four tools, cycles and unknown tools", () => {
  const { reg } = world();
  const s = (id, tool, after) => ({ id, tool, capability: "util.run", after });
  assert.match(validateTaskGraph({ steps: [s("1", "t-a"), s("2", "t-b"), s("3", "t-c"), s("4", "t-d")] }, reg).errors[0], /at most 3/);
  assert.match(validateTaskGraph({ steps: [s("1", "t-a", ["2"]), s("2", "t-b", ["1"])] }, reg).errors[0], /cycle/);
  assert.match(validateTaskGraph({ steps: [s("1", "nope")] }, reg).errors[0], /unregistered/);
});

test("converter: identifies media from file signatures and refuses mismatched extensions", async () => {
  const namedBlob = (bytes, name, type = "application/octet-stream") => {
    const blob = new Blob([Uint8Array.from(bytes)], { type });
    Object.defineProperty(blob, "name", { value: name });
    return blob;
  };
  const png = namedBlob([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a], "cover.png", "image/png");
  const mp3 = namedBlob([0x49,0x44,0x33,0x04,0x00,0x00], "demo.mp3", "audio/mpeg");
  const m4a = namedBlob([0x00,0x00,0x00,0x18,0x66,0x74,0x79,0x70,0x69,0x73,0x6f,0x6d], "voice.m4a", "audio/mp4");
  const mislabeled = namedBlob([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a], "cover.jpg", "image/jpeg");

  assert.equal(getFileExtension("Track.MP3"), "mp3");
  assert.deepEqual(await detectMediaFile(png), { kind: "image", format: "png" });
  assert.deepEqual(await detectMediaFile(mp3), { kind: "audio", format: "mp3" });
  assert.deepEqual(await detectMediaFile(m4a), { kind: "audio", format: "m4a" });
  await assert.rejects(() => detectMediaFile(mislabeled), /do not match/i);
  assert.equal(CONVERTER_LIMITS.maxInputBytes, 120 * 1024 * 1024);
});

test("audio: tempo and pitch change independently", () => {
  const x = [sine(440)];
  const fast = transformAudio(x, { tempo: 2 })[0];
  close(fast.length, SR / 2, 0.02); close(freqOf(fast), 440, 0.03);
  const up = transformAudio(x, { semitones: 12 })[0];
  close(up.length, SR, 0.02); close(freqOf(up), 880, 0.03);
  const both = transformAudio(x, { tempo: 1.5, semitones: 7 })[0];
  close(both.length, SR / 1.5, 0.02); close(freqOf(both), 440 * 2 ** (7 / 12), 0.03);
});

test("project: stem lanes are editable tracks but do not consume the five-song limit", () => {
  const p = createProject({ sampleRate: SR });
  for (let i = 0; i < 5; i++) p.addTrack(`Song ${i + 1}`);
  const source = p.tracks[0];
  source.sourceId = "song-source-1";
  source.stemLaneKeys = ["mainVoice"];
  source.stemOriginalMute = false;
  source.mute = true;
  const vocalLane = p.addTrack("Song 1 · Vocals", { role: "stem" });
  vocalLane.stemSourceId = source.sourceId;
  vocalLane.stemKey = "mainVoice";
  assert.equal(vocalLane.role, "stem");
  assert.equal(p.songCount(), 5);
  assert.throws(() => p.addTrack("Song 6"), /Maximum 5 songs/);
  p.removeTrack(vocalLane.id);
  assert.deepEqual(source.stemLaneKeys, []);
  assert.equal(source.mute, false);
  const nextLane = p.addTrack("Song 1 · Drums", { role: "stem" });
  nextLane.stemSourceId = source.sourceId;
  nextLane.stemKey = "drums";
  p.removeTrack(source.id);
  assert.equal(p.tracks.some((track) => track.role === "stem" && track.stemSourceId === source.sourceId), false);
});

test("project: sequence mode keeps a song's stem lanes synchronized", () => {
  const p = createProject({ sampleRate: SR });
  const source = p.addTrack("Source");
  source.sourceId = "source-a";
  const vocals = p.addTrack("Source · Vocals", { role: "stem" });
  vocals.stemSourceId = source.sourceId;
  p.addClip(source, { channels: [sine(440, 2)], sampleRate: SR });
  p.addClip(vocals, { channels: [sine(220, 2)], sampleRate: SR });
  const next = p.addTrack("Next song");
  p.addClip(next, { channels: [sine(660, 2)], sampleRate: SR });
  p.arrange("sequence", 0.5);
  assert.equal(vocals.clips[0].start, source.clips[0].start);
  assert.equal(next.clips[0].start, 1.5);
});

test("project: layered tracks sum, pan places a track, songs sequence with a crossfade", () => {
  const p = createProject({ sampleRate: SR });
  const a = p.addTrack("a"), b = p.addTrack("b");
  b.pan = -1;
  p.addClip(a, { channels: [sine(440, 0.5, 0.2)], sampleRate: SR });
  p.addClip(b, { channels: [sine(440, 0.5, 0.2)], sampleRate: SR });
  const mix = renderProject(p);
  close(peakOf(mix.channels[1]), 0.2, 0.01); close(peakOf(mix.channels[0]), 0.4, 0.01);
  const q = createProject({ sampleRate: SR });
  for (const f of [440, 660]) q.addClip(q.addTrack(String(f)), { channels: [sine(f, 2)], sampleRate: SR });
  q.arrange("sequence", 0.5);
  assert.equal(renderProject(q).length, Math.round(3.5 * SR));
});

test("wav export writes a valid 16-bit PCM header", () => {
  const ch = sine(440, 0.1), wav = encodeWav([ch, ch], SR), v = new DataView(wav);
  const tag = (o) => String.fromCharCode(...new Uint8Array(wav, o, 4));
  assert.deepEqual([tag(0), tag(8), v.getUint16(22, true), v.getUint32(24, true)], ["RIFF", "WAVE", 2, SR]);
  assert.equal(wav.byteLength, 44 + ch.length * 4);
});

test("audio engine registers as an executable tool and runs mix then export through the scheduler", async () => {
  const adapters = createAdapterRegistry(), reg = createToolRegistry(adapters);
  registerAudioEngine(adapters, reg);
  const p = createProject({ sampleRate: SR });
  p.addClip(p.addTrack("t"), { channels: [sine(440, 0.3)], sampleRate: SR });
  const res = await createScheduler(reg).run({ id: "export", steps: [
    { id: "mix", tool: "sp-audio-remix", capability: "audio.mix", input: { project: p } },
    { id: "wav", tool: "sp-audio-remix", capability: "audio.export", after: ["mix"] } ] });
  assert.equal(res.status, "done");
  assert.ok(res.steps.wav.output.wav.byteLength > 44);
});


test("converter: identifies Matroska/WebM containers by their filename hint", async () => {
  const blob = new Blob([Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x93])], { type: "video/x-matroska" });
  Object.defineProperty(blob, "name", { value: "camera-take.mkv" });
  assert.deepEqual(await detectMediaFile(blob), { kind: "video", format: "mkv" });
  assert.equal(CONVERTER_LIMITS.maxVideoInputBytes, 180 * 1024 * 1024);
});


test("converter: accepts Ogg Opus files without misclassifying their container", async () => {
  const blob = new Blob([new TextEncoder().encode("OggS" + "\\0".repeat(16))], { type: "audio/opus" });
  Object.defineProperty(blob, "name", { value: "spoken.opus" });
  assert.deepEqual(await detectMediaFile(blob), { kind: "audio", format: "opus" });
});
