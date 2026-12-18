import test from "node:test";
import assert from "node:assert/strict";
import {
  SESSION_SCHEMA_VERSION,
  isProjectRequiredRoute,
  resolveProjectGate,
  buildRouteCacheKey,
  createRoutePageCache,
  normalizeAudioSessionState,
  validateAudioSession,
  migrateLegacyAudioSettings,
  normalizeWorkspaceSession,
  buildTaskSignature,
} from "../js/studios/core/session-state.js";

test("isProjectRequiredRoute flags executable studio workspaces and leaves discovery routes open", () => {
  assert.equal(isProjectRequiredRoute("room/workspace"), true);
  assert.equal(isProjectRequiredRoute("audio-studio"), true);
  assert.equal(isProjectRequiredRoute("home"), false);
  assert.equal(isProjectRequiredRoute("room"), false);
  assert.equal(isProjectRequiredRoute("room/create"), false);
  assert.equal(isProjectRequiredRoute("explore"), false);
  assert.equal(isProjectRequiredRoute("tool"), false);
});

test("resolveProjectGate redirects missing or unknown project IDs to room/create", () => {
  const hasProj = (id) => id === "proj_valid";

  assert.deepEqual(
    resolveProjectGate("audio-studio", {}, hasProj),
    {
      allowed: false,
      route: "room/create",
      params: { redirect: "audio-studio", tool: "sp-audio-remix", reason: "project-required" },
    }
  );

  assert.deepEqual(
    resolveProjectGate("room/workspace", { project: "missing_id" }, hasProj),
    {
      allowed: false,
      route: "room/create",
      params: { redirect: "room/workspace", reason: "missing-project" },
    }
  );

  assert.deepEqual(
    resolveProjectGate("room/workspace", { project: "missing_id", tool: "blender-3d-studio" }, hasProj),
    {
      allowed: false,
      route: "room/create",
      params: { redirect: "room/workspace", reason: "missing-project", tool: "blender-3d-studio" },
    }
  );

  assert.deepEqual(
    resolveProjectGate("room/workspace", { project: "proj_valid" }, hasProj),
    {
      allowed: true,
      route: "room/workspace",
      params: { project: "proj_valid" },
    }
  );

  assert.deepEqual(
    resolveProjectGate("audio-studio", { project: "proj_valid" }, hasProj),
    {
      allowed: true,
      route: "audio-studio",
      params: { project: "proj_valid" },
    }
  );
});

test("buildRouteCacheKey canonicalizes query parameters and createRoutePageCache evicts oldest unpinned entries", () => {
  assert.equal(
    buildRouteCacheKey("room/create", { tool: "sp-audio-remix", redirect: "audio-studio" }),
    buildRouteCacheKey("room/create", { redirect: "audio-studio", tool: "sp-audio-remix" })
  );
  assert.equal(buildRouteCacheKey("home", { foo: "bar" }), "home");

  const evicted = [];
  const cache = createRoutePageCache({
    maxEntries: 3,
    isPinned: (k) => k.startsWith("room/workspace"),
  });

  cache.set("room/workspace?project=p1", { id: 1 }, (e, k) => evicted.push(k));
  cache.set("explore", { id: 2 }, (e, k) => evicted.push(k));
  cache.set("tool?id=a", { id: 3 }, (e, k) => evicted.push(k));
  // Touch "explore" so "tool?id=a" is the LRU non-pinned item
  assert.equal(cache.get("explore").id, 2);

  cache.set("dev", { id: 4 }, (e, k) => evicted.push(k));
  assert.deepEqual(evicted, ["tool?id=a"]);
  assert.equal(cache.has("room/workspace?project=p1"), true);
  assert.equal(cache.has("explore"), true);
  assert.equal(cache.has("dev"), true);
});

