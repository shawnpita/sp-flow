import test from "node:test";
import assert from "node:assert/strict";
import {
  PROCESSING_STATES,
  safeStemModel,
  getSeparationModelMeta,
  isHostedModel,
  hostedStemNames,
  stemKeyMap,
  stemLabelsForModel,
  stemAssetPath,
  stemManifestPath,
  buildStemCompletionManifest,
  validateStemCompletionManifest,
  getMissingStemNames,
  computeRtf,
  summarizeLocalChunkProgress,
  createStemBenchmarkEntry,
  nextPollDelayMs,
  classifySeparationError,
  computeSeparationMetricsDb,
} from "../js/studios/audio/audio-stem-pipeline.js";

test("model metadata clearly separates Fast Local SCNet from Hosted Studio Quality Demucs 4-stem and 6-stem", () => {
  assert.equal(safeStemModel("scnet"), "scnet");
  assert.equal(safeStemModel("htdemucs_ft"), "htdemucs_ft");
  assert.equal(safeStemModel("htdemucs_6s"), "htdemucs_6s");
  assert.equal(safeStemModel("unknown"), "scnet");

  assert.equal(isHostedModel("scnet"), false);
  assert.equal(isHostedModel("htdemucs_ft"), true);
  assert.equal(isHostedModel("htdemucs_6s"), true);

  assert.deepEqual(hostedStemNames("scnet"), ["vocals", "drums", "bass", "other"]);
  assert.deepEqual(hostedStemNames("htdemucs_ft"), ["vocals", "drums", "bass", "other"]);
  assert.deepEqual(hostedStemNames("htdemucs_6s"), ["vocals", "drums", "bass", "other", "guitar", "piano"]);

  assert.equal(getSeparationModelMeta("htdemucs_6s").executionMode, "hosted");
  assert.equal(getSeparationModelMeta("htdemucs_6s").runtime, "supabase-edge-self-hosted-demucs");
  assert.equal(getSeparationModelMeta("htdemucs_ft").runtime, "supabase-edge-self-hosted-demucs");
  assert.equal(stemLabelsForModel("htdemucs_6s").piano, "Piano");
  assert.equal(stemKeyMap("htdemucs_6s").guitar, "backingVoice");
});

test("local SCNet progress reports segments, percentage, ETA and the active compute engine", () => {
  const cpuProgress = summarizeLocalChunkProgress({
    completedChunks: 1,
    totalChunks: 26,
    averageChunkMs: 12000,
    executionProvider: "wasm",
    wasmThreads: 1,
  });
  assert.deepEqual(cpuProgress, {
    completed: 1,
    total: 26,
    percent: 4,
    estimatedRemainingMs: 300000,
    engine: "WebAssembly · 1 thread",
  });

  const gpuProgress = summarizeLocalChunkProgress({
    completedChunks: 26,
    totalChunks: 26,
    averageChunkMs: 900,
    executionProvider: "webgpu + wasm fallback",
    wasmThreads: 4,
  });
  assert.equal(gpuProgress.percent, 100);
  assert.equal(gpuProgress.estimatedRemainingMs, 0);
  assert.equal(gpuProgress.engine, "WebGPU");
});

test("deterministic storage paths preserve userId/projectId/sourceId/model/stems/stem.wav layout", () => {
  assert.equal(
    stemAssetPath("u1", "p1", "s1", "htdemucs_6s", "piano"),
    "u1/p1/s1/htdemucs_6s/stems/piano.wav"
  );
  assert.equal(
    stemManifestPath("u1", "p1", "s1", "scnet"),
    "u1/p1/s1/scnet/manifest.json"
  );
});

test("completion manifest validation enforces complete stems and recovers missing stems", () => {
  const full4Paths = {
    vocals: "u1/p1/s1/scnet/stems/vocals.wav",
    drums: "u1/p1/s1/scnet/stems/drums.wav",
    bass: "u1/p1/s1/scnet/stems/bass.wav",
    other: "u1/p1/s1/scnet/stems/other.wav",
  };
  const validManifest = buildStemCompletionManifest({
    sourceId: "s1",
    projectId: "p1",
    model: "scnet",
    sampleRate: 44100,
    storagePaths: full4Paths,
  });
  assert.equal(validManifest.status, "complete");
  assert.deepEqual(validateStemCompletionManifest(validManifest, { sourceId: "s1", projectId: "p1", model: "scnet" }), {
    valid: true,
    reason: null,
    missingStems: [],
  });

  // Missing guitar & piano on 6-stem model drops status to partial and lists missing stems
  const partial6 = buildStemCompletionManifest({
    sourceId: "s1",
    projectId: "p1",
    model: "htdemucs_6s",
    sampleRate: 44100,
    storagePaths: full4Paths,
    status: "complete",
  });
  assert.equal(partial6.status, "partial");
  const check6 = validateStemCompletionManifest(partial6, { sourceId: "s1", projectId: "p1", model: "htdemucs_6s" });
  assert.equal(check6.valid, false);
  assert.deepEqual(check6.missingStems, ["guitar", "piano"]);

  assert.deepEqual(getMissingStemNames(new Set(["vocals", "drums"]), "scnet"), ["bass", "other"]);
  assert.deepEqual(getMissingStemNames(["vocals.wav", "drums.wav", "bass.wav"], "scnet"), ["other"]);
});

