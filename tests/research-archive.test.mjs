import test from "node:test";
import assert from "node:assert/strict";
import {
  RESEARCH_ARCHIVE_SCHEMA_VERSION,
  RESEARCH_ARCHIVE_STORAGE_KEY,
  sanitizeArchiveUrl,
  stripSensitiveText,
  normalizeResearchArchive,
  fitArchiveRecordToSize,
  createResearchArchiveStore
} from "../js/studios/core/research-archive.js";

function createMemoryStorage(options = {}) {
  const data = new Map();
  let quotaOnce = Boolean(options.quotaOnce);
  let alwaysQuota = Boolean(options.alwaysQuota);
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (alwaysQuota || quotaOnce) {
        quotaOnce = false;
        const err = new Error("Quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
      }
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
    _map: data
  };
}

function createMemoryIdb(options = {}) {
  const rows = new Map();
  let quotaOnce = Boolean(options.quotaOnce);
  let failAll = Boolean(options.failAll);
  return {
    async put(record) {
      if (failAll) throw new Error("IndexedDB unavailable");
      if (quotaOnce) {
        quotaOnce = false;
        const err = new Error("QuotaExceededError on IDB");
        err.name = "QuotaExceededError";
        throw err;
      }
      rows.set(record.conversationId, structuredClone(record));
      return true;
    },
    async get(conversationId) {
      if (failAll) throw new Error("IndexedDB unavailable");
      return rows.has(conversationId) ? structuredClone(rows.get(conversationId)) : null;
    },
    async getAll() {
      if (failAll) throw new Error("IndexedDB unavailable");
      return [...rows.values()].map((item) => structuredClone(item));
    },
    async delete(conversationId) {
      if (failAll) throw new Error("IndexedDB unavailable");
      rows.delete(conversationId);
      return true;
    },
    _rows: rows
  };
}

