/**
 * Normalize a model setting copied into Supabase secrets.
 *
 * Dashboard secret values must contain only the value, but it is easy to paste
 * "NAME=value" as the value. Strip that exact assignment prefix defensively so
 * Cloudflare never receives it as part of the model route.
 */
export function normalizeModelSetting(name, rawValue, fallback) {
  const raw = String(rawValue ?? "").trim();
  const assignment = raw.match(/^([A-Z][A-Z0-9_]*)\s*=\s*([\s\S]*)$/i);
  const candidate = assignment && assignment[1].toUpperCase() === String(name).toUpperCase()
    ? assignment[2].trim()
    : raw;
  const value = candidate.replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
  return value || fallback;
}
