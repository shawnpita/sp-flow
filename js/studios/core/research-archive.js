// Versioned, bounded research archiving backed by IndexedDB with a safe localStorage fallback.
import {
  deleteResearchArchiveRecord,
  getAllResearchArchiveRecords,
  getResearchArchiveRecord,
  putResearchArchiveRecord
} from "../../store.js";

export const RESEARCH_ARCHIVE_SCHEMA_VERSION = 1;
export const RESEARCH_ARCHIVE_STORAGE_KEY = "sp_flow_research_archives_v1";
export const MAX_RESEARCH_ARCHIVES = 35;
export const MAX_ARCHIVE_SOURCES = 24;
export const MAX_ARCHIVE_FULLTEXT_CHARS = 6000;
export const MAX_ARCHIVE_RECORD_BYTES = 180_000;
export const MAX_FALLBACK_STORAGE_BYTES = 240_000;

const SENSITIVE_QUERY_KEYS = new Set([
  "token", "access_token", "refresh_token", "id_token", "apikey", "api_key",
  "key", "secret", "password", "passwd", "auth", "authorization", "session",
  "sessionid", "sid", "cookie", "code", "signature", "sig", "bearer",
  "private_key", "client_secret", "service_role"
]);

export function sanitizeArchiveUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    parsed.username = "";
    parsed.password = "";
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.href.slice(0, 1000);
  } catch {
    return "";
  }
}

export function stripSensitiveText(value, maxLen = 1200) {
  const cleaned = String(value || "")
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, "[redacted-token]")
    .replace(/\b(?:sk|pk|rk|ghp|gho|github_pat|AIza|sb_secret|sbp)_[A-Za-z0-9_-]{12,}\b/g, "[redacted-key]")
    .replace(/\b(api[_-]?key|access[_-]?token|secret|password|authorization)\s*[:=]\s*["']?[A-Za-z0-9\-._~+/]{10,}["']?/gi, "$1=[redacted]")
    .trim();
  return maxLen > 0 ? cleaned.slice(0, maxLen) : cleaned;
}

function cleanStringArray(items, limit = 16, maxLen = 360) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    const text = stripSensitiveText(item, maxLen);
    if (text && !out.includes(text)) out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

function cleanProfileList(items, limit = 16) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const url = sanitizeArchiveUrl(item.url);
    const platform = stripSensitiveText(item.platform || "Profile", 48);
    const handle = stripSensitiveText(item.handle || "", 80).replace(/^@+/, "");
    if (!url && !handle) continue;
    out.push({
      platform,
      handle,
      url,
      verification: stripSensitiveText(item.verification || "unverified_profile_url", 48),
      verificationLabel: stripSensitiveText(item.verificationLabel || "", 64),
      basis: stripSensitiveText(item.basis || "", 320),
      sourceTitle: stripSensitiveText(item.sourceTitle || "", 160),
      sourceUrl: sanitizeArchiveUrl(item.sourceUrl),
      confidence: Number.isFinite(Number(item.confidence)) ? Number(item.confidence) : 0
    });
    if (out.length >= limit) break;
  }
  return out;
}

function cleanSourcesList(items, fullTextLimit = MAX_ARCHIVE_FULLTEXT_CHARS, maxSources = MAX_ARCHIVE_SOURCES) {
  if (!Array.isArray(items)) return [];
  const out = [];
  let fullTextStoredCount = 0;
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const url = sanitizeArchiveUrl(item.url);
    const title = stripSensitiveText(item.title || url || "Untitled source", 240);
    if (!url && !title) continue;
    const rawFullText = fullTextLimit > 0 && fullTextStoredCount < 4 ? stripSensitiveText(item.fullText || "", fullTextLimit) : "";
    if (rawFullText) fullTextStoredCount++;
    out.push({
      title,
      url,
      domain: stripSensitiveText(item.domain || "", 120),
      provider: stripSensitiveText(item.provider || "", 64),
      snippet: stripSensitiveText(item.snippet || "", 900),
      publishedDate: stripSensitiveText(item.publishedDate || "", 64),
      relevanceScore: Math.max(0, Math.min(100, Number(item.relevanceScore) || 0)),
      relevanceNote: stripSensitiveText(item.relevanceNote || "", 260),
      matchTier: stripSensitiveText(item.matchTier || "", 48),
      matchedDimensions: cleanStringArray(item.matchedDimensions, 8, 48),
      matchedTerms: cleanStringArray(item.matchedTerms, 10, 64),
      ...(rawFullText ? { fullText: rawFullText } : {})
    });
    if (out.length >= maxSources) break;
  }
  return out;
}

