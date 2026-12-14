export const PUSH_NOTIFICATION_TYPES = Object.freeze([
  { id: "announcements", label: "Announcements", description: "News and important notices", icon: "fa-bullhorn" },
  { id: "new-tools", label: "New tools & features", description: "New tools, launches and improvements", icon: "fa-sparkles" },
  { id: "studio", label: "Studio activity", description: "Projects and workspace updates", icon: "fa-cubes" },
  { id: "audio", label: "Audio processing", description: "Audio jobs, exports and remix updates", icon: "fa-waveform" },
  { id: "maintenance", label: "Maintenance", description: "Service interruptions and availability", icon: "fa-screwdriver-wrench" },
  { id: "account", label: "Account & security", description: "Account and security notices", icon: "fa-shield-halved" },
]);
export const PUSH_NOTIFICATION_TYPE_IDS = Object.freeze(PUSH_NOTIFICATION_TYPES.map((item) => item.id));
export const DEFAULT_PUSH_CATEGORIES = Object.freeze([...PUSH_NOTIFICATION_TYPE_IDS]);
const ALLOWED_ROUTES = new Set([
  "home","explore","explore/interest","explore/saved","room","room/create","room/workspace",
  "tool","audio-studio","dev","profile","notifications","profile/admin","profile/admin-home",
  "profile/admin-notifications","profile/pouch",
]);
export function normalizePushCategories(value) {
  if (!Array.isArray(value)) return [...DEFAULT_PUSH_CATEGORIES];
  return [...new Set(value.map(String).filter((item) => PUSH_NOTIFICATION_TYPE_IDS.includes(item)))];
}
export function normalizeNotificationUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || /^(?:https?:|javascript:|data:|\/\/)/i.test(raw)) return "#notifications";
  const clean = raw.startsWith("#") ? raw.slice(1) : raw;
  const [route, query = ""] = clean.split("?");
  if (!ALLOWED_ROUTES.has(route)) return "#notifications";
  const safe = new URLSearchParams();
  for (const [key, val] of new URLSearchParams(query).entries()) {
    if (["id","project","tab","tool"].includes(key) && val && val.length <= 120) safe.set(key, val);
  }
  return "#" + route + (safe.toString() ? "?" + safe.toString() : "");
}
export function validateNotificationDraft(input = {}) {
  const title = String(input.title || "").trim();
  const body = String(input.body || "").trim();
  const kind = String(input.kind || "");
  const audience = String(input.audience || "interested");
  if (title.length < 3 || title.length > 80) return { ok: false, error: "Title must be between 3 and 80 characters." };
  if (body.length < 3 || body.length > 240) return { ok: false, error: "Message must be between 3 and 240 characters." };
  if (!PUSH_NOTIFICATION_TYPE_IDS.includes(kind)) return { ok: false, error: "Choose a valid notification type." };
  if (!["all","interested"].includes(audience)) return { ok: false, error: "Choose a valid recipient group." };
  return { ok: true, value: { title, body, kind, audience, url: normalizeNotificationUrl(input.url) } };
}