test("normalizeResearchArchive retains full Phase 4 workspace metadata, sources, social candidates, confidence, and conclusions", () => {
  const normalized = normalizeResearchArchive("chat_remiboy", {
    query: "find remiboy 494 on instagram",
    originalPrompt: "find remiboy 494 on instagram",
    searchedAt: "2026-12-16T08:00:00.000Z",
    subject: "remiboy494",
    subjectType: "creator",
    intent: "creator_discovery",
    aliases: ["remiboy 494"],
    researchVariations: ["remiboy494", "\"remiboy 494\" artist"],
    searchPlan: ["\"remiboy494\" Instagram", "\"remiboy494\" SoundCloud"],
    provider: "Brave Search · DuckDuckGo",
    confidenceTier: "strong_candidate",
    confidenceLabel: "Strong candidate",
    confidenceSummary: "Matched music credits and handle variations across public sources.",
    socialProfiles: [
      {
        platform: "Instagram",
        handle: "remiboy494",
        url: "https://www.instagram.com/remiboy494/",
        verification: "unverified_profile_url",
        verificationLabel: "Unverified profile URL",
        basis: "Cross-platform mention from public SoundCloud track description.",
        sourceTitle: "remiboy494 on SoundCloud",
        sourceUrl: "https://soundcloud.com/remiboy494",
        confidence: 78
      }
    ],
    discoveredProfiles: [
      {
        platform: "SoundCloud",
        handle: "remiboy494",
        url: "https://soundcloud.com/remiboy494",
        verification: "confirmed_profile",
        confidence: 92
      }
    ],
    creatorActivity: ["Uploaded independent tracks on SoundCloud"],
    contradictions: ["Separate gaming handle remiboy_494 exists on an unrelated forum"],
    missingEvidence: ["Direct Instagram bio could not be verified without authentication"],
    instagramDiscovery: {
      directIndexed: false,
      crossPlatformMentions: 1,
      candidateUrls: ["https://www.instagram.com/remiboy494/"],
      notes: "Found cross-platform handle reference."
    },
    sources: [
      {
        title: "remiboy494 — Night Drive",
        url: "https://soundcloud.com/remiboy494/night-drive",
        domain: "soundcloud.com",
        provider: "Brave Search",
        snippet: "Follow IG @remiboy494 for upcoming drops.",
        publishedDate: "2026-10-04",
        relevanceScore: 91,
        relevanceNote: "Exact handle match + music release term",
        matchTier: "strong_candidate",
        matchedDimensions: ["exact_username", "music_release"],
        matchedTerms: ["remiboy494"],
        fullText: "Full extracted public page text describing remiboy494 music release."
      }
    ],
    status: "Strong candidate · 1 ranked source",
    note: "Open source links to verify Instagram ownership.",
    emptyMessage: "No extra indexed pages."
  });

  assert.equal(normalized.schemaVersion, RESEARCH_ARCHIVE_SCHEMA_VERSION);
  assert.equal(normalized.conversationId, "chat_remiboy");
  assert.equal(normalized.archived, true);
  assert.equal(normalized.busy, false);
  assert.equal(normalized.originalPrompt, "find remiboy 494 on instagram");
  assert.equal(normalized.searchedAt, "2026-12-16T08:00:00.000Z");
  assert.deepEqual(normalized.searchPlan, ["\"remiboy494\" Instagram", "\"remiboy494\" SoundCloud"]);
  assert.equal(normalized.provider, "Brave Search · DuckDuckGo");
  assert.equal(normalized.confidenceTier, "strong_candidate");
  assert.equal(normalized.socialProfiles[0].platform, "Instagram");
  assert.equal(normalized.discoveredProfiles[0].platform, "SoundCloud");
  assert.equal(normalized.sources[0].fullText, "Full extracted public page text describing remiboy494 music release.");
  assert.equal(normalized.sources[0].relevanceScore, 91);
  assert.deepEqual(normalized.contradictions, ["Separate gaming handle remiboy_494 exists on an unrelated forum"]);
  assert.deepEqual(normalized.missingEvidence, ["Direct Instagram bio could not be verified without authentication"]);
  assert.equal(normalized.note, "Open source links to verify Instagram ownership.");
  assert.equal(normalizeResearchArchive("chat_future", { schemaVersion: 99, query: "future" }), null);
});

test("sanitizeArchiveUrl and stripSensitiveText strip credentials, tokens, and unsafe URLs", () => {
  assert.equal(sanitizeArchiveUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeArchiveUrl("data:text/plain,hello"), "");
  assert.equal(
    sanitizeArchiveUrl("https://user:secretpass@example.com/profile?access_token=abc123&page=2&apikey=xyz"),
    "https://example.com/profile?page=2"
  );

  const redacted = stripSensitiveText(
    "Authorization: Bearer topSecretJwt12345 key sk_live_1234567890abcdef token eyJhbGciOiJIUzI1NiJ9.payload123.sig456"
  );
  assert.equal(redacted.includes("topSecretJwt12345"), false);
  assert.equal(redacted.includes("sk_live_1234567890abcdef"), false);
  assert.equal(redacted.includes("payload123"), false);
  assert.equal(redacted.includes("[redacted"), true);

  const archived = normalizeResearchArchive("chat_sec", {
    query: "search Bearer secret_token_1234567890",
    sources: [
      {
        title: "Public doc",
        url: "https://admin:pw@example.com/post?token=secret&id=42",
        snippet: "api_key=AIzaSyDummyKeyValue1234567890"
      }
    ]
  });
  assert.equal(archived.sources[0].url, "https://example.com/post?id=42");
  assert.equal(archived.sources[0].snippet.includes("AIzaSyDummyKeyValue"), false);
});

