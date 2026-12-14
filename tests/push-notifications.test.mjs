import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PUSH_CATEGORIES,
  PUSH_NOTIFICATION_TYPE_IDS,
  normalizeNotificationUrl,
  normalizePushCategories,
  validateNotificationDraft,
} from "../js/push-utils.js";

test("notification categories accept only known types and remove duplicates", () => {
  assert.deepEqual(normalizePushCategories(["audio", "studio", "audio", "unknown"]), ["audio", "studio"]);
  assert.deepEqual(normalizePushCategories(null), [...DEFAULT_PUSH_CATEGORIES]);
  assert.deepEqual(PUSH_NOTIFICATION_TYPE_IDS, [
    "announcements", "new-tools", "studio", "audio", "maintenance", "account",
  ]);
});

test("notification destinations stay inside the SP-Flow route allowlist", () => {
  assert.equal(normalizeNotificationUrl("#explore"), "#explore");
  assert.equal(normalizeNotificationUrl("room/workspace?project=abc"), "#room/workspace?project=abc");
  assert.equal(normalizeNotificationUrl("https://example.com"), "#notifications");
  assert.equal(normalizeNotificationUrl("javascript:alert(1)"), "#notifications");
  assert.equal(normalizeNotificationUrl("#unknown-route"), "#notifications");
  assert.equal(normalizeNotificationUrl("#tool?id=tool-1&script=%3Cscript%3E"), "#tool?id=tool-1");
});

test("notification composer validates title, body, type and recipient group", () => {
  const valid = validateNotificationDraft({
    title: "Audio export ready",
    body: "Your mix has finished exporting.",
    kind: "audio",
    audience: "interested",
    url: "#audio-studio",
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.value.url, "#audio-studio");
  assert.equal(validateNotificationDraft({ title: "Hi", body: "Message", kind: "audio" }).ok, false);
  assert.equal(validateNotificationDraft({ title: "A valid title", body: "Message", kind: "unknown" }).ok, false);
  assert.equal(validateNotificationDraft({ title: "A valid title", body: "Message", kind: "audio", audience: "everyone" }).ok, false);
});
