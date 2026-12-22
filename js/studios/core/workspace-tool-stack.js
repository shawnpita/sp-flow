// Vertical Multi-Tool Studio Stack (max 3 tools per project) with direct output-to-next-tool handoff & IndexedDB session persistence.
import { mountAudioStudio } from "../audio/audio-studio-ui.js?v=20261219-device-notifications";
import { createWorkspaceFullscreen } from "./workspace-fullscreen.js";
import { bindDeviceOperationAlertButton, notifyDeviceOperation } from "./device-operation-notifications.js";
import { mountCreativeSuite } from "../creative/creative-suite-ui.js?v=20261219-resource-install-v2";
import { encodeWav } from "../audio/audio-export.js";
import { transformAudio } from "../audio/audio-pitch.js";
import { applyPass2MasterGlue } from "../audio/audio-ai-blender.js";
import {
  addFilesToProject,
  getProject,
  getProjectFileRecord,
  getUserProjectFiles,
  loadWorkspaceSession,
  saveWorkspaceSession,
  formatBytes,
  MAX_TOOLS_PER_PROJECT,
} from "../../store.js";
import { normalizeWorkspaceSession } from "./session-state.js";
import { detectMediaFile, convertMediaFile, getSupportedImageOutputFormats, getSupportedFFmpegFormats, getAlternativeOutputFormats, terminateFFmpegRuntime } from "../converter/converter-engine.js";

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inferWorkbenchKind(tool) {
  const toolId = String(tool?.id || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
  const registryId = String(tool?.registryId || "").trim().toLowerCase();
  const toolName = String(tool?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (toolId === "sp-converter" || toolId === "code-workbench" || registryId === "sp-converter" || toolName === "bench press") return "media-converter";
  if (toolId === "sp-audio-remix" || registryId === "sp-audio-remix") return "audio-studio";
  // Match built-in ID, registry alias, or display name to avoid the generic IMG/VFX canvas.
  if (
    toolId === "creative-suite" ||
    registryId === "creative-suite" ||
    registryId === "sp-creative-suite" ||
    toolName === "creative suite" ||
    /^creative-suite(?:-|$)/.test(toolId)
  ) return "creative-suite";
  const cats = (tool?.categories || []).map((c) => String(c).toUpperCase());
  if (cats.includes("AUD")) return "audio-fx";
  if (cats.includes("3D")) return "spatial-3d";
  if (cats.includes("VFX") || cats.includes("IMG") || cats.includes("VID")) return "visual-canvas";
  return "code-spec";
}

function renderFileOptions(files = [], preferredId = "") {
  if (!files.length) return '<option value="">No project files yet — save output above or add files</option>';
  return files.map((f) => `<option value="${esc(f.id)}"${f.id === preferredId ? " selected" : ""}>${esc(f.name)} (${formatBytes(f.size)})</option>`).join("");
}

/**
 * Mounts stacked vertical tool panels inside `#pg-ws-stack`.
 * Each tool below the first can receive outputs produced by the tool directly above it.
 */
export function mountWorkspaceToolStack({
  host,
  projectId,
  usedTools = [],
  initialSession = null,
  onFilesUpdated = null,
  onRemoveTool = null,
  onOpenAudioFull = null,
  onSaveStatus = null,
  onToast = () => {},
}) {
  if (!host) {
    return {
      flush: async () => {},
      suspend: () => {},
      resume: () => {},
      refreshFiles: () => {},
      getState: () => ({}),
      destroy: () => {},
    };
  }

  const toolsList = usedTools.slice(0, MAX_TOOLS_PER_PROJECT);
  const slotOutputs = new Map(); // slotIndex -> fileMeta
  const slotState = {}; // slotKey -> { toolId, kind, inputFileId, params, outputMeta, taskState }
  const cleanups = [];
  const audioApis = [];
  const creativeApis = [];
  let saveTimer = 0;
  let dirty = false;
  let destroyed = false;

  const sessionInit = initialSession ? normalizeWorkspaceSession(initialSession, projectId) : normalizeWorkspaceSession(null, projectId);
  const getProjFiles = () => getProject(projectId)?.files || [];
  const slotKeyOf = (tool, idx) => `${idx}:${tool.id}`;

  const flushPersist = async () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = 0;
    }
    const flushes = [...audioApis, ...creativeApis].map((api) => api.flush?.()).filter(Boolean);
    if (flushes.length) await Promise.allSettled(flushes);
    if (!projectId || (!dirty && !Object.keys(slotState).length)) return;
    try {
      onSaveStatus?.("saving");
      const current = (await loadWorkspaceSession(projectId)) || normalizeWorkspaceSession(null, projectId);
      const next = normalizeWorkspaceSession({
        ...current,
        slots: { ...current.slots, ...slotState },
      }, projectId);
      await saveWorkspaceSession(projectId, next);
      dirty = false;
      onSaveStatus?.("saved");
    } catch {
      onSaveStatus?.("error");
    }
  };

  const schedulePersist = () => {
    dirty = true;
    onSaveStatus?.("saving");
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushPersist().catch(() => {});
    }, 350);
  };

  const refreshUpstreamDropdowns = (preferredSlotIdx = null) => {
    const files = getUserProjectFiles(getProjFiles());
    host.querySelectorAll("[data-ws-input-select]").forEach((sel) => {
      const idx = Number(sel.dataset.wsInputSelect);
      const tool = toolsList[idx];
      const key = tool ? slotKeyOf(tool, idx) : "";
      const prevOutput = slotOutputs.get(idx - 1)?.id || "";
      const savedInput = key ? slotState[key]?.inputFileId || "" : "";
      const current = preferredSlotIdx === idx && prevOutput
        ? prevOutput
        : (sel.value && files.some((f) => f.id === sel.value) ? sel.value : "")
          || (savedInput && files.some((f) => f.id === savedInput) ? savedInput : "")
          || prevOutput
          || files[files.length - 1]?.id
          || "";
      sel.innerHTML = renderFileOptions(files, current);
      if (key && slotState[key]) slotState[key].inputFileId = current;
    });
  };

  const recordSlotOutput = (slotIdx, fileMeta) => {
    slotOutputs.set(slotIdx, fileMeta);
    const tool = toolsList[slotIdx];
    const key = tool ? slotKeyOf(tool, slotIdx) : "";
    if (key && slotState[key]) {
      slotState[key].outputMeta = { id: fileMeta.id, name: fileMeta.name, size: fileMeta.size, type: fileMeta.type };
      slotState[key].taskState = "done";
    }
    const outLabel = host.querySelector(`[data-ws-out-badge="${slotIdx}"]`);
    if (outLabel) outLabel.textContent = `Output ready: ${fileMeta.name}`;
    const handoffBtn = host.querySelector(`[data-ws-handoff="${slotIdx}"]`);
    if (handoffBtn) handoffBtn.disabled = false;
    refreshUpstreamDropdowns(slotIdx + 1);
    schedulePersist();
    if (typeof onFilesUpdated === "function") onFilesUpdated(getProjFiles());
  };

  host.innerHTML = toolsList.map((tool, idx) => {
    const kind = inferWorkbenchKind(tool);
    const hasNext = idx < toolsList.length - 1;
    const isFirst = idx === 0;
    const files = getUserProjectFiles(getProjFiles());
    const key = slotKeyOf(tool, idx);
    const savedSlot = sessionInit.slots?.[key] || sessionInit.slots?.[tool.id] || null;
    const preferredInput = savedSlot?.inputFileId || "";

    return `
      <div class="pg-ws-slot" data-ws-slot="${idx}" data-ws-tool-id="${esc(tool.id)}">
        <div class="pg-card pg-ws-stack-card">
          <div class="pg-ws-stack-head">
            <div class="pg-ws-stack-id">
              <span class="pg-ws-step-num">Tool ${idx + 1} / ${toolsList.length}</span>
              <img src="${esc(tool.src)}" alt="" onerror="this.style.display='none'"/>
              <div>
                <strong>${esc(tool.name)}</strong>
                <small>${esc((tool.categories || []).join(" · ") || "Studio")} · ${kind === "media-converter" ? "Bench Press · Media Studio" : kind === "audio-studio" ? "Multitrack Stem Studio" : kind === "audio-fx" ? "Audio Mastering Chain" : kind === "creative-suite" ? "Photoshop-style Image Editor" : kind === "visual-canvas" ? "Visual & Cover VFX Studio" : kind === "spatial-3d" ? "3D Stage Previewer" : "Code & Manifest Bench"}</small>
              </div>
            </div>
            <div class="pg-ws-stack-actions">
              <span class="pg-ws-out-note" data-ws-out-badge="${idx}">${savedSlot?.outputMeta?.name ? `Output ready: ${esc(savedSlot.outputMeta.name)}` : (isFirst ? "Step 1 workspace" : "Receives Step " + idx + " result")}</span>
              ${kind === "audio-studio" ? `<button type="button" class="pg-pill-btn" data-ws-full-audio="${esc(projectId)}"><i class="fa-solid fa-up-right-and-down-left-from-center"></i> Full View</button>` : ""}
              <button type="button" class="pg-icon-mini is-danger" data-ws-rm-tool="${esc(tool.id)}" title="Remove tool from project" aria-label="Remove ${esc(tool.name)}"><i class="fa-solid fa-xmark"></i></button>
            </div>
          </div>

          ${!isFirst && kind !== "media-converter" ? `
            <div class="pg-ws-input-bar">
              <label for="ws-inp-${idx}">Input asset</label>
              <select id="ws-inp-${idx}" class="pg-input pg-select-sm" data-ws-input-select="${idx}">${renderFileOptions(files, preferredInput)}</select>
            </div>` : ""}

          <div class="pg-ws-tool-body" data-ws-body="${idx}" data-ws-kind="${kind}"></div>
        </div>

        ${hasNext ? `
          <div class="pg-ws-connector">
            <div class="pg-ws-connector-line"></div>
            <button type="button" class="pg-pill-btn pg-ws-handoff-btn" data-ws-handoff="${idx}">
              <i class="fa-solid fa-arrow-down"></i> Send Result to Tool ${idx + 2} (${esc(toolsList[idx + 1].name)})
            </button>
          </div>` : ""}
      </div>`;
  }).join("");

  // Restore saved output badges & initialize slotState
  toolsList.forEach((tool, idx) => {
    const key = slotKeyOf(tool, idx);
    const kind = inferWorkbenchKind(tool);
    const savedSlot = sessionInit.slots?.[key] || sessionInit.slots?.[tool.id] || null;
    slotState[key] = {
      toolId: tool.id,
      kind,
      inputFileId: savedSlot?.inputFileId || "",
      params: savedSlot?.params ? { ...savedSlot.params } : {},
      outputMeta: savedSlot?.outputMeta || null,
      taskState: savedSlot?.taskState || "idle",
    };
    if (savedSlot?.outputMeta?.id) {
      slotOutputs.set(idx, savedSlot.outputMeta);
    }
  });

  // Bind header controls
  host.querySelectorAll("[data-ws-full-audio]").forEach((btn) => btn.addEventListener("click", async () => {
    await flushPersist();
    if (typeof onOpenAudioFull === "function") onOpenAudioFull(btn);
  }));
  host.querySelectorAll("[data-ws-rm-tool]").forEach((btn) => btn.addEventListener("click", async () => {
    await flushPersist();
    if (typeof onRemoveTool === "function") onRemoveTool(btn.dataset.wsRmTool);
  }));
  host.querySelectorAll("[data-ws-input-select]").forEach((sel) => sel.addEventListener("change", () => {
    const idx = Number(sel.dataset.wsInputSelect);
    const tool = toolsList[idx];
    const key = tool ? slotKeyOf(tool, idx) : "";
    if (key && slotState[key]) {
      slotState[key].inputFileId = sel.value;
      schedulePersist();
    }
  }));
  host.querySelectorAll("[data-ws-handoff]").forEach((btn) => btn.addEventListener("click", () => {
    const idx = Number(btn.dataset.wsHandoff);
    const out = slotOutputs.get(idx);
    const nextSel = host.querySelector(`[data-ws-input-select="${idx + 1}"]`);
    const nextSlot = host.querySelector(`[data-ws-slot="${idx + 1}"]`);
    if (!out) {
      onToast("Generate or save an output in Tool " + (idx + 1) + " first", "error");
      return;
    }
    if (nextSel) {
      refreshUpstreamDropdowns(idx + 1);
      nextSel.value = out.id;
      nextSel.dispatchEvent(new Event("change"));
    }
    nextSlot?.scrollIntoView({ behavior: "smooth", block: "start" });
    onToast(`Passed ${out.name} into ${toolsList[idx + 1].name}`);
  }));

  // Mount each tool body cleanly
  toolsList.forEach((tool, idx) => {
    const body = host.querySelector(`[data-ws-body="${idx}"]`);
    if (!body) return;
    const kind = body.dataset.wsKind;
    const key = slotKeyOf(tool, idx);
    const st = slotState[key];
    const getSelectedFileId = () => host.querySelector(`[data-ws-input-select="${idx}"]`)?.value || getProjFiles()[getProjFiles().length - 1]?.id || "";

    if (kind === "media-converter") {
      let queue = [];
      let queueId = 0;
      let running = false;
      let cancelRequested = false;
      let currentController = null;
      const downloadUrls = new Set();
      let supportedImageFormats = [];
      let ffmpegFormats = { audio: [], video: [], encoders: [] };
      let ffmpegFormatsLoaded = false;
      let ffmpegEnablePromise = null;
      body.innerHTML = `
        <section class="cv-workbench" data-cv-workbench style="display:grid;gap:14px">
          <style>
            .cv-workbench .cv-import-glow { position:relative; isolation:isolate; border-color:rgba(56,189,248,.55) !important; box-shadow:0 0 0 1px rgba(56,189,248,.12),0 0 14px rgba(56,189,248,.20),inset 0 0 12px rgba(56,189,248,.06); transition:box-shadow .2s ease,transform .2s ease,border-color .2s ease; animation:cv-import-glow 2.8s ease-in-out infinite; }
            .cv-workbench .cv-import-glow:hover,.cv-workbench .cv-import-glow:focus-visible { border-color:rgba(125,211,252,.95) !important; box-shadow:0 0 0 2px rgba(56,189,248,.16),0 0 22px rgba(56,189,248,.34),inset 0 0 14px rgba(56,189,248,.10); transform:translateY(-1px); outline:none; }
            @keyframes cv-import-glow { 0%,100% { box-shadow:0 0 0 1px rgba(56,189,248,.10),0 0 10px rgba(56,189,248,.16),inset 0 0 10px rgba(56,189,248,.04); } 50% { box-shadow:0 0 0 1px rgba(56,189,248,.22),0 0 17px rgba(56,189,248,.28),inset 0 0 12px rgba(56,189,248,.08); } }
            @media (prefers-reduced-motion:reduce) { .cv-workbench .cv-import-glow { animation:none; transition:none; } }
            .cv-workbench [hidden]{display:none!important}
            .cv-workbench [data-cv-intro]{padding:4px 0;min-width:0}
            .cv-workbench [data-cv-overview]{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
            .cv-workbench [data-cv-overview]>.pg-card{min-width:0;border-radius:14px;background:var(--glass-card,rgba(255,255,255,.7));}
            .cv-workbench [data-cv-import-card],.cv-workbench [data-cv-engine-card],.cv-workbench [data-cv-settings-card],.cv-workbench [data-cv-queue-card],.cv-workbench [data-cv-player-card]{min-width:0;border-radius:16px;background:var(--glass-card,rgba(255,255,255,.72));}
            .cv-workbench .cv-player-stage{position:relative;min-height:220px;display:grid;place-items:center;overflow:hidden;border:1px solid var(--line-soft,rgba(148,163,184,.2));border-radius:14px;background:radial-gradient(circle at 50% 0%,rgba(56,189,248,.12),transparent 60%),#080d17;color:#cbd5e1;outline:none;transition:border-color .18s ease,box-shadow .18s ease}
            .cv-workbench .cv-player-stage.is-dragover{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.22),inset 0 0 32px rgba(56,189,248,.12)}
            .cv-workbench .cv-drop-overlay{position:absolute;inset:10px;z-index:3;display:grid;place-content:center;gap:8px;text-align:center;border:1px dashed rgba(125,211,252,.85);border-radius:12px;background:rgba(8,13,23,.92);color:#e0f2fe;pointer-events:none}
            .cv-workbench .cv-drop-overlay[hidden]{display:none!important}
            .cv-workbench .cv-drop-overlay i{font-size:28px;color:#7dd3fc}
            .cv-workbench .cv-drop-overlay strong{font-size:14px}
            .cv-workbench .cv-drop-overlay span{font-size:11px;color:#94a3b8}
            .cv-workbench .cv-player-stage [data-cv-player-image],.cv-workbench .cv-player-stage [data-cv-player-video]{width:100%;max-height:480px;object-fit:contain;background:#05080e}
            .cv-workbench .cv-player-stage [data-cv-player-audio]{width:min(720px,92%);margin:28px auto}
            .cv-workbench .cv-player-empty{text-align:center;padding:34px 20px;color:#94a3b8}
            .cv-workbench .cv-player-empty i{display:block;font-size:30px;color:#7dd3fc;margin-bottom:12px}
            .cv-workbench .cv-player-controls{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
            .cv-workbench .cv-fullscreen-btn{min-height:38px;white-space:nowrap}
            .cv-workbench.is-fullscreen{position:fixed!important;inset:0!important;z-index:100002!important;width:100vw!important;height:100dvh!important;max-width:none!important;max-height:100dvh!important;margin:0!important;padding:18px clamp(14px,2.4vw,38px) 22px!important;overflow:auto!important;display:grid!important;grid-template-columns:minmax(0,1.08fr) minmax(360px,.92fr)!important;grid-template-rows:auto auto minmax(220px,.9fr) auto auto minmax(0,1fr) auto!important;grid-template-areas:"intro intro" "overview overview" "player queue" "import queue" "engine queue" "settings queue" "note note"!important;gap:13px!important;align-content:stretch;background:var(--page-bg,#f8fafc)!important;color:var(--ink-primary,inherit);box-sizing:border-box}
            .cv-workbench.is-fullscreen:fullscreen{width:100vw;height:100dvh}
            .cv-workbench.is-fullscreen [data-cv-intro]{grid-area:intro;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:4px 0 9px;border-bottom:1px solid var(--line-soft,rgba(148,163,184,.2))}
            .cv-workbench.is-fullscreen [data-cv-overview]{grid-area:overview}
            .cv-workbench.is-fullscreen [data-cv-player-card]{grid-area:player}
            .cv-workbench.is-fullscreen [data-cv-import-card]{grid-area:import}
            .cv-workbench.is-fullscreen [data-cv-engine-card]{grid-area:engine}
            .cv-workbench.is-fullscreen [data-cv-settings-card]{grid-area:settings}
            .cv-workbench.is-fullscreen [data-cv-queue-card]{grid-area:queue;min-height:0;display:flex;flex-direction:column;overflow:hidden}
            .cv-workbench.is-fullscreen [data-cv-note]{grid-area:note}
            .cv-workbench.is-fullscreen [data-cv-queue]{flex:1 1 auto;min-height:0;overflow:auto;padding-right:3px;overscroll-behavior:contain}
            .cv-workbench.is-fullscreen [data-cv-import-card],.cv-workbench.is-fullscreen [data-cv-engine-card],.cv-workbench.is-fullscreen [data-cv-settings-card],.cv-workbench.is-fullscreen [data-cv-queue-card]{padding:clamp(12px,1.25vw,20px)!important;box-shadow:0 12px 36px rgba(15,23,42,.06)}
            .cv-workbench.is-fullscreen [data-cv-overview]>.pg-card{padding:14px!important}
            .cv-workbench.is-fullscreen [data-cv-queue-card]>div:first-child{align-items:center}
            .cv-workbench.is-fullscreen [data-cv-note]{font-size:10px;opacity:.86}
            @media(max-width:900px){.cv-workbench.is-fullscreen{grid-template-columns:minmax(0,1fr) minmax(300px,.9fr)!important;gap:10px!important;padding:12px!important}}
            @media(max-width:700px){.cv-workbench.is-fullscreen{display:flex!important;flex-direction:column;align-items:stretch;gap:10px!important;padding:env(safe-area-inset-top,8px) max(8px,env(safe-area-inset-right)) env(safe-area-inset-bottom,8px) max(8px,env(safe-area-inset-left))!important;overflow:auto!important}.cv-workbench.is-fullscreen [data-cv-intro]{align-items:center}.cv-workbench.is-fullscreen [data-cv-intro]>div:first-child{min-width:0}.cv-workbench.is-fullscreen [data-cv-overview]{grid-template-columns:repeat(3,minmax(165px,1fr));overflow-x:auto;padding-bottom:2px}.cv-workbench.is-fullscreen [data-cv-import-card],.cv-workbench.is-fullscreen [data-cv-engine-card],.cv-workbench.is-fullscreen [data-cv-settings-card],.cv-workbench.is-fullscreen [data-cv-queue-card]{flex:0 0 auto}.cv-workbench.is-fullscreen [data-cv-queue]{max-height:42dvh;min-height:190px;overflow:auto}.cv-workbench.is-fullscreen [data-cv-note]{line-height:1.45}.cv-workbench.is-fullscreen [data-cv-import-card] .pg-two-col{grid-template-columns:minmax(0,1fr)}}
          </style>
          <div data-cv-intro style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:10px"><span class="pg-ico pg-ico-blue"><i class="fa-solid fa-dumbbell"></i></span><div><strong>Bench Press</strong><p class="pg-muted" style="margin:3px 0 0;font-size:11px">Upscale · Compress · Play · Convert · Restore</p></div></div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span style="font-size:10px;font-weight:800;color:#059669;background:rgba(16,185,129,.1);border:1px solid rgba(16,185,129,.24);padding:6px 9px;border-radius:999px">DEVICE-ONLY PROCESSING</span><button type="button" class="pg-pill-btn cv-fullscreen-btn" data-cv-fullscreen aria-label="Enter full screen" aria-pressed="false"><i class="fa-solid fa-expand"></i> Full screen</button><button type="button" class="pg-pill-btn cv-device-alerts" data-cv-device-alerts aria-label="Enable device completion alerts"><i class="fa-regular fa-bell"></i> Alerts</button></div>
          </div>
          <div class="pg-ws-mini-grid" data-cv-overview>
            <div class="pg-card" style="padding:12px"><b><i class="fa-regular fa-image"></i> Photo tools</b><p class="pg-muted" style="margin:5px 0 0">2× / 4× high-quality resampling, AVIF/WebP conversion and safe output limits.</p></div>
            <div class="pg-card" style="padding:12px"><b><i class="fa-solid fa-wave-square"></i> Audio player</b><p class="pg-muted" style="margin:5px 0 0">Browser playback first; local format conversion when a codec is missing.</p></div>
            <div class="pg-card" style="padding:12px"><b><i class="fa-solid fa-film"></i> Video lab</b><p class="pg-muted" style="margin:5px 0 0">Compress, resize, 2× Lanczos upscale and sharpen with detected encoders.</p></div>
          </div>
          <div class="pg-card" data-cv-player-card style="padding:14px;display:grid;gap:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div><strong>Media player</strong><p class="pg-muted" data-cv-player-status style="font-size:11px;margin:3px 0 0">Select Preview on an imported file to play it here.</p></div>
              <span style="font-size:10px;border:1px solid rgba(56,189,248,.28);color:#38bdf8;border-radius:999px;padding:5px 8px">LOCAL PLAYBACK</span>
            </div>
            <div class="cv-player-stage" data-cv-player-stage tabindex="0" role="region" aria-label="Bench Press media player. Drop an image, audio or video file here.">
              <div class="cv-player-empty" data-cv-player-empty><i class="fa-solid fa-cloud-arrow-up"></i><strong>Drop media to preview</strong><p style="font-size:11px;margin:5px 0 0">Drop an image, audio or video file here, or use Import files below.</p></div>
              <img data-cv-player-image alt="Bench Press image preview" hidden />
              <video data-cv-player-video controls playsinline preload="metadata" hidden></video>
              <audio data-cv-player-audio controls preload="metadata" hidden></audio>
              <div class="cv-drop-overlay" data-cv-drop-overlay hidden><i class="fa-solid fa-cloud-arrow-down"></i><strong>Drop to add media</strong><span>Originals stay untouched in this project</span></div>
            </div>
            <div class="cv-player-controls">
              <strong data-cv-player-title style="font-size:12px;overflow-wrap:anywhere">Waiting for media</strong>
              <div style="display:flex;gap:7px;flex-wrap:wrap">
                <button type="button" class="pg-pill-btn" data-cv-player-copy hidden><i class="fa-solid fa-wand-magic-sparkles"></i> Transcode for playback</button>
                <button type="button" class="pg-pill-btn" data-cv-player-original hidden><i class="fa-solid fa-download"></i> Download original</button>
              </div>
            </div>
          </div>
          <div class="pg-card" data-cv-import-card style="padding:14px;display:grid;gap:10px">
            <div><strong>Add files</strong><p class="pg-muted" style="margin:3px 0 0;font-size:11px">Choose project files or add files from your device. Originals are stored in local IndexedDB project storage.</p></div>
            <div class="pg-two-col">
              <div style="display:grid;gap:6px"><label class="pg-mini-label" for="cv-existing-${idx}">Existing project file</label><select id="cv-existing-${idx}" class="pg-input" data-cv-existing><option value="">Choose a file…</option>${getUserProjectFiles(getProjFiles()).map((f) => `<option value="${esc(f.id)}">${esc(f.name)} (${formatBytes(f.size)})</option>`).join("")}</select></div>
              <div style="display:flex;align-items:end;gap:8px;flex-wrap:wrap"><button type="button" class="pg-pill-btn cv-import-glow" data-cv-add-existing><i class="fa-solid fa-plus"></i> Add selected</button><label class="pg-primary-btn cv-import-glow" style="display:inline-flex;align-items:center;gap:7px;cursor:pointer"><i class="fa-solid fa-folder-open"></i> Import files<input type="file" multiple accept="image/*,audio/*,video/*,.avif,.heic,.heif,.psd,.psb,.jxl,.qoi,.ico,.tga,.dds,.exr,.hdr,.jp2,.j2k,.dng,.cr2,.cr3,.nef,.nrw,.arw,.orf,.raf,.rw2,.pef,.srw,.3fr,.iiq,.flac,.mkv,.mov" data-cv-upload hidden></label></div>
            </div>
            <div class="pg-muted" style="font-size:11px;line-height:1.5">Limit: 120 MB per image/audio file, 180 MB per video file and 80 megapixels per image. Video and advanced audio use browser memory; convert sequentially.</div>
          </div>
          <div class="pg-card" data-cv-engine-card style="padding:14px;display:grid;gap:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <div><strong>Video & advanced audio engine</strong><p class="pg-muted" data-cv-engine-status style="margin:3px 0 0;font-size:11px">Optional first-use download: FFmpeg.wasm core is about 31 MB. It is loaded only when requested and runs locally in a browser Worker.</p></div>
              <button type="button" class="pg-pill-btn cv-import-glow" data-cv-enable-ffmpeg><i class="fa-solid fa-download"></i> Load advanced formats</button>
            </div>
            <div data-cv-engine-progress-wrap hidden class="sp-lime-capsule">
              <div class="sp-lime-capsule-head">
                <span class="sp-lime-capsule-icon"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span class="sp-lime-capsule-title">Local Engine Download</span></span>
                <span class="sp-lime-capsule-badge" data-cv-engine-badge>Now</span>
              </div>
              <div class="sp-lime-capsule-track"><span class="sp-lime-capsule-fill" data-cv-engine-progress style="width:0%"></span></div>
              <div class="sp-lime-capsule-labels"><span>INIT</span><span>CORE</span><span>READY</span></div>
            </div>
          </div>
          <div class="pg-card" data-cv-settings-card style="padding:14px;display:grid;gap:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>Upscale & compression controls</strong><span class="pg-muted" style="font-size:10px">Source files are never overwritten</span></div>
            <div class="pg-two-col">
              <label class="pg-ws-mini-ctrl"><span>Output quality <b data-cv-quality-value>90%</b></span><input type="range" min="10" max="100" step="5" value="90" data-cv-quality></label>
              <label class="pg-ws-mini-ctrl"><span>Photo resize ceiling</span><select class="pg-input" data-cv-dimension><option value="0">Keep source dimensions</option><option value="4096">4096 px max</option><option value="2048">2048 px max</option></select></label>
            </div>
            <div class="pg-two-col">
              <label class="pg-ws-mini-ctrl"><span>Photo upscale size</span><select class="pg-input" data-cv-image-scale><option value="1">Original · 1×</option><option value="2">Upscale · 2×</option><option value="4">Upscale · 4×</option></select></label>
              <label class="pg-ws-mini-ctrl"><span>Photo upscale method</span><select class="pg-input" data-cv-upscale-mode><option value="resample">High-quality resampling</option><option value="ai">AI detail reconstruction · Real-ESRGAN</option></select></label>
            </div>
            <div class="pg-two-col">
              <label class="pg-ws-mini-ctrl"><span>Video resize / enhance</span><select class="pg-input" data-cv-video-scale><option value="1">Original · 1×</option><option value="2">2× Lanczos + sharpen</option></select></label>
              <label class="pg-ws-mini-ctrl"><span>Video compression profile</span><select class="pg-input" data-cv-encode-preset><option value="balanced">Balanced quality + speed</option><option value="compact">Smaller file · slower encode</option><option value="fast">Fast export · larger file</option></select></label>
            </div>
            <label class="pg-ws-mini-ctrl"><span>Maximum video height (when not upscaling)</span><select class="pg-input" data-cv-video-dimension><option value="0">Keep source dimensions</option><option value="1080">1080p max</option><option value="720">720p max</option><option value="480">480p max</option></select></label>
            <label class="pg-ws-mini-ctrl"><span>JPEG background</span><input type="color" value="#ffffff" data-cv-background></label>
          </div>
          <div class="pg-card" data-cv-queue-card style="padding:14px;display:grid;gap:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><div style="display:flex;align-items:center;gap:12px"><div class="sp-radial-gauge is-sm" data-cv-queue-gauge aria-hidden="true"><svg viewBox="0 0 88 88"><defs><linearGradient id="spRgGrad-cv" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f5f3ff"/><stop offset="55%" stop-color="#c4b5fd"/><stop offset="100%" stop-color="#7c3aed"/></linearGradient></defs><circle class="sp-radial-gauge-track" cx="44" cy="44" r="34" stroke-dasharray="162.4 213.6" transform="rotate(136 44 44)" /><circle class="sp-radial-gauge-arc" data-cv-queue-arc cx="44" cy="44" r="34" stroke="url(#spRgGrad-cv)" stroke-dasharray="0 213.6" transform="rotate(136 44 44)" /></svg><div class="sp-radial-gauge-core"><strong class="sp-radial-gauge-value" data-cv-queue-pct>0</strong><span class="sp-radial-gauge-unit">%</span></div></div><div><strong>Conversion queue</strong><p class="pg-muted" data-cv-summary style="margin:3px 0 0;font-size:11px">Choose an output format on each file card, then convert.</p></div></div><div style="display:flex;gap:7px;flex-wrap:wrap"><button type="button" class="pg-pill-btn" data-cv-clear>Clear completed</button><button type="button" class="pg-pill-btn" data-cv-cancel disabled>Cancel queue</button><button type="button" class="pg-primary-btn sp-iri-btn cv-import-glow" data-cv-run disabled><i class="fa-solid fa-play"></i> Convert all</button></div></div>
            <div data-cv-queue><div class="pg-muted" style="padding:20px;text-align:center;border:1px dashed var(--line-soft);border-radius:12px">Your files will appear here.</div></div>
            <div class="pg-muted" data-cv-status role="status" aria-live="polite" style="font-size:11px">Conversions run locally. Nothing is sent to the server.</div>
          </div>
          <div class="pg-muted" data-cv-note style="font-size:11px;line-height:1.55">Image outputs use local WebAssembly codecs. Optional Real-ESRGAN AI upscaling reconstructs plausible detail and can change texture; it is not pixel-faithful. Video scaling uses Lanczos and sharpening, not AI frame synthesis. FFmpeg output formats are detected from installed codecs. Browser decoding and codec coverage vary by device; unsupported files can be transcoded locally when FFmpeg supports their source codec. EXIF metadata is not copied and animated image output may be flattened. Originals remain untouched in this project.</div>
        </section>`;

      const cvWorkbench = body.querySelector(".cv-workbench");
      const cvQ = (selector) => cvWorkbench.querySelector(selector);
      const ffmpegAssetsStorageKey = "sp-flow-converter-ffmpeg-assets-v1";
      let ffmpegAssetsCached = false;
      try { ffmpegAssetsCached = localStorage.getItem(ffmpegAssetsStorageKey) === "1"; } catch {}
      const fullscreenController = createWorkspaceFullscreen(cvWorkbench, {
        onChange: (active) => {
          const button = cvQ("[data-cv-fullscreen]");
          if (!button) return;
          button.innerHTML = active ? '<i class="fa-solid fa-compress"></i> Exit full screen' : '<i class="fa-solid fa-expand"></i> Full screen';
          button.setAttribute("aria-label", active ? "Exit full screen" : "Enter full screen");
          button.setAttribute("aria-pressed", active ? "true" : "false");
          button.title = active ? "Exit full screen" : "Enter full screen";
        },
      });
      cvQ("[data-cv-fullscreen]").addEventListener("click", () => fullscreenController.toggle());
      const queueHost = cvQ("[data-cv-queue]");
      const statusEl = cvQ("[data-cv-status]");
      bindDeviceOperationAlertButton(cvQ("[data-cv-device-alerts]"), { onStatus: (message) => { statusEl.textContent = message; } });
      const runBtn = cvQ("[data-cv-run]");
      const cancelBtn = cvQ("[data-cv-cancel]");
      const existingSelect = cvQ("[data-cv-existing]");
      const qualityInput = cvQ("[data-cv-quality]");
      const qualityValue = cvQ("[data-cv-quality-value]");
      const dimensionInput = cvQ("[data-cv-dimension]");
      const imageScaleInput = cvQ("[data-cv-image-scale]");
      const upscaleModeInput = cvQ("[data-cv-upscale-mode]");
      const videoScaleInput = cvQ("[data-cv-video-scale]");
      const encodePresetInput = cvQ("[data-cv-encode-preset]");
      const backgroundInput = cvQ("[data-cv-background]");
      const videoDimensionInput = cvQ("[data-cv-video-dimension]");
      const playerStage = cvQ("[data-cv-player-stage]");
      const playerDropOverlay = cvQ("[data-cv-drop-overlay]");
      const playerImage = cvQ("[data-cv-player-image]");
      const playerVideo = cvQ("[data-cv-player-video]");
      const playerAudio = cvQ("[data-cv-player-audio]");
      const playerEmpty = cvQ("[data-cv-player-empty]");
      const playerTitle = cvQ("[data-cv-player-title]");
      const playerStatus = cvQ("[data-cv-player-status]");
      const playerCopyButton = cvQ("[data-cv-player-copy]");
      const playerOriginalButton = cvQ("[data-cv-player-original]");
      let playerObjectUrl = "";
      let playerItem = null;
      let playerOriginalFile = null;
      let playerActiveFile = null;
      let playerController = null;
      const enableFFmpegButton = cvQ("[data-cv-enable-ffmpeg]");
      const engineStatus = cvQ("[data-cv-engine-status]");
      const engineProgressWrap = cvQ("[data-cv-engine-progress-wrap]");
      const engineProgress = cvQ("[data-cv-engine-progress]");
      const engineBadge = cvQ("[data-cv-engine-badge]");
      const queueArc = cvQ("[data-cv-queue-arc]");
      const queuePct = cvQ("[data-cv-queue-pct]");
      if (ffmpegAssetsCached) {
        enableFFmpegButton.hidden = true;
        engineStatus.textContent = "FFmpeg engine files were downloaded previously. Cached files will be reused when an audio or video conversion needs them.";
      }
      
      const getQueueFormats = (item) => {
        if (item.kind === "image") return supportedImageFormats;
        if (item.kind === "audio") {
          const audioFormats = [
            { value: "wav", label: "WAV · 16-bit PCM" },
            ...ffmpegFormats.audio.filter((entry) => entry.value !== "wav"),
          ];
          return audioFormats;
        }
        if (item.kind === "video") return ffmpegFormats.video;
        return [];
      };
      const pickDefaultFormat = () => ""; // Make the user choose the output destination explicitly.
      const renderQueue = () => {
        const pending = queue.filter((item) => item.status === "queued").length;
        const convertible = queue.filter((item) => item.status === "queued" && item.format).length;
        const waitingForFormats = queue.filter((item) => item.status === "queued" && !item.format).length;
        const complete = queue.filter((item) => item.status === "done").length;
        const failed = queue.filter((item) => item.status === "failed").length;
        const blocked = queue.filter((item) => item.status === "unsupported").length;
        const active = queue.filter((item) => item.status === "running").length;
        const avgProgress = queue.length
          ? Math.round(queue.reduce((sum, item) => sum + (item.status === "done" ? 100 : item.status === "running" ? Math.max(0, Math.min(99, Number(item.progress) || 0)) : 0), 0) / queue.length)
          : 0;
        if (queuePct) queuePct.textContent = String(avgProgress);
        if (queueArc) queueArc.setAttribute("stroke-dasharray", `${(162.4 * avgProgress / 100).toFixed(1)} 213.6`);
        cvQ("[data-cv-summary]").textContent = `${queue.length} file${queue.length === 1 ? "" : "s"} · ${complete} complete · ${pending} queued${waitingForFormats ? ` · ${waitingForFormats} need formats` : ""}${failed ? ` · ${failed} failed` : ""}${blocked ? ` · ${blocked} unavailable` : ""}${active ? " · processing" : ""}`;
        runBtn.disabled = running || convertible === 0;
        cancelBtn.disabled = !running;
        if (!queue.length) {
          queueHost.innerHTML = `<div class="pg-muted" style="padding:20px;text-align:center;border:1px dashed var(--line-soft);border-radius:12px">Your files will appear here.</div>`;
          return;
        }
        queueHost.innerHTML = queue.map((item) => {
          const availableFormats = getQueueFormats(item);
          const validSelection = availableFormats.some((entry) => entry.value === item.format);
          if (item.status === "queued" && item.format && !validSelection) item.format = "";
          const formats = availableFormats.length
            ? `<option value="" disabled ${!item.format ? "selected" : ""}>Choose output format…</option>` + availableFormats.map((format) => `<option value="${esc(format.value)}" ${item.format === format.value ? "selected" : ""}>${esc(format.label)}</option>`).join("")
            : `<option value="">${item.kind === "image" ? "No local image encoder available" : ffmpegFormatsLoaded ? "No alternate output encoder available" : "Load advanced formats to view options"}</option>`;
          const stateText = item.status === "running" ? `${item.progress || 0}% · ${esc(item.phase || "Processing")}`
            : item.status === "done" ? "Complete"
            : item.status === "failed" ? esc(item.error || "Failed")
            : item.status === "cancelled" ? "Cancelled"
            : item.status === "unsupported" ? esc(item.error || "Not available in this browser")
            : !item.format ? "Choose an output format" : "Ready";
          const download = item.outputUrl ? `<a href="${esc(item.outputUrl)}" download="${esc(item.outputName)}" class="pg-pill-btn"><i class="fa-solid fa-download"></i> Output</a>` : "";
          const previewAction = `<button type="button" class="pg-pill-btn" data-cv-preview="${item.id}"><i class="fa-solid fa-play"></i> Preview</button>`;
          const originalAction = item.status === "done" ? `<button type="button" class="pg-pill-btn" data-cv-restore="${item.id}"><i class="fa-solid fa-rotate-left"></i> Original</button>` : "";
          const needsEngine = item.status === "queued" && !item.format && !ffmpegFormatsLoaded && (item.kind === "audio" || item.kind === "video");
          const convertAction = ["queued", "failed", "cancelled"].includes(item.status)
            ? needsEngine
              ? `<button type="button" class="pg-pill-btn cv-import-glow" data-cv-load-item><i class="fa-solid fa-bolt"></i> ${ffmpegAssetsCached ? "Activate cached engine" : "Load formats"}</button>`
              : `<button type="button" class="pg-pill-btn cv-import-glow" data-cv-convert="${item.id}" ${!item.format || running ? "disabled" : ""}><i class="fa-solid fa-play"></i> Convert</button>`
            : "";
          const formatRow = ["image", "audio", "video"].includes(item.kind) && ["queued", "failed", "cancelled"].includes(item.status)
            ? `<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px"><div style="display:grid;gap:5px;min-width:0"><label class="pg-mini-label" for="cv-format-${item.id}">Convert ${item.kind} to</label><select class="pg-input" style="width:100%;min-width:0" id="cv-format-${item.id}" data-cv-format="${item.id}" aria-label="Choose output format for ${esc(item.name)}" ${!availableFormats.length ? "disabled" : ""}>${formats}</select><small class="pg-muted">Current format: ${esc(String(item.sourceFormat || "unknown").toUpperCase())}. Choose the same format to re-encode or compress.</small></div>${convertAction}</div>`
            : "";
          return `<div class="pg-card" style="padding:11px;margin-bottom:8px;display:grid;gap:8px">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap"><div style="min-width:0"><b style="font-size:12px;overflow-wrap:anywhere">${esc(item.name)}</b><div class="pg-muted" style="font-size:10px;margin-top:3px">${esc(item.kind.toUpperCase())} · ${formatBytes(item.size)} · ${esc(stateText)}</div></div><div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">${previewAction}${download}${originalAction}<button type="button" class="pg-icon-mini" data-cv-remove="${item.id}" aria-label="Remove ${esc(item.name)}" ${item.status === "running" ? "disabled" : ""}><i class="fa-solid fa-xmark"></i></button></div></div>
            ${formatRow}
            ${item.status === "running" ? `<div style="height:5px;border-radius:99px;background:var(--line-soft);overflow:hidden"><span style="display:block;width:${Math.max(0, Math.min(100, item.progress || 0))}%;height:100%;background:linear-gradient(90deg,#38bdf8,#8b5cf6)"></span></div>` : ""}
            ${item.note ? `<div class="pg-muted" style="font-size:10px;line-height:1.45">${esc(item.note)}</div>` : ""}
          </div>`;
        }).join("");
      };
      const imageFormatsPromise = getSupportedImageOutputFormats().then((formats) => {
        supportedImageFormats = formats;
        queue.forEach((item) => {
          if (item.kind === "image" && item.status === "unsupported" && formats.length) {
            item.status = "queued";
            item.error = "";
            item.format = "";
          }
        });
        renderQueue();
        return formats;
      }).catch(() => []);
      const refreshExistingSelect = (preferred = "") => {
        const files = getUserProjectFiles(getProjFiles());
        existingSelect.innerHTML = `<option value="">Choose a file…</option>` + files.map((file) => `<option value="${esc(file.id)}" ${file.id === preferred ? "selected" : ""}>${esc(file.name)} (${formatBytes(file.size)})</option>`).join("");
      };
      const addQueueItem = async (file, meta = null) => {
        const detected = await detectMediaFile(file);
        const existingItem = queue.find((item) => item.fileId && item.fileId === meta?.id && item.status !== "failed");
        if (existingItem) return existingItem;
        if (detected.kind === "image") await imageFormatsPromise;
        const item = {
          id: ++queueId,
          file,
          fileId: meta?.id || "",
          name: file.name || meta?.name || "media-file",
          size: file.size,
          kind: detected.kind,
          sourceFormat: detected.format || "",
          format: "",
          status: "queued",
          error: "",
          progress: 0,
          phase: "",
          outputUrl: "",
          outputName: "",
          note: "",
        };
        const available = getQueueFormats(item);
        item.format = "";
        const unsupportedReason = item.kind === "image" && !available.length
          ? "This browser does not expose another supported Canvas image format."
          : (item.kind === "audio" || item.kind === "video") && ffmpegFormatsLoaded && !available.length
            ? "No supported output encoder is available in this FFmpeg build."
            : "";
        if (unsupportedReason) {
          item.status = "unsupported";
          item.error = unsupportedReason;
        }
        queue.push(item);
        renderQueue();
        return item;
      };
      const importMediaFiles = async (files, { previewLast = false } = {}) => {
        let lastItem = null;
        for (const file of Array.from(files || [])) {
          try {
            await detectMediaFile(file);
            const updated = await addFilesToProject(projectId, [{ file, role: "converter-source" }], { silent: true });
            const meta = updated?.files?.[updated.files.length - 1];
            if (!meta) throw new Error("Could not add the original file to this project.");
            const record = await getProjectFileRecord(meta.id);
            const source = record?.blob
              ? (record.blob instanceof File ? record.blob : new File([record.blob], meta.name || file.name, { type: meta.type || file.type || "application/octet-stream" }))
              : file;
            lastItem = await addQueueItem(source, meta);
            refreshExistingSelect(meta.id);
          } catch (error) {
            onToast(file.name + ": " + (error?.message || "Could not add this media file."), "error");
          }
        }
        if (previewLast && lastItem) setPlayerFile(lastItem);
        if (typeof onFilesUpdated === "function") onFilesUpdated(getProjFiles());
        if (lastItem) statusEl.textContent = "Added " + lastItem.name + " to the Bench Press queue.";
        return lastItem;
      };
      cvQ("[data-cv-add-existing]").addEventListener("click", async () => {
        const fileId = existingSelect.value;
        if (!fileId) { onToast("Choose a project file first.", "info"); return; }
        const record = await getProjectFileRecord(fileId);
        if (!record?.blob) { onToast("That project file is no longer available in local storage.", "error"); return; }
        try { const source = record.blob instanceof File ? record.blob : new File([record.blob], record.name || "project-file", { type: record.type || record.blob.type || "application/octet-stream" }); await addQueueItem(source, { id: fileId, name: record.name }); onToast("Added to the Bench Press queue."); }
        catch (error) { onToast(error.message || "Could not identify this file.", "error"); }
      });
      cvQ("[data-cv-upload]").addEventListener("change", async (event) => {
        const files = Array.from(event.currentTarget.files || []);
        event.currentTarget.value = "";
        await importMediaFiles(files);
      });
      const showPlayerCodecError = () => {
        playerStatus.textContent = "This browser cannot decode this file's media codec. Bench Press can try a local compatibility copy.";
        playerCopyButton.hidden = false;
      };
      const setPlayerFile = (item, originalFile = item?.file) => {
        if (!item?.file) return;
        for (const media of [playerVideo, playerAudio]) {
          media.pause();
          media.onerror = null;
          media.onloadedmetadata = null;
          media.removeAttribute("src");
          media.load();
          media.hidden = true;
        }
        playerImage.onerror = null;
        playerImage.onload = null;
        playerImage.removeAttribute("src");
        playerImage.hidden = true;
        if (playerObjectUrl) URL.revokeObjectURL(playerObjectUrl);
        playerObjectUrl = URL.createObjectURL(item.file);
        playerItem = item;
        playerOriginalFile = originalFile || item.file;
        playerActiveFile = item.file;
        playerTitle.textContent = item.name || item.file.name || "Media file";
        playerOriginalButton.hidden = false;
        playerCopyButton.hidden = true;
        playerCopyButton.disabled = false;
        playerCopyButton.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Transcode for playback';
        if (item.kind === "image") {
          playerImage.hidden = false;
          playerImage.onerror = showPlayerCodecError;
          playerImage.onload = () => { playerStatus.textContent = "Image preview · original source retained in this project."; };
          playerImage.src = playerObjectUrl;
        } else if (item.kind === "video") {
          playerVideo.hidden = false;
          playerVideo.onerror = showPlayerCodecError;
          playerVideo.onloadedmetadata = () => { playerStatus.textContent = "Video ready · use the native playback controls."; };
          playerVideo.src = playerObjectUrl;
          playerVideo.load();
        } else if (item.kind === "audio") {
          playerAudio.hidden = false;
          playerAudio.onerror = showPlayerCodecError;
          playerAudio.onloadedmetadata = () => { playerStatus.textContent = "Audio ready · use the native playback controls."; };
          playerAudio.src = playerObjectUrl;
          playerAudio.load();
        }
        if (item.kind === "image") playerStatus.textContent = "Image preview · original source retained in this project.";
        else playerStatus.textContent = "Checking browser codec support…";
        playerEmpty.hidden = true;
      };
      let playerDragDepth = 0;
      const hasDraggedFiles = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
      playerStage.addEventListener("dragenter", (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        playerDragDepth++;
        playerStage.classList.add("is-dragover");
        playerDropOverlay.hidden = false;
      });
      playerStage.addEventListener("dragover", (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      });
      playerStage.addEventListener("dragleave", (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        playerDragDepth = Math.max(0, playerDragDepth - 1);
        if (!playerDragDepth || !playerStage.contains(event.relatedTarget)) {
          playerDragDepth = 0;
          playerStage.classList.remove("is-dragover");
          playerDropOverlay.hidden = true;
        }
      });
      playerStage.addEventListener("drop", async (event) => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        playerDragDepth = 0;
        playerStage.classList.remove("is-dragover");
        playerDropOverlay.hidden = true;
        await importMediaFiles(Array.from(event.dataTransfer?.files || []), { previewLast: true });
      });
      const downloadOriginalFile = (file) => {
        if (!file) return;
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name || "bench-press-original";
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
      };
      playerOriginalButton.addEventListener("click", () => downloadOriginalFile(playerOriginalFile));
      playerCopyButton.addEventListener("click", async () => {
        if (!playerOriginalFile || !playerItem || playerController) return;
        playerCopyButton.disabled = true;
        playerCopyButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Preparing copy…';
        playerStatus.textContent = "Preparing a local compatibility conversion…";
        playerController = new AbortController();
        try {
          let targetFormat = "png";
          if (playerItem.kind === "video" || playerItem.kind === "audio") {
            const formats = await loadFFmpegFormats();
            const options = playerItem.kind === "video" ? formats.video : formats.audio;
            const preference = playerItem.kind === "video"
              ? ["mp4", "webm", "ogv"]
              : ["mp3", "m4a", "opus", "ogg", "flac", "wav"];
            targetFormat = preference.find((format) => {
              if (!options.some((option) => option.value === format)) return false;
              if (format === "mp4") return formats.encoders.includes("aac");
              if (format === "webm") return formats.encoders.includes("libopus") || formats.encoders.includes("libvorbis");
              if (format === "ogv") return formats.encoders.includes("libvorbis");
              return true;
            }) || "";
            if (!targetFormat) throw new Error("No compatible output encoder is available in this FFmpeg build.");
          }
          const result = await convertMediaFile(playerOriginalFile, {
            format: targetFormat,
            quality: 92,
            maxDimension: 0,
            scaleFactor: 1,
            videoScaleFactor: 1,
            maxVideoHeight: 0,
            background: "#ffffff",
            signal: playerController.signal,
            onProgress: (progress) => {
              playerStatus.textContent = progress.label || "Creating a local playback copy…";
            },
          });
          const updated = await addFilesToProject(projectId, [{ file: result.file, role: "bench-press-playback-copy" }], { silent: true });
          const meta = updated?.files?.[updated.files.length - 1];
          if (!meta) throw new Error("The compatible copy was created but could not be saved to this project.");
          const original = playerOriginalFile;
          setPlayerFile({ ...playerItem, file: result.file, name: result.file.name, sourceFormat: targetFormat }, original);
          playerStatus.textContent = "Compatible copy saved to this project. Original remains unchanged and can be downloaded.";
          if (typeof onFilesUpdated === "function") onFilesUpdated(getProjFiles());
        } catch (error) {
          playerStatus.textContent = error?.name === "AbortError" ? "Playback conversion cancelled." : (error?.message || "Could not create a compatible playback copy.");
          playerCopyButton.hidden = false;
          playerCopyButton.disabled = false;
          playerCopyButton.innerHTML = '<i class="fa-solid fa-rotate"></i> Retry playable copy';
        } finally {
          playerController = null;
        }
      });
            queueHost.addEventListener("change", (event) => {
        const select = event.target.closest?.("[data-cv-format]");
        if (!select) return;
        const item = queue.find((entry) => entry.id === Number(select.dataset.cvFormat));
        if (item && ["queued", "failed", "cancelled"].includes(item.status)) {
          item.format = select.value;
          statusEl.textContent = item.format ? `${item.name} is set to ${item.format.toUpperCase()}.` : "Choose an output format for each file.";
          renderQueue();
        }
      });
      queueHost.addEventListener("click", (event) => {
        const previewButton = event.target.closest?.("[data-cv-preview]");
        if (previewButton) {
          const item = queue.find((entry) => entry.id === Number(previewButton.dataset.cvPreview));
          if (item) setPlayerFile(item);
          return;
        }
        const restoreButton = event.target.closest?.("[data-cv-restore]");
        if (restoreButton) {
          const item = queue.find((entry) => entry.id === Number(restoreButton.dataset.cvRestore));
          if (item?.file) downloadOriginalFile(item.file);
          return;
        }
        const loadButton = event.target.closest?.("[data-cv-load-item]");
        if (loadButton) {
          loadFFmpegFormats().then(() => {
            statusEl.textContent = "Advanced formats are ready. Select an output format, then press Convert.";
          }).catch((error) => {
            statusEl.textContent = "Could not load advanced formats: " + (error?.message || "check your connection and retry.");
          });
          return;
        }
        const convertButton = event.target.closest?.("[data-cv-convert]");
        if (convertButton) {
          const id = Number(convertButton.dataset.cvConvert);
          processQueue([id]);
          return;
        }
        const button = event.target.closest?.("[data-cv-remove]");
        if (!button) return;
        const id = Number(button.dataset.cvRemove);
        const item = queue.find((entry) => entry.id === id);
        if (item?.outputUrl) { URL.revokeObjectURL(item.outputUrl); downloadUrls.delete(item.outputUrl); }
        queue = queue.filter((entry) => entry.id !== id);
        renderQueue();
      });
      qualityInput.addEventListener("input", () => { qualityValue.textContent = `${qualityInput.value}%`; });
      const loadFFmpegFormats = async () => {
        if (ffmpegEnablePromise) return ffmpegEnablePromise;
        enableFFmpegButton.disabled = true;
        engineProgressWrap.hidden = false;
        engineProgress.style.width = "0%";
        engineStatus.textContent = "Loading the local FFmpeg engine…";
        ffmpegEnablePromise = getSupportedFFmpegFormats({
          onProgress: (event) => {
            if (event.phase === "download") {
              const progress = Number(event.progress) || 0;
              engineProgress.style.width = progress + "%";
              if (engineBadge) engineBadge.textContent = Math.round(progress) + "%";
              engineStatus.textContent = "Downloading FFmpeg " + (event.asset || "engine") + " · " + progress + "%";
            } else {
              if (engineBadge) engineBadge.textContent = "Check";
              engineStatus.textContent = "Checking supported encoders…";
            }
          },
        }).then((formats) => {
          ffmpegFormats = formats;
          ffmpegFormatsLoaded = true;
          queue.forEach((item) => {
            if (item.kind !== "audio" && item.kind !== "video") return;
            const options = getQueueFormats(item);
            if (!options.length) {
              item.status = "unsupported";
              item.error = "No supported output encoder is available in this FFmpeg build.";
              item.format = "";
              return;
            }
            if (!options.some((option) => option.value === item.format)) {
              item.format = "";
            }
            if (item.status === "unsupported") { item.status = "queued"; item.error = ""; }
          });
          engineStatus.textContent = "Engine ready · " + formats.video.length + " video format(s) · " + formats.audio.length + " audio format(s). Media stays on this device.";
          notifyDeviceOperation({ title: "Converter resources ready", body: "The local FFmpeg engine is ready for audio and video conversion.", tag: "converter-ffmpeg-ready", route: "#room", tool: "converter" });
          ffmpegAssetsCached = true;
          try { localStorage.setItem(ffmpegAssetsStorageKey, "1"); } catch {}
          enableFFmpegButton.hidden = true;
          engineProgress.style.width = "100%";
          if (engineBadge) engineBadge.textContent = "Ready";
          renderQueue();
          return formats;
        }).catch((error) => {
          engineStatus.textContent = "FFmpeg could not load: " + (error?.message || "check your connection and retry.");
          throw error;
        }).finally(() => {
          ffmpegEnablePromise = null;
          if (ffmpegFormatsLoaded) {
            enableFFmpegButton.hidden = true;
          } else {
            enableFFmpegButton.hidden = false;
            enableFFmpegButton.disabled = false;
            enableFFmpegButton.innerHTML = '<i class="fa-solid fa-rotate"></i> Retry advanced formats';
          }
        });
        return ffmpegEnablePromise;
      };
      enableFFmpegButton.addEventListener("click", () => { loadFFmpegFormats().catch(() => {}); });
      cvQ("[data-cv-clear]").addEventListener("click", () => {
        queue.filter((item) => ["done", "failed", "cancelled", "unsupported"].includes(item.status)).forEach((item) => {
          if (item.outputUrl) { URL.revokeObjectURL(item.outputUrl); downloadUrls.delete(item.outputUrl); }
        });
        queue = queue.filter((item) => !["done", "failed", "cancelled", "unsupported"].includes(item.status));
        renderQueue();
      });
      cancelBtn.addEventListener("click", () => {
        cancelRequested = true;
        currentController?.abort();
        statusEl.textContent = "Cancelling current conversion and stopping remaining queued jobs…";
      });
      const processQueue = async (onlyIds = null) => {
        if (running) return;
        const selectedIds = onlyIds ? new Set(onlyIds) : null;
        const pendingItems = queue.filter((item) =>
          ["queued", "failed", "cancelled"].includes(item.status) && item.format && (!selectedIds || selectedIds.has(item.id))
        );
        if (!pendingItems.length) {
          statusEl.textContent = "Choose an output format first. For video or additional audio formats, load advanced formats.";
          return;
        }
        running = true;
        cancelRequested = false;
        const failures = [];
        renderQueue();
        try {
          for (const item of pendingItems) {
            if (cancelRequested || destroyed) { item.status = "cancelled"; continue; }
            currentController = new AbortController();
            item.status = "running";
            item.error = "";
            item.progress = 2;
            item.phase = "Starting";
            statusEl.textContent = `Preparing ${item.name} locally…`;
            renderQueue();
            try {
              const result = await convertMediaFile(item.file, {
                format: item.format,
                quality: Number(qualityInput.value) / 100,
                maxDimension: Number(dimensionInput.value),
                scaleFactor: Number(imageScaleInput.value),
                upscaleMode: upscaleModeInput.value,
                videoScaleFactor: Number(videoScaleInput.value),
                maxVideoHeight: Number(videoDimensionInput.value),
                encodePreset: encodePresetInput.value,
                background: backgroundInput.value,
                signal: currentController.signal,
                onProgress: (progress) => {
                  item.progress = progress.progress || 0;
                  item.phase = progress.label || progress.phase || "Processing";
                  statusEl.textContent = `${item.name}: ${item.phase}`;
                  renderQueue();
                },
              });
              if (cancelRequested || destroyed) throw new DOMException("Conversion cancelled.", "AbortError");
              const updated = await addFilesToProject(projectId, [{ file: result.file, role: "converter-output" }], { silent: true });
              const meta = updated?.files?.[updated.files.length - 1];
              if (!meta) throw new Error("Conversion completed but the output could not be saved to this local project.");
              item.status = "done";
              item.progress = 100;
              item.outputName = result.file.name;
              item.outputBytes = result.file.size;
              item.outputUrl = URL.createObjectURL(result.file);
              const sizeChange = result.file.size <= item.size
                ? `${Math.round((1 - result.file.size / Math.max(1, item.size)) * 100)}% smaller`
                : `${Math.round((result.file.size / Math.max(1, item.size) - 1) * 100)}% larger`;
              item.note = [result.note, result.width ? `${result.width} × ${result.height}` : "", result.sampleRate ? `${result.sampleRate} Hz · ${result.channels} channel(s)` : "", result.duration ? `${Math.round(result.duration)} sec` : "", `Output is ${sizeChange} than source`].filter(Boolean).join(" · ");
              downloadUrls.add(item.outputUrl);
              recordSlotOutput(idx, meta);
              refreshExistingSelect(meta.id);
              if (typeof onFilesUpdated === "function") onFilesUpdated(getProjFiles());
              statusEl.textContent = `Saved ${result.file.name} to local project files.`;
            } catch (error) {
              item.status = error?.name === "AbortError" ? "cancelled" : "failed";
              item.error = error?.message || "Conversion failed.";
              if (item.status === "failed") {
                failures.push(`${item.name}: ${item.error}`);
                statusEl.textContent = `Conversion failed — ${item.name}: ${item.error}`;
              }
            } finally {
              currentController = null;
              renderQueue();
            }
          }
        } finally {
          running = false;
          currentController = null;
          const done = pendingItems.filter((item) => item.status === "done").length;
          const failed = pendingItems.filter((item) => item.status === "failed").length;
          const cancelled = pendingItems.filter((item) => item.status === "cancelled").length;
          if (cancelRequested) {
            statusEl.textContent = `Queue cancelled · ${done} completed · ${failed} failed · ${cancelled} cancelled.`;
          } else if (failed) {
            statusEl.textContent = `Queue finished · ${done} completed · ${failed} failed. ${failures[0] || "Open the failed file card for details."}`;
          } else {
            statusEl.textContent = `Queue finished · ${done} completed. Outputs remain in local project storage.`;
          }
          renderQueue();
          if (done > 0) notifyDeviceOperation({ title: "Conversion complete", body: done + " converted file(s) are saved in this project.", tag: "converter-complete-" + projectId, route: "#room", tool: "converter" });
        }
      };
      runBtn.addEventListener("click", () => { processQueue(); });
      if (playerCopyButton) playerCopyButton.hidden = true;

      renderQueue();
      cleanups.push(() => {
        fullscreenController.destroy();
        cancelRequested = true;
        currentController?.abort();
        playerController?.abort();
        for (const media of [playerVideo, playerAudio]) {
          media.pause();
          media.removeAttribute("src");
          media.load();
        }
        if (playerObjectUrl) URL.revokeObjectURL(playerObjectUrl);
        terminateFFmpegRuntime();
        downloadUrls.forEach((url) => URL.revokeObjectURL(url));
        downloadUrls.clear();
      });
      return;
    }

    if (kind === "audio-studio") {
      const api = mountAudioStudio(body, {
        projectId,
        embedded: true,
        onSaveStatus,
        onMixSaved: (meta) => {
          recordSlotOutput(idx, meta);
          onToast(`${meta.name} saved — ready to pass to next tool!`);
        },
      });
      if (api) {
        audioApis.push(api);
        cleanups.push(() => api.destroy());
      }
      return;
    }

    if (kind === "audio-fx") {
      const pitchVal = Number(st.params?.pitch ?? 0);
      const tempoVal = Number(st.params?.tempo ?? 1);
      const glueVal = typeof st.params?.glue === "boolean" ? st.params.glue : true;
      body.innerHTML = `
        <div class="pg-ws-mini-grid">
          <label class="pg-ws-mini-ctrl"><span>Pitch Shift (st)</span><input type="range" min="-12" max="12" step="1" value="${pitchVal}" data-fx-pitch><b data-fx-pitch-val>${pitchVal} st</b></label>
          <label class="pg-ws-mini-ctrl"><span>Tempo Scale</span><input type="range" min="0.75" max="1.25" step="0.05" value="${tempoVal}" data-fx-tempo><b data-fx-tempo-val>${tempoVal.toFixed(2)}×</b></label>
          <label class="pg-ws-mini-ctrl"><span>Master Warmth</span><input type="checkbox" ${glueVal ? "checked" : ""} data-fx-glue> Apply Studio Bus Glue</label>
        </div>
        <div class="pg-ws-mini-actions">
          <button type="button" class="pg-primary-btn" data-fx-run><i class="fa-solid fa-wand-magic-sparkles"></i> Process &amp; Save WAV</button>
          <audio controls style="display:none;max-width:260px" data-fx-preview></audio>
        </div>`;
      const pInp = body.querySelector("[data-fx-pitch]"), tInp = body.querySelector("[data-fx-tempo]"), gInp = body.querySelector("[data-fx-glue]");
      const syncFxParams = () => {
        st.params = { pitch: Number(pInp.value), tempo: Number(tInp.value), glue: Boolean(gInp.checked) };
        schedulePersist();
      };
      pInp.addEventListener("input", () => { body.querySelector("[data-fx-pitch-val]").textContent = `${pInp.value} st`; syncFxParams(); });
      tInp.addEventListener("input", () => { body.querySelector("[data-fx-tempo-val]").textContent = `${Number(tInp.value).toFixed(2)}×`; syncFxParams(); });
      gInp.addEventListener("change", syncFxParams);
      body.querySelector("[data-fx-run]").addEventListener("click", async () => {
        const fid = getSelectedFileId();
        if (!fid) return onToast("No audio file available yet", "error");
        const rec = await getProjectFileRecord(fid);
        if (!rec?.blob) return onToast("Selected file missing", "error");
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          const ac = new AC();
          const buf = await ac.decodeAudioData(await rec.blob.arrayBuffer());
          let ch = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice());
          ch = transformAudio(ch, { tempo: Number(tInp.value), semitones: Number(pInp.value) });
          if (gInp.checked) ch = applyPass2MasterGlue(ch, buf.sampleRate).channels;
          const wav = encodeWav(ch, buf.sampleRate);
          const outName = `${tool.id}-master-${Date.now().toString(36)}.wav`;
          const updated = await addFilesToProject(projectId, [{ file: new File([wav], outName, { type: "audio/wav" }), role: "mix-export" }], { silent: true });
          const meta = updated.files[updated.files.length - 1];
          const prevEl = body.querySelector("[data-fx-preview]");
          prevEl.src = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
          prevEl.style.display = "inline-block";
          recordSlotOutput(idx, meta);
          onToast(`Saved ${outName}`);
        } catch (err) {
          onToast("Audio FX requires an audio file: " + err.message, "error");
        }
      });
      return;
    }

    if (kind === "creative-suite") {
      const api = mountCreativeSuite(body, {
        projectId,
        slotState: st,
        initialFileId: getSelectedFileId(),
        getFiles: getProjFiles,
        onStateChange: () => schedulePersist(),
        onOutput: (meta) => recordSlotOutput(idx, meta),
        onToast,
      });
      if (api) {
        creativeApis.push(api);
        cleanups.push(() => api.destroy());
      }
      return;
    }

    if (kind === "visual-canvas" || kind === "spatial-3d") {
      const is3D = kind === "spatial-3d";
      const val1 = Number(st.params?.param1 ?? 45);
      const val2 = Number(st.params?.param2 ?? 60);
      body.innerHTML = `
        <div class="pg-ws-canvas-wrap">
          <canvas width="760" height="300" class="pg-ws-canvas" data-vis-canvas></canvas>
        </div>
        <div class="pg-ws-mini-grid">
          <label class="pg-ws-mini-ctrl"><span>${is3D ? "Orbit Angle" : "Glow & Contrast"}</span><input type="range" min="0" max="100" value="${val1}" data-vis-param1></label>
          <label class="pg-ws-mini-ctrl"><span>${is3D ? "Mesh Density" : "Color Shift"}</span><input type="range" min="10" max="100" value="${val2}" data-vis-param2></label>
        </div>
        <div class="pg-ws-mini-actions">
          <button type="button" class="pg-pill-btn" data-vis-render><i class="fa-solid fa-arrows-rotate"></i> Render from Input</button>
          <button type="button" class="pg-primary-btn" data-vis-save><i class="fa-solid fa-floppy-disk"></i> Save PNG Output</button>
        </div>`;
      const canvas = body.querySelector("[data-vis-canvas]");
      const p1 = body.querySelector("[data-vis-param1]"), p2 = body.querySelector("[data-vis-param2]");

      const drawStage = async () => {
        if (destroyed) return;
        const g = canvas.getContext("2d");
        const w = canvas.width, h = canvas.height;
        const a1 = Number(p1.value), a2 = Number(p2.value);
        g.clearRect(0, 0, w, h);
        const grad = g.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, `hsl(${(a2 * 3.2) % 360}, 62%, 14%)`);
        grad.addColorStop(1, `hsl(${(a2 * 3.2 + 52) % 360}, 58%, 22%)`);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);

        const fid = getSelectedFileId();
        const rec = fid ? await getProjectFileRecord(fid) : null;
        if (rec?.blob && (rec.type || "").startsWith("image/")) {
          const url = URL.createObjectURL(rec.blob);
          await new Promise((res) => {
            const img = new Image();
            img.onload = () => {
              g.save();
              g.filter = `contrast(${80 + a1 * 0.7}%) hue-rotate(${a2 * 2}deg)`;
              const scale = Math.min(w / img.width, h / img.height);
              const dw = img.width * scale, dh = img.height * scale;
              g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
              g.restore();
              URL.revokeObjectURL(url);
              res();
            };
            img.onerror = () => { URL.revokeObjectURL(url); res(); };
            img.src = url;
          });
        } else if (is3D) {
          g.strokeStyle = "rgba(249,115,22,0.85)";
          g.lineWidth = 1.6;
          const rings = Math.max(8, Math.round(a2 / 3));
          const rot = (a1 / 100) * Math.PI * 2;
          for (let i = 0; i < rings; i++) {
            const t = (i / rings) * Math.PI * 2 + rot;
            const rx = 140 * Math.cos(t), ry = 55 * Math.sin(t);
            g.beginPath();
            g.ellipse(w / 2 + rx * 0.45, h / 2 + ry * 0.35, 92 + 24 * Math.sin(t), 48 + 18 * Math.cos(t), t * 0.35, 0, Math.PI * 2);
            g.stroke();
          }
        } else {
          let peaks = null;
          if (rec?.blob && (/audio/i.test(rec.type || "") || /\.wav$/i.test(rec.name || ""))) {
            try {
              const ab = await rec.blob.arrayBuffer();
              const pcmBytes = Math.max(0, Math.min(ab.byteLength - 44, 40000));
              const alignedBytes = pcmBytes - (pcmBytes % 2);
              if (alignedBytes > 0) peaks = new Int16Array(ab, 44, alignedBytes / 2);
            } catch { /* fallback */ }
          }
          const bars = 72;
          for (let i = 0; i < bars; i++) {
            const sample = peaks ? (peaks[(i * 12) % peaks.length] || 0) / 32768 : 0;
            const val = peaks ? Math.min(1, 0.2 + Math.abs(sample) * 1.15) : (0.25 + 0.65 * Math.abs(Math.sin(i * 0.35 + a1 * 0.08)));
            const bh = Math.max(12, val * (h * 0.68));
            const x = 36 + (i * (w - 72)) / bars;
            g.fillStyle = `hsla(${(a2 * 2.4 + i * 3) % 360}, 85%, 64%, 0.88)`;
            g.fillRect(x, (h - bh) / 2, (w - 96) / bars, bh);
          }
        }
        g.fillStyle = "rgba(255,255,255,0.86)";
        g.font = "600 13px sans-serif";
        g.fillText(`${tool.name}${rec?.name ? " · Input: " + rec.name : ""}`, 20, h - 18);
      };
      const onVisInput = () => {
        st.params = { param1: Number(p1.value), param2: Number(p2.value) };
        schedulePersist();
        drawStage();
      };
      drawStage();
      p1.addEventListener("input", onVisInput);
      p2.addEventListener("input", onVisInput);
      body.querySelector("[data-vis-render]").addEventListener("click", drawStage);
      body.querySelector("[data-vis-save]").addEventListener("click", async () => {
        await drawStage();
        canvas.toBlob(async (blob) => {
          if (!blob) return;
          try {
            const outName = `${tool.id}-render-${Date.now().toString(36)}.png`;
            const updated = await addFilesToProject(projectId, [new File([blob], outName, { type: "image/png" })], { silent: true });
            const savedMeta = updated?.files?.[updated.files.length - 1] || { id: outName, name: outName, type: "image/png", size: blob.size };
            recordSlotOutput(idx, savedMeta);
            onToast(`Saved ${outName}`);
          } catch (err) {
            onToast("Could not save PNG: " + err.message, "error");
          }
        }, "image/png");
      });
      return;
    }

    // Default code/spec/deploy transformer
    const savedCode = typeof st.params?.code === "string" ? st.params.code : "";
    body.innerHTML = `
      <textarea class="pg-input pg-textarea" rows="5" data-code-area placeholder="Inspect or generate JSON / script / deploy bundle from upstream assets..."></textarea>
      <div class="pg-ws-mini-actions" style="margin-top:8px">
        <button type="button" class="pg-pill-btn" data-code-load><i class="fa-solid fa-file-import"></i> Sync from Input</button>
        <button type="button" class="pg-primary-btn" data-code-save><i class="fa-solid fa-floppy-disk"></i> Save Spec JSON</button>
      </div>`;
    const area = body.querySelector("[data-code-area]");
    const populateCode = async () => {
      const fid = getSelectedFileId();
      const rec = fid ? await getProjectFileRecord(fid) : null;
      const proj = getProject(projectId);
      const summary = {
        tool: tool.name,
        project: proj?.name || projectId,
        inputAsset: rec ? { name: rec.name, type: rec.type, size: rec.size } : null,
        pipelineStep: idx + 1,
        generatedAt: new Date().toISOString(),
      };
      area.value = JSON.stringify(summary, null, 2);
      st.params = { code: area.value };
      schedulePersist();
    };
    if (savedCode) area.value = savedCode;
    else populateCode();
    area.addEventListener("input", () => {
      st.params = { code: area.value };
      schedulePersist();
    });
    body.querySelector("[data-code-load]").addEventListener("click", populateCode);
    body.querySelector("[data-code-save]").addEventListener("click", async () => {
      const outName = `${tool.id}-bundle-${Date.now().toString(36)}.json`;
      const f = new File([area.value || "{}"], outName, { type: "application/json" });
      const updated = await addFilesToProject(projectId, [f], { silent: true });
      recordSlotOutput(idx, updated.files[updated.files.length - 1]);
      onToast(`Saved ${outName}`);
    });
  });

  return {
    flush: flushPersist,
    suspend() {
      flushPersist().catch(() => {});
      audioApis.forEach((api) => api.suspend?.());
    },
    resume() {
      refreshUpstreamDropdowns();
      audioApis.forEach((api) => api.resume?.());
    },
    refreshFiles() {
      refreshUpstreamDropdowns();
      audioApis.forEach((api) => api.onProjectsChanged?.());
      creativeApis.forEach((api) => api.refreshFiles?.());
    },
    getState() {
      return { slots: slotState };
    },
    destroy() {
      destroyed = true;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = 0;
      }
      cleanups.forEach((fn) => fn());
    },
  };
}