function cleanInstagramDiscovery(value) {
  if (!value || typeof value !== "object") return null;
  return {
    directIndexed: value.directIndexed === true,
    crossPlatformMentions: Math.max(0, Math.round(Number(value.crossPlatformMentions) || 0)),
    candidateUrls: (Array.isArray(value.candidateUrls) ? value.candidateUrls : []).map(sanitizeArchiveUrl).filter(Boolean).slice(0, 6),
    notes: stripSensitiveText(value.notes || "", 500)
  };
}

function cleanPublicLocation(value) {
  if (!value || typeof value !== "object" || !String(value.name || "").trim()) return null;
  return {
    name: stripSensitiveText(value.name, 100),
    level: stripSensitiveText(value.level || "", 24),
    evidence: stripSensitiveText(value.evidence || "", 420),
    sourceUrls: (Array.isArray(value.sourceUrls) ? value.sourceUrls : []).map(sanitizeArchiveUrl).filter(Boolean).slice(0, 4),
    sourceTitles: cleanStringArray(value.sourceTitles, 4, 140),
    note: stripSensitiveText(value.note || "", 280)
  };
}

function cleanMaps(value) {
  if (!value || typeof value !== "object") return null;
  const places = (Array.isArray(value.places) ? value.places : []).slice(0, 10).map((place) => ({
    name: stripSensitiveText(place?.name || "Place", 140),
    address: stripSensitiveText(place?.address || "", 240),
    rating: place?.rating ? Number(place.rating) : null,
    mapsUrl: sanitizeArchiveUrl(place?.mapsUrl),
    website: sanitizeArchiveUrl(place?.website)
  }));
  return {
    mapUrl: sanitizeArchiveUrl(value.mapUrl),
    note: stripSensitiveText(value.note || "", 280),
    places
  };
}

export function normalizeResearchArchive(conversationId, rawState) {
  const cleanId = String(conversationId || "").trim().slice(0, 80);
  if (!cleanId || !rawState || typeof rawState !== "object") return null;
  if (Number(rawState.schemaVersion || RESEARCH_ARCHIVE_SCHEMA_VERSION) > RESEARCH_ARCHIVE_SCHEMA_VERSION) {
    return null;
  }

  const query = stripSensitiveText(rawState.query || rawState.originalPrompt || "", 400);
  const originalPrompt = stripSensitiveText(rawState.originalPrompt || rawState.query || "", 500);
  const searchedAt = stripSensitiveText(rawState.searchedAt || "", 64) || new Date().toISOString();
  const updatedAt = Math.max(0, Number(rawState.updatedAt) || Date.parse(searchedAt) || Date.now());
  const archivedAt = Math.max(0, Number(rawState.archivedAt) || updatedAt);

  const normalized = {
    schemaVersion: RESEARCH_ARCHIVE_SCHEMA_VERSION,
    conversationId: cleanId,
    updatedAt,
    archivedAt,
    searchedAt,
    visible: true,
    busy: false,
    archived: true,
    error: rawState.error === true,
    query,
    originalPrompt,
    subject: stripSensitiveText(rawState.subject || "", 160),
    subjectType: stripSensitiveText(rawState.subjectType || "", 48),
    intent: stripSensitiveText(rawState.intent || "", 64),
    aliases: cleanStringArray(rawState.aliases, 12, 80),
    researchVariations: cleanStringArray(rawState.researchVariations, 16, 120),
    searchPlan: cleanStringArray(rawState.searchPlan, 16, 200),
    provider: stripSensitiveText(rawState.provider || "", 160),
    confidenceTier: stripSensitiveText(rawState.confidenceTier || "", 48),
    confidenceLabel: stripSensitiveText(rawState.confidenceLabel || "", 80),
    confidenceSummary: stripSensitiveText(rawState.confidenceSummary || "", 900),
    discoveredProfiles: cleanProfileList(rawState.discoveredProfiles, 16),
    socialProfiles: cleanProfileList(rawState.socialProfiles, 16),
    creatorActivity: cleanStringArray(rawState.creatorActivity, 16, 360),
    contradictions: cleanStringArray(rawState.contradictions, 12, 360),
    missingEvidence: cleanStringArray(rawState.missingEvidence, 12, 360),
    instagramDiscovery: cleanInstagramDiscovery(rawState.instagramDiscovery),
    publicLocation: cleanPublicLocation(rawState.publicLocation),
    maps: cleanMaps(rawState.maps),
    sources: cleanSourcesList(rawState.sources, MAX_ARCHIVE_FULLTEXT_CHARS, MAX_ARCHIVE_SOURCES),
    status: stripSensitiveText(rawState.status || "", 240),
    note: stripSensitiveText(rawState.note || "", 900),
    emptyMessage: stripSensitiveText(rawState.emptyMessage || "", 400)
  };

  return fitArchiveRecordToSize(normalized, rawState.sources, MAX_ARCHIVE_RECORD_BYTES);
}