test("fitArchiveRecordToSize bounds oversized archives while preserving core evidence links", () => {
  const bigFullText = "A".repeat(5500);
  const bigSources = Array.from({ length: 18 }, (_, i) => ({
    title: `Source ${i + 1}`,
    url: `https://example.com/source-${i + 1}`,
    snippet: "Public creator credit and discography notes ".repeat(8),
    fullText: i < 4 ? bigFullText : "",
    relevanceScore: 90 - i
  }));
  const record = normalizeResearchArchive("chat_big", {
    query: "big creator query",
    sources: bigSources
  });
  const compacted = fitArchiveRecordToSize(record, bigSources, 12_000);
  assert.ok(JSON.stringify(compacted).length <= 12_000);
  assert.ok(compacted.sources.length >= 1);
  assert.equal(compacted.sources[0].url, "https://example.com/source-1");
});

test("createResearchArchiveStore uses IndexedDB primarily, falls back to localStorage, recovers from QuotaExceededError, and prunes stale archives", async () => {
  const idb = createMemoryIdb();
  const storage = createMemoryStorage();
  const store = createResearchArchiveStore({ idb, storage, maxArchives: 3 });

  const save1 = await store.save("c1", {
    query: "remiboy494",
    archivedAt: 1000,
    sources: [{ title: "S1", url: "https://example.com/1", fullText: "Page one text" }]
  });
  assert.equal(save1.backend, "indexeddb");

  // Even if localStorage fallback is cleared, load restores full record from IndexedDB.
  storage.removeItem(RESEARCH_ARCHIVE_STORAGE_KEY);
  const loadedFromIdb = await store.load("c1");
  assert.equal(loadedFromIdb.query, "remiboy494");
  assert.equal(loadedFromIdb.sources[0].fullText, "Page one text");

  // Save 3 more entries to enforce maxArchives = 3
  await store.save("c2", { query: "q2", archivedAt: 2000, sources: [{ title: "S2", url: "https://example.com/2" }] });
  await store.save("c3", { query: "q3", archivedAt: 3000, sources: [{ title: "S3", url: "https://example.com/3" }] });
  await store.save("c4", { query: "q4", archivedAt: 4000, sources: [{ title: "S4", url: "https://example.com/4" }] });

  const allAfterCap = await store.loadAll();
  assert.equal(allAfterCap.has("c1"), false);
  assert.equal(allAfterCap.has("c4"), true);
  assert.equal(allAfterCap.size, 3);

  // Prune removes archives whose conversation no longer exists
  await store.prune(["c2", "c4"]);
  const afterPrune = await store.loadAll();
  assert.equal(afterPrune.has("c3"), false);
  assert.deepEqual([...afterPrune.keys()].sort(), ["c2", "c4"]);

  // IndexedDB QuotaExceededError triggers eviction + compact retry without throwing
  const idbQuota = createMemoryIdb({ quotaOnce: true });
  idbQuota._rows.set("old_1", normalizeResearchArchive("old_1", { query: "old", archivedAt: 100 }));
  idbQuota._rows.set("old_2", normalizeResearchArchive("old_2", { query: "old2", archivedAt: 200 }));
  const quotaStore = createResearchArchiveStore({ idb: idbQuota, storage: createMemoryStorage({ quotaOnce: true }), maxArchives: 5 });
  const recovered = await quotaStore.save("fresh_chat", {
    query: "fresh query",
    archivedAt: 900,
    sources: [{ title: "Fresh", url: "https://example.com/fresh" }]
  });
  assert.equal(recovered.backend, "indexeddb");
  assert.equal((await quotaStore.load("fresh_chat")).query, "fresh query");

  // Total IndexedDB failure seamlessly falls back to localStorage without losing research
  const fallbackStore = createResearchArchiveStore({
    idb: createMemoryIdb({ failAll: true }),
    storage: createMemoryStorage()
  });
  const fbSave = await fallbackStore.save("fb_chat", {
    query: "fallback research",
    sources: [{ title: "Fallback", url: "https://example.com/fb" }]
  });
  assert.equal(fbSave.backend, "localstorage");
  const fbLoaded = await fallbackStore.load("fb_chat");
  assert.equal(fbLoaded.query, "fallback research");
  assert.equal(fbLoaded.sources[0].url, "https://example.com/fb");
});
