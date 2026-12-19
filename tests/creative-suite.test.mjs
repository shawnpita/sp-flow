import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const editorUrl = new URL("../js/studios/creative/creative-suite-ui.js", import.meta.url);
const workerUrl = new URL("../js/studios/creative/creative-suite.worker.js", import.meta.url);
const stackUrl = new URL("../js/studios/core/workspace-tool-stack.js", import.meta.url);
const swUrl = new URL("../service-worker.js", import.meta.url);
const showcaseUrl = new URL("../js/tool-showcase.js", import.meta.url);
const pagesUrl = new URL("../js/pages.js", import.meta.url);

test("Creative Suite is mounted as its own project workspace, not the generic decorative canvas", async () => {
  const stack = await readFile(stackUrl, "utf8");
  assert.match(stack, /import\s+\{\s*mountCreativeSuite\s*\}\s+from\s+["']\.\.\/creative\/creative-suite-ui\.js["']/);
  assert.ok(stack.includes('toolId === "creative-suite"'));
  assert.match(stack, /if\s*\(kind\s*===\s*["']creative-suite["']\)/);
  assert.match(stack, /onOutput:\s*\(meta\)\s*=>\s*recordSlotOutput/);
});

test("Creative Suite injects its stylesheet after replacing the editor markup", async () => {
  const editor = await readFile(editorUrl, "utf8");
  const markupIndex = editor.indexOf("host.innerHTML =");
  const styleIndex = editor.indexOf("host.prepend(style);");
  assert.ok(markupIndex >= 0 && styleIndex > markupIndex, "The stylesheet must be added after host.innerHTML creates the editor markup.");
  assert.doesNotMatch(editor, /host\\.appendChild\\(style\\)/, "Do not append the stylesheet before host.innerHTML clears the host.");
});

test("Creative Suite exposes editing, selection, grading, layers and local background matting", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    "mountCreativeSuite",
    "data-cs-tool=\"brush\"",
    "data-cs-tool=\"rect\"",
    "data-cs-tool=\"lasso\"",
    "data-cs-tool=\"text\"",
    "data-cs-remove-selection",
    "data-cs-replace-text",
    "data-cs-adjust=\"brightness\"",
    "data-cs-adjust=\"contrast\"",
    "data-cs-adjust=\"saturation\"",
    "data-cs-layers",
    "data-cs-bg-remove",
    "Xenova/modnet",
    "convertMediaFile",
    "addFilesToProject"
  ]) assert.ok(editor.includes(phrase), "Expected Creative Suite feature: " + phrase);
});

test("Creative Suite delegates object removal to OpenCV inpainting with two supported methods", async () => {
  const worker = await readFile(workerUrl, "utf8");
  assert.match(worker, /cv\.inpaint\(/);
  assert.match(worker, /cv\.INPAINT_TELEA/);
  assert.match(worker, /cv\.INPAINT_NS/);
  assert.match(worker, /fallbackFill/);
});

test("Creative Suite editor and its processing worker are included in the service-worker cache", async () => {
  const sw = await readFile(swUrl, "utf8");
  assert.match(sw, /sp-flow-v41/);
  assert.match(sw, /js\/studios\/creative\/creative-suite-ui\.js/);
  assert.match(sw, /js\/studios\/creative\/creative-suite\.worker\.js/);
});

test("Creative Suite showcase explains the live photo-editing workflow", async () => {
  const showcase = await readFile(showcaseUrl, "utf8");
  for (const phrase of [
    "Photoshop-style image editor",
    "Brush, Lasso & Precision Masks",
    "Background & Object Removal",
    "Replace Text in the Image",
    "Color Grading Controls",
    "Open a project image"
  ]) assert.ok(showcase.includes(phrase), "Expected showcase detail: " + phrase);
});

test("Selected text can be replaced in a contextual canvas box and positioned by direct dragging", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /function showInlineTextEditor/);
  assert.match(editor, /data-cs-inline-editor/);
  assert.match(editor, /moveStartOffsets/);
  assert.match(editor, /movingLayer\.offsetX/);
  assert.match(editor, /movingLayer\.offsetY/);
});

test("MODNet matte is composited as source transparency instead of replacing the source pixels", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /const sourcePixels = baseContext\.getImageData/);
  assert.match(editor, /baseContext\.putImageData\(sourcePixels, 0, 0\)/);
  assert.match(editor, /sourcePixels\.data\[i\s*\+\s*3\]\s*=\s*Math\.round\(sourcePixels\.data\[i\s*\+\s*3\]\s*\*\s*alpha\s*\/\s*255\)/);
  assert.match(editor, /Xenova\/modnet/);
  assert.doesNotMatch(editor, /device:\s*["']wasm["']/);
});

test("LaMa is the preferred local AI-fill backend with WebGPU/WASM and OpenCV fallback", async () => {
  const worker = await readFile(workerUrl, "utf8");
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    "lama_int4_int8_r4.onnx",
    "executionProviders: [\"webgpu\"]",
    "executionProviders: [\"wasm\"]",
    "disable_quant_qdq",
    "async function runLama",
    "progress: Math.round",
    "runOpenCV",
    "fallbackFill"
  ]) assert.ok(worker.includes(phrase), "Expected LaMa processing feature: " + phrase);
  assert.match(editor, /pending\.onProgress/);
  assert.match(editor, /data-cs-inpaint-method="lama"/);
  assert.match(editor, /host\.dataset\.inpaintMethod = "lama"/);
});

test("LaMa inpainting progress messages do not resolve the processing promise prematurely", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /if\s*\(data\.progress\s*!==\s*undefined\)\s*\{[\s\S]*?pending\.onProgress\?\./);
  assert.match(editor, /cvPending\.delete\(data\.id\)[\s\S]*?pending\.resolve\(data\)/);
});

test("Creative Suite route accepts name/registry aliases and forces a fresh room module", async () => {
  const stack = await readFile(stackUrl, "utf8");
  const pages = await readFile(pagesUrl, "utf8");
  assert.match(stack, /toolName\s*===\s*["']creative suite["']/);
  assert.match(stack, /registryId\s*===\s*["']sp-creative-suite["']/);
  assert.match(pages, /workspace-tool-stack\.js\?v=20261219-creative-suite/);
});
