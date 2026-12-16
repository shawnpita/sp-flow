// Pure creator-discovery query planning, cross-platform extraction, ranking, and assessment logic.
// Uses erasable TypeScript so both Deno 2 Edge Functions and Node v22 test runner execute it directly.

export type IdentityConfidenceTier =
  | "confirmed_profile"
  | "strong_candidate"
  | "possible_match"
  | "unverified_profile_url"
  | "no_usable_public_evidence";

export type CreatorResearchSource = {
  title: string;
  url: string;
  snippet: string;
  domain: string;
  provider: string;
  publishedDate?: string;
  relevanceScore?: number;
  relevanceNote?: string;
  matchedTerms?: string[];
  matchedDimensions?: string[];
  matchTier?: IdentityConfidenceTier;
  fullText?: string;
};

export type CreatorDiscoverySubject = {
  isCreatorLookup: boolean;
  originalPrompt: string;
  rawTarget: string;
  explicitHandle: string;
  normalizedUsername: string;
  spacedVariant: string;
  baseName: string;
  numericSuffix: string;
  usernameVariations: string[];
  displayVariants: string[];
  targetPlatform: string;
  targetDomains: string[];
  contextClues: string[];
  hasMusicOrCreatorHint: boolean;
};

export type CreatorSearchDimension = {
  dimension: string;
  query: string;
  isVariationOnly: boolean;
};

export type CreatorProfileCandidate = {
  platform: string;
  handle: string;
  url: string;
  verification: IdentityConfidenceTier;
  verificationLabel: string;
  basis: string;
  evidenceUrls: string[];
};

export type CreatorDiscoveryAssessment = {
  confidenceTier: IdentityConfidenceTier;
  confidenceLabel: string;
  confidenceSummary: string;
  researchVariations: string[];
  discoveredProfiles: CreatorProfileCandidate[];
  socialProfiles: CreatorProfileCandidate[];
  creatorActivity: string[];
  contradictions: string[];
  missingEvidence: string[];
  instagramDiscovery: {
    directIndexed: boolean;
    crossPlatformMentions: number;
    candidateUrls: string[];
    notes: string;
  };
};

export const SOCIAL_PROFILE_DOMAINS: string[] = [
  "instagram.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "youtu.be",
  "facebook.com",
  "roblox.com",
  "twitch.tv",
  "github.com",
  "reddit.com",
  "snapchat.com",
  "soundcloud.com",
  "threads.net",
  "pinterest.com"
];

export const CREATOR_PLATFORM_DOMAINS: string[] = [
  "instagram.com",
  "soundcloud.com",
  "youtube.com",
  "youtu.be",
  "open.spotify.com",
  "spotify.com",
  "music.apple.com",
  "audiomack.com",
  "bandcamp.com",
  "genius.com",
  "tiktok.com",
  "threads.net",
  "linktr.ee",
  "beacons.ai",
  "ffm.to",
  "hyperfollow.com",
  "distrokid.com",
  "unitedmasters.com",
  "x.com",
  "twitter.com"
];

export const CONFIDENCE_TIER_LABELS: Record<IdentityConfidenceTier, string> = {
  confirmed_profile: "Confirmed profile",
  strong_candidate: "Strong candidate",
  possible_match: "Possible match",
  unverified_profile_url: "Unverified profile URL",
  no_usable_public_evidence: "No usable public evidence"
};

const PLATFORM_DEFINITIONS: Array<{ name: string; pattern: RegExp; domains: string[] }> = [
  { name: "Instagram", pattern: /\b(?:instagram|insta|ig)\b/i, domains: ["instagram.com"] },
  { name: "TikTok", pattern: /\btiktok\b/i, domains: ["tiktok.com"] },
  { name: "X", pattern: /\b(?:x\.com|twitter)\b/i, domains: ["x.com", "twitter.com"] },
  { name: "YouTube", pattern: /\byoutube\b/i, domains: ["youtube.com", "youtu.be"] },
  { name: "Facebook", pattern: /\bfacebook\b/i, domains: ["facebook.com"] },
  { name: "Roblox", pattern: /\broblox\b/i, domains: ["roblox.com"] },
  { name: "Twitch", pattern: /\btwitch\b/i, domains: ["twitch.tv"] },
  { name: "GitHub", pattern: /\bgithub\b/i, domains: ["github.com"] },
  { name: "Reddit", pattern: /\breddit\b/i, domains: ["reddit.com"] },
  { name: "Snapchat", pattern: /\bsnapchat\b/i, domains: ["snapchat.com"] },
  { name: "SoundCloud", pattern: /\bsoundcloud\b/i, domains: ["soundcloud.com"] },
  { name: "Spotify", pattern: /\bspotify\b/i, domains: ["open.spotify.com", "spotify.com"] },
  { name: "Audiomack", pattern: /\baudiomack\b/i, domains: ["audiomack.com"] },
  { name: "Bandcamp", pattern: /\bbandcamp\b/i, domains: ["bandcamp.com"] },
  { name: "Threads", pattern: /\bthreads\b/i, domains: ["threads.net"] },
  { name: "Pinterest", pattern: /\bpinterest\b/i, domains: ["pinterest.com"] }
];

