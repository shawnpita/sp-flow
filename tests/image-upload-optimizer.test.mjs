import test from "node:test";
import assert from "node:assert/strict";
import {
  PUBLIC_IMAGE_MAX_DIMENSION,
  PUBLIC_IMAGE_OPTIMIZE_THRESHOLD_BYTES,
  shouldOptimizePublicImage,
} from "../js/image-upload-optimizer.js";

test("public image optimizer targets only large static JPEG and PNG uploads", () => {
  assert.equal(PUBLIC_IMAGE_OPTIMIZE_THRESHOLD_BYTES, 512 * 1024);
  assert.equal(PUBLIC_IMAGE_MAX_DIMENSION, 2400);
  assert.equal(shouldOptimizePublicImage({ type: "image/jpeg", size: 900_000 }), true);
  assert.equal(shouldOptimizePublicImage({ type: "image/png", size: 900_000 }), true);
  assert.equal(shouldOptimizePublicImage({ type: "image/jpeg", size: 300_000 }), false);
  assert.equal(shouldOptimizePublicImage({ type: "image/gif", size: 9_000_000 }), false);
  assert.equal(shouldOptimizePublicImage({ type: "application/pdf", size: 9_000_000 }), false);
  assert.equal(shouldOptimizePublicImage(null), false);
});
