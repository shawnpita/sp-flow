import test from "node:test";
import assert from "node:assert/strict";
import {
  assessCreatorDiscovery,
  buildCreatorSearchPlan,
  CONFIDENCE_TIER_LABELS,
  detectCandidateConflicts,
  extractCreatorDiscoverySubject,
  extractCrossPlatformReferences,
  scoreCreatorSources
} from "../supabase/functions/sp-assistant/creator-research.ts";
import {
  buildAssistantResearchContext,
  shouldUseFlowResearch
} from "../js/shawn-assistant.js";

test("extractCreatorDiscoverySubject parses spaced handles, Instagram hints, and creator keywords", () => {
  const spaced = extractCreatorDiscoverySubject("remiboy 494");
  assert.equal(spaced.isCreatorLookup, true);
  assert.equal(spaced.normalizedUsername, "remiboy494");
  assert.equal(spaced.spacedVariant, "remiboy 494");
  assert.equal(spaced.baseName, "remiboy");
  assert.equal(spaced.numericSuffix, "494");
  assert.ok(spaced.usernameVariations.includes("remiboy494"));
  assert.ok(spaced.usernameVariations.includes("remiboy 494"));
  assert.ok(spaced.usernameVariations.includes("remiboy_494"));
  assert.ok(spaced.usernameVariations.includes("remiboy"));

  const conversational = extractCreatorDiscoverySubject(
    "find remiboy 494. This is my friend's Instagram account. He is an upcoming artist."
  );
  assert.equal(conversational.isCreatorLookup, true);
  assert.equal(conversational.normalizedUsername, "remiboy494");
  assert.equal(conversational.targetPlatform, "Instagram");
  assert.equal(conversational.hasMusicOrCreatorHint, true);

  const atHandle = extractCreatorDiscoverySubject("check @remiboi494 on soundcloud");
  assert.equal(atHandle.isCreatorLookup, true);
  assert.equal(atHandle.normalizedUsername, "remiboi494");
  assert.equal(atHandle.targetPlatform, "SoundCloud");

  const urlInput = extractCreatorDiscoverySubject("can you look up https://www.instagram.com/remiboy494/");
  assert.equal(urlInput.isCreatorLookup, true);
  assert.equal(urlInput.normalizedUsername, "remiboy494");
  assert.equal(urlInput.targetPlatform, "Instagram");

  assert.equal(extractCreatorDiscoverySubject("who is Max Verstappen").isCreatorLookup, false);
  assert.equal(extractCreatorDiscoverySubject("compare iPhone 15 and Windows 11").isCreatorLookup, false);
});

test("buildCreatorSearchPlan covers all multi-dimensional creator discovery queries", () => {
  const subject = extractCreatorDiscoverySubject("find remiboy 494 upcoming artist instagram");
  const plan = buildCreatorSearchPlan(subject);
  const dimensions = new Set(plan.map((item) => item.dimension));

  for (const expected of [
    "exact_username",
    "normalized_variant",
    "artist_terminology",
    "instagram_discovery",
    "instagram_site_index",
    "music_releases",
    "music_credits",
    "video_descriptions",
    "cross_platform_profiles",
    "interviews_and_press",
    "base_name_with_context"
  ]) {
    assert.ok(dimensions.has(expected), `expected dimension ${expected} in search plan`);
  }

  const allQueries = plan.map((item) => item.query).join("\n");
  assert.match(allQueries, /"remiboy494"/);
  assert.match(allQueries, /"remiboy 494"/);
  assert.match(allQueries, /artist/i);
  assert.match(allQueries, /Instagram/i);
  assert.match(allQueries, /SoundCloud/i);
  assert.match(allQueries, /YouTube/i);
  assert.match(allQueries, /"remiboy"/i);
});

test("extractCrossPlatformReferences finds Instagram profiles linked inside non-Instagram creator pages", () => {
  const subject = extractCreatorDiscoverySubject("remiboy 494 instagram artist");
  const extracted = extractCrossPlatformReferences([
    {
      title: "Remiboy 494 - Midnight Bounce (Official Audio)",
      url: "https://www.youtube.com/watch?v=abc123",
      snippet: "Follow on IG: @remiboy494 | SoundCloud: https://soundcloud.com/remiboy494",
      domain: "youtube.com",
      provider: "Brave Search",
      fullText: "Official channel links: https://www.instagram.com/remiboy494/ and https://www.instagram.com/p/ignoredpost/"
    }
  ], subject);

  assert.deepEqual(extracted.instagramUrls, ["https://www.instagram.com/remiboy494/"]);
  assert.deepEqual(extracted.instagramHandles, ["remiboy494"]);
  assert.ok(extracted.musicAndSocialUrls.some((url) => url.includes("soundcloud.com/remiboy494")));
});