const CREATOR_FILLER_WORDS = new Set([
  "a", "an", "and", "the", "my", "our", "his", "her", "their", "this", "that",
  "friend", "friends", "buddy", "bro", "guy", "girl", "person", "someone",
  "account", "profile", "page", "handle", "username", "user", "name", "called",
  "named", "with", "for", "about", "from", "on", "in", "at", "to", "of", "by",
  "he", "she", "they", "is", "are", "was", "were", "be", "been", "has", "have",
  "find", "search", "look", "lookup", "up", "into", "check", "research", "who",
  "whois", "whos", "tell", "me", "what", "you", "can", "could", "would", "please",
  "help", "want", "need", "know", "internet", "web", "online", "social", "media",
  "upcoming", "emerging", "new", "independent", "indie", "music", "artist",
  "musician", "creator", "producer", "rapper", "singer", "songwriter", "dj",
  "influencer", "streamer", "channel", "releases", "songs", "tracks", "credits",
  "collaborations", "features", "instagram", "insta", "ig", "tiktok", "youtube",
  "soundcloud", "spotify", "audiomack", "bandcamp", "twitter", "x", "threads",
  "facebook", "twitch", "github", "reddit", "snapchat", "pinterest", "roblox"
]);

const CREATOR_CONTEXT_WORDS = new Set([
  "artist", "musician", "creator", "producer", "rapper", "singer", "songwriter",
  "dj", "upcoming", "emerging", "music", "songs", "tracks", "releases", "credits",
  "collaborations", "feat", "instagram", "tiktok", "youtube", "soundcloud",
  "spotify", "audiomack", "bandcamp", "influencer", "streamer"
]);

const LOW_QUALITY_SCRAPER_DOMAINS = [
  "imginn", "picuki", "dumpor", "inflact", "mystalk", "insta-stories",
  "greatfon", "storiesdown", "anonyig", "socialblade", "modash", "hypeauditor"
];

function cleanText(value: unknown, max = 500): string {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function uniqueStrings(values: string[], max = 16): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const cleaned = cleanText(raw, 280);
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= max) break;
  }
  return out;
}

const NON_CREATOR_SPACED_WORDS = new Set([
  "iphone", "ipad", "macbook", "ios", "macos", "windows", "android", "pixel", "galaxy",
  "xbox", "playstation", "nintendo", "version", "release", "update", "model", "gpt",
  "llama", "gemini", "claude", "qwen", "chapter", "episode", "season", "part", "step",
  "page", "track", "room", "route", "section", "issue", "fifa", "nba", "nfl", "f1",
  "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december", "covid", "error", "port", "http"
]);

