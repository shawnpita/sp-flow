// Pure session, route-gating, and LRU page-cache helpers for SP Flow.

export const SESSION_SCHEMA_VERSION = 2;

export const PROJECT_REQUIRED_ROUTES = Object.freeze([
  "room/workspace",
  "audio-studio",
]);

const DEFAULT_STEM_MASK = Object.freeze({
  mainVoice: true,
  backingVoice: true,
  guitarKeys: true,
  bass: true,
  drums: true,
  piano: true,
});

export function isProjectRequiredRoute(routeName = "") {
  return PROJECT_REQUIRED_ROUTES.includes(String(routeName || "").trim());
}

/**
 * Enforces global project context before entering executable workspaces or tools.
 * Non-gated routes pass through unchanged.
 */
export function resolveProjectGate(routeName, params = {}, projectExists = () => false) {
  const cleanRoute = String(routeName || "home").trim() || "home";
  const safeParams = params && typeof params === "object" ? { ...params } : {};

  if (!isProjectRequiredRoute(cleanRoute)) {
    return { allowed: true, route: cleanRoute, params: safeParams };
  }

  const pid = String(safeParams.project || "").trim();
  if (pid && projectExists(pid)) {
    return {
      allowed: true,
      route: cleanRoute,
      params: { ...safeParams, project: pid },
    };
  }

  const nextParams = {
    redirect: cleanRoute,
    reason: pid ? "missing-project" : "project-required",
  };
  const explicitTool = String(safeParams.tool || "").trim();
  if (cleanRoute === "audio-studio") {
    nextParams.tool = explicitTool || "sp-audio-remix";
  } else if (explicitTool) {
    nextParams.tool = explicitTool;
  }

  return {
    allowed: false,
    route: "room/create",
    params: nextParams,
  };
}

/**
 * Canonical cache key builder so param key insertion order never creates duplicate entries.
 */
export function buildRouteCacheKey(routeName = "home", params = {}) {
  const cleanRoute = String(routeName || "home").trim() || "home";
  if (cleanRoute === "home") return "home";
  const entries = Object.entries(params || {})
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== "")
    .sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return cleanRoute;
  const qs = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
  return `${cleanRoute}?${qs}`;
}

/**
 * Bounded LRU route-page cache with pinned-route preference when choosing eviction victims.
 */
export function createRoutePageCache({ maxEntries = 10, isPinned = () => false } = {}) {
  const cap = Math.max(1, Number(maxEntries) || 10);
  const map = new Map();

  const evictVictim = (onEvict) => {
    let victimKey = null;
    for (const [k, entry] of map.entries()) {
      if (!isPinned(k, entry)) {
        victimKey = k;
        break;
      }
    }
    if (victimKey === null) {
      victimKey = map.keys().next().value ?? null;
    }
    if (victimKey !== null) {
      const removed = map.get(victimKey);
      map.delete(victimKey);
      if (typeof onEvict === "function") onEvict(removed, victimKey);
    }
  };

  return {
    has(key) {
      return map.has(key);
    },
    get(key) {
      if (!map.has(key)) return null;
      const entry = map.get(key);
      map.delete(key);
      map.set(key, entry);
      return entry;
    },
    peek(key) {
      return map.get(key) || null;
    },
    set(key, entry, onEvict) {
      if (map.has(key)) {
        map.delete(key);
      } else {
        while (map.size >= cap) {
          evictVictim(onEvict);
        }
      }
      map.set(key, entry);
      return entry;
    },
    delete(key, onEvict) {
      if (!map.has(key)) return false;
      const removed = map.get(key);
      map.delete(key);
      if (typeof onEvict === "function") onEvict(removed, key);
      return true;
    },
    deleteWhere(predicate, onEvict) {
      let count = 0;
      for (const [k, entry] of [...map.entries()]) {
        if (predicate(k, entry)) {
          map.delete(k);
          count++;
          if (typeof onEvict === "function") onEvict(entry, k);
        }
      }
      return count;
    },
    clear(onEvict) {
      for (const [k, entry] of [...map.entries()]) {
        map.delete(k);
        if (typeof onEvict === "function") onEvict(entry, k);
      }
    },
    keys() {
      return Array.from(map.keys());
    },
    size() {
      return map.size;
    },
  };
}

