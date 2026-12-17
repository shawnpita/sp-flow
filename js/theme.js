export const THEME_PREFERENCES = Object.freeze(["system", "light", "dark"]);

export function normalizeThemePreference(value) {
  return THEME_PREFERENCES.includes(value) ? value : "system";
}

export function resolveThemeIsDark(preference, systemPrefersDark) {
  const mode = normalizeThemePreference(preference);
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return Boolean(systemPrefersDark);
}