export function extractCreatorDiscoverySubject(prompt: string): CreatorDiscoverySubject {
  const original = cleanText(prompt, 500);
  const platform = PLATFORM_DEFINITIONS.find((item) => item.pattern.test(original)) || null;
  const hasCreatorKeyword = /\b(artist|musician|creator|producer|rapper|singer|songwriter|dj|upcoming|emerging|influencer|streamer|account|profile|username|handle|instagram|insta|ig|tiktok|soundcloud|spotify|youtube|audiomack|bandcamp|music\s+credits|collaborations)\b/i.test(original);

  // Detect explicit URL if user pasted an IG/social URL.
  const urlHandleMatch = original.match(/https?:\/\/(?:www\.)?(?:instagram\.com|tiktok\.com|soundcloud\.com|youtube\.com|x\.com|twitter\.com)\/@?([a-z0-9._-]{2,32})/i);

  // Detect @handle anywhere in prompt.
  const atHandleMatch = original.match(/(?:^|\s)@([a-z0-9][a-z0-9._-]{1,30})/i);

  // Detect spaced handle like "remiboy 494" or "artist_name 123", excluding obvious
  // product/date/media pairs (e.g. "iPhone 15", "Windows 11") unless creator framing is present.
  const rawSpacedMatch = original.match(/\b([a-z][a-z0-9._-]{2,24})\s+(\d{2,5})\b/i);
  const strippedPromptRemainder = original
    .replace(/^\s*(?:ok|okay|hey|hi|flow|please|can you|could you|search(?:\s+for)?|look\s*up|lookup|find|who\s*is|whois|research|check)\s+/gi, "")
    .replace(/^(?:for|about|my\s+friend)\s+/i, "")
    .trim();
  const isStandaloneOrCreatorSpaced = rawSpacedMatch
    ? (!NON_CREATOR_SPACED_WORDS.has(rawSpacedMatch[1].toLowerCase()) &&
       (hasCreatorKeyword || Boolean(platform) || strippedPromptRemainder.split(/\s+/).length <= 3))
    : false;
  const spacedHandleMatch = isStandaloneOrCreatorSpaced ? rawSpacedMatch : null;

  // Detect compact handle containing digits/underscores/dots (e.g. remiboi494, shawnpita, dj_k9).
  const candidateTokens = original
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[@#?!,"'(){}[\]]/g, " ")
    .split(/\s+/)
    .map((token) => token.replace(/[.,:;!?]+$/, ""))
    .filter(Boolean);

  const handleLikeToken = candidateTokens.find((token) => {
    const lower = token.toLowerCase();
    if (CREATOR_FILLER_WORDS.has(lower)) return false;
    return /^[a-z][a-z0-9._-]{3,30}$/i.test(token) && /[\d._-]/.test(token);
  }) || "";

  let rawTarget = "";
  if (urlHandleMatch) {
    rawTarget = urlHandleMatch[1];
  } else if (atHandleMatch) {
    rawTarget = atHandleMatch[1];
  } else if (spacedHandleMatch) {
    rawTarget = `${spacedHandleMatch[1]} ${spacedHandleMatch[2]}`;
  } else if (handleLikeToken) {
    rawTarget = handleLikeToken;
  } else if (hasCreatorKeyword) {
    // Strip prompt boilerplate/filler to isolate creator/artist name (e.g. "find remiboy on instagram").
    const meaningful = candidateTokens.filter((token) => !CREATOR_FILLER_WORDS.has(token.toLowerCase()));
    if (meaningful.length >= 1 && meaningful.length <= 4) {
      rawTarget = meaningful.join(" ");
    }
  }

  const contextClues = uniqueStrings(
    candidateTokens
      .map((token) => token.toLowerCase())
      .filter((token) => CREATOR_CONTEXT_WORDS.has(token)),
    8
  );

  // Extract explicit handle vs display form.
  const compactTarget = rawTarget
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\s+/g, "");
  const normalizedUsername = compactTarget.replace(/[^a-z0-9._-]/g, "");
  const hasExplicitHandleSignal = Boolean(
    urlHandleMatch ||
    atHandleMatch ||
    spacedHandleMatch ||
    handleLikeToken ||
    (/\b(?:username|handle|account|profile|instagram|ig|tiktok|soundcloud)\b/i.test(original) && rawTarget)
  );

  const isCreatorLookup = Boolean(rawTarget && (hasExplicitHandleSignal || hasCreatorKeyword));

  // Derive numeric suffix & base name when present (e.g. remiboy494 -> baseName=remiboy, suffix=494).
  const suffixMatch = normalizedUsername.match(/^([a-z][a-z._-]{2,}?)[._-]?(\d{2,6})$/);
  const baseName = (suffixMatch ? suffixMatch[1] : normalizedUsername).replace(/[._-]+$/g, "");
  const numericSuffix = suffixMatch ? suffixMatch[2] : "";

  const spacedVariant = spacedHandleMatch
    ? `${spacedHandleMatch[1].toLowerCase()} ${spacedHandleMatch[2]}`
    : (numericSuffix && baseName ? `${baseName} ${numericSuffix}` : rawTarget.toLowerCase());

  const usernameVariations: string[] = [];
  if (normalizedUsername) {
    usernameVariations.push(normalizedUsername);
    if (spacedVariant && spacedVariant !== normalizedUsername) usernameVariations.push(spacedVariant);
    if (numericSuffix && baseName) {
      usernameVariations.push(`${baseName}_${numericSuffix}`);
      usernameVariations.push(`${baseName}.${numericSuffix}`);
      usernameVariations.push(baseName);
    } else if (rawTarget.includes(" ")) {
      usernameVariations.push(rawTarget.toLowerCase().replace(/\s+/g, "_"));
      usernameVariations.push(rawTarget.toLowerCase().replace(/\s+/g, "."));
    }
  }

  const displayVariants = uniqueStrings([
    spacedVariant,
    normalizedUsername,
    baseName && numericSuffix ? `${baseName} ${numericSuffix}` : "",
    baseName && baseName !== normalizedUsername ? baseName : ""
  ], 6);

  return {
    isCreatorLookup,
    originalPrompt: original,
    rawTarget,
    explicitHandle: hasExplicitHandleSignal ? normalizedUsername : "",
    normalizedUsername,
    spacedVariant,
    baseName,
    numericSuffix,
    usernameVariations: uniqueStrings(usernameVariations, 8),
    displayVariants,
    targetPlatform: platform ? platform.name : "Social & music platforms",
    targetDomains: platform ? platform.domains : CREATOR_PLATFORM_DOMAINS,
    contextClues,
    hasMusicOrCreatorHint: /\b(artist|musician|music|upcoming|emerging|producer|rapper|singer|songwriter|dj|song|track|album|ep|release|soundcloud|spotify|audiomack|bandcamp)\b/i.test(original)
  };
}

