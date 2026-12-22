import { addFilesToProject, getProjectFileRecord } from "../../store.js";
import { createWorkspaceFullscreen } from "../core/workspace-fullscreen.js";
import { bindDeviceOperationAlertButton, notifyDeviceOperation } from "../core/device-operation-notifications.js";
import { createCreativeGradeRenderer, FILM_GRADE_PRESETS, SKIN_TONE_SWATCHES, BRUSH_PRESETS, TEXT_TEMPLATES, createCreativeStudioResourceFiles } from "./creative-studio-resources.js?v=20261219-resource-install-v2";

const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
const esc = (value = "") => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const imageMime = (name = "") => /\.(jpe?g)$/i.test(name) ? "image/jpeg" : /\.webp$/i.test(name) ? "image/webp" : "image/png";

export function mountCreativeSuite(host, options = {}) {
  const projectId = options.projectId;
  const slotState = options.slotState || { params: {} };
  const onToast = typeof options.onToast === "function" ? options.onToast : () => {};
  const onOutput = typeof options.onOutput === "function" ? options.onOutput : () => {};
  const getFiles = typeof options.getFiles === "function" ? options.getFiles : () => [];
  const initialFileId = String(slotState.params?.sourceFileId || options.initialFileId || "");
  let destroyed = false;
  let worker = null;
  let cvJob = 0;
  let cvPending = new Map();
  let modelPromise = null;
  let backgroundPipeline = null;
  let smartSegmenter = null;
  let smartSegmenterPromise = null;
  let highQualityCutoutPipeline = null;
  let highQualityCutoutPromise = null;
  let detectedSegments = [];
  let stickerLayers = [];
  let selectedStickerId = "";
  let movingLayerType = "";
  let sourceName = "";
  let sourceFileId = "";
  let imageWidth = 0;
  let imageHeight = 0;
  let activeTool = "move";
  let brushSize = Number(slotState.params?.brushSize || 34);
  let brushType = String(slotState.params?.brushType || "round");
  let brushOpacity = Number(slotState.params?.brushOpacity || 88);
  let brushColor = String(slotState.params?.brushColor || "#cf8f82");
  let cropMode = false;
  let viewportZoom = 1;
  let gridEnabled = false;
  let activeStudioPanel = "";
  let scopeMode = "rgb";
  let isPinching = false;
  let suppressTouchUntilClear = false;
  let pinchStartDistance = 0;
  let pinchStartZoom = 1;
  const activeTouchPointers = new Map();
  let cropRatio = 16 / 9;
  let cropPresetName = "YouTube 16:9";
  let selection = null;
  let drawing = false;
  let drawStart = null;
  let movingLayer = null;
  let moveStartOffsets = null;
  let lassoPoints = [];
  let selectedLayerId = "";
  let textLayers = [];
  let history = [];
  let redoHistory = [];
  let isBusy = false;
  let currentAdjustments = Object.assign({ brightness: 100, contrast: 100, saturation: 100, warmth: 0, hue: 0, temperature: 0, tint: 0, pivot: 43.5, midDetail: 0 }, slotState.params?.adjustments || {});
  const primaryGrade = Object.assign({ lift:{x:0,y:0,master:0}, gamma:{x:0,y:0,master:0}, gain:{x:0,y:0,master:0}, offset:{x:0,y:0,master:0} }, slotState.params?.primaryGrade || {});
  ["lift","gamma","gain","offset"].forEach((key) => { primaryGrade[key] = Object.assign({x:0,y:0,master:0}, primaryGrade[key] || {}); });
  let maskCanvas = document.createElement("canvas");
  let baseCanvas = document.createElement("canvas");
  let displayCanvas = null;
  let gradeCanvas = null;
  let overlayCanvas = null;
  let gradeRenderer = null;
  const colorStrokeMaskCanvas = document.createElement("canvas");
  const colorStrokeMaskContext = colorStrokeMaskCanvas.getContext("2d", { willReadFrequently: true });
  const maskTintCanvas = document.createElement("canvas");
  const maskTintContext = maskTintCanvas.getContext("2d");
  let historyLimit = Number(navigator.deviceMemory || 8) <= 4 ? 2 : 4;

  const style = document.createElement("style");
  style.textContent = [
    ".cs-project-files{max-width:150px;min-width:0;border:1px solid rgba(255,255,255,.13);border-radius:8px;background:#111824;color:#e9edf7;padding:6px 8px;font-size:10px;outline:none}",
    ".cs-editor{--cs-bg:#10131b;--cs-panel:#171c27;--cs-panel-2:#1d2431;--cs-line:rgba(255,255,255,.09);--cs-text:#eff3fa;--cs-muted:#9aa6b8;--cs-accent:#9d8cff;display:grid;grid-template-columns:54px minmax(0,1fr) 286px;min-height:740px;height:min(960px,calc(100vh - 175px));max-height:1050px;background:var(--cs-bg);border:1px solid rgba(148,163,184,.2);border-radius:20px;overflow:hidden;color:var(--cs-text);box-shadow:0 18px 55px rgba(15,23,42,.17);font-family:inherit}",
    ".cs-editor *{box-sizing:border-box}.cs-editor button,.cs-editor input,.cs-editor select,.cs-editor textarea{font:inherit}.cs-toolbar{display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 6px;background:#121722;border-right:1px solid var(--cs-line)}",
    ".cs-tool{width:40px;height:40px;display:grid;place-items:center;border:1px solid transparent;border-radius:11px;background:transparent;color:#acb8ca;cursor:pointer;transition:.16s}.cs-tool:hover{background:rgba(255,255,255,.08);color:white}.cs-tool.is-active{color:#fff;background:rgba(157,140,255,.2);border-color:rgba(157,140,255,.5);box-shadow:0 0 18px rgba(157,140,255,.13)}.cs-tool i{font-size:15px}.cs-tool-sep{width:26px;height:1px;background:var(--cs-line);margin:3px 0}",
    ".cs-main{min-width:0;display:grid;grid-template-rows:52px minmax(0,1fr) 28px;background:#0c1018}.cs-topbar{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:0 13px;border-bottom:1px solid var(--cs-line);background:#151a25;min-width:0}.cs-brand{display:flex;align-items:center;gap:9px;min-width:0}.cs-brand-mark{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;background:linear-gradient(140deg,#a78bfa,#38bdf8);color:#111827;font-weight:900}.cs-doc-name{font-size:12px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}.cs-top-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.cs-action{border:1px solid var(--cs-line);border-radius:9px;background:#222a38;color:#e9edf7;padding:7px 10px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap}.cs-action:hover{border-color:rgba(157,140,255,.7);background:#2a3345}.cs-action.primary{background:#8c79f6;border-color:#8c79f6;color:white}.cs-action:disabled{opacity:.38;cursor:not-allowed}.cs-icon-action{width:31px;height:31px;padding:0;display:grid;place-items:center}.cs-stage{position:relative;display:flex;align-items:center;justify-content:center;min-height:0;overflow:auto;padding:24px;background-color:#111722;background-image:radial-gradient(rgba(255,255,255,.075) .7px,transparent .7px);background-size:18px 18px}.cs-empty{max-width:400px;text-align:center;padding:30px;color:#aeb8c8}.cs-empty-icon{width:70px;height:70px;margin:0 auto 16px;border-radius:22px;display:grid;place-items:center;background:rgba(157,140,255,.14);color:#c1b6ff;font-size:25px}.cs-empty h3{margin:0 0 7px;font-size:17px;color:#f4f6fb}.cs-empty p{margin:0 0 18px;font-size:12px;line-height:1.6;color:#a5afc0}.cs-canvas-host{position:relative;display:none;max-width:100%;max-height:100%;box-shadow:0 14px 45px rgba(0,0,0,.45);background-color:#fff;background-image:linear-gradient(45deg,#d8dce4 25%,transparent 25%),linear-gradient(-45deg,#d8dce4 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#d8dce4 75%),linear-gradient(-45deg,transparent 75%,#d8dce4 75%);background-size:18px 18px;background-position:0 0,0 9px,9px -9px,-9px 0;overflow:hidden}.cs-canvas-host canvas{position:absolute;inset:0;width:100%;height:100%;display:block}.cs-canvas-host canvas[data-cs-overlay]{touch-action:none;cursor:crosshair}.cs-canvas-host.is-move canvas[data-cs-overlay]{cursor:grab}.cs-canvas-host.is-text canvas[data-cs-overlay]{cursor:text}.cs-canvas-host.is-brush canvas[data-cs-overlay],.cs-canvas-host.is-lasso canvas[data-cs-overlay],.cs-canvas-host.is-rect canvas[data-cs-overlay]{cursor:crosshair}.cs-statusbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 12px;color:#8e9aae;font-size:10px;border-top:1px solid var(--cs-line);background:#141a25}.cs-inspector{min-width:0;overflow:auto;background:#171d29;border-left:1px solid var(--cs-line);padding:13px;display:flex;flex-direction:column;gap:13px}.cs-inspector-head{display:flex;align-items:center;justify-content:space-between}.cs-inspector-head strong{font-size:12px}.cs-panel{border:1px solid var(--cs-line);border-radius:12px;background:#1c2432;padding:11px;display:grid;gap:10px}.cs-panel-title{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:800;color:#e9edf7}.cs-panel-title small{font-size:9px;color:#91a0b5;font-weight:600}.cs-field{display:grid;gap:5px;min-width:0}.cs-field label{font-size:10px;color:#aab6c9;display:flex;justify-content:space-between;gap:7px}.cs-field label b{color:#e5eaf4;font-variant-numeric:tabular-nums}.cs-field input[type=range]{width:100%;accent-color:#a18dff}.cs-field input[type=text],.cs-field textarea,.cs-field select{width:100%;min-width:0;border:1px solid rgba(255,255,255,.12);border-radius:8px;background:#111824;color:#f2f5fb;padding:8px;font-size:11px;outline:none}.cs-field input[type=color]{width:100%;height:32px;border:1px solid rgba(255,255,255,.15);border-radius:8px;background:#111824;padding:3px}.cs-field select option{background:#111824;color:#fff}.cs-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cs-fill-methods{grid-template-columns:1fr 1fr}.cs-fill-methods [data-cs-inpaint-method=lama]{grid-column:1/-1}.cs-fill-methods .is-active{border-color:rgba(167,139,250,.75);box-shadow:0 0 0 1px rgba(167,139,250,.2),0 0 16px rgba(139,92,246,.18)}.cs-note{font-size:10px;line-height:1.5;color:#93a0b3}.cs-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(255,255,255,.12);border-radius:999px;padding:4px 7px;font-size:9px;color:#b5c0d0}.cs-layer{display:flex;align-items:center;gap:8px;padding:7px;border-radius:8px;background:#141b28;border:1px solid transparent;cursor:pointer}.cs-layer.active{border-color:rgba(157,140,255,.65);background:rgba(157,140,255,.11)}.cs-layer span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px}.cs-layer i{color:#ad9eff;width:14px;text-align:center}.cs-progress{height:4px;border-radius:9px;background:#303a4b;overflow:hidden}.cs-progress span{display:block;height:100%;width:0;background:linear-gradient(90deg,#8b7cf6,#38bdf8);transition:width .2s}.cs-editor .hidden{display:none!important}.cs-mobile-inspector{display:none}.cs-help{color:#8592a6;font-size:9px;line-height:1.45}",
    ".cs-editor{width:100%;min-width:0;grid-template-columns:56px minmax(0,1fr) 248px;height:min(1020px,calc(100vh - 150px))}.cs-main{grid-template-rows:52px minmax(420px,1fr) 28px}.cs-stage{padding:12px}.cs-topbar{padding:0 10px}",
    ".cs-selection-popover{position:absolute;z-index:12;left:50%;bottom:12px;transform:translateX(-50%);width:min(660px,calc(100% - 20px));max-height:45%;overflow:auto;padding:12px;border:1px solid rgba(196,181,253,.38);border-radius:15px;background:rgba(15,20,31,.96);box-shadow:0 18px 48px rgba(0,0,0,.5);backdrop-filter:blur(18px);display:grid;gap:9px}.cs-selection-popover.hidden{display:none!important}.cs-selection-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.cs-selection-head strong{font-size:12px}.cs-selection-status{font-size:10px;line-height:1.5;color:#aeb9cc}.cs-suggestions{display:flex;gap:7px;overflow-x:auto;padding:2px 0}.cs-suggestion{flex:0 0 auto;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:#202a3a;color:#e9eef7;padding:7px 10px;font-size:10px;cursor:pointer}.cs-suggestion.is-active{border-color:#a78bfa;background:rgba(139,92,246,.24)}.cs-selection-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.cs-selection-actions .cs-action{min-height:36px}",
    ".cs-resource-card{border-color:rgba(56,189,248,.25);background:linear-gradient(145deg,rgba(30,64,90,.24),rgba(28,36,50,.96))}.cs-resource-card .cs-action{width:100%;white-space:normal;text-align:left}.cs-resource-status{font-size:10px;color:#9fb3c9;line-height:1.5}.cs-color-swatch{width:100%;height:34px;border:1px solid rgba(255,255,255,.17);border-radius:8px;background:#111824;padding:3px}.cs-inline-editor{z-index:10}",
    "@media(max-width:1080px){.cs-editor{grid-template-columns:48px minmax(0,1fr) 218px}.cs-stage{padding:10px}.cs-top-actions .cs-long{display:none}}",
    "@media(max-width:780px){.cs-editor{height:min(900px,calc(100dvh - 120px));max-height:none;min-height:680px;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) 62px minmax(190px,30dvh);border-radius:14px}.cs-main{min-height:0;grid-column:1;grid-row:1;grid-template-rows:auto minmax(0,1fr) 26px}.cs-stage{min-height:0;padding:8px;overflow:auto}.cs-topbar{padding:6px 8px;min-height:56px;align-items:flex-start;flex-wrap:wrap}.cs-brand-mark{width:24px;height:24px}.cs-doc-name{max-width:120px}.cs-top-actions{gap:4px;flex-wrap:nowrap;overflow-x:auto;max-width:100%;padding-bottom:3px}.cs-top-actions .cs-long{display:none}.cs-action{padding:8px 9px;font-size:10px;min-height:36px}.cs-toolbar{grid-column:1;grid-row:2;flex-direction:row;justify-content:flex-start;overflow-x:auto;overflow-y:hidden;align-items:center;padding:7px 10px;border-right:0;border-top:1px solid var(--cs-line);gap:8px;scrollbar-width:none}.cs-toolbar::-webkit-scrollbar{display:none}.cs-tool{flex:0 0 42px;width:42px;height:44px}.cs-tool-sep{width:1px;height:26px;flex:0 0 1px}.cs-inspector{grid-column:1;grid-row:3;max-height:30dvh;min-height:0;border-left:0;border-top:1px solid var(--cs-line);padding:10px;display:flex;overflow:auto}.cs-selection-popover{max-height:62%;padding:9px;bottom:8px}.cs-selection-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.cs-selection-actions .cs-action{font-size:10px;min-height:40px}.cs-suggestion{min-height:36px}.cs-resource-card .cs-action{min-height:40px}.cs-canvas-host{max-width:100%;max-height:100%}}",
    "@media(max-width:780px){.cs-selection-popover{max-height:62%;padding:9px;bottom:8px}.cs-selection-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.cs-selection-actions .cs-action{font-size:10px;min-height:40px}.cs-suggestion{min-height:36px}.cs-resource-card .cs-action{min-height:40px}}",
    ".cs-editor.is-fullscreen{position:fixed!important;inset:0!important;z-index:100000!important;width:100vw!important;height:100dvh!important;max-height:none!important;min-height:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;grid-template-columns:56px minmax(0,1fr) 300px;grid-template-rows:minmax(0,1fr);background:#0c1018}",
    ".cs-editor.is-fullscreen .cs-main{min-height:0;height:100dvh;grid-column:2;grid-row:1;grid-template-rows:58px minmax(0,1fr) 30px}.cs-editor.is-fullscreen .cs-toolbar{grid-column:1;grid-row:1}.cs-editor.is-fullscreen .cs-inspector{grid-column:3;grid-row:1;max-height:100dvh}.cs-editor.is-fullscreen .cs-stage{padding:20px}.cs-editor.is-fullscreen .cs-canvas-host{max-width:100%;max-height:100%}",
    "@media(max-width:780px){.cs-editor.is-fullscreen{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) 62px minmax(190px,30dvh)}.cs-editor.is-fullscreen .cs-main{grid-column:1;grid-row:1;height:auto;grid-template-rows:auto minmax(0,1fr) 26px}.cs-editor.is-fullscreen .cs-toolbar{grid-column:1;grid-row:2;flex-direction:row;justify-content:flex-start;overflow-x:auto;overflow-y:hidden;border-top:1px solid var(--cs-line);border-right:0}.cs-editor.is-fullscreen .cs-inspector{grid-column:1;grid-row:3;max-height:30dvh;border-left:0;border-top:1px solid var(--cs-line)}.cs-editor.is-fullscreen .cs-stage{padding:8px}}",
    ".cs-main{grid-template-rows:auto minmax(0,1fr) 28px!important;min-height:0}.cs-main .cs-topbar{min-height:58px;height:auto;align-items:center;flex-wrap:wrap;padding:8px 12px}.cs-main .cs-top-actions{flex:1 1 100%;width:100%;min-width:0;max-width:none;justify-content:flex-start;flex-wrap:wrap;overflow:visible}.cs-main .cs-top-actions .cs-long{display:inline-flex}",
    ".cs-editor.is-fullscreen{grid-template-columns:64px minmax(0,1fr) minmax(320px,360px);grid-template-rows:minmax(0,1fr);background:#0a0e16}.cs-editor.is-fullscreen .cs-main{grid-template-rows:auto minmax(0,1fr) 30px!important;min-height:0}.cs-editor.is-fullscreen .cs-main .cs-topbar{min-height:68px;padding:8px 16px;gap:9px}.cs-editor.is-fullscreen .cs-main .cs-top-actions{flex:1 1 100%;width:100%;max-width:none;justify-content:flex-start;flex-wrap:wrap;overflow:visible}.cs-editor.is-fullscreen .cs-main .cs-top-actions .cs-long{display:inline-flex}.cs-editor.is-fullscreen .cs-stage{padding:clamp(18px,2vw,36px)}.cs-editor.is-fullscreen .cs-inspector{padding:16px;gap:16px}.cs-editor:fullscreen{width:100vw;height:100dvh}",
    "@media(max-width:1080px){.cs-main .cs-topbar{align-items:flex-start}.cs-main .cs-top-actions{flex-wrap:wrap;justify-content:flex-start}.cs-editor.is-fullscreen{grid-template-columns:52px minmax(0,1fr) 290px}}",
    "@media(max-width:780px){.cs-main .cs-topbar{padding:7px 8px;align-items:flex-start}.cs-main .cs-top-actions{flex:1 1 100%;width:100%;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;max-width:100%;justify-content:flex-start;scrollbar-width:thin}.cs-main .cs-top-actions .cs-long{display:inline-flex}.cs-editor.is-fullscreen{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) 62px minmax(210px,34dvh);padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}.cs-editor.is-fullscreen .cs-main{grid-column:1;grid-row:1;height:auto;grid-template-rows:auto minmax(0,1fr) 26px!important}.cs-editor.is-fullscreen .cs-main .cs-topbar{min-height:0;padding:7px 8px}.cs-editor.is-fullscreen .cs-main .cs-top-actions{flex-wrap:nowrap;overflow-x:auto;max-width:100%;padding-bottom:3px}.cs-editor.is-fullscreen .cs-toolbar{grid-column:1;grid-row:2}.cs-editor.is-fullscreen .cs-inspector{grid-column:1;grid-row:3;max-height:34dvh;overflow:auto}.cs-editor.is-fullscreen .cs-stage{padding:8px}}",
    ".cs-pen-size-row{display:grid;grid-template-columns:minmax(0,1fr) 76px;align-items:center;gap:8px}.cs-pen-size-row input[type=number]{min-width:0;width:76px;border:1px solid var(--cs-line);border-radius:8px;background:#111824;color:#f2f5fb;padding:7px;font-variant-numeric:tabular-nums}",
    ".cs-selection-popover{z-index:14}.cs-selection-actions .is-danger{border-color:rgba(248,113,113,.4);color:#fecaca}.cs-crop-popover{position:absolute;z-index:13;left:50%;bottom:12px;transform:translateX(-50%);width:min(760px,calc(100% - 20px));display:grid;gap:10px;padding:13px;border:1px solid rgba(125,211,252,.34);border-radius:16px;background:rgba(12,18,29,.97);box-shadow:0 18px 50px rgba(0,0,0,.5);backdrop-filter:blur(20px);color:#edf3fb}.cs-crop-popover.hidden{display:none!important}.cs-crop-head,.cs-crop-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}.cs-crop-head strong{display:block;font-size:12px}.cs-crop-head small{display:block;margin-top:3px;color:#9aabc0;font-size:10px}.cs-crop-presets{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:7px}.cs-crop-preset{display:grid;gap:4px;text-align:left;padding:9px 8px;border:1px solid rgba(255,255,255,.11);border-radius:10px;background:#1a2433;color:#eaf0f7;cursor:pointer;min-width:0}.cs-crop-preset b{font-size:12px}.cs-crop-preset small{font-size:9px;line-height:1.3;color:#9aabc0}.cs-crop-preset.is-active{border-color:#8b7cf6;background:rgba(139,124,246,.2);box-shadow:0 0 0 1px rgba(139,124,246,.22)}.cs-crop-foot>span{font-size:10px;color:#9aabc0;line-height:1.4}.cs-canvas-host.is-move canvas[data-cs-overlay]{cursor:default}.cs-canvas-host.is-move.is-hover-layer canvas[data-cs-overlay]{cursor:grab}.cs-canvas-host.is-move.is-dragging canvas[data-cs-overlay]{cursor:grabbing}.cs-canvas-host.is-crop canvas[data-cs-overlay]{cursor:crosshair}.cs-canvas-host.is-brush canvas[data-cs-overlay],.cs-canvas-host.is-erase canvas[data-cs-overlay],.cs-canvas-host.is-lasso canvas[data-cs-overlay],.cs-canvas-host.is-rect canvas[data-cs-overlay]{cursor:crosshair}.cs-resource-card [data-cs-download-models]{background:linear-gradient(130deg,#8b7cf6,#6478e7);border-color:transparent}",
    "@media(max-width:780px){.cs-crop-presets{grid-template-columns:repeat(3,minmax(0,1fr))}.cs-crop-popover{bottom:7px;padding:9px}.cs-crop-preset{padding:8px 7px}.cs-crop-preset small{font-size:8px}.cs-crop-foot{align-items:flex-end}.cs-pen-size-row{grid-template-columns:minmax(0,1fr) 68px}.cs-pen-size-row input[type=number]{width:68px}}",
    ".cs-editor{position:relative}.cs-inspector{overflow:hidden;align-content:start}.cs-inspector>.cs-panel,.cs-inspector>.cs-help{display:none!important}.cs-inspector-launchers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cs-inspector-launchers .cs-action{min-height:42px;text-align:left;white-space:normal}.cs-panel-slot{display:none!important}",
    ".cs-panel-scrim{position:absolute;inset:0;z-index:29;background:rgba(3,7,14,.28);backdrop-filter:blur(2px)}.cs-floating-panel{position:absolute;z-index:30;top:68px;right:14px;width:min(390px,calc(100% - 28px));max-height:calc(100% - 82px);display:flex;flex-direction:column;overflow:hidden;border:1px solid rgba(196,181,253,.28);border-radius:17px;background:rgba(17,23,35,.97);box-shadow:0 24px 70px rgba(0,0,0,.58);backdrop-filter:blur(22px)}.cs-floating-panel.hidden,.cs-panel-scrim.hidden{display:none!important}.cs-floating-panel.is-centered{left:50%;right:auto;top:50%;transform:translate(-50%,-50%);width:min(540px,calc(100% - 30px));max-height:calc(100% - 50px)}.cs-floating-head{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:11px 13px;border-bottom:1px solid var(--cs-line)}.cs-floating-head strong{font-size:12px}.cs-floating-body{overflow:auto;overscroll-behavior:contain;padding:12px;display:grid;gap:10px}.cs-floating-body>.cs-panel{display:grid!important;margin:0}.cs-brush-presets{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.cs-brush-preset{display:grid;justify-items:center;gap:5px;min-width:0;padding:8px 5px;border:1px solid var(--cs-line);border-radius:10px;background:#121a28;color:#dce5f1;font-size:9px;cursor:pointer}.cs-brush-preset.is-active{border-color:#a78bfa;background:rgba(139,92,246,.2)}.cs-swatch-grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px}.cs-swatch{height:30px;min-width:0;border:2px solid rgba(255,255,255,.12);border-radius:8px;background:var(--swatch);cursor:pointer}.cs-swatch.is-active{border-color:#fff;box-shadow:0 0 0 2px rgba(167,139,250,.45)}",
    ".cs-grade-dock{display:grid;gap:8px;padding:8px 12px 10px;border-top:1px solid var(--cs-line);background:#111722;min-width:0}.cs-grade-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.cs-grade-head strong{font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:#dce5f1}.cs-grade-head small{font-size:9px;color:#93a0b3}.cs-grade-presets{display:flex;gap:6px;overflow-x:auto;padding:1px 1px 3px}.cs-grade-preset{flex:0 0 auto;border:1px solid rgba(255,255,255,.12);border-radius:999px;background:#1b2432;color:#dce5f1;padding:6px 9px;font-size:9px;cursor:pointer}.cs-grade-preset.is-active{background:rgba(139,124,246,.24);border-color:#a78bfa}.cs-grade-wheels{display:grid;grid-template-columns:repeat(4,minmax(80px,1fr));gap:8px}.cs-grade-wheel-card{display:grid;justify-items:center;gap:5px;min-width:0;padding:5px;border:1px solid rgba(255,255,255,.08);border-radius:10px;background:rgba(255,255,255,.025)}.cs-grade-wheel-label{font-size:9px;font-weight:800;color:#dce5f1}.cs-color-wheel{position:relative;width:clamp(55px,6vw,80px);height:clamp(55px,6vw,80px);border:1px solid rgba(255,255,255,.22);border-radius:50%;background:conic-gradient(#ff4747,#ffc247,#baff55,#42e5a5,#41d7ff,#6573ff,#d96aff,#ff4747);box-shadow:inset 0 0 0 8px rgba(7,12,20,.5);touch-action:none;cursor:crosshair}.cs-wheel-dot{position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px;border:2px solid #fff;border-radius:50%;background:#111827;box-shadow:0 0 0 2px rgba(0,0,0,.45);pointer-events:none}.cs-wheel-master{width:100%;display:grid;grid-template-columns:1fr 24px;align-items:center;gap:5px}.cs-wheel-master input{width:100%;min-width:0;accent-color:#a78bfa}.cs-wheel-master b{font-size:8px;color:#aab6c9;text-align:right}.cs-zoom-controls{display:flex;align-items:center;gap:5px}.cs-zoom-controls .cs-action{padding:3px 7px;min-height:22px}.cs-stage{overscroll-behavior:contain;touch-action:none;scrollbar-width:thin}.cs-canvas-host{flex:0 0 auto;margin:auto}.cs-canvas-host.is-zoomed{max-width:none!important;max-height:none!important}.cs-canvas-host canvas[data-cs-grade]{pointer-events:none}.cs-main{grid-template-rows:auto minmax(220px,1fr) auto 28px!important}.cs-editor.is-fullscreen .cs-main{grid-template-rows:auto minmax(0,1fr) auto 30px!important}",
    "@media(max-width:780px){.cs-inspector-launchers{grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.cs-inspector-launchers .cs-action{font-size:9px;min-height:42px;padding:6px}.cs-inspector-launchers .cs-action i{display:block;margin:0 0 3px}.cs-grade-dock{padding:6px 7px 8px}.cs-grade-wheels{grid-template-columns:repeat(4,minmax(70px,1fr));gap:5px}.cs-color-wheel{width:56px;height:56px}.cs-floating-panel{right:8px;top:auto;bottom:72px;width:calc(100% - 16px);max-height:calc(100% - 90px)}.cs-floating-panel.is-centered{left:50%;right:auto;top:50%;bottom:auto;width:calc(100% - 16px);max-height:calc(100% - 80px)}.cs-main{grid-template-rows:auto minmax(220px,1fr) auto 26px!important}}",
    ".cs-inspector{display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:10px;overflow:hidden}.cs-inspector>.cs-panel,.cs-inspector>.cs-help{display:none!important}.cs-inspector-launchers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.cs-inspector-launchers .cs-action{display:flex;align-items:center;gap:7px;min-height:42px;text-align:left;white-space:normal;line-height:1.2}.cs-inspector-launchers .cs-action i{width:16px;text-align:center;color:#b9adff}.cs-inspector-launchers .cs-action.is-active{border-color:#a99aff;background:linear-gradient(135deg,rgba(139,124,246,.27),rgba(56,189,248,.1));box-shadow:inset 2px 0 #a99aff}.cs-panel-slot{display:none!important}.cs-inspector-workspace{display:flex;flex-direction:column;min-height:0;overflow:hidden;border:1px solid rgba(255,255,255,.09);border-radius:13px;background:linear-gradient(160deg,#202a3a,#111824);box-shadow:0 10px 28px rgba(0,0,0,.2)}.cs-inspector-workspace .cs-inspector-headline{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 11px;border-bottom:1px solid var(--cs-line)}.cs-inspector-headline strong{font-size:11px}.cs-inspector-headline small{display:block;color:#91a0b5;font-size:8px;margin-top:3px}.cs-inspector-workspace .cs-floating-body{display:flex;flex:1;min-height:0;flex-direction:column;overflow:auto;overscroll-behavior:contain;padding:9px;gap:8px}.cs-inspector-workspace .cs-panel{display:grid!important;flex:1;align-content:start;min-height:100%;overflow:visible;margin:0;padding:10px;border:0;border-radius:0;background:transparent;box-shadow:none}.cs-inspector-workspace .cs-panel-title{position:sticky;top:-9px;z-index:2;padding:4px 0 8px;background:#1c2432}.cs-panel-intro{display:none;text-align:center;max-width:220px;gap:8px;color:#9daac0;font-size:10px;line-height:1.5}.cs-inspector-workspace.is-empty .cs-panel-intro{display:grid}.cs-scope-canvas{width:100%;height:auto;aspect-ratio:256/116;border:1px solid rgba(255,255,255,.09);border-radius:9px;background:#0b1018;display:block}.cs-scope-tabs{display:flex;gap:5px}.cs-scope-tabs .cs-action{flex:1}.cs-scope-stats{font-size:9px;color:#8fa0b6;line-height:1.5;font-variant-numeric:tabular-nums}.cs-quick-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.cs-quick-grid .cs-action{min-height:40px;text-align:left}.cs-quick-section{display:grid;gap:7px;padding:9px;border:1px solid rgba(255,255,255,.07);border-radius:10px;background:rgba(255,255,255,.025)}.cs-quick-section>strong{font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#98a7bb}",
    "@media(prefers-reduced-motion:reduce){.cs-tool,.cs-action,.cs-progress span,.cs-floating-panel{transition:none}}"
  ].join("");
  style.textContent += [
    ".cs-editor:not(.is-fullscreen){grid-template-columns:56px minmax(0,1fr) minmax(292px,320px)}",
    ".cs-grade-dock{position:relative;display:grid;gap:9px;padding:11px 14px 12px;border-top:1px solid rgba(255,255,255,.1);background:linear-gradient(180deg,#171d28 0%,#0c111a 100%);min-width:0;box-shadow:0 -12px 30px rgba(0,0,0,.2)}",
    ".cs-grade-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.cs-grade-head strong{display:block;font-size:10px;letter-spacing:.09em;text-transform:uppercase;color:#e2e8f0}.cs-grade-head small{display:block;margin-top:3px;font-size:8px;color:#8291a7;letter-spacing:.09em}.cs-grade-head-actions{display:flex;align-items:center;gap:7px}",
    ".cs-grade-primary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;padding:7px 9px;border:1px solid rgba(255,255,255,.07);border-radius:10px;background:rgba(7,11,17,.46)}.cs-grade-control{display:grid;gap:4px;min-width:0}.cs-grade-control label{display:flex;justify-content:space-between;gap:4px;color:#9eacc0;font-size:8px;text-transform:uppercase;letter-spacing:.06em}.cs-grade-control label b{color:#e2e8f0;font-size:9px;font-variant-numeric:tabular-nums}.cs-grade-control input{width:100%;min-width:0;accent-color:#a78bfa}",
    ".cs-grade-wheels{display:grid;grid-template-columns:repeat(4,minmax(120px,1fr));gap:10px;min-width:0}.cs-grade-wheel-card{display:grid;justify-items:center;align-content:start;gap:7px;min-width:0;padding:9px 8px;border:1px solid rgba(255,255,255,.075);border-radius:12px;background:linear-gradient(150deg,rgba(255,255,255,.045),rgba(4,8,14,.25));box-shadow:inset 0 1px rgba(255,255,255,.04),0 6px 18px rgba(0,0,0,.12)}.cs-grade-wheel-top{width:100%;display:flex;align-items:center;justify-content:space-between;gap:5px}.cs-grade-wheel-label{font-size:9px;font-weight:850;color:#e5eaf2;letter-spacing:.1em;text-transform:uppercase}.cs-wheel-reset{width:22px;height:22px;border:1px solid rgba(255,255,255,.1);border-radius:7px;background:#111722;color:#91a0b5;display:grid;place-items:center;cursor:pointer}.cs-wheel-reset:hover{color:#fff;border-color:#a78bfa}",
    ".cs-wheel-housing{width:clamp(94px,8vw,122px);height:clamp(94px,8vw,122px);padding:7px;border-radius:50%;background:linear-gradient(145deg,#566171 0%,#171e29 22%,#05080e 60%,#333d4c 100%);border:1px solid rgba(255,255,255,.21);box-shadow:0 7px 18px rgba(0,0,0,.38),inset 0 1px 2px rgba(255,255,255,.24),inset 0 -3px 7px rgba(0,0,0,.8)}",
    ".cs-color-wheel{position:relative;width:100%;height:100%;border-radius:50%;border:1px solid rgba(255,255,255,.34);background:radial-gradient(circle at 50% 50%,#111722 0%,#111722 37%,rgba(17,23,34,.96) 48%,rgba(17,23,34,.08) 69%,transparent 70%),conic-gradient(from -90deg,#fe4b50 0deg,#fa8a32 48deg,#e9d64c 92deg,#85d84e 138deg,#37d8a2 178deg,#38cae9 222deg,#4d86f2 267deg,#9961ee 310deg,#ec4cac 340deg,#fe4b50 360deg);box-shadow:inset 0 0 0 4px rgba(4,8,14,.88),inset 0 0 0 5px rgba(255,255,255,.1),0 0 0 1px rgba(0,0,0,.85);touch-action:none;cursor:crosshair;overflow:hidden}",
    ".cs-wheel-crosshair{position:absolute;z-index:1;pointer-events:none;background:rgba(220,231,244,.27);box-shadow:0 0 2px rgba(0,0,0,.7)}.cs-wheel-crosshair-x{left:9%;right:9%;top:50%;height:1px}.cs-wheel-crosshair-y{top:9%;bottom:9%;left:50%;width:1px}.cs-wheel-hub{position:absolute;z-index:2;left:50%;top:50%;width:22px;height:22px;margin:-11px;border-radius:50%;background:radial-gradient(circle at 36% 30%,#667487,#18202d 58%,#06090f 100%);border:1px solid rgba(255,255,255,.38);box-shadow:0 2px 7px rgba(0,0,0,.75),inset 0 1px rgba(255,255,255,.3);pointer-events:none}.cs-wheel-dot{position:absolute;z-index:3;left:50%;top:50%;width:11px;height:11px;margin:-5.5px;border:2px solid #fff;border-radius:50%;background:#111827;box-shadow:0 0 0 2px rgba(0,0,0,.65),0 0 10px rgba(255,255,255,.25);pointer-events:none}",
    ".cs-wheel-readouts{width:100%;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}.cs-wheel-readout{display:grid;justify-items:center;gap:3px;padding:4px 2px 3px;border:1px solid rgba(255,255,255,.07);border-radius:5px;background:#090e16}.cs-wheel-readout small{font-size:7px;line-height:1;color:#8e9caf;letter-spacing:.08em}.cs-wheel-readout b{font-size:8px;color:#dbe4f0;font-variant-numeric:tabular-nums}.cs-wheel-readout[data-channel=R]{box-shadow:inset 0 -2px #ed5b64}.cs-wheel-readout[data-channel=G]{box-shadow:inset 0 -2px #4fc58b}.cs-wheel-readout[data-channel=B]{box-shadow:inset 0 -2px #5795ee}.cs-wheel-readout[data-channel=Y]{box-shadow:inset 0 -2px #c5b46b}",
    ".cs-wheel-master{width:100%;display:grid;grid-template-columns:14px minmax(0,1fr) 30px;align-items:center;gap:6px}.cs-wheel-master>span{font-size:8px;color:#a2b0c3;font-weight:800}.cs-wheel-master input{width:100%;height:14px;min-width:0;appearance:none;background:transparent;cursor:ew-resize}.cs-wheel-master input::-webkit-slider-runnable-track{height:9px;border:1px solid rgba(255,255,255,.08);border-radius:99px;background:repeating-linear-gradient(90deg,#080c12 0 4px,#344050 4px 5px),linear-gradient(#0b111b,#0b111b)}.cs-wheel-master input::-moz-range-track{height:9px;border:1px solid rgba(255,255,255,.08);border-radius:99px;background:repeating-linear-gradient(90deg,#080c12 0 4px,#344050 4px 5px)}.cs-wheel-master input::-webkit-slider-thumb{appearance:none;width:10px;height:13px;margin-top:-3px;border:1px solid #d9e1ec;border-radius:3px;background:linear-gradient(180deg,#f5f7fb,#738196);box-shadow:0 1px 4px #000}.cs-wheel-master input::-moz-range-thumb{width:9px;height:12px;border:1px solid #d9e1ec;border-radius:3px;background:#9ca9ba}.cs-wheel-master b{font-size:8px;color:#dce5f1;text-align:right;font-variant-numeric:tabular-nums}",
    ".cs-grade-dock.is-collapsed{display:none!important}.cs-grade-restore{position:absolute;right:14px;bottom:12px;z-index:8;display:inline-flex;align-items:center;gap:8px;padding:9px 12px;border:1px solid rgba(167,139,250,.58);border-radius:10px;background:rgba(16,21,32,.95);color:#eeeaff;box-shadow:0 6px 22px rgba(0,0,0,.4);backdrop-filter:blur(12px);font-size:10px;font-weight:800;cursor:pointer}.cs-grade-restore:hover{background:#29233d}",
    ".cs-editor .cs-grade-dock[hidden],.cs-editor .cs-grade-restore[hidden]{display:none!important}",
    "@media(max-width:1080px){.cs-editor:not(.is-fullscreen){grid-template-columns:48px minmax(0,1fr) 270px}.cs-grade-wheels{grid-template-columns:repeat(4,minmax(100px,1fr))}.cs-wheel-housing{width:96px;height:96px}}",
    "@media(max-width:780px){.cs-editor:not(.is-fullscreen){grid-template-rows:minmax(0,1fr) 62px minmax(230px,34dvh)}.cs-inspector{max-height:34dvh;min-height:0}.cs-grade-primary{grid-template-columns:repeat(5,minmax(90px,1fr));overflow-x:auto}.cs-grade-wheels{grid-template-columns:repeat(4,minmax(82px,1fr));gap:5px;overflow-x:auto;padding-bottom:3px}.cs-grade-wheel-card{padding:6px 4px;gap:6px}.cs-wheel-housing{width:clamp(62px,17vw,84px);height:clamp(62px,17vw,84px);padding:5px}.cs-wheel-readouts{gap:2px}.cs-wheel-readout{padding:3px 1px}.cs-grade-head-actions .cs-action{font-size:8px;padding:5px 6px}.cs-inspector-launchers{grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}.cs-inspector-launchers .cs-action{display:grid;justify-items:center;gap:3px;padding:5px 2px;min-height:39px;font-size:8px;text-align:center}.cs-inspector-launchers .cs-action i{width:auto;font-size:12px}.cs-inspector-workspace .cs-floating-body{padding:6px}}",
    ".cs-tool-label{display:none;font-size:9px;font-weight:700;line-height:1;letter-spacing:.01em;white-space:nowrap}.cs-resource-actions{display:grid;grid-template-columns:1fr;gap:8px}.cs-resource-card .cs-action.is-ready{border-color:rgba(52,211,153,.55);background:linear-gradient(135deg,rgba(16,185,129,.22),rgba(15,23,42,.9))}.cs-resource-alerts{padding-top:8px;border-top:1px solid var(--cs-line);display:grid;gap:6px}.cs-text-templates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.cs-text-template-btn{display:grid;gap:2px;text-align:left;padding:8px 9px;border:1px solid rgba(255,255,255,.11);border-radius:9px;background:#121926;color:#edf2fa;cursor:pointer;min-height:42px}.cs-text-template-btn:hover,.cs-text-template-btn.is-active{border-color:#a78bfa;background:rgba(139,92,246,.18)}.cs-text-template-btn strong{font-size:11px;line-height:1.15}.cs-text-template-btn small{font-size:9px;color:#93a0b3}.cs-sheet-scrim{display:none;position:absolute;inset:0;z-index:35;background:rgba(3,7,14,.52);backdrop-filter:blur(2px)}html body .cs-editor select,html body .cs-editor .cs-field select,html body .cs-editor select.cs-project-files,html body .cs-editor .cs-field input[type=text],html body .cs-editor .cs-field input[type=number],html body .cs-editor .cs-field textarea{background-color:#111824!important;color:#f2f5fb!important;-webkit-text-fill-color:#f2f5fb!important;color-scheme:dark!important;border:1px solid rgba(255,255,255,.18)!important;border-radius:9px!important;box-shadow:none!important}html body .cs-editor select.cs-project-files{padding:6px 26px 6px 10px!important;font:600 12px/1.2 Inter,system-ui,sans-serif!important}html body .cs-editor .cs-field select{padding:8px 28px 8px 10px!important;font:600 13px/1.25 Inter,system-ui,sans-serif!important}",
    "@media(max-width:780px){.cs-editor,.cs-editor:not(.is-fullscreen),.cs-editor.is-fullscreen{width:100%!important;max-width:100vw!important;overflow:hidden!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr) auto auto!important;min-height:calc(100dvh - 104px)!important;height:calc(100dvh - 104px)!important;max-height:none!important;border-radius:16px}.cs-editor.is-fullscreen{width:100vw!important;height:100dvh!important;min-height:0!important;border-radius:0!important;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}.cs-main,.cs-editor.is-fullscreen .cs-main{grid-column:1!important;grid-row:1!important;width:100%!important;max-width:100%!important;min-width:0!important;min-height:0!important;height:auto!important;overflow:hidden!important;grid-template-rows:auto minmax(0,1fr) auto 32px!important}.cs-main .cs-topbar,.cs-editor.is-fullscreen .cs-main .cs-topbar{width:100%!important;max-width:100%!important;min-width:0!important;display:flex!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:flex-start!important;gap:8px!important;padding:7px 10px!important;min-height:56px!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none;-webkit-overflow-scrolling:touch}.cs-main .cs-topbar::-webkit-scrollbar{display:none}.cs-brand{flex:0 0 auto!important;gap:7px!important;align-items:center!important}.cs-brand-mark{width:28px;height:28px;font-size:12px;flex:0 0 28px}.cs-doc-name{display:none!important}.cs-project-files{flex:0 0 auto!important;width:auto!important;max-width:132px!important;min-width:104px!important;height:38px!important}.cs-main .cs-top-actions,.cs-editor.is-fullscreen .cs-main .cs-top-actions{flex:0 0 auto!important;width:auto!important;display:flex!important;flex-wrap:nowrap!important;align-items:center!important;overflow:visible!important;gap:6px!important;padding:0 2px 0 0!important}.cs-main .cs-top-actions .cs-action,.cs-editor.is-fullscreen .cs-main .cs-top-actions .cs-action{flex:0 0 auto!important;position:relative!important;margin:0!important}.cs-main .cs-top-actions .cs-long,.cs-editor.is-fullscreen .cs-main .cs-top-actions .cs-long{display:none!important}.cs-action,.cs-icon-action{min-height:40px;min-width:40px;padding:0 12px;font-size:11px;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}.cs-icon-action{width:40px!important;padding:0!important}.cs-stage,.cs-editor.is-fullscreen .cs-stage{width:100%!important;max-width:100%!important;min-width:0!important;min-height:220px!important;padding:12px 14px 60px!important;box-sizing:border-box!important;overflow:auto!important;align-items:center;justify-content:center}.cs-empty{width:100%!important;max-width:340px!important;padding:20px 14px!important;margin:auto!important}.cs-statusbar{width:100%!important;max-width:100%!important;min-width:0!important;overflow:hidden!important;padding:0 10px!important;font-size:10px!important;gap:8px!important;min-height:32px!important;align-items:center!important}.cs-statusbar [data-cs-status]{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cs-statusbar [data-cs-dimensions]{display:none}.cs-zoom-controls{flex:0 0 auto;gap:4px!important}.cs-zoom-controls .cs-action{min-height:24px!important;min-width:26px!important;padding:0 6px!important;font-size:11px!important}.cs-toolbar,.cs-editor.is-fullscreen .cs-toolbar{grid-column:1!important;grid-row:2!important;width:100%!important;max-width:100%!important;min-width:0!important;display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:flex-start!important;gap:6px!important;padding:6px 8px!important;overflow-x:auto!important;overflow-y:hidden!important;border-right:0!important;border-top:1px solid var(--cs-line)!important;background:#101622;scrollbar-width:none;-webkit-overflow-scrolling:touch}.cs-toolbar::-webkit-scrollbar{display:none}.cs-tool{flex:0 0 auto!important;width:auto!important;min-width:54px!important;height:48px!important;padding:4px 9px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:4px!important;border-radius:12px!important}.cs-tool i{font-size:15px!important}.cs-tool-label{display:block}.cs-tool-sep{width:1px!important;height:28px!important;margin:0 2px!important;flex:0 0 1px!important}.cs-inspector,.cs-editor.is-fullscreen .cs-inspector{grid-column:1!important;grid-row:3!important;width:100%!important;max-width:100%!important;min-width:0!important;display:block!important;max-height:none!important;min-height:0!important;padding:6px 8px max(8px,env(safe-area-inset-bottom))!important;border-left:0!important;border-top:1px solid var(--cs-line)!important;background:#141b28!important;overflow:visible!important}.cs-inspector-head{display:none!important}.cs-inspector-launchers{width:100%!important;max-width:100%!important;min-width:0!important;display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;gap:6px!important;padding:0!important;scrollbar-width:none;-webkit-overflow-scrolling:touch}.cs-inspector-launchers::-webkit-scrollbar{display:none}.cs-inspector-launchers .cs-action{flex:0 0 auto!important;display:inline-flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;gap:6px!important;min-height:44px!important;padding:0 13px!important;border-radius:12px!important;font-size:12px!important;white-space:nowrap!important;text-align:center!important}.cs-inspector-launchers .cs-action i{width:auto!important;font-size:13px!important;margin:0!important}.cs-inspector-workspace{display:none!important}.cs-inspector-workspace:not(.is-empty){display:flex!important;position:absolute!important;left:0!important;right:0!important;bottom:0!important;z-index:40!important;max-height:62dvh!important;border-radius:18px 18px 0 0!important;border:1px solid rgba(196,181,253,.28)!important;border-bottom:0!important;background:#141b28!important;box-shadow:0 -18px 50px rgba(0,0,0,.68)!important;padding-bottom:env(safe-area-inset-bottom)!important}.cs-inspector-workspace:not(.is-empty)::before{content:\"\";width:38px;height:4px;border-radius:99px;background:rgba(255,255,255,.22);margin:8px auto 0;flex:0 0 4px}.cs-inspector-workspace .cs-inspector-headline{padding:8px 12px 10px!important}.cs-inspector-workspace .cs-inspector-headline strong{font-size:14px!important}.cs-inspector-workspace .cs-inspector-headline small{font-size:10px!important}.cs-inspector-workspace .cs-floating-body{padding:10px 12px 16px!important}.cs-inspector-workspace .cs-panel{min-height:0!important;padding:0!important;gap:12px!important}.cs-inspector-workspace .cs-panel-title{position:static!important;background:transparent!important;padding:0!important;font-size:12px!important}.cs-sheet-scrim.is-open{display:block}.cs-field input[type=text],.cs-field textarea,.cs-field select{min-height:44px;font-size:14px;padding:10px}.cs-field input[type=range]{height:28px}.cs-grade-restore{right:10px!important;bottom:10px!important;min-height:42px;padding:0 13px;font-size:12px;border-radius:999px;max-width:calc(100% - 20px)}.cs-grade-dock{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;max-height:48dvh;overflow-y:auto!important;overflow-x:hidden!important;padding:10px 10px 12px!important}.cs-grade-head{flex-wrap:wrap!important;gap:8px!important}.cs-grade-head-actions{flex-wrap:wrap;gap:6px}.cs-grade-head-actions .cs-action{min-height:36px;padding:0 10px;font-size:11px!important}.cs-grade-primary{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important;overflow:visible!important}.cs-grade-wheels{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important;overflow:visible!important}.cs-wheel-housing{width:min(118px,32vw)!important;height:min(118px,32vw)!important}.cs-grade-preset{min-height:36px;padding:6px 12px;font-size:11px}.cs-resource-card .cs-action{min-height:46px;font-size:13px}.cs-selection-popover,.cs-crop-popover{z-index:42;bottom:8px;width:calc(100% - 14px);max-height:58dvh}}"
  ].join("");
  style.textContent += [
    /* Photoshop Pro Dark-Violet Studio Override (Final Cascade Layer: Desktop + Mobile) */
    ".cs-editor{--cs-bg:#11121a;--cs-panel:#161822;--cs-panel-2:#1e212e;--cs-line:rgba(255,255,255,.075);--cs-text:#f1f3f9;--cs-muted:#949cb0;--cs-accent:#8b5cf6;background:var(--cs-bg)!important;border:1px solid rgba(139,92,246,.22)!important;border-radius:16px!important;box-shadow:0 24px 64px rgba(0,0,0,.48),0 0 0 1px rgba(255,255,255,.03) inset!important}",
    ".cs-editor:not(.is-fullscreen){grid-template-columns:52px minmax(0,1fr) 304px!important;min-height:680px!important;height:min(900px,calc(100dvh - 126px))!important;max-height:960px!important}",
    ".cs-editor.is-fullscreen{grid-template-columns:52px minmax(0,1fr) 316px!important;background:#0c0d14!important}",
    ".cs-toolbar{background:#13151e!important;border-right:1px solid var(--cs-line)!important;padding:10px 6px!important;gap:5px!important;scrollbar-width:none!important}",
    ".cs-toolbar::-webkit-scrollbar{display:none!important}",
    ".cs-tool{width:38px!important;height:38px!important;border-radius:9px!important;color:#8e96ac!important;border:1px solid transparent!important}",
    ".cs-tool:hover{background:rgba(255,255,255,.06)!important;color:#f5f3ff!important}",
    ".cs-tool.is-active{background:rgba(139,92,246,.22)!important;border-color:rgba(139,92,246,.68)!important;color:#fff!important;box-shadow:0 0 0 1px rgba(139,92,246,.2),0 0 16px rgba(139,92,246,.26)!important}",
    ".cs-tool i{font-size:14px!important}",
    ".cs-tool-sep{width:24px!important;background:rgba(255,255,255,.09)!important;margin:4px 0!important}",
    ".cs-main{background:#0c0d14!important;grid-template-rows:48px minmax(0,1fr) auto 28px!important}",
    ".cs-editor.is-fullscreen .cs-main{grid-template-rows:48px minmax(0,1fr) auto 28px!important}",
    ".cs-main .cs-topbar,.cs-editor.is-fullscreen .cs-main .cs-topbar{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:flex-start!important;gap:8px!important;height:48px!important;min-height:48px!important;padding:0 12px!important;background:#161822!important;border-bottom:1px solid var(--cs-line)!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none!important}",
    ".cs-main .cs-topbar::-webkit-scrollbar{display:none!important}",
    ".cs-brand{flex:0 0 auto!important;display:flex!important;gap:7px!important;align-items:center!important;width:auto!important;min-width:0!important}",
    ".cs-brand-mark{width:24px!important;height:24px!important;flex:0 0 24px!important;border-radius:7px!important;font-size:11px!important;background:linear-gradient(135deg,#7c3aed,#a78bfa)!important;color:#fff!important;box-shadow:0 0 12px rgba(139,92,246,.35)}",
    ".cs-doc-name{flex:0 0 auto!important;font-size:11px!important;font-weight:700!important;max-width:98px!important;padding:4px 8px!important;border-radius:6px!important;background:rgba(255,255,255,.045)!important;border:1px solid rgba(255,255,255,.08)!important;color:#eef0f8!important}",
    "html body .cs-editor select.cs-project-files{flex:0 0 auto!important;width:104px!important;max-width:104px!important;min-width:82px!important;height:30px!important;padding:0 20px 0 8px!important;font:600 11px/1 Inter,system-ui,sans-serif!important;background-color:#10121a!important;border-color:rgba(255,255,255,.11)!important;border-radius:7px!important}",
    ".cs-main .cs-top-actions,.cs-editor.is-fullscreen .cs-main .cs-top-actions{flex:0 0 auto!important;margin-left:auto!important;width:auto!important;max-width:none!important;display:flex!important;flex-wrap:nowrap!important;align-items:center!important;justify-content:flex-start!important;gap:4px!important;overflow:visible!important;padding:0!important}",
    ".cs-main .cs-top-actions .cs-action,.cs-editor.is-fullscreen .cs-main .cs-top-actions .cs-action{flex:0 0 auto!important;height:30px!important;min-height:30px!important;padding:0 8px!important;border-radius:7px!important;font-size:11px!important;font-weight:650!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:4px!important;background:#202330!important;border:1px solid rgba(255,255,255,.09)!important;color:#e5e8f4!important;white-space:nowrap!important}",
    ".cs-main .cs-top-actions .cs-action:hover{background:#292d3e!important;border-color:rgba(139,92,246,.55)!important;color:#fff!important}",
    ".cs-main .cs-top-actions .cs-icon-action{width:30px!important;min-width:30px!important;padding:0!important}",
    ".cs-main .cs-top-actions [data-cs-fullscreen]{width:30px!important;min-width:30px!important;padding:0!important;background:#202330!important;border-color:rgba(255,255,255,.1)!important;color:#d6daeb!important}",
    ".cs-main .cs-top-actions [data-cs-download]{background:rgba(139,92,246,.14)!important;border-color:rgba(139,92,246,.42)!important;color:#e9dfff!important;animation:none!important}",
    ".cs-main .cs-top-actions [data-cs-download]:hover{background:rgba(139,92,246,.28)!important;border-color:#a78bfa!important}",
    ".cs-main .cs-top-actions [data-cs-save]{background:linear-gradient(135deg,#7c3aed,#8b5cf6)!important;border-color:#9b72fb!important;color:#fff!important;box-shadow:0 2px 12px rgba(124,58,237,.35)!important}",
    ".cs-main .cs-top-actions [data-cs-save]:hover{filter:brightness(1.08)}",
    ".cs-main .cs-top-actions .cs-long{display:inline-flex!important}",
    ".cs-main .cs-top-actions [data-cs-scroll-models]{display:none!important}",
    "@media(max-width:1480px){.cs-doc-name{display:none!important}.cs-main .cs-top-actions .cs-action{padding:0 7px!important;font-size:10.5px!important}}",
    "@media(max-width:1180px){.cs-main .cs-top-actions [data-cs-replace]{display:none!important}}",
    /* Canvas stage with subtle Photoshop-style top & left ruler ticks */
    ".cs-stage{position:relative!important;background-color:#0b0c12!important;background-image:radial-gradient(rgba(255,255,255,.04) 1px,transparent 1px)!important;background-size:24px 24px!important;padding:34px 28px 36px 34px!important;scrollbar-width:none!important}",
    ".cs-stage::-webkit-scrollbar{display:none!important}",
    ".cs-stage::before{content:\"\";position:absolute;top:0;left:18px;right:0;height:18px;background-color:#13151f;background-image:repeating-linear-gradient(90deg,rgba(255,255,255,.28) 0 1px,transparent 1px 40px),repeating-linear-gradient(90deg,rgba(255,255,255,.11) 0 1px,transparent 1px 8px);background-size:100% 10px,100% 5px;background-repeat:repeat-x;background-position:left bottom;border-bottom:1px solid rgba(255,255,255,.08);pointer-events:none;z-index:2;opacity:.92}",
    ".cs-stage::after{content:\"\";position:absolute;top:18px;left:0;bottom:0;width:18px;background-color:#13151f;background-image:repeating-linear-gradient(180deg,rgba(255,255,255,.28) 0 1px,transparent 1px 40px),repeating-linear-gradient(180deg,rgba(255,255,255,.11) 0 1px,transparent 1px 8px);background-size:10px 100%,5px 100%;background-repeat:repeat-y;background-position:right top;border-right:1px solid rgba(255,255,255,.08);pointer-events:none;z-index:2;opacity:.92}",
    ".cs-empty{padding:28px 26px!important;border-radius:16px!important;background:rgba(22,24,34,.78)!important;border:1px solid rgba(255,255,255,.07)!important;box-shadow:0 20px 50px rgba(0,0,0,.38)!important;backdrop-filter:blur(10px)}",
    ".cs-empty-icon{background:rgba(139,92,246,.16)!important;color:#b89eff!important;border:1px solid rgba(139,92,246,.3)!important}",
    ".cs-empty .cs-action.primary{background:linear-gradient(135deg,#7c3aed,#8b5cf6)!important;border-color:#9b72fb!important;color:#fff!important;padding:9px 18px!important;border-radius:9px!important;box-shadow:0 4px 18px rgba(124,58,237,.38)}",
    /* Crisp bottom statusbar + collapsed Color Wheels pill */
    ".cs-statusbar{background:#13151f!important;border-top:1px solid var(--cs-line)!important;color:#8e96ac!important;font-size:10px!important;padding:0 12px!important;height:28px!important;min-height:28px!important;font-variant-numeric:tabular-nums}",
    ".cs-grade-restore{right:16px!important;bottom:14px!important;padding:7px 12px!important;border-radius:999px!important;background:rgba(22,24,34,.9)!important;border:1px solid rgba(139,92,246,.52)!important;color:#ede9fe!important;font-size:11px!important;font-weight:700!important;box-shadow:0 8px 26px rgba(0,0,0,.45),0 0 18px rgba(139,92,246,.18)!important}",
    ".cs-grade-restore:hover{background:rgba(124,58,237,.28)!important;border-color:#a78bfa!important}",
    ".cs-grade-dock{background:linear-gradient(180deg,#161822 0%,#0f1118 100%)!important;border-top:1px solid rgba(139,92,246,.22)!important;padding:10px 14px 12px!important}",
    ".cs-grade-presets{scrollbar-width:none!important}.cs-grade-presets::-webkit-scrollbar{display:none!important}",
    /* Right Photoshop-style inspector with compact 3-col tab strip */
    ".cs-inspector{background:#151722!important;border-left:1px solid var(--cs-line)!important;padding:10px!important;gap:9px!important;grid-template-rows:auto auto minmax(0,1fr)!important}",
    ".cs-inspector-head{padding:2px 2px 4px!important;border-bottom:1px solid rgba(255,255,255,.06)}",
    ".cs-inspector-head strong{font-size:11px!important;letter-spacing:.03em;text-transform:uppercase;color:#cfd4e6!important}",
    ".cs-chip{background:rgba(139,92,246,.16)!important;border-color:rgba(139,92,246,.38)!important;color:#d8c8ff!important;font-weight:700!important;padding:3px 7px!important}",
    ".cs-inspector-launchers{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:4px!important;scrollbar-width:none!important}",
    ".cs-inspector-launchers::-webkit-scrollbar{display:none!important}",
    ".cs-inspector-launchers .cs-action{min-height:30px!important;padding:4px 6px!important;border-radius:7px!important;font-size:10px!important;font-weight:600!important;gap:5px!important;background:#1b1e2b!important;border:1px solid rgba(255,255,255,.07)!important;color:#aab2c7!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;line-height:1.1!important}",
    ".cs-inspector-launchers .cs-action:hover{background:#232738!important;color:#eef0f8!important;border-color:rgba(139,92,246,.4)!important}",
    ".cs-inspector-launchers .cs-action i{width:12px!important;font-size:10px!important;color:#9d8cff!important;flex:0 0 auto}",
    ".cs-inspector-launchers .cs-action.is-active{background:rgba(139,92,246,.22)!important;border-color:rgba(139,92,246,.7)!important;color:#fff!important;box-shadow:inset 0 -2px 0 #a78bfa,0 0 12px rgba(139,92,246,.18)!important}",
    ".cs-inspector-workspace{background:#12141d!important;border:1px solid rgba(255,255,255,.08)!important;border-radius:11px!important;box-shadow:none!important}",
    ".cs-inspector-workspace .cs-inspector-headline{background:#181b27!important;padding:9px 11px!important;border-bottom:1px solid rgba(255,255,255,.07)!important}",
    ".cs-inspector-workspace .cs-floating-body{padding:10px!important;scrollbar-width:none!important}",
    ".cs-inspector-workspace .cs-floating-body::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}",
    ".cs-editor.is-fullscreen .cs-inspector-workspace .cs-floating-body{scrollbar-width:thin!important;scrollbar-color:rgba(139,92,246,.4) transparent!important}",
    ".cs-editor.is-fullscreen .cs-inspector-workspace .cs-floating-body::-webkit-scrollbar{display:block!important;width:5px!important}",
    ".cs-editor.is-fullscreen .cs-inspector-workspace .cs-floating-body::-webkit-scrollbar-thumb{background:rgba(139,92,246,.42)!important;border-radius:999px!important}",
    ".cs-inspector-workspace .cs-panel{padding:2px!important;gap:9px!important}",
    ".cs-inspector-workspace .cs-panel-title{background:#12141d!important;padding:2px 0 6px!important;top:-10px!important;border-bottom:1px solid rgba(255,255,255,.05);margin-bottom:2px}",
    ".cs-inspector-workspace .cs-panel .cs-action.primary{background:linear-gradient(135deg,#7c3aed,#8b5cf6)!important;border-color:#9b72fb!important;color:#fff!important}",
    ".cs-inspector-workspace .cs-field input[type=range]{accent-color:#8b5cf6!important}",
    ".cs-inspector-workspace .cs-layer.active{background:rgba(139,92,246,.18)!important;border-color:rgba(139,92,246,.65)!important}",
    ".cs-inspector-workspace.is-empty .cs-floating-body{display:grid!important;place-items:center!important}",
    /* Mobile studio layout: wide canvas, clean non-overlapping topbar, 48px bottom tool rail & 44px inspector pills clearing bottom nav */
    "@media(max-width:780px){.cs-editor,.cs-editor:not(.is-fullscreen){grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr) auto auto!important;min-height:540px!important;height:calc(100dvh - 198px)!important;border-radius:14px!important}.cs-editor.is-fullscreen{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr) auto auto!important;min-height:100dvh!important;height:100dvh!important;border-radius:0!important}.cs-main,.cs-editor.is-fullscreen .cs-main{grid-template-rows:48px minmax(0,1fr) auto 28px!important}.cs-main .cs-topbar,.cs-editor.is-fullscreen .cs-main .cs-topbar{height:48px!important;min-height:48px!important;padding:0 6px!important;gap:4px!important;justify-content:flex-start!important;overflow-x:auto!important;overflow-y:hidden!important}.cs-brand{display:none!important}html body .cs-editor select.cs-project-files{flex:0 0 auto!important;width:78px!important;max-width:78px!important;min-width:72px!important;height:34px!important;padding:0 16px 0 6px!important;font-size:10.5px!important}.cs-main .cs-top-actions,.cs-editor.is-fullscreen .cs-main .cs-top-actions{flex:0 0 auto!important;margin-left:auto!important;width:auto!important;max-width:none!important;justify-content:flex-start!important;gap:4px!important;padding:0!important}.cs-main .cs-top-actions .cs-action,.cs-editor.is-fullscreen .cs-main .cs-top-actions .cs-action{height:34px!important;min-height:34px!important;min-width:32px!important;padding:0 7px!important;font-size:10.5px!important;border-radius:8px!important}.cs-main .cs-top-actions .cs-long,.cs-editor.is-fullscreen .cs-main .cs-top-actions .cs-long{display:none!important}.cs-main .cs-top-actions [data-cs-remove],.cs-main .cs-top-actions [data-cs-replace],.cs-main .cs-top-actions [data-cs-new-text],.cs-main .cs-top-actions [data-cs-add-sticker]{display:none!important}.cs-main .cs-top-actions .cs-icon-action,.cs-main .cs-top-actions [data-cs-fullscreen]{width:32px!important;min-width:32px!important;padding:0!important}.cs-stage,.cs-editor.is-fullscreen .cs-stage{padding:10px 10px 52px!important;min-height:190px!important}.cs-stage::before,.cs-stage::after{display:none!important}.cs-empty{padding:16px 14px!important;max-width:290px!important}.cs-empty h3{font-size:15px!important;margin-bottom:5px!important}.cs-empty p{font-size:11px!important;margin-bottom:12px!important}.cs-empty-icon{width:48px!important;height:48px!important;margin-bottom:10px!important;font-size:19px!important}.cs-toolbar,.cs-editor.is-fullscreen .cs-toolbar{background:#12141e!important;padding:6px 8px!important;gap:6px!important;border-top:1px solid var(--cs-line)!important;border-right:0!important}.cs-editor .cs-toolbar .cs-tool,.cs-editor.is-fullscreen .cs-toolbar .cs-tool{flex:0 0 auto!important;width:auto!important;min-width:52px!important;height:48px!important;min-height:48px!important;padding:5px 9px!important;border-radius:10px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:4px!important}.cs-tool-label{display:block!important}.cs-inspector,.cs-editor.is-fullscreen .cs-inspector{padding:6px 8px max(8px,env(safe-area-inset-bottom))!important;background:#151722!important;border-top:1px solid var(--cs-line)!important;border-left:0!important}.cs-inspector-launchers{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;gap:6px!important}.cs-inspector .cs-inspector-launchers .cs-action{flex:0 0 auto!important;height:44px!important;min-height:44px!important;padding:0 13px!important;border-radius:10px!important;font-size:12px!important}.cs-inspector-launchers .cs-action.is-active{box-shadow:0 0 12px rgba(139,92,246,.24)!important}.cs-inspector-workspace:not(.is-empty){background:#151722!important;border-color:rgba(139,92,246,.38)!important;max-height:64dvh!important}.cs-grade-restore{right:10px!important;bottom:10px!important;min-height:40px!important;padding:0 13px!important;font-size:11px!important}.cs-statusbar{height:28px!important;min-height:28px!important}}"
  ].join("");

  host.innerHTML = '<section class="cs-editor" aria-label="Creative Suite image editor">' +
    '<nav class="cs-toolbar" aria-label="Image editing tools">' +
      '<button type="button" class="cs-tool is-active" data-cs-tool="move" title="Move / view (V)"><i class="fa-solid fa-arrow-pointer"></i><span class="cs-tool-label">Move</span></button>' +
      '<button type="button" class="cs-tool" data-cs-tool="brush" title="Brush mask (B)"><i class="fa-solid fa-paintbrush"></i><span class="cs-tool-label">Brush</span></button>' +
      '<button type="button" class="cs-tool" data-cs-tool="color" title="Color grade brush (C)"><i class="fa-solid fa-palette"></i><span class="cs-tool-label">Color</span></button>' +
      '<button type="button" class="cs-tool" data-cs-tool="rect" title="Rectangular selection (M)"><i class="fa-regular fa-square"></i><span class="cs-tool-label">Rect</span></button>' +
      '<button type="button" class="cs-tool" data-cs-tool="lasso" title="Freehand lasso (L)"><i class="fa-solid fa-draw-polygon"></i><span class="cs-tool-label">Lasso</span></button>' +
      '<button type="button" class="cs-tool" data-cs-tool="text" title="Text selection / replacement (T)"><i class="fa-solid fa-font"></i><span class="cs-tool-label">Text</span></button>' +
      '<button type="button" class="cs-tool" data-cs-tool="erase" title="Erase mask (E)"><i class="fa-solid fa-eraser"></i><span class="cs-tool-label">Erase</span></button>' +
      '<span class="cs-tool-sep"></span>' +
      '<button type="button" class="cs-tool" data-cs-crop title="Crop to selection"><i class="fa-solid fa-crop-simple"></i><span class="cs-tool-label">Crop</span></button>' +
      '<button type="button" class="cs-tool" data-cs-brush-studio title="Open Brush Studio"><i class="fa-solid fa-wand-sparkles"></i><span class="cs-tool-label">Pens</span></button>' +
    '</nav>' +
    '<main class="cs-main">' +
      '<header class="cs-topbar">' +
        '<div class="cs-brand"><span class="cs-brand-mark">S</span><div class="cs-doc-name" data-cs-name>Untitled image</div></div>' +
        '<div class="cs-top-actions">' +
          '<button type="button" class="cs-action cs-icon-action" data-cs-undo title="Undo"><i class="fa-solid fa-rotate-left"></i></button>' +
          '<button type="button" class="cs-action cs-icon-action" data-cs-redo title="Redo"><i class="fa-solid fa-rotate-right"></i></button>' +
          '<button type="button" class="cs-action cs-long" data-cs-import><i class="fa-solid fa-folder-open"></i> Open</button>' +
          '<button type="button" class="cs-action cs-long" data-cs-remove><i class="fa-solid fa-wand-magic-sparkles"></i> Remove object</button>' +
          '<button type="button" class="cs-action cs-long" data-cs-replace><i class="fa-solid fa-i-cursor"></i> Replace text</button>' +
          '<button type="button" class="cs-action" data-cs-new-text><i class="fa-solid fa-font"></i> Add text</button>' +
          '<button type="button" class="cs-action" data-cs-add-sticker><i class="fa-regular fa-note-sticky"></i> Sticker</button>' +
          '<button type="button" class="cs-action cs-long" data-cs-scroll-models><i class="fa-solid fa-boxes-stacked"></i> Resources</button>' +
          '<button type="button" class="cs-action primary" data-cs-fullscreen title="Enter full screen"><i class="fa-solid fa-expand"></i></button>' +
          '<button type="button" class="cs-action sp-iri-btn" data-cs-download title="Export and download to device"><i class="fa-solid fa-download"></i> Export</button>' +
          '<button type="button" class="cs-action primary" data-cs-save><i class="fa-solid fa-floppy-disk"></i> Save project</button>' +
        '</div>' +
        '<input type="file" accept="image/*,.psd,.psb,.heic,.heif,.tif,.tiff,.bmp,.webp,.avif" data-cs-file hidden>' +
        '<input type="file" accept="image/*" data-cs-sticker-file hidden>' +
        '<input type="file" accept="image/*" data-cs-replacement-file hidden>' +
      '</header>' +
      '<div class="cs-stage">' +
        '<div class="cs-empty" data-cs-empty><div class="cs-empty-icon"><i class="fa-regular fa-image"></i></div><h3>Start editing an image</h3><p>Open an image from this project or import one from your device. Your image stays in local project storage while you edit.</p><button type="button" class="cs-action primary" data-cs-open-empty><i class="fa-solid fa-plus"></i> Open image</button></div>' +
        '<div class="cs-canvas-host" data-cs-canvas-host><canvas data-cs-view></canvas><canvas data-cs-overlay></canvas></div>' +
        '<div class="cs-selection-popover hidden" data-cs-selection-popover role="dialog" aria-label="Selection actions">' +
          '<div class="cs-selection-head"><strong data-cs-selection-title>Selection ready</strong><button type="button" class="cs-action cs-icon-action" data-cs-selection-close aria-label="Close selection actions"><i class="fa-solid fa-xmark"></i></button></div>' +
          '<div class="cs-selection-status" data-cs-selection-status>Choose an action or find the object edges inside your mask.</div>' +
          '<div class="cs-suggestions" data-cs-suggestions></div>' +
          '<div class="cs-selection-actions"><button type="button" class="cs-action" data-cs-action-detect><i class="fa-solid fa-wand-magic-sparkles"></i> Find object</button><button type="button" class="cs-action primary" data-cs-action-remove><i class="fa-solid fa-eraser"></i> Remove</button><button type="button" class="cs-action" data-cs-action-replace><i class="fa-solid fa-repeat"></i> Replace</button><button type="button" class="cs-action" data-cs-action-duplicate><i class="fa-regular fa-copy"></i> Duplicate</button><button type="button" class="cs-action is-danger hidden" data-cs-action-delete-element><i class="fa-solid fa-trash"></i> Delete selected element</button></div>' +
        '</div>' +
        '<div class="cs-crop-popover hidden" data-cs-crop-popover role="dialog" aria-label="Crop presets">' +
          '<div class="cs-crop-head"><div><strong>Crop framing</strong><small data-cs-crop-summary>16:9 · YouTube video · 1280 × 720 framing</small></div><button type="button" class="cs-action cs-icon-action" data-cs-crop-cancel aria-label="Cancel crop"><i class="fa-solid fa-xmark"></i></button></div>' +
          '<div class="cs-crop-presets">' +
            '<button type="button" class="cs-crop-preset is-active" data-cs-crop-ratio="16:9"><b>16:9</b><small>YouTube · 1280×720</small></button>' +
            '<button type="button" class="cs-crop-preset" data-cs-crop-ratio="9:16"><b>9:16</b><small>Shorts / Reels · 1080×1920</small></button>' +
            '<button type="button" class="cs-crop-preset" data-cs-crop-ratio="1:1"><b>1:1</b><small>Square · 1080×1080</small></button>' +
            '<button type="button" class="cs-crop-preset" data-cs-crop-ratio="4:5"><b>4:5</b><small>Portrait · 1080×1350</small></button>' +
            '<button type="button" class="cs-crop-preset" data-cs-crop-ratio="3:2"><b>3:2</b><small>Photo · 1800×1200</small></button>' +
            '<button type="button" class="cs-crop-preset" data-cs-crop-custom><b>Custom</b><small>Draw your own frame</small></button>' +
          '</div>' +
          '<div class="cs-crop-foot"><span data-cs-crop-help>Drag inside the image to resize your crop frame.</span><button type="button" class="cs-action primary" data-cs-crop-change><i class="fa-solid fa-check"></i> Change</button></div>' +
        '</div>' +
      '</div>' +
      '<footer class="cs-statusbar"><span data-cs-status>Ready · local editing</span><span data-cs-dimensions>—</span><span data-cs-zoom>Fit</span></footer>' +
    '</main>' +
    '<aside class="cs-inspector">' +
      '<div class="cs-inspector-head"><strong>Properties &amp; layers</strong><span class="cs-chip" data-cs-mode>MOVE</span></div>' +
      '<div class="cs-panel cs-resource-card" data-cs-ai-resources>' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-boxes-stacked"></i> Creative Suite resources</span><small>TWO ONE-TAP PACKS</small></div>' +
        '<div class="cs-resource-actions" role="group" aria-label="Resource installs">' +
          '<button type="button" class="cs-action primary" data-cs-download-models><i class="fa-solid fa-microchip"></i> <span data-cs-model-label>AI Models</span></button>' +
          '<div class="cs-note">Prepares the four optional AI models and runtimes in this browser for local background removal, object selection and AI Fill.</div>' +
          '<button type="button" class="cs-action" data-cs-install-tool-resources><i class="fa-solid fa-box-archive"></i> <span data-cs-tool-resources-label>Tool Resources</span></button>' +
          '<div class="cs-note">Integrates LUTs, brush presets, SVG tips and typography templates directly into this project and editor. No ZIP download or manual extraction.</div>' +
        '</div>' +
        '<div class="cs-resource-status" data-cs-resource-status>AI models cache in your browser. Tool Resources install directly into this project’s Files.</div>' +
        '<div class="cs-resource-alerts">' +
          '<button type="button" class="cs-action" data-cs-device-alerts><i class="fa-regular fa-bell"></i> Enable device alerts</button>' +
        '</div>' +
      '</div>' +
      '<div class="cs-panel">' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-wand-magic-sparkles"></i> AI tools</span><small>ON DEVICE</small></div>' +
        '<button type="button" class="cs-action primary" data-cs-bg-remove><i class="fa-solid fa-user-astronaut"></i> Remove background · Auto</button>' +
        '<div class="cs-note">Auto uses the HD BiRefNet model when enabled on a WebGPU device, otherwise it falls back to the smaller portrait matting model.</div>' +
        '<div class="cs-progress hidden" data-cs-ai-progress><span></span></div>' +
        '<div class="cs-note" data-cs-ai-note>MODNet portrait fallback is optional (~26 MB). BiRefNet Lite HD is the stronger general foreground model (~94 MB) and requires WebGPU. No image upload to a server.</div>' +
        '<div class="cs-two cs-fill-methods"><button type="button" class="cs-action primary" data-cs-inpaint-method="lama">AI Fill · LaMa</button><button type="button" class="cs-action" data-cs-inpaint-method="telea">Smooth fill</button><button type="button" class="cs-action" data-cs-inpaint-method="ns">Edge fill</button></div>' +
        '<div class="cs-note">AI Fill uses the optional LaMa model (~37 MB) plus ONNX Runtime. Download it here first; it runs locally using WebGPU when supported, otherwise WASM. OpenCV remains available as a smaller fallback.</div>' +
        '<div class="cs-note">For complex objects and larger selections, LaMa can reconstruct missing regions more naturally than simple pixel-neighbour filling. Results still depend on the surrounding image and may need cleanup.</div>' +
      '</div>' +
      '<div class="cs-panel">' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-sliders"></i> Color grading</span><button type="button" class="cs-action" data-cs-reset-adjust>Reset</button></div>' +
        '<div class="cs-field"><label>Exposure / brightness <b data-cs-value="brightness">100%</b></label><input type="range" min="50" max="160" value="' + currentAdjustments.brightness + '" data-cs-adjust="brightness"></div>' +
        '<div class="cs-field"><label>Contrast <b data-cs-value="contrast">100%</b></label><input type="range" min="50" max="160" value="' + currentAdjustments.contrast + '" data-cs-adjust="contrast"></div>' +
        '<div class="cs-field"><label>Saturation <b data-cs-value="saturation">100%</b></label><input type="range" min="0" max="200" value="' + currentAdjustments.saturation + '" data-cs-adjust="saturation"></div>' +
        '<div class="cs-field"><label>Warmth <b data-cs-value="warmth">0</b></label><input type="range" min="-40" max="40" value="' + currentAdjustments.warmth + '" data-cs-adjust="warmth"></div>' +
        '<div class="cs-field"><label>Hue shift <b data-cs-value="hue">0°</b></label><input type="range" min="-90" max="90" value="' + currentAdjustments.hue + '" data-cs-adjust="hue"></div>' +
      '</div>' +
      '<div class="cs-panel" data-cs-color-panel>' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-palette"></i> Color grading brush</span><small>LOCAL PAINT</small></div>' +
        '<div class="cs-field"><label>Brush colour</label><input type="color" class="cs-color-swatch" value="#cf8f82" data-cs-color-brush></div>' +
        '<div class="cs-two"><div class="cs-field"><label>Blend mode</label><select data-cs-color-blend><option value="color">Color (skin tint)</option><option value="soft-light">Soft light</option><option value="multiply">Multiply</option><option value="screen">Screen</option><option value="overlay">Overlay</option></select></div><div class="cs-field"><label>Opacity <b data-cs-color-opacity-value>24%</b></label><input type="range" min="1" max="100" value="24" data-cs-color-opacity></div></div>' +
        '<div class="cs-field"><label>Softness <b data-cs-color-softness-value>65%</b></label><input type="range" min="0" max="100" value="65" data-cs-color-softness></div>' +
        '<div class="cs-note">Use the Color tool to paint skin tone, blush, warmth, shadows or highlight accents by hand. Soft-light and Color modes are intended for subtle local grading. Mouse, pen and touch input are supported.</div>' +
      '</div>' +
      '<div class="cs-panel hidden" data-cs-sticker-panel>' +
        '<div class="cs-panel-title"><span><i class="fa-regular fa-note-sticky"></i> Sticker transform</span><small>IMAGE LAYER</small></div>' +
        '<div class="cs-field"><label>Scale <b data-cs-sticker-scale-value>100%</b></label><input type="range" min="10" max="260" value="100" data-cs-sticker-scale></div>' +
        '<div class="cs-field"><label>Rotation <b data-cs-sticker-rotation-value>0°</b></label><input type="range" min="-180" max="180" value="0" data-cs-sticker-rotation></div>' +
        '<div class="cs-field"><label>Opacity <b data-cs-sticker-opacity-value>100%</b></label><input type="range" min="5" max="100" value="100" data-cs-sticker-opacity></div>' +
        '<button type="button" class="cs-action" data-cs-delete-sticker>Delete sticker layer</button>' +
      '</div>' +
      '<div class="cs-panel">' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-brush"></i> Drawing &amp; masking</span><small data-cs-mask-state>NO MASK</small></div>' +
        '<div class="cs-field"><label>Pen type</label><select data-cs-brush-type><option value="round" ' + (brushType === "round" ? "selected" : "") + '>Round pen · clean edge</option><option value="hard" ' + (brushType === "hard" ? "selected" : "") + '>Hard edge · precise mask</option><option value="soft" ' + (brushType === "soft" ? "selected" : "") + '>Soft airbrush · feathered edge</option><option value="marker" ' + (brushType === "marker" ? "selected" : "") + '>Marker · broad translucent</option><option value="square" ' + (brushType === "square" ? "selected" : "") + '>Square pen · pixel-style</option></select></div>' +
        '<div class="cs-field"><label>Pen size <b data-cs-brush-value>' + brushSize + ' px</b></label><div class="cs-pen-size-row"><input type="range" min="1" max="260" value="' + brushSize + '" data-cs-brush-size><input type="number" min="1" max="260" value="' + brushSize + '" data-cs-brush-size-number aria-label="Custom pen size in pixels"></div></div>' +
        '<div class="cs-field"><label>Pen opacity <b data-cs-brush-opacity-value>' + brushOpacity + '%</b></label><input type="range" min="5" max="100" value="' + brushOpacity + '" data-cs-brush-opacity></div>' +
        '<div class="cs-two"><button type="button" class="cs-action" data-cs-remove-selection>Remove selected</button><button type="button" class="cs-action" data-cs-invert>Invert mask</button></div>' +
        '<div class="cs-note">Paint over a person or object, drag a rectangle, or draw a lasso. Then remove the marked region with local inpainting.</div>' +
      '</div>' +
      '<div class="cs-panel hidden" data-cs-text-panel>' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-font"></i> Text replacement</span><small>EDITABLE</small></div>' +
        '<div class="cs-field"><label>Replacement text</label><textarea rows="2" data-cs-text-input placeholder="Type the new text"></textarea></div>' +
        '<div class="cs-field"><label>Typography templates</label><div class="cs-text-templates">' +
          TEXT_TEMPLATES.map((tpl) => '<button type="button" class="cs-text-template-btn" data-cs-text-template="' + esc(tpl.id) + '"><strong>' + esc(tpl.name) + '</strong><small>' + esc(tpl.align) + ' · ' + (tpl.case === "upper" ? "UPPER" : tpl.weight) + '</small></button>').join("") +
        '</div></div>' +
        '<div class="cs-two"><div class="cs-field"><label>Font</label><select data-cs-font><option value="Arial, sans-serif">Modern Sans</option><option value="Georgia, serif">Classic Serif</option><option value="Verdana, sans-serif">Verdana</option><option value="Trebuchet MS, sans-serif">Rounded</option><option value="Courier New, monospace">Mono</option></select></div><div class="cs-field"><label>Weight</label><select data-cs-weight><option value="400">Regular</option><option value="600">Semibold</option><option value="700" selected>Bold</option><option value="900">Black</option></select></div></div>' +
        '<div class="cs-two"><div class="cs-field"><label>Text colour</label><input type="color" value="#202020" data-cs-text-color></div><div class="cs-field"><label>Size</label><input type="range" min="8" max="180" value="36" data-cs-text-size></div></div>' +
        '<div class="cs-two"><div class="cs-field"><label>Horizontal position <b data-cs-x-value>0</b></label><input type="range" min="-100" max="100" value="0" data-cs-text-x></div><div class="cs-field"><label>Vertical position <b data-cs-y-value>0</b></label><input type="range" min="-100" max="100" value="0" data-cs-text-y></div></div>' +
        '<div class="cs-two"><div class="cs-field"><label>Alignment</label><select data-cs-text-align><option value="center">Center</option><option value="left">Left</option><option value="right">Right</option></select></div><div class="cs-field"><label>Style</label><select data-cs-text-case><option value="none">As typed</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option></select></div></div>' +
        '<div class="cs-two"><button type="button" class="cs-action" data-cs-add-text>Add text</button><button type="button" class="cs-action primary" data-cs-replace-text>Erase &amp; replace</button></div>' +
        '<button type="button" class="cs-action hidden" data-cs-delete-text>Delete selected text layer</button>' +
        '<div class="cs-note">The editor samples light/dark contrast and estimates a readable text size. Exact font recognition from flattened pixels is not guaranteed; fine-tune the result here.</div>' +
      '</div>' +
      '<div class="cs-panel">' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-layer-group"></i> Layers</span><small data-cs-layer-count>1</small></div>' +
        '<div data-cs-layers><div class="cs-layer active"><i class="fa-regular fa-image"></i><span>Image layer</span></div></div>' +
        '<div class="cs-note">Text overlays remain editable until you flatten and save the final image.</div>' +
      '</div>' +
      '<div class="cs-panel">' +
        '<div class="cs-panel-title"><span><i class="fa-solid fa-file-export"></i> Export</span></div>' +
        '<div class="cs-field"><label>File format</label><select data-cs-format><option value="image/png">PNG · transparency / lossless</option><option value="image/jpeg">JPEG · photo / smaller file</option><option value="image/webp">WebP · web optimized</option></select></div>' +
        '<div class="cs-field"><label>Output size</label><select data-cs-export-size><option value="100">Original resolution · 100%</option><option value="75">75% · smaller</option><option value="50">50% · compact</option><option value="2048">Fit within 2048 px</option></select></div>' +
        '<div class="cs-field"><label>Quality <b data-cs-quality-value>92%</b></label><input type="range" min="50" max="100" value="92" data-cs-quality></div>' +
        '<div class="cs-note" data-cs-export-note>PNG ignores the quality slider and keeps transparency. JPEG exports on a white background; WebP preserves transparency.</div>' +
        '<div class="cs-two"><button type="button" class="cs-action" data-cs-download-panel>Download file</button><button type="button" class="cs-action primary" data-cs-save-panel>Save to project</button></div>' +

        '<div class="cs-note">Export renders the visible grading and layers at the selected size. Project saves remain local to this project and can be passed to another SP-Flow tool.</div>' +
      '</div>' +
      '<div class="cs-help">Shortcuts: B brush · M rectangle · L lasso · T text · V move · Ctrl/Cmd+Z undo.</div>' +
    '</aside>' +
  '</section>';

  host.prepend(style);

  const editorRoot = host.querySelector(".cs-editor");
  const q = (selector) => editorRoot.querySelector(selector);
  // Move the existing inspector groups into a single, closable floating tool window.
  const inspector = q(".cs-inspector");
  const panelKeys = ["resources","ai","grade","skin","sticker","brush","text","layers","export"];
  const panelNodes = [...inspector.querySelectorAll(":scope > .cs-panel")];
  const panelSlots = new Map();
  panelNodes.forEach((node,index) => {
    const key = panelKeys[index];
    node.dataset.csPanel = key;
    const slot = document.createElement("span");
    slot.className = "cs-panel-slot";
    node.before(slot);
    panelSlots.set(key,{node,slot});
  });
  const launchers = document.createElement("div");
  launchers.className = "cs-inspector-launchers";
  launchers.innerHTML = '<button type="button" class="cs-action" data-cs-open-panel="ai"><i class="fa-solid fa-wand-magic-sparkles"></i> AI tools</button><button type="button" class="cs-action" data-cs-open-panel="grade"><i class="fa-solid fa-sliders"></i> Adjust</button><button type="button" class="cs-action" data-cs-open-panel="skin"><i class="fa-solid fa-palette"></i> Skin tone</button><button type="button" class="cs-action" data-cs-open-panel="brush"><i class="fa-solid fa-paintbrush"></i> Brush</button><button type="button" class="cs-action" data-cs-open-panel="text"><i class="fa-solid fa-font"></i> Text</button><button type="button" class="cs-action" data-cs-open-panel="layers"><i class="fa-solid fa-layer-group"></i> Layers</button><button type="button" class="cs-action" data-cs-open-panel="scopes"><i class="fa-solid fa-chart-column"></i> Scopes</button><button type="button" class="cs-action" data-cs-open-panel="quick"><i class="fa-solid fa-bolt"></i> Quick tools</button><button type="button" class="cs-action" data-cs-open-panel="resources"><i class="fa-solid fa-box-open"></i> Studio files</button><button type="button" class="cs-action" data-cs-open-panel="export"><i class="fa-solid fa-file-export"></i> Export</button><button type="button" class="cs-action" data-cs-grid-toggle aria-pressed="false"><i class="fa-solid fa-border-all"></i> Grid</button>';
  q(".cs-inspector-head").after(launchers);
  const floatingPanel = document.createElement("section");
  floatingPanel.className = "cs-inspector-workspace is-empty";
  floatingPanel.setAttribute("data-cs-floating-panel","");
  floatingPanel.innerHTML = '<header class="cs-inspector-headline"><div><strong data-cs-floating-title>AI tools</strong><small>ACTIVE TOOL PANEL</small></div><button type="button" class="cs-action cs-icon-action" data-cs-panel-close aria-label="Close active tools"><i class="fa-solid fa-xmark"></i></button></header><div class="cs-floating-body" data-cs-floating-body><div class="cs-panel-intro"><i class="fa-solid fa-sliders"></i><strong>Choose a studio tool</strong><span>AI tools, grading, layers, scopes and quick actions stay in this inspector.</span></div></div>';
  const sheetScrim = document.createElement("div");
  sheetScrim.className = "cs-sheet-scrim";
  sheetScrim.setAttribute("aria-hidden", "true");
  editorRoot.append(sheetScrim);
  inspector.append(floatingPanel);
  const isMobileViewport = () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 780px)").matches;
  const panelTitles = {resources:"Studio Resource Files & AI Models",ai:"AI tools & object removal",grade:"Color adjustments",skin:"Skin tone · light-aware colour blend",brush:"Brush studio · paint and mask",sticker:"Sticker transform",text:"Text & typography",layers:"Layers",export:"Export settings",scopes:"Image scopes",quick:"Quick tools"};
  const registerExtraPanel = (key,node) => {
    node.classList.add("cs-panel");
    node.dataset.csPanel=key;
    const slot=document.createElement("span");
    slot.className="cs-panel-slot";
    floatingPanel.before(slot);
    slot.after(node);
    panelSlots.set(key,{node,slot});
  };
  const scopesPanel=document.createElement("div");
  scopesPanel.innerHTML='<div class="cs-panel-title"><span><i class="fa-solid fa-chart-column"></i> Image scopes</span><small>LIVE · GRADED OUTPUT</small></div><div class="cs-scope-tabs"><button type="button" class="cs-action primary" data-cs-scope-mode="rgb" aria-pressed="true">RGB</button><button type="button" class="cs-action" data-cs-scope-mode="luma" aria-pressed="false">Luma</button></div><canvas class="cs-scope-canvas" data-cs-scope-canvas width="256" height="116" aria-label="Image histogram scope"></canvas><div class="cs-scope-stats" data-cs-scope-stats>Open an image to inspect its tonal distribution.</div><button type="button" class="cs-action" data-cs-scope-refresh><i class="fa-solid fa-rotate"></i> Refresh scopes</button><div class="cs-note">The histogram samples the final visible image locally. Use it to check highlight clipping, shadow crush and channel balance.</div>';
  registerExtraPanel("scopes",scopesPanel);
  const quickPanel=document.createElement("div");
  quickPanel.innerHTML='<div class="cs-panel-title"><span><i class="fa-solid fa-bolt"></i> Quick tools</span><small>EDITOR SHORTCUTS</small></div><div class="cs-quick-section"><strong>Tool selection</strong><div class="cs-quick-grid"><button type="button" class="cs-action" data-cs-quick-tool="move"><i class="fa-solid fa-arrow-pointer"></i> Move</button><button type="button" class="cs-action" data-cs-quick-tool="brush"><i class="fa-solid fa-paintbrush"></i> Mask brush</button><button type="button" class="cs-action" data-cs-quick-tool="rect"><i class="fa-regular fa-square"></i> Rectangle</button><button type="button" class="cs-action" data-cs-quick-tool="lasso"><i class="fa-solid fa-draw-polygon"></i> Lasso</button><button type="button" class="cs-action" data-cs-quick-tool="color"><i class="fa-solid fa-palette"></i> Skin colour</button><button type="button" class="cs-action" data-cs-open-panel="scopes"><i class="fa-solid fa-chart-column"></i> Scopes</button></div></div><div class="cs-quick-section"><strong>Common actions</strong><div class="cs-quick-grid"><button type="button" class="cs-action" data-cs-quick-action="undo"><i class="fa-solid fa-rotate-left"></i> Undo</button><button type="button" class="cs-action" data-cs-quick-action="redo"><i class="fa-solid fa-rotate-right"></i> Redo</button><button type="button" class="cs-action" data-cs-quick-action="fit"><i class="fa-solid fa-expand"></i> Fit view</button><button type="button" class="cs-action" data-cs-quick-action="grid"><i class="fa-solid fa-border-all"></i> Toggle grid</button><button type="button" class="cs-action" data-cs-quick-action="clear-mask"><i class="fa-solid fa-broom"></i> Clear mask</button><button type="button" class="cs-action" data-cs-quick-action="export"><i class="fa-solid fa-download"></i> Export</button><button type="button" class="cs-action" data-cs-quick-action="save"><i class="fa-solid fa-floppy-disk"></i> Save project</button><button type="button" class="cs-action" data-cs-quick-action="resource"><i class="fa-solid fa-box-open"></i> Studio files</button></div></div><div class="cs-note">Each shortcut calls the same command used by the main editor toolbar.</div>';
  registerExtraPanel("quick",quickPanel);
  const closeStudioPanel = () => {
    sheetScrim.classList.remove("is-open");
    if (!activeStudioPanel) return;
    const entry = panelSlots.get(activeStudioPanel);
    if (entry) entry.slot.after(entry.node);
    floatingPanel.classList.add("is-empty");
    const titleEl = q("[data-cs-floating-title]");
    if (titleEl) titleEl.textContent = "Inspector";
    activeStudioPanel = "";
    launchers.querySelectorAll("[data-cs-open-panel]").forEach(button=>{button.classList.remove("is-active");button.setAttribute("aria-pressed","false");});
  };
  const openStudioPanel = (key) => {
    const entry = panelSlots.get(key);
    if (!entry) return;
    if (activeStudioPanel && activeStudioPanel !== key) closeStudioPanel();
    entry.node.classList.remove("hidden");
    floatingPanel.querySelector("[data-cs-floating-body]").append(entry.node);
    q("[data-cs-floating-title]").textContent = panelTitles[key] || "Studio controls";
    floatingPanel.classList.remove("is-empty");
    activeStudioPanel = key;
    if (isMobileViewport()) sheetScrim.classList.add("is-open");
    launchers.querySelectorAll("[data-cs-open-panel]").forEach(button=>{
      const active=button.dataset.csOpenPanel===key;
      button.classList.toggle("is-active",active);
      button.setAttribute("aria-pressed",active?"true":"false");
    });
    if(key==="scopes") renderScopes();
  };
  sheetScrim.addEventListener("click", closeStudioPanel);
  q("[data-cs-panel-close]")?.addEventListener("click",closeStudioPanel);
  launchers.querySelectorAll("[data-cs-open-panel]").forEach(button => button.addEventListener("click",()=>{
    const target = button.dataset.csOpenPanel;
    if (isMobileViewport() && activeStudioPanel === target) closeStudioPanel();
    else openStudioPanel(target);
  }));
  quickPanel.querySelectorAll("[data-cs-open-panel]").forEach(button=>button.addEventListener("click",()=>openStudioPanel(button.dataset.csOpenPanel)));
  quickPanel.querySelectorAll("[data-cs-quick-tool]").forEach(button=>button.addEventListener("click",()=>{
    const tool=button.dataset.csQuickTool;
    setTool(tool);
    if(tool==="color")openStudioPanel("skin");
    else if(tool==="brush")openStudioPanel("brush");
  }));
  quickPanel.querySelectorAll("[data-cs-quick-action]").forEach(button=>button.addEventListener("click",()=>{
    const action=button.dataset.csQuickAction;
    if(action==="undo")q("[data-cs-undo]").click();
    else if(action==="redo")q("[data-cs-redo]").click();
    else if(action==="fit")q("[data-cs-zoom-fit]").click();
    else if(action==="grid")q("[data-cs-grid-toggle]")?.click();
    else if(action==="clear-mask")q("[data-cs-clear-mask]").click();
    else if(action==="export")q("[data-cs-download]").click();
    else if(action==="save")q("[data-cs-save]").click();
    else if(action==="resource")openStudioPanel("resources");
  }));
  scopesPanel.querySelectorAll("[data-cs-scope-mode]").forEach(button=>button.addEventListener("click",()=>{
    scopeMode=button.dataset.csScopeMode;
    scopesPanel.querySelectorAll("[data-cs-scope-mode]").forEach(item=>{const active=item===button;item.classList.toggle("primary",active);item.setAttribute("aria-pressed",active?"true":"false");});
    renderScopes();
  }));
  q("[data-cs-scope-refresh]")?.addEventListener("click",renderScopes);
  if (!isMobileViewport()) openStudioPanel("ai");
  const stage = q(".cs-stage");
  const viewCanvas = q("[data-cs-view]");
  const overlayTarget = q("[data-cs-overlay]");
  gradeCanvas = document.createElement("canvas");
  gradeCanvas.dataset.csGrade = "";
  overlayTarget.before(gradeCanvas);
  gradeRenderer = createCreativeGradeRenderer(gradeCanvas);
  const gradeDock = document.createElement("section");
  gradeDock.className = "cs-grade-dock";
  gradeDock.setAttribute("aria-label","Primary colour grading wheels");
  const wheelDefs = [["lift","Lift","Shadows"],["gamma","Gamma","Midtones"],["gain","Gain","Highlights"],["offset","Offset","Global"]];
  const wheelCards = wheelDefs.map(([id,label,range]) => '<article class="cs-grade-wheel-card"><div class="cs-grade-wheel-top"><span class="cs-grade-wheel-label">'+label+'</span><button type="button" class="cs-wheel-reset" data-cs-wheel-reset="'+id+'" title="Reset '+label+'" aria-label="Reset '+label+'"><i class="fa-solid fa-rotate-left"></i></button></div><div class="cs-wheel-housing"><div class="cs-color-wheel" tabindex="0" role="slider" aria-label="'+label+' colour wheel · '+range+'" aria-valuemin="-100" aria-valuemax="100" data-cs-wheel="'+id+'"><span class="cs-wheel-crosshair cs-wheel-crosshair-x"></span><span class="cs-wheel-crosshair cs-wheel-crosshair-y"></span><span class="cs-wheel-hub"></span><span class="cs-wheel-dot"></span></div></div><div class="cs-wheel-readouts">'+["Y","R","G","B"].map(channel=>'<span class="cs-wheel-readout" data-channel="'+channel+'"><small>'+channel+'</small><b data-cs-wheel-readout="'+id+'-'+channel+'">0.00</b></span>').join("")+'</div><label class="cs-wheel-master"><span>Y</span><input type="range" min="-50" max="50" value="0" data-cs-wheel-master="'+id+'" aria-label="'+label+' master level"><b data-cs-wheel-value="'+id+'">0.00</b></label></article>').join("");
  const primaryControls = [["temperature","Temp",-100,100,0],["tint","Tint",-100,100,0],["contrast","Contrast",50,160,100],["pivot","Pivot",20,80,43.5],["midDetail","Mid/Detail",-100,100,0]].map(([key,label,min,max,value]) => '<div class="cs-grade-control"><label>'+label+' <b data-cs-value="'+key+'">'+value+'</b></label><input type="range" min="'+min+'" max="'+max+'" step="'+(key==="pivot" ? "0.5" : "1")+'" value="'+(currentAdjustments[key] ?? value)+'" data-cs-adjust="'+key+'" aria-label="'+label+'"></div>').join("");

  gradeDock.innerHTML = '<div class="cs-grade-head"><div><strong>Primaries · Color Wheels</strong><small data-cs-grade-label>REC.709 · LIFT / GAMMA / GAIN / OFFSET</small></div><div class="cs-grade-head-actions"><button type="button" class="cs-action" data-cs-grade-reset-all><i class="fa-solid fa-rotate-left"></i> Reset all</button><button type="button" class="cs-action" data-cs-grade-collapse title="Push colour wheels down"><i class="fa-solid fa-chevron-down"></i> Push down</button></div></div><div class="cs-grade-primary">'+primaryControls+'</div><div class="cs-grade-wheels">'+wheelCards+'</div><div class="cs-grade-presets">'+FILM_GRADE_PRESETS.map(p=>'<button type="button" class="cs-grade-preset" data-cs-grade-preset="'+p.id+'" title="'+esc(p.description)+'">'+esc(p.name)+'</button>').join("")+'</div>';
  q(".cs-statusbar").before(gradeDock);
  const gradeRestoreButton=document.createElement("button");
  gradeRestoreButton.type="button";
  gradeRestoreButton.className="cs-grade-restore";
  gradeRestoreButton.dataset.csGradeRestore="";
  gradeRestoreButton.innerHTML='<i class="fa-solid fa-palette"></i> Show colour wheels <i class="fa-solid fa-chevron-up"></i>';
  gradeRestoreButton.hidden=true;
  q(".cs-stage").append(gradeRestoreButton);
  const setGradeDockVisible=(visible)=>{
    gradeDock.classList.toggle("is-collapsed",!visible);
    gradeDock.hidden=!visible;
    gradeRestoreButton.hidden=visible;
    requestAnimationFrame(()=>{if(imageWidth&&imageHeight)fitCanvas();});
  };
  setGradeDockVisible(false);
  const mobileMedia = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 780px)") : null;
  const onViewportChange = (ev) => {
    if (ev.matches) {
      setGradeDockVisible(false);
      closeStudioPanel();
    }
  };
  mobileMedia?.addEventListener?.("change", onViewportChange);
  q("[data-cs-grade-collapse]").addEventListener("click",()=>setGradeDockVisible(false));
  gradeRestoreButton.addEventListener("click",()=>setGradeDockVisible(true));
  q("[data-cs-grade-reset-all]").addEventListener("click",()=>{
    pushHistory();
    Object.keys(primaryGrade).forEach(key=>Object.assign(primaryGrade[key],{x:0,y:0,master:0}));
    currentAdjustments=Object.assign({},currentAdjustments,{temperature:0,tint:0,pivot:43.5,midDetail:0,contrast:100});
    host.querySelectorAll("[data-cs-adjust]").forEach(input=>{input.value=String(currentAdjustments[input.dataset.csAdjust]??0);updateAdjustmentValue(input.dataset.csAdjust);});
    host.querySelectorAll("[data-cs-grade-preset]").forEach(button=>button.classList.remove("is-active"));
    q("[data-cs-grade-label]").textContent="REC.709 · LIFT / GAMMA / GAIN / OFFSET";
    syncGradeControls();render();persistLightState();
  });
  host.querySelectorAll("[data-cs-wheel-reset]").forEach(button=>button.addEventListener("click",()=>{
    pushHistory();
    Object.assign(primaryGrade[button.dataset.csWheelReset],{x:0,y:0,master:0});
    syncGradeControls();render();persistLightState();
  }));

  const zoomControls = document.createElement("div");
  zoomControls.className = "cs-zoom-controls";
  zoomControls.innerHTML = '<button type="button" class="cs-action" data-cs-zoom-out aria-label="Zoom out">−</button><span data-cs-zoom>100%</span><button type="button" class="cs-action" data-cs-zoom-in aria-label="Zoom in">+</button><button type="button" class="cs-action" data-cs-zoom-fit>Fit</button>';
  q("[data-cs-zoom]").replaceWith(zoomControls);
  const gridButton = document.createElement("button");
  gridButton.type = "button";
  gridButton.className = "cs-action";
  gridButton.dataset.csGridToggle = "";
  gridButton.innerHTML = '<i class="fa-solid fa-border-all"></i> Grid';
  q("[data-cs-fullscreen]").before(gridButton);
  const brushPanel = panelSlots.get("brush")?.node;
  if (brushPanel) {
    const presets=document.createElement("div");
    presets.className="cs-brush-presets";
    presets.innerHTML='<button type="button" class="cs-brush-preset" data-cs-brush-preset="round">Round</button><button type="button" class="cs-brush-preset" data-cs-brush-preset="hard">Hard edge</button><button type="button" class="cs-brush-preset" data-cs-brush-preset="soft">Airbrush</button><button type="button" class="cs-brush-preset" data-cs-brush-preset="marker">Marker</button><button type="button" class="cs-brush-preset" data-cs-brush-preset="square">Square</button><button type="button" class="cs-brush-preset" data-cs-brush-preset="pencil">Pencil</button><button type="button" class="cs-brush-preset" data-cs-brush-preset="calligraphy">Calligraphy</button>';
    brushPanel.querySelector(".cs-panel-title").after(presets);
    const palette=document.createElement("div");
    palette.innerHTML='<div class="cs-field"><label>Paint colour</label><input type="color" value="'+brushColor+'" data-cs-brush-color></div><div class="cs-note">Quick colour palette</div><div class="cs-swatch-grid">'+[
      "#ffffff","#e8e6df","#b9c0cc","#333b49","#111827","#e64b4b",
      "#f27a38","#f5b544","#f2dd55","#8ebd4a","#42a66c","#2a9d8f",
      "#3baed4","#3979c6","#5156a8","#8659bb","#cc5caa","#e88cae",
      "#8b5e3c","#cf9d73","#6e432f","#161616","#00d4b8","#8fff00"
    ].map(color=>'<button type="button" class="cs-swatch" style="--swatch:'+color+'" data-cs-color-preset="'+color+'" title="Paint '+color+'" aria-label="Paint '+color+'"></button>').join("")+'</div>';
    palette.style.display="grid";
    palette.style.gap="8px";
    presets.after(palette);
    brushPanel.querySelector("[data-cs-brush-type]").insertAdjacentHTML("beforeend",'<option value="pencil">Pencil · fine detail</option><option value="calligraphy">Calligraphy · broad</option>');
    const size=brushPanel.querySelector("[data-cs-brush-size]");
    const number=brushPanel.querySelector("[data-cs-brush-size-number]");
    if(size) size.max="600";
    if(number) number.max="600";
    brushPanel.querySelector(".cs-note")?.insertAdjacentHTML("beforebegin",'<div class="cs-two"><button type="button" class="cs-action" data-cs-clear-mask>Clear mask</button><button type="button" class="cs-action" data-cs-start-color-brush>Skin colour brush</button></div>');
  }
  const skinPanel=panelSlots.get("skin")?.node;
  if(skinPanel) {
    const swatches=document.createElement("div");
    swatches.className="cs-swatch-grid";
    swatches.innerHTML=SKIN_TONE_SWATCHES.map(item=>'<button type="button" class="cs-swatch" style="--swatch:'+item.color+'" data-cs-color-preset="'+item.color+'" title="'+esc(item.name)+'" aria-label="'+esc(item.name)+'"></button>').join("");
    skinPanel.querySelector("[data-cs-color-brush]").after(swatches);
    skinPanel.querySelector("[data-cs-color-blend]").insertAdjacentHTML("afterbegin",'<option value="skin-light" selected>Skin-light match · preserve lighting</option>');
    skinPanel.querySelector(".cs-note").textContent="Skin-light match preserves each pixel’s original luminance so highlights, shadows and facial contours remain visible while the selected hue and saturation blend into the existing skin tone.";
  }
  const topActions=q(".cs-top-actions");
  const topGrid=topActions?.querySelector("[data-cs-grid-toggle]");
  if(topGrid){const exportGrid=topGrid.cloneNode(true);panelSlots.get("export")?.node?.prepend(exportGrid);topGrid.remove();}

  displayCanvas = q("[data-cs-view]");
  overlayCanvas = q("[data-cs-overlay]");
  const emptyEl = q("[data-cs-empty]");
  const canvasHost = q("[data-cs-canvas-host]");
  const statusEl = q("[data-cs-status]");
  const fileInput = q("[data-cs-file]");
  const aiNote = q("[data-cs-ai-note]");
  const aiProgress = q("[data-cs-ai-progress]");
  const aiProgressBar = aiProgress.querySelector("span");
  const resourceStateKey = "sp-flow-creative-ai-resources-v1";
  const resourceIds = ["modnet", "selection", "cutout", "lama"];
  const readyResources = new Set();
  try {
    const savedResources = JSON.parse(localStorage.getItem(resourceStateKey) || "[]");
    if (Array.isArray(savedResources)) savedResources.forEach((id) => { if (resourceIds.includes(id)) readyResources.add(id); });
  } catch {}
  const refreshToolResourceStatus = () => {
    const installedCount = (getFiles() || []).filter((file) => String(file.folderPath || file.path || "").replace(/\\/g, "/").startsWith("Creative Suite Resources/")).length;
    const button = q("[data-cs-install-tool-resources]");
    const label = q("[data-cs-tool-resources-label]");
    const isReady = installedCount > 0;
    if (button) button.classList.toggle("is-ready", isReady);
    if (label) label.textContent = isReady ? "Tool Resources · Ready" : "Tool Resources";
    return installedCount;
  };
  const refreshResourceDownloads = () => {
    const remaining = resourceIds.filter((id) => !readyResources.has(id)).length;
    const label = q("[data-cs-model-label]");
    if (label) label.textContent = remaining ? "AI Models" : "AI Models · Ready";
    const modelsButton = q("[data-cs-download-models]");
    if (modelsButton) modelsButton.classList.toggle("is-ready", remaining === 0);
    const toolCount = refreshToolResourceStatus();
    const resourceStatus = q("[data-cs-resource-status]");
    if (resourceStatus && !resourceStatus.dataset.busy) {
      const modelNote = remaining
        ? (resourceIds.length - remaining) + "/" + resourceIds.length + " AI models prepared locally."
        : "All 4 AI models are ready locally.";
      const toolNote = toolCount
        ? toolCount + " Tool Resource files integrated in this project."
        : "Tool Resources install directly into this project (no ZIP).";
      resourceStatus.textContent = modelNote + " " + toolNote;
    }
  };
  const markResourceReady = (id, { notify = true } = {}) => {
    if (!resourceIds.includes(id)) return;
    readyResources.add(id);
    try { localStorage.setItem(resourceStateKey, JSON.stringify([...readyResources])); } catch {}
    refreshResourceDownloads();
    if (notify) {
      const names = { modnet: "MODNet portrait fallback", selection: "Smart object selection", cutout: "BiRefNet HD cutout", lama: "LaMa AI Fill" };
      notifyDeviceOperation({ title: "Creative Suite model ready", body: names[id] + " is cached and ready on this device.", tag: "creative-resource-" + id, route: "#room", tool: "creative-suite" });
    }
  };
  refreshResourceDownloads();
  bindDeviceOperationAlertButton(q("[data-cs-device-alerts]"), { onStatus: (message) => { q("[data-cs-resource-status]").textContent = message; } });
  const maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });
  const baseContext = baseCanvas.getContext("2d", { willReadFrequently: true });
  const overlayContext = overlayCanvas.getContext("2d");
  const displayContext = displayCanvas.getContext("2d");

  function setStatus(message) {
    if (!destroyed) statusEl.textContent = message;
  }

  function persistLightState() {
    slotState.params = Object.assign({}, slotState.params, {
      sourceFileId,
      brushSize,
      brushType,
      brushOpacity,
      brushColor,
      primaryGrade: JSON.parse(JSON.stringify(primaryGrade)),
      adjustments: Object.assign({}, currentAdjustments)
    });
    if (typeof options.onStateChange === "function") options.onStateChange(slotState.params);
  }

  function setBusy(flag, message) {
    isBusy = Boolean(flag);
    host.querySelectorAll("button").forEach((button) => {
      if (button.hasAttribute("data-cs-tool") || button.hasAttribute("data-cs-clear-mask")) return;
      if (button.dataset.csSave !== undefined || button.dataset.csBgRemove !== undefined || button.dataset.csRemove !== undefined || button.dataset.csReplace !== undefined || button.dataset.csRemoveSelection !== undefined || button.dataset.csReplaceText !== undefined) button.disabled = isBusy;
    });
    if (message) setStatus(message);
  }

  function fitCanvas(resetZoom = false) {
    if (!imageWidth || !imageHeight) return;
    if (resetZoom) viewportZoom = 1;
    const stage = q(".cs-stage");
    const style = getComputedStyle(stage);
    const availableWidth = Math.max(120, stage.clientWidth - parseFloat(style.paddingLeft || 0) - parseFloat(style.paddingRight || 0));
    const availableHeight = Math.max(120, stage.clientHeight - parseFloat(style.paddingTop || 0) - parseFloat(style.paddingBottom || 0));
    const fitScale = Math.min(1, availableWidth / imageWidth, availableHeight / imageHeight);
    const width = Math.max(1, Math.round(imageWidth * fitScale * viewportZoom));
    const height = Math.max(1, Math.round(imageHeight * fitScale * viewportZoom));
    canvasHost.style.display = "block";
    emptyEl.classList.add("hidden");
    canvasHost.style.aspectRatio = width + " / " + height;
    canvasHost.style.width = width + "px";
    canvasHost.style.height = height + "px";
    canvasHost.style.maxWidth = viewportZoom > 1.001 ? "none" : "100%";
    canvasHost.style.maxHeight = viewportZoom > 1.001 ? "none" : "100%";
    canvasHost.classList.toggle("is-zoomed", viewportZoom > 1.001);
    q("[data-cs-dimensions]").textContent = imageWidth + " × " + imageHeight;
    q("[data-cs-zoom]").textContent = Math.round(viewportZoom * 100) + "%";
    render();
  }

  function setViewportZoom(nextZoom, focalPoint = null) {
    if (!imageWidth || !imageHeight) return;
    const stage = q(".cs-stage");
    const before = canvasHost.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const focal = focalPoint || { x: stageRect.left + stageRect.width / 2, y: stageRect.top + stageRect.height / 2 };
    const rx = before.width ? clamp((focal.x - before.left) / before.width, 0, 1) : .5;
    const ry = before.height ? clamp((focal.y - before.top) / before.height, 0, 1) : .5;
    viewportZoom = clamp(nextZoom, .25, 5);
    fitCanvas();
    const after = canvasHost.getBoundingClientRect();
    stage.scrollLeft += after.left + rx * after.width - focal.x;
    stage.scrollTop += after.top + ry * after.height - focal.y;
  }

  function syncGradeControls() {
    host.querySelectorAll("[data-cs-wheel]").forEach((wheel) => {
      const value=primaryGrade[wheel.dataset.csWheel]||{x:0,y:0,master:0};
      const dot=wheel.querySelector(".cs-wheel-dot");
      if(dot){dot.style.left=(50+clamp(value.x,-1,1)*34)+"%";dot.style.top=(50+clamp(value.y,-1,1)*34)+"%";}
      const red=(value.x+value.y*.12)*.16,green=(-value.y*.56+value.x*.025)*.16,blue=(-value.x+value.y*.12)*.16;
      const readings={Y:(Number(value.master)||0)/100,R:red,G:green,B:blue};
      Object.entries(readings).forEach(([channel,amount])=>{
        const target=q('[data-cs-wheel-readout="'+wheel.dataset.csWheel+'-'+channel+'"]');
        if(target)target.textContent=amount.toFixed(2);
      });
      wheel.setAttribute("aria-valuetext","Y "+readings.Y.toFixed(2)+", R "+red.toFixed(2)+", G "+green.toFixed(2)+", B "+blue.toFixed(2));
    });
    host.querySelectorAll("[data-cs-wheel-master]").forEach(input=>{
      const key=input.dataset.csWheelMaster;
      input.value=String(primaryGrade[key]?.master||0);
      const label=q('[data-cs-wheel-value="'+key+'"]');
      if(label)label.textContent=((Number(primaryGrade[key]?.master)||0)/100).toFixed(2);
    });
  }

  function applyGradePreset(id) {
    const preset = FILM_GRADE_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    pushHistory();
    currentAdjustments = Object.assign({brightness:100,contrast:100,saturation:100,warmth:0,hue:0,temperature:0,tint:0,pivot:43.5,midDetail:0}, preset.adjustments || {});
    Object.keys(primaryGrade).forEach((key) => Object.assign(primaryGrade[key], preset.wheels[key] || { x: 0, y: 0, master: 0 }));
    host.querySelectorAll("[data-cs-adjust]").forEach((input) => {
      input.value = String(currentAdjustments[input.dataset.csAdjust]);
      updateAdjustmentValue(input.dataset.csAdjust);
    });
    host.querySelectorAll("[data-cs-grade-preset]").forEach((button) => button.classList.toggle("is-active", button.dataset.csGradePreset === id));
    q("[data-cs-grade-label]").textContent = preset.name.toUpperCase() + " · CUSTOMISABLE";
    syncGradeControls();
    render();
    persistLightState();
    setStatus(preset.name + " look applied. Continue tuning the wheels and adjustment controls.");
  }

  host.querySelectorAll("[data-cs-grade-preset]").forEach((button) => button.addEventListener("click", () => applyGradePreset(button.dataset.csGradePreset)));
  host.querySelectorAll("[data-cs-adjust],[data-cs-wheel-master]").forEach(control=>{
    control.addEventListener("pointerdown",()=>pushHistory());
    control.addEventListener("keydown",event=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))pushHistory();});
  });
  host.querySelectorAll("[data-cs-wheel-master]").forEach((input) => input.addEventListener("input", () => {
    primaryGrade[input.dataset.csWheelMaster].master = Number(input.value);
    syncGradeControls();
    render();
    persistLightState();
  }));
  host.querySelectorAll("[data-cs-wheel]").forEach((wheel) => {
    const change = (event) => {
      const rect = wheel.getBoundingClientRect();
      const radius = Math.max(1, Math.min(rect.width, rect.height) / 2 * .72);
      let x = (event.clientX - (rect.left + rect.width / 2)) / radius;
      let y = (event.clientY - (rect.top + rect.height / 2)) / radius;
      const length = Math.hypot(x, y);
      if (length > 1) { x /= length; y /= length; }
      primaryGrade[wheel.dataset.csWheel].x = clamp(x, -1, 1);
      primaryGrade[wheel.dataset.csWheel].y = clamp(y, -1, 1);
      syncGradeControls();
      render();
    };
    wheel.addEventListener("pointerdown", (event) => { event.preventDefault(); pushHistory(); wheel.setPointerCapture(event.pointerId); change(event); });
    wheel.addEventListener("pointermove", (event) => { if (wheel.hasPointerCapture(event.pointerId)) change(event); });
    wheel.addEventListener("pointerup", persistLightState);
    wheel.addEventListener("pointercancel", persistLightState);
    wheel.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? .12 : .035;
      const value = primaryGrade[wheel.dataset.csWheel];
      if (event.key === "ArrowLeft") value.x = clamp(value.x - step, -1, 1);
      else if (event.key === "ArrowRight") value.x = clamp(value.x + step, -1, 1);
      else if (event.key === "ArrowUp") value.y = clamp(value.y - step, -1, 1);
      else if (event.key === "ArrowDown") value.y = clamp(value.y + step, -1, 1);
      else return;
      event.preventDefault();
      pushHistory();
      syncGradeControls(); render(); persistLightState();
    });
  });
  syncGradeControls();

  host.querySelectorAll("[data-cs-grid-toggle]").forEach((button) => button.addEventListener("click", () => {
    gridEnabled = !gridEnabled;
    host.querySelectorAll("[data-cs-grid-toggle]").forEach((item) => {
      item.classList.toggle("primary", gridEnabled);
      item.setAttribute("aria-pressed", gridEnabled ? "true" : "false");
    });
    setStatus(gridEnabled ? "Composition grid enabled." : "Composition grid hidden.");
    render();
  }));
  q("[data-cs-zoom-in]").addEventListener("click", () => setViewportZoom(viewportZoom * 1.25));
  q("[data-cs-zoom-out]").addEventListener("click", () => setViewportZoom(viewportZoom / 1.25));
  q("[data-cs-zoom-fit]").addEventListener("click", () => { viewportZoom = 1; stage.scrollTo(0, 0); fitCanvas(); });
  stage.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setViewportZoom(viewportZoom * Math.exp(-event.deltaY * .002), { x: event.clientX, y: event.clientY });
  }, { passive: false });

  function filterString() {
    const a = currentAdjustments;
    const rawWarmth = Number(a.warmth) || 0;
    const warmth = Math.max(0, rawWarmth) / 100;
    const coolShift = rawWarmth < 0 ? Math.abs(rawWarmth) * .28 : 0;
    const hue = (Number(a.hue) || 0) + coolShift;
    if (!gradeRenderer) {
      const hueBias = (primaryGrade.lift.y + primaryGrade.gamma.y + primaryGrade.gain.y + primaryGrade.offset.y) * 4;
      const warmthBias = primaryGrade.lift.x * .12 + primaryGrade.gamma.x * .17 + primaryGrade.gain.x * .16 + primaryGrade.offset.x * .08;
      const level = (primaryGrade.lift.master + primaryGrade.gamma.master + primaryGrade.gain.master + primaryGrade.offset.master) * .025;
      return "brightness(" + ((Number(a.brightness) || 100) + level) + "%) contrast(" + (Number(a.contrast) || 100) + "%) saturate(" + (Number(a.saturation) || 100) + "%) sepia(" + clamp(warmth + Math.max(0,warmthBias),0,.4) + ") hue-rotate(" + (hue + hueBias) + "deg)";
    }
    return "brightness(" + (Number(a.brightness) || 100) + "%) contrast(" + (Number(a.contrast) || 100) + "%) saturate(" + (Number(a.saturation) || 100) + "%) sepia(" + warmth + ") hue-rotate(" + hue + "deg)";
  }

  function drawTextLayer(context, layer) {
    if (!layer || !layer.text || !layer.bounds) return;
    const bounds = layer.bounds;
    const x = bounds.x + bounds.width / 2 + (Number(layer.offsetX) || 0) * bounds.width / 100;
    const y = bounds.y + bounds.height / 2 + (Number(layer.offsetY) || 0) * bounds.height / 100;
    const size = clamp(layer.fontSize, 8, 260);
    context.save();
    context.font = (layer.weight || "700") + " " + size + "px " + (layer.font || "Arial, sans-serif");
    context.fillStyle = layer.color || "#202020";
    context.textAlign = layer.align || "center";
    context.textBaseline = "middle";
    context.shadowColor = layer.shadow ? "rgba(0,0,0,.25)" : "transparent";
    context.shadowBlur = layer.shadow ? 2 : 0;
    const lines = String(layer.text).split(/\r?\n/);
    const lineHeight = size * 1.12;
    const totalHeight = lines.length * lineHeight;
    lines.forEach((line, index) => {
      const yy = y - totalHeight / 2 + lineHeight * (index + .5);
      context.fillText(line, x, yy, Math.max(4, bounds.width - 8));
    });
    context.restore();
  }

  function drawStickerLayer(context, layer) {
    if (!layer) return;
    const image = layer.canvas || layer.image;
    if (!image) return;
    const width = Math.max(1, Number(layer.width) || 1);
    const height = Math.max(1, Number(layer.height) || 1);
    const x = Number(layer.x) || 0;
    const y = Number(layer.y) || 0;
    context.save();
    context.globalAlpha = clamp(layer.opacity ?? 1, 0.05, 1);
    context.translate(x + width / 2, y + height / 2);
    context.rotate((Number(layer.rotation) || 0) * Math.PI / 180);
    context.drawImage(image, -width / 2, -height / 2, width, height);
    context.restore();
  }

  function render() {
    if (!imageWidth || !imageHeight || destroyed || document.hidden) return;
    displayContext.clearRect(0, 0, imageWidth, imageHeight);
    displayContext.save();
    displayContext.filter = filterString();
    displayContext.drawImage(baseCanvas, 0, 0);
    displayContext.restore();
    stickerLayers.forEach((layer) => drawStickerLayer(displayContext, layer));
    textLayers.forEach((layer) => drawTextLayer(displayContext, layer));
    overlayContext.clearRect(0, 0, imageWidth, imageHeight);
    maskTintCanvas.width = imageWidth;
    maskTintCanvas.height = imageHeight;
    maskTintContext.clearRect(0, 0, imageWidth, imageHeight);
    maskTintContext.drawImage(maskCanvas, 0, 0);
    maskTintContext.globalCompositeOperation = "source-in";
    maskTintContext.fillStyle = "rgba(255,75,105,.48)";
    maskTintContext.fillRect(0, 0, imageWidth, imageHeight);
    maskTintContext.globalCompositeOperation = "source-over";
    overlayContext.drawImage(maskTintCanvas, 0, 0);
    if (selection) {
      overlayContext.save();
      overlayContext.fillStyle = cropMode ? "rgba(0,0,0,.04)" : "rgba(157,140,255,.08)";
      overlayContext.fillRect(selection.x, selection.y, selection.width, selection.height);
      overlayContext.setLineDash([9, 5]);
      overlayContext.lineWidth = Math.max(1, imageWidth / 1400);
      overlayContext.strokeStyle = cropMode ? "#7dd3fc" : "#c4b5fd";
      overlayContext.strokeRect(selection.x + .5, selection.y + .5, selection.width, selection.height);
      overlayContext.restore();
    }
    if (cropMode && selection.width > 12 && selection.height > 12) {
      overlayContext.save();
      overlayContext.setLineDash([]);
      overlayContext.strokeStyle = "rgba(255,255,255,.62)";
      overlayContext.lineWidth = Math.max(1,imageWidth/2200);
      for(let i=1;i<=2;i++){
        const gx=selection.x+selection.width*i/3, gy=selection.y+selection.height*i/3;
        overlayContext.beginPath();overlayContext.moveTo(gx,selection.y);overlayContext.lineTo(gx,selection.y+selection.height);overlayContext.stroke();
        overlayContext.beginPath();overlayContext.moveTo(selection.x,gy);overlayContext.lineTo(selection.x+selection.width,gy);overlayContext.stroke();
      }
      overlayContext.restore();
    }
    if (gridEnabled) {
      overlayContext.save();
      overlayContext.setLineDash([]);
      overlayContext.strokeStyle = "rgba(255,255,255,.28)";
      overlayContext.lineWidth = Math.max(1, imageWidth / 2600);
      for (let i = 1; i <= 2; i++) {
        const gx = imageWidth * i / 3, gy = imageHeight * i / 3;
        overlayContext.beginPath(); overlayContext.moveTo(gx,0); overlayContext.lineTo(gx,imageHeight); overlayContext.stroke();
        overlayContext.beginPath(); overlayContext.moveTo(0,gy); overlayContext.lineTo(imageWidth,gy); overlayContext.stroke();
      }
      overlayContext.restore();
    }
    const textSelection = selectedTextLayer();
    const stickerSelection = selectedStickerLayer();
    const elementBounds = textSelection
      ? { x: textSelection.bounds.x, y: textSelection.bounds.y, width: textSelection.bounds.width, height: textSelection.bounds.height }
      : stickerSelection ? { x: stickerSelection.x, y: stickerSelection.y, width: stickerSelection.width, height: stickerSelection.height } : null;
    if (elementBounds) {
      overlayContext.save();
      overlayContext.setLineDash([5, 3]);
      overlayContext.strokeStyle = "#67e8f9";
      overlayContext.lineWidth = Math.max(1.5, imageWidth / 1800);
      overlayContext.strokeRect(elementBounds.x, elementBounds.y, elementBounds.width, elementBounds.height);
      overlayContext.restore();
    }
    if (gradeRenderer) {
      const ok = gradeRenderer.render(displayCanvas, primaryGrade, currentAdjustments);
      gradeCanvas.classList.toggle("hidden", !ok);
    } else {
      const context = gradeCanvas.getContext("2d");
      if (context) {
        context.clearRect(0,0,imageWidth,imageHeight);
        context.filter = "sepia(" + clamp(Math.max(0,primaryGrade.gamma.x*.17+primaryGrade.gain.x*.16),0,.35) + ") hue-rotate(" + ((primaryGrade.lift.y+primaryGrade.gamma.y+primaryGrade.gain.y+primaryGrade.offset.y)*5) + "deg) saturate(" + (100+Math.abs(primaryGrade.gamma.x+primaryGrade.gain.x)*24) + "%)";
        context.drawImage(displayCanvas,0,0);
        context.filter = "none";
      }
    }
    updateLayerList();
    if(activeStudioPanel==="scopes")renderScopes();
  }

  const scopeSampleCanvas=document.createElement("canvas");
  scopeSampleCanvas.width=96;
  scopeSampleCanvas.height=96;
  const scopeSampleContext=scopeSampleCanvas.getContext("2d",{willReadFrequently:true});
  function renderScopes(){
    const canvas=q("[data-cs-scope-canvas]");
    const stats=q("[data-cs-scope-stats]");
    const context=canvas?.getContext("2d");
    if(!canvas||!context)return;
    const width=canvas.width,height=canvas.height;
    context.clearRect(0,0,width,height);
    context.fillStyle="#0b1018";context.fillRect(0,0,width,height);
    context.strokeStyle="rgba(180,196,218,.12)";context.lineWidth=1;
    for(let i=1;i<4;i++){
      const x=Math.round(width*i/4),y=Math.round(height*i/4);
      context.beginPath();context.moveTo(x,0);context.lineTo(x,height);context.stroke();
      context.beginPath();context.moveTo(0,y);context.lineTo(width,y);context.stroke();
    }
    if(!imageWidth||!imageHeight){
      if(stats)stats.textContent="Open an image to inspect its tonal distribution.";
      return;
    }
    try{
      const source=gradeRenderer&&!gradeCanvas.classList.contains("hidden")?gradeCanvas:displayCanvas;
      scopeSampleContext.clearRect(0,0,96,96);
      scopeSampleContext.drawImage(source,0,0,96,96);
      const pixels=scopeSampleContext.getImageData(0,0,96,96).data;
      const bins={r:new Uint32Array(64),g:new Uint32Array(64),b:new Uint32Array(64),y:new Uint32Array(64)};
      let shadows=0,highlights=0,visible=0;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]<12)continue;
        const red=pixels[i],green=pixels[i+1],blue=pixels[i+2];
        const luminance=.2126*red+.7152*green+.0722*blue;
        bins.r[Math.min(63,Math.floor(red/4))]++;
        bins.g[Math.min(63,Math.floor(green/4))]++;
        bins.b[Math.min(63,Math.floor(blue/4))]++;
        bins.y[Math.min(63,Math.floor(luminance/4))]++;
        if(luminance<12)shadows++;
        if(luminance>244)highlights++;
        visible++;
      }
      const groups=scopeMode==="luma"?[bins.y]:[bins.r,bins.g,bins.b];
      const max=Math.max(1,...groups.flatMap(values=>Array.from(values)));
      if(scopeMode==="luma"){
        bins.y.forEach((value,index)=>{
          const x=index*width/64;
          const barHeight=value/max*(height-12);
          context.fillStyle="rgba(221,231,244,.82)";
          context.fillRect(x,height-barHeight,Math.ceil(width/64)+1,barHeight);
        });
      }else{
        const drawLine=(values,color)=>{
          context.beginPath();
          values.forEach((value,index)=>{
            const x=index/(values.length-1)*width;
            const y=height-5-(value/max)*(height-13);
            if(index===0)context.moveTo(x,y);else context.lineTo(x,y);
          });
          context.strokeStyle=color;context.lineWidth=1.7;context.stroke();
        };
        drawLine(bins.r,"rgba(255,91,105,.95)");
        drawLine(bins.g,"rgba(85,220,148,.92)");
        drawLine(bins.b,"rgba(92,160,255,.95)");
      }
      if(stats)stats.textContent="96 × 96 sample · "+visible+" pixels · shadows "+Math.round(shadows/Math.max(1,visible)*100)+"% · highlights "+Math.round(highlights/Math.max(1,visible)*100)+"%";
    }catch(error){
      if(stats)stats.textContent="Scope sampling is unavailable for this image source in this browser.";
    }
  }

  function updateLayerList() {
    const layers = q("[data-cs-layers]");
    const rows = ['<button type="button" class="cs-layer ' + (!selectedLayerId && !selectedStickerId ? "active" : "") + '" data-cs-layer-base><i class="fa-regular fa-image"></i><span>' + esc(sourceName || "Image layer") + "</span></button>"];
    stickerLayers.forEach((layer) => {
      rows.push('<button type="button" class="cs-layer ' + (selectedStickerId === layer.id ? "active" : "") + '" data-cs-layer-sticker="' + esc(layer.id) + '"><i class="fa-regular fa-note-sticky"></i><span>' + esc(layer.name || "Sticker") + '</span></button>');
    });
    textLayers.forEach((layer) => {
      rows.push('<button type="button" class="cs-layer ' + (selectedLayerId === layer.id ? "active" : "") + '" data-cs-layer="' + esc(layer.id) + '"><i class="fa-solid fa-font"></i><span>' + esc(layer.text || "Text layer") + '</span><i class="fa-solid fa-ellipsis"></i></button>');
    });
    layers.innerHTML = rows.join("");
    q("[data-cs-layer-count]").textContent = String(1 + textLayers.length + stickerLayers.length);
    layers.querySelector("[data-cs-layer-base]")?.addEventListener("click", () => {
      selectedLayerId = "";
      selectedStickerId = "";
      q("[data-cs-text-panel]").classList.add("hidden");
      q("[data-cs-sticker-panel]").classList.add("hidden");
      q("[data-cs-selection-popover]").classList.add("hidden");
      render();
    });
    layers.querySelectorAll("[data-cs-layer]").forEach((button) => button.addEventListener("click", () => {
      selectedLayerId = button.dataset.csLayer;
      selectedStickerId = "";
      const layer = textLayers.find((item) => item.id === selectedLayerId);
      if (layer) { bindTextLayer(layer); showElementPopover("text", layer); }
      q("[data-cs-sticker-panel]").classList.add("hidden");
      q("[data-cs-text-panel]").classList.remove("hidden");
      render();
    }));
    layers.querySelectorAll("[data-cs-layer-sticker]").forEach((button) => button.addEventListener("click", () => {
      selectedStickerId = button.dataset.csLayerSticker;
      selectedLayerId = "";
      const layer = stickerLayers.find((item) => item.id === selectedStickerId);
      if (layer) { bindStickerLayer(layer); showElementPopover("sticker", layer); }
      q("[data-cs-text-panel]").classList.add("hidden");
      q("[data-cs-sticker-panel]").classList.remove("hidden");
      render();
    }));
  }

  function selectedTextLayer() {
    return textLayers.find((layer) => layer.id === selectedLayerId) || null;
  }

  function selectedStickerLayer() {
    return stickerLayers.find((layer) => layer.id === selectedStickerId) || null;
  }

  function resetSelectionPopoverActions() {
    ["[data-cs-action-detect]", "[data-cs-action-remove]", "[data-cs-action-replace]", "[data-cs-action-duplicate]"].forEach((selector) => {
      q(selector).hidden = false;
    });
    q("[data-cs-action-delete-element]").classList.add("hidden");
    q("[data-cs-suggestions]").hidden = false;
  }

  function showElementPopover(type, layer) {
    const popover = q("[data-cs-selection-popover]");
    resetSelectionPopoverActions();
    ["[data-cs-action-detect]", "[data-cs-action-remove]", "[data-cs-action-replace]", "[data-cs-action-duplicate]"].forEach((selector) => {
      q(selector).hidden = true;
    });
    q("[data-cs-suggestions]").hidden = true;
    q("[data-cs-action-delete-element]").classList.remove("hidden");
    q("[data-cs-selection-title]").textContent = (type === "text" ? "Text box selected" : "Sticker selected");
    q("[data-cs-selection-status]").textContent = (layer?.text || layer?.name || (type === "text" ? "Text layer" : "Sticker")) + " · drag to reposition, or delete this element.";
    popover.dataset.context = "element";
    popover.classList.remove("hidden");
  }

  function clearElementSelection() {
    selectedLayerId = "";
    selectedStickerId = "";
    q("[data-cs-text-panel]").classList.add("hidden");
    q("[data-cs-delete-text]").classList.add("hidden");
    q("[data-cs-sticker-panel]").classList.add("hidden");
    q("[data-cs-selection-popover]").classList.add("hidden");
  }

  function hitTestElement(point) {
    for (let i = textLayers.length - 1; i >= 0; i--) {
      const layer = textLayers[i];
      const bounds = layer.bounds;
      const x = bounds.x + (Number(layer.offsetX) || 0) * bounds.width / 100;
      const y = bounds.y + (Number(layer.offsetY) || 0) * bounds.height / 100;
      if (point.x >= x && point.x <= x + bounds.width && point.y >= y && point.y <= y + bounds.height) {
        return { type: "text", layer };
      }
    }
    for (let i = stickerLayers.length - 1; i >= 0; i--) {
      const layer = stickerLayers[i];
      const width = Math.max(1, Number(layer.width) || 1);
      const height = Math.max(1, Number(layer.height) || 1);
      const cx = (Number(layer.x) || 0) + width / 2;
      const cy = (Number(layer.y) || 0) + height / 2;
      const radians = -(Number(layer.rotation) || 0) * Math.PI / 180;
      const dx = point.x - cx;
      const dy = point.y - cy;
      const localX = dx * Math.cos(radians) - dy * Math.sin(radians) + width / 2;
      const localY = dx * Math.sin(radians) + dy * Math.cos(radians) + height / 2;
      if (localX >= 0 && localX <= width && localY >= 0 && localY <= height) {
        return { type: "sticker", layer };
      }
    }
    return null;
  }

  function selectElementAt(point) {
    const hit = hitTestElement(point);
    if (!hit) {
      clearElementSelection();
      render();
      return null;
    }
    if (hit.type === "text") {
      selectedLayerId = hit.layer.id;
      selectedStickerId = "";
      bindTextLayer(hit.layer);
      q("[data-cs-text-panel]").classList.remove("hidden");
      openStudioPanel("text");
      q("[data-cs-sticker-panel]").classList.add("hidden");
    } else {
      selectedStickerId = hit.layer.id;
      selectedLayerId = "";
      bindStickerLayer(hit.layer);
      q("[data-cs-sticker-panel]").classList.remove("hidden");
      openStudioPanel("sticker");
      q("[data-cs-text-panel]").classList.add("hidden");
    }
    showElementPopover(hit.type, hit.layer);
    render();
    return hit;
  }

  function deleteSelectedElement() {
    const textLayer = selectedTextLayer();
    const stickerLayer = selectedStickerLayer();
    if (!textLayer && !stickerLayer) return;
    pushHistory();
    if (textLayer) textLayers = textLayers.filter((item) => item.id !== textLayer.id);
    if (stickerLayer) {
      stickerLayer.image?.close?.();
      stickerLayers = stickerLayers.filter((item) => item.id !== stickerLayer.id);
    }
    clearElementSelection();
    updateLayerList();
    render();
    setStatus("Selected " + (textLayer ? "text" : "sticker") + " element deleted. Undo is available.");
  }

  function bindStickerLayer(layer) {
    if (!layer) return;
    const originalWidth = Math.max(1, Number(layer.baseWidth) || Number(layer.width) || 1);
    const scale = Number(layer.width) / originalWidth * 100;
    q("[data-cs-sticker-scale]").value = String(clamp(scale, 10, 260));
    q("[data-cs-sticker-rotation]").value = String(Number(layer.rotation) || 0);
    q("[data-cs-sticker-opacity]").value = String(Math.round(clamp(layer.opacity ?? 1, .05, 1) * 100));
    q("[data-cs-sticker-scale-value]").textContent = Math.round(scale) + "%";
    q("[data-cs-sticker-rotation-value]").textContent = (Number(layer.rotation) || 0) + "°";
    q("[data-cs-sticker-opacity-value]").textContent = Math.round(clamp(layer.opacity ?? 1, .05, 1) * 100) + "%";
  }

  function bindTextLayer(layer) {
    if (!layer) return;
    q("[data-cs-delete-text]").classList.remove("hidden");
    q("[data-cs-text-input]").value = layer.text || "";
    q("[data-cs-font]").value = layer.font || "Arial, sans-serif";
    q("[data-cs-weight]").value = layer.weight || "700";
    q("[data-cs-text-color]").value = layer.color || "#202020";
    q("[data-cs-text-size]").value = String(clamp(layer.fontSize, 8, 180));
    q("[data-cs-text-x]").value = String(layer.offsetX || 0);
    q("[data-cs-text-y]").value = String(layer.offsetY || 0);
    q("[data-cs-x-value]").textContent = String(layer.offsetX || 0);
    q("[data-cs-y-value]").textContent = String(layer.offsetY || 0);
    q("[data-cs-text-align]").value = layer.align || "center";
    q("[data-cs-text-case]").value = layer.textCase || "none";
  }

  function pushHistory() {
    if (!imageWidth || !imageHeight) return;
    try {
      history.push({
        width: imageWidth,
        height: imageHeight,
        image: baseContext.getImageData(0, 0, imageWidth, imageHeight),
        textLayers: textLayers.map((layer) => Object.assign({}, layer, { bounds: Object.assign({}, layer.bounds) })),
        stickerLayers: stickerLayers.map((layer) => Object.assign({}, layer)),
        adjustments: Object.assign({}, currentAdjustments),
        primaryGrade: JSON.parse(JSON.stringify(primaryGrade))
      });
      if (history.length > historyLimit) history.shift();
      redoHistory = [];
      updateHistoryButtons();
    } catch (error) {
      setStatus("Undo history is limited by available device memory.");
    }
  }

  function restoreSnapshot(snapshot) {
    if (!snapshot || !snapshot.image) return;
    if (snapshot.width && snapshot.height && (snapshot.width !== imageWidth || snapshot.height !== imageHeight)) {
      imageWidth = snapshot.width; imageHeight = snapshot.height;
      [baseCanvas, maskCanvas, displayCanvas, gradeCanvas, overlayCanvas, maskTintCanvas, colorStrokeMaskCanvas].forEach((canvas) => { canvas.width = imageWidth; canvas.height = imageHeight; });
    }
    baseContext.putImageData(snapshot.image, 0, 0);
    textLayers = snapshot.textLayers.map((layer) => Object.assign({}, layer, { bounds: Object.assign({}, layer.bounds) }));
    stickerLayers = (snapshot.stickerLayers || []).map((layer) => Object.assign({}, layer));
    currentAdjustments = Object.assign({brightness:100,contrast:100,saturation:100,warmth:0,hue:0,temperature:0,tint:0,pivot:43.5,midDetail:0}, snapshot.adjustments || {});
    Object.keys(primaryGrade).forEach((key) => Object.assign(primaryGrade[key], snapshot.primaryGrade?.[key] || {x:0,y:0,master:0}));
    syncGradeControls();
    host.querySelectorAll("[data-cs-adjust]").forEach((input) => {
      input.value = currentAdjustments[input.dataset.csAdjust];
      updateAdjustmentValue(input.dataset.csAdjust);
    });
    render();
    persistLightState();
  }

  function updateHistoryButtons() {
    q("[data-cs-undo]").disabled = history.length === 0;
    q("[data-cs-redo]").disabled = redoHistory.length === 0;
  }

  function undo() {
    if (!history.length || !imageWidth) return;
    redoHistory.push({ width: imageWidth, height: imageHeight, image: baseContext.getImageData(0, 0, imageWidth, imageHeight), textLayers: textLayers.map((layer) => Object.assign({}, layer, { bounds: Object.assign({}, layer.bounds) })), stickerLayers: stickerLayers.map((layer) => Object.assign({}, layer)), adjustments: Object.assign({}, currentAdjustments), primaryGrade: JSON.parse(JSON.stringify(primaryGrade)) });
    restoreSnapshot(history.pop());
    updateHistoryButtons();
  }

  function redo() {
    if (!redoHistory.length || !imageWidth) return;
    history.push({ width: imageWidth, height: imageHeight, image: baseContext.getImageData(0, 0, imageWidth, imageHeight), textLayers: textLayers.map((layer) => Object.assign({}, layer, { bounds: Object.assign({}, layer.bounds) })), stickerLayers: stickerLayers.map((layer) => Object.assign({}, layer)), adjustments: Object.assign({}, currentAdjustments), primaryGrade: JSON.parse(JSON.stringify(primaryGrade)) });
    restoreSnapshot(redoHistory.pop());
    updateHistoryButtons();
  }

  function resetMask() {
    if (imageWidth) maskContext.clearRect(0, 0, imageWidth, imageHeight);
    selection = null;
    lassoPoints = [];
    hideInlineTextEditor();
    q("[data-cs-selection-popover]")?.classList.add("hidden");
    render();
    q("[data-cs-mask-state]").textContent = "NO MASK";
  }

  function maskHasPixels() {
    if (!imageWidth || !imageHeight) return false;
    const pixels = maskContext.getImageData(0, 0, imageWidth, imageHeight).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 8) return true;
    return false;
  }

  function drawSelectionMask() {
    if (!selection || !imageWidth) return false;
    maskContext.clearRect(0, 0, imageWidth, imageHeight);
    maskContext.save();
    maskContext.fillStyle = "#fff";
    if (selection.points && selection.points.length > 2) {
      maskContext.beginPath();
      maskContext.moveTo(selection.points[0].x, selection.points[0].y);
      selection.points.slice(1).forEach((point) => maskContext.lineTo(point.x, point.y));
      maskContext.closePath();
      maskContext.fill();
    } else {
      maskContext.fillRect(selection.x, selection.y, selection.width, selection.height);
    }
    maskContext.restore();
    render();
    q("[data-cs-mask-state]").textContent = "SELECTED";
    return true;
  }

  function pointFromEvent(event) {
    const rect = overlayCanvas.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) * imageWidth / rect.width, 0, imageWidth),
      y: clamp((event.clientY - rect.top) * imageHeight / rect.height, 0, imageHeight)
    };
  }


  function maskBoundsFromCanvas() {
    if (!imageWidth || !imageHeight) return null;
    const pixels = maskContext.getImageData(0, 0, imageWidth, imageHeight).data;
    let minX = imageWidth, minY = imageHeight, maxX = -1, maxY = -1, count = 0;
    for (let y = 0; y < imageHeight; y++) {
      const row = y * imageWidth * 4;
      for (let x = 0; x < imageWidth; x++) {
        if (pixels[row + x * 4 + 3] <= 12) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); count++;
      }
    }
    if (maxX < minX || maxY < minY || !count) return null;
    return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, pixelCount: count };
  }

  async function loadSmartSelectionModel() {
    if (smartSegmenter) return smartSegmenter;
    if (!smartSegmenterPromise) {
      const status = q("[data-cs-resource-status]");
      status.textContent = "Downloading the optional object-selection model (about 45 MB)…";
      smartSegmenterPromise = import("https://esm.sh/@huggingface/transformers@3.8.1?bundle").then(async (module) => {
        const pipeline = module.pipeline || module.default?.pipeline;
        if (!pipeline) throw new Error("Transformers.js could not be initialized.");
        const progress_callback = (event) => {
          if (!event || destroyed) return;
          const file = event.file || event.name || "AI model";
          const loaded = Number(event.loaded || 0), total = Number(event.total || 0);
          if (total > 0) {
            const message = "Downloading " + file + " · " + Math.round(loaded / total * 100) + "%";
            status.textContent = message;
            q("[data-cs-selection-status]").textContent = message + " — your manual mask is preserved.";
          }
        };
        const device = navigator.gpu ? "webgpu" : "wasm";
        try {
          return await pipeline("image-segmentation", "Xenova/detr-resnet-50-panoptic", { dtype: "q8", device, progress_callback });
        } catch (error) {
          if (device !== "webgpu") throw error;
          status.textContent = "GPU model setup failed; switching to the compatible WASM engine…";
          return pipeline("image-segmentation", "Xenova/detr-resnet-50-panoptic", { dtype: "q8", device: "wasm", progress_callback });
        }
      }).then((pipeline) => {
        smartSegmenter = pipeline;
        slotState.params.smartSelection = true;
        persistLightState();
        q("[data-cs-resource-status]").textContent = "Smart object selection is ready and cached in this browser.";
        return pipeline;
      }).catch((error) => {
        smartSegmenterPromise = null;
        q("[data-cs-resource-status]").textContent = "Smart selection could not be loaded: " + (error?.message || "download failed") + ". Manual masks still work.";
        throw error;
      });
    }
    return smartSegmenterPromise;
  }

  function selectionRegion(bounds) {
    const pad = Math.max(24, Math.round(Math.max(bounds.width, bounds.height) * .2));
    const x = Math.max(0, bounds.x - pad);
    const y = Math.max(0, bounds.y - pad);
    const right = Math.min(imageWidth, bounds.x + bounds.width + pad);
    const bottom = Math.min(imageHeight, bounds.y + bounds.height + pad);
    return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
  }

  async function detectSmartObjects() {
    if (!maskHasPixels() && selection) drawSelectionMask();
    const bounds = maskBoundsFromCanvas();
    if (!bounds) {
      q("[data-cs-selection-status]").textContent = "Paint, lasso or select an area first.";
      return;
    }
    const status = q("[data-cs-selection-status]");
    const suggestionHost = q("[data-cs-suggestions]");
    status.textContent = "Preparing object detection…";
    suggestionHost.innerHTML = "";
    try {
      const segmenter = await loadSmartSelectionModel();
      const region = selectionRegion(bounds);
      const maxSide = 1280;
      const scale = Math.min(1, maxSide / Math.max(region.width, region.height));
      const crop = document.createElement("canvas");
      crop.width = Math.max(1, Math.round(region.width * scale));
      crop.height = Math.max(1, Math.round(region.height * scale));
      crop.getContext("2d").drawImage(baseCanvas, region.x, region.y, region.width, region.height, 0, 0, crop.width, crop.height);
      status.textContent = "Finding objects inside your selection…";
      const cropBlob = await new Promise((resolve, reject) => crop.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not prepare the selected image region.")), "image/png"));
      const cropUrl = URL.createObjectURL(cropBlob);
      let outputs;
      try {
        outputs = await segmenter(cropUrl, { threshold: .2, mask_threshold: .42, subtask: "panoptic" });
      } finally {
        URL.revokeObjectURL(cropUrl);
      }
      const manual = maskContext.getImageData(region.x, region.y, region.width, region.height).data;
      const candidates = [];
      for (const output of (Array.isArray(outputs) ? outputs : [outputs])) {
        if (!output?.mask?.toCanvas) continue;
        const maskCanvas = output.mask.toCanvas();
        const scaledMask = document.createElement("canvas");
        scaledMask.width = region.width;
        scaledMask.height = region.height;
        const scaledContext = scaledMask.getContext("2d", { willReadFrequently: true });
        scaledContext.drawImage(maskCanvas, 0, 0, region.width, region.height);
        const pixels = scaledContext.getImageData(0, 0, region.width, region.height).data;
        let overlap = 0, manualCount = 0, segmentCount = 0;
        for (let i = 0; i < region.width * region.height; i++) {
          const manualAlpha = manual[i * 4 + 3];
          const segmentAlpha = Math.max(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);
          const inManual = manualAlpha > 16;
          const inSegment = segmentAlpha > 96;
          if (inManual) manualCount++;
          if (inSegment) segmentCount++;
          if (inManual && inSegment) overlap++;
        }
        if (!segmentCount || !overlap) continue;
        const overlapRatio = overlap / Math.max(1, Math.min(manualCount, segmentCount));
        if (overlapRatio < .12) continue;
        const fullMask = document.createElement("canvas");
        fullMask.width = imageWidth;
        fullMask.height = imageHeight;
        fullMask.getContext("2d").drawImage(scaledMask, region.x, region.y);
        candidates.push({
          label: String(output.label || "Detected subject"),
          score: Number(output.score) || 0,
          overlap: overlapRatio,
          maskCanvas: fullMask,
          pixelCount: segmentCount
        });
      }
      candidates.sort((a, b) => (b.overlap * (.5 + b.score)) - (a.overlap * (.5 + a.score)));
      detectedSegments = candidates.slice(0, 6);
      if (!detectedSegments.length) {
        status.textContent = "No clear object boundary matched this mask. Your hand-painted selection is preserved, so you can still remove, replace or duplicate it.";
        return;
      }
      suggestionHost.innerHTML = detectedSegments.map((item, index) =>
        '<button type="button" class="cs-suggestion" data-cs-segment="' + index + '">' +
        esc(item.label) + ' · ' + Math.round(item.overlap * 100) + '% match</button>'
      ).join("");
      suggestionHost.querySelectorAll("[data-cs-segment]").forEach((button) => button.addEventListener("click", () => applyDetectedSegment(Number(button.dataset.csSegment))));
      status.textContent = "Found " + detectedSegments.length + " possible element" + (detectedSegments.length === 1 ? "" : "s") + ". Pick one to snap your mask to its detected edges.";
      applyDetectedSegment(0);
    } catch (error) {
      status.textContent = "Smart detection could not complete: " + (error?.message || "model unavailable") + ". Your original mask is still ready for the actions below.";
    }
  }

  function applyDetectedSegment(index) {
    const candidate = detectedSegments[index];
    if (!candidate?.maskCanvas) return;
    maskContext.clearRect(0, 0, imageWidth, imageHeight);
    maskContext.drawImage(candidate.maskCanvas, 0, 0);
    selection = maskBoundsFromCanvas();
    q("[data-cs-suggestions]").querySelectorAll("[data-cs-segment]").forEach((button) => {
      button.classList.toggle("is-active", Number(button.dataset.csSegment) === index);
    });
    q("[data-cs-selection-title]").textContent = candidate.label + " selected";
    q("[data-cs-selection-status]").textContent = "Smart mask applied · " + Math.round(candidate.overlap * 100) + "% overlap with your brush/shape. You can now remove, replace or duplicate the detected object.";
    q("[data-cs-mask-state]").textContent = "SMART MASK";
    render();
  }

  function showSelectionActions() {
    if (!maskHasPixels()) return;
    const bounds = maskBoundsFromCanvas();
    if (bounds) selection = bounds;
    resetSelectionPopoverActions();
    q("[data-cs-selection-title]").textContent = "Selection ready";
    q("[data-cs-selection-status]").textContent = smartSegmenter
      ? "Detecting possible elements inside your mask…"
      : "Mask complete. Tap Find object to download and run smart selection (~45 MB), or use the manual mask actions now.";
    q("[data-cs-selection-popover]").classList.remove("hidden");
  }

  async function finishSelectionWorkflow() {
    if (selection && !maskHasPixels()) drawSelectionMask();
    if (!maskHasPixels()) return;
    showSelectionActions();
    // Avoid starting a large model download just because the user painted a mask.
    // Once enabled, object detection runs automatically on subsequent selections.
    if (smartSegmenter || slotState.params?.smartSelection) detectSmartObjects();
  }

  async function decodeStickerImage(blob) {
    if (typeof createImageBitmap === "function") {
      try { return await createImageBitmap(blob); } catch (error) { /* use image element below */ }
    }
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("The selected image could not be decoded."));
        image.src = url;
      });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  function addStickerLayer(image, name, bounds = null, offset = null) {
    if (!image || !imageWidth) return;
    pushHistory();
    const naturalWidth = Number(image.width || image.naturalWidth) || 1;
    const naturalHeight = Number(image.height || image.naturalHeight) || 1;
    const box = bounds || { x: imageWidth * .36, y: imageHeight * .34, width: imageWidth * .28, height: imageHeight * .28 };
    const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight);
    const width = Math.max(12, naturalWidth * scale);
    const height = Math.max(12, naturalHeight * scale);
    const layer = {
      id: "sticker-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      name: name || "Sticker",
      image,
      x: (Number(box.x) || 0) + (Number(offset?.x) || 0),
      y: (Number(box.y) || 0) + (Number(offset?.y) || 0),
      width,
      height,
      baseWidth: width,
      baseHeight: height,
      rotation: 0,
      opacity: 1
    };
    stickerLayers.push(layer);
    selectedStickerId = layer.id;
    selectedLayerId = "";
    bindStickerLayer(layer);
    q("[data-cs-sticker-panel]").classList.remove("hidden");
    openStudioPanel("sticker");
    q("[data-cs-text-panel]").classList.add("hidden");
    updateLayerList();
    showElementPopover("sticker", layer);
    render();
    setStatus("Sticker added as an editable image layer. Drag it into place or delete it from the element pop-up.");
  }

  async function importSticker(file) {
    if (!file || !imageWidth) return;
    try {
      const bitmap = await decodeStickerImage(file);
      try {
        await addFilesToProject(projectId, [{ file, role: "creative-sticker" }], { silent: true });
      } catch (error) {
        // Keep the imported sticker available in the current editor even if project storage is full.
      }
      addStickerLayer(bitmap, file.name);
      refreshProjectFiles();
    } catch (error) {
      onToast("Could not add sticker: " + (error?.message || "unsupported image"), "error");
    }
  }

  function duplicateSelectionAsSticker() {
    if (!maskHasPixels()) return onToast("Select an object first.", "error");
    const bounds = maskBoundsFromCanvas();
    if (!bounds) return;
    const crop = document.createElement("canvas");
    crop.width = bounds.width;
    crop.height = bounds.height;
    const context = crop.getContext("2d");
    context.drawImage(baseCanvas, bounds.x, bounds.y, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
    context.globalCompositeOperation = "destination-in";
    context.drawImage(maskCanvas, bounds.x, bounds.y, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
    context.globalCompositeOperation = "source-over";
    const dx = imageWidth * .045;
    const dy = -imageHeight * .035;
    addStickerLayer(crop, "Duplicated selection", bounds, { x: dx, y: dy });
    q("[data-cs-selection-popover]").classList.add("hidden");
    resetMask();
    setStatus("Selected pixels duplicated as a movable sticker layer.");
  }

  async function replaceSelectionWithImage(file) {
    if (!file || !maskHasPixels()) return onToast("Select an object before replacing it.", "error");
    const bounds = maskBoundsFromCanvas();
    if (!bounds) return;
    setBusy(true, "Replacing selected pixels…");
    try {
      const bitmap = await decodeStickerImage(file);
      const crop = document.createElement("canvas");
      crop.width = bounds.width;
      crop.height = bounds.height;
      const cropContext = crop.getContext("2d", { willReadFrequently: true });
      cropContext.drawImage(bitmap, 0, 0, bounds.width, bounds.height);
      const replacement = cropContext.getImageData(0, 0, bounds.width, bounds.height).data;
      const base = baseContext.getImageData(0, 0, imageWidth, imageHeight);
      const mask = maskContext.getImageData(0, 0, imageWidth, imageHeight).data;
      for (let y = 0; y < bounds.height; y++) {
        for (let x = 0; x < bounds.width; x++) {
          const local = (y * bounds.width + x) * 4;
          const target = ((bounds.y + y) * imageWidth + bounds.x + x) * 4;
          const amount = (mask[target + 3] / 255) * (replacement[local + 3] / 255);
          if (amount <= 0) continue;
          const targetAlpha = base.data[target + 3] / 255;
          const outAlpha = amount + targetAlpha * (1 - amount);
          if (outAlpha <= 0) continue;
          for (let channel = 0; channel < 3; channel++) {
            base.data[target + channel] = Math.round((replacement[local + channel] * amount + base.data[target + channel] * targetAlpha * (1 - amount)) / outAlpha);
          }
          base.data[target + 3] = Math.round(outAlpha * 255);
        }
      }
      pushHistory();
      baseContext.putImageData(base, 0, 0);
      try { await addFilesToProject(projectId, [{ file, role: "creative-replacement" }], { silent: true }); } catch (error) {}
      q("[data-cs-selection-popover]").classList.add("hidden");
      resetMask();
      render();
      refreshProjectFiles();
      setStatus("Selected pixels replaced with the imported image. Use a softer mask or repaint edges for a cleaner join.");
      onToast("Selected object replaced.");
      bitmap.close?.();
    } catch (error) {
      onToast("Could not replace the selection: " + (error?.message || "image operation failed"), "error");
      setStatus("Replace failed. The original selection is still available.");
    } finally {
      setBusy(false);
    }
  }

  async function loadBlob(blob, name, fileId) {
    if (!blob || destroyed) return;
    if (!/^image\//i.test(blob.type || "") && !/\.(png|jpe?g|webp|avif|heic|heif|tiff?|bmp|gif|psd|psb)$/i.test(name || "")) {
      onToast("Choose an image file to edit.", "error");
      return;
    }
    setBusy(true, "Opening image…");
    try {
      let bitmap;
      try {
        if (typeof createImageBitmap === "function") bitmap = await createImageBitmap(blob);
        else throw new Error("Native bitmap decoding is unavailable.");
      } catch (nativeError) {
        setStatus("Trying the local advanced image decoder…");
        const { convertMediaFile } = await import("../converter/converter-engine.js");
        const decoded = await convertMediaFile(new File([blob], name || "image", { type: blob.type || "application/octet-stream" }), {
          format: "png",
          quality: 0.96,
          onProgress: (progress) => setStatus(progress.label || "Decoding image locally…")
        });
        if (!decoded?.file) throw nativeError;
        if (typeof createImageBitmap === "function") {
          bitmap = await createImageBitmap(decoded.file);
        } else {
          const url = URL.createObjectURL(decoded.file);
          bitmap = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => {
              URL.revokeObjectURL(url);
              resolve({ width: image.naturalWidth, height: image.naturalHeight, image, close() {} });
            };
            image.onerror = () => {
              URL.revokeObjectURL(url);
              reject(new Error("The converted image could not be decoded."));
            };
            image.src = url;
          });
        }
      }
      const maxPixels = Number(navigator.deviceMemory || 8) <= 4 ? 8000000 : 16000000;
      const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)), 8192 / bitmap.width, 8192 / bitmap.height);
      imageWidth = Math.max(1, Math.round(bitmap.width * scale));
      imageHeight = Math.max(1, Math.round(bitmap.height * scale));
      [baseCanvas, maskCanvas, displayCanvas, overlayCanvas, maskTintCanvas].forEach((canvas) => { canvas.width = imageWidth; canvas.height = imageHeight; });
      baseCanvas.getContext("2d", { willReadFrequently: true }).drawImage(bitmap.image || bitmap, 0, 0, imageWidth, imageHeight);
      bitmap.close?.();
      sourceName = String(name || "image").replace(/\.[^.]+$/, "");
      sourceFileId = String(fileId || "");
      textLayers = [];
      detectedSegments = [];
      stickerLayers.forEach((layer) => layer.image?.close?.());
      stickerLayers = [];
      selectedLayerId = "";
      selectedStickerId = "";
      history = [];
      redoHistory = [];
      currentAdjustments = { brightness: 100, contrast: 100, saturation: 100, warmth: 0, hue: 0, temperature: 0, tint: 0, pivot: 43.5, midDetail: 0 };
      Object.keys(primaryGrade).forEach(key=>Object.assign(primaryGrade[key],{x:0,y:0,master:0}));
      syncGradeControls();
      viewportZoom=1;
      host.querySelectorAll("[data-cs-adjust]").forEach((input) => { input.value = currentAdjustments[input.dataset.csAdjust]; updateAdjustmentValue(input.dataset.csAdjust); });
      resetMask();
      q("[data-cs-name]").textContent = name || "Untitled image";
      q("[data-cs-mode]").textContent = activeTool.toUpperCase();
      fitCanvas();
      if (scale < 1) setStatus("Loaded at " + imageWidth + " × " + imageHeight + " to protect device memory. The original project file is unchanged.");
      else setStatus("Opened " + (name || "image") + " · " + imageWidth + " × " + imageHeight);
      persistLightState();
    } catch (error) {
      onToast("Could not open image: " + (error?.message || "unsupported format"), "error");
      setStatus("Image could not be decoded in this browser. Try PNG, JPEG or WebP.");
    } finally {
      setBusy(false);
    }
  }

  async function loadProjectFile(fileId) {
    if (!fileId) return;
    const record = await getProjectFileRecord(fileId);
    if (!record?.blob) {
      setStatus("This project file could not be found.");
      return;
    }
    await loadBlob(record.blob, record.name, record.id);
  }

  function refreshProjectFiles() {
    const items = getFiles().filter((file) => {
      const role = String(file.role || "").toLowerCase();
      const path = String(file.folderPath || file.path || "").replace(/\\/g, "/");
      if (role === "creative-suite-resource" || role === "system-resource" || path.startsWith("Creative Suite Resources/")) return false;
      return /^image\//i.test(file.type || "") || /\.(png|jpe?g|webp|avif|heic|heif|tif|tiff|bmp|gif|psd|psb)$/i.test(file.name || "");
    });
    let select = q("[data-cs-project-files]");
    if (!select) {
      select = document.createElement("select");
      select.dataset.csProjectFiles = "";
      select.className = "cs-project-files";
      select.setAttribute("aria-label", "Open image from project");
      select.innerHTML = '<option value="">Project images…</option>';
      q(".cs-brand").appendChild(select);
      select.addEventListener("change", () => loadProjectFile(select.value));
    }
    const current = sourceFileId;
    select.innerHTML = '<option value="">Project images…</option>' + items.map((file) => '<option value="' + esc(file.id) + '"' + (file.id === current ? " selected" : "") + ">" + esc(file.name) + "</option>").join("");
    refreshToolResourceStatus();
  }

  async function importLocalFile(file) {
    if (!file) return;
    try {
      const updated = await addFilesToProject(projectId, [{ file, role: "creative-source" }], { silent: true });
      const meta = updated?.files?.[updated.files.length - 1];
      if (!meta) throw new Error("Could not save the image into this project.");
      await loadBlob(file, file.name, meta.id);
      refreshProjectFiles();
      onToast("Image added to this project.");
    } catch (error) {
      onToast("Import failed: " + (error?.message || "storage error"), "error");
    }
  }

  function updateAdjustmentValue(key) {
    const val = Number(currentAdjustments[key]) || 0;
    const suffix = ["brightness","contrast","saturation"].includes(key) ? "%" : ["hue","temperature","tint"].includes(key) ? "°" : "";
    host.querySelectorAll('[data-cs-value="' + key + '"]').forEach(target=>{target.textContent=String(val)+suffix;});
  }

  function makeWorker() {
    if (worker) return worker;
    worker = new Worker(new URL("./creative-suite.worker.js", import.meta.url), { type: "classic" });
    worker.onmessage = (event) => {
      const data = event.data || {};
      const pending = cvPending.get(data.id);
      if (!pending) return;
      // LaMa streams tile progress before the final image result.
      if (data.progress !== undefined) {
        pending.onProgress?.(Number(data.progress) || 0, data.label || "AI fill running…");
        return;
      }
      cvPending.delete(data.id);
      if (data.error) pending.reject(new Error(data.error));
      else pending.resolve(data);
    };
    worker.onerror = (event) => {
      cvPending.forEach((pending) => pending.reject(new Error(event.message || "The image processing worker stopped.")));
      cvPending.clear();
    };
    return worker;
  }

  function inpaint(maskData, method, onProgress = null) {
    return new Promise((resolve, reject) => {
      const id = ++cvJob;
      cvPending.set(id, { resolve, reject, onProgress });
      try {
        const image = baseContext.getImageData(0, 0, imageWidth, imageHeight);
        const mask = maskData || maskContext.getImageData(0, 0, imageWidth, imageHeight);
        makeWorker().postMessage({
          id,
          width: imageWidth,
          height: imageHeight,
          image: image.data.buffer,
          mask: mask.data.buffer,
          radius: clamp(brushSize / 7, 2, 12),
          edgeExpand: clamp(Math.round(brushSize * (imageWidth / Math.max(1, overlayCanvas.getBoundingClientRect().width)) * .12), 2, 12),
          method: method || host.dataset.inpaintMethod || "lama"
        }, [image.data.buffer, mask.data.buffer]);
      } catch (error) {
        cvPending.delete(id);
        reject(error);
      }
    });
  }

  function preloadLamaModel() {
    return new Promise((resolve, reject) => {
      const id = ++cvJob;
      cvPending.set(id, { resolve, reject, onProgress: null });
      try {
        makeWorker().postMessage({ id, type: "preload-lama" });
      } catch (error) {
        cvPending.delete(id);
        reject(error);
      }
    });
  }

  async function removeMarkedArea(method) {
    if (!imageWidth || isBusy) return;
    if (!maskHasPixels()) drawSelectionMask();
    if (!maskHasPixels()) {
      onToast("Paint or select the area to remove first.", "error");
      return;
    }
    const bounds = maskBoundsFromCanvas();
    const coverage = bounds ? bounds.pixelCount / Math.max(1, imageWidth * imageHeight) : 1;
    const requestedMethod = method || "auto";
    // Prefer the generative LaMa model for auto removal even on small masks; fast Telea remains explicit.
    const inpaintMethod = requestedMethod === "auto" ? (host.dataset.inpaintMethod || "lama") : requestedMethod;
    setBusy(true, inpaintMethod === "lama" ? "Preparing local AI fill…" : "Using fast local inpainting…");
    pushHistory();
    try {
      const result = await inpaint(null, inpaintMethod, (progress, label) => {
        setStatus(label || ("AI fill " + Math.round(progress) + "%"));
      });
      const pixels = new Uint8ClampedArray(result.image);
      baseContext.putImageData(new ImageData(pixels, imageWidth, imageHeight), 0, 0);
      resetMask();
      render();
      q("[data-cs-selection-popover]").classList.add("hidden");
      setStatus(result.warning || ("Area removed with " + (result.engine || "local inpainting") + ". Inspect the edge and refine the mask if needed."));
      persistLightState();
    } catch (error) {
      setStatus("Object removal failed: " + (error?.message || "worker unavailable"));
      onToast("Object removal could not run. Check the connection for the OpenCV processing engine and retry.", "error");
    } finally {
      setBusy(false);
    }
  }

  function estimateTextColor(bounds) {
    const x = clamp(Math.round(bounds.x), 0, imageWidth - 1);
    const y = clamp(Math.round(bounds.y), 0, imageHeight - 1);
    const width = clamp(Math.round(bounds.width), 1, imageWidth - x);
    const height = clamp(Math.round(bounds.height), 1, imageHeight - y);
    const data = baseContext.getImageData(x, y, width, height).data;
    let luminance = 0, total = 0;
    const step = Math.max(1, Math.floor(data.length / 16000 / 4));
    for (let i = 0; i < data.length; i += step * 4) {
      luminance += .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
      total++;
    }
    const average = total ? luminance / total : 160;
    return average > 145 ? "#202020" : "#ffffff";
  }

  function addTextLayer(bounds, eraseFirst) {
    if (!bounds || bounds.width < 2 || bounds.height < 2) {
      onToast("Draw a rectangle around the text area first.", "error");
      return;
    }
    if (!bounds) bounds = { x: imageWidth * .15, y: imageHeight * .38, width: imageWidth * .7, height: imageHeight * .22 };
    let replacement = String(q("[data-cs-text-input]").value || "").trim();
    if (!replacement) {
      replacement = "Your text";
      q("[data-cs-text-input]").value = replacement;
    }
    const layer = {
      id: "text-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      text: replacement,
      bounds: Object.assign({}, bounds),
      font: q("[data-cs-font]").value,
      weight: q("[data-cs-weight]").value,
      color: q("[data-cs-text-color]").value || estimateTextColor(bounds),
      fontSize: clamp(q("[data-cs-text-size]").value || bounds.height * .58, 8, 180),
      offsetX: Number(q("[data-cs-text-x]").value) || 0,
      offsetY: Number(q("[data-cs-text-y]").value) || 0,
      align: q("[data-cs-text-align]").value,
      textCase: q("[data-cs-text-case]").value
    };
    if (layer.textCase === "upper") layer.text = layer.text.toUpperCase();
    if (layer.textCase === "lower") layer.text = layer.text.toLowerCase();
    textLayers.push(layer);
    selectedLayerId = layer.id;
    bindTextLayer(layer);
    q("[data-cs-text-panel]").classList.remove("hidden");
    openStudioPanel("text");
    showElementPopover("text", layer);
    render();
    setStatus(eraseFirst ? "Text replaced as an editable overlay." : "Editable text layer added.");
  }

  async function replaceText() {
    if (!selection || isBusy) {
      onToast("Use the text tool or rectangle tool to select the original text area first.", "error");
      return;
    }
    const replacement = String(q("[data-cs-text-input]").value || "").trim();
    if (!replacement) {
      onToast("Type the replacement text first.", "error");
      q("[data-cs-text-input]").focus();
      return;
    }
    const bounds = { x: selection.x, y: selection.y, width: selection.width, height: selection.height };
    drawSelectionMask();
    setBusy(true, "Removing the original text before placing the replacement…");
    pushHistory();
    try {
      const result = await inpaint(null, "telea");
      baseContext.putImageData(new ImageData(new Uint8ClampedArray(result.image), imageWidth, imageHeight), 0, 0);
      resetMask();
      const guessedColor = estimateTextColor(bounds);
      if (!q("[data-cs-text-color]").dataset.userTouched) q("[data-cs-text-color]").value = guessedColor;
      const size = Math.max(12, Math.round(bounds.height * .62));
      q("[data-cs-text-size]").value = String(clamp(size, 8, 180));
      addTextLayer(bounds, true);
      render();
      setStatus("Original area filled; replacement text is editable in the Layers panel.");
    } catch (error) {
      onToast("Could not replace text: " + (error?.message || "OpenCV worker unavailable"), "error");
      setStatus("Text replacement failed. Refine the selection or retry.");
    } finally {
      setBusy(false);
    }
  }

  async function loadBackgroundModel() {
    if (backgroundPipeline) return backgroundPipeline;
    if (!modelPromise) {
      modelPromise = import("https://esm.sh/@huggingface/transformers@3.8.1?bundle").then((module) => {
        const pipeline = module.pipeline || module.default?.pipeline;
        if (!pipeline) throw new Error("The browser model runtime could not be loaded.");
        return pipeline("image-segmentation", "Xenova/modnet", {
          progress_callback: (event) => {
            if (!event || destroyed) return;
            const total = Number(event.total || 0);
            const loaded = Number(event.loaded || 0);
            const fileName = event.file || event.name || "MODNet model";
            if (total > 0) aiNote.textContent = "Downloading MODNet portrait fallback · " + fileName + " · " + Math.round(loaded / total * 100) + "%";
          }
        });
      }).then((pipeline) => {
        backgroundPipeline = pipeline;
        return pipeline;
      }).catch((error) => {
        modelPromise = null;
        throw error;
      });
    }
    return modelPromise;
  }

  async function loadHighQualityCutoutModel() {
    if (highQualityCutoutPipeline) return highQualityCutoutPipeline;
    if (!navigator.gpu) {
      throw new Error("The HD BiRefNet model needs WebGPU. Use the automatic MODNet portrait fallback on this device.");
    }
    if (!highQualityCutoutPromise) {
      const status = q("[data-cs-resource-status]");
      status.textContent = "Downloading BiRefNet Lite 512 · FP16 model (~94 MB) and its processor files…";
      highQualityCutoutPromise = import("https://esm.sh/@huggingface/transformers@3.8.1?bundle").then(async (module) => {
        const AutoModel = module.AutoModel || module.default?.AutoModel;
        const AutoProcessor = module.AutoProcessor || module.default?.AutoProcessor;
        const RawImage = module.RawImage || module.default?.RawImage;
        if (!AutoModel || !AutoProcessor || !RawImage?.fromURL) throw new Error("Transformers.js image model components are unavailable.");
        const modelId = "vlad-grig/birefnet-lite-512";
        const progress_callback = (event) => {
          if (!event || destroyed) return;
          const fileName = event.file || event.name || "BiRefNet model";
          const loaded = Number(event.loaded || 0);
          const total = Number(event.total || 0);
          if (total > 0) {
            const message = "Downloading " + fileName + " · " + Math.round(loaded / total * 100) + "%";
            status.textContent = message;
            aiNote.textContent = message;
          }
        };
        // The mirror contains config.json AND preprocessor_config.json, unlike the
        // previous shozebDev export which caused the exact missing-file error.
        const model = await AutoModel.from_pretrained(modelId, {
          dtype: "fp16",
          device: "webgpu",
          progress_callback
        });
        const processor = await AutoProcessor.from_pretrained(modelId, { progress_callback });
        return { model, processor, RawImage };
      }).then((model) => {
        highQualityCutoutPipeline = model;
        slotState.params = Object.assign({}, slotState.params, { highQualityCutout: true });
        persistLightState();
        status.textContent = "BiRefNet Lite HD is ready and cached for this browser.";
        aiNote.textContent = "HD foreground model ready · WebGPU · 512 px model input · original output size retained.";
        return model;
      }).catch((error) => {
        highQualityCutoutPromise = null;
        status.textContent = "HD model unavailable: " + (error?.message || "download failed");
        throw error;
      });
    }
    return highQualityCutoutPromise;
  }

  function matteCanvasFromOutput(output) {
    const mask = output?.mask || output?.segmentation || output;
    if (mask?.toCanvas) {
      const canvas = mask.toCanvas();
      canvas.dataset.matteMode = Number(mask.channels || 1) === 4 ? "alpha" : "luma";
      return canvas;
    }
    if (!mask?.data || !mask?.width || !mask?.height) return null;
    const width = Number(mask.width), height = Number(mask.height);
    const channels = Number(mask.channels || 1);
    const raw = new Uint8ClampedArray(mask.data);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < raw.length && j < rgba.length; i += channels, j += 4) {
      const value = channels >= 3
        ? (raw[i] * .2126 + raw[i + 1] * .7152 + raw[i + 2] * .0722)
        : raw[i];
      rgba[j] = rgba[j + 1] = rgba[j + 2] = value;
      rgba[j + 3] = 255;
    }
    context.putImageData(new ImageData(rgba, width, height), 0, 0);
    canvas.dataset.matteMode = channels === 4 ? "alpha" : "luma";
    return canvas;
  }

  function applyBackgroundMatte(matteCanvas, engineLabel) {
    if (!matteCanvas) throw new Error("The model did not return a usable foreground matte.");
    const sized = document.createElement("canvas");
    sized.width = imageWidth;
    sized.height = imageHeight;
    const sizedContext = sized.getContext("2d", { willReadFrequently: true });
    sizedContext.imageSmoothingEnabled = true;
    sizedContext.imageSmoothingQuality = "high";
    sizedContext.drawImage(matteCanvas, 0, 0, imageWidth, imageHeight);
    const mattePixels = sizedContext.getImageData(0, 0, imageWidth, imageHeight).data;
    const sourcePixels = baseContext.getImageData(0, 0, imageWidth, imageHeight);
    for (let i = 0; i < sourcePixels.data.length; i += 4) {
      const matte = matteCanvas.dataset.matteMode === "alpha"
        ? mattePixels[i + 3]
        : (mattePixels[i] * .2126 + mattePixels[i + 1] * .7152 + mattePixels[i + 2] * .0722);
      // Smooth models return a grayscale alpha matte; avoid touching source colour.
      const alpha = clamp((matte - 4) * 1.03, 0, 255);
      sourcePixels.data[i + 3] = Math.round(sourcePixels.data[i + 3] * alpha / 255);
    }
    pushHistory();
    baseContext.putImageData(sourcePixels, 0, 0);
    resetMask();
    render();
    setStatus("Background removed with " + engineLabel + ". Export PNG to keep transparency.");
    aiNote.textContent = engineLabel + " matte applied. Keep the original source file; refine edges with the erase/paint mask if needed.";
  }

  async function removeBackground() {
    if (!imageWidth || isBusy) return;
    setBusy(true, "Preparing background removal…");
    aiProgress.classList.remove("hidden");
    aiProgressBar.style.width = "4%";
    try {
      if (highQualityCutoutPipeline) {
        const sourceBlob = await new Promise((resolve, reject) => baseCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not prepare the source image.")), "image/png"));
        const sourceUrl = URL.createObjectURL(sourceBlob);
        try {
          aiNote.textContent = "Running BiRefNet Lite HD locally using WebGPU…";
          aiProgressBar.style.width = "28%";
          const { model, processor, RawImage } = highQualityCutoutPipeline;
          const rawImage = await RawImage.fromURL(sourceUrl);
          const { pixel_values } = await processor(rawImage);
          aiProgressBar.style.width = "56%";
          const prediction = await model({ input_image: pixel_values });
          const logits = prediction.logits || prediction.output_image;
          if (!logits?.[0]?.sigmoid) throw new Error("BiRefNet returned an unexpected matte tensor.");
          const matteImage = RawImage.fromTensor(logits[0].sigmoid().mul(255).to("uint8")).resize(imageWidth, imageHeight);
          const matte = matteCanvasFromOutput(matteImage);
          aiProgressBar.style.width = "88%";
          applyBackgroundMatte(matte, "BiRefNet Lite HD");
          aiProgressBar.style.width = "100%";
          return;
        } catch (highQualityError) {
          aiNote.textContent = "HD inference failed; switching to the smaller portrait fallback. " + (highQualityError?.message || "");
        } finally {
          URL.revokeObjectURL(sourceUrl);
        }
      }

      aiNote.textContent = "Loading portrait matting fallback… Download the HD cutout model above for stronger foreground separation on WebGPU.";
      const pipeline = await loadBackgroundModel();
      aiProgressBar.style.width = "32%";
      const sourceBlob = await new Promise((resolve, reject) => baseCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not read the current image.")), "image/png"));
      const url = URL.createObjectURL(sourceBlob);
      try {
        const result = await pipeline(url);
        const outputs = Array.isArray(result) ? result : [result];
        const image = outputs.find((item) => item?.mask) || outputs[0];
        const matte = matteCanvasFromOutput(image?.mask || image);
        aiProgressBar.style.width = "86%";
        applyBackgroundMatte(matte, "MODNet portrait matting");
        aiProgressBar.style.width = "100%";
        aiNote.textContent = "MODNet portrait matte applied. For non-human subjects or difficult edges, download the optional HD BiRefNet model and retry.";
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      aiNote.textContent = "Background removal unavailable: " + (error?.message || "model could not run") + ". Manual masks remain available.";
      onToast("Background removal did not complete: " + (error?.message || "model unavailable"), "error");
      setStatus("Background removal failed; your original image is unchanged.");
    } finally {
      setTimeout(() => aiProgress.classList.add("hidden"), 900);
      setBusy(false);
    }
  }

  function exportBlob(type) {
    return new Promise((resolve, reject) => {
      if (!imageWidth) return reject(new Error("Open an image first."));
      render();
      const setting = String(q("[data-cs-export-size]").value || "100");
      let scale = setting === "2048" ? Math.min(1, 2048 / Math.max(imageWidth, imageHeight)) : clamp(Number(setting) / 100, .1, 1);
      const outputWidth = Math.max(1, Math.round(imageWidth * scale));
      const outputHeight = Math.max(1, Math.round(imageHeight * scale));
      const out = document.createElement("canvas");
      out.width = outputWidth;
      out.height = outputHeight;
      const context = out.getContext("2d", { alpha: type !== "image/jpeg" });
      if (!context) return reject(new Error("Could not allocate the export canvas."));
      if (type === "image/jpeg") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, outputWidth, outputHeight);
      }
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(gradeCanvas && !gradeCanvas.classList.contains("hidden") ? gradeCanvas : displayCanvas, 0, 0, outputWidth, outputHeight);
      const quality = clamp(Number(q("[data-cs-quality]").value) / 100, .5, 1);
      out.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode " + type + ".")), type, quality);
    });
  }

  async function saveOutput(downloadOnly = false) {
    if (!imageWidth || isBusy) return;
    setBusy(true, downloadOnly ? "Rendering export for download…" : "Rendering final project image…");
    try {
      const type = q("[data-cs-format]").value || "image/png";
      const blob = await exportBlob(type);
      const ext = type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
      const name = (sourceName || "creative-edit") + "-edited-" + Date.now().toString(36) + "." + ext;
      if (downloadOnly) {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = name;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setStatus("Exported " + name + " · " + imageWidth + " × " + imageHeight + " source pixels.");
        onToast("Export download started.");
        notifyDeviceOperation({ title: "Creative Suite export complete", body: name + " is ready to use.", tag: "creative-export-" + name, route: "#room", tool: "creative-suite" });
        return;
      }
      const file = new File([blob], name, { type });
      const updated = await addFilesToProject(projectId, [{ file, role: "creative-output" }], { silent: true });
      const meta = updated?.files?.[updated.files.length - 1];
      if (!meta) throw new Error("The image was rendered but could not be saved to this project.");
      onOutput(meta);
      refreshProjectFiles();
      setStatus("Saved " + name + " to this project.");
      onToast("Saved edited image to project files.");
      notifyDeviceOperation({ title: "Creative Suite project saved", body: name + " was saved to your project files.", tag: "creative-save-" + name, route: "#room", tool: "creative-suite" });
    } catch (error) {
      onToast((downloadOnly ? "Could not export image: " : "Could not save image: ") + (error?.message || "export failed"), "error");
      setStatus("Export failed.");
    } finally {
      setBusy(false);
    }
  }


  function fitCropRect(ratio, region = null) {
    const area = region || { x: 0, y: 0, width: imageWidth, height: imageHeight };
    if (!ratio || !imageWidth || !imageHeight) return { ...area };
    let width = Math.max(1, area.width);
    let height = Math.max(1, area.height);
    if (width / height > ratio) width = height * ratio;
    else height = width / ratio;
    return {
      x: area.x + (area.width - width) / 2,
      y: area.y + (area.height - height) / 2,
      width,
      height,
    };
  }

  function updateCropSummary() {
    if (!selection) {
      q("[data-cs-crop-summary]").textContent = cropPresetName + " · draw a frame on the image";
      return;
    }
    const width = Math.round(selection.width), height = Math.round(selection.height);
    const ratioText = cropRatio ? " · " + cropRatio.toFixed(3) + ":1" : " · custom";
    q("[data-cs-crop-summary]").textContent = cropPresetName + ratioText + " · " + width + " × " + height + " px";
  }

  function applyCropPreset(ratioText, label) {
    cropMode = true;
    cropRatio = ratioText ? (() => {
      const [width, height] = ratioText.split(":").map(Number);
      return width > 0 && height > 0 ? width / height : null;
    })() : null;
    cropPresetName = label || "Custom";
    if (cropRatio) {
      const region = selection && selection.width > 1 && selection.height > 1
        ? { x: selection.x, y: selection.y, width: selection.width, height: selection.height }
        : null;
      selection = fitCropRect(cropRatio, region);
      q("[data-cs-crop-help]").textContent = "Aspect ratio preset · drag on the image to resize the frame. The crop keeps its ratio and original pixel density.";
    } else {
      selection = null;
      q("[data-cs-crop-help]").textContent = "Custom crop: drag across the image to draw any width and height. Grid guides help align the frame.";
    }
    q("[data-cs-crop-popover]").querySelectorAll("[data-cs-crop-ratio], [data-cs-crop-custom]").forEach((button) => {
      button.classList.toggle("is-active", ratioText ? button.dataset.csCropRatio === ratioText : button.hasAttribute("data-cs-crop-custom"));
    });
    setTool("crop");
    q("[data-cs-crop-popover]").classList.remove("hidden");
    updateCropSummary();
    render();
  }

  function openCropTool() {
    if (!imageWidth) return onToast("Open an image before cropping.", "error");
    cropMode = true;
    q("[data-cs-selection-popover]").classList.add("hidden");
    q("[data-cs-crop-popover]").classList.remove("hidden");
    applyCropPreset("16:9", "YouTube video");
    setStatus("Crop mode · choose a framing preset or select Custom and draw directly on the image.");
  }

  function rectFromCropDrag(startPoint, endPoint) {
    const dx = endPoint.x - startPoint.x;
    const dy = endPoint.y - startPoint.y;
    const directionX = dx < 0 ? -1 : 1;
    const directionY = dy < 0 ? -1 : 1;
    const availableWidth = directionX > 0 ? imageWidth - startPoint.x : startPoint.x;
    const availableHeight = directionY > 0 ? imageHeight - startPoint.y : startPoint.y;
    let width = Math.abs(dx);
    let height = Math.abs(dy);
    if (cropRatio) {
      if (!width && !height) return { x: startPoint.x, y: startPoint.y, width: 0, height: 0 };
      if (!height || width / Math.max(1, height) > cropRatio) height = width / cropRatio;
      else width = height * cropRatio;
      const scale = Math.min(1, availableWidth / Math.max(1, width), availableHeight / Math.max(1, height));
      width *= scale;
      height *= scale;
    }
    return {
      x: directionX > 0 ? startPoint.x : startPoint.x - width,
      y: directionY > 0 ? startPoint.y : startPoint.y - height,
      width: Math.max(0, width),
      height: Math.max(0, height),
    };
  }

  function cropToSelection() {
    if (!selection || !imageWidth) {
      onToast("Draw or choose a crop frame first.", "error");
      return;
    }
    const x = clamp(Math.round(selection.x), 0, imageWidth - 1);
    const y = clamp(Math.round(selection.y), 0, imageHeight - 1);
    const width = clamp(Math.round(selection.width), 1, imageWidth - x);
    const height = clamp(Math.round(selection.height), 1, imageHeight - y);
    if (width < 2 || height < 2) {
      onToast("The crop frame is too small. Draw a larger area.", "error");
      return;
    }

    pushHistory();
    const image = baseContext.getImageData(x, y, width, height);
    baseCanvas.width = width; baseCanvas.height = height;
    baseCanvas.getContext("2d", { willReadFrequently: true }).putImageData(image, 0, 0);
    imageWidth = width; imageHeight = height;
    [maskCanvas, displayCanvas, gradeCanvas, overlayCanvas, maskTintCanvas, colorStrokeMaskCanvas].forEach((canvas) => {
      canvas.width = width; canvas.height = height;
    });
    maskContext.clearRect(0, 0, width, height);

    textLayers = textLayers
      .filter((layer) => {
        const b = layer.bounds;
        return b.x < x + width && b.y < y + height && b.x + b.width > x && b.y + b.height > y;
      })
      .map((layer) => Object.assign({}, layer, {
        bounds: Object.assign({}, layer.bounds, { x: layer.bounds.x - x, y: layer.bounds.y - y }),
      }));
    stickerLayers = stickerLayers
      .filter((layer) => layer.x < x + width && layer.y < y + height && layer.x + layer.width > x && layer.y + layer.height > y)
      .map((layer) => Object.assign({}, layer, { x: layer.x - x, y: layer.y - y }));

    selection = null;
    cropMode = false;
    q("[data-cs-crop-popover]").classList.add("hidden");
    q("[data-cs-selection-popover]").classList.add("hidden");
    clearElementSelection();
    setTool("move");
    render();
    fitCanvas();
    setStatus("Crop applied · " + width + " × " + height + " px. Undo is available.");
  }

  function cancelCrop() {
    cropMode = false;
    selection = null;
    q("[data-cs-crop-popover]").classList.add("hidden");
    q("[data-cs-crop]").classList.remove("is-active");
    setTool("move");
    render();
    setStatus("Crop cancelled. Your original image is unchanged.");
  }

  function setTool(tool) {
    if (!isMobileViewport()) {
      if(tool==="brush"||tool==="erase")openStudioPanel("brush");
      else if(tool==="color")openStudioPanel("skin");
      else if(tool==="text")openStudioPanel("text");
      else closeStudioPanel();
    } else {
      closeStudioPanel();
    }
    if (tool !== "crop" && cropMode) {
      cropMode = false;
      q("[data-cs-crop-popover]").classList.add("hidden");
      q("[data-cs-crop]").classList.remove("is-active");
    }
    activeTool = tool;
    host.querySelectorAll("[data-cs-tool]").forEach((button) => button.classList.toggle("is-active", button.dataset.csTool === tool));
    q("[data-cs-crop]").classList.toggle("is-active", tool === "crop");
    canvasHost.className = "cs-canvas-host is-" + tool;
    q("[data-cs-mode]").textContent = tool.toUpperCase();
    if (tool === "text") q("[data-cs-text-panel]").classList.remove("hidden");
    setStatus(tool === "brush" || tool === "erase"
      ? "Paint or erase a mask. Choose your brush tip, size and opacity in Brush Studio."
      : tool === "color"
        ? "Paint skin tone and local colour corrections. The skin-light blend preserves the source lighting."
        : tool === "lasso"
          ? "Trace around a subject to create a freehand selection."
          : tool === "crop"
            ? "Crop mode · draw or resize the frame on the image."
            : tool === "rect" || tool === "text"
              ? "Drag to select an area on the image."
              : "Select an object with the arrow cursor. Hover for the grab hand, then drag to move.");
  }

  function hideInlineTextEditor() {
    canvasHost.querySelector("[data-cs-inline-editor]")?.remove();
  }

  function showInlineTextEditor(bounds) {
    hideInlineTextEditor();
    if (!bounds || !imageWidth || !imageHeight) return;
    const renderedWidth = canvasHost.clientWidth || imageWidth;
    const renderedHeight = canvasHost.clientHeight || imageHeight;
    const width = Math.min(320, Math.max(180, renderedWidth - 16));
    const left = clamp(bounds.x / imageWidth * renderedWidth, 6, Math.max(6, renderedWidth - width - 6));
    const topOfSelection = bounds.y / imageHeight * renderedHeight;
    const selectionBottom = (bounds.y + bounds.height) / imageHeight * renderedHeight;
    const top = topOfSelection > 78 ? topOfSelection - 72 : Math.min(renderedHeight - 48, selectionBottom + 8);
    const editor = document.createElement("div");
    editor.className = "cs-inline-editor";
    editor.dataset.csInlineEditor = "";
    editor.style.left = left + "px";
    editor.style.top = clamp(top, 5, Math.max(5, renderedHeight - 48)) + "px";
    editor.style.width = width + "px";
    const input = document.createElement("textarea");
    input.placeholder = "Type replacement text…";
    input.setAttribute("aria-label", "Replacement text for selected image area");
    input.value = q("[data-cs-text-input]").value || "";
    const replace = document.createElement("button");
    replace.type = "button";
    replace.textContent = "Replace";
    replace.addEventListener("click", () => {
      q("[data-cs-text-input]").value = input.value;
      replaceText();
    });
    input.addEventListener("input", () => {
      q("[data-cs-text-input]").value = input.value;
    });
    editor.append(input, replace);
    canvasHost.appendChild(editor);
    input.focus();
  }

  function rgbToHsl(r,g,b) {
    r/=255; g/=255; b/=255;
    const max=Math.max(r,g,b), min=Math.min(r,g,b), delta=max-min;
    let h=0, sat=0; const light=(max+min)/2;
    if(delta) {
      sat=delta/(1-Math.abs(2*light-1));
      if(max===r) h=((g-b)/delta)%6; else if(max===g) h=(b-r)/delta+2; else h=(r-g)/delta+4;
      h/=6; if(h<0)h+=1;
    }
    return [h,sat,light];
  }
  function hslToRgb(h,sat,light) {
    const hue=(p,q,t)=>{if(t<0)t+=1;if(t>1)t-=1;if(t<1/6)return p+(q-p)*6*t;if(t<1/2)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p;};
    if(sat===0)return [light*255,light*255,light*255];
    const q=light<.5?light*(1+sat):light+sat-light*sat, p=2*light-q;
    return [hue(p,q,h+1/3)*255,hue(p,q,h)*255,hue(p,q,h-1/3)*255];
  }
  function paintSkinToneStroke(from,to) {
    const rect=overlayCanvas.getBoundingClientRect(), scale=imageWidth/Math.max(1,rect.width);
    const width=Math.max(1,brushSize*scale), softness=Number(q("[data-cs-color-softness]").value)/100;
    const pad=Math.ceil(width*(.6+softness*.8)+2);
    const x=clamp(Math.floor(Math.min(from.x,to.x)-pad),0,imageWidth-1);
    const y=clamp(Math.floor(Math.min(from.y,to.y)-pad),0,imageHeight-1);
    const right=clamp(Math.ceil(Math.max(from.x,to.x)+pad),1,imageWidth), bottom=clamp(Math.ceil(Math.max(from.y,to.y)+pad),1,imageHeight);
    const w=Math.max(1,right-x), h=Math.max(1,bottom-y);
    colorStrokeMaskContext.clearRect(x,y,w,h);
    colorStrokeMaskContext.save(); colorStrokeMaskContext.lineCap="round"; colorStrokeMaskContext.lineJoin="round";
    colorStrokeMaskContext.lineWidth=width; colorStrokeMaskContext.strokeStyle="#fff"; colorStrokeMaskContext.shadowColor="#fff"; colorStrokeMaskContext.shadowBlur=softness*width*.72;
    colorStrokeMaskContext.beginPath(); colorStrokeMaskContext.moveTo(from.x,from.y); colorStrokeMaskContext.lineTo(to.x,to.y); colorStrokeMaskContext.stroke(); colorStrokeMaskContext.restore();
    const mask=colorStrokeMaskContext.getImageData(x,y,w,h).data, source=baseContext.getImageData(x,y,w,h);
    const hex=(q("[data-cs-color-brush]").value||brushColor||"#cf8f82").replace("#","");
    const target=rgbToHsl(parseInt(hex.slice(0,2),16),parseInt(hex.slice(2,4),16),parseInt(hex.slice(4,6),16));
    const opacity=Number(q("[data-cs-color-opacity]").value)/100;
    for(let i=0;i<source.data.length;i+=4) {
      const coverage=mask[i+3]/255; if(coverage<.005)continue;
      const [hue,sat,light]=rgbToHsl(source.data[i],source.data[i+1],source.data[i+2]);
      let delta=target[0]-hue; if(delta>.5)delta-=1; if(delta<-.5)delta+=1;
      const lightProtection=clamp(.7+Math.abs(light-.5)*.55,.7,.96), strength=clamp(coverage*opacity*lightProtection,0,.9);
      const rgb=hslToRgb((hue+delta*strength+1)%1,clamp(sat*(1-strength*.68)+target[1]*strength*.68,0,1),light);
      source.data[i]=Math.round(rgb[0]); source.data[i+1]=Math.round(rgb[1]); source.data[i+2]=Math.round(rgb[2]);
    }
    baseContext.putImageData(source,x,y); render();
  }

  function paintColorStroke(from, to) {
    if(q("[data-cs-color-blend]").value==="skin-light"){paintSkinToneStroke(from,to);return;}
    const ctx = baseContext;
    const rect = overlayCanvas.getBoundingClientRect();
    const ratio = imageWidth / Math.max(1, rect.width);
    const size = brushSize * ratio;
    const softness = Number(q("[data-cs-color-softness]").value) / 100;
    ctx.save();
    ctx.globalCompositeOperation = q("[data-cs-color-blend]").value || "color";
    ctx.globalAlpha = Number(q("[data-cs-color-opacity]").value) / 100;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = size;
    ctx.strokeStyle = q("[data-cs-color-brush]").value || "#cf8f82";
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = softness * size * .72;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
    render();
  }

  function updateTextLayerFromControls() {
    const layer = selectedTextLayer();
    if (!layer) return;
    let text = q("[data-cs-text-input]").value;
    const textCase = q("[data-cs-text-case]").value;
    if (textCase === "upper") text = text.toUpperCase();
    if (textCase === "lower") text = text.toLowerCase();
    Object.assign(layer, {
      text,
      font: q("[data-cs-font]").value,
      weight: q("[data-cs-weight]").value,
      color: q("[data-cs-text-color]").value,
      fontSize: Number(q("[data-cs-text-size]").value),
      offsetX: Number(q("[data-cs-text-x]").value),
      offsetY: Number(q("[data-cs-text-y]").value),
      align: q("[data-cs-text-align]").value,
      textCase
    });
    q("[data-cs-x-value]").textContent = String(layer.offsetX);
    q("[data-cs-y-value]").textContent = String(layer.offsetY);
    render();
  }

  q("[data-cs-open-empty]").addEventListener("click", () => fileInput.click());
  const syncFullscreenControl = () => {
    const button = q("[data-cs-fullscreen]");
    const active = editorRoot.classList.contains("is-fullscreen");
    button.innerHTML = active ? '<i class="fa-solid fa-compress"></i>' : '<i class="fa-solid fa-expand"></i>';
    button.title = active ? "Exit full screen" : "Enter full screen";
    button.setAttribute("aria-label", active ? "Exit full screen" : "Enter full screen");
    button.setAttribute("aria-pressed", active ? "true" : "false");
  };
  const fullscreenController = createWorkspaceFullscreen(editorRoot, {
    onChange: () => {
      syncFullscreenControl();
      requestAnimationFrame(() => fitCanvas());
    },
  });
  q("[data-cs-fullscreen]").addEventListener("click", () => fullscreenController.toggle());
  const updateExportControls = () => {
    const format = q("[data-cs-format]").value;
    const quality = q("[data-cs-quality]");
    const isPng = format === "image/png";
    quality.disabled = isPng;
    q("[data-cs-quality-value]").textContent = isPng ? "Lossless" : quality.value + "%";
    q("[data-cs-export-note]").textContent = isPng
      ? "PNG is lossless and preserves transparency; the quality control is not used."
      : format === "image/jpeg"
        ? "JPEG uses the selected quality and flattens transparency onto white."
        : "WebP uses the selected quality and preserves transparent pixels.";
  };
  q("[data-cs-format]").addEventListener("change", updateExportControls);
  q("[data-cs-quality]").addEventListener("input", (event) => {
    q("[data-cs-quality-value]").textContent = event.target.value + "%";
  });
  q("[data-cs-download]").addEventListener("click", () => saveOutput(true));
  q("[data-cs-download-panel]").addEventListener("click", () => saveOutput(true));
  q("[data-cs-save-panel]").addEventListener("click", () => saveOutput(false));
  updateExportControls();
  const stickerFileInput = q("[data-cs-sticker-file]");
  const replacementFileInput = q("[data-cs-replacement-file]");
  q("[data-cs-add-sticker]").addEventListener("click", () => stickerFileInput.click());
  stickerFileInput.addEventListener("change", async () => {
    const file = stickerFileInput.files?.[0];
    stickerFileInput.value = "";
    await importSticker(file);
  });
  replacementFileInput.addEventListener("change", async () => {
    const file = replacementFileInput.files?.[0];
    replacementFileInput.value = "";
    await replaceSelectionWithImage(file);
  });
  q("[data-cs-new-text]").addEventListener("click", () => {
    if (!imageWidth) return onToast("Open an image before adding text.", "error");
    q("[data-cs-text-input]").value = "Your text";
    q("[data-cs-text-panel]").classList.remove("hidden");
    const bounds = selection && selection.width > 1 && selection.height > 1
      ? { x: selection.x, y: selection.y, width: selection.width, height: selection.height }
      : { x: imageWidth * .12, y: imageHeight * .38, width: imageWidth * .76, height: imageHeight * .24 };
    addTextLayer(bounds, false);
  });
  q("[data-cs-scroll-models]").addEventListener("click", () => { openStudioPanel("resources"); q("[data-cs-floating-body]").scrollTo({ top: 0, behavior: "smooth" }); });
  q("[data-cs-download-models]").addEventListener("click", async () => {
    const button = q("[data-cs-download-models]");
    const status = q("[data-cs-resource-status]");
    if (button.disabled) return;
    const tasks = [
      { id: "modnet", label: "portrait background-removal model", load: loadBackgroundModel },
      { id: "selection", label: "smart object selection model", load: loadSmartSelectionModel },
      { id: "cutout", label: "HD BiRefNet cutout model", load: loadHighQualityCutoutModel },
      { id: "lama", label: "LaMa AI Fill model and ONNX runtime", load: preloadLamaModel }
    ];
    const failures = [];
    let completed = 0;
    button.disabled = true;
    status.dataset.busy = "true";
    try {
      for (const task of tasks) {
        status.textContent = "Preparing " + task.label + " (" + (completed + 1) + " of " + tasks.length + ")…";
        try {
          await task.load();
          markResourceReady(task.id, { notify: false });
          completed++;
          // Free model objects between downloads; the browser cache keeps the fetched weights.
          if (task.id === "modnet") { backgroundPipeline = null; modelPromise = null; }
          if (task.id === "selection") { smartSegmenter = null; smartSegmenterPromise = null; }
          if (task.id === "cutout") { highQualityCutoutPipeline = null; highQualityCutoutPromise = null; }
        } catch (error) {
          failures.push(task.label + ": " + (error?.message || "download failed"));
        }
      }
      if (failures.length) {
        status.textContent = completed + " model resource(s) ready. " + failures.join(" · ");
        onToast("Some AI models could not be prepared. Select AI Models again to retry.", "error");
      } else {
        status.textContent = "All four AI models and required runtimes are ready in this browser. They run locally on your device.";
        onToast("Creative Suite AI models are ready.");
        notifyDeviceOperation({ title: "Creative Suite AI models ready", body: "All four optional models are prepared for local use.", tag: "creative-ai-models-ready", route: "#room", tool: "creative-suite" });
        setStatus("AI Models are ready for local editing.");
      }
    } finally {
      button.disabled = false;
      delete status.dataset.busy;
      refreshResourceDownloads();
    }
  });

  q("[data-cs-install-tool-resources]").addEventListener("click", async () => {
    const button = q("[data-cs-install-tool-resources]");
    const status = q("[data-cs-resource-status]");
    if (button.disabled) return;
    button.disabled = true;
    status.dataset.busy = "true";
    try {
      if (!projectId) throw new Error("Open Creative Suite inside a project before installing Tool Resources.");
      const resourceFiles = createCreativeStudioResourceFiles();
      const existingPaths = new Set((getFiles() || []).map((file) => String(file.folderPath || file.path || file.name || "").replace(/\\/g, "/").toLowerCase()));
      const pendingFiles = resourceFiles.filter((file) => !existingPaths.has(file.folderPath.toLowerCase()));
      if (!pendingFiles.length) {
        status.textContent = "Tool Resources are already installed in this project's Files. No duplicate files were added.";
        onToast("Tool Resources are already installed.");
        return;
      }
      const updatedProject = await addFilesToProject(projectId, pendingFiles, { silent: false });
      if (!updatedProject) throw new Error("The current project could not be updated.");
      refreshProjectFiles();
      refreshToolResourceStatus();
      status.textContent = pendingFiles.length + " Tool Resource files installed and ready inside this project. LUTs, brush tips and typography templates are integrated.";
      notifyDeviceOperation({ title: "Creative Suite Tool Resources installed", body: pendingFiles.length + " LUT, brush and typography assets were added to this project's Files.", tag: "creative-tool-resources-installed", route: "#room", tool: "creative-suite" });
      onToast("Tool Resources installed into this project.");
      setStatus("Tool Resources are integrated with this project.");
    } catch (error) {
      status.textContent = "Tool Resources could not be installed: " + (error?.message || "storage error");
      onToast("Tool Resources could not be installed.", "error");
    } finally {
      button.disabled = false;
      delete status.dataset.busy;
      refreshToolResourceStatus();
    }
  });

  q("[data-cs-selection-close]").addEventListener("click", () => q("[data-cs-selection-popover]").classList.add("hidden"));
  q("[data-cs-action-detect]").addEventListener("click", detectSmartObjects);
  q("[data-cs-action-remove]").addEventListener("click", () => removeMarkedArea("auto"));
  q("[data-cs-action-replace]").addEventListener("click", () => replacementFileInput.click());
  q("[data-cs-action-duplicate]").addEventListener("click", duplicateSelectionAsSticker);
  q("[data-cs-action-delete-element]").addEventListener("click", deleteSelectedElement);
  q("[data-cs-delete-text]").addEventListener("click", deleteSelectedElement);
  q("[data-cs-sticker-scale]").addEventListener("input", (event) => {
    const layer = selectedStickerLayer();
    if (!layer) return;
    const centerX = layer.x + layer.width / 2, centerY = layer.y + layer.height / 2;
    const ratio = Number(event.target.value) / 100;
    layer.width = layer.baseWidth * ratio;
    layer.height = layer.baseHeight * ratio;
    layer.x = centerX - layer.width / 2;
    layer.y = centerY - layer.height / 2;
    q("[data-cs-sticker-scale-value]").textContent = Math.round(ratio * 100) + "%";
    render();
  });
  q("[data-cs-sticker-rotation]").addEventListener("input", (event) => {
    const layer = selectedStickerLayer();
    if (!layer) return;
    layer.rotation = Number(event.target.value);
    q("[data-cs-sticker-rotation-value]").textContent = layer.rotation + "°";
    render();
  });
  q("[data-cs-sticker-opacity]").addEventListener("input", (event) => {
    const layer = selectedStickerLayer();
    if (!layer) return;
    layer.opacity = Number(event.target.value) / 100;
    q("[data-cs-sticker-opacity-value]").textContent = Number(event.target.value) + "%";
    render();
  });
  q("[data-cs-delete-sticker]").addEventListener("click", deleteSelectedElement);
  q("[data-cs-import]").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    await importLocalFile(file);
  });
  host.querySelectorAll("[data-cs-tool]").forEach((button) => button.addEventListener("click", () => setTool(button.dataset.csTool)));
  q("[data-cs-undo]").addEventListener("click", undo);
  q("[data-cs-redo]").addEventListener("click", redo);
  q("[data-cs-save]").addEventListener("click", () => saveOutput(false));
  q("[data-cs-bg-remove]").addEventListener("click", removeBackground);
  q("[data-cs-remove]").addEventListener("click", () => removeMarkedArea());
  q("[data-cs-remove-selection]").addEventListener("click", () => removeMarkedArea());
  q("[data-cs-replace]").addEventListener("click", replaceText);
  q("[data-cs-replace-text]").addEventListener("click", replaceText);
  q("[data-cs-add-text]").addEventListener("click", () => {
    if (!imageWidth) return onToast("Open an image before adding text.", "error");
    if (!q("[data-cs-text-input]").value.trim()) q("[data-cs-text-input]").value = "Your text";
    addTextLayer(selection ? { x: selection.x, y: selection.y, width: selection.width, height: selection.height } : null, false);
  });
  q("[data-cs-clear-mask]").addEventListener("click", resetMask);
  q("[data-cs-crop]").addEventListener("click", openCropTool);
  q("[data-cs-crop-change]").addEventListener("click", cropToSelection);
  q("[data-cs-crop-cancel]").addEventListener("click", cancelCrop);
  host.querySelectorAll("[data-cs-crop-ratio]").forEach((button) => button.addEventListener("click", () => {
    const ratio = button.dataset.csCropRatio;
    const labels = { "16:9": "YouTube video", "9:16": "Shorts / Reels", "1:1": "Square post", "4:5": "Portrait post", "3:2": "Photo" };
    applyCropPreset(ratio, labels[ratio] || ratio);
  }));
  q("[data-cs-crop-custom]").addEventListener("click", () => applyCropPreset(null, "Custom crop"));
  q("[data-cs-reset-adjust]").addEventListener("click", () => {
    currentAdjustments = { brightness: 100, contrast: 100, saturation: 100, warmth: 0, hue: 0, temperature: 0, tint: 0, pivot: 43.5, midDetail: 0 };
    Object.keys(primaryGrade).forEach(key=>Object.assign(primaryGrade[key],{x:0,y:0,master:0}));
    syncGradeControls();
    host.querySelectorAll("[data-cs-adjust]").forEach((input) => { input.value = currentAdjustments[input.dataset.csAdjust]; updateAdjustmentValue(input.dataset.csAdjust); });
    render(); persistLightState();
  });
  q("[data-cs-invert]").addEventListener("click", () => {
    if (!maskHasPixels()) return onToast("Paint or select a mask first.", "error");
    const pixels = maskContext.getImageData(0, 0, imageWidth, imageHeight);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const alpha = pixels.data[i + 3];
      const next = alpha ? 0 : 255;
      pixels.data[i] = 255; pixels.data[i + 1] = 255; pixels.data[i + 2] = 255; pixels.data[i + 3] = next;
    }
    maskContext.putImageData(pixels, 0, 0);
    q("[data-cs-mask-state]").textContent = "INVERTED";
    render();
  });
  host.dataset.inpaintMethod = "lama";
  const syncInpaintMethodButtons = () => host.querySelectorAll("[data-cs-inpaint-method]").forEach((button) => {
    const active = button.dataset.csInpaintMethod === host.dataset.inpaintMethod;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
  host.querySelectorAll("[data-cs-inpaint-method]").forEach((button) => button.addEventListener("click", () => {
    host.dataset.inpaintMethod = button.dataset.csInpaintMethod;
    syncInpaintMethodButtons();
    const label = host.dataset.inpaintMethod === "lama" ? "LaMa AI Fill selected. First use downloads the local model." : host.dataset.inpaintMethod === "ns" ? "OpenCV edge-aware fill selected." : "OpenCV smooth fill selected.";
    onToast(label);
  }));
  syncInpaintMethodButtons();
  host.querySelectorAll("[data-cs-adjust]").forEach(input=>input.addEventListener("input",()=>{
    const key=input.dataset.csAdjust;
    currentAdjustments[key]=Number(input.value);
    host.querySelectorAll('[data-cs-adjust="'+key+'"]').forEach(other=>{if(other!==input)other.value=input.value;});
    updateAdjustmentValue(key);
    render();persistLightState();
  }));
  const syncPenSize = (value) => {
    brushSize = clamp(Math.round(Number(value) || 1), 1, 600);
    q("[data-cs-brush-size]").value = String(brushSize);
    q("[data-cs-brush-size-number]").value = String(brushSize);
    q("[data-cs-brush-value]").textContent = brushSize + " px";
    persistLightState();
  };
  q("[data-cs-brush-size]").addEventListener("input", (event) => syncPenSize(event.target.value));
  q("[data-cs-brush-size-number]").addEventListener("change", (event) => syncPenSize(event.target.value));
  q("[data-cs-brush-type]").addEventListener("change", (event) => {
    brushType=event.target.value;
    host.querySelectorAll("[data-cs-brush-preset]").forEach(button=>button.classList.toggle("is-active",button.dataset.csBrushPreset===brushType));
    persistLightState();
  });
  host.querySelectorAll("[data-cs-brush-preset]").forEach(button=>button.addEventListener("click",()=>{
    brushType=button.dataset.csBrushPreset; q("[data-cs-brush-type]").value=brushType;
    const preset = BRUSH_PRESETS.find((item) => item.id === brushType);
    if (preset) {
      brushOpacity = clamp(preset.opacity, 5, 100);
      q("[data-cs-brush-opacity]").value = String(brushOpacity);
      q("[data-cs-brush-opacity-value]").textContent = brushOpacity + "%";
      syncPenSize(preset.size);
    }
    host.querySelectorAll("[data-cs-brush-preset]").forEach(item=>item.classList.toggle("is-active",item===button));
    persistLightState();
  }));
  host.querySelectorAll("[data-cs-text-template]").forEach((button) => button.addEventListener("click", () => {
    const tpl = TEXT_TEMPLATES.find((item) => item.id === button.dataset.csTextTemplate);
    if (!tpl) return;
    host.querySelectorAll("[data-cs-text-template]").forEach((item) => item.classList.toggle("is-active", item === button));
    q("[data-cs-font]").value = tpl.font;
    q("[data-cs-weight]").value = tpl.weight;
    q("[data-cs-text-align]").value = tpl.align;
    q("[data-cs-text-case]").value = tpl.case;
    q("[data-cs-text-color]").value = tpl.color;
    q("[data-cs-text-color]").dataset.userTouched = "1";
    const scaledSize = imageHeight ? clamp(Math.round(imageHeight * tpl.sizeScale), 12, 180) : clamp(Math.round(tpl.sizeScale * 420), 18, 120);
    q("[data-cs-text-size]").value = String(scaledSize);
    if (!q("[data-cs-text-input]").value.trim()) q("[data-cs-text-input]").value = tpl.name;
    if (selectedLayerId) updateTextLayerFromControls();
    else if (imageWidth) addTextLayer({ x: imageWidth * .12, y: imageHeight * .38, width: imageWidth * .76, height: imageHeight * .24 }, false);
    onToast("Applied " + tpl.name + " template");
  }));
  host.querySelectorAll("[data-cs-color-preset]").forEach(button=>button.addEventListener("click",()=>{
    brushColor=button.dataset.csColorPreset;
    host.querySelectorAll("[data-cs-color-brush],[data-cs-brush-color]").forEach(input=>input.value=brushColor);
    host.querySelectorAll("[data-cs-color-preset]").forEach(item=>item.classList.toggle("is-active",item===button));
    persistLightState();
  }));
  host.querySelectorAll("[data-cs-color-brush],[data-cs-brush-color]").forEach(input=>input.addEventListener("input",event=>{brushColor=event.target.value;host.querySelectorAll("[data-cs-color-brush],[data-cs-brush-color]").forEach(item=>item.value=brushColor);persistLightState();}));
  q("[data-cs-start-color-brush]").addEventListener("click",()=>{setTool("color");openStudioPanel("skin");});
  q("[data-cs-brush-studio]").addEventListener("click",()=>{setTool("brush");openStudioPanel("brush");});
  q("[data-cs-clear-mask]").addEventListener("click",resetMask);
  host.querySelectorAll("[data-cs-brush-preset]").forEach(button=>button.classList.toggle("is-active",button.dataset.csBrushPreset===brushType));
  q("[data-cs-brush-opacity]").addEventListener("input", (event) => {
    brushOpacity = clamp(Number(event.target.value), 5, 100);
    q("[data-cs-brush-opacity-value]").textContent = brushOpacity + "%";
    persistLightState();
  });
  q("[data-cs-color-opacity]").addEventListener("input", (event) => {
    q("[data-cs-color-opacity-value]").textContent = event.target.value + "%";
  });
  q("[data-cs-color-softness]").addEventListener("input", (event) => {
    q("[data-cs-color-softness-value]").textContent = event.target.value + "%";
  });
  ["input", "change"].forEach((name) => {
    ["[data-cs-text-input]", "[data-cs-font]", "[data-cs-weight]", "[data-cs-text-color]", "[data-cs-text-size]", "[data-cs-text-x]", "[data-cs-text-y]", "[data-cs-text-align]", "[data-cs-text-case]"].forEach((selector) => q(selector).addEventListener(name, updateTextLayerFromControls));
  });
  q("[data-cs-text-color]").addEventListener("input", (event) => { event.target.dataset.userTouched = "1"; });

  function applyMaskPenStyle(context) {
    const scale = imageWidth / Math.max(1, overlayCanvas.getBoundingClientRect().width);
    const type = brushType || "round";
    context.lineWidth = brushSize * scale * (type === "marker" ? 1.65 : type === "calligraphy" ? 1.35 : 1);
    context.lineCap = ["square","pencil","calligraphy"].includes(type) ? "square" : type === "hard" ? "butt" : "round";
    context.lineJoin = ["square","calligraphy"].includes(type) ? "bevel" : type === "hard" ? "miter" : "round";
    context.globalCompositeOperation = activeTool === "erase" ? "destination-out" : "source-over";
    context.globalAlpha = (brushOpacity / 100) * (type === "marker" ? .58 : type === "pencil" ? .76 : 1);
    context.strokeStyle = "#fff";
    context.shadowColor = type === "soft" && activeTool !== "erase" ? "rgba(255,255,255,.95)" : "transparent";
    context.shadowBlur = type === "soft" ? context.lineWidth * .34 : 0;
  }


  const pointerDistance = () => {
    const points=[...activeTouchPointers.values()];
    return points.length<2?0:Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
  };
  const pointerCenter = () => {
    const points=[...activeTouchPointers.values()];
    return points.length<2?null:{x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2};
  };
  overlayCanvas.addEventListener("pointerdown",(event)=>{
    if(event.pointerType!=="touch")return;
    activeTouchPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(activeTouchPointers.size>=2){
      event.preventDefault();event.stopImmediatePropagation();
      try{overlayCanvas.setPointerCapture(event.pointerId);}catch{}
      isPinching=true;suppressTouchUntilClear=true;
      drawing=false;drawStart=null;movingLayer=null;moveStartOffsets=null;
      canvasHost.classList.remove("is-dragging","is-hover-layer");
      pinchStartDistance=Math.max(1,pointerDistance());pinchStartZoom=viewportZoom;
    }
  },true);
  overlayCanvas.addEventListener("pointermove",(event)=>{
    if(event.pointerType!=="touch"||!activeTouchPointers.has(event.pointerId))return;
    activeTouchPointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(activeTouchPointers.size>=2&&isPinching){
      event.preventDefault();event.stopImmediatePropagation();
      const distance=Math.max(1,pointerDistance());
      setViewportZoom(pinchStartZoom*distance/pinchStartDistance,pointerCenter());
    }else if(suppressTouchUntilClear){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  const finishTouchPointer=(event)=>{
    if(!activeTouchPointers.has(event.pointerId))return;
    const wasPinching=suppressTouchUntilClear;
    activeTouchPointers.delete(event.pointerId);
    if(activeTouchPointers.size<2)isPinching=false;
    if(activeTouchPointers.size===0)suppressTouchUntilClear=false;
    if(wasPinching){event.preventDefault();event.stopImmediatePropagation();}
  };
  overlayCanvas.addEventListener("pointerup",finishTouchPointer,true);
  overlayCanvas.addEventListener("pointercancel",finishTouchPointer,true);

  overlayCanvas.addEventListener("pointerdown", (event) => {
    if (!imageWidth || isBusy) return;
    const point = pointFromEvent(event);
    if (activeTool === "move") {
      const hit = selectElementAt(point);
      if (!hit) {
        canvasHost.classList.remove("is-dragging", "is-hover-layer");
        return;
      }
      const layer = hit.layer;
      event.preventDefault();
      overlayCanvas.setPointerCapture(event.pointerId);
      drawing = true;
      drawStart = point;
      movingLayer = layer;
      movingLayerType = hit.type;
      moveStartOffsets = hit.type === "text"
        ? { x: Number(layer.offsetX) || 0, y: Number(layer.offsetY) || 0 }
        : { x: Number(layer.x) || 0, y: Number(layer.y) || 0 };
      canvasHost.classList.add("is-dragging");
      return;
    }
    event.preventDefault();
    overlayCanvas.setPointerCapture(event.pointerId);
    drawing = true;
    drawStart = point;
    if (activeTool === "color") {
      pushHistory();
      paintColorStroke(point, point);
      q("[data-cs-mask-state]").textContent = "COLOUR PAINT";
    } else if (activeTool === "brush" || activeTool === "erase") {
      const ctx = maskContext;
      ctx.save();
      applyMaskPenStyle(ctx);
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(point.x + .01, point.y + .01);
      ctx.stroke();
      ctx.restore();
      q("[data-cs-mask-state]").textContent = "PAINTING";
      render();
    } else if (activeTool === "lasso") {
      lassoPoints = [point];
    } else {
      selection = { x: point.x, y: point.y, width: 0, height: 0 };
    }
  });
  overlayCanvas.addEventListener("pointermove", (event) => {
    if(isPinching||suppressTouchUntilClear)return;
    if (!imageWidth) return;
    const point = pointFromEvent(event);
    if (!drawing) {
      if (activeTool === "move") canvasHost.classList.toggle("is-hover-layer", Boolean(hitTestElement(point)));
      return;
    }
    if (!drawStart) return;
    if (activeTool === "move" && movingLayer && moveStartOffsets) {
      if (movingLayerType === "sticker") {
        movingLayer.x = moveStartOffsets.x + point.x - drawStart.x;
        movingLayer.y = moveStartOffsets.y + point.y - drawStart.y;
      } else {
        movingLayer.offsetX = clamp(moveStartOffsets.x + (point.x - drawStart.x) / Math.max(1, movingLayer.bounds.width) * 100, -100, 100);
        movingLayer.offsetY = clamp(moveStartOffsets.y + (point.y - drawStart.y) / Math.max(1, movingLayer.bounds.height) * 100, -100, 100);
        q("[data-cs-text-x]").value = String(Math.round(movingLayer.offsetX));
        q("[data-cs-text-y]").value = String(Math.round(movingLayer.offsetY));
        q("[data-cs-x-value]").textContent = String(Math.round(movingLayer.offsetX));
        q("[data-cs-y-value]").textContent = String(Math.round(movingLayer.offsetY));
      }
      render();
      return;
    }
    if (activeTool === "color") {
      paintColorStroke(drawStart, point);
      drawStart = point;
    } else if (activeTool === "brush" || activeTool === "erase") {
      const ctx = maskContext;
      ctx.save();
      applyMaskPenStyle(ctx);
      ctx.beginPath();
      ctx.moveTo(drawStart.x, drawStart.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      ctx.restore();
      drawStart = point;
      render();
    } else if (activeTool === "lasso") {
      lassoPoints.push(point);
      selection = { x: Math.min(...lassoPoints.map((p) => p.x)), y: Math.min(...lassoPoints.map((p) => p.y)), width: Math.max(...lassoPoints.map((p) => p.x)) - Math.min(...lassoPoints.map((p) => p.x)), height: Math.max(...lassoPoints.map((p) => p.y)) - Math.min(...lassoPoints.map((p) => p.y)), points: lassoPoints.slice() };
      render();
    } else if (activeTool === "crop") {
      selection = rectFromCropDrag(drawStart, point);
      updateCropSummary();
      render();
    } else {
      selection = { x: Math.min(drawStart.x, point.x), y: Math.min(drawStart.y, point.y), width: Math.abs(point.x - drawStart.x), height: Math.abs(point.y - drawStart.y) };
      render();
    }
  });
  const finishDrawing = () => {
    if (!drawing) return;
    drawing = false;
    drawStart = null;
    movingLayer = null;
    movingLayerType = "";
    moveStartOffsets = null;
    canvasHost.classList.remove("is-dragging");
    if (activeTool === "crop" && cropMode) {
      if (selection?.width > 1 && selection?.height > 1) {
        updateCropSummary();
        setStatus("Crop frame ready · adjust it on the image, then choose Change to apply.");
      }
      lassoPoints = [];
      render();
      return;
    }
    if (activeTool === "color") {
      persistLightState();
      setStatus("Colour correction painted into the image. Undo is available.");
    } else {
      if (activeTool === "lasso" && lassoPoints.length > 2 && selection) {
        selection.points = lassoPoints.slice();
      }
      if ((activeTool === "rect" || activeTool === "text" || activeTool === "lasso") && selection?.width > 1 && selection?.height > 1) {
        drawSelectionMask();
        q("[data-cs-mask-state]").textContent = "SELECTION";
        if (activeTool === "text") {
          q("[data-cs-text-panel]").classList.remove("hidden");
          showInlineTextEditor(selection);
        }
        finishSelectionWorkflow();
      } else if ((activeTool === "brush" || activeTool === "erase") && maskHasPixels()) {
        finishSelectionWorkflow();
      } else if (activeTool === "erase" && !maskHasPixels()) {
        q("[data-cs-selection-popover]").classList.add("hidden");
        q("[data-cs-mask-state]").textContent = "NO MASK";
      }
    }
    lassoPoints = [];
    render();
  };
  overlayCanvas.addEventListener("pointerup", finishDrawing);
  overlayCanvas.addEventListener("pointercancel", finishDrawing);
  overlayCanvas.addEventListener("pointerleave", (event) => {
    if (drawing && event.buttons === 0) finishDrawing();
    if (activeTool === "move" && !drawing) canvasHost.classList.remove("is-hover-layer");
  });

  const onKeyDown = (event) => {
    if (!host.isConnected || destroyed) return;
    if (event.key === "Escape" && activeStudioPanel) { closeStudioPanel(); return; }
    if (event.key === "Escape" && editorRoot.classList.contains("is-fullscreen")) {
      fullscreenController.exit();
      return;
    }
    const target = event.target;
    const typing = target && /INPUT|TEXTAREA|SELECT/.test(target.tagName);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if (typing || event.altKey || event.ctrlKey || event.metaKey) return;
    const shortcuts = { b: "brush", c: "color", m: "rect", l: "lasso", t: "text", v: "move", e: "erase" };
    if (shortcuts[event.key.toLowerCase()]) setTool(shortcuts[event.key.toLowerCase()]);
  };
  window.addEventListener("keydown", onKeyDown);

  q("[data-cs-project-files]")?.addEventListener("change", (event) => loadProjectFile(event.target.value));
  refreshProjectFiles();
  updateHistoryButtons();
  setTool("move");
  if (!isMobileViewport()) openStudioPanel("grade");
  if (initialFileId) loadProjectFile(initialFileId);
  else {
    const firstImage = getFiles().find((file) => /^image\//i.test(file.type || ""));
    if (firstImage) loadProjectFile(firstImage.id);
  }

  return {
    refreshFiles: refreshProjectFiles,
    flush: async () => persistLightState(),
    destroy() {
      destroyed = true;
      fullscreenController.destroy();
      gradeRenderer?.destroy?.();
      closeStudioPanel();
      editorRoot.classList.remove("is-fullscreen");
      window.removeEventListener("keydown", onKeyDown);
      mobileMedia?.removeEventListener?.("change", onViewportChange);
      if (worker) worker.terminate();
      cvPending.forEach((pending) => pending.reject(new Error("Creative Suite closed.")));
      cvPending.clear();
      stickerLayers.forEach((layer) => layer.image?.close?.());
      style.remove();
    }
  };
}
