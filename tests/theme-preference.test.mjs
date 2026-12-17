import test from "node:test";
import assert from "node:assert/strict";
import {
  THEME_PREFERENCES,
  normalizeThemePreference,
  resolveThemeIsDark,
} from "../js/theme.js";

test("System, Light and Dark are the only supported appearance preferences", () => {
  assert.deepEqual(THEME_PREFERENCES, ["system", "light", "dark"]);
  assert.equal(normalizeThemePreference("unknown"), "system");
  assert.equal(normalizeThemePreference(null), "system");
});

test("System appearance follows the device preference", () => {
  assert.equal(resolveThemeIsDark("system", true), true);
  assert.equal(resolveThemeIsDark("system", false), false);
});

test("explicit Light and Dark preferences override the device", () => {
  assert.equal(resolveThemeIsDark("light", true), false);
  assert.equal(resolveThemeIsDark("light", false), false);
  assert.equal(resolveThemeIsDark("dark", true), true);
  assert.equal(resolveThemeIsDark("dark", false), true);
});