test("benchmark entry calculates RTF accurately and distinguishes cold vs warm runs and failures", () => {
  assert.equal(computeRtf(5000, 10), 0.5);
  assert.equal(computeRtf(15000, 10), 1.5);
  assert.equal(computeRtf(5000, 0), null);

  const coldLocal = createStemBenchmarkEntry({
    model: "scnet",
    sourceDurationSec: 30,
    fileBytes: 5_200_000,
    decodeMs: 220,
    resampleMs: 45,
    modelInitMs: 1850,
    stftMs: 120,
    inferenceMs: 6400,
    istftMs: 180,
    encodeMs: 310,
    uploadMs: 920,
    totalMs: 10045,
    modelCached: false,
    executionProvider: "wasm",
  });
  assert.equal(coldLocal.executionMode, "local");
  assert.equal(coldLocal.coldRun, true);
  assert.equal(coldLocal.rtf, Number((10045 / 1000 / 30).toFixed(4)));
  assert.equal(coldLocal.inferenceRtf, Number((6400 / 1000 / 30).toFixed(4)));

  const failedHosted = createStemBenchmarkEntry({
    model: "htdemucs_ft",
    sourceDurationSec: 45,
    totalMs: 4200,
    status: PROCESSING_STATES.RECOVERABLE_FAILURE,
    failureStage: PROCESSING_STATES.SAVING_STEMS,
    error: "Transient network error while downloading vocals stem",
  });
  assert.equal(failedHosted.executionMode, "hosted");
  assert.equal(failedHosted.executionProvider, "self-hosted-demucs");
  assert.equal(failedHosted.status, PROCESSING_STATES.RECOVERABLE_FAILURE);
  assert.equal(failedHosted.failureStage, PROCESSING_STATES.SAVING_STEMS);
});

test("polling backoff increases sensibly and error classifier distinguishes cancel, recoverable, and permanent failures", () => {
  const delays = [0, 1, 2, 5, 12, 25].map((n) => nextPollDelayMs(n));
  assert.deepEqual(delays, [1500, 2200, 3200, 4500, 6000, 7500]);

  const abortErr = new Error("Local SCNet separation canceled.");
  abortErr.name = "AbortError";
  assert.equal(classifySeparationError(abortErr, PROCESSING_STATES.SEPARATING).kind, PROCESSING_STATES.CANCELED);

  assert.equal(
    classifySeparationError(new Error("Temporary 502 gateway timeout"), PROCESSING_STATES.SEPARATING).kind,
    PROCESSING_STATES.RECOVERABLE_FAILURE
  );
  assert.equal(
    classifySeparationError(new Error("Sign in to SP-Flow to use Studio Quality cloud separation."), PROCESSING_STATES.PREPARING_AUDIO).kind,
    PROCESSING_STATES.PERMANENT_FAILURE
  );
});

test("objective SDR / SI-SDR computation measures stem reconstruction accuracy cleanly", () => {
  const sr = 8000;
  const ref = Float32Array.from({ length: sr }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / sr));
  const scaled = Float32Array.from(ref, (v) => v * 0.5);
  const noisy = Float32Array.from(ref, (v, i) => v + 0.05 * Math.sin((2 * Math.PI * 880 * i) / sr));

  const identical = computeSeparationMetricsDb(ref, ref);
  assert.equal(identical.sdrDb, 60);
  assert.equal(identical.siSdrDb, 60);

  // SI-SDR is invariant to pure scalar gain whereas raw SDR penalizes gain difference
  const scaledMetrics = computeSeparationMetricsDb(ref, scaled);
  assert.equal(scaledMetrics.siSdrDb, 60);
  assert.ok(scaledMetrics.sdrDb > 5 && scaledMetrics.sdrDb < 7);

  const noisyMetrics = computeSeparationMetricsDb(ref, noisy);
  assert.ok(noisyMetrics.sdrDb > 25 && noisyMetrics.sdrDb < 27);
  assert.ok(noisyMetrics.siSdrDb > 25 && noisyMetrics.siSdrDb < 27);
});