function normalizeClipMeta(raw) {
  if (!raw || typeof raw !== "object") return null;
  const delay = Math.max(0, Number(raw.delay ?? raw.start ?? 0) || 0);
  const start = Math.max(0, Number(raw.start ?? delay) || 0);
  const sourceOffsetSec = Math.max(0, Number(raw.sourceOffsetSec ?? 0) || 0);
  const rawDurationSec = Number(raw.rawDurationSec ?? 0) || 0;
  return {
    id: String(raw.id || ""),
    label: String(raw.label || ""),
    delay,
    start,
    sourceOffsetSec,
    rawDurationSec: rawDurationSec > 0 ? rawDurationSec : 0,
    gain: Number.isFinite(Number(raw.gain)) ? Math.max(0, Number(raw.gain)) : 1,
    tempo: Number.isFinite(Number(raw.tempo)) ? Math.max(0.25, Math.min(4, Number(raw.tempo))) : 1,
    aiTempoRatio: Number.isFinite(Number(raw.aiTempoRatio)) ? Math.max(0.25, Math.min(4, Number(raw.aiTempoRatio))) : 1,
    semitones: Number.isFinite(Number(raw.semitones)) ? Math.max(-24, Math.min(24, Number(raw.semitones))) : 0,
    fadeIn: Math.max(0, Number(raw.fadeIn ?? raw.fadeInSec ?? 0) || 0),
    fadeOut: Math.max(0, Number(raw.fadeOut ?? raw.fadeOutSec ?? 0) || 0),
  };
}

export function normalizeAudioSessionState(raw = null) {
  if (!raw || typeof raw !== "object") return null;
  const tracks = Array.isArray(raw.tracks)
    ? raw.tracks
      .filter((t) => t && typeof t === "object")
      .map((t) => {
        const hasClipsArray = Array.isArray(t.clips);
        const clips = hasClipsArray
          ? t.clips.map(normalizeClipMeta).filter(Boolean)
          : t.clip
            ? [normalizeClipMeta(t.clip)].filter(Boolean)
            : null;
        const stemLabels = t.stemLabels && typeof t.stemLabels === "object" && !Array.isArray(t.stemLabels)
          ? Object.fromEntries(Object.entries(t.stemLabels).map(([k, v]) => [String(k), String(v)]))
          : null;
        const stemManifest = t.stemManifest && typeof t.stemManifest === "object" && !Array.isArray(t.stemManifest)
          ? { ...t.stemManifest }
          : null;
        const pendingSeparationJob = t.pendingSeparationJob && typeof t.pendingSeparationJob === "object" && !Array.isArray(t.pendingSeparationJob)
          ? {
              predictionId: String(t.pendingSeparationJob.predictionId || ""),
              model: String(t.pendingSeparationJob.model || ""),
              sourcePath: String(t.pendingSeparationJob.sourcePath || ""),
              status: String(t.pendingSeparationJob.status || ""),
              updatedAt: String(t.pendingSeparationJob.updatedAt || ""),
            }
          : null;
        return {
          id: String(t.id || ""),
          sourceId: String(t.sourceId || ""),
          name: String(t.name || "Untitled track"),
          role: t.role === "recording" ? "recording" : t.role === "stem" ? "stem" : "song",
          stemLane: t.role === "stem" || Boolean(t.stemLane),
          ...(t.stemSourceId ? { stemSourceId: String(t.stemSourceId) } : {}),
          ...(t.stemKey ? { stemKey: String(t.stemKey) } : {}),
          ...(t.stemLabel ? { stemLabel: String(t.stemLabel) } : {}),
          stemSourceReference: Boolean(t.stemSourceReference),
          stemOriginalMute: Boolean(t.stemOriginalMute),
          stemOriginalSolo: Boolean(t.stemOriginalSolo),
          ...(Array.isArray(t.stemLaneKeys) ? { stemLaneKeys: t.stemLaneKeys.map((key) => String(key)) } : {}),
          gain: Number.isFinite(Number(t.gain)) ? Math.max(0, Math.min(4, Number(t.gain))) : 1,
          pan: Number.isFinite(Number(t.pan)) ? Math.max(-1, Math.min(1, Number(t.pan))) : 0,
          mute: Boolean(t.mute),
          solo: Boolean(t.solo),
          manualGainLocked: Boolean(t.manualGainLocked),
          manualPanLocked: Boolean(t.manualPanLocked),
          manualTempoLocked: Boolean(t.manualTempoLocked),
          stemModel: typeof t.stemModel === "string" && t.stemModel.trim() ? String(t.stemModel).trim() : undefined,
          ...(stemLabels ? { stemLabels } : {}),
          ...(stemManifest ? { stemManifest } : {}),
          ...(pendingSeparationJob?.predictionId ? { pendingSeparationJob } : {}),
          enabledStems: {
            ...DEFAULT_STEM_MASK,
            ...(t.enabledStems && typeof t.enabledStems === "object" ? t.enabledStems : {}),
          },
          clips,
        };
      })
    : [];

  return {
    version: SESSION_SCHEMA_VERSION,
    sessionId: String(raw.sessionId || "").trim() || `sess_${Date.now().toString(36)}`,
    sessionName: String(raw.sessionName || raw.name || "").trim() || "Audio Studio Session",
    createdAt: Number(raw.createdAt || Date.now()),
    updatedAt: Number(raw.updatedAt || Date.now()),
    audioEngineVersion: String(raw.audioEngineVersion || "2.1.0"),
    sampleRate: Math.max(8000, Math.min(192000, Number(raw.sampleRate || 44100))),
    mode: raw.mode === "sequence" ? "sequence" : "layer",
    aiEnabled: typeof raw.aiEnabled === "boolean" ? raw.aiEnabled : true,
    crossfade: Math.max(0, Math.min(30, Number(raw.crossfade ?? 4) || 0)),
    pxPerSec: Math.max(28, Math.min(160, Number(raw.pxPerSec ?? 76) || 76)),
    snapEnabled: typeof raw.snapEnabled === "boolean" ? raw.snapEnabled : true,
    playheadSec: Math.max(0, Number(raw.playheadSec ?? 0) || 0),
    timelineScrollLeft: Math.max(0, Number(raw.timelineScrollLeft ?? 0) || 0),
    masterSettings: {
      gain: Number.isFinite(Number(raw.masterSettings?.gain)) ? Math.max(0, Math.min(4, Number(raw.masterSettings.gain))) : 1,
      limiter: typeof raw.masterSettings?.limiter === "boolean" ? raw.masterSettings.limiter : true,
      peakDbfs: Number.isFinite(Number(raw.masterSettings?.peakDbfs)) ? Number(raw.masterSettings.peakDbfs) : null,
    },
    selectedClip: raw.selectedClip && typeof raw.selectedClip === "object"
      ? {
          trackId: String(raw.selectedClip.trackId || ""),
          clipId: String(raw.selectedClip.clipId || ""),
          trackIndex: Number.isInteger(raw.selectedClip.trackIndex) ? raw.selectedClip.trackIndex : 0,
          clipIndex: Number.isInteger(raw.selectedClip.clipIndex) ? raw.selectedClip.clipIndex : 0,
        }
      : null,
    excluded: Array.isArray(raw.excluded) ? [...new Set(raw.excluded.map(String).filter(Boolean))] : [],
    missingAssets: Array.isArray(raw.missingAssets) ? [...new Set(raw.missingAssets.map(String).filter(Boolean))] : [],
    tracks,
  };
}