export function fitArchiveRecordToSize(record, originalSources = null, maxBytes = MAX_ARCHIVE_RECORD_BYTES) {
  const serializeLength = (candidate) => JSON.stringify(candidate).length;
  if (serializeLength(record) <= maxBytes) return record;

  const rawSources = Array.isArray(originalSources) ? originalSources : record.sources;
  const steps = [
    { fullTextLimit: 2000, maxSources: 20 },
    { fullTextLimit: 600, maxSources: 16 },
    { fullTextLimit: 0, maxSources: 16 },
    { fullTextLimit: 0, maxSources: 8 }
  ];
  let current = record;
  for (const step of steps) {
    current = {
      ...current,
      sources: cleanSourcesList(rawSources, step.fullTextLimit, step.maxSources)
    };
    if (serializeLength(current) <= maxBytes) return current;
  }
  return current;
}

function isQuotaError(error) {
  const name = String(error?.name || "");
  const message = String(error?.message || "");
  return name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    /quota/i.test(message);
}

export function createResearchArchiveStore(options = {}) {
  const hasDefaultIdb =
    !options.idb &&
    typeof indexedDB !== "undefined";
  const idb = options.idb || (hasDefaultIdb ? {
    put: putResearchArchiveRecord,
    get: getResearchArchiveRecord,
    getAll: getAllResearchArchiveRecords,
    delete: deleteResearchArchiveRecord
  } : null);
  const storage = options.storage || (typeof localStorage !== "undefined" ? localStorage : null);
  const maxArchives = Math.max(1, Number(options.maxArchives) || MAX_RESEARCH_ARCHIVES);
  const maxRecordBytes = Math.max(4096, Number(options.maxRecordBytes) || MAX_ARCHIVE_RECORD_BYTES);
  const maxFallbackBytes = Math.max(8192, Number(options.maxFallbackBytes) || MAX_FALLBACK_STORAGE_BYTES);

  const readFallbackMap = () => {
    if (!storage) return {};
    try {
      const parsed = JSON.parse(storage.getItem(RESEARCH_ARCHIVE_STORAGE_KEY) || "{}");
      const rawMap = parsed?.archives && typeof parsed.archives === "object" ? parsed.archives : parsed;
      if (!rawMap || typeof rawMap !== "object") return {};
      const valid = {};
      for (const [id, entry] of Object.entries(rawMap)) {
        const normalized = normalizeResearchArchive(id, entry);
        if (normalized) valid[id] = normalized;
      }
      return valid;
    } catch {
      return {};
    }
  };

  const writeFallbackMap = (mapObj) => {
    if (!storage) return false;
    let entries = Object.values(mapObj)
      .filter(Boolean)
      .sort((a, b) => (b.archivedAt || b.updatedAt || 0) - (a.archivedAt || a.updatedAt || 0))
      .slice(0, maxArchives)
      .map((entry) => fitArchiveRecordToSize(entry, entry.sources, Math.min(maxRecordBytes, 45_000)));

    const buildPayload = (list) => {
      const obj = {};
      for (const item of list) obj[item.conversationId] = item;
      return JSON.stringify({ schemaVersion: RESEARCH_ARCHIVE_SCHEMA_VERSION, archives: obj });
    };

    let payload = buildPayload(entries);
    while (payload.length > maxFallbackBytes && entries.length > 1) {
      entries.pop();
      payload = buildPayload(entries);
    }
    if (payload.length > maxFallbackBytes && entries.length === 1) {
      entries = [fitArchiveRecordToSize({ ...entries[0], sources: cleanSourcesList(entries[0].sources, 0, 8) }, null, maxFallbackBytes - 512)];
      payload = buildPayload(entries);
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        storage.setItem(RESEARCH_ARCHIVE_STORAGE_KEY, payload);
        return true;
      } catch (err) {
        if (!isQuotaError(err) || entries.length <= 1) return false;
        entries = entries.slice(0, Math.max(1, Math.floor(entries.length / 2)));
        payload = buildPayload(entries);
      }
    }
    return false;
  };

  async function enforceIdbLimit(knownRecords = null) {
    if (!idb?.getAll || !idb?.delete) return;
    try {
      const all = Array.isArray(knownRecords) ? knownRecords : await idb.getAll();
      if (!Array.isArray(all) || all.length <= maxArchives) return;
      const sorted = [...all].sort((a, b) => (b.archivedAt || b.updatedAt || 0) - (a.archivedAt || a.updatedAt || 0));
      for (const obsolete of sorted.slice(maxArchives)) {
        if (obsolete?.conversationId) await idb.delete(obsolete.conversationId).catch(() => {});
      }
    } catch { /* ignore IDB pruning error */ }
  }

  async function save(conversationId, rawState) {
    const normalized = normalizeResearchArchive(conversationId, rawState);
    if (!normalized) return null;
    const sized = fitArchiveRecordToSize(normalized, rawState?.sources, maxRecordBytes);

    let savedInIdb = false;
    if (idb?.put) {
      try {
        await idb.put(sized);
        savedInIdb = true;
        await enforceIdbLimit();
      } catch (err) {
        if (isQuotaError(err) && idb?.getAll && idb?.delete) {
          try {
            const all = await idb.getAll();
            const sorted = (Array.isArray(all) ? all : []).sort((a, b) => (a.archivedAt || a.updatedAt || 0) - (b.archivedAt || b.updatedAt || 0));
            const evictCount = Math.max(1, Math.ceil(sorted.length / 2));
            for (const victim of sorted.slice(0, evictCount)) {
              if (victim?.conversationId && victim.conversationId !== sized.conversationId) {
                await idb.delete(victim.conversationId).catch(() => {});
              }
            }
            const compact = fitArchiveRecordToSize(sized, rawState?.sources, Math.floor(maxRecordBytes / 3));
            await idb.put(compact);
            savedInIdb = true;
          } catch {
            savedInIdb = false;
          }
        }
      }
    }

    // Keep fallback synchronized for instant synchronous/offline safety or when IDB is unavailable.
    const fallbackMap = readFallbackMap();
    fallbackMap[sized.conversationId] = savedInIdb
      ? fitArchiveRecordToSize({ ...sized, sources: cleanSourcesList(sized.sources, 0, 12) }, null, 28_000)
      : sized;
    const savedInFallback = writeFallbackMap(fallbackMap);

    return {
      record: sized,
      backend: savedInIdb ? "indexeddb" : (savedInFallback ? "localstorage" : "memory")
    };
  }

  async function load(conversationId) {
    const cleanId = String(conversationId || "").trim().slice(0, 80);
    if (!cleanId) return null;
    if (idb?.get) {
      try {
        const record = await idb.get(cleanId);
        const normalized = normalizeResearchArchive(cleanId, record);
        if (normalized) return normalized;
      } catch { /* fall through to fallback */ }
    }
    const fallbackMap = readFallbackMap();
    return fallbackMap[cleanId] || null;
  }

  async function loadAll(activeConversationIds = null) {
    const merged = new Map();
    const fallbackMap = readFallbackMap();
    for (const [id, entry] of Object.entries(fallbackMap)) {
      if (entry) merged.set(id, entry);
    }
    if (idb?.getAll) {
      try {
        const rows = await idb.getAll();
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const normalized = normalizeResearchArchive(row?.conversationId, row);
            if (!normalized) continue;
            const prev = merged.get(normalized.conversationId);
            if (!prev || (normalized.archivedAt || 0) >= (prev.archivedAt || 0)) {
              merged.set(normalized.conversationId, normalized);
            }
          }
        }
      } catch { /* keep fallback entries */ }
    }
    if (Array.isArray(activeConversationIds)) {
      const allowed = new Set(activeConversationIds.map(String));
      for (const key of [...merged.keys()]) {
        if (!allowed.has(key)) merged.delete(key);
      }
    }
    return merged;
  }

  async function remove(conversationId) {
    const cleanId = String(conversationId || "").trim().slice(0, 80);
    if (!cleanId) return;
    if (idb?.delete) {
      try { await idb.delete(cleanId); } catch { /* ignore */ }
    }
    const fallbackMap = readFallbackMap();
    if (fallbackMap[cleanId]) {
      delete fallbackMap[cleanId];
      writeFallbackMap(fallbackMap);
    }
  }

  async function prune(validConversationIds = []) {
    const allowed = new Set((Array.isArray(validConversationIds) ? validConversationIds : []).map(String));
    const all = await loadAll();
    const retained = [];
    for (const [id, entry] of all.entries()) {
      if (allowed.size && !allowed.has(id)) {
        await remove(id);
      } else {
        retained.push(entry);
      }
    }
    retained.sort((a, b) => (b.archivedAt || b.updatedAt || 0) - (a.archivedAt || a.updatedAt || 0));
    for (const extra of retained.slice(maxArchives)) {
      await remove(extra.conversationId);
    }
  }

  return { save, load, loadAll, remove, prune };
}

const defaultStore = createResearchArchiveStore();

export const saveResearchArchive = (conversationId, state) => defaultStore.save(conversationId, state);
export const loadResearchArchive = (conversationId) => defaultStore.load(conversationId);
export const loadAllResearchArchives = (activeConversationIds = null) => defaultStore.loadAll(activeConversationIds);
export const deleteResearchArchive = (conversationId) => defaultStore.remove(conversationId);
export const pruneResearchArchives = (validConversationIds = []) => defaultStore.prune(validConversationIds);