test("migrateLegacyAudioSettings and normalizeAudioSessionState preserve multi-clip splits, stems, zoom, and playhead", () => {
  const legacy = JSON.stringify({
    mode: "sequence",
    aiEnabled: false,
    crossfade: 6.5,
    excluded: ["f_old"],
    tracks: [
      {
        sourceId: "f_1",
        name: "Lead Beat",
        gain: 0.85,
        pan: -0.3,
        mute: false,
        solo: true,
        enabledStems: { bass: false },
        clip: { tempo: 1.12, semitones: -2, delay: 1.5 },
      },
    ],
  });

  const migrated = migrateLegacyAudioSettings(legacy);
  assert.equal(migrated.version, SESSION_SCHEMA_VERSION);
  assert.equal(migrated.mode, "sequence");
  assert.equal(migrated.aiEnabled, false);
  assert.equal(migrated.crossfade, 6.5);
  assert.equal(migrated.tracks[0].enabledStems.bass, false);
  assert.equal(migrated.tracks[0].enabledStems.drums, true);
  assert.equal(migrated.tracks[0].clips.length, 1);
  assert.equal(migrated.tracks[0].clips[0].tempo, 1.12);
  assert.equal(migrated.tracks[0].clips[0].semitones, -2);
  assert.equal(migrated.tracks[0].clips[0].delay, 1.5);

  const v2 = normalizeAudioSessionState({
    pxPerSec: 108,
    snapEnabled: false,
    playheadSec: 4.25,
    timelineScrollLeft: 320,
    selectedClip: { trackId: "t1", clipId: "c2", trackIndex: 0, clipIndex: 1 },
    tracks: [
      {
        sourceId: "f_1",
        name: "Split Track",
        clips: [
          { delay: 0, sourceOffsetSec: 0, rawDurationSec: 2.5, fadeOut: 0.012 },
          { delay: 2.75, sourceOffsetSec: 2.5, rawDurationSec: 2.5, fadeIn: 0.012 },
        ],
      },
    ],
  });
  assert.equal(v2.pxPerSec, 108);
  assert.equal(v2.snapEnabled, false);
  assert.equal(v2.playheadSec, 4.25);
  assert.equal(v2.timelineScrollLeft, 320);
  assert.equal(v2.tracks[0].clips.length, 2);
  assert.equal(v2.tracks[0].clips[1].sourceOffsetSec, 2.5);
  assert.equal(v2.tracks[0].clips[1].rawDurationSec, 2.5);
});

test("normalizeAudioSessionState preserves independent stem lane linkage and source reference settings", () => {
  const state = normalizeAudioSessionState({
    tracks: [
      {
        sourceId: "song-1",
        name: "Song",
        stemSourceReference: true,
        stemOriginalMute: false,
        stemOriginalSolo: false,
        stemLaneKeys: ["mainVoice", "drums"],
        clips: [{ delay: 0, sourceOffsetSec: 0, rawDurationSec: 3 }],
      },
      {
        id: "lane-1",
        role: "stem",
        stemLane: true,
        stemSourceId: "song-1",
        stemKey: "mainVoice",
        stemLabel: "Vocals",
        name: "Song · Vocals",
        clips: [{ delay: 0, sourceOffsetSec: 0, rawDurationSec: 3 }],
      },
    ],
  });

  assert.equal(state.tracks[0].stemSourceReference, true);
  assert.deepEqual(state.tracks[0].stemLaneKeys, ["mainVoice", "drums"]);
  assert.equal(state.tracks[1].role, "stem");
  assert.equal(state.tracks[1].stemLane, true);
  assert.equal(state.tracks[1].stemSourceId, "song-1");
  assert.equal(state.tracks[1].stemKey, "mainVoice");
  assert.equal(state.tracks[1].stemLabel, "Vocals");
});

test("normalizeWorkspaceSession and buildTaskSignature normalize slot states deterministically", () => {
  const ws = normalizeWorkspaceSession({
    draftName: "My Draft",
    draftNotes: "Notes",
    pageScrollTop: 240,
    slots: {
      "slot-1": { toolId: "t2", inputFileId: "f9", params: { param1: 72 }, taskState: "done" },
    },
  }, "proj_99");

  assert.equal(ws.version, SESSION_SCHEMA_VERSION);
  assert.equal(ws.projectId, "proj_99");
  assert.equal(ws.draftName, "My Draft");
  assert.equal(ws.pageScrollTop, 240);
  assert.equal(ws.slots["slot-1"].params.param1, 72);

  assert.equal(
    buildTaskSignature({ b: 2, a: 1 }),
    buildTaskSignature({ a: 1, b: 2 })
  );
});