export function buildCreatorSearchPlan(subject: CreatorDiscoverySubject): CreatorSearchDimension[] {
  const handle = subject.normalizedUsername;
  const spaced = subject.spacedVariant && subject.spacedVariant !== handle ? subject.spacedVariant : "";
  const base = subject.baseName && subject.baseName !== handle ? subject.baseName : "";
  if (!handle) return [];

  const quotedSpaced = spaced ? `"${spaced}"` : `"${handle}"`;
  const handleOrSpaced = spaced ? `"${handle}" OR "${spaced}"` : `"${handle}"`;

  const plan: CreatorSearchDimension[] = [
    { dimension: "exact_username", query: `"${handle}"`, isVariationOnly: false },
    { dimension: "normalized_variant", query: spaced ? `"${spaced}"` : `${handle} profile`, isVariationOnly: true },
    { dimension: "artist_terminology", query: `"${handle}" artist OR musician OR creator`, isVariationOnly: true },
    { dimension: "instagram_discovery", query: `"${handle}" Instagram OR "instagram.com/${handle}"`, isVariationOnly: true },
    { dimension: "instagram_site_index", query: `site:instagram.com (${handleOrSpaced})`, isVariationOnly: true },
    { dimension: "music_releases", query: `(${handleOrSpaced}) (SoundCloud OR Spotify OR Audiomack OR Bandcamp)`, isVariationOnly: true },
    { dimension: "music_credits", query: `(${handleOrSpaced}) (feat OR ft OR prod OR remix OR track OR song)`, isVariationOnly: true },
    { dimension: "video_descriptions", query: `"${handle}" YouTube`, isVariationOnly: true },
    { dimension: "cross_platform_profiles", query: `"${handle}" (TikTok OR Linktree OR Beacons OR Twitter OR Threads)`, isVariationOnly: true },
    { dimension: "interviews_and_press", query: `(${handleOrSpaced}) (interview OR biography OR upcoming OR music)`, isVariationOnly: true }
  ];

  // Dimension 3: Include base username without numeric suffix paired with numeric clue or platform/artist context.
  if (base && subject.numericSuffix) {
    plan.push({
      dimension: "base_name_with_context",
      query: `"${base}" (${subject.numericSuffix} OR Instagram OR artist OR SoundCloud)`,
      isVariationOnly: true
    });
  }

  // Deduplicate queries cleanly.
  const seen = new Set<string>();
  return plan.filter((entry) => {
    const key = entry.query.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type ExtractedCrossPlatformLinks = {
  instagramUrls: string[];
  instagramHandles: string[];
  musicAndSocialUrls: string[];
};

const RESERVED_IG_PATHS = new Set([
  "p", "reel", "reels", "stories", "explore", "accounts", "about", "legal",
  "developer", "directory", "tv", "tags", "locations", "audio", "share"
]);

export function extractCrossPlatformReferences(
  sources: CreatorResearchSource[],
  subject: CreatorDiscoverySubject
): ExtractedCrossPlatformLinks {
  const instagramUrls = new Set<string>();
  const instagramHandles = new Set<string>();
  const musicAndSocialUrls = new Set<string>();
  const targetTokens = new Set(
    [subject.normalizedUsername, subject.baseName].filter((token) => token && token.length >= 3)
  );

  for (const source of sources) {
    const blob = [source.url, source.title, source.snippet, source.fullText || ""].join("\n");

    // 1. Direct instagram.com/<username> references inside snippets, URLs, or fullText.
    const igUrlMatches = blob.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-z0-9._]{2,30})(?:\/|\b)/gi) || [];
    for (const rawUrl of igUrlMatches) {
      const m = rawUrl.match(/instagram\.com\/([a-z0-9._]{2,30})/i);
      const user = m ? m[1].toLowerCase().replace(/\.$/, "") : "";
      if (!user || RESERVED_IG_PATHS.has(user)) continue;
      const canonical = `https://www.instagram.com/${user}/`;
      instagramUrls.add(canonical);
      instagramHandles.add(user);
    }

    // 2. Text mentions like "IG: @remiboy494" or "Instagram: remiboy494"
    const igMentionMatches = blob.match(/(?:instagram|insta|\big\b)\s*(?::|is|-|@)\s*@?([a-z0-9._]{2,30})/gi) || [];
    for (const mention of igMentionMatches) {
      const m = mention.match(/@?([a-z0-9._]{2,30})$/i);
      const user = m ? m[1].toLowerCase().replace(/\.$/, "") : "";
      if (!user || RESERVED_IG_PATHS.has(user)) continue;
      if (
        user === subject.normalizedUsername ||
        [...targetTokens].some((tok) => user.includes(tok))
      ) {
        instagramHandles.add(user);
        instagramUrls.add(`https://www.instagram.com/${user}/`);
      }
    }

    // 3. Other linked creator/music URLs found inside pages.
    const platformLinks = blob.match(
      /https?:\/\/(?:www\.)?(?:soundcloud\.com|youtube\.com|youtu\.be|open\.spotify\.com|music\.apple\.com|audiomack\.com|tiktok\.com|linktr\.ee|beacons\.ai)\/[^\s<>"')]+/gi
    ) || [];
    for (const link of platformLinks) {
      musicAndSocialUrls.add(link.replace(/[.,;!?]+$/, ""));
    }
  }

  return {
    instagramUrls: [...instagramUrls].slice(0, 10),
    instagramHandles: [...instagramHandles].slice(0, 10),
    musicAndSocialUrls: [...musicAndSocialUrls].slice(0, 16)
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function getPathname(rawUrl: string): string {
  try {
    return decodeURIComponent(new URL(rawUrl).pathname).toLowerCase();
  } catch {
    return "";
  }
}

function extractHandleFromUrlPath(rawUrl: string): string {
  const host = getHostname(rawUrl);
  const path = getPathname(rawUrl);
  if (!path || path === "/") return "";
  const segments = path.split("/").filter(Boolean);
  if (!segments.length) return "";

  if (host.endsWith("instagram.com") || host.endsWith("threads.net")) {
    const first = segments[0].replace(/^@/, "");
    return RESERVED_IG_PATHS.has(first) ? "" : first;
  }
  if (host.endsWith("tiktok.com") || host.endsWith("youtube.com")) {
    const first = segments[0];
    if (first.startsWith("@")) return first.slice(1);
    if (["c", "user", "channel"].includes(first) && segments[1]) return segments[1];
    return "";
  }
  if (host.endsWith("soundcloud.com") || host.endsWith("audiomack.com") || host.endsWith("linktr.ee") || host.endsWith("beacons.ai")) {
    return segments[0].replace(/^@/, "");
  }
  if (host.endsWith("x.com") || host.endsWith("twitter.com") || host.endsWith("github.com")) {
    const first = segments[0].replace(/^@/, "");
    return ["search", "explore", "hashtag", "i", "intent"].includes(first) ? "" : first;
  }
  return "";
}

function isDomainOnList(host: string, domains: string[]): boolean {
  return domains.some((domain) => host === domain || host.endsWith("." + domain));
}

export function detectCandidateConflicts(
  sources: CreatorResearchSource[],
  subject: CreatorDiscoverySubject
): string[] {
  const contradictions: string[] = [];
  const handle = subject.normalizedUsername;
  const base = subject.baseName;
  if (!base || base.length < 3) return contradictions;

  const variantHandles = new Set<string>();
  const pattern = new RegExp(`\\b(${escapeRegExp(base)}[._-]?\\d{2,6})\\b`, "gi");
  for (const source of sources) {
    const text = [source.url, source.title, source.snippet].join(" ");
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text))) {
      const found = match[1].toLowerCase().replace(/[._-]/g, "");
      if (handle && found !== handle) variantHandles.add(match[1].toLowerCase());
    }
    const urlHandle = extractHandleFromUrlPath(source.url);
    if (urlHandle) {
      const normalizedUrlHandle = urlHandle.replace(/[._-]/g, "");
      if (
        normalizedUrlHandle.startsWith(base) &&
        handle &&
        normalizedUrlHandle !== handle &&
        /\d/.test(normalizedUrlHandle)
      ) {
        variantHandles.add(urlHandle);
      }
    }
  }

  if (variantHandles.size > 0) {
    const examples = [...variantHandles].slice(0, 4).join(", ");
    contradictions.push(
      `Indexed results also mention similarly named handles with different numeric suffixes (${examples}); these may belong to different people and were not merged with ${handle}.`
    );
  }

  const urlProfiles = new Set<string>();
  for (const source of sources) {
    const host = getHostname(source.url);
    const h = extractHandleFromUrlPath(source.url);
    if (host && h) urlProfiles.add(`${host}:${h}`);
  }
  if (urlProfiles.size >= 3 && contradictions.length === 0) {
    const distinctHandles = new Set([...urlProfiles].map((entry) => entry.split(":")[1]));
    if (distinctHandles.size > 1) {
      contradictions.push(
        `Multiple distinct usernames appeared across platforms (${[...distinctHandles].slice(0, 4).join(", ")}); verify ownership before assuming they belong to the same artist.`
      );
    }
  }

  return contradictions;
}

