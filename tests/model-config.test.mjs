import test from "node:test";
import assert from "node:assert/strict";
import { normalizeModelSetting } from "../supabase/functions/sp-assistant/model-config.js";

test("strips a pasted secret name from a model value", () => {
  assert.equal(
    normalizeModelSetting("SP_FLOW_CODE_MODEL", "SP_FLOW_CODE_MODEL=@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"),
    "@cf/qwen/qwen3.8-27b"
  );
});

test("keeps a correctly configured model ID unchanged", () => {
  assert.equal(
    normalizeModelSetting("SP_FLOW_CODE_MODEL", "@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"),
    "@cf/qwen/qwen3.8-27b"
  );
});

test("removes optional wrapping quotes and falls back for empty values", () => {
  assert.equal(
    normalizeModelSetting("SP_FLOW_CODE_MODEL", '"@cf/qwen/qwen3.8-27b"', "fallback-model"),
    "@cf/qwen/qwen3.8-27b"
  );
  assert.equal(normalizeModelSetting("SP_FLOW_CODE_MODEL", "  ", "fallback-model"), "fallback-model");
});

test("does not strip another setting's assignment", () => {
  assert.equal(
    normalizeModelSetting("SP_FLOW_CODE_MODEL", "SP_FLOW_FALLBACK_MODEL=@cf/qwen/qwen3.8-27b", "fallback-model"),
    "SP_FLOW_FALLBACK_MODEL=@cf/qwen/qwen3.8-27b"
  );
});