export function validateAudioSession(session) {
  const errors = [];
  if (!session || typeof session !== "object") {
    return { ok: false, errors: ["Session must be an object"] };
  }
  if (session.version !== SESSION_SCHEMA_VERSION) {
    errors.push(`Unsupported session version: ${session.version}`);
  }
  if (!Array.isArray(session.tracks)) {
    errors.push("Session tracks must be an array");
  }
  return { ok: errors.length === 0, errors };
}

export function migrateLegacyAudioSettings(legacyJson) {
  if (!legacyJson) return null;
  let parsed = legacyJson;
  if (typeof legacyJson === "string") {
    try {
      parsed = JSON.parse(legacyJson);
    } catch {
      return null;
    }
  }
  return normalizeAudioSessionState(parsed);
}

export function normalizeWorkspaceSession(raw = null, projectId = "") {
  const base = raw && typeof raw === "object" ? raw : {};
  const pid = String(projectId || base.projectId || "");
  const slots = {};
  if (base.slots && typeof base.slots === "object") {
    for (const [k, v] of Object.entries(base.slots)) {
      if (!v || typeof v !== "object") continue;
      slots[String(k)] = {
        toolId: String(v.toolId || ""),
        kind: String(v.kind || ""),
        inputFileId: String(v.inputFileId || ""),
        params: v.params && typeof v.params === "object" ? { ...v.params } : {},
        outputMeta: v.outputMeta && typeof v.outputMeta === "object" ? { ...v.outputMeta } : null,
        taskState: String(v.taskState || "idle"),
      };
    }
  }
  return {
    version: SESSION_SCHEMA_VERSION,
    projectId: pid,
    updatedAt: Number(base.updatedAt || Date.now()),
    draftName: typeof base.draftName === "string" ? base.draftName : null,
    draftNotes: typeof base.draftNotes === "string" ? base.draftNotes : null,
    pageScrollTop: Math.max(0, Number(base.pageScrollTop ?? 0) || 0),
    slots,
    audioStudio: base.audioStudio ? normalizeAudioSessionState(base.audioStudio) : null,
  };
}

export function buildTaskSignature(parts = {}) {
  const keys = Object.keys(parts || {}).sort();
  return keys.map((k) => `${k}=${JSON.stringify(parts[k] ?? null)}`).join("&");
}
