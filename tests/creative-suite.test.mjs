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
  assert.ok(stack.includes('from "../creative/creative-suite-ui.js?v=20261219-resource-install-v2"'));
  assert.ok(stack.includes('toolId === "creative-suite"'));
  assert.match(stack, /if\s*\(kind\s*===\s*["']creative-suite["']\)/);
  assert.match(stack, /onOutput:\s*\(meta\)\s*=>\s*recordSlotOutput/);
});

test("Creative Suite injects its stylesheet after replacing the editor markup", async () => {
  const editor = await readFile(editorUrl, "utf8");
  const markupIndex = editor.indexOf("host.innerHTML =");
  const styleIndex = editor.indexOf("host.prepend(style);");
  assert.ok(markupIndex >= 0 && styleIndex > markupIndex, "The stylesheet must be added after host.innerHTML creates the editor markup.");
  assert.equal(editor.includes("host.appendChild(style);"), false, "Do not append the stylesheet before host.innerHTML clears the host.");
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


test("Creative Suite provides full-screen desktop layout and CapCut-style mobile tool dock", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /data-cs-fullscreen/);
  assert.match(editor, /is-fullscreen/);
  assert.match(editor, /event\.key === "Escape"/);
  assert.match(editor, /grid-template-rows:minmax\(0,1fr\) 62px minmax\(190px,30dvh\)/);
  assert.match(editor, /flex-direction:row;justify-content:flex-start;overflow-x:auto/);
});

test("Creative Suite exports formats, size and quality independently of project save", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const feature of [
    'data-cs-format',
    'data-cs-export-size',
    'data-cs-quality',
    'data-cs-download-panel',
    'data-cs-save-panel',
    'image/png',
    'image/jpeg',
    'image/webp',
    'outputWidth',
    'outputHeight'
  ]) assert.ok(editor.includes(feature), "Expected export feature: " + feature);
  assert.match(editor, /if\s*\(downloadOnly\)\s*\{[\s\S]*?anchor\.download\s*=\s*name;[\s\S]*?return;/);
});

test("Creative Suite HD cutout uses a published BiRefNet Lite processor/model with the correct processor file", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /vlad-grig\/birefnet-lite-512/);
  assert.match(editor, /AutoModel\.from_pretrained/);
  assert.match(editor, /AutoProcessor\.from_pretrained/);
  assert.match(editor, /model\(\{ input_image: pixel_values \}\)/);
  assert.match(editor, /logits\[0\]\.sigmoid\(\)/);
  assert.match(editor, /pipeline\("image-segmentation", "Xenova\/modnet"/);
  assert.doesNotMatch(editor, /shozebDev\/birefnet-lite-512-onnx/);
});