export function scoreCreatorSources(
  sources: CreatorResearchSource[],
  subject: CreatorDiscoverySubject,
  crossLinks: ExtractedCrossPlatformLinks
): CreatorResearchSource[] {
  const handle = subject.normalizedUsername;
  const spaced = subject.spacedVariant;
  const base = subject.baseName;
  const targetDomains = subject.targetDomains;

  // Count how many distinct root domains mention the exact handle or spaced variant.
  const exactHandleDomains = new Set<string>();
  for (const source of sources) {
    const blob = [source.url, source.title, source.snippet, source.fullText || ""].join(" ").toLowerCase();
    const compactBlob = blob.replace(/[@._-\s]+/g, "");
    if (handle && (blob.includes(handle) || compactBlob.includes(handle))) {
      exactHandleDomains.add(getHostname(source.url) || source.provider);
    }
  }

  const scored = sources.map((source) => {
    const host = getHostname(source.url);
    const titleLower = (source.title || "").toLowerCase();
    const snippetLower = (source.snippet || "").toLowerCase();
    const urlLower = (source.url || "").toLowerCase();
    const fullTextLower = (source.fullText || "").toLowerCase();
    const combined = [titleLower, urlLower, snippetLower, fullTextLower].join(" ");
    const urlHandle = extractHandleFromUrlPath(source.url).replace(/[._-]/g, "");

    let score = 0;
    const dimensions = new Set<string>(Array.isArray(source.matchedDimensions) ? source.matchedDimensions : []);
    const matchedTerms = new Set<string>(Array.isArray(source.matchedTerms) ? source.matchedTerms : []);
    const reasons: string[] = [];

    const exactHandleRegex = handle ? new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(handle)}(?:$|[^a-z0-9])`, "i") : null;
    const spacedRegex = spaced && spaced !== handle ? new RegExp(`\\b${escapeRegExp(spaced)}\\b`, "i") : null;
    const baseRegex = base && base !== handle && base.length >= 3 ? new RegExp(`\\b${escapeRegExp(base)}\\b`, "i") : null;

    // 1. Matching profile URL
    const isExactProfileUrl = Boolean(handle && urlHandle && urlHandle === handle);
    const isRequestedPlatform = isDomainOnList(host, targetDomains);
    const isCreatorPlatform = isDomainOnList(host, CREATOR_PLATFORM_DOMAINS);

    if (isExactProfileUrl) {
      score += 44;
      dimensions.add("exact_profile_url");
      matchedTerms.add(handle);
      reasons.push("matching profile URL");
    }

    // 2. Exact handle anywhere in title / URL / snippet / fullText
    const hasExactHandleText = Boolean(
      exactHandleRegex &&
      (exactHandleRegex.test(titleLower) || exactHandleRegex.test(urlLower) || exactHandleRegex.test(snippetLower) || exactHandleRegex.test(fullTextLower))
    );
    if (hasExactHandleText) {
      score += titleLower.includes(handle) ? 28 : 22;
      dimensions.add("exact_username");
      matchedTerms.add(handle);
      reasons.push("exact username match");
    }

    // 3. Username variation (e.g. "remiboy 494", remiboy_494, remiboy.494)
    const underscoreVariant = subject.baseName && subject.numericSuffix ? `${subject.baseName}_${subject.numericSuffix}` : "";
    const dotVariant = subject.baseName && subject.numericSuffix ? `${subject.baseName}.${subject.numericSuffix}` : "";
    const hasSpacedOrSepVariant = Boolean(
      (spacedRegex && spacedRegex.test(combined)) ||
      (underscoreVariant && combined.includes(underscoreVariant)) ||
      (dotVariant && combined.includes(dotVariant))
    );
    if (hasSpacedOrSepVariant) {
      score += 18;
      dimensions.add("username_variation");
      if (spaced) matchedTerms.add(spaced);
      reasons.push("username variation match");
    }

    // 4. Cross-platform Instagram link or mention
    const linksToTargetInstagram =
      (handle && combined.includes(`instagram.com/${handle}`)) ||
      crossLinks.instagramHandles.some((ig) => ig === handle && combined.includes(ig));
    if (linksToTargetInstagram && !host.endsWith("instagram.com")) {
      score += 16;
      dimensions.add("cross_platform_instagram_link");
      reasons.push("links to Instagram account");
    }

    // 5. Base-name similarity (strictly weaker than exact handle; penalize conflicting numeric suffixes)
    let conflictingSuffix = false;
    if (!hasExactHandleText && !hasSpacedOrSepVariant && baseRegex && baseRegex.test(combined)) {
      const otherNumPattern = new RegExp(`\\b${escapeRegExp(base)}[._-]?(\\d{2,6})\\b`, "i");
      const otherNum = combined.match(otherNumPattern);
      if (otherNum && subject.numericSuffix && otherNum[1] !== subject.numericSuffix) {
        conflictingSuffix = true;
        score -= 18;
        dimensions.add("conflicting_suffix");
        reasons.push(`different numeric handle (${base}${otherNum[1]})`);
      } else {
        score += 7;
        dimensions.add("base_name_similarity");
        matchedTerms.add(base);
        reasons.push("base-name similarity");
      }
    }

    // 6. Music credits, collaborations, and creator terminology
    const hasMusicCredit = /\b(feat\.?|ft\.?|prod\.?|produced by|remix|single|ep|album|track|released|distrokid|tunecore|provided to youtube)\b/i.test(combined);
    const hasCreatorTerm = /\b(artist|musician|producer|rapper|singer|songwriter|dj|creator|official|bio|interview)\b/i.test(combined);
    if (hasMusicCredit) {
      score += 11;
      dimensions.add("music_credit");
      reasons.push("music release/credit signal");
    }
    if (hasCreatorTerm) {
      score += 8;
      dimensions.add("creator_terminology");
      reasons.push("creator/artist description");
    }

    // 7. Platform relevance
    if (isRequestedPlatform) {
      score += 12;
      dimensions.add("requested_platform");
      reasons.push("requested platform");
    } else if (isCreatorPlatform) {
      score += 8;
      dimensions.add("creator_platform");
      reasons.push("creator/music platform");
    }

    // 8. Independent source corroboration
    if (exactHandleDomains.size >= 2 && (hasExactHandleText || isExactProfileUrl)) {
      score += Math.min(10, exactHandleDomains.size * 3);
      dimensions.add("multi_source_corroboration");
    }

    // 9. Source quality & freshness
    if (source.publishedDate) score += 3;
    if (LOW_QUALITY_SCRAPER_DOMAINS.some((spam) => host.includes(spam))) {
      score -= 14;
      reasons.push("mirror/aggregator domain");
    }

    // 10. Determine per-source match tier
    let matchTier: IdentityConfidenceTier = "possible_match";
    if (isExactProfileUrl || (hasExactHandleText && linksToTargetInstagram)) {
      matchTier = "confirmed_profile";
    } else if (hasExactHandleText || (hasSpacedOrSepVariant && (hasMusicCredit || hasCreatorTerm || isCreatorPlatform))) {
      matchTier = "strong_candidate";
    } else if (conflictingSuffix || score <= 0) {
      matchTier = "possible_match";
    }

    return {
      ...source,
      relevanceScore: Math.max(0, Math.min(100, Math.round(score))),
      relevanceNote: reasons.length ? reasons.slice(0, 4).join(" · ") : "Matched expanded discovery query",
      matchedTerms: [...matchedTerms].slice(0, 8),
      matchedDimensions: [...dimensions],
      matchTier
    };
  });

  // Sort strictly: higher tier & score first, exact profile URLs above weak name similarity.
  const tierWeight: Record<IdentityConfidenceTier, number> = {
    confirmed_profile: 4,
    strong_candidate: 3,
    possible_match: 2,
    unverified_profile_url: 1,
    no_usable_public_evidence: 0
  };

  return scored
    .filter((item) => (item.relevanceScore || 0) >= 6 || (item.matchedDimensions || []).length > 0)
    .sort((left, right) => {
      const scoreDiff = Number(right.relevanceScore || 0) - Number(left.relevanceScore || 0);
      if (scoreDiff !== 0) return scoreDiff;
      const tierDiff = tierWeight[right.matchTier || "possible_match"] - tierWeight[left.matchTier || "possible_match"];
      if (tierDiff !== 0) return tierDiff;
      return (right.publishedDate ? 1 : 0) - (left.publishedDate ? 1 : 0);
    });
}

function buildUnverifiedCandidateProfiles(subject: CreatorDiscoverySubject): CreatorProfileCandidate[] {
  const handle = subject.normalizedUsername;
  if (!handle) return [];
  const candidates: CreatorProfileCandidate[] = [
    {
      platform: "Instagram",
      handle,
      url: `https://www.instagram.com/${handle}/`,
      verification: "unverified_profile_url",
      verificationLabel: CONFIDENCE_TIER_LABELS.unverified_profile_url,
      basis: "Generated directly from the supplied handle. Not verified as indexed or owned.",
      evidenceUrls: []
    },
    {
      platform: "YouTube",
      handle,
      url: `https://www.youtube.com/@${handle}`,
      verification: "unverified_profile_url",
      verificationLabel: CONFIDENCE_TIER_LABELS.unverified_profile_url,
      basis: "Generated from the supplied handle. Open to check if the channel exists.",
      evidenceUrls: []
    },
    {
      platform: "SoundCloud",
      handle,
      url: `https://soundcloud.com/${handle}`,
      verification: "unverified_profile_url",
      verificationLabel: CONFIDENCE_TIER_LABELS.unverified_profile_url,
      basis: "Generated from the supplied handle. Open to check for public audio uploads.",
      evidenceUrls: []
    },
    {
      platform: "TikTok",
      handle,
      url: `https://www.tiktok.com/@${handle}`,
      verification: "unverified_profile_url",
      verificationLabel: CONFIDENCE_TIER_LABELS.unverified_profile_url,
      basis: "Generated from the supplied handle. Open to check if the account exists.",
      evidenceUrls: []
    }
  ];

  // Prioritize requested platform first (e.g. Instagram at index 0).
  const preferred = subject.targetPlatform.toLowerCase();
  return candidates.sort((a, b) => {
    const aMatch = a.platform.toLowerCase() === preferred ? -1 : 0;
    const bMatch = b.platform.toLowerCase() === preferred ? -1 : 0;
    return aMatch - bMatch;
  });
}