test("validateAudioSession enforces schema version and structural invariants", () => {
  assert.deepEqual(validateAudioSession(null), {
    ok: false,
    errors: ["Session must be an object"],
  });

  assert.deepEqual(validateAudioSession({ version: 1, tracks: [] }), {
    ok: false,
    errors: [`Unsupported session version: 1`],
  });

  assert.deepEqual(validateAudioSession({ version: SESSION_SCHEMA_VERSION, tracks: "invalid" }), {
    ok: false,
    errors: ["Session tracks must be an array"],
  });

  const valid = normalizeAudioSessionState({
    tracks: [{ name: "Beat", clips: [{ delay: 0 }] }],
  });
  const res = validateAudioSession(valid);
  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
});

test("normalizeAudioSessionState captures session identity, timestamps, missing assets, and multi-clip audio ratios", () => {
  const custom = normalizeAudioSessionState({
    sessionId: "sess_test_123",
    sessionName: "Hit Remix Session",
    createdAt: 1718000000000,
    updatedAt: 1718000010000,
    audioEngineVersion: "2.1.0",
    sampleRate: 48000,
    masterSettings: { gain: 0.95, limiter: true, peakDbfs: -1.2 },
    missingAssets: ["asset_missing_1", "asset_missing_2", "asset_missing_1"],
    tracks: [
      {
        sourceId: "src_vocal",
        name: "Lead Vocal",
        gain: 0.9,
        pan: 0.1,
        mute: false,
        solo: false,
        clips: [
          {
            id: "clip_v1",
            delay: 1.25,
            start: 1.25,
            sourceOffsetSec: 0.5,
            rawDurationSec: 4.0,
            gain: 0.85,
            tempo: 1.05,
            aiTempoRatio: 1.05,
            semitones: 2,
            fadeIn: 0.05,
            fadeOut: 0.1,
          },
        ],
      },
    ],
  });

  assert.equal(custom.version, SESSION_SCHEMA_VERSION);
  assert.equal(custom.sessionId, "sess_test_123");
  assert.equal(custom.sessionName, "Hit Remix Session");
  assert.equal(custom.createdAt, 1718000000000);
  assert.equal(custom.updatedAt, 1718000010000);
  assert.equal(custom.audioEngineVersion, "2.1.0");
  assert.equal(custom.sampleRate, 48000);
  assert.equal(custom.masterSettings.gain, 0.95);
  assert.equal(custom.masterSettings.peakDbfs, -1.2);
  assert.deepEqual(custom.missingAssets, ["asset_missing_1", "asset_missing_2"]);

  const clip = custom.tracks[0].clips[0];
  assert.equal(clip.id, "clip_v1");
  assert.equal(clip.delay, 1.25);
  assert.equal(clip.sourceOffsetSec, 0.5);
  assert.equal(clip.rawDurationSec, 4.0);
  assert.equal(clip.gain, 0.85);
  assert.equal(clip.tempo, 1.05);
  assert.equal(clip.aiTempoRatio, 1.05);
  assert.equal(clip.semitones, 2);
  assert.equal(clip.fadeIn, 0.05);
  assert.equal(clip.fadeOut, 0.1);
});

test("normalizeAudioSessionState preserves stemModel, stemLabels, stemManifest, and pendingSeparationJob", () => {
  const restored = normalizeAudioSessionState({
    tracks: [
      {
        sourceId: "src_1",
        name: "Track One",
        stemModel: "htdemucs_6s",
        stemLabels: { mainVoice: "Vocals", backingVoice: "Guitar", piano: "Piano" },
        stemManifest: { model: "htdemucs_6s", status: "complete", sampleRate: 44100 },
        pendingSeparationJob: { predictionId: "pred_123", model: "htdemucs_6s", status: "processing" },
        clips: [{ delay: 0 }],
      },
    ],
  });

  assert.equal(restored.tracks[0].stemModel, "htdemucs_6s");
  assert.equal(restored.tracks[0].stemLabels.piano, "Piano");
  assert.equal(restored.tracks[0].stemManifest.status, "complete");
  assert.equal(restored.tracks[0].pendingSeparationJob.predictionId, "pred_123");
});

