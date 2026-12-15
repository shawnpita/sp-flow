import test from "node:test";
import assert from "node:assert/strict";
import {
  getProjectFileKind, getCompatibleAIActions, splitTextIntoChunks, cosineSimilarity, canFitProjectIndex
} from "../js/studios/core/ai-capability-registry.js";

const actionIds = (categories, file) => getCompatibleAIActions(categories, file).map((item) => item.id);

test("Creative Suite only receives bitmap image classification for supported image files", () => {
  assert.ok(actionIds(["IMG", "VFX", "DSN"], { name: "cover.png", type: "image/png" }).includes("classify_image"));
  assert.ok(!actionIds(["IMG", "VFX", "DSN"], { name: "edit.psd", type: "image/vnd.adobe.photoshop" }).includes("classify_image"));
  assert.ok(!actionIds(["IMG", "VFX", "DSN"], { name: "clip.mp4", type: "video/mp4" }).includes("classify_image"));
});

test("audio transcription requires an audio project tool and has a compatible ASR fallback", () => {
  const audio = getCompatibleAIActions(["AUD"], { name: "voice.wav", type: "audio/wav" }).find((item) => item.id === "transcribe_audio");
  assert.equal(audio.fallbackModel, "@cf/openai/whisper-large-v3-turbo");
  assert.ok(actionIds(["AUD"], { name: "voice.wav", type: "audio/wav" }).includes("transcribe_audio"));
  assert.ok(!actionIds(["IMG", "VFX", "DSN"], { name: "voice.wav", type: "audio/wav" }).includes("transcribe_audio"));
  assert.ok(!actionIds(["AUD"], { name: "cover.png", type: "image/png" }).includes("transcribe_audio"));
});

test("text review and sentiment accept only compatible text assets", () => {
  assert.ok(actionIds(["DSN"], { name: "brief.md", type: "text/markdown" }).includes("classify_text"));
  assert.ok(actionIds(["DEV"], { name: "app.js", type: "text/javascript" }).includes("review_text"));
  assert.ok(!actionIds(["DEV"], { name: "movie.mp4", type: "video/mp4" }).includes("review_text"));
});

test("Flow code proposals appear for supported source files even without a DEV tool tag", () => {
  assert.ok(actionIds([], { name: "app.js", type: "text/javascript" }).includes("draft_code_change"));
  assert.ok(actionIds(["IMG"], { name: "theme.css", type: "text/css" }).includes("draft_code_change"));
  assert.ok(!actionIds(["DEV"], { name: "photo.png", type: "image/png" }).includes("draft_code_change"));
});

test("file-kind detection rejects ambiguous video and vector image types", () => {
  assert.equal(getProjectFileKind({ name: "scene.blend", type: "application/octet-stream" }), "other");
  assert.equal(getProjectFileKind({ name: "notes.md", type: "" }), "text");
  assert.equal(getProjectFileKind({ name: "recording.webm", type: "video/webm" }), "other");
  assert.equal(getProjectFileKind({ name: "recording.webm", type: "audio/webm" }), "audio");
  assert.equal(getProjectFileKind({ name: "vector.svg", type: "image/svg+xml" }), "text");
  assert.equal(getProjectFileKind({ name: "fake.png", type: "image/svg+xml" }), "other");
});

test("chunking is bounded and overlaps adjacent chunks", () => {
  const chunks = splitTextIntoChunks("a".repeat(2500), { chunkSize: 1000, overlap: 100, maxChunks: 3 });
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].slice(-100), chunks[1].slice(0, 100));
});

test("cosine similarity ranks matching vectors and rejects incompatible vectors", () => {
  assert.ok(cosineSimilarity([1, 0], [0.9, 0.1]) > cosineSimilarity([1, 0], [0, 1]));
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
});

test("project vector index stays within its 250-passage cap when a file is reindexed", () => {
  assert.equal(canFitProjectIndex(240, 12, 12, 250), true);
  assert.equal(canFitProjectIndex(245, 0, 12, 250), false);
  assert.equal(canFitProjectIndex(250, 12, 12, 250), true);
});
