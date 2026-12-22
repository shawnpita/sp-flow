// js/tool-page-ui.js — Unified SPA Tool Showcase Route (#tool?id=<toolId>) & Illustrating Preview Engine.
import {
  defaultData, normalizeAppData, resolveAsset, isToolNew
} from "./data.js";
import { readCache } from "./db.js";
import {
  attachToolToProject,
  getActiveProjectId,
  getProject,
  isAdminProfile,
  isItemSaved,
  MAX_TOOLS_PER_PROJECT,
  setActiveProjectId,
} from "./store.js";
import { normalizeToolPageConfig, resolveToolLaunchTarget } from "./tool-showcase.js";

const esc = (s = "") => String(s)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const getAppData = () => readCache() || normalizeAppData(defaultData);

function renderFeatureIconSVG(key) {
  const s = 'width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  switch (key) {
    case "layers":
      return `<svg ${s}><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
    case "waves":
      return `<svg ${s}><path d="M2 12h3l2.5-7 3.5 14 3.5-10 2.5 5 2-2h3"/></svg>`;
    case "sliders":
      return `<svg ${s}><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`;
    case "clock":
      return `<svg ${s}><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`;
    case "export":
      return `<svg ${s}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    case "cube":
      return `<svg ${s}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`;
    case "terminal":
      return `<svg ${s}><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`;
    case "cloud":
      return `<svg ${s}><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>`;
    case "palette":
      return `<svg ${s}><circle cx="13.5" cy="6.5" r="0.5" fill="currentColor"/><circle cx="17.5" cy="10.5" r="0.5" fill="currentColor"/><circle cx="8.5" cy="7.5" r="0.5" fill="currentColor"/><circle cx="6.5" cy="12.5" r="0.5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`;
    case "atom":
      return `<svg ${s}><circle cx="12" cy="12" r="1.5" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-35 12 12)"/></svg>`;
    case "sparkles":
      return `<svg ${s}><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3z"/></svg>`;
    case "bolt":
    default:
      return `<svg ${s}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
  }
}

function deterministicUnit(seed, i) {
  const v = Math.sin((seed + 1) * 12.9898 + (i + 1) * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function renderHeroStripHTML(stripType, seed = 1) {
  if (stripType === "mesh") {
    return `
      <div class="tl-strip tl-strip-mesh" aria-hidden="true">
        <div class="tl-mesh-rail">
          ${Array.from({ length: 18 }, (_, i) => `<span class="tl-mesh-cell" style="--i:${i}"></span>`).join("")}
        </div>
      </div>`;
  }
  if (stripType === "nodes") {
    return `
      <div class="tl-strip tl-strip-nodes" aria-hidden="true">
        <span class="tl-node-line"></span>
        ${Array.from({ length: 6 }, (_, i) => `<span class="tl-node-dot" style="--i:${i}"></span>`).join("")}
      </div>`;
  }
  if (stripType === "telemetry") {
    return `
      <div class="tl-strip tl-strip-telemetry" aria-hidden="true">
        <svg viewBox="0 0 800 56" preserveAspectRatio="none">
          <path class="tl-tele-path" d="M0 32 Q 40 8 80 32 T 160 32 T 240 24 T 320 36 T 400 16 T 480 32 T 560 28 T 640 32 T 720 14 T 800 32" fill="none" stroke-width="2.2" stroke-linecap="round"/>
          <path class="tl-tele-path is-alt" d="M0 34 Q 55 48 110 28 T 220 30 T 330 18 T 440 38 T 550 22 T 660 34 T 770 26 L 800 30" fill="none" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </div>`;
  }
  if (stripType === "spectrum") {
    return `
      <div class="tl-strip tl-strip-spectrum" aria-hidden="true">
        ${Array.from({ length: 32 }, (_, i) => {
          const h = 24 + Math.round(deterministicUnit(seed, i) * 72);
          const delay = -(deterministicUnit(seed + 4, i) * 1.6).toFixed(2);
          return `<span style="--h:${h}%;--del:${delay}s"></span>`;
        }).join("")}
      </div>`;
  }
  // Default waveform
  return `
    <div class="tl-strip tl-strip-wave" aria-hidden="true">
      ${Array.from({ length: 60 }, (_, i) => {
        const h = 22 + Math.round(deterministicUnit(seed, i) * 76);
        const delay = -(deterministicUnit(seed + 7, i) * 1.6).toFixed(2);
        const dur = (0.85 + deterministicUnit(seed + 13, i) * 1.1).toFixed(2);
        return `<span style="height:${h}%;animation-delay:${delay}s;animation-duration:${dur}s"></span>`;
      }).join("")}
    </div>`;
}

export function renderToolPreviewVisualHTML(cfg, tool) {
  const items = cfg.previewItems || ["Item 01", "Item 02", "Item 03", "Item 04"];
  const preset = cfg.previewPreset || "audio-daw";

  if (preset === "flow-assistant") {
    const screenshot = esc(resolveAsset("/images/flow-ai-showcase-screen.webp"));
    return `
      <figure class="tl-flow-screen-shot">
        <img
          src="${screenshot}"
          alt="Flow AI workspace screenshot showing connected chats, the Flow conversation, response modes and the Web research workspace"
          loading="lazy"
          decoding="async"
        />
        <figcaption>
          <span>FLOW WORKSPACE</span>
          <strong>Conversation · connected context · research</strong>
        </figcaption>
      </figure>`;
  }

  if (preset === "media-converter" || preset === "bench-press") {
    return `
      <div class="tl-converter-preview" style="display:grid;gap:14px;max-width:820px;margin:0 auto;padding:clamp(14px,2.5vw,22px);border:1px solid rgba(148,163,184,.2);border-radius:18px;background:linear-gradient(145deg,rgba(15,23,42,.92),rgba(30,41,59,.72));box-shadow:0 24px 70px rgba(2,6,23,.24);color:#e2e8f0">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div style="display:grid;gap:3px"><strong style="font-size:15px">Bench Press · media desk</strong><span style="font-size:11px;color:#94a3b8">Drop player · AI upscale · compress · restore</span></div>
          <span style="padding:6px 10px;border-radius:999px;border:1px solid rgba(52,211,153,.35);background:rgba(16,185,129,.1);color:#6ee7b7;font-size:10px;font-weight:800">LOCAL MEDIA ENGINE</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px">
          <div style="padding:12px;border-radius:13px;background:rgba(56,189,248,.09);border:1px solid rgba(56,189,248,.2)"><i class="fa-regular fa-image" style="color:#7dd3fc"></i><strong style="display:block;margin-top:8px;font-size:12px">Image</strong><small style="color:#94a3b8">Real-ESRGAN AI detail</small></div>
          <div style="padding:12px;border-radius:13px;background:rgba(167,139,250,.09);border:1px solid rgba(167,139,250,.2)"><i class="fa-solid fa-wave-square" style="color:#c4b5fd"></i><strong style="display:block;margin-top:8px;font-size:12px">Audio</strong><small style="color:#94a3b8">Local playback + conversion</small></div>
          <div style="padding:12px;border-radius:13px;background:rgba(251,146,60,.09);border:1px solid rgba(251,146,60,.2)"><i class="fa-solid fa-film" style="color:#fdba74"></i><strong style="display:block;margin-top:8px;font-size:12px">Video</strong><small style="color:#94a3b8">Lanczos + sharpen · H.264</small></div>
        </div>
        <div style="display:grid;gap:9px">
          <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;padding:12px;border-radius:12px;background:rgba(15,23,42,.62);border:1px solid rgba(148,163,184,.14)"><span style="font-size:11px;color:#cbd5e1">cover-photo.png → <strong style="color:#f8fafc">cover-photo · AI 4×</strong><small style="display:block;margin-top:5px;color:#94a3b8">IMAGE · REAL-ESRGAN</small></span><b style="font-size:10px">FORMAT PREVIEW</b><span style="grid-column:1/-1;height:4px;border-radius:99px;background:linear-gradient(90deg,#38bdf8,#a78bfa)"></span></div>
          <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;padding:12px;border-radius:12px;background:rgba(15,23,42,.62);border:1px solid rgba(148,163,184,.14)"><span style="font-size:11px;color:#cbd5e1">voice-note.mp3 → <strong style="color:#f8fafc">voice-note.flac</strong><small style="display:block;margin-top:5px;color:#94a3b8">AUDIO · LOCAL CODEC</small></span><b style="font-size:10px">LOCAL WORKER</b><span style="grid-column:1/-1;height:4px;border-radius:99px;background:linear-gradient(90deg,#a78bfa 72%,rgba(148,163,184,.18) 72%)"></span></div>
          <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;padding:12px;border-radius:12px;background:rgba(15,23,42,.62);border:1px solid rgba(148,163,184,.14)"><span style="font-size:11px;color:#cbd5e1">clip.mov → <strong style="color:#f8fafc">clip.mp4 · compact</strong><small style="display:block;margin-top:5px;color:#94a3b8">VIDEO · H.264 CRF</small></span><b style="font-size:10px">LOCAL WORKER</b><span style="grid-column:1/-1;height:4px;border-radius:99px;background:linear-gradient(90deg,#fb923c 28%,rgba(148,163,184,.18) 28%)"></span></div>
        </div>
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#94a3b8;font-size:10px"><span><i class="fa-solid fa-shield-halved" style="color:#6ee7b7;margin-right:5px"></i>Original source remains untouched in the project</span><span>Illustrative showcase · not a live job</span></div>
      </div>`;
  }
  if (preset === "audio-daw") {
    const lanes = items.map((label, rIdx) => {
      const bars = Array.from({ length: 40 }, (_, bIdx) => {
        const h = 18 + Math.round(deterministicUnit(rIdx + 3, bIdx) * 78);
        return `<i style="height:${h}%"></i>`;
      }).join("");
      return `
        <div class="tl-daw-track">
          <div class="tl-daw-label">${esc(label)}</div>
          <div class="tl-daw-lane">${bars}</div>
        </div>`;
    }).join("");
    return `
      <div class="tl-daw-body">
        <div class="tl-daw-playhead"></div>
        ${lanes}
      </div>`;
  }

  if (preset === "synth-keys") {
    const whites = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const blackOffsets = [0.68, 1.68, 3.68, 4.68, 5.68, 7.68, 8.68, 10.68];
    return `
      <div class="tl-synth-stage">
        <div class="tl-synth-scope">
          <svg viewBox="0 0 600 72" preserveAspectRatio="none" aria-hidden="true">
            <path class="tl-scope-wave" d="M0 36 C 40 6, 70 66, 110 36 C 150 6, 180 66, 220 36 C 260 6, 290 66, 330 36 C 370 6, 400 66, 440 36 C 480 6, 510 66, 550 36 L 600 36"/>
          </svg>
          <div class="tl-synth-pads">
            ${Array.from({ length: 16 }, (_, i) => `<span class="tl-step-pad" style="--i:${i}"></span>`).join("")}
          </div>
        </div>
        <div class="tl-synth-keys" aria-hidden="true">
          ${whites.map((w) => `<span class="tl-key-white" style="--k:${w}"></span>`).join("")}
          ${blackOffsets.map((pos, b) => `<span class="tl-key-black" style="--pos:${pos};--k:${b}"></span>`).join("")}
        </div>
        <div class="tl-chip-strip">
          ${items.map((it) => `<span class="tl-stage-chip">${esc(it)}</span>`).join("")}
        </div>
      </div>`;
  }

  if (preset === "spatial-3d") {
    return `
      <div class="tl-3d-stage">
        <div class="tl-3d-viewport">
          <div class="tl-3d-grid" aria-hidden="true"></div>
          <div class="tl-3d-cube" aria-hidden="true">
            <span class="f f1"></span><span class="f f2"></span><span class="f f3"></span>
            <span class="f f4"></span><span class="f f5"></span><span class="f f6"></span>
          </div>
          <div class="tl-3d-orbit" aria-hidden="true"></div>
          <div class="tl-3d-gizmo" aria-hidden="true">
            <span class="ax x">X</span><span class="ax y">Y</span><span class="ax z">Z</span>
          </div>
        </div>
        <div class="tl-3d-sidebar">
          <div class="tl-3d-spheres">
            <span class="tl-orb o1" title="Principled Shader"></span>
            <span class="tl-orb o2" title="Metallic Pass"></span>
            <span class="tl-orb o3" title="Glass Refraction"></span>
          </div>
          <div class="tl-layer-stack">
            ${items.map((it, idx) => `<div class="tl-layer-row" style="--i:${idx}"><i class="fa-solid fa-cube"></i><span>${esc(it)}</span></div>`).join("")}
          </div>
        </div>
      </div>`;
  }

  if (preset === "physics-sim") {
    return `
      <div class="tl-sim-stage">
        <div class="tl-sim-canvas">
          <svg viewBox="0 0 520 180" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <ellipse class="tl-sim-ring r1" cx="260" cy="90" rx="185" ry="52" fill="none" stroke-width="1.2"/>
            <ellipse class="tl-sim-ring r2" cx="260" cy="90" rx="125" ry="70" fill="none" stroke-width="1.2"/>
            <path class="tl-sim-curve" d="M 30 90 Q 95 20 160 90 T 290 90 T 420 90 T 490 90" fill="none" stroke-width="2.2"/>
            <circle class="tl-sim-core" cx="260" cy="90" r="14"/>
            <circle class="tl-sim-sat s1" cx="260" cy="38" r="7"/>
            <circle class="tl-sim-sat s2" cx="385" cy="90" r="6"/>
          </svg>
        </div>
        <div class="tl-chip-strip">
          ${items.map((it) => `<span class="tl-stage-chip">${esc(it)}</span>`).join("")}
        </div>
      </div>`;
  }

  if (preset === "visual-layers") {
    return `
      <div class="tl-vfx-stage">
        <div class="tl-vfx-canvas">
          <div class="tl-vfx-plate" style="background-image:url('${esc(resolveAsset(tool?.src))}')"></div>
          <div class="tl-vfx-scan" aria-hidden="true"></div>
          <span class="tl-vfx-badge">COMP · 100%</span>
        </div>
        <div class="tl-layer-stack">
          ${items.map((it, idx) => `<div class="tl-layer-row" style="--i:${idx}"><span class="tl-layer-eye"><i class="fa-regular fa-eye"></i></span><span>${esc(it)}</span></div>`).join("")}
        </div>
      </div>`;
  }

  if (preset === "glass-design") {
    return `
      <div class="tl-glass-stage">
        <div class="tl-glass-deck">
          <div class="tl-gcard g1"><span>Surface Token</span><strong>backdrop: blur(28px)</strong></div>
          <div class="tl-gcard g2"><span>Adaptive Mode</span><strong>Light &amp; Dark Glass</strong></div>
          <div class="tl-gcard g3"><span>Specular Edge</span><strong>1px Highlight Rim</strong></div>
        </div>
        <div class="tl-chip-strip">
          ${items.map((it) => `<span class="tl-stage-chip">${esc(it)}</span>`).join("")}
        </div>
      </div>`;
  }

  if (preset === "cloud-pipeline") {
    return `
      <div class="tl-cloud-stage">
        <div class="tl-cloud-track">
          ${items.map((it, idx) => `
            <div class="tl-cloud-node" style="--i:${idx}">
              <span class="tl-cloud-dot"></span>
              <strong>${esc(it)}</strong>
              <small>Healthy · Synced</small>
            </div>`).join("")}
        </div>
      </div>`;
  }

  // "code-workbench"
  return `
    <div class="tl-code-stage">
      <div class="tl-code-pane">
        <div class="tl-code-line" style="--i:0"><span class="ln">01</span><span class="kw">import</span> { normalizeToolPageConfig } <span class="kw">from</span> <span class="str">"./tool-showcase.js"</span>;</div>
        <div class="tl-code-line" style="--i:1"><span class="ln">02</span><span class="kw">export async function</span> <span class="fn">runWorkspace</span>(project, files) {</div>
        <div class="tl-code-line is-active" style="--i:2"><span class="ln">03</span>  <span class="kw">const</span> config = <span class="fn">normalizeToolPageConfig</span>(project);</div>
        <div class="tl-code-line" style="--i:3"><span class="ln">04</span>  <span class="kw">return</span> { ready: <span class="num">true</span>, count: files.length, config };</div>
        <div class="tl-code-line" style="--i:4"><span class="ln">05</span>}</div>
      </div>
      <div class="tl-terminal-pane">
        ${items.map((it, idx) => `<div class="tl-term-line" style="--i:${idx}"><i class="fa-solid fa-check"></i><span>${esc(it)}</span></div>`).join("")}
      </div>
    </div>`;
}

export const toolPageRoute = {
  parentTab: "room",
  keepHeader: true,
  render: ({ params }) => {
    const data = getAppData();
    const tool = (data.tools || []).find((t) => t.id === params?.id) || data.tools?.[0];
    if (!tool) {
      return `
        <div class="pg-card pg-empty-state" style="margin-top:24px">
          <h3>Tool Not Found</h3>
          <p>Select any tool from Home, Room, or Explore to open its studio showcase.</p>
          <button type="button" class="pg-primary-btn" data-go="home">Back to Home</button>
        </div>`;
    }

    const cfg = normalizeToolPageConfig(tool, data.taxonomy);
    const coverSrc = resolveAsset(tool.src);
    const saved = isItemSaved("tools", tool.id);
    const isFlowTool = tool.id === "sp-flow-ai" || tool.registryId === "sp-flow-ai";
    const explicitProj = isFlowTool ? null : (params?.project ? getProject(params.project) : null);
    const activeProj = !isFlowTool && !explicitProj ? getProject(getActiveProjectId()) : null;
    const launch = resolveToolLaunchTarget(tool, { projectId: explicitProj?.id || "" });
    const isNew = isToolNew(tool);
    const adminOn = isAdminProfile();
    const seed = tool.id.split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);

    const tagsHTML = [
      ...(tool.categories || []).map((c) => `<span class="tl-tag">${esc(c)}</span>`),
      `<span class="tl-tag">${isFlowTool ? "AI workspace" : launch.route === "audio-studio" ? "Native Engine" : "Studio Room"}</span>`,
      ...(isNew ? [`<span class="tl-tag is-new">NEW</span>`] : []),
    ].join("");

    const featuresHTML = cfg.sections.features !== false ? `
      <section class="tl-section">
        <span class="tl-eyebrow" data-tl-reveal>${esc(cfg.eyebrow)}</span>
        <h2 class="tl-sec-title" data-tl-reveal>${esc(cfg.featuresHeading)}</h2>
        <p class="tl-sec-sub" data-tl-reveal>${esc(cfg.featuresSub)}</p>
        <div class="tl-features" data-count="${cfg.features.length}">
          ${cfg.features.map((f, i) => `
            <article class="tl-feature-card" data-tl-reveal style="--d:${i % 3}">
              <div class="tl-feature-icon">${renderFeatureIconSVG(f.icon)}</div>
              <h3>${esc(f.title)}</h3>
              <p>${esc(f.desc)}</p>
              <span class="tl-feature-badge">${esc(f.badge)}</span>
            </article>`).join("")}
        </div>
      </section>` : "";

    const previewHTML = cfg.sections.preview !== false ? `
      <section class="tl-section tl-preview-band">
        <span class="tl-eyebrow" data-tl-reveal>${esc(cfg.previewEyebrow || "Inside the tool")}</span>
        <h2 class="tl-sec-title" data-tl-reveal>${esc(cfg.previewTitle)}</h2>
        <p class="tl-sec-sub" data-tl-reveal>${esc(cfg.previewSubtitle)}</p>
        <div class="tl-studio-wrap" data-tl-reveal>
          <div class="tl-window" id="tl-preview-window">
            <div class="tl-window-bar">
              <div class="tl-dots" aria-hidden="true"><i></i><i></i><i></i></div>
              <span class="tl-window-title">${esc(cfg.previewSessionTitle)}</span>
              <div class="tl-transport">
                <button type="button" class="tl-tbtn tl-anim-toggle" id="tl-anim-toggle" aria-pressed="false" title="Pause or resume preview animation" aria-label="Pause or resume preview animation">
                  <i class="fa-solid fa-pause"></i>
                </button>
              </div>
            </div>
            ${renderToolPreviewVisualHTML(cfg, tool)}
          </div>
        </div>
      </section>` : "";

    const workflowHTML = cfg.sections.workflow !== false ? `
      <section class="tl-section" id="tl-workflow">
        <span class="tl-eyebrow" data-tl-reveal>How to use it</span>
        <h2 class="tl-sec-title" data-tl-reveal>${esc(cfg.workflowHeading)}</h2>
        <div class="tl-workflow">
          ${cfg.workflow.map((step, i) => `
            <article class="tl-step" data-tl-reveal style="--d:${i}">
              <span class="tl-step-num">${String(i + 1).padStart(2, "0")}</span>
              <h3>${esc(step.title)}</h3>
              <p>${esc(step.desc)}</p>
            </article>`).join("")}
        </div>
        ${cfg.sections.stats !== false ? `
          <div class="tl-stats">
            ${cfg.stats.map((st, i) => `
              <div class="tl-stat" data-tl-reveal style="--d:${i}">
                <h4>${esc(st.value)}</h4>
                <p>${esc(st.label)}</p>
              </div>`).join("")}
          </div>` : ""}
      </section>` : (cfg.sections.stats !== false ? `
      <section class="tl-section">
        <div class="tl-stats">
          ${cfg.stats.map((st, i) => `
            <div class="tl-stat" data-tl-reveal style="--d:${i}">
              <h4>${esc(st.value)}</h4>
              <p>${esc(st.label)}</p>
            </div>`).join("")}
        </div>
      </section>` : "");

    const finalHTML = cfg.sections.finalCta !== false ? `
      <section class="tl-final-cta">
        <h2 data-tl-reveal>${esc(cfg.finalTitle)}</h2>
        <p data-tl-reveal>${esc(cfg.finalSubtitle)}</p>
        <div class="tl-cta-row tl-cta-center" data-tl-reveal>
          <button type="button" class="tl-btn tl-btn-primary" data-tl-launch="${esc(tool.id)}">
            <span>${esc(explicitProj ? `Open in ${explicitProj.name}` : cfg.ctaLabel)}</span>
            <i class="fa-solid fa-arrow-right"></i>
          </button>
          ${activeProj ? `
            <button type="button" class="tl-btn tl-btn-ghost" data-tl-launch-active="${esc(activeProj.id)}">
              <span>Use in ${esc(activeProj.name)}</span>
              <i class="fa-solid fa-folder-open"></i>
            </button>` : ""}
          ${!isFlowTool ? `<button type="button" class="tl-btn tl-btn-ghost" data-go="room">Browse Studio Room</button>` : ""}
        </div>
      </section>` : "";

    let orderedBody = `${featuresHTML}${previewHTML}${workflowHTML}`;
    if (cfg.layout === "visual-first") {
      orderedBody = `${previewHTML}${featuresHTML}${workflowHTML}`;
    } else if (cfg.layout === "focused") {
      orderedBody = `${previewHTML}${workflowHTML}`;
    }

    return `
      <div class="tl-page${isFlowTool ? " tl-flow-showcase" : ""}" data-tool-id="${esc(tool.id)}" style="--tl-accent:${esc(cfg.accentColor)};--tl-secondary:${esc(cfg.secondaryColor)};--tl-cover:url('${esc(coverSrc)}')">
        <header class="tl-hero">
          <div class="tl-hero-bg-wrap" aria-hidden="true">
            <div class="tl-hero-cover"></div>
            <div class="tl-hero-fade"></div>
          </div>

          <div class="tl-hero-top-actions">
            <button class="tl-top-pill" type="button" data-action="back" aria-label="Go back">
              <i class="fa-solid fa-chevron-left"></i>
              <span>Back</span>
            </button>
            <div class="tl-hero-top-right">
              ${adminOn ? `<button type="button" class="tl-top-pill is-admin" id="tl-admin-customize"><i class="fa-solid fa-sliders"></i><span>Customize Page</span></button>` : ""}
              <button type="button" class="tl-top-pill${saved ? " is-saved" : ""}" data-save-tool="${esc(tool.id)}" aria-label="${saved ? "Remove from Saved" : "Save tool"}">
                <i class="${saved ? "fa-solid" : "fa-regular"} fa-bookmark"></i>
                <span>${saved ? "Saved" : "Save"}</span>
              </button>
            </div>
          </div>

          <div class="tl-hero-inner">
            <div class="tl-tags">${tagsHTML}</div>
            <h1 class="tl-hero-title">${esc(cfg.headline)}</h1>
            <p class="tl-lede">${esc(cfg.lede)}</p>
            <div class="tl-cta-row">
              <button type="button" class="tl-btn tl-btn-primary" data-tl-launch="${esc(tool.id)}">
                <span>${esc(explicitProj ? `Open in ${explicitProj.name}` : cfg.ctaLabel)}</span>
                <i class="fa-solid fa-arrow-right"></i>
              </button>
              ${activeProj ? `
                <button type="button" class="tl-btn tl-btn-ghost" data-tl-launch-active="${esc(activeProj.id)}">
                  <span>Use in ${esc(activeProj.name)}</span>
                  <i class="fa-solid fa-folder-open"></i>
                </button>` : ""}
              ${cfg.sections.workflow !== false ? `
                <button type="button" class="tl-btn tl-btn-ghost" id="tl-jump-workflow">
                  <span>See workflow</span>
                  <i class="fa-solid fa-arrow-down"></i>
                </button>` : ""}
            </div>
            <div class="tl-hero-meta">
              ${cfg.metaBadges.map((b, idx) => `<span>${idx === 0 ? '<i class="tl-pulse"></i> ' : ""}${esc(b)}</span>`).join("")}
            </div>
          </div>

          ${cfg.sections.heroStrip !== false ? renderHeroStripHTML(cfg.heroStripType, seed) : ""}
        </header>

        <div class="tl-body-sections">
          ${orderedBody}
          ${finalHTML}
        </div>
      </div>`;
  },
  mount: (page, { params, navigate, back }) => {
    page.querySelector('[data-action="back"]')?.addEventListener("click", () => back());

    const data = getAppData();
    const tool = (data.tools || []).find((t) => t.id === params?.id) || data.tools?.[0];
    if (!tool) return;

    const explicitProj = params?.project ? getProject(params.project) : null;
    const launch = resolveToolLaunchTarget(tool, { projectId: explicitProj?.id || "" });

    const launchWithProject = (pid, triggerEl) => {
      const proj = getProject(pid);
      if (!proj) return;
      const beforeHas = (proj.toolIds || []).includes(tool.id);
      const updated = attachToolToProject(proj.id, tool.id);
      const afterHas = (updated?.toolIds || []).includes(tool.id);
      if (!beforeHas && !afterHas && launch.route !== "audio-studio") {
        window.dispatchEvent(new CustomEvent("sp:toast", {
          detail: { message: `Project already has ${MAX_TOOLS_PER_PROJECT} stacked tools — opening existing workspace`, type: "error" },
        }));
      }
      setActiveProjectId(proj.id);
      const projLaunch = resolveToolLaunchTarget(tool, { projectId: proj.id });
      if (projLaunch.mode === "external" && projLaunch.url) {
        window.open(projLaunch.url, "_blank", "noopener");
      } else {
        navigate(projLaunch.route || "room/workspace", projLaunch.params || { project: proj.id }, { triggerEl });
      }
    };

    page.querySelectorAll("[data-tl-launch]").forEach((btn) => btn.addEventListener("click", () => {
      if (explicitProj) {
        launchWithProject(explicitProj.id, btn);
        return;
      }
      if (launch.mode === "external" && launch.url) {
        window.open(launch.url, "_blank", "noopener");
      } else {
        navigate(launch.route || "room/create", launch.params || { tool: tool.id }, { triggerEl: btn });
      }
    }));

    page.querySelectorAll("[data-tl-launch-active]").forEach((btn) => btn.addEventListener("click", () => {
      launchWithProject(btn.dataset.tlLaunchActive, btn);
    }));

    page.querySelector("#tl-jump-workflow")?.addEventListener("click", () => {
      const target = page.querySelector("#tl-workflow");
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    page.querySelector("#tl-admin-customize")?.addEventListener("click", (e) => {
      navigate("profile/admin-home", { tab: "tools", editTool: tool.id }, { triggerEl: e.currentTarget });
    });

    const previewWin = page.querySelector("#tl-preview-window");
    const animBtn = page.querySelector("#tl-anim-toggle");
    animBtn?.addEventListener("click", () => {
      const paused = previewWin?.classList.toggle("is-paused");
      animBtn.setAttribute("aria-pressed", String(Boolean(paused)));
      animBtn.innerHTML = paused
        ? '<i class="fa-solid fa-play"></i>'
        : '<i class="fa-solid fa-pause"></i>';
    });

    // Sync bookmark save button label inside hero bar when toggled
    const saveBtn = page.querySelector(`[data-save-tool="${CSS.escape(tool.id)}"]`);
    saveBtn?.addEventListener("click", () => {
      setTimeout(() => {
        const nowSaved = isItemSaved("tools", tool.id);
        const lbl = saveBtn.querySelector("span");
        if (lbl) lbl.textContent = nowSaved ? "Saved" : "Save";
      }, 0);
    });

    // Scroll reveal within the .pg-page scroll container (reliable across router transitions)
    const revealEls = [...page.querySelectorAll("[data-tl-reveal]")];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      revealEls.forEach((el) => el.classList.add("is-in"));
      return;
    }

    const revealInView = () => {
      const vpH = Math.max(page.clientHeight || 0, window.innerHeight || 900);
      revealEls.forEach((el) => {
        if (el.classList.contains("is-in")) return;
        const rect = el.getBoundingClientRect();
        if (rect.height === 0 && rect.width === 0) return;
        if (rect.top < vpH + 140) el.classList.add("is-in");
      });
    };

    // Ensure the first section's intro heading right under the hero never stays invisible
    page.querySelectorAll(".tl-body-sections > .tl-section:first-child > [data-tl-reveal]").forEach((el) => {
      el.classList.add("is-in");
    });

    if (typeof IntersectionObserver !== "undefined") {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      }, { root: null, threshold: 0.01, rootMargin: "0px 0px 140px 0px" });
      revealEls.forEach((el) => io.observe(el));
    } else {
      revealEls.forEach((el) => el.classList.add("is-in"));
    }

    page.addEventListener("scroll", revealInView, { passive: true });
    requestAnimationFrame(revealInView);
    setTimeout(revealInView, 160);
    setTimeout(revealInView, 640);
  },
};
