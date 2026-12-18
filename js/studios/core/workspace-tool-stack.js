// Vertical Multi-Tool Studio Stack (max 3 tools per project) with direct output-to-next-tool handoff & IndexedDB session persistence.
import { mountAudioStudio } from "../audio/audio-studio-ui.js";
import { encodeWav } from "../audio/audio-export.js";
import { transformAudio } from "../audio/audio-pitch.js";
import { applyPass2MasterGlue } from "../audio/audio-ai-blender.js";
import {
  addFilesToProject,
  getProject,
  getProjectFileRecord,
  loadWorkspaceSession,
  saveWorkspaceSession,
  formatBytes,
  MAX_TOOLS_PER_PROJECT,
} from "../../store.js";
import { normalizeWorkspaceSession } from "./session-state.js";

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inferWorkbenchKind(tool) {
  if (tool?.registryId === "sp-converter") return "media-converter";
  if (tool?.registryId === "sp-audio-remix") return "audio-studio";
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
    const flushes = audioApis.map((api) => api.flush?.()).filter(Boolean);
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
    const files = getProjFiles();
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
    const files = getProjFiles();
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
                <small>${esc((tool.categories || []).join(" · ") || "Studio")} · ${kind === "audio-studio" ? "Multitrack Stem Studio" : kind === "audio-fx" ? "Audio Mastering Chain" : kind === "visual-canvas" ? "Visual & Cover VFX Studio" : kind === "spatial-3d" ? "3D Stage Previewer" : "Code & Manifest Bench"}</small>
              </div>
            </div>
            <div class="pg-ws-stack-actions">
              <span class="pg-ws-out-note" data-ws-out-badge="${idx}">${savedSlot?.outputMeta?.name ? `Output ready: ${esc(savedSlot.outputMeta.name)}` : (isFirst ? "Step 1 workspace" : "Receives Step " + idx + " result")}</span>
              ${kind === "audio-studio" ? `<button type="button" class="pg-pill-btn" data-ws-full-audio="${esc(projectId)}"><i class="fa-solid fa-up-right-and-down-left-from-center"></i> Full View</button>` : ""}
              <button type="button" class="pg-icon-mini is-danger" data-ws-rm-tool="${esc(tool.id)}" title="Remove tool from project" aria-label="Remove ${esc(tool.name)}"><i class="fa-solid fa-xmark"></i></button>
            </div>
          </div>

          ${!isFirst ? `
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
      body.innerHTML = `
        <div style="display:grid;gap:12px">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <span class="pg-ico pg-ico-blue"><i class="fa-solid fa-arrows-rotate"></i></span>
            <div><strong>Local-first Converter</strong><p class="pg-muted" style="margin:3px 0 0">Browser processing roadmap · no server conversion jobs</p></div>
          </div>
          <div class="pg-ws-mini-grid">
            <div class="pg-card" style="padding:12px"><b>Stage 1 · Core</b><p class="pg-muted" style="margin:5px 0 0">Canvas image conversion, supported Web Audio decoding and WAV export.</p></div>
            <div class="pg-card" style="padding:12px"><b>Stage 2 · Expansion</b><p class="pg-muted" style="margin:5px 0 0">FFmpeg.wasm Workers for broader audio and video formats, batch jobs and cancellation.</p></div>
            <div class="pg-card" style="padding:12px"><b>Stage 3 · Advanced</b><p class="pg-muted" style="margin:5px 0 0">Larger local video jobs, tested format expansion and local conversion history.</p></div>
          </div>
          <p class="pg-muted" style="font-size:12px;line-height:1.55;margin:0">The conversion engine is not active yet. This project panel records the planned workflow only; it does not upload media, call Supabase or start a backend job.</p>
        </div>`;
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