test("scoreCreatorSources ranks exact matches highest, keeps non-social music credits, and separates conflicting suffixes", () => {
  const subject = extractCreatorDiscoverySubject("remiboy 494 instagram upcoming artist");
  const sources = [
    {
      title: "Remiboy 123 gaming montage",
      url: "https://www.youtube.com/@remiboy123",
      snippet: "gameplay clips from remiboy123",
      domain: "youtube.com",
      provider: "DuckDuckGo"
    },
    {
      title: "Midnight Bounce (feat. remiboy 494) - Single",
      url: "https://distrokid.com/hyperfollow/nightwave/midnight-bounce",
      snippet: "New single feat. remiboy 494 released independently",
      domain: "distrokid.com",
      provider: "Bing RSS",
      publishedDate: "2026-02-14"
    },
    {
      title: "remiboy494 (@remiboy494) • Instagram profile",
      url: "https://www.instagram.com/remiboy494/",
      snippet: "Official Instagram artist page for remiboy494",
      domain: "instagram.com",
      provider: "Brave Search"
    }
  ];

  const crossLinks = extractCrossPlatformReferences(sources, subject);
  const scored = scoreCreatorSources(sources, subject, crossLinks);

  assert.equal(scored[0].url, "https://www.instagram.com/remiboy494/");
  assert.equal(scored[0].matchTier, "confirmed_profile");

  const musicCredit = scored.find((s) => s.domain === "distrokid.com");
  assert.ok(musicCredit, "non-social music distribution hit should be retained");
  assert.ok(musicCredit.matchedDimensions.includes("music_credit"));
  assert.ok(musicCredit.relevanceScore > 15);

  const conflicts = detectCandidateConflicts(sources, subject);
  assert.equal(conflicts.length, 1);
  assert.match(conflicts[0], /remiboy123/i);
  assert.match(conflicts[0], /not merged/i);
});