function platformNameForHost(host: string): string {
  const match = PLATFORM_DEFINITIONS.find((item) => isDomainOnList(host, item.domains));
  if (match) return match.name;
  if (host.includes("linktr.ee")) return "Linktree";
  if (host.includes("beacons.ai")) return "Beacons";
  if (host.includes("genius.com")) return "Genius";
  return host || "Web";
}

export function assessCreatorDiscovery(
  subject: CreatorDiscoverySubject,
  scoredSources: CreatorResearchSource[],
  crossLinks: ExtractedCrossPlatformLinks,
  searchQueries: string[]
): CreatorDiscoveryAssessment {
  const handle = subject.normalizedUsername;
  const contradictions = detectCandidateConflicts(scoredSources, subject);

  // Build discovered profiles from actual search hits + cross-platform references,
  // keeping unverified generated URLs explicitly separate.
  const discoveredMap = new Map<string, CreatorProfileCandidate>();

  for (const source of scoredSources) {
    const host = getHostname(source.url);
    const urlHandle = extractHandleFromUrlPath(source.url);
    const compactUrlHandle = urlHandle.replace(/[._-]/g, "");
    if (!isDomainOnList(host, CREATOR_PLATFORM_DOMAINS)) continue;
    const tier: IdentityConfidenceTier =
      compactUrlHandle && handle && compactUrlHandle === handle
        ? "confirmed_profile"
        : source.matchTier === "confirmed_profile" || source.matchTier === "strong_candidate"
          ? "strong_candidate"
          : "possible_match";

    const key = `${platformNameForHost(host)}:${source.url.toLowerCase()}`;
    if (!discoveredMap.has(key)) {
      discoveredMap.set(key, {
        platform: platformNameForHost(host),
        handle: urlHandle || handle,
        url: source.url,
        verification: tier,
        verificationLabel: CONFIDENCE_TIER_LABELS[tier],
        basis: source.relevanceNote || "Returned in public search results",
        evidenceUrls: [source.url]
      });
    }
  }

  // Promote cross-platform Instagram URLs found inside non-Instagram public pages (e.g. YouTube/Linktree).
  let crossPlatformInstagramFound = false;
  for (const igUrl of crossLinks.instagramUrls) {
    const igHandle = extractHandleFromUrlPath(igUrl).replace(/[._-]/g, "");
    const matchesTarget = Boolean(handle && igHandle === handle);
    if (matchesTarget) crossPlatformInstagramFound = true;
    const key = `Instagram:${igUrl.toLowerCase()}`;
    if (!discoveredMap.has(key)) {
      const referencingUrls = scoredSources
        .filter((s) => `${s.snippet} ${s.fullText || ""}`.toLowerCase().includes(igHandle))
        .map((s) => s.url)
        .slice(0, 3);
      const tier: IdentityConfidenceTier = matchesTarget && referencingUrls.length ? "strong_candidate" : "possible_match";
      discoveredMap.set(key, {
        platform: "Instagram",
        handle: extractHandleFromUrlPath(igUrl) || handle,
        url: igUrl,
        verification: tier,
        verificationLabel: CONFIDENCE_TIER_LABELS[tier],
        basis: referencingUrls.length
          ? "Referenced on another public creator page or description (not directly verified on Instagram)."
          : "Mentioned in public web snippet.",
        evidenceUrls: referencingUrls
      });
    }
  }

  const unverifiedCandidates = buildUnverifiedCandidateProfiles(subject);
  const discoveredProfiles = [...discoveredMap.values()];
  const mergedProfiles: CreatorProfileCandidate[] = [...discoveredProfiles];
  for (const candidate of unverifiedCandidates) {
    const alreadyCovered = mergedProfiles.some(
      (item) => item.platform === candidate.platform && item.url.toLowerCase().replace(/\/+$/, "") === candidate.url.toLowerCase().replace(/\/+$/, "")
    );
    if (!alreadyCovered) mergedProfiles.push(candidate);
  }

  // Direct Instagram indexing check.
  const directInstagramSources = scoredSources.filter((source) =>
    getHostname(source.url).endsWith("instagram.com") &&
    (source.matchTier === "confirmed_profile" || source.matchTier === "strong_candidate")
  );
  const directIndexed = directInstagramSources.length > 0;

  // Summarize observed creator / music activity strictly from returned sources.
  const creatorActivity: string[] = [];
  for (const source of scoredSources.slice(0, 6)) {
    const dims = source.matchedDimensions || [];
    if (dims.includes("music_credit") || dims.includes("creator_platform") || dims.includes("creator_terminology")) {
      creatorActivity.push(`${platformNameForHost(getHostname(source.url))}: ${source.title}`);
    }
  }

  // Determine overall identity confidence tier honestly.
  const hasConfirmedSource = scoredSources.some((s) => s.matchTier === "confirmed_profile");
  const hasStrongSource = scoredSources.some((s) => s.matchTier === "strong_candidate");
  const hasPossibleSource = scoredSources.length > 0;

  let confidenceTier: IdentityConfidenceTier;
  let confidenceSummary: string;

  if (hasConfirmedSource) {
    confidenceTier = "confirmed_profile";
    confidenceSummary = directIndexed
      ? `Public search indexes returned at least one primary profile matching "${handle}", including indexed Instagram evidence.`
      : `Public search indexes returned a primary profile URL or corroborated cross-platform link matching "${handle}".`;
  } else if (hasStrongSource) {
    confidenceTier = "strong_candidate";
    confidenceSummary = crossPlatformInstagramFound
      ? `Public sources reference "${handle}" (including cross-platform Instagram mentions), though Instagram itself was not directly indexed.`
      : `Public sources mention "${handle}" or its exact variations in creator/music context without a directly indexed primary profile page.`;
  } else if (hasPossibleSource) {
    confidenceTier = "possible_match";
    confidenceSummary = `Only partial or variant matches were found in public search results; ownership and identity are not confirmed.`;
  } else if (unverifiedCandidates.length > 0) {
    confidenceTier = "unverified_profile_url";
    confidenceSummary = `Public search engines returned no indexed pages matching "${handle}" or its research variations. Only unverified candidate profile URLs could be constructed from the handle.`;
  } else {
    confidenceTier = "no_usable_public_evidence";
    confidenceSummary = "Public search engines returned no usable indexed evidence for this query.";
  }

  // Explicit list of what could not be verified.
  const missingEvidence: string[] = [];
  if (!directIndexed) {
    missingEvidence.push(
      `Direct Instagram indexing for "@${handle || subject.rawTarget}" was unavailable in public search results (Instagram frequently limits public search engine indexing for newer or smaller accounts).`
    );
  }
  if (!creatorActivity.length) {
    missingEvidence.push("No publicly indexed music releases, featured credits, or creator bios matched the expanded search queries.");
  }
  if (!hasConfirmedSource) {
    missingEvidence.push("Account ownership, follower counts, biography, real name, and location could not be independently verified.");
  }
  if (!scoredSources.some((s) => Boolean(s.publishedDate))) {
    missingEvidence.push("Publication dates were unavailable on the returned records.");
  }

  return {
    confidenceTier,
    confidenceLabel: CONFIDENCE_TIER_LABELS[confidenceTier],
    confidenceSummary,
    researchVariations: uniqueStrings([...subject.displayVariants, ...searchQueries], 12),
    discoveredProfiles,
    socialProfiles: mergedProfiles,
    creatorActivity: uniqueStrings(creatorActivity, 6),
    contradictions,
    missingEvidence,
    instagramDiscovery: {
      directIndexed,
      crossPlatformMentions: crossLinks.instagramUrls.length,
      candidateUrls: handle ? [`https://www.instagram.com/${handle}/`] : [],
      notes: directIndexed
        ? "Public search returned direct Instagram results."
        : crossPlatformInstagramFound
          ? "Direct Instagram indexing was unavailable, but another public page referenced the Instagram handle."
          : "Instagram did not expose a publicly indexed page for this handle in search results; listed Instagram link is an unverified candidate URL."
    }
  };
}