test("Creative Suite has exactly two resource install controls: AI Models and Tool Resources", async () => {
  const editor = await readFile(editorUrl, "utf8");
  const worker = await readFile(workerUrl, "utf8");
  assert.match(editor, /data-cs-download-models/);
  assert.match(editor, /data-cs-install-tool-resources/);
  assert.match(editor, /createCreativeStudioResourceFiles/);
  assert.match(editor, /addFilesToProject\(projectId, pendingFiles/);
  assert.match(editor, /preloadLamaModel/);
  assert.match(worker, /preload-lama/);
  assert.doesNotMatch(editor, /data-cs-download-(?:all|modnet|selection|cutout|lama|studio-files)/);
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
  assert.match(sw, /sp-flow-v51/);
  assert.ok(sw.includes("js/studios/creative/creative-studio-resources.js"));
  assert.ok(sw.includes("creative-suite-ui.js?v=20261219-resource-install-v2"));
  assert.ok(sw.includes("creative-studio-resources.js?v=20261219-resource-install-v2"));
  assert.ok(sw.includes("creative-suite-ui.js?v=20261219-resource-install-v2"));
  assert.ok(sw.includes("workspace-tool-stack.js?v=20261219-resource-install-v2"));
  assert.ok(sw.includes("js/studios/core/device-operation-notifications.js"));
  assert.ok(sw.includes("js/studios/core/workspace-fullscreen.js"));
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
  assert.match(editor, /pipeline\("image-segmentation", "Xenova\/modnet"/);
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
  assert.ok(pages.includes('workspace-tool-stack.js?v=20261219-resource-install-v2'));
});


test("Studio full-screen controller hides browser navigation where supported and restores the embedded workspace", async () => {
  const helper = await readFile(new URL("../js/studios/core/workspace-fullscreen.js", import.meta.url), "utf8");
  assert.match(helper, /requestFullscreen\(\{ navigationUI: "hide" \}\)/);
  assert.match(helper, /document\.body\.appendChild\(root\)/);
  assert.match(helper, /document\.addEventListener\("fullscreenchange"/);
  assert.match(helper, /event\.key === "Escape"/);
  assert.match(helper, /restorePortal\(\)/);
});

test("Creative Suite full-screen keeps all top controls visible and remembers completed model downloads", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /createWorkspaceFullscreen\(editorRoot/);
  assert.match(editor, /grid-template-rows:auto minmax\(0,1fr\) 28px!important/);
  assert.match(editor, /\.cs-main \.cs-top-actions\{flex:1 1 100%;width:100%/);
  assert.match(editor, /sp-flow-creative-ai-resources-v1/);
  for (const id of ["modnet", "selection", "cutout", "lama"]) assert.ok(editor.includes('id: "' + id + '"'));
  assert.match(editor, /markResourceReady\(task\.id, \{ notify: false \}\)/);
  assert.match(editor, /data-cs-download-models/);
  assert.match(editor, /AI Models · Ready/);
  assert.match(editor, /resourceStateKey/);
  assert.doesNotMatch(editor, /button\.hidden = readyResources\.has\(id\)/);
});

test("Audio Remix uses whole-studio full-screen with a dedicated responsive timeline workspace", async () => {
  const audio = await readFile(new URL("../js/studios/audio/audio-studio-ui.js", import.meta.url), "utf8");
  assert.match(audio, /createWorkspaceFullscreen\(root/);
  assert.match(audio, /data-as-fullscreen/);
  assert.match(audio, /\.as-studio-shell\.is-fullscreen\{position:fixed!important;inset:0!important/);
  assert.match(audio, /@media\(max-width:760px\)\{\.as-studio-shell\.is-fullscreen/);
  assert.match(audio, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});

test("Converter offers responsive full-screen workbench and hides downloaded FFmpeg option", async () => {
  const stack = await readFile(stackUrl, "utf8");
  assert.match(stack, /data-cv-fullscreen/);
  assert.match(stack, /createWorkspaceFullscreen\(cvWorkbench/);
  assert.match(stack, /\.cv-workbench\.is-fullscreen\{position:fixed!important;inset:0!important/);
  assert.match(stack, /grid-template-areas:"intro intro" "overview overview" "import queue" "engine queue" "settings queue" "note note"/);
  assert.match(stack, /sp-flow-converter-ffmpeg-assets-v1/);
  assert.match(stack, /enableFFmpegButton\.hidden = true/);
  assert.match(stack, /@media\(max-width:700px\)\{\.cv-workbench\.is-fullscreen/);
});


test("Creative Suite drawing section supports multiple pens, custom size and opacity", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    'data-cs-brush-type',
    'value="round"',
    'value="hard"',
    'value="soft"',
    'value="marker"',
    'value="square"',
    'data-cs-brush-size-number',
    'data-cs-brush-opacity',
    'function applyMaskPenStyle',
    'context.shadowBlur = type === "soft"',
    'type === "marker" ? 1.65'
  ]) assert.ok(editor.includes(phrase), "Expected pen customization: " + phrase);
});

test("Creative Suite crop assistant provides social presets, custom grid crop and apply/cancel", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    'data-cs-crop-ratio="16:9"',
    'data-cs-crop-ratio="9:16"',
    'data-cs-crop-ratio="1:1"',
    'data-cs-crop-ratio="4:5"',
    'data-cs-crop-ratio="3:2"',
    'data-cs-crop-custom',
    'data-cs-crop-change',
    'data-cs-crop-cancel',
    'function fitCropRect',
    'function rectFromCropDrag',
    'cropMode && selection.width > 12',
    'cropToSelection()',
    "function cancelCrop",
    "selection = null"
  ]) assert.ok(editor.includes(phrase), "Expected crop feature: " + phrase);
  assert.equal(editor.split('q("[data-cs-crop]").addEventListener("click", openCropTool)').length - 1, 1);
  assert.equal(editor.includes('q("[data-cs-crop]").addEventListener("click", cropToSelection)'), false);
});

test("Creative Suite selects canvas elements with a grab cursor and deletes only the selected layer", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /function hitTestElement\(point\)/);
  assert.match(editor, /function selectElementAt\(point\)/);
  assert.match(editor, /\.cs-canvas-host\.is-move\.is-hover-layer canvas\[data-cs-overlay\]\{cursor:grab\}/);
  assert.match(editor, /\.cs-canvas-host\.is-move\.is-dragging canvas\[data-cs-overlay\]\{cursor:grabbing\}/);
  assert.match(editor, /data-cs-action-delete-element/);
  assert.match(editor, /function deleteSelectedElement\(\)/);
  assert.match(editor, /textLayers = textLayers\.filter\(\(item\) => item\.id !== textLayer\.id\)/);
  assert.match(editor, /stickerLayers = stickerLayers\.filter\(\(item\) => item\.id !== stickerLayer\.id\)/);
});

test("Creative Suite prepares AI models sequentially and installs tool resources directly into project storage", async () => {
  const editor = await readFile(editorUrl, "utf8");
  const helper = await readFile(new URL("../js/studios/core/device-operation-notifications.js", import.meta.url), "utf8");
  const resources = await readFile(new URL("../js/studios/creative/creative-studio-resources.js", import.meta.url), "utf8");
  assert.match(editor, /data-cs-download-models/);
  assert.match(editor, /for \(const task of tasks\)/);
  assert.match(editor, /markResourceReady\(task\.id, \{ notify: false \}\)/);
  assert.match(editor, /data-cs-install-tool-resources/);
  assert.match(editor, /addFilesToProject\(projectId, pendingFiles/);
  assert.match(resources, /folderPath: "Creative Suite Resources\/" \+ name/);
  assert.match(editor, /bindDeviceOperationAlertButton\(q\("\[data-cs-device-alerts\]"\)/);
  assert.match(helper, /Notification\.requestPermission\(\)/);
  assert.match(helper, /registration\.showNotification/);
  assert.match(helper, /silent: false/);
  assert.match(helper, /vibrate: \[120, 60, 120\]/);
  assert.match(helper, /Date\.now\(\)\.toString\(36\)/);
});

test("Audio Remix and Converter send local completion events for completed operations", async () => {
  const audio = await readFile(new URL("../js/studios/audio/audio-studio-ui.js", import.meta.url), "utf8");
  const stack = await readFile(stackUrl, "utf8");
  assert.match(audio, /data-as-device-alerts/);
  assert.match(audio, /notifyDeviceOperation\(\{ title: "Audio export complete"/);
  assert.match(audio, /notifyDeviceOperation\(\{ title: "Audio stems ready"/);
  assert.match(audio, /notifyDeviceOperation\(\{ title: "Audio mix saved"/);
  assert.match(stack, /data-cv-device-alerts/);
  assert.match(stack, /notifyDeviceOperation\(\{ title: "Converter resources ready"/);
  assert.match(stack, /notifyDeviceOperation\(\{ title: "Conversion complete"/);
});


test("Creative Suite supports pinch zoom and independent composition grid guides", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    "function setViewportZoom",
    "pointerDistance",
    "pinchStartZoom",
    "suppressTouchUntilClear",
    "data-cs-zoom-in",
    "data-cs-grid-toggle",
    "if (gridEnabled)"
  ]) assert.ok(editor.includes(phrase), "Expected viewport feature: " + phrase);
});

test("Creative Suite uses compact contextual tool panels and a dedicated brush studio", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    "openStudioPanel",
    "closeStudioPanel",
    "data-cs-floating-panel",
    "data-cs-panel-close",
    "data-cs-brush-preset",
    "data-cs-brush-color",
    "Quick colour palette",
    "data-cs-clear-mask",
    "data-cs-start-color-brush",
    "calligraphy",
    "pencil"
  ]) assert.ok(editor.includes(phrase), "Expected contextual studio feature: " + phrase);
});

test("Creative Suite provides light-preserving skin tone blending and professional primary wheels", async () => {
  const editor = await readFile(editorUrl, "utf8");
  const resources = await readFile(new URL("../js/studios/creative/creative-studio-resources.js", import.meta.url), "utf8");
  for (const phrase of ["paintSkinToneStroke", "rgbToHsl", "hslToRgb", "skin-light", "primaryGrade", "data-cs-wheel"]) {
    assert.ok(editor.includes(phrase), "Expected skin and grading feature: " + phrase);
  }
  for (const phrase of ["createCreativeGradeRenderer", "FILM_GRADE_PRESETS", "lift", "gamma", "gain", "offset", "Teal & Orange", "Bleach Bypass", "Moody Indie", "Golden Hour"]) {
    assert.ok(resources.includes(phrase), "Expected colour grading resource: " + phrase);
  }
});

test("Creative Suite creates installable resource files without generating a ZIP archive", async () => {
  const resources = await readFile(new URL("../js/studios/creative/creative-studio-resources.js", import.meta.url), "utf8");
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    "createCreativeStudioResourceFiles",
    "folderPath: \"Creative Suite Resources/\" + name",
    "role: \"creative-suite-resource\"",
    "new File([data], fileName, { type })",
    "color-grading/luts/",
    ".cube",
    "brushes/svg/",
    "brushes/presets.json",
    "typography/text-layout-templates.json"
  ]) assert.ok(resources.includes(phrase), "Expected project-ready studio asset: " + phrase);
  assert.match(editor, /addFilesToProject\(projectId, pendingFiles, \{ silent: false \}\)/);
  assert.match(editor, /No ZIP download or manual extraction/);
  assert.ok(!resources.includes("zipStore"));
  assert.ok(!resources.includes("downloadCreativeStudioResources"));
  assert.ok(!resources.includes("sp-flow-creative-studio-resources.zip"));
});

test("Object removal expands mask edges and skips crude fallback for larger regions", async () => {
  const worker = await readFile(workerUrl, "utf8");
  for (const phrase of [
    "dilateBinaryMask",
    "edgeRadius",
    "expandedMaskBytes",
    "mayUseBasicFallback",
    "lowDetailFallbackError",
    "High-quality AI fill and OpenCV were unavailable"
  ]) assert.ok(worker.includes(phrase), "Expected high-quality removal behaviour: " + phrase);
  assert.match(worker, /await runLama\(message,\s*image,\s*expandedMaskBytes/);
});


test("Creative Suite grading dock follows Resolve primary-wheel layout and collapses into viewport restore control", async () => {
  const editor = await readFile(editorUrl, "utf8");
  const renderer = await readFile(new URL("../js/studios/creative/creative-studio-resources.js", import.meta.url), "utf8");
  for (const phrase of [
    "Primaries · Color Wheels",
    "data-cs-wheel-reset",
    "data-cs-wheel-readout",
    "cs-wheel-housing",
    "cs-wheel-crosshair",
    "cs-wheel-hub",
    "data-cs-grade-reset-all",
    "data-cs-grade-collapse",
    "csGradeRestore",
    "Show colour wheels",
    "\u0022temperature\u0022",
    "\u0022tint\u0022",
    "\u0022pivot\u0022",
    "\u0022midDetail\u0022",
    "gradeDock.hidden=!visible"
  ]) assert.ok(editor.includes(phrase), "Expected Resolve-style grading control: " + phrase);
  assert.match(renderer, /uniform vec4 u_primary/);
  assert.match(renderer, /adjustments\.temperature/);
  assert.match(renderer, /adjustments\.tint/);
  assert.match(renderer, /adjustments\.pivot/);
  assert.match(editor, /gradeRenderer\.render\(displayCanvas, primaryGrade, currentAdjustments\)/);
});

test("Creative Suite right inspector contains a working AI panel, Quick Tools, and live RGB/Luma scopes", async () => {
  const editor = await readFile(editorUrl, "utf8");
  for (const phrase of [
    "cs-inspector-workspace",
    "openStudioPanel(\"ai\")",
    "if(key===\"scopes\") renderScopes()",
    "data-cs-open-panel=\"quick\"",
    "data-cs-open-panel=\"scopes\"",
    "data-cs-quick-tool=\"brush\"",
    "data-cs-quick-tool=\"lasso\"",
    "data-cs-quick-action=\"undo\"",
    "data-cs-quick-action=\"redo\"",
    "data-cs-quick-action=\"clear-mask\"",
    "data-cs-quick-action=\"export\"",
    "data-cs-quick-action=\"save\"",
    "function renderScopes()",
    "data-cs-scope-mode=\"rgb\"",
    "data-cs-scope-mode=\"luma\"",
    "scopeSampleContext.getImageData",
    "setTool(tool)"
  ]) assert.ok(editor.includes(phrase), "Expected functional inspector tool: " + phrase);
  assert.match(editor, /registerExtraPanel\("scopes",scopesPanel\)/);
  assert.match(editor, /registerExtraPanel\("quick",quickPanel\)/);
});


test("Creative Suite undo and redo preserve primary wheel and Resolve-style adjustment state", async () => {
  const editor = await readFile(editorUrl, "utf8");
  assert.match(editor, /primaryGrade: JSON\.parse\(JSON\.stringify\(primaryGrade\)\)/);
  assert.match(editor, /function undo\(\)[\s\S]*?primaryGrade: JSON\.parse\(JSON\.stringify\(primaryGrade\)\)/);
  assert.match(editor, /function redo\(\)[\s\S]*?primaryGrade: JSON\.parse\(JSON\.stringify\(primaryGrade\)\)/);
  assert.match(editor, /host\.querySelectorAll\("\[data-cs-adjust\],\[data-cs-wheel-master\]"\)/);
  assert.match(editor, /data-cs-grade-reset-all/);
});