test("assessCreatorDiscovery distinguishes all five confidence tiers without claiming unverified URLs are verified", () => {
  const subject = extractCreatorDiscoverySubject("find remiboy 494 on instagram");
  const planQueries = buildCreatorSearchPlan(subject).map((q) => q.query);

  // Tier 4: Unverified profile URL when no search results came back
  const emptyCross = extractCrossPlatformReferences([], subject);
  const unverified = assessCreatorDiscovery(subject, [], emptyCross, planQueries);
  assert.equal(unverified.confidenceTier, "unverified_profile_url");
  assert.equal(unverified.confidenceLabel, CONFIDENCE_TIER_LABELS.unverified_profile_url);
  assert.equal(unverified.instagramDiscovery.directIndexed, false);
  assert.equal(unverified.discoveredProfiles.length, 0);
  const igCandidate = unverified.socialProfiles.find((p) => p.platform === "Instagram");
  assert.equal(igCandidate?.verification, "unverified_profile_url");
  assert.equal(igCandidate?.url, "https://www.instagram.com/remiboy494/");
  assert.ok(unverified.missingEvidence.some((msg) => /Instagram indexing/i.test(msg)));

  // Tier 2: Strong candidate via cross-platform link without direct Instagram indexing
  const youtubeCrossSource = [{
    title: "remiboy494 - Studio Freestyle",
    url: "https://www.youtube.com/watch?v=xyz",
    snippet: "Artist freestyle. IG: https://www.instagram.com/remiboy494/",
    domain: "youtube.com",
    provider: "Google Search"
  }];
  const ytCross = extractCrossPlatformReferences(youtubeCrossSource, subject);
  const ytScored = scoreCreatorSources(youtubeCrossSource, subject, ytCross);
  // Simulate strong non-confirmed source to verify cross-platform promotion without direct IG hit
  const strongOnly = ytScored.map((item) => ({ ...item, matchTier: "strong_candidate" }));
  const strongAssessment = assessCreatorDiscovery(subject, strongOnly, ytCross, planQueries);
  assert.equal(strongAssessment.confidenceTier, "strong_candidate");
  assert.equal(strongAssessment.instagramDiscovery.directIndexed, false);
  assert.equal(strongAssessment.instagramDiscovery.crossPlatformMentions, 1);
  assert.ok(strongAssessment.discoveredProfiles.some((p) => p.platform === "Instagram" && p.verification === "strong_candidate"));

  // Tier 1: Confirmed profile when direct Instagram URL or exact handle profile is indexed
  const confirmedSources = scoreCreatorSources([{
    title: "remiboy494 (@remiboy494)",
    url: "https://www.instagram.com/remiboy494/",
    snippet: "remiboy494 artist profile",
    domain: "instagram.com",
    provider: "Brave Search"
  }], subject, { instagramUrls: [], instagramHandles: [], musicAndSocialUrls: [] });
  const confirmed = assessCreatorDiscovery(subject, confirmedSources, emptyCross, planQueries);
  assert.equal(confirmed.confidenceTier, "confirmed_profile");
  assert.equal(confirmed.instagramDiscovery.directIndexed, true);

  // Tier 3: Possible match when only weak variant match exists
  const possible = assessCreatorDiscovery(subject, [{
    title: "Local Open Mic Night - Remiboy",
    url: "https://example.com/open-mic",
    snippet: "Performers included remiboy last month",
    domain: "example.com",
    provider: "DuckDuckGo",
    relevanceScore: 15,
    matchTier: "possible_match",
    matchedDimensions: ["base_name_similarity"]
  }], emptyCross, planQueries);
  assert.equal(possible.confidenceTier, "possible_match");

  // Tier 5: No usable public evidence when neither indexed hits nor handle candidates exist
  const genericSubject = extractCreatorDiscoverySubject("who is an unnamed performer");
  const noEvidence = assessCreatorDiscovery(genericSubject, [], emptyCross, []);
  assert.equal(noEvidence.confidenceTier, "no_usable_public_evidence");
});

test("Flow client triggers live research for creator/Instagram lookups and preserves assessment fields in context", () => {
  assert.equal(shouldUseFlowResearch("find remiboy 494 on instagram"), true);
  assert.equal(shouldUseFlowResearch("remiboy 494 upcoming artist"), true);
  assert.equal(shouldUseFlowResearch("check remiboy on soundcloud"), true);
  assert.equal(shouldUseFlowResearch("who is Max Verstappen"), false);

  const contextJson = buildAssistantResearchContext({
    query: "remiboy494",
    intent: "creator_discovery",
    subject: "@remiboy494",
    confidenceTier: "unverified_profile_url",
    confidenceLabel: "Unverified profile URL",
    confidenceSummary: "No directly indexed Instagram page found.",
    discoveredProfiles: [],
    socialProfiles: [{
      platform: "Instagram",
      handle: "remiboy494",
      url: "https://www.instagram.com/remiboy494/",
      verification: "unverified_profile_url"
    }],
    creatorActivity: ["SoundCloud: remiboy494 demos"],
    contradictions: ["Different handle remiboy123 appeared."],
    missingEvidence: ["Direct Instagram indexing unavailable."],
    instagramDiscovery: { directIndexed: false, crossPlatformMentions: 0, candidateUrls: ["https://www.instagram.com/remiboy494/"] },
    sources: [{
      title: "remiboy494 demos",
      url: "https://soundcloud.com/remiboy494",
      domain: "soundcloud.com",
      matchTier: "strong_candidate",
      matchedDimensions: ["exact_username", "creator_platform"],
      relevanceScore: 42
    }]
  });

  const parsed = JSON.parse(contextJson);
  assert.equal(parsed.confidenceTier, "unverified_profile_url");
  assert.equal(parsed.creatorActivity[0], "SoundCloud: remiboy494 demos");
  assert.equal(parsed.contradictions[0], "Different handle remiboy123 appeared.");
  assert.equal(parsed.missingEvidence[0], "Direct Instagram indexing unavailable.");
  assert.equal(parsed.sources[0].matchTier, "strong_candidate");
  assert.deepEqual(parsed.sources[0].matchedDimensions, ["exact_username", "creator_platform"]);
});
