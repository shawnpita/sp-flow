// js/pages.js — Room, Dev, Profile, Admin Dashboard, Edit Home Page, & Admin Pouch screens.
import {
  defaultData, normalizeAppData, resolveAsset, DEFAULT_FALLBACK_IMAGE, getToolCategoriesDisplay, isToolNew,
  getToolNewDaysLeft, getAcceptedFilesInfo, getToolsForInterest, suggestToolsForInterest,
  THEME_COLOR_PRESETS, STUDIO_IMAGE_PRESETS, DEFAULT_EXPLORE_CONFIG, hexToGlow,
  renderFontAwesomeIconHTML, slugify
} from "./data.js";
import { db, readCache, loadData, saveData, uploadImage, uploadPouchFileToCloud, createPrivateFileSignedUrl, deletePrivateFile, session, signIn, signUp, signInWithGoogle, signOut } from "./db.js";
import {
  getProfile, updateProfile, normalizeUsername, processAvatarFile, isAdminProfile, isCloudAdminProfile, isMemberProfile, setAdminLocal, setSupabaseAdminActive,
  getProjects, getProject, createProject, addFilesToProject, getProjectFileRecord, deleteProjectFile,
  attachToolToProject, removeToolFromProject, MAX_TOOLS_PER_PROJECT, updateProjectInfo, deleteProject, getSuggestedRoomTools,
  getActiveProjectId, setActiveProjectId, loadWorkspaceSession, saveWorkspaceSession,
  getUserProjectFiles, getSystemResourceFiles,
  getPouches, createPouch, deletePouch, addPouchNote, addPouchFiles, getPouchFileRecord,
  setPouchFileCloudUrl, setPouchFileCloudPath, deletePouchItem, formatBytes, formatRelativeTime,
  getSavedItems, getSavedTotalCount, isItemSaved, toggleSavedItem, clearSavedItems,
} from "./store.js";
import { normalizeWorkspaceSession } from "./studios/core/session-state.js";
import { mountWorkspaceToolStack } from "./studios/core/workspace-tool-stack.js?v=20261220-bench-press";
import { mountProjectAICopilot, renderProjectAICopilotHTML } from "./studios/core/project-ai-copilot.js";
import { toolPageRoute } from "./tool-page-ui.js";
import { notificationCenterRoute, adminNotificationsRoute } from "./notifications.js";
import {
  PREVIEW_PRESETS, LAYOUT_VARIANTS, FEATURE_ICON_KEYS,
  suggestToolPageConfig, normalizeToolPageConfig
} from "./tool-showcase.js";
import {
  TREE_LINK_CATEGORIES, TREE_LINK_ICON_PRESETS, DEFAULT_TREE_LINKS,
  normalizeTreeLinks, upsertTreeLink, removeTreeLink, resolveCategoryMeta
} from "./tree-link-data.js";
import {
  ASSISTANT_HEAD_PRESETS, getAssistantAvatar, setAssistantAvatar
} from "./shawn-assistant.js";

const Y2K_AVATAR_STICKER_URL = new URL("../public/assets/aistudio/Y2K_Sticker_Canva_Ideas_for_Futuristic_Art___Download_Now_58ecae4c.png", import.meta.url).href;
const ASSISTANT_PICKER_COLLAPSED_KEY = "sp:assistant-picker-collapsed";

export const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const getAppData = () => readCache() || normalizeAppData(defaultData);

const INTEREST_ICON_PRESETS = [
  "fa-solid fa-share-nodes", "fa-solid fa-terminal", "fa-solid fa-wand-magic-sparkles",
  "fa-solid fa-music", "fa-solid fa-pen-nib", "fa-solid fa-clapperboard",
  "fa-solid fa-compass", "fa-solid fa-cube", "fa-solid fa-camera",
  "fa-solid fa-headphones", "fa-solid fa-bolt", "fa-solid fa-rocket",
  "fa-solid fa-palette", "fa-solid fa-code", "fa-solid fa-film",
  "fa-solid fa-gamepad", "fa-solid fa-microphone-lines", "fa-solid fa-cloud"
];

function safeHex(val, fallback = "#3b82f6") {
  const s = String(val || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  return fallback;
}

function safeOpenLink(rawLink, navigate, triggerEl) {
  const link = String(rawLink || "").trim();
  if (!link) return;
  if (/^https?:\/\//i.test(link)) {
    window.open(link, "_blank", "noopener");
    return;
  }
  const clean = link.replace(/^#/, "");
  const [path, qs] = clean.split("?");
  const params = {};
  if (qs) new URLSearchParams(qs).forEach((v, k) => { params[k] = v; });
  navigate(path || "explore", params, { triggerEl });
}

function buildInterestStyleVars(interest) {
  const baseAccent = interest?.accent || "#2563eb";
  const l = interest?.themeColors?.light || {};
  const d = interest?.themeColors?.dark || {};
  const lAccent = l.accent || baseAccent;
  const dAccent = d.accent || baseAccent;
  const vars = [
    `--int-accent:${esc(baseAccent)}`,
    `--int-glow:${esc(interest?.glow || hexToGlow(baseAccent, 0.24))}`,
    `--int-accent-light:${esc(lAccent)}`,
    `--int-glow-light:${esc(l.glow || hexToGlow(lAccent, 0.26))}`,
    `--int-title-light:${esc(l.title || "#f5f397")}`,
    `--int-accent-dark:${esc(dAccent)}`,
    `--int-glow-dark:${esc(d.glow || hexToGlow(dAccent, 0.24))}`,
    `--int-title-dark:${esc(d.title || "#f5f397")}`
  ];
  if (l.text) vars.push(`--int-text-light:${esc(l.text)}`);
  if (l.badgeBg) vars.push(`--int-badge-bg-light:${esc(l.badgeBg)}`);
  if (l.badgeText) vars.push(`--int-badge-text-light:${esc(l.badgeText)}`);
  if (d.text) vars.push(`--int-text-dark:${esc(d.text)}`);
  if (d.badgeBg) vars.push(`--int-badge-bg-dark:${esc(d.badgeBg)}`);
  if (d.badgeText) vars.push(`--int-badge-text-dark:${esc(d.badgeText)}`);
  return vars.join(";");
}

function buildSectionStyleVars(sec) {
  const l = sec?.themeColors?.light || {};
  const d = sec?.themeColors?.dark || {};
  const vars = [
    `--sec-accent-light:${esc(l.accent || "#2563eb")}`,
    `--sec-accent-dark:${esc(d.accent || "#60a5fa")}`
  ];
  if (l.surface) vars.push(`--sec-surface-light:${esc(l.surface)}`);
  if (l.title) vars.push(`--sec-title-light:${esc(l.title)}`);
  if (l.text) vars.push(`--sec-text-light:${esc(l.text)}`);
  if (d.surface) vars.push(`--sec-surface-dark:${esc(d.surface)}`);
  if (d.title) vars.push(`--sec-title-dark:${esc(d.title)}`);
  if (d.text) vars.push(`--sec-text-dark:${esc(d.text)}`);
  return vars.join(";");
}

export function showToast(msg, type = "info") {
  let host = document.getElementById("sp-toast-host");
  if (!host) { host = Object.assign(document.createElement("div"), { id: "sp-toast-host", className: "sp-toast-host" }); document.body.appendChild(host); }
  const t = Object.assign(document.createElement("div"), { className: `sp-toast sp-toast-${type}`, textContent: msg });
  host.appendChild(t);
  requestAnimationFrame(() => t.classList.add("is-visible"));
  setTimeout(() => { t.classList.remove("is-visible"); setTimeout(() => t.remove(), 300); }, 2800);
}
window.addEventListener("sp:toast", (e) => {
  if (e?.detail?.message) showToast(e.detail.message, e.detail.type || "info");
});

function fileToCompressedDataUrl(file, maxDim = 960) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("Read failed"));
    r.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(r.result);
      img.onload = () => {
        const s = Math.min(1, maxDim / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

async function smartUploadImage(file) {
  const sb = await session();
  if (sb && navigator.onLine) { try { return await uploadImage(file); } catch (e) { console.warn("Cloud upload fallback:", e.message); } }
  return fileToCompressedDataUrl(file);
}

export function renderToolPillsHTML(tool, taxonomy) {
  return `<div class="hmpg-tool-pills">${getToolCategoriesDisplay(tool, taxonomy).map((p) => `<span class="hmpg-tool-pill ${p.active ? "is-active" : "is-dimmed"}" style="${p.active ? `--pill-accent:${esc(p.color)};--pill-bg:${esc(p.bg)};--pill-border:${esc(p.border)}` : ""}">${esc(p.code)}</span>`).join("")}</div>`;
}

export function renderToolCardHTML(tool, taxonomy, extraClass = "") {
  const saved = isItemSaved("tools", tool.id);
  const toolSrc = esc(resolveAsset(tool.src));
  return `
    <article class="hmpg-tool-card ${extraClass}" data-tool-id="${esc(tool.id)}" tabindex="0" role="button" aria-label="Open ${esc(tool.name)} in Room">
      <div class="hmpg-tool-bg-ambient" aria-hidden="true">
        <img class="hmpg-tool-bg-img" src="${toolSrc}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'" />
        <div class="hmpg-tool-bg-mask"></div>
      </div>
      <button type="button" class="hmpg-save-dot-btn${saved ? " is-saved" : ""}" data-save-tool="${esc(tool.id)}" aria-label="${saved ? "Remove from Saved" : "Save tool"}" title="${saved ? "Saved" : "Save"}"><i class="${saved ? "fa-solid" : "fa-regular"} fa-bookmark"></i></button>
      ${isToolNew(tool) ? '<span class="hmpg-tool-new">NEW</span>' : ""}
      <div class="hmpg-tool-thumb">
        <img src="${toolSrc}" alt="${esc(tool.name)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"  loading="lazy" decoding="async" />
        <div class="hmpg-tool-fallback" style="display:none"><i class="fa-solid fa-cubes"></i></div>
      </div>
      <div class="hmpg-tool-body">
        <h3 class="hmpg-tool-name">${esc(tool.name)}</h3>
        ${renderToolPillsHTML(tool, taxonomy)}
      </div>
    </article>`;
}

const head = (title, { backBtn = false, rightHtml = "" } = {}) => `
  <header class="pg-head">
    <div class="pg-head-left">${backBtn ? `<button class="pg-icon-btn pg-back-btn" type="button" data-action="back" aria-label="Go back"><i class="fa-solid fa-chevron-left"></i></button>` : ""}<h1 class="pg-title">${esc(title)}</h1></div>
    <div class="pg-head-right">${rightHtml}<button class="pg-icon-btn" type="button" onclick="toggleMenu()" aria-label="Open Menu"><i class="fas fa-bars"></i></button></div>
  </header>`;

const avatarPlaceholderSvg = `<svg class="pg-avatar-placeholder-svg" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="24" r="11" stroke="currentColor" stroke-width="2.6"/><path d="M13 53C15.5 42.5 22.8 38 32 38C41.2 38 48.5 42.5 51 53" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
const bindBack = (page, back) => page.querySelector('[data-action="back"]')?.addEventListener("click", () => back());

// 1. ROOM (Suggested max 6 tools + Projects)
const roomRoute = {
  parentTab: "room",
  render: () => {
    const data = getAppData(), suggested = getSuggestedRoomTools(data.tools), projects = getProjects(), hasHist = projects.length > 0;
    return head("Room", { rightHtml: `<button type="button" class="pg-primary-btn sp-iri-btn pg-room-new-project" data-go="room/create"><i class="fa-solid fa-plus"></i><span>New Project</span></button>` }) + `
      <section class="pg-section">
        <div class="pg-sec-head">
          <div><h2 class="pg-h2">${hasHist ? "Suggested Tools" : "Featured Tools"}</h2><p class="pg-sub">${hasHist ? "Based on tools you have worked with" : "Picked for you — the 6th card highlights our newest release"}</p></div>
          <span class="pg-count-badge">${suggested.length}/6</span>
        </div>
        <div class="pg-tools-grid">${suggested.map((t) => renderToolCardHTML(t, data.taxonomy, "pg-room-tool-card")).join("")}</div>
      </section>
      <section class="pg-section">
        <div class="pg-sec-head">
          <div><h2 class="pg-h2">Your Projects</h2><p class="pg-sub">Saved locally in your app — tap a project to open its workspace</p></div>
          <span class="pg-count-badge">${projects.length}</span>
        </div>
        ${projects.length ? `<div class="pg-projects-list">${projects.map((p) => {
          const used = (p.toolIds || []).map((id) => data.tools.find((t) => t.id === id)).filter(Boolean);
          const userFiles = getUserProjectFiles(p.files);
          const fc = userFiles.length;
          return `<div class="pg-card pg-project-card" data-project-id="${esc(p.id)}" tabindex="0" role="button">
            <div class="pg-project-top"><div><h3 class="pg-project-name">${esc(p.name)}</h3><span class="pg-project-time">${formatRelativeTime(p.updatedAt)}</span></div>
              <button type="button" class="pg-ghost-danger" data-delete-project="${esc(p.id)}" aria-label="Delete project"><i class="fa-regular fa-trash-can"></i></button></div>
            ${p.notes ? `<p class="pg-project-notes">${esc(p.notes)}</p>` : ""}
            <div class="pg-project-tools-row">${used.length ? used.map((t) => `<span class="pg-mini-tool-chip"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'" loading="lazy" decoding="async" /> ${esc(t.name)}</span>`).join("") : '<span class="pg-mini-tool-chip">General Workspace</span>'}</div>
            <div class="pg-project-footer">
              <div class="pg-project-files-wrap"><span class="pg-file-count"><i class="fa-solid fa-folder-open"></i> ${fc} file${fc === 1 ? "" : "s"}</span>${userFiles.slice(0, 3).map((f) => `<span class="pg-file-mini"><i class="fa-regular fa-file"></i> ${esc(f.name)}</span>`).join("")}</div>
              <span class="pg-open-arrow">Open <i class="fa-solid fa-arrow-right"></i></span>
            </div></div>`;
        }).join("")}</div>` : `<div class="pg-card pg-empty-state"><div class="pg-empty-ico"><i class="fa-solid fa-cubes"></i></div><h3>No projects yet</h3><p>Pick any tool above or tap New Project to create your workspace and store files locally.</p><button type="button" class="pg-primary-btn sp-iri-btn" data-go="room/create"><i class="fa-solid fa-plus"></i> Create First Project</button></div>`}
      </section>`;
  },
  mount: (page, { navigate, rerender }) => {
    page.querySelectorAll(".pg-room-tool-card").forEach((c) => c.addEventListener("click", (e) => {
      if (e.target.closest("[data-save-tool]")) return;
      navigate("tool", { id: c.dataset.toolId }, { triggerEl: c });
    }));
    page.querySelectorAll(".pg-project-card").forEach((c) => c.addEventListener("click", (e) => {
      if (!e.target.closest("[data-delete-project]")) navigate("room/workspace", { project: c.dataset.projectId }, { triggerEl: c });
    }));
    page.querySelectorAll("[data-delete-project]").forEach((btn) => btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!btn.dataset.armed) {
        btn.dataset.armed = "1"; btn.innerHTML = '<i class="fa-solid fa-check"></i> Confirm'; btn.classList.add("is-armed");
        setTimeout(() => { btn.dataset.armed = ""; btn.innerHTML = '<i class="fa-regular fa-trash-can"></i>'; btn.classList.remove("is-armed"); }, 2600);
        return;
      }
      await deleteProject(btn.dataset.deleteProject); showToast("Project removed"); rerender();
    }));
  },
};

// 2. ROOM CREATE PROJECT
const roomCreateRoute = {
  parentTab: "room",
  cacheable: false,
  render: ({ params }) => {
    const data = getAppData(), pre = params?.tool || "", sel = data.tools.find((t) => t.id === pre) || null;
    const info = getAcceptedFilesInfo(sel || data.tools[0], data.taxonomy);
    const projects = getProjects();
    const activePid = getActiveProjectId();
    const isGated = Boolean(params?.redirect || params?.reason);
    const gateMsg = params?.reason === "missing-project"
      ? "That project could not be found locally. Create a new project below or pick an existing project."
      : `A project workspace is required before opening ${sel ? sel.name : (params?.redirect === "audio-studio" ? "Audio Remix Studio" : "a studio tool")}.`;

    return head("Create Project", { backBtn: true }) + `
      ${isGated ? `
        <div class="pg-card pg-gate-banner" role="status">
          <i class="fa-solid fa-folder-tree"></i>
          <div>
            <strong>Project Required</strong>
            <p>${esc(gateMsg)}</p>
          </div>
        </div>` : ""}
      ${projects.length && (isGated || pre) ? `
        <div class="pg-card pg-form-card pg-existing-project-row">
          <label class="pg-label" for="pg-existing-proj-select">Or Open in an Existing Project</label>
          <div class="pg-ws-attach-row">
            <select id="pg-existing-proj-select" class="pg-input pg-select-sm">
              ${projects.map((p) => `<option value="${esc(p.id)}"${p.id === activePid ? " selected" : ""}>${esc(p.name)} (${getUserProjectFiles(p.files).length} files)</option>`).join("")}
            </select>
            <button type="button" id="pg-open-existing-proj" class="pg-pill-btn"><i class="fa-solid fa-arrow-right"></i> Open Existing</button>
          </div>
        </div>` : ""}
      <form id="pg-create-project-form" class="pg-form-stack">
        <div class="pg-card pg-form-card">
          <label class="pg-label">1. Select Tool(s) for this Project <small style="font-weight:600;color:var(--ink-secondary)">(up to ${MAX_TOOLS_PER_PROJECT} stacked in order)</small></label>
          <p class="pg-hint">Tools run top-to-bottom so results from Tool 1 flow cleanly into Tool 2 and Tool 3.</p>
          <div class="pg-tool-selector">${data.tools.map((t) => `<button type="button" class="pg-tool-chip-select ${t.id === pre ? "is-selected" : ""}" data-select-tool="${esc(t.id)}"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'" loading="lazy" decoding="async" /><span>${esc(t.name)}</span><em class="pg-chip-code">${esc((t.categories || [])[0] || "GEN")}</em></button>`).join("")}</div>
        </div>
        <div class="pg-card pg-form-card">
          <label class="pg-label" for="pg-proj-name">2. Project Info</label>
          <input id="pg-proj-name" class="pg-input" type="text" required placeholder="${sel ? `e.g. ${esc(sel.name)} Session 01` : "e.g. Midnight Beat / Brand Scene"}" />
          <textarea id="pg-proj-notes" class="pg-input pg-textarea" rows="2" placeholder="Optional project brief, tempo, notes..."></textarea>
        </div>
        <div class="pg-card pg-form-card">
          <label class="pg-row" style="align-items:flex-start;gap:12px;cursor:pointer">
            <input type="checkbox" id="pg-proj-ai-copilot" checked style="margin-top:4px" />
            <span><b>3. Add Project AI Copilot</b><small class="pg-sub" style="display:block;margin-top:4px">Adds a project-aware assistant above the tool stack. It only processes files when you choose an action; AI usage may consume provider quota.</small></span>
          </label>
        </div>
        <div class="pg-card pg-form-card">
          <label class="pg-label">4. Upload Project Files (Saved Locally)</label>
          <div class="pg-file-guidance"><i class="fa-solid fa-circle-info"></i><div><strong>Supported for selected tool:</strong> <span id="pg-guidance-text">${esc(info.hintText)}</span></div></div>
          <label class="pg-dropzone" id="pg-dropzone">
            <input type="file" id="pg-proj-files" multiple accept="${esc(info.acceptAttr)}" hidden />
            <i class="fa-solid fa-cloud-arrow-up"></i><b>Tap or drop files here</b>
            <small id="pg-accept-ext-label">${info.extensions.length ? `Recommended: ${esc(info.extensions.join("  "))}` : "Any file type supported"}</small>
          </label>
          <div id="pg-staged-files" class="pg-staged-list"></div>
        </div>
        <button type="submit" class="pg-primary-btn pg-btn-lg" id="pg-submit-project"><i class="fa-solid fa-rocket"></i> Create &amp; Open in Room</button>
      </form>`;
  },
  mount: (page, { params, navigate, back }) => {
    bindBack(page, back);
    const data = getAppData(), selected = new Set(params?.tool ? [params.tool] : []), staged = [];
    const gTxt = page.querySelector("#pg-guidance-text"), extLbl = page.querySelector("#pg-accept-ext-label"), fileInp = page.querySelector("#pg-proj-files"), dz = page.querySelector("#pg-dropzone"), stagedEl = page.querySelector("#pg-staged-files");

    page.querySelector("#pg-open-existing-proj")?.addEventListener("click", () => {
      const pid = page.querySelector("#pg-existing-proj-select")?.value;
      const proj = pid ? getProject(pid) : null;
      if (!proj) return;
      if (params?.tool) {
        const beforeHas = (proj.toolIds || []).includes(params.tool);
        const updated = attachToolToProject(pid, params.tool);
        const afterHas = (updated?.toolIds || []).includes(params.tool);
        if (!beforeHas && !afterHas) {
          showToast(`Project already has ${MAX_TOOLS_PER_PROJECT} tools — opening existing stack`, "error");
        }
      }
      setActiveProjectId(pid);
      const dest = params?.redirect === "audio-studio" ? "audio-studio" : "room/workspace";
      navigate(dest, { project: pid }, { evictPrev: true });
    });

    const refreshGuidance = () => {
      const active = data.tools.filter((t) => selected.has(t.id)), exts = new Set(), hints = [];
      active.forEach((t) => { const i = getAcceptedFilesInfo(t, data.taxonomy); i.extensions.forEach((e) => exts.add(e)); hints.push(`${t.name}: ${i.hintText}`); });
      const list = Array.from(exts);
      gTxt.textContent = active.length ? hints.join(" • ") : "Select up to 3 tools above, or attach any files.";
      extLbl.textContent = list.length ? `Recommended: ${list.join("  ")}` : "Any file type supported";
      fileInp.accept = list.length ? list.join(",") : "*";
    };
    const renderStaged = () => {
      stagedEl.innerHTML = staged.map((f, i) => `<div class="pg-staged-item"><i class="fa-regular fa-file-lines"></i><div class="pg-staged-meta"><b>${esc(f.name)}</b><small>${formatBytes(f.size)}</small></div><button type="button" class="pg-icon-mini" data-rm-s="${i}"><i class="fa-solid fa-xmark"></i></button></div>`).join("");
      stagedEl.querySelectorAll("[data-rm-s]").forEach((b) => b.addEventListener("click", () => { staged.splice(Number(b.dataset.rmS), 1); renderStaged(); }));
    };
    const addFiles = (fl) => { for (const f of fl) if (!staged.some((x) => x.name === f.name && x.size === f.size)) staged.push(f); renderStaged(); };

    page.querySelectorAll("[data-select-tool]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.selectTool;
      if (selected.has(id)) {
        selected.delete(id);
      } else {
        if (selected.size >= MAX_TOOLS_PER_PROJECT) {
          showToast(`Maximum ${MAX_TOOLS_PER_PROJECT} tools per project`, "error");
          return;
        }
        selected.add(id);
      }
      b.classList.toggle("is-selected", selected.has(id)); refreshGuidance();
    }));
    fileInp.addEventListener("change", () => { addFiles(fileInp.files); fileInp.value = ""; });
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("is-dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("is-dragover"));
    dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("is-dragover"); if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });
    refreshGuidance();

    page.querySelector("#pg-create-project-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = page.querySelector("#pg-proj-name").value.trim(), notes = page.querySelector("#pg-proj-notes").value.trim();
      if (!name) return showToast("Please enter a project name", "error");
      const btn = page.querySelector("#pg-submit-project"); btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving locally...';
      try {
        const toolIds = Array.from(selected);
        if (params?.redirect === "audio-studio" && params?.tool && !toolIds.includes(params.tool) && toolIds.length < MAX_TOOLS_PER_PROJECT) {
          toolIds.unshift(params.tool);
        }
        const proj = await createProject({
          name, notes, toolIds, files: staged,
          aiCopilotEnabled: Boolean(page.querySelector("#pg-proj-ai-copilot")?.checked)
        });
        showToast(`Project "${proj.name}" saved locally`);
        const dest = params?.redirect === "audio-studio" ? "audio-studio" : "room/workspace";
        navigate(dest, { project: proj.id }, { evictPrev: true });
      } catch (err) {
        showToast("Failed: " + err.message, "error"); btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rocket"></i> Create &amp; Open in Room';
      }
    });
  },
};

const renderWorkspaceFilesList = (files = []) => {
  const userFiles = getUserProjectFiles(files);
  const systemFiles = getSystemResourceFiles(files);
  const rows = userFiles.length
    ? userFiles.map((f) => `
      <div class="pg-row"><span class="pg-ico"><i class="fa-regular fa-file"></i></span><span class="pg-grow"><b>${esc(f.name)}</b><small>${formatBytes(f.size)} • ${esc(f.type || "file")}</small></span>
        <div class="pg-row-actions">
          <button type="button" class="pg-icon-mini" data-preview-file="${esc(f.id)}"><i class="fa-regular fa-eye"></i></button>
          <button type="button" class="pg-icon-mini" data-download-file="${esc(f.id)}"><i class="fa-solid fa-download"></i></button>
          <button type="button" class="pg-icon-mini is-danger" data-del-file="${esc(f.id)}"><i class="fa-regular fa-trash-can"></i></button>
        </div></div>`).join("")
    : `<div class="pg-empty-mini">No files yet. Tap <b>Add Files</b> above to upload assets.</div>`;
  const systemNote = systemFiles.length
    ? `<div class="pg-row pg-system-assets-note"><span class="pg-ico"><i class="fa-solid fa-circle-check"></i></span><span class="pg-grow"><b>Creative Suite Resources Integrated</b><small>${systemFiles.length} built-in LUT, brush &amp; typography assets are active inside the app (hidden from downloads).</small></span></div>`
    : "";
  return rows + systemNote;
};

const roomWorkspaceRoute = {
  parentTab: "room",
  render: ({ params }) => {
    const project = getProject(params?.project), data = getAppData();
    if (!project) return head("Workspace", { backBtn: true }) + `<div class="pg-card pg-empty-state"><h3>Project not found</h3><p>This project may have been removed from local storage.</p><button type="button" class="pg-primary-btn" data-go="room">Back to Room</button></div>`;
    const used = (project.toolIds || []).slice(0, MAX_TOOLS_PER_PROJECT).map((id) => data.tools.find((t) => t.id === id)).filter(Boolean);
    const avail = data.tools.filter((t) => !used.some((u) => u.id === t.id));
    const atLimit = used.length >= MAX_TOOLS_PER_PROJECT;
    return head(project.name, { backBtn: true }) + `
      <section class="pg-card pg-ws-hero">
        <div class="pg-ws-meta">
          <span class="pg-status-dot"></span>
          <span>Local Workspace · ${used.length}/${MAX_TOOLS_PER_PROJECT} tools stacked · Updated ${formatRelativeTime(project.updatedAt)}</span>
          <span class="pg-ws-save-pill is-saved" data-ws-save-status><i class="fa-solid fa-check"></i><span>Saved</span></span>
        </div>
        <div class="pg-ws-title-row"><input id="pg-ws-name" class="pg-ws-title-input" value="${esc(project.name)}" /><button type="button" id="pg-ws-save-meta" class="pg-pill-btn">Save Info</button></div>
        <textarea id="pg-ws-notes" class="pg-input pg-textarea" rows="2" placeholder="Project notes...">${esc(project.notes || "")}</textarea>
      </section>
      ${renderProjectAICopilotHTML(project, used)}
      <section class="pg-section">
        <div class="pg-sec-head"><div><h2 class="pg-h2">Project Files</h2><p class="pg-sub">Shared across stacked tools &amp; stored offline in IndexedDB</p></div>
          <label class="pg-pill-btn"><i class="fa-solid fa-plus"></i> Add Files<input type="file" id="pg-ws-add-files" multiple hidden /></label></div>
        <div class="pg-card pg-list" id="pg-ws-files-list">${renderWorkspaceFilesList(project.files || [])}</div>
        <div id="pg-ws-preview-box" class="pg-card pg-preview-box" style="display:none"></div>
      </section>
      <section class="pg-section">
        <div class="pg-sec-head">
          <div><h2 class="pg-h2">Tool Stack (${used.length} / ${MAX_TOOLS_PER_PROJECT})</h2><p class="pg-sub">Each added tool stacks directly below the previous one so outputs pass cleanly down the chain.</p></div>
        </div>
        <div id="pg-ws-stack" class="pg-ws-stack">${used.length ? "" : '<div class="pg-card pg-empty-mini">Add a tool below to start building your 3-step studio chain.</div>'}</div>
        ${avail.length ? `
          <div class="pg-card pg-attach-bar" style="padding:12px 14px;margin-top:14px">
            <span>${atLimit ? `Limit reached (${MAX_TOOLS_PER_PROJECT}/${MAX_TOOLS_PER_PROJECT} tools max — remove one above to swap):` : "Add next tool below:"}</span>
            <select id="pg-ws-attach-select" class="pg-input pg-select-sm" ${atLimit ? "disabled" : ""}><option value="">Choose tool...</option>${avail.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc((t.categories || []).join("/") || "TOOL")})</option>`).join("")}</select>
            <button type="button" id="pg-ws-attach-btn" class="pg-primary-btn" ${atLimit ? "disabled" : ""}><i class="fa-solid fa-plus"></i> Add Tool Below</button>
          </div>` : ""}
      </section>`;
  },
  mount: (page, { params, back, rerender, navigate }) => {
    bindBack(page, back);
    const pid = params?.project;
    if (!pid) return;
    const project = getProject(pid), data = getAppData();
    if (!project) return;
    setActiveProjectId(pid);

    const nameInp = page.querySelector("#pg-ws-name");
    const notesInp = page.querySelector("#pg-ws-notes");
    const savePill = page.querySelector("[data-ws-save-status]");
    const stackHost = page.querySelector("#pg-ws-stack");
    const used = (project.toolIds || []).slice(0, MAX_TOOLS_PER_PROJECT).map((id) => data.tools.find((t) => t.id === id)).filter(Boolean);
    const mountedToolSignature = used.map((t) => t.id).join(",");

    let stackApi = null;
    let aiApi = null;
    const mountedAICopilotEnabled = Boolean(project.aiCopilotEnabled);
    let draftTimer = 0;
    let userEditedDraft = false;
    let destroyed = false;

    const setSaveStatus = (state) => {
      if (!savePill) return;
      savePill.className = `pg-ws-save-pill is-${state}`;
      savePill.innerHTML = state === "saving"
        ? '<i class="fa-solid fa-circle-notch fa-spin"></i><span>Saving…</span>'
        : state === "error"
          ? '<i class="fa-solid fa-triangle-exclamation"></i><span>Save error</span>'
          : '<i class="fa-solid fa-check"></i><span>Saved</span>';
    };

    const flushWorkspaceDraft = async () => {
      if (draftTimer) {
        clearTimeout(draftTimer);
        draftTimer = 0;
      }
      if (stackApi?.flush) await stackApi.flush();
      try {
        const current = (await loadWorkspaceSession(pid)) || normalizeWorkspaceSession(null, pid);
        await saveWorkspaceSession(pid, {
          ...current,
          draftName: nameInp ? nameInp.value : current.draftName,
          draftNotes: notesInp ? notesInp.value : current.draftNotes,
          pageScrollTop: page.scrollTop || 0,
        });
        setSaveStatus("saved");
      } catch {
        setSaveStatus("error");
      }
    };

    const scheduleDraftSave = () => {
      userEditedDraft = true;
      setSaveStatus("saving");
      if (draftTimer) clearTimeout(draftTimer);
      draftTimer = setTimeout(() => {
        flushWorkspaceDraft().catch(() => {});
      }, 350);
    };

    const bindFileRowActions = () => {
      page.querySelectorAll("[data-del-file]").forEach((b) => b.addEventListener("click", async () => {
        await deleteProjectFile(pid, b.dataset.delFile);
        showToast("File removed");
      }));
      page.querySelectorAll("[data-download-file]").forEach((b) => b.addEventListener("click", async () => {
        const rec = await getProjectFileRecord(b.dataset.downloadFile);
        if (!rec?.blob) return showToast("Unavailable", "error");
        const url = URL.createObjectURL(rec.blob), a = Object.assign(document.createElement("a"), { href: url, download: rec.name || "file" });
        a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
      }));
      page.querySelectorAll("[data-preview-file]").forEach((b) => b.addEventListener("click", async () => {
        const box = page.querySelector("#pg-ws-preview-box"), rec = await getProjectFileRecord(b.dataset.previewFile);
        if (!rec?.blob) return showToast("Cannot preview", "error");
        const url = URL.createObjectURL(rec.blob), t = rec.type || "";
        let body = `<p>Preview unavailable for <b>${esc(rec.name)}</b>.</p>`;
        if (t.startsWith("image/")) body = `<img src="${url}" class="pg-preview-media"  loading="lazy" decoding="async" />`;
        else if (t.startsWith("audio/")) body = `<audio controls src="${url}" style="width:100%"></audio>`;
        else if (t.startsWith("video/")) body = `<video controls src="${url}" class="pg-preview-media"></video>`;
        else if (t.startsWith("text/") || /\.(json|js|ts|css|html|md|txt|svg)$/i.test(rec.name)) body = `<pre class="pg-preview-code">${esc((await rec.blob.text()).slice(0, 6000))}</pre>`;
        box.innerHTML = `<div class="pg-preview-head"><b>${esc(rec.name)}</b><button type="button" class="pg-icon-mini" id="pg-close-pv"><i class="fa-solid fa-xmark"></i></button></div>${body}`;
        box.style.display = "block";
        box.querySelector("#pg-close-pv").addEventListener("click", () => { box.style.display = "none"; URL.revokeObjectURL(url); });
      }));
    };

    const refreshFilesUI = (files = getProject(pid)?.files || []) => {
      const listEl = page.querySelector("#pg-ws-files-list");
      if (listEl) {
        listEl.innerHTML = renderWorkspaceFilesList(files);
        bindFileRowActions();
      }
      aiApi?.refreshFiles?.().catch(() => {});
    };

    if (project.aiCopilotEnabled) {
      aiApi = mountProjectAICopilot({
        host: page.querySelector("#pg-project-ai-panel"),
        toolStackHost: stackHost,
        projectId: pid,
        projectTools: used,
        appData: data,
        savedItems: getSavedItems(),
        onFilesUpdated: (files) => refreshFilesUI(files),
        onToast: (message, type) => showToast(message, type)
      });
    }
    page.querySelector("#pg-enable-project-ai")?.addEventListener("click", () => {
      updateProjectInfo(pid, { aiCopilotEnabled: true });
    });
    page.querySelector("#pg-disable-project-ai")?.addEventListener("click", () => {
      updateProjectInfo(pid, { aiCopilotEnabled: false });
    });

    bindFileRowActions();

    // Hydrate workspace drafts + stacked tool parameters from IndexedDB session
    loadWorkspaceSession(pid).then((savedSession) => {
      if (destroyed) return;
      if (savedSession && !userEditedDraft) {
        if (typeof savedSession.draftName === "string" && nameInp && savedSession.draftName !== nameInp.value) {
          nameInp.value = savedSession.draftName;
        }
        if (typeof savedSession.draftNotes === "string" && notesInp && savedSession.draftNotes !== notesInp.value) {
          notesInp.value = savedSession.draftNotes;
        }
      }
      if (stackHost && used.length) {
        stackApi = mountWorkspaceToolStack({
          host: stackHost,
          projectId: pid,
          usedTools: used,
          initialSession: savedSession,
          onFilesUpdated: (files) => refreshFilesUI(files),
          onSaveStatus: setSaveStatus,
          onRemoveTool: (toolId) => {
            removeToolFromProject(pid, toolId);
            showToast("Tool removed from stack");
            rerender();
          },
          onOpenAudioFull: (btn) => navigate("audio-studio", { project: pid }, { triggerEl: btn }),
          onToast: (msg, type) => showToast(msg, type),
        });
      }
      if (savedSession?.pageScrollTop && page.scrollTop === 0) {
        requestAnimationFrame(() => {
          if (!destroyed) page.scrollTop = savedSession.pageScrollTop;
        });
      }
    }).catch(() => {
      if (destroyed || !stackHost || !used.length) return;
      stackApi = mountWorkspaceToolStack({
        host: stackHost,
        projectId: pid,
        usedTools: used,
        onFilesUpdated: (files) => refreshFilesUI(files),
        onSaveStatus: setSaveStatus,
        onRemoveTool: (toolId) => {
          removeToolFromProject(pid, toolId);
          showToast("Tool removed from stack");
          rerender();
        },
        onOpenAudioFull: (btn) => navigate("audio-studio", { project: pid }, { triggerEl: btn }),
        onToast: (msg, type) => showToast(msg, type),
      });
    });

    let scrollTimer = 0;
    const onPageScroll = () => {
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(async () => {
        if (destroyed) return;
        try {
          const current = (await loadWorkspaceSession(pid)) || normalizeWorkspaceSession(null, pid);
          await saveWorkspaceSession(pid, {
            ...current,
            pageScrollTop: page.scrollTop || 0,
          });
        } catch { /* ignore */ }
      }, 420);
    };
    page.addEventListener("scroll", onPageScroll, { passive: true });

    nameInp?.addEventListener("input", scheduleDraftSave);
    notesInp?.addEventListener("input", scheduleDraftSave);

    page.querySelector("#pg-ws-save-meta")?.addEventListener("click", async () => {
      updateProjectInfo(pid, { name: nameInp?.value || "", notes: notesInp?.value || "" });
      const titleEl = page.querySelector(".pg-head .pg-title");
      if (titleEl && nameInp?.value?.trim()) titleEl.textContent = nameInp.value.trim();
      await flushWorkspaceDraft();
      showToast("Project info saved");
    });

    page.querySelector("#pg-ws-add-files")?.addEventListener("change", async (e) => {
      const f = Array.from(e.target.files || []);
      e.target.value = "";
      if (f.length) {
        await addFilesToProject(pid, f);
        showToast(`Added ${f.length} file(s)`);
      }
    });

    page.querySelector("#pg-ws-attach-btn")?.addEventListener("click", async () => {
      const v = page.querySelector("#pg-ws-attach-select")?.value;
      if (!v) return;
      if ((getProject(pid)?.toolIds?.length || 0) >= MAX_TOOLS_PER_PROJECT) return showToast(`Maximum ${MAX_TOOLS_PER_PROJECT} tools per project`, "error");
      await flushWorkspaceDraft();
      attachToolToProject(pid, v);
      showToast("Tool added below");
      rerender();
    });

    page._spLifecycle = {
      flush: () => flushWorkspaceDraft(),
      suspend: () => {
        flushWorkspaceDraft().catch(() => {});
        stackApi?.suspend?.();
      },
      resume: () => {
        setActiveProjectId(pid);
        refreshFilesUI();
        stackApi?.resume?.();
        aiApi?.refreshFiles?.().catch(() => {});
      },
      onProjectsChanged: () => {
        const latestProj = getProject(pid);
        if (!latestProj) {
          navigate("room", {}, { direction: "back", evictPrev: true });
          return;
        }
        if (Boolean(latestProj.aiCopilotEnabled) !== mountedAICopilotEnabled) {
          rerender();
          return;
        }
        const latestTools = (latestProj.toolIds || []).slice(0, MAX_TOOLS_PER_PROJECT).join(",");
        if (latestTools !== mountedToolSignature) {
          rerender();
          return;
        }
        refreshFilesUI(latestProj.files || []);
        stackApi?.refreshFiles?.();
      },
      destroy: () => {
        destroyed = true;
        if (draftTimer) {
          clearTimeout(draftTimer);
          draftTimer = 0;
        }
        if (scrollTimer) {
          clearTimeout(scrollTimer);
          scrollTimer = 0;
        }
        page.removeEventListener("scroll", onPageScroll);
        stackApi?.destroy?.();
        aiApi?.destroy?.();
      },
    };
  },
};

// 4. DEV PAGE
const resources = [
  { icon: "fa-solid fa-book", name: "MDN Web Docs", note: "HTML, CSS and JS reference", href: "https://developer.mozilla.org" },
  { icon: "fa-solid fa-check-double", name: "Can I use", note: "Browser support tables", href: "https://caniuse.com" },
  { icon: "fa-solid fa-icons", name: "Font Awesome", note: "Icon search", href: "https://fontawesome.com/icons" },
  { icon: "fa-solid fa-bolt", name: "web.dev", note: "Performance and PWA guides", href: "https://web.dev" },
  { icon: "fa-brands fa-github", name: "GitHub", note: "Your repositories", href: "https://github.com" },
];
const getDevTools = () => [
  ...(isMemberProfile() ? [{ icon: "fa-solid fa-wand-magic-sparkles", name: "Flow", note: "Research, think, create & build", route: "dev/flow" }] : []),
  { icon: "fa-solid fa-diagram-project", name: "Tree Link", note: "3D blueprint of free web tools & media", route: "dev/tree-link" },
  { icon: "fa-solid fa-terminal", name: "Console", note: "Run snippets" },
  { icon: "fa-solid fa-palette", name: "Colors", note: "Pick and convert" },
  { icon: "fa-solid fa-bezier-curve", name: "Easing", note: "Curve playground" },
  { icon: "fa-solid fa-bug", name: "Debug", note: "Logs and checks" },
];
const devRoute = {
  parentTab: "dev",
  cacheable: false,
  render: () => head("Dev") + `<h2 class="pg-h2">Resources</h2><div class="pg-card pg-list">${resources.map((t) => `<a class="pg-row" href="${esc(t.href)}" target="_blank" rel="noopener"><span class="pg-ico"><i class="${esc(t.icon)}"></i></span><span class="pg-grow"><b>${esc(t.name)}</b><small>${esc(t.note)}</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></a>`).join("")}</div><h2 class="pg-h2" style="margin-top:18px">Tools & Assistant</h2><div class="pg-grid">${getDevTools().map((t) => `<button type="button" class="pg-card pg-tile" ${t.route ? `data-go="${t.route}"` : ""}><span class="pg-ico"><i class="${esc(t.icon)}"></i></span><strong>${esc(t.name)}</strong><small>${esc(t.note)}</small>${t.route ? `<span class="pg-primary-btn sp-iri-btn pg-dev-open-action">Open</span>` : `<em class="pg-chip">Soon</em>`}</button>`).join("")}</div>`,
};

// 5. PROFILE PAGE
const profileRoute = {
  parentTab: "profile",
  render: () => {
    const profile = getProfile();
    const dark = document.documentElement.classList.contains("hmpg-dark-mode");
    const adminOn = isAdminProfile();
    const pouches = getPouches();
    const projects = getProjects();
    const latestProject = projects[0] || null;
    const saved = getSavedItems();
    const appData = getAppData();
    const displayName = (profile.name || "").trim();
    const displayUsername = normalizeUsername(profile.username || "");
    const displayBio = (profile.bio || "").trim();
    const hasIdentity = Boolean(displayName || displayUsername || displayBio);
    const projectsCount = projects.length;
    const savedCount = getSavedTotalCount();
    const shortHandle = (() => {
      if (displayUsername) return "@" + displayUsername;
      const slug = normalizeUsername(displayName);
      if (slug) return "@" + slug.slice(0, 24);
      return "@sp-flow";
    })();
    const nameLines = (() => {
      if (!displayName) return ["Waiting", "for user"];
      const parts = displayName.split(/\s+/).filter(Boolean);
      if (parts.length <= 1) return [parts[0]];
      if (parts.length === 2) return parts;
      return [parts[0], parts.slice(1).join(" ")];
    })();
    const savedInterestTags = (appData.interests || [])
      .filter((item) => saved.interests.includes(item.id))
      .map((item) => ({
        label: "@" + String(item.label || item.id).toLowerCase().replace(/\s+/g, ""),
        go: "explore/interest",
        id: item.id,
        kind: "interest"
      }));
    const savedCategoryTags = (appData.categories || [])
      .filter((item) => saved.categories.includes(item.code) || saved.categories.includes(item.id))
      .map((item) => ({
        label: "@" + String(item.label || item.code).toLowerCase().replace(/\s+/g, ""),
        go: "explore",
        kind: "category"
      }));
    const fallbackTags = [
      { label: "@room", go: "room" },
      { label: "@explore", go: "explore" },
      { label: "@saved", go: "explore/saved" },
      { label: "@dev", go: "dev" },
    ];
    const tagChips = [
      ...savedInterestTags,
      ...savedCategoryTags,
      ...fallbackTags,
    ].filter((tag, idx, arr) => arr.findIndex((x) => x.label === tag.label) === idx).slice(0, 5);
    const savedToolSet = new Set(saved.tools || []);
    const carouselTools = [...(appData.tools || [])]
      .sort((a, b) => Number(savedToolSet.has(b.id)) - Number(savedToolSet.has(a.id)))
      .slice(0, 10);
    const highlightText = latestProject
      ? (latestProject.notes ? latestProject.notes.slice(0, 132) + (latestProject.notes.length > 132 ? "…" : "") : "Workspace ready in Room. Tap to jump back in and continue creating.")
      : (adminOn
        ? "Admin studio is unlocked on this device. Manage Home, Explore, Push Notifications, and private file pouches."
        : "Personalize your profile with Edit Profile, save favorite tools, or open Room to start your first project.");
    const highlightAuthor = latestProject ? latestProject.name : (adminOn ? "Admin Studio" : "SP-Flow Workspace");
    const latestUserFileCount = latestProject ? getUserProjectFiles(latestProject.files).length : 0;
    const highlightSub = latestProject
      ? `Updated ${formatRelativeTime(latestProject.updatedAt)} · ${latestUserFileCount} file${latestUserFileCount === 1 ? "" : "s"}`
      : (adminOn ? `${pouches.length} private pouch${pouches.length === 1 ? "" : "es"}` : `${appData.tools.length} studio tools ready`);
    const backdropStyle = profile.avatarDataUrl
      ? ` style="--pg-profile-photo: url('${esc(profile.avatarDataUrl).replace(/'/g, "%27")}')"`
      : "";
    return `
      <div class="pg-profile-bg${profile.avatarDataUrl ? " has-photo" : ""}" aria-hidden="true"${backdropStyle}></div>
      <div class="pg-profile-shell">
        <header class="pg-head pg-profile-topbar">
          <div class="pg-head-left">
            <button class="pg-profile-circle-nav" type="button" data-action="back" aria-label="Go back"><i class="fa-solid fa-chevron-left"></i></button>
          </div>
          <span class="pg-profile-topbar-handle">${esc(shortHandle)}</span>
          <div class="pg-head-right">
            <button type="button" class="pg-primary-btn sp-iri-btn pg-profile-edit-action" id="pg-toggle-edit" aria-expanded="false" aria-controls="pg-profile-editor">Edit Profile</button>
          </div>
        </header>

        <div class="pg-profile-layout">
          <section class="pg-profile${profile.avatarDataUrl ? " has-photo" : ""}" aria-label="Profile overview"${backdropStyle}>
            <div class="pg-profile-sheet-top">
              <span class="pg-profile-grabber" aria-hidden="true"></span>
              <button type="button" class="pg-profile-hero-reset pg-profile-settings-trigger" id="pg-profile-settings-toggle" aria-label="Open profile settings" aria-expanded="false" title="Settings">
                <i class="fa-solid fa-gear" aria-hidden="true"></i>
              </button>
            </div>

            <div class="pg-profile-hero-identity">
              <div class="pg-profile-hero-avatar-wrap">
                <label class="pg-avatar-picker" for="pg-avatar-input" title="Choose profile icon">
                  ${profile.avatarDataUrl
                    ? `<img class="pg-avatar" src="${esc(profile.avatarDataUrl)}" alt="Profile Icon" loading="lazy" decoding="async" />`
                    : `<div class="pg-avatar pg-avatar-placeholder">${avatarPlaceholderSvg}</div>`}
                  <span class="pg-avatar-cam"><i class="fa-solid fa-camera"></i></span>
                </label>
                <img class="pg-avatar-y2k-sticker" src="${esc(Y2K_AVATAR_STICKER_URL)}" alt="" aria-hidden="true" loading="lazy" decoding="async" />
              </div>
              <h1 class="pg-profile-display-name ${displayName ? "" : "is-pending"}">
                ${nameLines.map((line) => `<span>${esc(line)}</span>`).join("")}
              </h1>
            </div>

            <div class="pg-profile-bio-row">
              <div class="pg-profile-bio-col">
                ${displayUsername ? `<p class="pg-profile-handle">@${esc(displayUsername)}</p>` : ""}
                <p class="pg-profile-bio">${esc(displayBio || "Creative workspace for building, editing, and organizing projects across SP-Flow studios.")}</p>
              </div>
              <div class="pg-profile-quick-circles">
                <button type="button" class="pg-profile-action-circle is-glow-star" data-go="explore/saved" aria-label="Open saved items" title="Saved items">
                  <i class="fa-solid fa-star"></i>
                </button>
                <button type="button" class="pg-profile-action-circle is-mail" data-go="notifications" aria-label="Open notifications" title="Notifications">
                  <i class="fa-solid fa-envelope"></i>
                </button>
              </div>
            </div>

            <div class="pg-profile-stats" role="list">
              ${(() => {
                const gauge = (val, max, unit, label, segmented = false) => {
                  const pct = Math.max(0.08, Math.min(1, max > 0 ? val / max : 0));
                  const gradId = `spRgGrad-pf-${String(unit || label).toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
                  const r = 34;
                  const circ = 2 * Math.PI * r;
                  const arc = circ * 0.76;
                  const dash = arc * pct;
                  const angleDeg = 136 + 272 * pct;
                  const rad = (angleDeg * Math.PI) / 180;
                  const dx = 44 + r * Math.cos(rad);
                  const dy = 44 + r * Math.sin(rad);
                  const segs = segmented
                    ? `<circle cx="44" cy="44" r="34" fill="none" stroke="rgba(167,139,250,0.18)" stroke-width="8" stroke-dasharray="3.2 4.4" stroke-linecap="round" transform="rotate(136 44 44)" /><circle cx="44" cy="44" r="34" fill="none" stroke="url(#${gradId})" stroke-width="8" stroke-dasharray="3.2 4.4" stroke-linecap="round" transform="rotate(136 44 44)" opacity="0.92" />`
                    : `<circle class="sp-radial-gauge-track" cx="44" cy="44" r="34" stroke-dasharray="${arc.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(136 44 44)" /><circle class="sp-radial-gauge-arc" cx="44" cy="44" r="34" stroke="url(#${gradId})" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(136 44 44)" /><circle class="sp-radial-gauge-dot" cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="4.8" />`;
                  return `<div class="sp-radial-gauge" aria-hidden="true"><svg viewBox="0 0 88 88"><defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f5f3ff"/><stop offset="55%" stop-color="#c4b5fd"/><stop offset="100%" stop-color="#7c3aed"/></linearGradient></defs>${segs}</svg><div class="sp-radial-gauge-core"><strong class="sp-radial-gauge-value">${val}</strong>${unit ? `<span class="sp-radial-gauge-unit">${unit}</span>` : ""}</div></div><span>${esc(label)}</span>`;
                };
                return `
                  <button type="button" class="pg-profile-stat has-gauge" data-go="room" role="listitem">
                    ${gauge(projectsCount, Math.max(5, projectsCount), "PRJ", "Projects", false)}
                  </button>
                  <button type="button" class="pg-profile-stat has-gauge" data-go="explore/saved" role="listitem">
                    ${gauge(savedCount, Math.max(6, savedCount + 2), "SAV", "Saved", false)}
                  </button>
                  ${adminOn
                    ? `<button type="button" class="pg-profile-stat has-gauge" data-go="profile/pouch" role="listitem">${gauge(pouches.length, Math.max(5, pouches.length), "PCH", "Pouches", true)}</button>`
                    : `<button type="button" class="pg-profile-stat has-gauge" data-go="explore" role="listitem">${gauge(appData.tools.length, Math.max(10, appData.tools.length), "TLS", "Tools", true)}</button>`}
                `;
              })()}
            </div>

            <div class="pg-profile-tags">
              ${adminOn
                ? `<button type="button" class="pg-profile-tag is-admin" data-go="profile/admin"><i class="fa-solid fa-shield-halved"></i> @admin</button>`
                : `<button type="button" class="pg-profile-tag" onclick="openDashboardModal()"><i class="fa-solid fa-user-shield"></i> ${hasIdentity ? "@member" : "@guest"}</button>`}
              ${tagChips.map((chip) => `<button type="button" class="pg-profile-tag" ${chip.id ? `data-profile-interest="${esc(chip.id)}"` : `data-go="${esc(chip.go)}"`}>${esc(chip.label)}</button>`).join("")}
            </div>

            ${carouselTools.length ? `
              <div class="pg-profile-gallery-wrap">
                <div class="pg-profile-gallery" id="pg-profile-gallery" tabindex="0" aria-label="Featured studio tools">
                  ${carouselTools.map((t) => `
                    <button type="button" class="pg-profile-thumb" data-profile-tool="${esc(t.id)}" title="${esc(t.name)}" aria-label="Open ${esc(t.name)}">
                      <img src="${esc(t.src)}" alt="${esc(t.name)}" onerror="this.src='${esc(DEFAULT_FALLBACK_IMAGE)}'" loading="lazy" decoding="async" />
                    </button>`).join("")}
                </div>
                <div class="pg-profile-gallery-nav">
                  <button type="button" class="pg-profile-arrow-btn" data-profile-carousel="-1" aria-label="Scroll left"><i class="fa-solid fa-arrow-left"></i></button>
                  <button type="button" class="pg-profile-arrow-btn" data-profile-carousel="1" aria-label="Scroll right"><i class="fa-solid fa-arrow-right"></i></button>
                </div>
              </div>` : ""}

            <div class="pg-profile-highlight" ${latestProject ? `data-profile-project="${esc(latestProject.id)}" role="button" tabindex="0"` : ""}>
              <div class="pg-profile-highlight-av">
                ${profile.avatarDataUrl
                  ? `<img src="${esc(profile.avatarDataUrl)}" alt="" loading="lazy" decoding="async" />`
                  : `<img src="${esc(resolveAsset("images/icon-192.png"))}" alt="SP-Flow" loading="lazy" decoding="async" />`}
              </div>
              <div class="pg-profile-highlight-body">
                <p>${esc(highlightText)}</p>
                <strong>${esc(highlightAuthor)}</strong>
                <small>${esc(highlightSub)}</small>
              </div>
            </div>
          </section>

          <div class="pg-profile-side">
            <div id="pg-profile-main-content">
            <section class="pg-card pg-profile-panel pg-profile-editor" id="pg-profile-editor">
              <div class="pg-profile-panel-head">
                <div>
                  <h2>Profile Details</h2>
                  <p>Customize your photo, name, username, and bio shown across SP-Flow.</p>
                </div>
                <button type="button" class="pg-icon-mini pg-profile-editor-close" id="pg-close-edit" aria-label="Close profile editor"><i class="fa-solid fa-xmark"></i></button>
              </div>
              <div class="pg-profile-editor-avatar">
                <input type="file" id="pg-avatar-input" accept="image/*" hidden />
                ${profile.avatarDataUrl
                  ? `<img class="pg-profile-editor-thumb" src="${esc(profile.avatarDataUrl)}" alt="Profile preview" loading="lazy" decoding="async" />`
                  : `<div class="pg-profile-editor-thumb pg-avatar-placeholder">${avatarPlaceholderSvg}</div>`}
                <div class="pg-profile-btns">
                  <label class="hmpg-profile-btn" for="pg-avatar-input"><i class="fa-solid fa-image"></i> Choose Icon</label>
                  ${profile.avatarDataUrl ? `<button type="button" id="pg-reset-avatar" class="pg-ghost-btn">Use Placeholder</button>` : ""}
                </div>
              </div>
              <div class="pg-profile-fields">
                <label class="pg-label" for="pg-edit-name">Display name
                  <input id="pg-edit-name" class="pg-input" maxlength="60" value="${esc(displayName)}" placeholder="Enter your name" />
                </label>
                <label class="pg-label" for="pg-edit-username">Username
                  <div class="pg-username-field">
                    <span class="pg-username-at" aria-hidden="true">@</span>
                    <input id="pg-edit-username" class="pg-input" maxlength="30" autocomplete="username" spellcheck="false" value="${esc(displayUsername)}" placeholder="your_username" />
                  </div>
                  <div class="pg-field-hint-row">
                    <span>Letters, numbers, dots, underscores, or hyphens</span>
                    <span id="pg-username-preview">${displayUsername ? "@" + esc(displayUsername) : "Hidden until set"}</span>
                  </div>
                </label>
                <label class="pg-label" for="pg-edit-bio">Short bio
                  <textarea id="pg-edit-bio" class="pg-input pg-textarea" rows="3" maxlength="200" placeholder="Tell people what you build or create...">${esc(displayBio)}</textarea>
                  <div class="pg-field-hint-row">
                    <span>Shown under your name on your profile</span>
                    <span id="pg-bio-count">${displayBio.length}/200</span>
                  </div>
                </label>
                <div class="pg-profile-editor-actions">
                  <button type="button" id="pg-save-profile" class="pg-primary-btn sp-iri-btn">Save Profile</button>
                </div>
              </div>
            </section>

            ${(() => {
              const activePreset = ASSISTANT_HEAD_PRESETS.find((p) => p.src === getAssistantAvatar()) || ASSISTANT_HEAD_PRESETS[0];
              let isCollapsed = false;
              try { isCollapsed = localStorage.getItem(ASSISTANT_PICKER_COLLAPSED_KEY) === "1"; } catch {}
              return `
            <section class="pg-card pg-profile-panel pg-assistant-head-picker${isCollapsed ? " is-collapsed" : ""}" id="pg-assistant-head-picker" style="--picker-accent:${esc(activePreset.accent)};" aria-labelledby="pg-head-picker-title">
              <div class="pg-head-picker-header">
                <div class="pg-head-picker-lead">
                  <span class="pg-head-picker-mini" aria-hidden="true"><img id="pg-head-picker-mini-img" src="${esc(activePreset.src)}" alt="" /></span>
                  <div>
                    <h2 id="pg-head-picker-title">AI Assistant Head</h2>
                    <p id="pg-head-picker-desc">${isCollapsed ? `Active: ${esc(activePreset.label)} · colors &amp; chat synced` : "Pick the character that pops up on the right side across desktop and mobile."}</p>
                  </div>
                </div>
                <div class="pg-head-picker-actions">
                  <span class="pg-head-picker-active" id="pg-head-picker-active">${esc(activePreset.label)}</span>
                  <button type="button" class="pg-head-picker-toggle" id="pg-head-picker-toggle" aria-expanded="${isCollapsed ? "false" : "true"}" aria-controls="pg-head-picker-grid">${isCollapsed ? "Change" : "Minimize"}</button>
                </div>
              </div>
              <div class="pg-head-picker-grid" id="pg-head-picker-grid" role="group" aria-label="AI Assistant head options">
                ${ASSISTANT_HEAD_PRESETS.map((preset) => {
                  const selected = getAssistantAvatar() === preset.src;
                  return `
                    <button type="button"
                      class="pg-head-option${selected ? " is-selected" : ""}"
                      data-assistant-head="${esc(preset.id)}"
                      style="--head-accent:${esc(preset.accent)};"
                      aria-pressed="${selected ? "true" : "false"}"
                      title="Use ${esc(preset.label)} as AI Assistant head">
                      <span class="pg-head-thumb">
                        <img src="${esc(preset.src)}" alt="${esc(preset.label)}" loading="lazy" decoding="async" />
                        <span class="pg-head-check" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
                      </span>
                      <span class="pg-head-label">${esc(preset.label)}</span>
                    </button>`;
                }).join("")}
              </div>
            </section>`;
            })()}

            <section class="pg-card pg-list pg-profile-panel">
              <div class="pg-row">
                <span class="pg-ico"><i class="fa-solid fa-moon"></i></span>
                <span class="pg-grow"><b>Dark mode</b><small>Use Menu → Appearance → System to follow your phone, or set Light/Dark.</small></span>
                <label class="hmpg-switch"><input type="checkbox" id="pg-theme" ${dark ? "checked" : ""} onclick="toggleTheme()" /><span class="hmpg-slider"></span></label>
              </div>
              <button type="button" class="pg-row" onclick="toggleMenu()">
                <span class="pg-ico"><i class="fa-solid fa-bars"></i></span>
                <span class="pg-grow"><b>App Menu &amp; Appearance</b><small>Theme options, install help, and quick links</small></span>
                <i class="fa-solid fa-chevron-right pg-chev"></i>
              </button>
            </section>

            ${!adminOn ? `
              <section class="pg-card pg-list pg-member-cloud-access pg-profile-panel" id="pg-member-cloud-access">
                <div class="pg-row">
                  <span class="pg-ico"><i class="fa-solid fa-cloud-bolt"></i></span>
                  <span class="pg-grow"><b>Full Flow AI access</b><small id="pg-member-cloud-status" aria-live="polite">Sign in with Google or email for automatic sign-in and full cloud AI.</small></span>
                </div>
                <div id="pg-member-cloud-google-wrap" class="pg-google-wrap">
                  <button type="button" class="pg-google-btn" id="pg-google-signin">
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
                      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                    </svg>
                    <span>Continue with Google</span>
                  </button>
                  <div class="pg-oauth-divider" aria-hidden="true"><span>or with email</span></div>
                </div>
                <form id="pg-member-cloud-form" class="pg-member-cloud-form">
                  <input type="email" id="pg-member-cloud-email" class="pg-input" placeholder="Account email" autocomplete="email" required />
                  <input type="password" id="pg-member-cloud-password" class="pg-input" placeholder="Password (at least 6 characters)" autocomplete="current-password" minlength="6" required />
                  <div class="pg-member-cloud-actions">
                    <button type="submit" class="pg-primary-btn sp-iri-btn" id="pg-member-cloud-signin">Sign in</button>
                    <button type="button" class="pg-ghost-btn" id="pg-member-cloud-signup">Create account</button>
                  </div>
                </form>
                <button type="button" id="pg-member-cloud-signout" class="pg-ghost-btn" hidden>Sign out of cloud account</button>
                <p class="pg-member-cloud-note">Your email stays private and is never shown on your profile. Google sign-in keeps you signed in automatically when you return.</p>
              </section>` : ""}

            ${adminOn ? `
              <section class="pg-section pg-profile-admin-sec">
                <div class="pg-sec-head">
                  <div><h2 class="pg-h2">Admin Studio</h2><p class="pg-sub">Backend controls &amp; private vault on your Admin Profile</p></div>
                  <button type="button" id="pg-quick-create-pouch" class="pg-pill-btn pg-accent-pill"><i class="fa-solid fa-vault"></i> New Pouch</button>
                </div>
                <div class="pg-card pg-list pg-profile-panel">
                  <button type="button" class="pg-row" data-go="profile/admin"><span class="pg-ico pg-ico-accent"><i class="fa-solid fa-gauge-high"></i></span><span class="pg-grow"><b>Admin Dashboard</b><small>Customize Home, inspect routes &amp; cloud sync</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
                  <button type="button" class="pg-row" data-go="profile/admin-home"><span class="pg-ico pg-ico-blue"><i class="fa-solid fa-sliders"></i></span><span class="pg-grow"><b>Edit Home Page</b><small>Tools, categories, slideshow &amp; NEW labels</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
                  <button type="button" class="pg-row" data-go="profile/admin-notifications"><span class="pg-ico pg-ico-purple"><i class="fa-solid fa-bell"></i></span><span class="pg-grow"><b>Push Notifications</b><small>Compose announcements and send updates to subscribed devices</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
                  <button type="button" class="pg-row" data-go="profile/pouch"><span class="pg-ico pg-ico-purple"><i class="fa-solid fa-box-archive"></i></span><span class="pg-grow"><b>Admin File Pouch</b><small>${pouches.length} pouch${pouches.length === 1 ? "" : "es"} — store info &amp; files</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
                  <button type="button" class="pg-row" id="pg-lock-admin"><span class="pg-ico"><i class="fa-solid fa-lock"></i></span><span class="pg-grow"><b>Lock Admin Profile</b><small>Switch back to standard user view</small></span></button>
                </div>
              </section>` : `
              <section class="pg-card pg-list pg-profile-panel">
                <button type="button" class="pg-row" data-go="profile/pouch"><span class="pg-ico pg-ico-purple"><i class="fa-solid fa-box-archive"></i></span><span class="pg-grow"><b>My Pouch</b><small>Your private files, notes and saved Tree Links</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
                <button type="button" class="pg-row" onclick="openDashboardModal()"><span class="pg-ico"><i class="fa-solid fa-shield-halved"></i></span><span class="pg-grow"><b>Admin Profile Access</b><small>Unlock Admin Studio controls</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
              </section>`}
            </div>
            <section class="pg-profile-settings" id="pg-profile-settings" hidden aria-label="Profile settings">
              <div class="pg-profile-settings-head">
                <button type="button" class="pg-icon-mini" id="pg-profile-settings-back" aria-label="Back to profile"><i class="fa-solid fa-arrow-left"></i></button>
                <div><span class="pg-settings-eyebrow">SP-FLOW ACCOUNT</span><h2>Settings</h2><p>Account controls and workspace preferences.</p></div>
              </div>
              <div class="pg-profile-settings-grid" id="pg-profile-settings-grid">
                <button type="button" class="pg-profile-setting-card" data-profile-setting="advanced"><span class="pg-ico pg-ico-blue"><i class="fa-solid fa-sliders"></i></span><span><b>Advanced settings</b><small>Privacy, behaviour and app preferences</small></span><i class="fa-solid fa-chevron-right"></i></button>
                <button type="button" class="pg-profile-setting-card" data-profile-setting="storage"><span class="pg-ico pg-ico-purple"><i class="fa-solid fa-hard-drive"></i></span><span><b>Manage storage</b><small>Local space, private cloud files and Pouch</small></span><i class="fa-solid fa-chevron-right"></i></button>
                <button type="button" class="pg-profile-setting-card" data-profile-setting="account"><span class="pg-ico"><i class="fa-solid fa-user-shield"></i></span><span><b>Account details</b><small>Profile identity and sign-in status</small></span><i class="fa-solid fa-chevron-right"></i></button>
                <button type="button" class="pg-profile-setting-card" data-profile-setting="wallet"><span class="pg-ico"><i class="fa-solid fa-wallet"></i></span><span><b>Wallet</b><small>Payments and credits</small></span><i class="fa-solid fa-chevron-right"></i></button>
                <button type="button" class="pg-profile-setting-card" data-profile-setting="about"><span class="pg-ico"><i class="fa-solid fa-circle-info"></i></span><span><b>About SP-Flow</b><small>Application information and support</small></span><i class="fa-solid fa-chevron-right"></i></button>
              </div>
              <div id="pg-profile-settings-detail" class="pg-profile-settings-detail" hidden></div>
            </section>
          </div>
        </div>
      </div>`;
  },
  mount: (page, { navigate, rerender, back }) => {
    bindBack(page, back);
    const profileMain = page.querySelector("#pg-profile-main-content");
    const profileSettings = page.querySelector("#pg-profile-settings");
    const settingsToggle = page.querySelector("#pg-profile-settings-toggle");
    const settingsBack = page.querySelector("#pg-profile-settings-back");
    const settingsGrid = page.querySelector("#pg-profile-settings-grid");
    const settingsDetail = page.querySelector("#pg-profile-settings-detail");
    const showProfileSettings = (show) => {
      if (profileMain) profileMain.hidden = Boolean(show);
      if (profileSettings) profileSettings.hidden = !show;
      settingsToggle?.setAttribute("aria-expanded", show ? "true" : "false");
      if (!show && settingsDetail) {
        settingsDetail.hidden = true;
        if (settingsGrid) settingsGrid.hidden = false;
      }
    };
    settingsToggle?.addEventListener("click", () => showProfileSettings(profileSettings?.hidden !== false));
    settingsBack?.addEventListener("click", () => showProfileSettings(false));

    const settingContent = {
      advanced: {
        title: "Advanced settings",
        text: "SP-Flow keeps studio work local-first and syncs account metadata when you sign in. Private cloud files are isolated to your account. Appearance and motion preferences continue to follow the app menu and your device settings.",
      },
      storage: {
        title: "Manage storage",
        text: "Review browser storage and manage private files stored in My Pouch. Large media remains local until you choose to back it up to your private cloud storage.",
      },
      account: {
        title: "Account details",
        text: "Your display name, username and bio appear across SP-Flow. Use Edit Profile to change them. Cloud sign-in is managed in the account access section.",
      },
      wallet: {
        title: "Wallet",
        text: "Wallet and payment features are not active yet. SP-Flow is not currently storing payment methods or balances here.",
      },
      about: {
        title: "About SP-Flow",
        text: "SP-Flow is a creative workspace for discovering tools, organising projects, researching ideas and working across connected studios. The app combines local browser processing with account-backed cloud services.",
      },
    };
    settingsGrid?.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-profile-setting]");
      if (!button) return;
      const view = settingContent[button.dataset.profileSetting];
      if (!view || !settingsDetail) return;
      settingsDetail.innerHTML = `<div class="pg-profile-settings-detail-head"><button type="button" class="pg-icon-mini" data-settings-detail-back aria-label="Back to settings"><i class="fa-solid fa-arrow-left"></i></button><div><span class="pg-settings-eyebrow">SETTINGS</span><h3>${esc(view.title)}</h3></div></div><p>${esc(view.text)}</p><div class="pg-settings-detail-extra" id="pg-settings-detail-extra"></div>${button.dataset.profileSetting === "storage" ? '<button type="button" class="pg-primary-btn" data-settings-open-pouch><i class="fa-solid fa-box-archive"></i> Open My Pouch</button>' : ""}${button.dataset.profileSetting === "account" ? '<button type="button" class="pg-primary-btn" data-settings-edit-account><i class="fa-solid fa-user-pen"></i> Edit Profile</button>' : ""}`;
      settingsGrid.hidden = true;
      settingsDetail.hidden = false;
      settingsDetail.querySelector("[data-settings-detail-back]")?.addEventListener("click", () => {
        settingsDetail.hidden = true;
        settingsGrid.hidden = false;
      });
      settingsDetail.querySelector("[data-settings-open-pouch]")?.addEventListener("click", () => navigate("profile/pouch"));
      settingsDetail.querySelector("[data-settings-edit-account]")?.addEventListener("click", () => {
        showProfileSettings(false);
        if (window.innerWidth < 960) setEditorOpen(true);
        else page.querySelector("#pg-edit-name")?.focus({ preventScroll: true });
      });
      if (button.dataset.profileSetting === "storage") {
        const extra = settingsDetail.querySelector("#pg-settings-detail-extra");
        try {
          const estimate = await navigator.storage?.estimate?.();
          const used = Number(estimate?.usage || 0);
          const quota = Number(estimate?.quota || 0);
          const fmt = (value) => value >= 1024 ** 3 ? `${(value / 1024 ** 3).toFixed(2)} GB` : value >= 1024 ** 2 ? `${(value / 1024 ** 2).toFixed(1)} MB` : `${Math.round(value / 1024)} KB`;
          if (extra) extra.textContent = quota ? `This browser is using approximately ${fmt(used)} of ${fmt(quota)} available storage.` : "This browser does not expose a storage quota estimate.";
        } catch {
          if (extra) extra.textContent = "Storage estimates are unavailable in this browser.";
        }
      }
      if (button.dataset.profileSetting === "account") {
        const extra = settingsDetail.querySelector("#pg-settings-detail-extra");
        try {
          const active = await session();
          const email = String(active?.user?.email || "");
          const provider = String(active?.user?.app_metadata?.provider || active?.user?.identities?.[0]?.provider || "email");
          if (extra) extra.textContent = email
            ? `Signed in as ${email} · Provider: ${provider}.`
            : "No cloud account is currently connected. Sign in with Google or email from the Profile panel.";
        } catch {
          if (extra) extra.textContent = "Cloud account details are currently unavailable.";
        }
      }
    });

    const editor = page.querySelector("#pg-profile-editor");
    const toggleBtn = page.querySelector("#pg-toggle-edit");
    const closeBtn = page.querySelector("#pg-close-edit");
    const setEditorOpen = (open) => {
      if (!editor) return;
      editor.classList.toggle("is-open", open);
      if (toggleBtn) toggleBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open && window.innerWidth < 960) {
        editor.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      if (open) {
        page.querySelector("#pg-edit-name")?.focus({ preventScroll: true });
      }
    };
    toggleBtn?.addEventListener("click", () => {
      if (profileSettings && !profileSettings.hidden) showProfileSettings(false);
      const next = !editor?.classList.contains("is-open");
      setEditorOpen(next);
    });
    closeBtn?.addEventListener("click", () => setEditorOpen(false));

    page.querySelector("#pg-avatar-input")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try { await processAvatarFile(f); showToast("Profile icon updated across navigation"); rerender(); }
      catch (err) { showToast("Icon error: " + err.message, "error"); }
    });
    const resetAvatar = () => { updateProfile({ avatarDataUrl: "" }); showToast("Reverted to placeholder"); rerender(); };
    page.querySelector("#pg-reset-avatar")?.addEventListener("click", resetAvatar);
    page.querySelector("[data-profile-reset-trigger]")?.addEventListener("click", resetAvatar);

    const usernameInput = page.querySelector("#pg-edit-username");
    const usernamePreview = page.querySelector("#pg-username-preview");
    usernameInput?.addEventListener("input", () => {
      const clean = normalizeUsername(usernameInput.value);
      if (usernamePreview) usernamePreview.textContent = clean ? `@${clean}` : "Hidden until set";
    });
    const bioInput = page.querySelector("#pg-edit-bio");
    const bioCount = page.querySelector("#pg-bio-count");
    bioInput?.addEventListener("input", () => {
      if (bioCount) bioCount.textContent = `${bioInput.value.length}/200`;
    });

    page.querySelector("#pg-save-profile")?.addEventListener("click", () => {
      const cleanUsername = normalizeUsername(usernameInput?.value || "");
      updateProfile({
        name: page.querySelector("#pg-edit-name")?.value.trim().slice(0, 60) || "",
        username: cleanUsername,
        bio: bioInput?.value.trim().slice(0, 200) || "",
      });
      showToast("Profile saved");
      rerender();
    });

    const headPickerCard = page.querySelector("#pg-assistant-head-picker");
    const headPickerToggle = page.querySelector("#pg-head-picker-toggle");
    const headPickerMiniImg = page.querySelector("#pg-head-picker-mini-img");
    const headPickerDesc = page.querySelector("#pg-head-picker-desc");
    const activeHeadBadge = page.querySelector("#pg-head-picker-active");
    const setPickerCollapsed = (collapsed, labelText) => {
      if (!headPickerCard) return;
      headPickerCard.classList.toggle("is-collapsed", collapsed);
      try {
        if (collapsed) localStorage.setItem(ASSISTANT_PICKER_COLLAPSED_KEY, "1");
        else localStorage.removeItem(ASSISTANT_PICKER_COLLAPSED_KEY);
      } catch {}
      if (headPickerToggle) {
        headPickerToggle.textContent = collapsed ? "Change" : "Minimize";
        headPickerToggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
      }
      if (headPickerDesc) {
        const currentLabel = labelText || activeHeadBadge?.textContent?.trim() || "Alien";
        headPickerDesc.textContent = collapsed
          ? `Active: ${currentLabel} · colors & chat synced`
          : "Pick the character that pops up on the right side across desktop and mobile.";
      }
    };
    headPickerToggle?.addEventListener("click", () => {
      setPickerCollapsed(!headPickerCard?.classList.contains("is-collapsed"));
    });
    page.querySelectorAll("[data-assistant-head]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const presetId = btn.dataset.assistantHead || "";
        const preset = ASSISTANT_HEAD_PRESETS.find((item) => item.id === presetId) || ASSISTANT_HEAD_PRESETS[0];
        setAssistantAvatar(preset.id);
        page.querySelectorAll("[data-assistant-head]").forEach((other) => {
          const isMatch = other === btn;
          other.classList.toggle("is-selected", isMatch);
          other.setAttribute("aria-pressed", isMatch ? "true" : "false");
        });
        if (headPickerCard) headPickerCard.style.setProperty("--picker-accent", preset.accent);
        if (activeHeadBadge) activeHeadBadge.textContent = preset.label;
        if (headPickerMiniImg) headPickerMiniImg.src = preset.src;
        setPickerCollapsed(true, preset.label);
        showToast(`Assistant head set to ${preset.label}`);
        window.dispatchEvent(new CustomEvent("shawn:flow-notice", {
          detail: {
            message: `${preset.label} is now live! Tap this bubble anytime to chat or ask who I am.`,
            highlight: `${preset.label} is now live!`,
            subtitle: "Theme colors updated across your chat",
            chips: ["Who are you?", "New fact"],
            duration: 9000,
            isFact: true
          }
        }));
      });
    });

    const gallery = page.querySelector("#pg-profile-gallery");
    page.querySelectorAll("[data-profile-carousel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!gallery) return;
        const dir = Number(btn.dataset.profileCarousel) || 1;
        gallery.scrollBy({ left: dir * 220, behavior: "smooth" });
      });
    });
    page.querySelectorAll("[data-profile-tool]").forEach((btn) => {
      btn.addEventListener("click", () => navigate("tool", { id: btn.dataset.profileTool }, { triggerEl: btn }));
    });
    page.querySelectorAll("[data-profile-interest]").forEach((btn) => {
      btn.addEventListener("click", () => navigate("explore/interest", { id: btn.dataset.profileInterest }, { triggerEl: btn }));
    });
    page.querySelector("[data-profile-project]")?.addEventListener("click", (e) => {
      const id = e.currentTarget?.dataset.profileProject;
      if (id) navigate("room/workspace", { project: id }, { triggerEl: e.currentTarget });
    });

    page.querySelector("#pg-quick-create-pouch")?.addEventListener("click", () => navigate("profile/pouch", { create: "1" }));
    page.querySelector("#pg-lock-admin")?.addEventListener("click", async () => { setAdminLocal(false); setSupabaseAdminActive(false); await signOut(); showToast("Admin mode locked"); rerender(); });
    const memberCloudForm = page.querySelector("#pg-member-cloud-form");
    const memberGoogleWrap = page.querySelector("#pg-member-cloud-google-wrap");
    const googleSignInBtn = page.querySelector("#pg-google-signin");
    const memberCloudStatus = page.querySelector("#pg-member-cloud-status");
    const memberCloudSignOut = page.querySelector("#pg-member-cloud-signout");
    const memberCloudEmail = page.querySelector("#pg-member-cloud-email");
    const memberCloudPassword = page.querySelector("#pg-member-cloud-password");
    const syncMemberCloudState = async () => {
      if (!memberCloudForm || !memberCloudStatus) return;
      let active = null;
      try { active = await session(); } catch { /* Show the connect form if the session cannot be checked. */ }
      const connected = Boolean(active?.access_token && active?.user);
      const isGoogle = active?.user?.app_metadata?.provider === "google"
        || (active?.user?.identities || []).some((item) => item?.provider === "google");
      memberCloudStatus.textContent = connected
        ? (isGoogle
          ? "Signed in with Google. Automatic sign-in and full Flow AI are enabled."
          : "Cloud account connected. Automatic sign-in and full Flow AI are enabled.")
        : "Sign in with Google or email for automatic sign-in and full cloud AI.";
      memberCloudForm.hidden = connected;
      if (memberGoogleWrap) memberGoogleWrap.hidden = connected;
      if (memberCloudSignOut) memberCloudSignOut.hidden = !connected;
    };
    googleSignInBtn?.addEventListener("click", async () => {
      const labelEl = googleSignInBtn.querySelector("span");
      googleSignInBtn.disabled = true;
      if (labelEl) labelEl.textContent = "Redirecting to Google…";
      try {
        try { sessionStorage.setItem("sp_oauth_return_hash", window.location.hash || "#profile"); } catch { /* Optional. */ }
        await signInWithGoogle();
      } catch (error) {
        try { sessionStorage.removeItem("sp_oauth_return_hash"); } catch { /* Optional. */ }
        googleSignInBtn.disabled = false;
        if (labelEl) labelEl.textContent = "Continue with Google";
        showToast("Google sign-in unavailable: " + (error?.message || "Enable the Google provider in Supabase Auth settings."), "error");
      }
    });
    memberCloudForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = page.querySelector("#pg-member-cloud-signin");
      if (submit) submit.disabled = true;
      try {
        await signIn(memberCloudEmail.value.trim(), memberCloudPassword.value);
        memberCloudPassword.value = "";
        const activeSession = await session();
        let cloudAdmin = String(activeSession?.user?.app_metadata?.role || "").toLowerCase() === "admin";
        if (!cloudAdmin) {
          try {
            const client = await db();
            const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
            if (!error && data?.isAdmin === true) cloudAdmin = true;
          } catch { /* Non-fatal when edge function is unreachable. */ }
        }
        setSupabaseAdminActive(cloudAdmin);
        if (cloudAdmin) setAdminLocal(true);
        showToast(cloudAdmin ? "Signed in as Cloud Admin. Full Flow AI & publishing ready." : "Member account connected. Full Flow AI is ready.");
        await syncMemberCloudState();
        if (cloudAdmin) rerender();
      } catch (error) {
        showToast("Member sign-in failed: " + (error?.message || "Check your credentials."), "error");
      } finally {
        if (submit) submit.disabled = false;
      }
    });
    page.querySelector("#pg-member-cloud-signup")?.addEventListener("click", async () => {
      const email = memberCloudEmail?.value.trim();
      const password = memberCloudPassword?.value || "";
      if (!email || password.length < 6) {
        showToast("Enter a valid email and a password with at least 6 characters.", "info");
        return;
      }
      const button = page.querySelector("#pg-member-cloud-signup");
      if (button) button.disabled = true;
      try {
        const result = await signUp(email, password);
        memberCloudPassword.value = "";
        if (result?.session?.access_token) {
          showToast("Member account created and connected. Full Flow AI is ready.");
        } else {
          showToast("Account created. Check your email to confirm it, then sign in here.", "success");
        }
        await syncMemberCloudState();
      } catch (error) {
        showToast("Account creation failed: " + (error?.message || "Please try again."), "error");
      } finally {
        if (button) button.disabled = false;
      }
    });
    memberCloudSignOut?.addEventListener("click", async () => {
      try {
        setAdminLocal(false);
        setSupabaseAdminActive(false);
        await signOut();
        showToast("Cloud account signed out");
        await syncMemberCloudState();
      } catch (error) {
        showToast("Sign-out failed: " + (error?.message || "Please try again."), "error");
      }
    });
    const onProfileSync = () => {
      if (!page.isConnected) {
        window.removeEventListener("sp:profile-changed", onProfileSync);
        return;
      }
      void syncMemberCloudState();
    };
    window.addEventListener("sp:profile-changed", onProfileSync);
    void syncMemberCloudState();
  },
};

const renderAdminGate = (title) => head(title, { backBtn: true }) + `<div class="pg-card pg-empty-state"><div class="pg-empty-ico"><i class="fa-solid fa-lock"></i></div><h3>Admin Profile Required</h3><p>Sign in with your Supabase email and password to manage app pages on this device.</p><button type="button" class="pg-primary-btn sp-iri-btn" onclick="openDashboardModal()">Sign In to Admin Studio</button></div>`;

// 6. ADMIN DASHBOARD
const adminDashboardRoute = {
  parentTab: "profile",
  render: () => {
    if (!isAdminProfile()) return renderAdminGate("Admin Dashboard");
    const data = getAppData(), projects = getProjects(), pouches = getPouches();
    const pouchItems = pouches.reduce((a, p) => a + (p.items?.length || 0), 0);
    return head("Admin Dashboard", { backBtn: true, rightHtml: `<span id="pg-sb-status" class="pg-sync-badge"><i class="fa-solid fa-circle-notch fa-spin"></i> Checking</span>` }) + `
      <div class="pg-stat-grid">
        <div class="pg-card pg-stat-card"><span class="pg-stat-val">${data.tools.length}</span><small>Active Tools</small></div>
        <div class="pg-card pg-stat-card"><span class="pg-stat-val">${data.categories.length}</span><small>Categories</small></div>
        <div class="pg-card pg-stat-card"><span class="pg-stat-val">${projects.length}</span><small>Local Projects</small></div>
        <div class="pg-card pg-stat-card"><span class="pg-stat-val">${pouchItems}</span><small>Pouch Items</small></div>
      </div>
      <h2 class="pg-h2">App &amp; Content Modules</h2>
      <div class="pg-admin-cards">
        <button type="button" class="pg-card pg-admin-tile" data-go="profile/admin-home"><div class="pg-ico pg-ico-blue"><i class="fa-solid fa-wand-magic-sparkles"></i></div><strong>Edit Home &amp; Explore</strong><small>Tools, categories, interest cards, Explore sections &amp; slideshow</small></button>
        <button type="button" class="pg-card pg-admin-tile" data-admin-tab-jump="treeLinks"><div class="pg-ico pg-ico-blue"><i class="fa-solid fa-diagram-project"></i></div><strong>Manage Tree Links</strong><small>Add, edit &amp; remove free web resources (${(data.treeLinks || []).length} live)</small></button>
        <button type="button" class="pg-card pg-admin-tile" data-go="profile/admin-notifications"><div class="pg-ico pg-ico-purple"><i class="fa-solid fa-bell"></i></div><strong>Push Notifications</strong><small>Compose, categorize and broadcast updates to subscribed devices</small></button>
        <button type="button" class="pg-card pg-admin-tile" data-go="profile/pouch"><div class="pg-ico pg-ico-accent"><i class="fa-solid fa-vault"></i></div><strong>Admin File Pouch</strong><small>Create private info &amp; file pouches (${pouches.length} active)</small></button>
        <button type="button" class="pg-card pg-admin-tile" data-go="room"><div class="pg-ico pg-ico-purple"><i class="fa-solid fa-cubes"></i></div><strong>Room &amp; Projects</strong><small>Inspect suggested tool logic &amp; local workspace projects</small></button>
      </div>
      <h2 class="pg-h2">Supabase Cloud Publishing</h2>
      <section class="pg-card pg-form-card" id="pg-sb-auth-card"><div id="pg-sb-auth-body">Checking authentication status...</div></section>
      <h2 class="pg-h2" style="margin-top:18px">Registered App Routes</h2>
      <div class="pg-card pg-list" id="pg-routes-inspector"></div>`;
  },
  mount: async (page, { back, navigate, rerender }) => {
    bindBack(page, back);
    if (!isAdminProfile()) return;
    page.querySelector("[data-admin-tab-jump='treeLinks']")?.addEventListener("click", () => {
      navigate("profile/admin-home", { tab: "treeLinks" });
    });
    const statusBadge = page.querySelector("#pg-sb-status"), authBody = page.querySelector("#pg-sb-auth-body"), routesBox = page.querySelector("#pg-routes-inspector");
    const descs = { home: "Main Studio Home & Tools Carousel", explore: "Explore Hub, Categories, Interests & Custom Sections", room: "Suggested Tools & Local Projects", "room/create": "Project Builder & File Binding", "room/workspace": "Project Assets & Processing Dock", dev: "Developer Resources & Tools", "dev/flow": "Flow AI Showcase Page", "dev/tree-link": "3D Neural Blueprint of Free Web Resources", profile: "User Identity, Avatar & Admin Gate", "profile/admin": "Admin Control Center", "profile/admin-home": "Live Home, Explore & Tree Links Editor", "profile/pouch": "Admin Private File & Info Pouch" };
    const routes = [{ path: "home", desc: descs.home }, ...(window.spRouter?.getRegisteredRoutes?.() || []).map((r) => ({ path: r.name, desc: descs[r.name] || `Tab module (${r.parentTab})` }))];
    routesBox.innerHTML = routes.map((r) => `<button type="button" class="pg-row" data-go="${esc(r.path)}"><span class="pg-ico"><i class="fa-solid fa-route"></i></span><span class="pg-grow"><b>#${esc(r.path)}</b><small>${esc(r.desc)}</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>`).join("");

    const sbSess = await session();
    if (sbSess) {
      let cloudAdmin = isCloudAdminProfile(sbSess);
      if (!cloudAdmin) {
        try {
          const client = await db();
          const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
          if (!error && data?.isAdmin === true) { cloudAdmin = true; setSupabaseAdminActive(true); }
        } catch { /* Keep device-admin status if identity check cannot be reached. */ }
      }
      if (cloudAdmin) {
        statusBadge.className = "pg-sync-badge is-online"; statusBadge.innerHTML = '<i class="fa-solid fa-cloud-check"></i> Cloud Admin';
        authBody.innerHTML = `<div class="pg-sb-signed"><div><b>Signed in as ${esc(sbSess.user?.email || "Admin")}</b><small>Verified cloud admin. Edits publish globally to Supabase and Storage.</small></div><button type="button" id="pg-sb-signout" class="pg-ghost-danger">Sign Out</button></div>`;
      } else {
        statusBadge.className = "pg-sync-badge is-local"; statusBadge.innerHTML = '<i class="fa-solid fa-laptop-file"></i> Device Admin';
        authBody.innerHTML = `<div class="pg-sb-signed"><div><b>Signed in as ${esc(sbSess.user?.email || "Account")}</b><small>Admin Studio is unlocked on this device for local editing. To publish globally from this account, add it to <code>SP_FLOW_ADMIN_EMAILS</code> or set <code>app_metadata.role</code> to <code>admin</code> in Supabase.</small></div><button type="button" id="pg-sb-signout" class="pg-ghost-danger">Sign Out</button></div>`;
      }
      authBody.querySelector("#pg-sb-signout")?.addEventListener("click", async () => { setAdminLocal(false); setSupabaseAdminActive(false); await signOut(); showToast("Signed out"); rerender(); });
    } else {
      statusBadge.className = "pg-sync-badge is-local"; statusBadge.innerHTML = '<i class="fa-solid fa-laptop-file"></i> Local Mode';
      authBody.innerHTML = `<form id="pg-sb-signin-form"><p class="pg-hint">Sign in with your Supabase email &amp; password to connect your account across devices. Allowlisted admin accounts publish globally.</p><div class="pg-two-col"><input type="email" id="pg-sb-email" class="pg-input" placeholder="Supabase email" required /><input type="password" id="pg-sb-pass" class="pg-input" placeholder="Supabase password" required /></div><div class="pg-form-row-end"><button type="submit" class="pg-primary-btn">Connect Supabase Cloud</button></div></form>`;
      authBody.querySelector("#pg-sb-signin-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await signIn(authBody.querySelector("#pg-sb-email").value.trim(), authBody.querySelector("#pg-sb-pass").value);
          const nextSess = await session();
          let cloudAdmin = String(nextSess?.user?.app_metadata?.role || "").toLowerCase() === "admin";
          if (!cloudAdmin) {
            try {
              const client = await db();
              const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
              if (!error && data?.isAdmin === true) cloudAdmin = true;
            } catch { /* ignore */ }
          }
          setSupabaseAdminActive(cloudAdmin);
          setAdminLocal(true);
          showToast(cloudAdmin ? "Connected as Cloud Admin" : "Connected in Device Admin mode");
          rerender();
        }
        catch (err) { showToast("Sign-in failed: " + err.message, "error"); }
      });
    }
  },
};

// 7. EDIT HOME & EXPLORE IN PROFILE (profile/admin-home)
const adminHomeRoute = {
  parentTab: "profile",
  render: ({ params }) => {
    if (!isAdminProfile()) return renderAdminGate("Edit Home & Explore");
    const initTab = ["tools", "categories", "interests", "slideshow", "explore", "treeLinks"].includes(params?.tab) ? params.tab : "tools";
    const tabBtn = (id, label, icon) => `<button type="button" class="pg-tab${initTab === id ? " is-active" : ""}" data-ah-tab="${id}"><i class="${icon}"></i> ${label}</button>`;
    return head("Edit Home & Explore", { backBtn: true, rightHtml: `<button type="button" id="pg-ah-undo" class="pg-ghost-btn">Undo</button><button type="button" id="pg-ah-save" class="pg-pill-btn pg-accent-pill"><i class="fa-solid fa-floppy-disk"></i> Save</button>` }) + `
      <div class="pg-tabs">
        ${tabBtn("tools", "Tools", "fa-solid fa-cubes")}
        ${tabBtn("categories", "Categories", "fa-solid fa-layer-group")}
        ${tabBtn("interests", "Interests", "fa-solid fa-compass")}
        ${tabBtn("explore", "Explore", "fa-solid fa-sliders")}
        ${tabBtn("treeLinks", "Tree Links", "fa-solid fa-diagram-project")}
        ${tabBtn("slideshow", "Slideshow", "fa-solid fa-images")}
      </div>
      <div id="pg-ah-body"></div>`;
  },
  mount: (page, { params, navigate, back }) => {
    bindBack(page, back);
    if (!isAdminProfile()) return;
    let draft = normalizeAppData(structuredClone(getAppData()));
    let backup = structuredClone(draft);
    let activeTab = ["tools", "categories", "interests", "slideshow", "explore", "treeLinks"].includes(params?.tab) ? params.tab : "tools";
    let editIdx = -1;
    let toolMetaDraft = null;
    let toolPageDraft = null;
    let toolPagePanelOpen = false;
    let tlEditId = "";
    let tlFilterCat = "all";
    if (params?.editTool) {
      const preIdx = draft.tools.findIndex((t) => t.id === params.editTool);
      if (preIdx >= 0) {
        activeTab = "tools";
        editIdx = preIdx;
        toolPageDraft = normalizeToolPageConfig(draft.tools[preIdx], draft.taxonomy);
        toolPagePanelOpen = true;
      }
    }
    let intEditIdx = -1;
    let intColorMode = document.documentElement.classList.contains("hmpg-dark-mode") ? "dark" : "light";
    let expColorMode = intColorMode;

    const createBlankInterest = () => ({
      id: "",
      label: "New Interest",
      badge: "Studio",
      icon: "fa-solid fa-wand-magic-sparkles",
      image: STUDIO_IMAGE_PRESETS[0].src,
      accent: "#3b82f6",
      glow: hexToGlow("#3b82f6", 0.24),
      tagline: "Custom studio workflow & curated tools",
      categories: ["DEV"],
      toolIds: [],
      keywords: [],
      themeColors: {
        light: { accent: "#0ea5e9", glow: hexToGlow("#0ea5e9", 0.26), title: "#f5f397", text: "#1e293b", badgeBg: "#0369a1", badgeText: "#ffffff" },
        dark: { accent: "#38bdf8", glow: hexToGlow("#38bdf8", 0.24), title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#bae6fd" }
      }
    });
    let intDraft = createBlankInterest();

    loadData().then((latest) => {
      const norm = normalizeAppData(latest);
      if (JSON.stringify(norm) !== JSON.stringify(backup)) {
        draft = structuredClone(norm);
        backup = structuredClone(norm);
        renderTab();
        syncAdminSaveState();
      }
    });

    const body = page.querySelector("#pg-ah-body"), tabs = page.querySelectorAll("[data-ah-tab]");
    tabs.forEach((t) => {
      t.classList.toggle("is-active", t.dataset.ahTab === activeTab);
      t.addEventListener("click", () => {
        activeTab = t.dataset.ahTab;
        tabs.forEach((x) => x.classList.toggle("is-active", x === t));
        renderTab();
      });
    });
    const renderTab = () => (
      activeTab === "tools" ? renderTools()
      : activeTab === "categories" ? renderCats()
      : activeTab === "interests" ? renderInterests()
      : activeTab === "explore" ? renderExploreEditor()
      : activeTab === "treeLinks" ? renderTreeLinksAdmin()
      : renderSlides()
    );

    let adminSaveFrame = 0;
    const syncAdminSaveState = () => {
      const saveButton = page.querySelector("#pg-ah-save");
      if (!saveButton) return;
      const dirty = JSON.stringify(draft) !== JSON.stringify(backup);
      saveButton.classList.toggle("is-dirty", dirty);
      saveButton.setAttribute("aria-label", dirty ? "Save unsaved Home and Explore changes" : "Home and Explore changes saved");
      saveButton.setAttribute("aria-pressed", String(dirty));
    };
    const queueAdminSaveState = () => {
      if (adminSaveFrame) cancelAnimationFrame(adminSaveFrame);
      adminSaveFrame = requestAnimationFrame(() => {
        adminSaveFrame = 0;
        syncAdminSaveState();
      });
    };
    page.addEventListener("input", (event) => {
      if (event.target.closest?.("#pg-ah-body")) queueAdminSaveState();
    });
    page.addEventListener("change", (event) => {
      if (event.target.closest?.("#pg-ah-body")) queueAdminSaveState();
    });
    page.addEventListener("click", (event) => {
      if (event.target.closest?.("#pg-ah-body") && !event.target.closest?.("#pg-ah-save")) queueAdminSaveState();
    });

    function renderTools() {
      const ed = editIdx >= 0 ? draft.tools[editIdx] : null;
      if (!toolMetaDraft) {
        toolMetaDraft = ed
          ? { name: ed.name || "", pageLink: ed.pageLink || "", src: ed.src || "", acceptedFiles: ed.acceptedFiles || "", categories: [...(ed.categories || ["AUD"])] }
          : { name: "", pageLink: "", src: "", acceptedFiles: "", categories: ["AUD"] };
      }
      const selCats = new Set(toolMetaDraft.categories?.length ? toolMetaDraft.categories : ["AUD"]);
      if (ed && !toolPageDraft) toolPageDraft = normalizeToolPageConfig(ed, draft.taxonomy);
      const pgCfg = toolPageDraft || suggestToolPageConfig({
        id: ed?.id || "new-tool",
        name: toolMetaDraft.name || ed?.name || "Studio Tool",
        categories: Array.from(selCats),
        acceptedFiles: toolMetaDraft.acceptedFiles || ed?.acceptedFiles || ""
      }, draft.taxonomy);

      body.innerHTML = `
        <div class="pg-card pg-form-card">
          <h3 class="pg-h3">${ed ? `Edit Tool: ${esc(ed.name)}` : "Deploy New Tool Card"}</h3>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Tool Name</label><input id="ah-t-name" class="pg-input" value="${esc(toolMetaDraft.name)}" placeholder="e.g. Synth Lab Pro" /></div>
            <div><label class="pg-mini-label">Launch Target Route / URL</label><input id="ah-t-link" class="pg-input" value="${esc(toolMetaDraft.pageLink)}" placeholder="#room/create?tool=..." /></div>
          </div>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Tool Image (Card + Top Hero Background)</label><input id="ah-t-img" class="pg-input" value="${esc(toolMetaDraft.src)}" placeholder="/images/..." /><input type="file" id="ah-t-file" accept="image/*" class="pg-file-input-sm" /></div>
            <div><label class="pg-mini-label">Accepted File Types</label><input id="ah-t-acc" class="pg-input" value="${esc(toolMetaDraft.acceptedFiles)}" placeholder=".wav,.mp3,.mid (blank = auto)" /></div>
          </div>
          <label class="pg-mini-label">Categories (up to 3 — also guides auto-suggested showcase pages)</label>
          <div class="pg-cat-picker">${draft.taxonomy.map((t) => `<button type="button" class="pg-cat-pick-btn ${selCats.has(t.code) ? "is-selected" : ""}" data-pick-code="${esc(t.code)}"><b>${esc(t.code)}</b><span>${esc(t.label)}</span></button>`).join("")}</div>

          <details class="pg-tl-editor-panel" id="ah-tp-details" ${toolPagePanelOpen ? "open" : ""}>
            <summary style="cursor:pointer;font-weight:700;font-size:13.5px;display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span><i class="fa-solid fa-wand-magic-sparkles"></i> Showcase Page Design, Layout &amp; Animation (${esc(pgCfg.layout)} • ${esc(pgCfg.previewPreset)})</span>
              <span class="pg-muted-pill">Auto-generated for new tools</span>
            </summary>
            <div class="pg-tl-editor-head" style="margin-top:12px">
              <small class="pg-hint">Customize how this tool’s #tool page looks inside the app navigation, or click Auto-Suggest to populate everything.</small>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" id="ah-t-suggest" class="pg-pill-btn"><i class="fa-solid fa-sparkles"></i> Auto-Suggest Page</button>
                ${ed ? `<button type="button" id="ah-t-preview-open" class="pg-pill-btn pg-accent-pill"><i class="fa-solid fa-eye"></i> View Page</button>` : ""}
              </div>
            </div>
            <div class="pg-two-col">
              <div>
                <label class="pg-mini-label">Page Layout Order</label>
                <select id="ah-tp-layout" class="pg-input">
                  ${LAYOUT_VARIANTS.map((v) => `<option value="${esc(v.id)}" ${pgCfg.layout === v.id ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label class="pg-mini-label">Illustrating Animation Style</label>
                <select id="ah-tp-preset" class="pg-input">
                  ${PREVIEW_PRESETS.map((p) => `<option value="${esc(p.id)}" ${pgCfg.previewPreset === p.id ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
                </select>
              </div>
            </div>
            <div class="pg-two-col">
              <div class="pg-color-field">
                <small>Primary Accent</small>
                <input id="ah-tp-accent" type="color" class="pg-color-dot-input" value="${esc(safeHex(pgCfg.accentColor, "#8b5cf6"))}" />
              </div>
              <div class="pg-color-field">
                <small>Secondary Accent</small>
                <input id="ah-tp-sec" type="color" class="pg-color-dot-input" value="${esc(safeHex(pgCfg.secondaryColor, "#22d3ee"))}" />
              </div>
            </div>
            <label class="pg-mini-label" style="margin-top:10px">Visible Page Sections</label>
            <div class="pg-tl-sec-toggles">
              ${[
                ["heroStrip", "Hero Motion Strip"],
                ["features", "Feature Cards"],
                ["preview", "Live Illustrating Preview"],
                ["workflow", "4-Step How-To Workflow"],
                ["stats", "Key Stats Band"],
                ["finalCta", "Bottom Launch CTA"]
              ].map(([key, label]) => `
                <label class="pg-tl-toggle-chip">
                  <input type="checkbox" data-tp-sec="${key}" ${pgCfg.sections?.[key] !== false ? "checked" : ""} />
                  <span>${label}</span>
                </label>`).join("")}
            </div>
            <div class="pg-two-col">
              <div><label class="pg-mini-label">Hero Headline</label><input id="ah-tp-head" class="pg-input" value="${esc(pgCfg.headline || "")}" /></div>
              <div><label class="pg-mini-label">Primary CTA Button Text</label><input id="ah-tp-cta" class="pg-input" value="${esc(pgCfg.ctaLabel || "")}" /></div>
            </div>
            <label class="pg-mini-label" style="margin-top:6px">Hero Lede Description</label>
            <textarea id="ah-tp-lede" class="pg-input pg-textarea" rows="2">${esc(pgCfg.lede || "")}</textarea>
            <div class="pg-two-col">
              <div><label class="pg-mini-label">Preview Section Heading</label><input id="ah-tp-prev-title" class="pg-input" value="${esc(pgCfg.previewTitle || "")}" /></div>
              <div><label class="pg-mini-label">Preview Window Session Label</label><input id="ah-tp-prev-session" class="pg-input" value="${esc(pgCfg.previewSessionTitle || "")}" /></div>
            </div>
            <label class="pg-mini-label" style="margin-top:6px">Animated Preview Items / Lanes (comma-separated)</label>
            <input id="ah-tp-prev-items" class="pg-input" value="${esc((pgCfg.previewItems || []).join(", "))}" />

            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px">
              <label class="pg-mini-label" style="margin:0">Feature Cards (${pgCfg.features.length})</label>
              <button type="button" id="ah-tp-add-feat" class="pg-pill-btn"><i class="fa-solid fa-plus"></i> Add Feature</button>
            </div>
            <div id="ah-tp-feat-list">
              ${pgCfg.features.map((f, fi) => `
                <div class="pg-tl-feat-row" data-feat-idx="${fi}">
                  <select class="pg-input" data-fi-icon="${fi}">
                    ${FEATURE_ICON_KEYS.map((ic) => `<option value="${ic}" ${f.icon === ic ? "selected" : ""}>${ic}</option>`).join("")}
                  </select>
                  <input class="pg-input" data-fi-title="${fi}" value="${esc(f.title)}" placeholder="Title" />
                  <input class="pg-input" data-fi-desc="${fi}" value="${esc(f.desc)}" placeholder="Description" />
                  <input class="pg-input" data-fi-badge="${fi}" value="${esc(f.badge)}" maxlength="8" placeholder="Tag" />
                  <button type="button" class="pg-ghost-danger" data-fi-del="${fi}" aria-label="Remove feature"><i class="fa-regular fa-trash-can"></i></button>
                </div>`).join("")}
            </div>

            <label class="pg-mini-label" style="margin-top:12px">How to Use It — 4 Workflow Steps</label>
            <div class="pg-tl-step-grid">
              ${pgCfg.workflow.map((st, si) => `
                <div class="pg-tl-mini-card">
                  <small class="pg-mini-label">Step 0${si + 1}</small>
                  <input class="pg-input" data-wf-title="${si}" value="${esc(st.title)}" placeholder="Step title" />
                  <textarea class="pg-input pg-textarea" rows="2" data-wf-desc="${si}" placeholder="Step explanation">${esc(st.desc)}</textarea>
                </div>`).join("")}
            </div>

            <label class="pg-mini-label" style="margin-top:12px">Tool Highlights / Stats (4)</label>
            <div class="pg-tl-step-grid">
              ${pgCfg.stats.map((st, ki) => `
                <div class="pg-tl-mini-card">
                  <input class="pg-input" data-st-val="${ki}" value="${esc(st.value)}" placeholder="Value (e.g. 60fps)" />
                  <input class="pg-input" data-st-lbl="${ki}" value="${esc(st.label)}" placeholder="Label" />
                </div>`).join("")}
            </div>
          </details>

          <div class="pg-form-row-end" style="margin-top:14px">
            ${ed ? `<button type="button" id="ah-t-cancel" class="pg-ghost-btn">Cancel</button>` : ""}
            <button type="button" id="ah-t-save" class="pg-primary-btn"><i class="fa-solid fa-plus"></i> ${ed ? "Update Tool & Page" : "Add Tool (Auto Showcase + 30d NEW)"}</button>
          </div>
        </div>
        <h3 class="pg-h2" style="margin-top:18px">Deployed Tools (${draft.tools.length})</h3>
        <div class="pg-admin-list">${draft.tools.map((tool, i) => {
          const isNew = isToolNew(tool), days = getToolNewDaysLeft(tool);
          const tCfg = normalizeToolPageConfig(tool, draft.taxonomy);
          return `<div class="pg-card pg-admin-item"><img src="${esc(tool.src)}" alt="" class="pg-admin-thumb" onerror="this.style.display='none'" loading="lazy" decoding="async" />
            <div class="pg-admin-item-info"><div class="pg-admin-item-head"><strong>${esc(tool.name)}</strong>${isNew ? `<span class="pg-new-pill">NEW • ${days}d left</span>` : `<span class="pg-muted-pill">${tool.hideNewBadge ? "NEW dismissed" : "Standard"}</span>`}<span class="pg-muted-pill">${esc(tCfg.previewPreset)}</span></div>
              <small class="pg-mono">#tool?id=${esc(tool.id)} → ${esc(tool.pageLink || "#room/create")}</small>
              <div style="margin-top:6px">${renderToolPillsHTML(tool, draft.taxonomy)}</div></div>
            <div class="pg-admin-item-actions"><button type="button" class="pg-pill-btn" data-open-tool-page="${i}"><i class="fa-solid fa-eye"></i> Page</button><button type="button" class="pg-pill-btn" data-toggle-new="${i}">${isNew ? "Remove NEW" : "Mark NEW"}</button><button type="button" class="pg-pill-btn" data-edit-tool="${i}"><i class="fa-solid fa-pen"></i></button><button type="button" class="pg-ghost-danger" data-del-tool="${i}"><i class="fa-regular fa-trash-can"></i></button></div></div>`;
        }).join("")}</div>`;

      const syncToolMetaFromDom = () => {
        toolMetaDraft = {
          name: body.querySelector("#ah-t-name")?.value ?? toolMetaDraft.name,
          pageLink: body.querySelector("#ah-t-link")?.value ?? toolMetaDraft.pageLink,
          src: body.querySelector("#ah-t-img")?.value ?? toolMetaDraft.src,
          acceptedFiles: body.querySelector("#ah-t-acc")?.value ?? toolMetaDraft.acceptedFiles,
          categories: Array.from(selCats).slice(0, 3),
        };
      };

      const syncPageDraftFromDom = () => {
        const current = structuredClone(pgCfg);
        current.layout = body.querySelector("#ah-tp-layout")?.value || current.layout;
        current.previewPreset = body.querySelector("#ah-tp-preset")?.value || current.previewPreset;
        const presetMeta = PREVIEW_PRESETS.find((p) => p.id === current.previewPreset);
        if (presetMeta) current.heroStripType = presetMeta.heroStripType;
        current.accentColor = body.querySelector("#ah-tp-accent")?.value || current.accentColor;
        current.secondaryColor = body.querySelector("#ah-tp-sec")?.value || current.secondaryColor;
        current.headline = body.querySelector("#ah-tp-head")?.value ?? current.headline;
        current.ctaLabel = body.querySelector("#ah-tp-cta")?.value ?? current.ctaLabel;
        current.lede = body.querySelector("#ah-tp-lede")?.value ?? current.lede;
        current.previewTitle = body.querySelector("#ah-tp-prev-title")?.value ?? current.previewTitle;
        current.previewSessionTitle = body.querySelector("#ah-tp-prev-session")?.value ?? current.previewSessionTitle;
        const rawItems = body.querySelector("#ah-tp-prev-items")?.value;
        if (typeof rawItems === "string") {
          const parsed = rawItems.split(",").map((x) => x.trim()).filter(Boolean);
          if (parsed.length) current.previewItems = parsed.slice(0, 6);
        }
        current.sections = current.sections || {};
        body.querySelectorAll("[data-tp-sec]").forEach((cb) => {
          current.sections[cb.dataset.tpSec] = cb.checked;
        });
        current.features = current.features.map((f, fi) => ({
          icon: body.querySelector(`[data-fi-icon="${fi}"]`)?.value || f.icon,
          title: body.querySelector(`[data-fi-title="${fi}"]`)?.value ?? f.title,
          desc: body.querySelector(`[data-fi-desc="${fi}"]`)?.value ?? f.desc,
          badge: body.querySelector(`[data-fi-badge="${fi}"]`)?.value ?? f.badge,
        }));
        current.workflow = current.workflow.map((st, si) => ({
          title: body.querySelector(`[data-wf-title="${si}"]`)?.value ?? st.title,
          desc: body.querySelector(`[data-wf-desc="${si}"]`)?.value ?? st.desc,
        }));
        current.stats = current.stats.map((st, ki) => ({
          value: body.querySelector(`[data-st-val="${ki}"]`)?.value ?? st.value,
          label: body.querySelector(`[data-st-lbl="${ki}"]`)?.value ?? st.label,
        }));
        toolPageDraft = current;
        return current;
      };

      ["#ah-t-name", "#ah-t-link", "#ah-t-img", "#ah-t-acc"].forEach((sel) => {
        body.querySelector(sel)?.addEventListener("input", syncToolMetaFromDom);
      });
      body.querySelector("#ah-tp-details")?.addEventListener("toggle", (e) => {
        toolPagePanelOpen = e.currentTarget.open;
      });
      body.querySelector("#ah-t-suggest")?.addEventListener("click", () => {
        syncToolMetaFromDom();
        const typedName = toolMetaDraft.name.trim() || ed?.name || "Studio Tool";
        const typedAcc = toolMetaDraft.acceptedFiles.trim() || ed?.acceptedFiles || "";
        toolPageDraft = suggestToolPageConfig({
          id: ed?.id || slugify(typedName) || "studio-tool",
          name: typedName,
          categories: Array.from(selCats),
          acceptedFiles: typedAcc,
        }, draft.taxonomy);
        toolPagePanelOpen = true;
        renderTools();
        showToast(`Auto-suggested showcase page for "${typedName}"`);
      });
      body.querySelector("#ah-t-preview-open")?.addEventListener("click", () => {
        if (ed) navigate("tool", { id: ed.id });
      });
      body.querySelector("#ah-tp-add-feat")?.addEventListener("click", () => {
        syncToolMetaFromDom();
        const cur = syncPageDraftFromDom();
        cur.features.push({ icon: "sparkles", title: "New Capability", desc: "Describe what this studio tool unlocks for creators.", badge: Array.from(selCats)[0] || "PRO" });
        toolPagePanelOpen = true;
        renderTools();
      });
      body.querySelectorAll("[data-fi-del]").forEach((btn) => btn.addEventListener("click", () => {
        syncToolMetaFromDom();
        const cur = syncPageDraftFromDom();
        if (cur.features.length <= 1) return showToast("Keep at least 1 feature", "error");
        cur.features.splice(Number(btn.dataset.fiDel), 1);
        toolPagePanelOpen = true;
        renderTools();
      }));

      body.querySelectorAll("[data-pick-code]").forEach((b) => b.addEventListener("click", () => {
        const c = b.dataset.pickCode;
        if (selCats.has(c)) { if (selCats.size > 1) selCats.delete(c); }
        else { if (selCats.size >= 3) selCats.delete(selCats.values().next().value); selCats.add(c); }
        syncToolMetaFromDom();
        body.querySelectorAll("[data-pick-code]").forEach((x) => x.classList.toggle("is-selected", selCats.has(x.dataset.pickCode)));
      }));
      body.querySelector("#ah-t-file")?.addEventListener("change", async (e) => { if (e.target.files?.[0]) { body.querySelector("#ah-t-img").value = await smartUploadImage(e.target.files[0]); syncToolMetaFromDom(); syncAdminSaveState(); showToast("Image ready"); } });
      body.querySelector("#ah-t-cancel")?.addEventListener("click", () => { editIdx = -1; toolMetaDraft = null; toolPageDraft = null; toolPagePanelOpen = false; renderTools(); });
      body.querySelector("#ah-t-save")?.addEventListener("click", () => {
        syncToolMetaFromDom();
        const name = toolMetaDraft.name.trim(), src = toolMetaDraft.src.trim() || "/images/icon.jpeg";
        if (!name) return showToast("Enter a tool name", "error");
        const id = ed ? ed.id : `${slugify(name)}-${Date.now().toString(36).slice(-4)}`;
        const baseTool = {
          id,
          name,
          src,
          categories: Array.from(selCats).slice(0, 3),
          pageLink: toolMetaDraft.pageLink.trim() || `#room/create?tool=${id}`,
          acceptedFiles: toolMetaDraft.acceptedFiles.trim(),
          createdAt: ed ? ed.createdAt : Date.now(),
          hideNewBadge: ed ? ed.hideNewBadge : false,
        };
        if (ed?.registryId) baseTool.registryId = ed.registryId;

        let finalPageCfg;
        if (toolPageDraft || toolPagePanelOpen) {
          const edited = syncPageDraftFromDom();
          if (!ed && (!edited.headline || edited.headline === "Studio Tool")) edited.headline = name;
          finalPageCfg = normalizeToolPageConfig({ ...baseTool, pageConfig: edited }, draft.taxonomy);
        } else {
          finalPageCfg = suggestToolPageConfig(baseTool, draft.taxonomy);
        }
        baseTool.pageConfig = finalPageCfg;

        if (ed) {
          draft.tools[editIdx] = baseTool;
          editIdx = -1;
          toolMetaDraft = null;
          toolPageDraft = null;
          toolPagePanelOpen = false;
          showToast(`Updated "${name}" & its showcase page`);
        } else {
          draft.tools.push(baseTool);
          toolMetaDraft = null;
          toolPageDraft = null;
          toolPagePanelOpen = false;
          showToast(`Added "${name}" with suggested showcase page & 30d NEW badge`);
        }
        renderTools();
      });
      body.querySelectorAll("[data-open-tool-page]").forEach((b) => b.addEventListener("click", () => {
        const t = draft.tools[Number(b.dataset.openToolPage)];
        if (!t) return;
        const exists = (getAppData().tools || []).some((item) => item.id === t.id);
        if (!exists) return showToast("Tap Save (top right) first to publish this new tool page", "info");
        navigate("tool", { id: t.id }, { triggerEl: b });
      }));
      body.querySelectorAll("[data-toggle-new]").forEach((b) => b.addEventListener("click", () => {
        const t = draft.tools[Number(b.dataset.toggleNew)];
        if (isToolNew(t)) t.hideNewBadge = true; else { t.hideNewBadge = false; t.createdAt = Date.now(); }
        renderTools();
      }));
      body.querySelectorAll("[data-edit-tool]").forEach((b) => b.addEventListener("click", () => {
        editIdx = Number(b.dataset.editTool);
        toolMetaDraft = null;
        toolPageDraft = normalizeToolPageConfig(draft.tools[editIdx], draft.taxonomy);
        toolPagePanelOpen = true;
        renderTools();
        page.scrollTo({ top: 0, behavior: "smooth" });
      }));
      body.querySelectorAll("[data-del-tool]").forEach((b) => b.addEventListener("click", () => {
        draft.tools.splice(Number(b.dataset.delTool), 1);
        if (editIdx >= draft.tools.length) editIdx = -1;
        toolMetaDraft = null;
        toolPageDraft = null;
        renderTools();
      }));
    }

    function renderCats() {
      body.innerHTML = `
        <div class="pg-card pg-form-card">
          <h3 class="pg-h3">Add Category (Auto-syncs Filter &amp; Tool Code)</h3>
          <div class="pg-two-col"><input id="ah-c-lbl" class="pg-input" placeholder="Label (e.g. Synth)" /><input id="ah-c-code" class="pg-input" maxlength="4" placeholder="Code (e.g. SYN)" /></div>
          <div class="pg-two-col"><input id="ah-c-img" class="pg-input" placeholder="Image URL" /><input id="ah-c-col" type="color" class="pg-input pg-color-input" value="#38bdf8" /></div>
          <input type="file" id="ah-c-file" accept="image/*" class="pg-file-input-sm" />
          <div class="pg-form-row-end"><button type="button" id="ah-c-add" class="pg-primary-btn"><i class="fa-solid fa-plus"></i> Add Category</button></div>
        </div>
        <h3 class="pg-h2" style="margin-top:18px">Categories (${draft.categories.length})</h3>
        <div class="pg-admin-list">${draft.categories.map((c, i) => `<div class="pg-card pg-admin-item"><img src="${esc(c.src)}" alt="" class="pg-admin-thumb pg-round-thumb" onerror="this.style.display='none'" loading="lazy" decoding="async" /><div class="pg-admin-item-info pg-two-col"><input class="pg-input" data-cl="${i}" value="${esc(c.label)}" /><input class="pg-input" data-cc="${i}" maxlength="4" value="${esc(c.code)}" /></div><div class="pg-admin-item-actions"><label class="pg-pill-btn">Image<input type="file" accept="image/*" data-ci="${i}" hidden /></label><button type="button" class="pg-ghost-danger" data-dc="${i}"><i class="fa-regular fa-trash-can"></i></button></div></div>`).join("")}</div>`;

      body.querySelector("#ah-c-file")?.addEventListener("change", async (e) => { if (e.target.files?.[0]) { body.querySelector("#ah-c-img").value = await smartUploadImage(e.target.files[0]); syncAdminSaveState(); showToast("Image ready"); } });
      body.querySelector("#ah-c-add")?.addEventListener("click", () => {
        const label = body.querySelector("#ah-c-lbl").value.trim(), code = (body.querySelector("#ah-c-code").value.trim() || label.slice(0, 3)).toUpperCase().slice(0, 4), src = body.querySelector("#ah-c-img").value.trim() || "/images/icon.jpeg", color = body.querySelector("#ah-c-col").value || "#38bdf8";
        if (!label) return showToast("Enter label", "error");
        draft.categories.push({ id: `cat-${slugify(label)}-${Date.now().toString(36).slice(-3)}`, code, label, src, aliases: [label.toLowerCase(), code.toLowerCase()] });
        if (!draft.taxonomy.some((t) => t.code === code)) draft.taxonomy.push({ code, label, color, bg: `${color}28`, border: `${color}66`, accepts: "*", hint: `${label} project files`, aliases: [label.toLowerCase()] });
        renderCats();
      });
      body.querySelectorAll("[data-cl]").forEach((el) => el.addEventListener("change", () => (draft.categories[Number(el.dataset.cl)].label = el.value.trim())));
      body.querySelectorAll("[data-cc]").forEach((el) => el.addEventListener("change", () => (draft.categories[Number(el.dataset.cc)].code = el.value.trim().toUpperCase().slice(0, 4))));
      body.querySelectorAll("[data-ci]").forEach((el) => el.addEventListener("change", async (e) => { if (e.target.files?.[0]) { draft.categories[Number(el.dataset.ci)].src = await smartUploadImage(e.target.files[0]); syncAdminSaveState(); renderCats(); } }));
      body.querySelectorAll("[data-dc]").forEach((el) => el.addEventListener("click", () => { draft.categories.splice(Number(el.dataset.dc), 1); renderCats(); }));
    }

    function renderSlides() {
      const pinSrc = draft.pinnedImage || "/images/DESIGN _.jpg";
      body.innerHTML = `
        <div class="pg-card pg-form-card" style="margin-bottom:14px">
          <h3 class="pg-h3"><i class="fa-solid fa-thumbtack"></i> Pinned Slideshow Image</h3>
          <p class="pg-hint">Change the photo pinned at the top-right corner of the Home slideshow.</p>
          <div class="pg-admin-item" style="padding:10px 0 4px; background:transparent; border:none; box-shadow:none">
            <img id="ah-pin-preview" src="${esc(resolveAsset(pinSrc))}" alt="Pinned preview" class="pg-admin-thumb" onerror="this.src='${esc(resolveAsset('/images/icon.jpeg'))}'"  loading="lazy" decoding="async" />
            <div class="pg-admin-item-info">
              <label class="pg-mini-label">Pinned Image URL or Path</label>
              <input id="ah-pin-url" class="pg-input" value="${esc(pinSrc)}" placeholder="/images/DESIGN _.jpg or https://..." />
            </div>
            <div class="pg-admin-item-actions">
              <label class="pg-pill-btn"><i class="fa-solid fa-upload"></i> Upload<input type="file" id="ah-pin-file" accept="image/*" hidden /></label>
              <button type="button" id="ah-pin-reset" class="pg-ghost-btn">Reset</button>
            </div>
          </div>
        </div>
        <div class="pg-card pg-form-card">
          <h3 class="pg-h3">Add New Slide</h3>
          <div class="pg-two-col"><input id="ah-s-alt" class="pg-input" placeholder="Slide Title / Alt" /><input id="ah-s-url" class="pg-input" placeholder="Image URL" /></div>
          <input type="file" id="ah-s-file" accept="image/*" class="pg-file-input-sm" />
          <div class="pg-two-col"><input id="ah-s-c1h" class="pg-input" placeholder="Card 1 Heading" /><input id="ah-s-c1t" class="pg-input" placeholder="Card 1 Text" /></div>
          <div class="pg-two-col"><input id="ah-s-c2h" class="pg-input" placeholder="Card 2 Heading" /><input id="ah-s-c2t" class="pg-input" placeholder="Card 2 Text" /></div>
          <div class="pg-form-row-end"><button type="button" id="ah-s-add" class="pg-primary-btn"><i class="fa-solid fa-plus"></i> Add Slide</button></div>
        </div>
        <h3 class="pg-h2" style="margin-top:18px">Slideshow (${draft.slideshow.length})</h3>
        <div class="pg-admin-list">${draft.slideshow.map((s, i) => {
          const c1 = s.cards?.[0] || { heading: "", text: "" }, c2 = s.cards?.[1] || { heading: "", text: "" };
          return `<div class="pg-card pg-admin-item"><img src="${esc(s.src)}" alt="" class="pg-admin-thumb" onerror="this.style.display='none'" loading="lazy" decoding="async" /><div class="pg-admin-item-info"><input class="pg-input" data-sa="${i}" value="${esc(s.alt)}" placeholder="Alt text" /><div class="pg-two-col"><input class="pg-input" data-sc="${i}-0-h" value="${esc(c1.heading)}" placeholder="Card 1 Heading" /><input class="pg-input" data-sc="${i}-0-t" value="${esc(c1.text)}" placeholder="Card 1 Text" /></div><div class="pg-two-col"><input class="pg-input" data-sc="${i}-1-h" value="${esc(c2.heading)}" placeholder="Card 2 Heading" /><input class="pg-input" data-sc="${i}-1-t" value="${esc(c2.text)}" placeholder="Card 2 Text" /></div></div><div class="pg-admin-item-actions"><label class="pg-pill-btn">Image<input type="file" accept="image/*" data-si="${i}" hidden /></label><button type="button" class="pg-ghost-danger" data-ds="${i}"><i class="fa-regular fa-trash-can"></i></button></div></div>`;
        }).join("")}</div>`;

      const pinUrl = body.querySelector("#ah-pin-url"), pinPrev = body.querySelector("#ah-pin-preview");
      const setPin = (url) => {
        const clean = String(url || "").trim() || "/images/DESIGN _.jpg";
        draft.pinnedImage = clean;
        if (pinUrl) pinUrl.value = clean;
        if (pinPrev) pinPrev.src = clean;
      };
      pinUrl?.addEventListener("input", () => { draft.pinnedImage = pinUrl.value.trim(); if (pinPrev && draft.pinnedImage) pinPrev.src = draft.pinnedImage; });
      pinUrl?.addEventListener("change", () => setPin(pinUrl.value));
      body.querySelector("#ah-pin-file")?.addEventListener("change", async (e) => { if (e.target.files?.[0]) { setPin(await smartUploadImage(e.target.files[0])); syncAdminSaveState(); showToast("Pinned image ready — click Save to apply"); } });
      body.querySelector("#ah-pin-reset")?.addEventListener("click", () => { setPin("/images/DESIGN _.jpg"); showToast("Pinned image reset to default"); });

      body.querySelector("#ah-s-file")?.addEventListener("change", async (e) => { if (e.target.files?.[0]) { body.querySelector("#ah-s-url").value = await smartUploadImage(e.target.files[0]); showToast("Slide image ready"); } });
      body.querySelector("#ah-s-add")?.addEventListener("click", () => {
        const alt = body.querySelector("#ah-s-alt").value.trim() || `Slide ${draft.slideshow.length + 1}`, src = body.querySelector("#ah-s-url").value.trim() || "/images/icon.jpeg";
        const cards = [], c1h = body.querySelector("#ah-s-c1h").value.trim(), c1t = body.querySelector("#ah-s-c1t").value.trim(), c2h = body.querySelector("#ah-s-c2h").value.trim(), c2t = body.querySelector("#ah-s-c2t").value.trim();
        if (c1h || c1t) cards.push({ heading: c1h || "Featured", text: c1t }); if (c2h || c2t) cards.push({ heading: c2h || "Studio", text: c2t });
        draft.slideshow.push({ src, alt, cards }); renderSlides();
      });
      body.querySelectorAll("[data-sa]").forEach((el) => el.addEventListener("change", () => (draft.slideshow[Number(el.dataset.sa)].alt = el.value)));
      body.querySelectorAll("[data-sc]").forEach((el) => el.addEventListener("change", () => {
        const [si, ci, f] = el.dataset.sc.split("-"), s = draft.slideshow[Number(si)];
        s.cards = Array.isArray(s.cards) ? s.cards : [];
        while (s.cards.length <= Number(ci)) s.cards.push({ heading: "", text: "" });
        s.cards[Number(ci)][f === "h" ? "heading" : "text"] = el.value;
      }));
      body.querySelectorAll("[data-si]").forEach((el) => el.addEventListener("change", async (e) => { if (e.target.files?.[0]) { draft.slideshow[Number(el.dataset.si)].src = await smartUploadImage(e.target.files[0]); syncAdminSaveState(); renderSlides(); } }));
      body.querySelectorAll("[data-ds]").forEach((el) => el.addEventListener("click", () => { draft.slideshow.splice(Number(el.dataset.ds), 1); renderSlides(); }));
    }

    function renderInterests() {
      const ed = intEditIdx >= 0 ? draft.interests[intEditIdx] : null;
      const modeColors = intDraft.themeColors?.[intColorMode] || {};
      const presets = THEME_COLOR_PRESETS[intColorMode] || [];

      const renderLivePreviewHTML = () => `
        <div class="pg-int-preview-bar">
          <span class="pg-int-preview-label">Live Card Preview (${intColorMode === "dark" ? "Dark Mode" : "Light Mode"})</span>
          <div class="pg-theme-tabs">
            <button type="button" class="pg-theme-tab${intColorMode === "light" ? " is-active" : ""}" data-int-preview-mode="light"><i class="fa-solid fa-sun"></i> Light</button>
            <button type="button" class="pg-theme-tab${intColorMode === "dark" ? " is-active" : ""}" data-int-preview-mode="dark"><i class="fa-solid fa-moon"></i> Dark</button>
          </div>
        </div>
        <div class="pg-int-preview-card-wrap">${renderInterestCardHTML(intDraft, draft.tools)}</div>
      `;

      const renderToolsSuggestHTML = () => {
        const { recommended, others } = suggestToolsForInterest(intDraft, draft.tools);
        const assignedSet = new Set(intDraft.toolIds || []);
        const assignedTools = (intDraft.toolIds || []).map((id) => draft.tools.find((t) => t.id === id)).filter(Boolean);
        return `
          <div class="pg-tool-suggest-head">
            <b style="font-size:13.5px">Tools (${assignedTools.length})</b>
            <button type="button" class="pg-pill-btn" id="ah-int-autopick"><i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Pick</button>
          </div>
          <div class="pg-tool-suggest-row" style="margin-bottom:8px">
            ${assignedTools.length ? assignedTools.map((t, idx) => `
              <span class="pg-suggest-chip is-assigned">
                <img src="${esc(t.src)}" alt="" onerror="this.style.display='none'"  loading="lazy" decoding="async" />
                <span>${esc(t.name)}</span>
                ${idx > 0 ? `<button type="button" class="pg-icon-mini" style="width:18px;height:18px;border:none;background:rgba(255,255,255,0.2);color:#fff" data-int-tool-mv="${idx}:-1" title="Move left"><i class="fa-solid fa-chevron-left"></i></button>` : ""}
                <button type="button" class="pg-icon-mini" style="width:18px;height:18px;border:none;background:rgba(255,255,255,0.2);color:#fff" data-int-tool-rm="${esc(t.id)}" title="Remove"><i class="fa-solid fa-xmark"></i></button>
              </span>`).join("") : `<span class="pg-hint">Pick suggested tools below — first 3 show on the card.</span>`}
          </div>
          <label class="pg-mini-label" style="margin-top:4px">${recommended.length ? "Suggested" : "Available Tools"}</label>
          <div class="pg-tool-suggest-row" style="margin-top:6px">
            ${(recommended.length ? recommended : others.slice(0, 6)).map(({ tool, reason }) => `
              <button type="button" class="pg-suggest-chip${assignedSet.has(tool.id) ? " is-assigned" : ""}" data-int-tool-toggle="${esc(tool.id)}">
                <img src="${esc(tool.src)}" alt="" onerror="this.style.display='none'"  loading="lazy" decoding="async" />
                <span>${esc(tool.name)}</span>
                ${recommended.length ? `<span class="pg-suggest-badge">${esc(reason)}</span>` : ""}
              </button>`).join("")}
          </div>
          ${recommended.length && others.length ? `
            <label class="pg-mini-label" style="margin-top:8px">More Tools</label>
            <div class="pg-tool-suggest-row" style="margin-top:6px">
              ${others.map(({ tool }) => `
                <button type="button" class="pg-suggest-chip${assignedSet.has(tool.id) ? " is-assigned" : ""}" data-int-tool-toggle="${esc(tool.id)}">
                  <img src="${esc(tool.src)}" alt="" onerror="this.style.display='none'"  loading="lazy" decoding="async" />
                  <span>${esc(tool.name)}</span>
                </button>`).join("")}
            </div>` : ""}
        `;
      };

      const renderColorPanelHTML = () => {
        const mc = intDraft.themeColors?.[intColorMode] || {};
        const curPresets = THEME_COLOR_PRESETS[intColorMode] || [];
        return `
          <div class="pg-tool-suggest-head">
            <b style="font-size:13.5px">Theme Colors</b>
            <div class="pg-theme-tabs">
              <button type="button" class="pg-theme-tab${intColorMode === "light" ? " is-active" : ""}" data-int-cmode="light"><i class="fa-solid fa-sun"></i> Light</button>
              <button type="button" class="pg-theme-tab${intColorMode === "dark" ? " is-active" : ""}" data-int-cmode="dark"><i class="fa-solid fa-moon"></i> Dark</button>
            </div>
          </div>
          <div class="pg-swatch-row">
            ${curPresets.map((p) => `
              <button type="button" class="pg-swatch-btn${safeHex(mc.accent, "") === safeHex(p.accent, "") ? " is-active" : ""}" data-int-preset="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}">
                <span class="pg-swatch-dot" style="background:${esc(p.accent)}"></span>
              </button>`).join("")}
          </div>
          <div class="pg-color-grid">
            <label class="pg-color-field"><small>Accent</small><input type="color" class="pg-color-dot-input" data-int-color="accent" value="${safeHex(mc.accent, intDraft.accent || "#3b82f6")}" /></label>
            <label class="pg-color-field"><small>Title</small><input type="color" class="pg-color-dot-input" data-int-color="title" value="${safeHex(mc.title, "#f5f397")}" /></label>
            <label class="pg-color-field"><small>Text</small><input type="color" class="pg-color-dot-input" data-int-color="text" value="${safeHex(mc.text, intColorMode === "dark" ? "#cbd5e1" : "#334155")}" /></label>
            <label class="pg-color-field"><small>Badge</small><input type="color" class="pg-color-dot-input" data-int-color="badgeBg" value="${safeHex(mc.badgeBg, mc.accent || "#2563eb")}" /></label>
            <label class="pg-color-field"><small>Badge Text</small><input type="color" class="pg-color-dot-input" data-int-color="badgeText" value="${safeHex(mc.badgeText, "#ffffff")}" /></label>
          </div>
          <div class="pg-row-actions" style="margin-top:10px;flex-wrap:wrap">
            <button type="button" class="pg-pill-btn" id="ah-int-copy-mode"><i class="fa-regular fa-copy"></i> Copy to ${intColorMode === "light" ? "Dark" : "Light"}</button>
            <button type="button" class="pg-ghost-btn" id="ah-int-reset-mode">Reset</button>
          </div>
        `;
      };

      const selCats = new Set((intDraft.categories || []).map((c) => String(c).toUpperCase()));
      body.innerHTML = `
        <div id="ah-int-live-preview" class="pg-int-preview-stage is-preview-${intColorMode}">
          ${renderLivePreviewHTML()}
        </div>
        <div class="pg-card pg-form-card">
          <div class="pg-sec-builder-head">
            <h3 class="pg-h3" style="margin:0">${ed ? `Edit: ${esc(ed.label)}` : "New Interest Card"}</h3>
            ${ed ? `<button type="button" id="ah-int-new-mode" class="pg-pill-btn"><i class="fa-solid fa-plus"></i> New</button>` : ""}
          </div>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Title</label><input id="ah-int-label" class="pg-input" value="${esc(intDraft.label || "")}" placeholder="e.g. Social Media" /></div>
            <div><label class="pg-mini-label">Badge</label><input id="ah-int-badge" class="pg-input" value="${esc(intDraft.badge || "")}" placeholder="e.g. Social, Code, Audio" /></div>
          </div>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Description</label><input id="ah-int-tagline" class="pg-input" value="${esc(intDraft.tagline || "")}" placeholder="Short summary shown on the card" /></div>
            <div><label class="pg-mini-label">Keywords</label><input id="ah-int-kw" class="pg-input" value="${esc((intDraft.keywords || []).join(", "))}" placeholder="reels, creator, motion" /></div>
          </div>
          <div class="pg-two-col">
            <div>
              <label class="pg-mini-label">Card Image</label>
              <div class="pg-input-row">
                <input id="ah-int-img" class="pg-input" value="${esc(intDraft.image || "")}" placeholder="/images/..." />
                <label class="pg-pill-btn"><i class="fa-solid fa-upload"></i> Upload<input type="file" id="ah-int-file" accept="image/*" hidden /></label>
              </div>
              <div class="pg-img-gallery" id="ah-int-img-gallery">
                ${STUDIO_IMAGE_PRESETS.map((img) => `<button type="button" class="pg-img-pick${resolveAsset(intDraft.image) === resolveAsset(img.src) ? " is-selected" : ""}" data-int-img-pick="${esc(img.src)}" title="${esc(img.label)}"><img src="${esc(resolveAsset(img.src))}" alt="${esc(img.label)}"  loading="lazy" decoding="async" /></button>`).join("")}
              </div>
            </div>
            <div>
              <label class="pg-mini-label">Font Awesome Code (class or &lt;i&gt; tag + animations)</label>
              <div class="pg-input-row">
                <span class="pg-fa-live-badge" id="ah-int-icon-preview" title="Live icon preview">${renderFontAwesomeIconHTML(intDraft.icon)}</span>
                <input id="ah-int-icon" class="pg-input" value="${esc(intDraft.icon || "fa-solid fa-compass")}" placeholder='&lt;i class="fa-solid fa-rocket fa-bounce"&gt;&lt;/i&gt;' />
              </div>
              <div class="pg-icon-grid" id="ah-int-icon-grid">
                ${INTEREST_ICON_PRESETS.map((ic) => `<button type="button" class="pg-icon-pick${intDraft.icon === ic ? " is-selected" : ""}" data-int-icon-pick="${esc(ic)}" title="${esc(ic)}"><i class="${esc(ic)}"></i></button>`).join("")}
              </div>
            </div>
          </div>
          <label class="pg-mini-label">Categories</label>
          <div class="pg-cat-picker" id="ah-int-cat-picker">
            ${draft.taxonomy.map((t) => `<button type="button" class="pg-cat-pick-btn${selCats.has(t.code) ? " is-selected" : ""}" data-int-cat="${esc(t.code)}"><b>${esc(t.code)}</b><span>${esc(t.label)}</span></button>`).join("")}
          </div>
          <div class="pg-tool-suggest-box" id="ah-int-tools-panel">${renderToolsSuggestHTML()}</div>
          <div class="pg-tool-suggest-box" id="ah-int-colors-panel">${renderColorPanelHTML()}</div>
          <div class="pg-form-row-end">
            ${ed ? `<button type="button" id="ah-int-cancel" class="pg-ghost-btn">Cancel Edit</button>` : ""}
            <button type="button" id="ah-int-save" class="pg-primary-btn"><i class="fa-solid fa-${ed ? "check" : "plus"}"></i> ${ed ? "Update Interest Card" : "Create Interest Card"}</button>
          </div>
        </div>
        <div class="pg-sec-head" style="margin-top:20px">
          <h3 class="pg-h2" style="margin:0">Interest Cards (${draft.interests.length})</h3>
          <button type="button" id="ah-int-restore" class="pg-ghost-btn"><i class="fa-solid fa-rotate-left"></i> Restore Defaults</button>
        </div>
        <div class="pg-admin-list">
          ${draft.interests.map((item, i) => `
            <div class="pg-card pg-admin-item${i === intEditIdx ? " is-selected" : ""}">
              <img src="${esc(item.image)}" alt="" class="pg-admin-thumb" onerror="this.style.display='none'"  loading="lazy" decoding="async" />
              <div class="pg-admin-item-info">
                <div class="pg-admin-item-head">
                  <span class="pg-swatch-dot" style="background:${esc(item.themeColors?.[intColorMode]?.accent || item.accent || "#3b82f6")}"></span>
                  <strong>${esc(item.label)}</strong>
                  <span class="pg-muted-pill">${esc(item.badge || "Interest")}</span>
                  <span class="pg-muted-pill">${getToolsForInterest(item, draft.tools).length} tools</span>
                </div>
                <small class="pg-hint">${esc(item.tagline || "")}</small>
              </div>
              <div class="pg-admin-item-actions">
                ${i > 0 ? `<button type="button" class="pg-icon-mini" data-int-mv="${i}:-1" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>` : ""}
                ${i < draft.interests.length - 1 ? `<button type="button" class="pg-icon-mini" data-int-mv="${i}:1" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>` : ""}
                <button type="button" class="pg-pill-btn" data-int-dup="${i}" title="Duplicate"><i class="fa-regular fa-copy"></i></button>
                <button type="button" class="pg-pill-btn" data-int-edit="${i}"><i class="fa-solid fa-pen"></i> Edit</button>
                <button type="button" class="pg-ghost-danger" data-int-del="${i}" title="Delete"><i class="fa-regular fa-trash-can"></i></button>
              </div>
            </div>`).join("")}
        </div>
      `;

      const refreshPreview = () => {
        const stage = body.querySelector("#ah-int-live-preview");
        if (!stage) return;
        stage.className = `pg-int-preview-stage is-preview-${intColorMode}`;
        stage.innerHTML = renderLivePreviewHTML();
        bindPreviewToggle();
      };
      const bindPreviewToggle = () => {
        body.querySelectorAll("[data-int-preview-mode]").forEach((btn) => btn.addEventListener("click", () => {
          intColorMode = btn.dataset.intPreviewMode;
          refreshPreview();
          refreshColorPanel();
        }));
      };
      const refreshToolsPanel = () => {
        const panel = body.querySelector("#ah-int-tools-panel");
        if (!panel) return;
        panel.innerHTML = renderToolsSuggestHTML();
        bindToolsPanel();
      };
      const refreshColorPanel = () => {
        const panel = body.querySelector("#ah-int-colors-panel");
        if (!panel) return;
        panel.innerHTML = renderColorPanelHTML();
        bindColorPanel();
      };

      const bindToolsPanel = () => {
        body.querySelector("#ah-int-autopick")?.addEventListener("click", () => {
          const { recommended } = suggestToolsForInterest(intDraft, draft.tools);
          const picked = (recommended.length ? recommended : draft.tools.map((tool) => ({ tool }))).slice(0, 3).map((x) => x.tool.id);
          intDraft.toolIds = picked;
          refreshToolsPanel();
          refreshPreview();
          showToast(picked.length ? `Picked ${picked.length} suitable tool(s)` : "No tools available");
        });
        body.querySelectorAll("[data-int-tool-toggle]").forEach((btn) => btn.addEventListener("click", () => {
          const tid = btn.dataset.intToolToggle;
          const list = Array.isArray(intDraft.toolIds) ? [...intDraft.toolIds] : [];
          const idx = list.indexOf(tid);
          if (idx >= 0) list.splice(idx, 1); else list.push(tid);
          intDraft.toolIds = list;
          refreshToolsPanel();
          refreshPreview();
        }));
        body.querySelectorAll("[data-int-tool-rm]").forEach((btn) => btn.addEventListener("click", () => {
          intDraft.toolIds = (intDraft.toolIds || []).filter((id) => id !== btn.dataset.intToolRm);
          refreshToolsPanel();
          refreshPreview();
        }));
        body.querySelectorAll("[data-int-tool-mv]").forEach((btn) => btn.addEventListener("click", () => {
          const [idxStr, dirStr] = btn.dataset.intToolMv.split(":");
          const i = Number(idxStr), j = i + Number(dirStr);
          const arr = [...(intDraft.toolIds || [])];
          if (j >= 0 && j < arr.length) { [arr[i], arr[j]] = [arr[j], arr[i]]; intDraft.toolIds = arr; refreshToolsPanel(); refreshPreview(); }
        }));
      };

      const bindColorPanel = () => {
        body.querySelectorAll("[data-int-cmode]").forEach((btn) => btn.addEventListener("click", () => {
          intColorMode = btn.dataset.intCmode;
          refreshColorPanel();
          refreshPreview();
        }));
        body.querySelectorAll("[data-int-preset]").forEach((btn) => btn.addEventListener("click", () => {
          const p = (THEME_COLOR_PRESETS[intColorMode] || []).find((x) => x.id === btn.dataset.intPreset);
          if (!p) return;
          intDraft.themeColors = intDraft.themeColors || { light: {}, dark: {} };
          intDraft.themeColors[intColorMode] = {
            accent: p.accent,
            glow: hexToGlow(p.accent, intColorMode === "dark" ? 0.24 : 0.26),
            title: p.title,
            text: p.text,
            badgeBg: p.badgeBg,
            badgeText: p.badgeText
          };
          if (intColorMode === "light") { intDraft.accent = p.accent; intDraft.glow = hexToGlow(p.accent, 0.24); }
          refreshColorPanel();
          refreshPreview();
        }));
        body.querySelectorAll("[data-int-color]").forEach((inp) => inp.addEventListener("input", () => {
          const key = inp.dataset.intColor;
          intDraft.themeColors = intDraft.themeColors || { light: {}, dark: {} };
          intDraft.themeColors[intColorMode] = intDraft.themeColors[intColorMode] || {};
          intDraft.themeColors[intColorMode][key] = inp.value;
          if (key === "accent") {
            intDraft.themeColors[intColorMode].glow = hexToGlow(inp.value, intColorMode === "dark" ? 0.24 : 0.26);
            intDraft.accent = inp.value;
            intDraft.glow = hexToGlow(inp.value, 0.24);
          }
          refreshPreview();
        }));
        body.querySelector("#ah-int-copy-mode")?.addEventListener("click", () => {
          const other = intColorMode === "light" ? "dark" : "light";
          intDraft.themeColors[other] = structuredClone(intDraft.themeColors[intColorMode] || {});
          showToast(`Copied ${intColorMode} colors to ${other} mode`);
        });
        body.querySelector("#ah-int-reset-mode")?.addEventListener("click", () => {
          const defAcc = intDraft.accent || "#3b82f6";
          intDraft.themeColors[intColorMode] = {
            accent: defAcc,
            glow: hexToGlow(defAcc, intColorMode === "dark" ? 0.24 : 0.26),
            title: "#f5f397",
            text: "",
            badgeBg: "",
            badgeText: ""
          };
          refreshColorPanel();
          refreshPreview();
        });
      };

      bindPreviewToggle();
      bindToolsPanel();
      bindColorPanel();

      body.querySelector("#ah-int-label")?.addEventListener("input", (e) => { intDraft.label = e.target.value; refreshPreview(); refreshToolsPanel(); });
      body.querySelector("#ah-int-badge")?.addEventListener("input", (e) => { intDraft.badge = e.target.value; refreshPreview(); });
      body.querySelector("#ah-int-tagline")?.addEventListener("input", (e) => { intDraft.tagline = e.target.value; refreshPreview(); refreshToolsPanel(); });
      body.querySelector("#ah-int-kw")?.addEventListener("input", (e) => {
        intDraft.keywords = e.target.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
        refreshToolsPanel();
      });
      body.querySelector("#ah-int-img")?.addEventListener("input", (e) => {
        intDraft.image = e.target.value.trim();
        refreshPreview();
      });
      body.querySelector("#ah-int-file")?.addEventListener("change", async (e) => {
        if (e.target.files?.[0]) {
          const url = await smartUploadImage(e.target.files[0]);
          intDraft.image = url;
          body.querySelector("#ah-int-img").value = url;
          refreshPreview();
          showToast("Card image ready");
        }
      });
      const syncIconPreview = () => {
        const box = body.querySelector("#ah-int-icon-preview");
        if (box) box.innerHTML = renderFontAwesomeIconHTML(intDraft.icon);
      };
      body.querySelector("#ah-int-icon")?.addEventListener("input", (e) => {
        intDraft.icon = e.target.value.trim() || "fa-solid fa-compass";
        syncIconPreview();
        refreshPreview();
      });
      body.querySelectorAll("[data-int-icon-pick]").forEach((btn) => btn.addEventListener("click", () => {
        intDraft.icon = btn.dataset.intIconPick;
        body.querySelector("#ah-int-icon").value = intDraft.icon;
        body.querySelectorAll("[data-int-icon-pick]").forEach((x) => x.classList.toggle("is-selected", x === btn));
        syncIconPreview();
        refreshPreview();
      }));
      body.querySelectorAll("[data-int-img-pick]").forEach((btn) => btn.addEventListener("click", () => {
        intDraft.image = btn.dataset.intImgPick;
        body.querySelector("#ah-int-img").value = intDraft.image;
        body.querySelectorAll("[data-int-img-pick]").forEach((x) => x.classList.toggle("is-selected", x === btn));
        refreshPreview();
      }));
      body.querySelectorAll("[data-int-cat]").forEach((btn) => btn.addEventListener("click", () => {
        const c = btn.dataset.intCat;
        if (selCats.has(c)) selCats.delete(c); else selCats.add(c);
        intDraft.categories = Array.from(selCats);
        btn.classList.toggle("is-selected", selCats.has(c));
        refreshToolsPanel();
        refreshPreview();
      }));
      body.querySelector("#ah-int-new-mode")?.addEventListener("click", () => {
        intEditIdx = -1;
        intDraft = createBlankInterest();
        renderInterests();
      });
      body.querySelector("#ah-int-cancel")?.addEventListener("click", () => {
        intEditIdx = -1;
        intDraft = createBlankInterest();
        renderInterests();
      });
      body.querySelector("#ah-int-save")?.addEventListener("click", () => {
        const label = String(intDraft.label || "").trim();
        if (!label) return showToast("Enter a title for this interest card", "error");
        const normItem = normalizeAppData({
          ...draft,
          interests: [{
            ...intDraft,
            id: ed ? ed.id : `${slugify(label)}-${Date.now().toString(36).slice(-4)}`,
            label,
            badge: String(intDraft.badge || "Explore").trim(),
            tagline: String(intDraft.tagline || `${label} tools and workflows`).trim(),
            image: intDraft.image || STUDIO_IMAGE_PRESETS[0].src
          }]
        }).interests[0];
        if (ed) {
          draft.interests[intEditIdx] = normItem;
          showToast(`Updated "${label}"`);
        } else {
          draft.interests.push(normItem);
          intEditIdx = draft.interests.length - 1;
          showToast(`Created "${label}" — click Save at top to publish`);
        }
        intDraft = structuredClone(normItem);
        renderInterests();
      });
      body.querySelector("#ah-int-restore")?.addEventListener("click", () => {
        draft.interests = normalizeAppData(defaultData).interests;
        intEditIdx = -1;
        intDraft = createBlankInterest();
        renderInterests();
        showToast("Restored default Interest cards");
      });
      body.querySelectorAll("[data-int-edit]").forEach((btn) => btn.addEventListener("click", () => {
        intEditIdx = Number(btn.dataset.intEdit);
        intDraft = structuredClone(draft.interests[intEditIdx]);
        renderInterests();
        page.scrollTo({ top: 0, behavior: "smooth" });
      }));
      body.querySelectorAll("[data-int-dup]").forEach((btn) => btn.addEventListener("click", () => {
        const srcItem = structuredClone(draft.interests[Number(btn.dataset.intDup)]);
        srcItem.id = `${slugify(srcItem.label)}-copy-${Date.now().toString(36).slice(-3)}`;
        srcItem.label = `${srcItem.label} Copy`;
        draft.interests.push(srcItem);
        intEditIdx = draft.interests.length - 1;
        intDraft = structuredClone(srcItem);
        renderInterests();
        showToast("Duplicated Interest card");
      }));
      body.querySelectorAll("[data-int-mv]").forEach((btn) => btn.addEventListener("click", () => {
        const [iStr, dStr] = btn.dataset.intMv.split(":");
        const i = Number(iStr), j = i + Number(dStr);
        if (j >= 0 && j < draft.interests.length) {
          [draft.interests[i], draft.interests[j]] = [draft.interests[j], draft.interests[i]];
          if (intEditIdx === i) intEditIdx = j;
          else if (intEditIdx === j) intEditIdx = i;
          renderInterests();
        }
      }));
      body.querySelectorAll("[data-int-del]").forEach((btn) => btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.intDel);
        draft.interests.splice(idx, 1);
        if (intEditIdx === idx) { intEditIdx = -1; intDraft = createBlankInterest(); }
        else if (intEditIdx > idx) intEditIdx -= 1;
        renderInterests();
        showToast("Interest removed");
      }));
    }

    function renderExploreEditor() {
      const cfg = draft.exploreConfig || structuredClone(DEFAULT_EXPLORE_CONFIG);
      draft.exploreConfig = cfg;
      cfg.sectionsBelow = Array.isArray(cfg.sectionsBelow) ? cfg.sectionsBelow : [];

      const createSection = (type) => {
        const id = `sec-${type}-${Date.now().toString(36).slice(-4)}`;
        const baseColors = {
          light: { accent: "#2563eb", surface: "", title: "#0f172a", text: "#475569" },
          dark: { accent: "#60a5fa", surface: "", title: "#f8fafc", text: "#94a3b8" }
        };
        if (type === "tools") return { id, type, visible: true, title: "Featured Studio Tools", subtitle: "Quick-launch tools right from Explore", categoryCode: "ALL", toolIds: [], layout: "grid", image: "", ctaLabel: "", ctaLink: "", items: [], themeColors: baseColors };
        if (type === "spotlight") return { id, type, visible: true, title: "Studio Spotlight", subtitle: "Drop audio stems, 3D meshes, or design kits into a new Room project.", categoryCode: "ALL", toolIds: [], layout: "grid", image: "/images/DESIGN _.jpg", ctaLabel: "Launch Room", ctaLink: "#room/create", items: [], themeColors: baseColors };
        if (type === "resources") return {
          id, type, visible: true, title: "Quick Workflows", subtitle: "Jump directly to your studio hubs", categoryCode: "ALL", toolIds: [], layout: "grid", image: "", ctaLabel: "", ctaLink: "",
          items: [
            { label: "New Project", desc: "Bind files & tools in Room", icon: "fa-solid fa-plus", link: "#room/create" },
            { label: "Saved Picks", desc: "Your bookmarked studio items", icon: "fa-regular fa-bookmark", link: "#explore/saved" },
            { label: "Dev Bench", desc: "Scripts & technical utilities", icon: "fa-solid fa-code", link: "#dev" }
          ],
          themeColors: baseColors
        };
        return { id, type: "saved", visible: true, title: "Your Saved Picks", subtitle: "Tools you bookmarked across Explore & Home", categoryCode: "ALL", toolIds: [], layout: "row", image: "", ctaLabel: "View All Saved", ctaLink: "#explore/saved", items: [], themeColors: baseColors };
      };

      const secTypeLabel = { tools: "Tools Showcase", spotlight: "Spotlight Banner", resources: "Quick Links Grid", saved: "Saved Picks Shelf" };

      body.innerHTML = `
        <div class="pg-card pg-form-card">
          <div class="pg-sec-builder-head">
            <h3 class="pg-h3" style="margin:0"><i class="fa-solid fa-sliders"></i> Explore Page Layout &amp; Core Sections</h3>
            <div class="pg-theme-tabs">
              <button type="button" class="pg-theme-tab${expColorMode === "light" ? " is-active" : ""}" data-exp-cmode="light"><i class="fa-solid fa-sun"></i> Light Colors</button>
              <button type="button" class="pg-theme-tab${expColorMode === "dark" ? " is-active" : ""}" data-exp-cmode="dark"><i class="fa-solid fa-moon"></i> Dark Colors</button>
            </div>
          </div>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Hero Title</label><input id="ah-exp-hero" class="pg-input" value="${esc(cfg.heroTitle)}" placeholder="Explore" /></div>
            <div>
              <label class="pg-mini-label">Main Sections Order</label>
              <select id="ah-exp-order" class="pg-input">
                <option value="categories-first"${cfg.sectionOrder !== "interests-first" ? " selected" : ""}>Categories First → Interests</option>
                <option value="interests-first"${cfg.sectionOrder === "interests-first" ? " selected" : ""}>Interests First → Categories</option>
              </select>
            </div>
          </div>
          <div class="pg-two-col" style="margin-top:8px">
            <div class="pg-tool-suggest-box">
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;cursor:pointer">
                <input type="checkbox" id="ah-exp-show-cats" ${cfg.showCategories ? "checked" : ""} /> Show Categories Section
              </label>
              <input id="ah-exp-cats-title" class="pg-input" value="${esc(cfg.categoriesTitle)}" placeholder="Categories Heading" />
              <input id="ah-exp-cats-hint" class="pg-input" value="${esc(cfg.categoriesHint)}" placeholder="Hint text (e.g. Filter Interests)" />
            </div>
            <div class="pg-tool-suggest-box">
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;cursor:pointer">
                <input type="checkbox" id="ah-exp-show-ints" ${cfg.showInterests ? "checked" : ""} /> Show Interests Carousel
              </label>
              <input id="ah-exp-ints-title" class="pg-input" value="${esc(cfg.interestsTitle)}" placeholder="Interests Heading" />
              <input id="ah-exp-ints-hint" class="pg-input" value="${esc(cfg.interestsHint)}" placeholder="Hint text (e.g. Swipe or use arrows)" />
            </div>
          </div>
        </div>

        <div class="pg-card pg-form-card" style="margin-top:14px">
          <h3 class="pg-h3" style="margin:0"><i class="fa-solid fa-layer-group"></i> Add Section Below Explore</h3>
          <p class="pg-hint">Append modular sections underneath Categories &amp; Interests — reorder, theme for Light/Dark mode, or toggle anytime.</p>
          <div class="pg-add-sec-grid">
            <button type="button" class="pg-pill-btn" data-add-sec="tools"><i class="fa-solid fa-cubes"></i> + Tools Showcase</button>
            <button type="button" class="pg-pill-btn" data-add-sec="spotlight"><i class="fa-solid fa-star"></i> + Spotlight Banner</button>
            <button type="button" class="pg-pill-btn" data-add-sec="resources"><i class="fa-solid fa-grip"></i> + Quick Links</button>
            <button type="button" class="pg-pill-btn" data-add-sec="saved"><i class="fa-regular fa-bookmark"></i> + Saved Picks</button>
          </div>
        </div>

        <h3 class="pg-h2" style="margin-top:18px">Sections Below (${cfg.sectionsBelow.length})</h3>
        ${cfg.sectionsBelow.length ? cfg.sectionsBelow.map((sec, si) => {
          const sc = sec.themeColors?.[expColorMode] || {};
          const pickedToolSet = new Set(sec.toolIds || []);
          return `
            <div class="pg-card pg-sec-builder-card">
              <div class="pg-sec-builder-head">
                <div class="pg-admin-item-head">
                  <span class="pg-chip">${esc(secTypeLabel[sec.type] || sec.type)}</span>
                  <strong>${esc(sec.title || "Untitled Section")}</strong>
                </div>
                <div class="pg-admin-item-actions">
                  <button type="button" class="pg-pill-btn" data-sec-vis="${si}">${sec.visible ? '<i class="fa-regular fa-eye"></i> Visible' : '<i class="fa-regular fa-eye-slash"></i> Hidden'}</button>
                  ${si > 0 ? `<button type="button" class="pg-icon-mini" data-sec-mv="${si}:-1" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>` : ""}
                  ${si < cfg.sectionsBelow.length - 1 ? `<button type="button" class="pg-icon-mini" data-sec-mv="${si}:1" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>` : ""}
                  <button type="button" class="pg-ghost-danger" data-sec-del="${si}" title="Delete section"><i class="fa-regular fa-trash-can"></i></button>
                </div>
              </div>
              <div class="pg-two-col">
                <div><label class="pg-mini-label">Section Heading</label><input class="pg-input" data-sec-f="${si}:title" value="${esc(sec.title)}" /></div>
                <div><label class="pg-mini-label">Subtitle / Description</label><input class="pg-input" data-sec-f="${si}:subtitle" value="${esc(sec.subtitle)}" /></div>
              </div>
              ${sec.type === "tools" ? `
                <div class="pg-two-col" style="margin-top:6px">
                  <div>
                    <label class="pg-mini-label">Tools Filter</label>
                    <select class="pg-input" data-sec-f="${si}:categoryCode">
                      <option value="ALL"${sec.categoryCode === "ALL" ? " selected" : ""}>All Tools</option>
                      <option value="PICKED"${sec.categoryCode === "PICKED" ? " selected" : ""}>Picked Tools Below</option>
                      ${draft.taxonomy.map((t) => `<option value="${esc(t.code)}"${sec.categoryCode === t.code ? " selected" : ""}>${esc(t.code)} — ${esc(t.label)}</option>`).join("")}
                    </select>
                  </div>
                  <div>
                    <label class="pg-mini-label">Display Layout</label>
                    <select class="pg-input" data-sec-f="${si}:layout">
                      <option value="grid"${sec.layout !== "row" ? " selected" : ""}>Responsive Grid</option>
                      <option value="row"${sec.layout === "row" ? " selected" : ""}>Horizontal Scroll Row</option>
                    </select>
                  </div>
                </div>
                ${sec.categoryCode === "PICKED" ? `
                  <label class="pg-mini-label">Pick Tools for this Section</label>
                  <div class="pg-tool-suggest-row" style="margin-top:6px">
                    ${draft.tools.map((t) => `<button type="button" class="pg-suggest-chip${pickedToolSet.has(t.id) ? " is-assigned" : ""}" data-sec-tool="${si}:${esc(t.id)}"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'"  loading="lazy" decoding="async" /><span>${esc(t.name)}</span></button>`).join("")}
                  </div>` : ""}
              ` : sec.type === "spotlight" ? `
                <div class="pg-two-col" style="margin-top:6px">
                  <div><label class="pg-mini-label">Banner Image URL</label><input class="pg-input" data-sec-f="${si}:image" value="${esc(sec.image)}" /><input type="file" accept="image/*" class="pg-file-input-sm" data-sec-file="${si}" /></div>
                  <div>
                    <label class="pg-mini-label">CTA Button Label &amp; Link</label>
                    <input class="pg-input" data-sec-f="${si}:ctaLabel" value="${esc(sec.ctaLabel)}" placeholder="Open Studio" />
                    <input class="pg-input" data-sec-f="${si}:ctaLink" value="${esc(sec.ctaLink)}" placeholder="#room/create or https://..." />
                  </div>
                </div>
              ` : sec.type === "resources" ? `
                <div style="margin-top:8px">
                  <div class="pg-tool-suggest-head">
                    <label class="pg-mini-label" style="margin:0">Quick Link Cards (${(sec.items || []).length})</label>
                    <button type="button" class="pg-pill-btn" data-sec-add-res="${si}"><i class="fa-solid fa-plus"></i> Add Link</button>
                  </div>
                  ${(sec.items || []).map((it, ri) => `
                    <div class="pg-res-edit-row">
                      <input class="pg-input" data-sec-res="${si}:${ri}:label" value="${esc(it.label)}" placeholder="Title" />
                      <input class="pg-input" data-sec-res="${si}:${ri}:desc" value="${esc(it.desc)}" placeholder="Subtitle" />
                      <input class="pg-input" data-sec-res="${si}:${ri}:link" value="${esc(it.link)}" placeholder="#route or URL" />
                      <button type="button" class="pg-icon-mini is-danger" data-sec-del-res="${si}:${ri}"><i class="fa-solid fa-xmark"></i></button>
                    </div>`).join("")}
                </div>
              ` : `
                <div class="pg-two-col" style="margin-top:6px">
                  <div><label class="pg-mini-label">Action Link Label</label><input class="pg-input" data-sec-f="${si}:ctaLabel" value="${esc(sec.ctaLabel || "View All Saved")}" /></div>
                  <div><label class="pg-mini-label">Action Link</label><input class="pg-input" data-sec-f="${si}:ctaLink" value="${esc(sec.ctaLink || "#explore/saved")}" /></div>
                </div>
              `}
              <div class="pg-color-grid" style="margin-top:12px">
                <label class="pg-color-field"><small>${expColorMode === "dark" ? "Dark" : "Light"} Accent</small><input type="color" class="pg-color-dot-input" data-sec-col="${si}:accent" value="${safeHex(sc.accent, expColorMode === "dark" ? "#60a5fa" : "#2563eb")}" /></label>
                <label class="pg-color-field"><small>${expColorMode === "dark" ? "Dark" : "Light"} Heading</small><input type="color" class="pg-color-dot-input" data-sec-col="${si}:title" value="${safeHex(sc.title, expColorMode === "dark" ? "#f8fafc" : "#0f172a")}" /></label>
                <label class="pg-color-field"><small>${expColorMode === "dark" ? "Dark" : "Light"} Text</small><input type="color" class="pg-color-dot-input" data-sec-col="${si}:text" value="${safeHex(sc.text, expColorMode === "dark" ? "#94a3b8" : "#475569")}" /></label>
                <label class="pg-color-field"><small>${expColorMode === "dark" ? "Dark" : "Light"} Surface</small><input type="color" class="pg-color-dot-input" data-sec-col="${si}:surface" value="${safeHex(sc.surface, expColorMode === "dark" ? "#1e293b" : "#ffffff")}" /></label>
              </div>
            </div>`;
        }).join("") : `<div class="pg-card pg-empty-state"><p>No extra sections added below Explore yet. Use the buttons above to add one.</p></div>`}
      `;

      body.querySelectorAll("[data-exp-cmode]").forEach((btn) => btn.addEventListener("click", () => {
        expColorMode = btn.dataset.expCmode;
        renderExploreEditor();
      }));
      body.querySelector("#ah-exp-hero")?.addEventListener("input", (e) => { cfg.heroTitle = e.target.value; });
      body.querySelector("#ah-exp-order")?.addEventListener("change", (e) => { cfg.sectionOrder = e.target.value; });
      body.querySelector("#ah-exp-show-cats")?.addEventListener("change", (e) => { cfg.showCategories = e.target.checked; });
      body.querySelector("#ah-exp-cats-title")?.addEventListener("input", (e) => { cfg.categoriesTitle = e.target.value; });
      body.querySelector("#ah-exp-cats-hint")?.addEventListener("input", (e) => { cfg.categoriesHint = e.target.value; });
      body.querySelector("#ah-exp-show-ints")?.addEventListener("change", (e) => { cfg.showInterests = e.target.checked; });
      body.querySelector("#ah-exp-ints-title")?.addEventListener("input", (e) => { cfg.interestsTitle = e.target.value; });
      body.querySelector("#ah-exp-ints-hint")?.addEventListener("input", (e) => { cfg.interestsHint = e.target.value; });

      body.querySelectorAll("[data-add-sec]").forEach((btn) => btn.addEventListener("click", () => {
        cfg.sectionsBelow.push(createSection(btn.dataset.addSec));
        renderExploreEditor();
        showToast("Section added below Explore");
      }));
      body.querySelectorAll("[data-sec-vis]").forEach((btn) => btn.addEventListener("click", () => {
        const s = cfg.sectionsBelow[Number(btn.dataset.secVis)];
        if (s) { s.visible = !s.visible; renderExploreEditor(); }
      }));
      body.querySelectorAll("[data-sec-mv]").forEach((btn) => btn.addEventListener("click", () => {
        const [iStr, dStr] = btn.dataset.secMv.split(":");
        const i = Number(iStr), j = i + Number(dStr);
        if (j >= 0 && j < cfg.sectionsBelow.length) {
          [cfg.sectionsBelow[i], cfg.sectionsBelow[j]] = [cfg.sectionsBelow[j], cfg.sectionsBelow[i]];
          renderExploreEditor();
        }
      }));
      body.querySelectorAll("[data-sec-del]").forEach((btn) => btn.addEventListener("click", () => {
        cfg.sectionsBelow.splice(Number(btn.dataset.secDel), 1);
        renderExploreEditor();
      }));
      body.querySelectorAll("[data-sec-f]").forEach((inp) => {
        const [si, key] = inp.dataset.secF.split(":");
        const ev = inp.tagName === "SELECT" ? "change" : "input";
        inp.addEventListener(ev, () => {
          const sec = cfg.sectionsBelow[Number(si)];
          if (!sec) return;
          sec[key] = inp.value;
          if (key === "categoryCode") renderExploreEditor();
        });
      });
      body.querySelectorAll("[data-sec-tool]").forEach((btn) => btn.addEventListener("click", () => {
        const [si, tid] = btn.dataset.secTool.split(":");
        const sec = cfg.sectionsBelow[Number(si)];
        if (!sec) return;
        sec.toolIds = Array.isArray(sec.toolIds) ? sec.toolIds : [];
        const idx = sec.toolIds.indexOf(tid);
        if (idx >= 0) sec.toolIds.splice(idx, 1); else sec.toolIds.push(tid);
        renderExploreEditor();
      }));
      body.querySelectorAll("[data-sec-file]").forEach((inp) => inp.addEventListener("change", async (e) => {
        const sec = cfg.sectionsBelow[Number(inp.dataset.secFile)];
        if (sec && e.target.files?.[0]) {
          sec.image = await smartUploadImage(e.target.files[0]);
          syncAdminSaveState();
          renderExploreEditor();
          showToast("Spotlight image ready");
        }
      }));
      body.querySelectorAll("[data-sec-add-res]").forEach((btn) => btn.addEventListener("click", () => {
        const sec = cfg.sectionsBelow[Number(btn.dataset.secAddRes)];
        if (!sec) return;
        sec.items = Array.isArray(sec.items) ? sec.items : [];
        sec.items.push({ label: "Studio Link", desc: "Open workspace module", icon: "fa-solid fa-bolt", link: "#room" });
        renderExploreEditor();
      }));
      body.querySelectorAll("[data-sec-res]").forEach((inp) => inp.addEventListener("input", () => {
        const [si, ri, key] = inp.dataset.secRes.split(":");
        const sec = cfg.sectionsBelow[Number(si)];
        if (sec?.items?.[Number(ri)]) sec.items[Number(ri)][key] = inp.value;
      }));
      body.querySelectorAll("[data-sec-del-res]").forEach((btn) => btn.addEventListener("click", () => {
        const [si, ri] = btn.dataset.secDelRes.split(":");
        const sec = cfg.sectionsBelow[Number(si)];
        if (sec?.items) { sec.items.splice(Number(ri), 1); renderExploreEditor(); }
      }));
      body.querySelectorAll("[data-sec-col]").forEach((inp) => inp.addEventListener("input", () => {
        const [si, key] = inp.dataset.secCol.split(":");
        const sec = cfg.sectionsBelow[Number(si)];
        if (!sec) return;
        sec.themeColors = sec.themeColors || { light: {}, dark: {} };
        sec.themeColors[expColorMode] = sec.themeColors[expColorMode] || {};
        sec.themeColors[expColorMode][key] = inp.value;
      }));
    }

    function renderTreeLinksAdmin() {
      draft.treeLinks = normalizeTreeLinks(draft.treeLinks);
      const links = draft.treeLinks;
      const editing = tlEditId ? links.find((l) => l.id === tlEditId) : null;
      const formCat = editing?.category || "ai";
      const knownSubcats = [...new Set([
        ...(TREE_LINK_CATEGORIES.flatMap((c) => c.defaultSubcategories || [])),
        ...links.map((l) => l.subcategory).filter(Boolean),
      ])];
      const filtered = tlFilterCat === "all"
        ? links
        : links.filter((l) => l.category === tlFilterCat);

      body.innerHTML = `
        <div class="pg-card pg-form-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px">
            <h3 class="pg-h3" style="margin:0">${editing ? `Edit Tree Link: ${esc(editing.title)}` : "Add New Free Resource to Tree Link"}</h3>
            <button type="button" id="ah-tl-preview" class="pg-pill-btn"><i class="fa-solid fa-diagram-project"></i> Open Tree Link</button>
          </div>
          <p class="pg-hint">Add, edit, or remove curated free web tools, AI platforms, games, editors, and media archives shown in #dev/tree-link. Click Save at the top when done.</p>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Resource Title</label><input id="ah-tl-title" class="pg-input" value="${esc(editing?.title || "")}" placeholder="e.g. Photopea, Tubi, Lichess" /></div>
            <div><label class="pg-mini-label">Destination URL (Free Site)</label><input id="ah-tl-url" class="pg-input" value="${esc(editing?.url || "")}" placeholder="https://..." /></div>
          </div>
          <div class="pg-two-col" style="margin-top:8px">
            <div>
              <label class="pg-mini-label">Category</label>
              <select id="ah-tl-cat" class="pg-input">
                ${TREE_LINK_CATEGORIES.map((c) => `<option value="${esc(c.id)}" ${formCat === c.id ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="pg-mini-label">Subcategory (e.g. Movies, Music, Playgrounds)</label>
              <input id="ah-tl-sub" list="ah-tl-sub-list" class="pg-input" value="${esc(editing?.subcategory || "Chat & Reasoning")}" placeholder="Subcategory name" />
              <datalist id="ah-tl-sub-list">
                ${knownSubcats.map((sub) => `<option value="${esc(sub)}"></option>`).join("")}
              </datalist>
            </div>
          </div>
          <div class="pg-two-col" style="margin-top:8px">
            <div>
              <label class="pg-mini-label">Source Icon Class</label>
              <input id="ah-tl-icon" class="pg-input" value="${esc(editing?.icon || "fa-solid fa-link")}" placeholder="fa-solid fa-link" />
              <div class="pg-cat-picker" style="margin-top:6px">
                ${TREE_LINK_ICON_PRESETS.slice(0, 8).map((p) => `<button type="button" class="pg-cat-pick-btn" data-tl-pick-ico="${esc(p.icon)}" title="${esc(p.label)}"><i class="${esc(p.icon)}"></i></button>`).join("")}
              </div>
            </div>
            <div>
              <label class="pg-mini-label">Free Tier Label</label>
              <input id="ah-tl-free" class="pg-input" value="${esc(editing?.freeNote || "100% Free")}" placeholder="e.g. 100% Free, Open Source, Free Tier" />
            </div>
          </div>
          <label class="pg-mini-label" style="margin-top:8px">Short Summary (Mobile Card)</label>
          <input id="ah-tl-short" class="pg-input" value="${esc(editing?.shortDesc || "")}" placeholder="Concise 1-sentence summary for mobile cards..." />
          <label class="pg-mini-label" style="margin-top:8px">Full Description (Desktop Card &amp; Expanded Guide)</label>
          <textarea id="ah-tl-desc" class="pg-input pg-textarea" rows="2" placeholder="Explain why this free tool or platform is useful...">${esc(editing?.description || "")}</textarea>
          <div class="pg-form-row-end" style="margin-top:12px">
            ${editing ? `<button type="button" id="ah-tl-cancel" class="pg-ghost-btn">Cancel Edit</button>` : `<button type="button" id="ah-tl-reset" class="pg-ghost-btn">Restore Defaults</button>`}
            <button type="button" id="ah-tl-save-item" class="pg-primary-btn"><i class="fa-solid ${editing ? "fa-check" : "fa-plus"}"></i> ${editing ? "Update Link" : "Add Tree Link"}</button>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:18px 0 10px">
          <h3 class="pg-h2" style="margin:0">Curated Tree Links (${links.length})</h3>
          <div class="pg-cat-picker" style="margin:0">
            <button type="button" class="pg-cat-pick-btn ${tlFilterCat === "all" ? "is-selected" : ""}" data-tl-fcat="all">All (${links.length})</button>
            ${TREE_LINK_CATEGORIES.map((c) => {
              const cnt = links.filter((l) => l.category === c.id).length;
              return `<button type="button" class="pg-cat-pick-btn ${tlFilterCat === c.id ? "is-selected" : ""}" data-tl-fcat="${esc(c.id)}">${esc(c.label)} (${cnt})</button>`;
            }).join("")}
          </div>
        </div>

        <div class="pg-admin-list">
          ${filtered.map((item) => {
            const catMeta = resolveCategoryMeta(item.category);
            return `
              <div class="pg-card pg-admin-item">
                <span class="pg-ico" style="background:${esc(catMeta.color)}22;color:${esc(catMeta.color)};flex-shrink:0"><i class="${esc(item.icon)}"></i></span>
                <div class="pg-admin-item-info">
                  <div class="pg-admin-item-head">
                    <strong>${esc(item.title)}</strong>
                    <span class="pg-muted-pill">${esc(item.categoryLabel)} · ${esc(item.subcategory)}</span>
                    <span class="pg-muted-pill">${esc(item.freeNote)}</span>
                  </div>
                  <small class="pg-mono">${esc(item.url)}</small>
                  <small style="display:block;color:var(--ink-secondary);margin-top:3px">${esc(item.shortDesc)}</small>
                </div>
                <div class="pg-admin-item-actions">
                  <button type="button" class="pg-pill-btn" data-tl-edit="${esc(item.id)}"><i class="fa-solid fa-pen"></i></button>
                  <button type="button" class="pg-ghost-danger" data-tl-del="${esc(item.id)}"><i class="fa-regular fa-trash-can"></i></button>
                </div>
              </div>
            `;
          }).join("") || `<div class="pg-card pg-empty-state"><p>No Tree Links in this category yet. Add one above or restore defaults.</p></div>`}
        </div>
      `;

      body.querySelector("#ah-tl-preview")?.addEventListener("click", () => navigate("dev/tree-link"));
      body.querySelectorAll("[data-tl-pick-ico]").forEach((btn) => btn.addEventListener("click", () => {
        const inp = body.querySelector("#ah-tl-icon");
        if (inp) inp.value = btn.dataset.tlPickIco;
      }));
      body.querySelector("#ah-tl-cat")?.addEventListener("change", (e) => {
        const cat = TREE_LINK_CATEGORIES.find((c) => c.id === e.target.value);
        const subInp = body.querySelector("#ah-tl-sub");
        if (cat && subInp && !editing) subInp.value = cat.defaultSubcategories[0] || "General";
      });
      body.querySelector("#ah-tl-cancel")?.addEventListener("click", () => {
        tlEditId = "";
        renderTreeLinksAdmin();
      });
      body.querySelector("#ah-tl-reset")?.addEventListener("click", () => {
        draft.treeLinks = normalizeTreeLinks(DEFAULT_TREE_LINKS);
        tlEditId = "";
        syncAdminSaveState();
        showToast("Restored default Tree Links — click Save to persist");
        renderTreeLinksAdmin();
      });
      body.querySelector("#ah-tl-save-item")?.addEventListener("click", () => {
        try {
          const payload = {
            id: tlEditId || undefined,
            title: body.querySelector("#ah-tl-title")?.value.trim(),
            url: body.querySelector("#ah-tl-url")?.value.trim(),
            category: body.querySelector("#ah-tl-cat")?.value,
            subcategory: body.querySelector("#ah-tl-sub")?.value.trim(),
            icon: body.querySelector("#ah-tl-icon")?.value.trim(),
            freeNote: body.querySelector("#ah-tl-free")?.value.trim(),
            shortDesc: body.querySelector("#ah-tl-short")?.value.trim(),
            description: body.querySelector("#ah-tl-desc")?.value.trim(),
          };
          const res = upsertTreeLink(draft.treeLinks, payload);
          draft.treeLinks = res.links;
          tlEditId = "";
          syncAdminSaveState();
          showToast(res.mode === "updated" ? `Updated "${res.item.title}" — click Save` : `Added "${res.item.title}" — click Save`);
          renderTreeLinksAdmin();
        } catch (err) {
          showToast(err.message || "Enter valid link details", "error");
        }
      });
      body.querySelectorAll("[data-tl-fcat]").forEach((btn) => btn.addEventListener("click", () => {
        tlFilterCat = btn.dataset.tlFcat || "all";
        renderTreeLinksAdmin();
      }));
      body.querySelectorAll("[data-tl-edit]").forEach((btn) => btn.addEventListener("click", () => {
        tlEditId = btn.dataset.tlEdit || "";
        renderTreeLinksAdmin();
        page.scrollTo({ top: 0, behavior: "smooth" });
      }));
      body.querySelectorAll("[data-tl-del]").forEach((btn) => btn.addEventListener("click", () => {
        const id = btn.dataset.tlDel || "";
        draft.treeLinks = removeTreeLink(draft.treeLinks, id);
        if (tlEditId === id) tlEditId = "";
        syncAdminSaveState();
        showToast("Removed link — click Save to persist");
        renderTreeLinksAdmin();
      }));
    }

    page.querySelector("#pg-ah-undo")?.addEventListener("click", () => {
      draft = normalizeAppData(structuredClone(backup));
      editIdx = -1;
      intEditIdx = -1;
      tlEditId = "";
      intDraft = createBlankInterest();
      renderTab();
      syncAdminSaveState();
      showToast("Reverted unsaved changes");
    });
    page.querySelector("#pg-ah-save")?.addEventListener("click", async () => {
      const btn = page.querySelector("#pg-ah-save"); btn.disabled = true;
      try {
        const res = await saveData(draft, { allowLocalOnly: true });
        backup = structuredClone(draft);
        syncAdminSaveState();
        showToast(res.synced
          ? "Published to Supabase & updated Home/Explore!"
          : res.error
            ? "Saved locally on this device. To publish globally from this account, grant it admin access in Supabase."
            : "Saved locally! Connect Supabase in Dashboard to sync globally.");
      } catch (err) { showToast("Save error: " + err.message, "error"); } finally { btn.disabled = false; syncAdminSaveState(); }
    });
    renderTab();
    syncAdminSaveState();
  },
};

// 8. ADMIN FILE & INFO POUCH (profile/pouch) — ClauseOS-inspired 3D Fanned Folder Vault
let pouchUiState = {
  selectedId: "",
  filterKind: "all",
  sortBy: "recent",
  createOpen: false,
  noteComposerOpenId: "",
};

function extractFirstNoteUrl(text = "") {
  const m = String(text || "").match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0] : "";
}

const adminPouchRoute = {
  parentTab: "profile",
  render: ({ params } = {}) => {

    const rawPouches = getPouches();
    const pouches = [...rawPouches].sort((a, b) => {
      if (pouchUiState.sortBy === "items") return (b.items?.length || 0) - (a.items?.length || 0);
      if (pouchUiState.sortBy === "name") return String(a.name || "").localeCompare(String(b.name || ""));
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });

    const active = pouches.find((p) => p.id === pouchUiState.selectedId) || pouches[0] || null;
    if (active) pouchUiState.selectedId = active.id;
    const activeIdx = active ? pouches.findIndex((p) => p.id === active.id) : -1;

    const totalItems = pouches.reduce((acc, p) => acc + (p.items?.length || 0), 0);
    const drawerOpen = Boolean(pouchUiState.createOpen || params?.create === "1" || pouches.length === 0);

    const activeItems = (active?.items || []).filter((it) =>
      pouchUiState.filterKind === "all" ? true : it.kind === pouchUiState.filterKind
    );
    const activeNotesCount = (active?.items || []).filter((i) => i.kind === "note").length;
    const activeFilesCount = (active?.items || []).filter((i) => i.kind === "file").length;
    const peekItems = (active?.items || []).slice(0, 3);

    const pouchTitle = isAdminProfile() ? "Admin Pouch" : "My Pouch";
    return head(pouchTitle, { backBtn: true }) + `
      <section class="po-os-shell" id="po-os-shell">
        <div class="po-topbar">
          <div class="po-chip-group">
            <button type="button" class="po-top-pill ${pouchUiState.filterKind === "all" ? "is-active" : ""}" data-po-filter="all">
              <i class="fa-regular fa-folder-open"></i> Folders (${pouches.length})
            </button>
            <button type="button" class="po-top-pill ${pouchUiState.filterKind === "note" ? "is-active" : ""}" data-po-filter="note">
              <i class="fa-regular fa-note-sticky"></i> Notes (${totalItems ? pouches.reduce((a, p) => a + (p.items || []).filter((i) => i.kind === "note").length, 0) : 0})
            </button>
            <button type="button" class="po-top-pill ${pouchUiState.filterKind === "file" ? "is-active" : ""}" data-po-filter="file">
              <i class="fa-regular fa-file"></i> Files (${totalItems ? pouches.reduce((a, p) => a + (p.items || []).filter((i) => i.kind === "file").length, 0) : 0})
            </button>
            <select id="po-sort-select" class="po-sort-select" aria-label="Sort pouches">
              <option value="recent" ${pouchUiState.sortBy === "recent" ? "selected" : ""}>Recent</option>
              <option value="items" ${pouchUiState.sortBy === "items" ? "selected" : ""}>Most Items</option>
              <option value="name" ${pouchUiState.sortBy === "name" ? "selected" : ""}>A – Z</option>
            </select>
          </div>

          <div class="po-status-ribbon">
            <span class="po-ribbon-date">${active ? esc(formatRelativeTime(active.updatedAt)) : "Vault ready"}</span>
            ${active ? `
              <span class="po-ribbon-active-capsule" title="${esc(active.name)}">
                <i class="fa-solid fa-vault"></i>
                <span>${esc(active.name)} · ${active.items.length}</span>
              </span>
            ` : ""}
            <button type="button" id="po-toggle-create" class="po-new-trigger" aria-expanded="${drawerOpen ? "true" : "false"}">
              <i class="fa-solid ${drawerOpen ? "fa-minus" : "fa-plus"}"></i> New Pouch
            </button>
          </div>
        </div>

        <section class="po-create-drawer" id="pouch-create-drawer" ${drawerOpen ? "" : "hidden"}>
          <h3><i class="fa-solid fa-plus-circle"></i> Create New Pouch</h3>
          <p class="pg-hint">Store private notes, files and saved Tree Links in your account.</p>
          <div class="pg-two-col">
            <input id="pouch-new-name" class="pg-input" placeholder="Pouch Name (e.g. Keys, Stems, Configs)" />
            <input id="pouch-new-desc" class="pg-input" placeholder="Short description (optional)" />
          </div>
          <div class="pg-form-row-end">
            <input id="pouch-new-color" type="color" value="#22c55e" class="pg-color-dot-input" aria-label="Pouch Accent Color" />
            <button type="button" id="pouch-create-btn" class="pg-primary-btn"><i class="fa-solid fa-vault"></i> Create Pouch</button>
          </div>
        </section>

        ${pouches.length ? `
          <section class="po-deck-stage" aria-label="3D Pouch folder stack">
            <div class="po-orbit-ring" aria-hidden="true"></div>
            <div class="po-arc-nav">
              <button type="button" class="po-arc-btn" id="po-prev-folder" aria-label="Previous pouch"><i class="fa-solid fa-arrow-left"></i></button>
              <span class="po-arc-count">${activeIdx + 1} / ${pouches.length}</span>
              <button type="button" class="po-arc-btn" id="po-next-folder" aria-label="Next pouch"><i class="fa-solid fa-arrow-right"></i></button>
            </div>

            <div class="po-deck-track">
              ${pouches.map((pouch, i) => {
                const offset = i - activeIdx;
                const abs = Math.abs(offset);
                const hiddenClass = abs > 4 ? "is-hidden" : "";
                const isAct = pouch.id === active.id;
                const zIdx = 20 - abs;
                return `
                  <button
                    type="button"
                    class="po-folder-card ${isAct ? "is-active" : ""} ${hiddenClass}"
                    data-po-select="${esc(pouch.id)}"
                    style="--offset:${offset};--abs:${abs};--pouch-color:${esc(pouch.color || "#22c55e")};z-index:${zIdx}"
                    aria-pressed="${isAct ? "true" : "false"}"
                  >
                    <span class="po-folder-top">
                      <span class="po-folder-dot"></span>
                      <i class="fa-regular fa-folder${isAct ? "-open" : ""}"></i>
                    </span>
                    <span class="po-folder-foot">
                      <span class="po-folder-name">${esc(pouch.name)}</span>
                      <span class="po-folder-count">${pouch.items.length} items</span>
                    </span>
                  </button>
                `;
              }).join("")}
            </div>

            ${active ? `
              <div class="po-kpi-float" aria-hidden="true">
                <div class="po-kpi-head">
                  <div>
                    <strong>${esc(active.name)}</strong>
                    <span class="po-kpi-sub">${esc(formatRelativeTime(active.updatedAt))}</span>
                  </div>
                  <i class="fa-solid fa-arrow-right" style="font-size:11px;opacity:.8"></i>
                </div>
                <div class="po-kpi-val">${active.items.length}<small>items</small></div>
              </div>
            ` : ""}
          </section>

          <div class="po-workspace-grid">
            <section class="po-list-panel" aria-label="Pouch directory">
              <div class="po-panel-head">
                <div>
                  <h3>Pouches</h3>
                  <p class="po-panel-sub">Select a folder to inspect or modify contents</p>
                </div>
                <span class="po-row-time">${pouches.length} total</span>
              </div>
              <div class="po-pouch-rows">
                ${pouches.map((p) => {
                  const isSel = active && p.id === active.id;
                  return `
                    <div class="po-pouch-row ${isSel ? "is-active" : ""}">
                      <button type="button" class="po-row-select" data-po-select="${esc(p.id)}">
                        <span class="po-row-time">${esc(formatRelativeTime(p.updatedAt))}</span>
                        <span class="po-folder-dot" style="--pouch-color:${esc(p.color || "#22c55e")}"></span>
                        <span class="po-row-meta">
                          <strong>${esc(p.name)}</strong>
                          <small>${esc(p.description || `${p.items.length} item(s)`)}</small>
                        </span>
                      </button>
                      <button type="button" class="pg-ghost-danger" data-delete-pouch="${esc(p.id)}" title="Delete pouch" aria-label="Delete ${esc(p.name)}">
                        <i class="fa-regular fa-trash-can"></i>
                      </button>
                    </div>
                  `;
                }).join("")}
              </div>
            </section>

            ${active ? `
              <div class="po-active-wrap">
                ${peekItems.length ? `
                  <div class="po-peek-stack" aria-hidden="true">
                    ${peekItems.map((it) => `
                      <div class="po-peek-card">
                        <span>${esc(it.kind === "file" ? it.fileName : it.title)}</span>
                      </div>
                    `).join("")}
                  </div>
                ` : ""}

                <section class="po-active-panel pg-pouch-card" style="--pouch-color:${esc(active.color || "#22c55e")};margin-top:0;border-left:none">
                  <div class="po-active-head">
                    <div>
                      <h3 class="po-active-title">${esc(active.name)}</h3>
                      <p class="po-active-sub">
                        ${active.description ? `${esc(active.description)} · ` : ""}${activeNotesCount} note(s) · ${activeFilesCount} file(s) · ${esc(formatRelativeTime(active.updatedAt))}
                      </p>
                    </div>
                    <div class="po-active-actions">
                      <label class="po-action-pill">
                        <i class="fa-solid fa-file-arrow-up"></i> Add File(s)
                        <input type="file" multiple data-pouch-upload="${esc(active.id)}" hidden />
                      </label>
                      <button type="button" class="po-action-pill" data-toggle-note="${esc(active.id)}">
                        <i class="fa-solid fa-note-sticky"></i> Add Info / Note
                      </button>
                      <button type="button" class="po-action-pill is-danger" data-delete-pouch="${esc(active.id)}" title="Delete Pouch" aria-label="Delete Pouch">
                        <i class="fa-regular fa-trash-can"></i>
                      </button>
                    </div>
                  </div>

                  <div class="pg-pouch-note-composer" id="note-box-${esc(active.id)}" style="display:${pouchUiState.noteComposerOpenId === active.id ? "grid" : "none"}">
                    <input class="pg-input" data-note-title="${esc(active.id)}" placeholder="Info title" />
                    <textarea class="pg-input pg-textarea" rows="3" data-note-body="${esc(active.id)}" placeholder="Write text, keys, URLs or notes..."></textarea>
                    <button type="button" class="pg-primary-btn" data-save-note="${esc(active.id)}">Save to Pouch</button>
                  </div>

                  <div class="pg-pouch-items">
                    ${activeItems.length ? activeItems.map((item) => {
                      if (item.kind === "note") {
                        const firstUrl = extractFirstNoteUrl(item.content);
                        return `
                          <div class="pg-pouch-item">
                            <div class="pg-pouch-item-head">
                              <span><i class="fa-regular fa-note-sticky"></i> <b>${esc(item.title)}</b></span>
                              <div class="pg-row-actions">
                                ${firstUrl ? `<a class="pg-icon-mini" href="${esc(firstUrl)}" target="_blank" rel="noopener noreferrer" title="Open URL"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ""}
                                <button type="button" class="pg-icon-mini" data-copy-note="${esc(item.content)}" title="Copy note"><i class="fa-regular fa-copy"></i></button>
                                <button type="button" class="pg-icon-mini is-danger" data-del-pouch-item="${esc(active.id)}::${esc(item.id)}" title="Delete"><i class="fa-solid fa-xmark"></i></button>
                              </div>
                            </div>
                            <pre class="pg-pouch-note-text">${esc(item.content)}</pre>
                          </div>
                        `;
                      }
                      return `
                        <div class="pg-pouch-item">
                          <div class="pg-pouch-item-head">
                            <span><i class="fa-regular fa-file"></i> <b>${esc(item.fileName)}</b> <small>(${formatBytes(item.fileSize)})</small></span>
                            <div class="pg-row-actions">
                              ${item.cloudPath ? `<button type="button" class="pg-icon-mini" data-open-cloud-pouch-file="${esc(active.id)}::${esc(item.id)}" aria-label="Open private cloud copy"><i class="fa-solid fa-cloud"></i></button>` : item.cloudUrl ? `<a class="pg-icon-mini" href="${esc(item.cloudUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Open legacy public copy"><i class="fa-solid fa-cloud"></i></a>` : `<button type="button" class="pg-icon-mini" data-cloud-pouch-file="${esc(active.id)}::${esc(item.id)}" aria-label="Back up to private cloud"><i class="fa-solid fa-cloud-arrow-up"></i></button>`}
                              <button type="button" class="pg-icon-mini" data-dl-pouch-file="${esc(active.id)}::${esc(item.id)}" aria-label="Download file"><i class="fa-solid fa-download"></i></button>
                              <button type="button" class="pg-icon-mini is-danger" data-del-pouch-item="${esc(active.id)}::${esc(item.id)}" title="Delete"><i class="fa-solid fa-xmark"></i></button>
                            </div>
                          </div>
                        </div>
                      `;
                    }).join("") : `<p class="pg-empty-mini">${pouchUiState.filterKind === "all" ? "Pouch empty. Add files or notes above." : `No ${pouchUiState.filterKind}s inside this pouch.`}</p>`}
                  </div>
                </section>
              </div>
            ` : ""}
          </div>
        ` : `
          <div class="po-empty-vault">
            <div class="pg-empty-ico"><i class="fa-solid fa-box-open"></i></div>
            <h3>No Pouches Yet</h3>
            <p>Create a pouch above to store files, notes, and saved Tree Links inside your private SP-Flow vault.</p>
          </div>
        `}
      </section>
    `;
  },
  mount: (page, { params, back, rerender }) => {
    bindBack(page, back);
    if (params?.create === "1") setTimeout(() => page.querySelector("#pouch-new-name")?.focus(), 200);

    page.querySelector("#po-toggle-create")?.addEventListener("click", () => {
      pouchUiState.createOpen = !pouchUiState.createOpen;
      rerender();
      if (pouchUiState.createOpen) setTimeout(() => page.querySelector("#pouch-new-name")?.focus(), 120);
    });

    page.querySelectorAll("[data-po-filter]").forEach((btn) => btn.addEventListener("click", () => {
      pouchUiState.filterKind = btn.dataset.poFilter || "all";
      rerender();
    }));

    page.querySelector("#po-sort-select")?.addEventListener("change", (e) => {
      pouchUiState.sortBy = e.target.value || "recent";
      rerender();
    });

    page.querySelectorAll("[data-po-select]").forEach((btn) => btn.addEventListener("click", () => {
      const nextId = btn.dataset.poSelect;
      if (nextId && nextId !== pouchUiState.selectedId) {
        pouchUiState.selectedId = nextId;
        rerender();
      }
    }));

    const stepFolder = (delta) => {
      const sorted = [...getPouches()].sort((a, b) => {
        if (pouchUiState.sortBy === "items") return (b.items?.length || 0) - (a.items?.length || 0);
        if (pouchUiState.sortBy === "name") return String(a.name || "").localeCompare(String(b.name || ""));
        return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
      });
      if (!sorted.length) return;
      const idx = Math.max(0, sorted.findIndex((p) => p.id === pouchUiState.selectedId));
      const next = sorted[(idx + delta + sorted.length) % sorted.length];
      if (next) {
        pouchUiState.selectedId = next.id;
        rerender();
      }
    };
    page.querySelector("#po-prev-folder")?.addEventListener("click", () => stepFolder(-1));
    page.querySelector("#po-next-folder")?.addEventListener("click", () => stepFolder(1));

    page.querySelector("#pouch-create-btn")?.addEventListener("click", () => {
      const name = page.querySelector("#pouch-new-name").value.trim();
      if (!name) return showToast("Enter a pouch name", "error");
      const created = createPouch({
        name,
        description: page.querySelector("#pouch-new-desc").value.trim(),
        color: page.querySelector("#pouch-new-color").value,
      });
      pouchUiState.selectedId = created.id;
      pouchUiState.createOpen = false;
      showToast(`Created pouch "${name}"`);
      rerender();
    });

    page.querySelectorAll("[data-delete-pouch]").forEach((b) => b.addEventListener("click", async () => {
      const targetId = b.dataset.deletePouch;
      await deletePouch(targetId);
      if (pouchUiState.selectedId === targetId) pouchUiState.selectedId = "";
      showToast("Pouch deleted");
      rerender();
    }));

    page.querySelectorAll("[data-toggle-note]").forEach((b) => b.addEventListener("click", () => {
      const pid = b.dataset.toggleNote;
      const box = page.querySelector(`#note-box-${pid}`);
      if (!box) return;
      const show = box.style.display === "none";
      box.style.display = show ? "grid" : "none";
      pouchUiState.noteComposerOpenId = show ? pid : "";
      if (show) box.querySelector("[data-note-title]")?.focus();
    }));

    page.querySelectorAll("[data-save-note]").forEach((b) => b.addEventListener("click", () => {
      const pid = b.dataset.saveNote, content = page.querySelector(`[data-note-body="${pid}"]`)?.value;
      if (!content?.trim()) return showToast("Enter note text", "error");
      addPouchNote(pid, { title: page.querySelector(`[data-note-title="${pid}"]`)?.value.trim() || "Note", content });
      pouchUiState.noteComposerOpenId = "";
      showToast("Saved to pouch");
      rerender();
    }));

    page.querySelectorAll("[data-pouch-upload]").forEach((inp) => inp.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length) {
        await addPouchFiles(inp.dataset.pouchUpload, files);
        showToast(`Stored ${files.length} file(s)`);
        rerender();
      }
    }));

    page.querySelectorAll("[data-copy-note]").forEach((b) => b.addEventListener("click", async () => {
      await navigator.clipboard?.writeText(b.dataset.copyNote);
      showToast("Copied");
    }));

    page.querySelectorAll("[data-dl-pouch-file]").forEach((b) => b.addEventListener("click", async () => {
      const [pouchId, itemId] = b.dataset.dlPouchFile.split("::");
      window.dispatchEvent(new CustomEvent("sp:assistant-status", { detail: { active: true, message: "Opening your Pouch file…" } }));
      try {
        const rec = await getPouchFileRecord(itemId);
        if (rec?.blob) {
          const url = URL.createObjectURL(rec.blob);
          const a = Object.assign(document.createElement("a"), { href: url, download: rec.name || "pouch-file" });
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          return;
        }
        const item = getPouches().find((p) => p.id === pouchId)?.items?.find((entry) => entry.id === itemId);
        if (!item?.cloudPath) return showToast("This file has no local or cloud backup yet.", "error");
        const url = await createPrivateFileSignedUrl(item.cloudPath, 300);
        const a = Object.assign(document.createElement("a"), { href: url, download: item.fileName || item.title || "pouch-file", rel: "noopener" });
        a.click();
      } catch (error) {
        showToast("Download failed: " + (error?.message || "Private file unavailable."), "error");
      } finally {
        window.dispatchEvent(new CustomEvent("sp:assistant-status", { detail: { active: false } }));
      }
    }));

    page.querySelectorAll("[data-cloud-pouch-file]").forEach((b) => b.addEventListener("click", async () => {
      const [pouchId, itemId] = b.dataset.cloudPouchFile.split("::");
      const activeSession = await session();
      if (!activeSession?.user?.id) return showToast("Sign in to your SP-Flow account to back up private files.", "info");
      const rec = await getPouchFileRecord(itemId);
      if (!rec?.blob) return showToast("The local file is no longer available on this device.", "error");
      try {
        b.disabled = true;
        b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        window.dispatchEvent(new CustomEvent("sp:assistant-status", { detail: { active: true, message: "Backing up your private Pouch file…" } }));
        const cloudPath = await uploadPouchFileToCloud(rec.blob, "pouch");
        setPouchFileCloudPath(pouchId, itemId, cloudPath);
        showToast("Private cloud backup saved");
        rerender();
      } catch (err) {
        b.disabled = false;
        b.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i>';
        showToast("Upload failed: " + (err?.message || "Private storage unavailable."), "error");
      } finally {
        window.dispatchEvent(new CustomEvent("sp:assistant-status", { detail: { active: false } }));
      }
    }));

    page.querySelectorAll("[data-open-cloud-pouch-file]").forEach((b) => b.addEventListener("click", async () => {
      const [pouchId, itemId] = b.dataset.openCloudPouchFile.split("::");
      const item = getPouches().find((p) => p.id === pouchId)?.items?.find((entry) => entry.id === itemId);
      if (!item?.cloudPath) return;
      try {
        const url = await createPrivateFileSignedUrl(item.cloudPath, 300);
        window.open(url, "_blank", "noopener,noreferrer");
      } catch (error) {
        showToast("Private file could not be opened: " + (error?.message || "Sign in again."), "error");
      }
    }));

    page.querySelectorAll("[data-del-pouch-item]").forEach((b) => b.addEventListener("click", async () => {
      const [pid, iid] = b.dataset.delPouchItem.split("::");
      const item = getPouches().find((p) => p.id === pid)?.items?.find((entry) => entry.id === iid);
      try {
        if (item?.cloudPath) await deletePrivateFile(item.cloudPath);
        await deletePouchItem(pid, iid);
        showToast("Removed");
        rerender();
      } catch (error) {
        showToast("Could not remove the cloud copy: " + (error?.message || "Try again while signed in."), "error");
      }
    }));
  },
};

function renderInterestCardHTML(interest, allTools = []) {
  const relTools = getToolsForInterest(interest, allTools);
  const saved = isItemSaved("interests", interest.id);
  const cardImg = resolveAsset(interest.image || relTools[0]?.src || "/images/icon.jpeg");
  return `
    <article class="exp-interest-card" data-interest-id="${esc(interest.id)}" tabindex="0" role="button" aria-label="Explore ${esc(interest.label)}" style="${buildInterestStyleVars(interest)}">
      <div class="exp-card-shell">
        <span class="exp-card-spot" aria-hidden="true"><span class="exp-card-spot-glow"></span></span>
        <div class="exp-card-media" aria-hidden="true">
          <img src="${esc(cardImg)}" alt="" onerror="this.parentElement.style.display='none'"   loading="lazy" decoding="async" />
        </div>
        <div class="exp-card-logo" aria-hidden="true">
          <span class="exp-card-circle c1"></span>
          <span class="exp-card-circle c2"></span>
          <span class="exp-card-circle c3"></span>
          <span class="exp-card-circle c4"></span>
          <span class="exp-card-circle c5">${renderFontAwesomeIconHTML(interest.icon)}</span>
        </div>
        <div class="exp-card-glass" aria-hidden="true"></div>
        <div class="exp-interest-top">
          <button type="button" class="hmpg-save-dot-btn${saved ? " is-saved" : ""}" data-save-interest="${esc(interest.id)}" aria-label="${saved ? "Remove from Saved" : "Save interest"}" title="${saved ? "Saved" : "Save"}"><i class="${saved ? "fa-solid" : "fa-regular"} fa-bookmark"></i></button>
          <span class="exp-interest-badge">${esc(interest.badge || "Interest")}</span>
        </div>
        <div class="exp-interest-body">
          <h3 class="exp-interest-name">${esc(interest.label)}</h3>
          <p class="exp-interest-desc">${esc(interest.tagline || "")}</p>
        </div>
        <div class="exp-interest-foot">
          <div class="exp-interest-tools-mini">
            ${relTools.slice(0, 3).map((t) => `<button type="button" class="exp-tool-disc" data-open-tool="${esc(t.id)}" title="${esc(t.name)}" aria-label="Open ${esc(t.name)}"><img src="${esc(t.src)}" alt="${esc(t.name)}" onerror="this.parentElement.style.display='none'"   loading="lazy" decoding="async" /></button>`).join("")}
            <span class="exp-interest-tool-count">${relTools.length} tool${relTools.length === 1 ? "" : "s"}</span>
          </div>
          <button type="button" class="exp-interest-go">Open <i class="fa-solid fa-chevron-right exp-go-ico" aria-hidden="true"></i></button>
        </div>
      </div>
    </article>`;
}

function bindTrackDragScroll(track) {
  if (!track || track._expDragBound) return;
  track._expDragBound = true;
  let down = false, sx = 0, ss = 0, moved = 0;
  track.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") return;
    down = true; moved = 0; sx = e.clientX; ss = track.scrollLeft; track.dataset.dragging = "0";
  });
  window.addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - sx;
    moved = Math.max(moved, Math.abs(dx));
    if (moved > 6) { track.dataset.dragging = "1"; track.scrollLeft = ss - dx; }
  });
  window.addEventListener("pointerup", () => {
    if (!down) return;
    down = false;
    setTimeout(() => { track.dataset.dragging = "0"; }, 60);
  });
}

function mountInterestsCarousel(viewport, track, controls, dotsEl, onOpenCard) {
  if (!viewport || !track) return;
  if (typeof track._expDestroy === "function") track._expDestroy();

  const cards = Array.from(track.querySelectorAll(".exp-interest-card"));
  const n = cards.length;
  track.classList.toggle("is-empty", n === 0);
  track.dataset.dragging = "0";

  if (dotsEl) dotsEl.innerHTML = "";
  if (controls) controls.style.display = n > 1 ? "" : "none";
  if (!n) return;

  const layers = cards.map((card) => ({
    card,
    shell: card.querySelector(".exp-card-shell"),
    spot: card.querySelector(".exp-card-spot-glow"),
    top: card.querySelector(".exp-interest-top"),
    body: card.querySelector(".exp-interest-body"),
    foot: card.querySelector(".exp-interest-foot"),
    prevState: "",
    prevZ: "",
    prevPtr: "",
    prevBlur: "",
    prevOp: "",
    rect: null,
  }));

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mod = (v, m) => ((v % m) + m) % m;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const socialIdx = cards.findIndex((c) => c.dataset.interestId === "social-media");
  let index = socialIdx >= 0 ? socialIdx : 0;
  let pos = index;
  let targetPos = index;
  let vel = 0;
  let animRaf = 0;
  let lastFrameTime = 0;
  let dragResetTimer = 0;
  let wheelLockUntil = 0;
  let isDragging = false;
  let dragDirty = false;
  let lastActiveIdx = -1;

  let metrics = { cardW: 480, span: 345, tilt: 20, zDepth: 110, scaleDrop: 0.11, blurMax: 1.5 };
  const measure = () => {
    const W = viewport.clientWidth || window.innerWidth;
    const cardW = cards[0]?.getBoundingClientRect().width || Math.min(520, W * 0.46);
    layers.forEach((l) => { l.rect = null; });
    if (W >= 1024) {
      metrics = { cardW, span: Math.max(250, cardW * 0.72), tilt: 22, zDepth: 115, scaleDrop: 0.11, blurMax: reducedMotion ? 0 : 1.5 };
    } else if (W >= 768) {
      metrics = { cardW, span: Math.max(220, cardW * 0.70), tilt: 19, zDepth: 96, scaleDrop: 0.11, blurMax: reducedMotion ? 0 : 1.3 };
    } else {
      metrics = { cardW, span: Math.max(185, cardW * 0.68), tilt: 16, zDepth: 85, scaleDrop: 0.12, blurMax: reducedMotion ? 0 : 1.1 };
    }
  };

  const dots = [];
  if (dotsEl && n > 1) {
    cards.forEach((card, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "exp-c-dot";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", `Show ${card.querySelector(".exp-interest-name")?.textContent || `Interest ${i + 1}`}`);
      b.addEventListener("click", () => goTo(i));
      dotsEl.appendChild(b);
      dots.push(b);
    });
  }

  const updateDots = (activeIdx) => {
    if (activeIdx === lastActiveIdx) return;
    lastActiveIdx = activeIdx;
    for (let i = 0; i < dots.length; i++) {
      dots[i].setAttribute("aria-selected", i === activeIdx ? "true" : "false");
    }
  };

  const render = () => {
    if (!viewport.isConnected) return;
    const { span, tilt, zDepth, scaleDrop, blurMax } = metrics;
    const activeIdx = n > 2 ? mod(Math.round(pos), n) : clamp(Math.round(pos), 0, n - 1);

    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const { card, top, body, foot } = layer;
      let d = i - pos;
      if (n > 2) {
        if (d > n / 2) d -= n;
        if (d < -n / 2) d += n;
      }
      const abs = Math.abs(d);
      const isActive = abs < 0.35;
      const tx = d * span;
      const ty = Math.min(18, abs * 6);
      const rotY = clamp(-d * tilt, -42, 42);
      const rotX = -Math.min(4.5, abs * 2);
      const depth = -abs * zDepth;
      const scale = Math.max(0.68, 1 - abs * scaleDrop);
      const opacity = n > 3 ? Math.max(0, 1 - Math.max(0, abs - 1.35) * 0.65) : 1;
      const blurVal = opacity < 0.08 ? 0 : Math.round(Math.min(blurMax, abs * 0.85) * 4) / 4;

      card.style.transform = `translate3d(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px), ${depth.toFixed(1)}px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(4)})`;

      const blurStr = blurVal > 0.1 ? `blur(${blurVal}px)` : "";
      if (layer.prevBlur !== blurStr) {
        layer.prevBlur = blurStr;
        card.style.filter = blurStr;
      }
      const opStr = opacity.toFixed(2);
      if (layer.prevOp !== opStr) {
        layer.prevOp = opStr;
        card.style.opacity = opStr;
      }
      const zStr = String(1000 - Math.round(abs * 100));
      if (layer.prevZ !== zStr) {
        layer.prevZ = zStr;
        card.style.zIndex = zStr;
      }
      const ptrStr = opacity < 0.08 ? "none" : "auto";
      if (layer.prevPtr !== ptrStr) {
        layer.prevPtr = ptrStr;
        card.style.pointerEvents = ptrStr;
      }
      const stateStr = isActive ? "active" : "rest";
      if (layer.prevState !== stateStr) {
        layer.prevState = stateStr;
        card.dataset.state = stateStr;
      }

      if (!reducedMotion && opacity >= 0.08) {
        const px1 = clamp(-d * 14, -22, 22);
        const px2 = clamp(-d * 24, -34, 34);
        const px3 = clamp(-d * 10, -16, 16);
        if (top) top.style.transform = `translate3d(${px1.toFixed(1)}px, 0, 26px)`;
        if (body) body.style.transform = `translate3d(${px2.toFixed(1)}px, 0, 26px)`;
        if (foot) foot.style.transform = `translate3d(${px3.toFixed(1)}px, 0, 26px)`;
      }
    }
    updateDots(activeIdx);
  };

  const ensureLoop = () => {
    if (animRaf) return;
    lastFrameTime = performance.now();
    const tick = (now) => {
      if (!viewport.isConnected) { animRaf = 0; return; }
      const dt = Math.min(0.032, Math.max(0.004, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      let moving = false;
      if (!isDragging) {
        const diff = targetPos - pos;
        const stiffness = 185;
        const damping = 22;
        const accel = diff * stiffness - vel * damping;
        vel += accel * dt;
        pos += vel * dt;
        if (Math.abs(diff) > 0.0008 || Math.abs(vel) > 0.002) {
          moving = true;
        } else {
          pos = targetPos;
          vel = 0;
          if (n > 2) {
            pos = mod(pos, n);
            targetPos = pos;
          }
        }
        render();
      } else if (dragDirty) {
        dragDirty = false;
        render();
      }

      if (moving || isDragging) {
        animRaf = requestAnimationFrame(tick);
      } else {
        animRaf = 0;
      }
    };
    animRaf = requestAnimationFrame(tick);
  };

  const goTo = (targetIdx, initialVel = 0) => {
    if (n === 1) { index = 0; pos = 0; targetPos = 0; vel = 0; render(); return; }
    if (n > 2) {
      const wrapped = mod(targetIdx, n);
      let diff = wrapped - mod(pos, n);
      if (diff > n / 2) diff -= n;
      if (diff < -n / 2) diff += n;
      targetPos = pos + diff;
      index = wrapped;
    } else {
      targetPos = clamp(targetIdx, 0, n - 1);
      index = targetPos;
    }

    if (reducedMotion) {
      pos = index;
      targetPos = index;
      vel = 0;
      render();
      return;
    }
    vel = clamp(vel + initialVel, -14, 14);
    ensureLoop();
  };

  const prev = () => goTo(index - 1);
  const next = () => goTo(index + 1);

  const prevBtn = controls?.querySelector(".exp-c-prev");
  const nextBtn = controls?.querySelector(".exp-c-next");
  prevBtn?.addEventListener("click", prev);
  nextBtn?.addEventListener("click", next);

  let tracking = false, sx = 0, sy = 0, basePos = 0, lastX = 0, lastT = 0, vx = 0;
  const onPointerDown = (e) => {
    if (n <= 1) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest("[data-save-interest], [data-open-tool], .exp-interest-go, .exp-c-btn")) return;
    clearTimeout(dragResetTimer);
    tracking = true;
    isDragging = false;
    dragDirty = false;
    sx = e.clientX;
    sy = e.clientY;
    lastX = e.clientX;
    lastT = performance.now();
    vx = 0;
    vel = 0;
    basePos = pos;
    track.dataset.dragging = "0";
  };

  const onPointerMove = (e) => {
    if (!tracking) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (!isDragging) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        tracking = false;
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
        isDragging = true;
        track.dataset.dragging = "1";
        ensureLoop();
      } else {
        return;
      }
    }
    const now = performance.now();
    const dt = Math.max(8, now - lastT);
    const instantVx = (e.clientX - lastX) / dt;
    vx = vx * 0.45 + instantVx * 0.55;
    lastX = e.clientX;
    lastT = now;

    const nextPos = basePos - dx / metrics.span;
    pos = n <= 2 ? clamp(nextPos, -0.35, n - 0.65) : nextPos;
    targetPos = pos;
    dragDirty = true;
  };

  const onPointerUp = () => {
    if (!tracking) return;
    tracking = false;
    if (isDragging) {
      isDragging = false;
      dragDirty = false;
      const slideVel = (-vx * 1000) / metrics.span;
      const kick = clamp(slideVel * 0.14, -0.7, 0.7);
      goTo(Math.round(pos + kick), slideVel * 0.45);
      dragResetTimer = setTimeout(() => { track.dataset.dragging = "0"; }, 60);
    }
  };

  const onWheel = (e) => {
    if (n <= 1) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 16) {
      e.preventDefault();
      const now = performance.now();
      if (now < wheelLockUntil) return;
      wheelLockUntil = now + 220;
      if (e.deltaX > 0) next();
      else prev();
    }
  };

  const onViewportKey = (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); next(); }
  };

  track.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerUp, { passive: true });
  viewport.addEventListener("wheel", onWheel, { passive: false });
  viewport.addEventListener("keydown", onViewportKey);

  let spotRaf = 0;
  const cardHandlers = [];
  layers.forEach((layer, i) => {
    const { card, spot } = layer;
    let pendingSpotX = 0, pendingSpotY = 0, spotDirty = false;

    const flushSpot = () => {
      spotRaf = 0;
      if (!spotDirty || !spot) return;
      spotDirty = false;
      spot.style.transform = `translate3d(${pendingSpotX.toFixed(1)}%, ${pendingSpotY.toFixed(1)}%, 0)`;
    };

    const onClick = (e) => {
      if (e.target.closest("[data-save-interest]")) return;
      if (track.dataset.dragging === "1") return;
      const toolBtn = e.target.closest("[data-open-tool]");
      if (toolBtn) {
        if (card.dataset.state !== "active") {
          goTo(i);
          return;
        }
        onOpenCard?.(card, toolBtn);
        return;
      }
      if (e.target.closest(".exp-interest-go")) {
        onOpenCard?.(card);
        return;
      }
      if (card.dataset.state !== "active") {
        goTo(i);
        return;
      }
      onOpenCard?.(card);
    };
    const onKey = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (card.dataset.state !== "active") goTo(i);
        else onOpenCard?.(card);
      }
    };
    const onCardEnter = () => {
      layer.rect = card.getBoundingClientRect();
    };
    const onCardMove = (e) => {
      if (reducedMotion || isDragging || !spot || e.pointerType !== "mouse") return;
      const r = layer.rect || (layer.rect = card.getBoundingClientRect());
      if (!r.width || !r.height) return;
      const nx = clamp((e.clientX - r.left) / r.width, 0, 1);
      const ny = clamp((e.clientY - r.top) / r.height, 0, 1);
      pendingSpotX = (nx - 0.5) * 70;
      pendingSpotY = (ny - 0.5) * 70;
      spotDirty = true;
      if (!spotRaf) spotRaf = requestAnimationFrame(flushSpot);
    };
    const onCardLeave = () => {
      layer.rect = null;
      spotDirty = false;
      if (spot) spot.style.transform = "";
    };
    card.addEventListener("click", onClick);
    card.addEventListener("keydown", onKey);
    card.addEventListener("pointerenter", onCardEnter, { passive: true });
    card.addEventListener("pointermove", onCardMove, { passive: true });
    card.addEventListener("pointerleave", onCardLeave, { passive: true });
    cardHandlers.push({ card, onClick, onKey, onCardEnter, onCardMove, onCardLeave });
  });

  const ro = new ResizeObserver(() => {
    if (!viewport.isConnected) return;
    measure();
    render();
  });
  ro.observe(viewport);

  measure();
  render();

  track._expDestroy = () => {
    cancelAnimationFrame(animRaf);
    cancelAnimationFrame(spotRaf);
    animRaf = 0;
    spotRaf = 0;
    clearTimeout(dragResetTimer);
    ro.disconnect();
    prevBtn?.removeEventListener("click", prev);
    nextBtn?.removeEventListener("click", next);
    track.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    viewport.removeEventListener("wheel", onWheel);
    viewport.removeEventListener("keydown", onViewportKey);
    cardHandlers.forEach(({ card, onClick, onKey, onCardEnter, onCardMove, onCardLeave }) => {
      card.removeEventListener("click", onClick);
      card.removeEventListener("keydown", onKey);
      card.removeEventListener("pointerenter", onCardEnter);
      card.removeEventListener("pointermove", onCardMove);
      card.removeEventListener("pointerleave", onCardLeave);
    });
    track._expDestroy = null;
  };
}

let activeExploreCat = "__all__";

function filterInterestsByCategory(interests = [], categories = [], catId = "__all__") {
  if (!catId || catId === "__all__") return { activeCat: null, items: interests };
  const activeCat = categories.find((c) => c.id === catId) || null;
  if (!activeCat) return { activeCat: null, items: interests };
  const code = String(activeCat.code || "").toUpperCase();
  const items = interests.filter((item) =>
    (item.categories || []).some((c) => String(c).toUpperCase() === code)
  );
  return { activeCat, items };
}

function renderExploreBelowSectionHTML(sec, data) {
  if (!sec || sec.visible === false) return "";
  const styleAttr = buildSectionStyleVars(sec);
  const headHTML = `
    <div class="exp-below-head">
      <div>
        <h2 class="exp-below-title">${esc(sec.title || "Explore Section")}</h2>
        ${sec.subtitle ? `<p class="exp-below-sub">${esc(sec.subtitle)}</p>` : ""}
      </div>
      ${sec.ctaLabel && sec.type === "saved" ? `<button type="button" class="pg-pill-btn" data-exp-link="${esc(sec.ctaLink || "#explore/saved")}">${esc(sec.ctaLabel)}</button>` : ""}
    </div>`;

  if (sec.type === "tools") {
    let tools = data.tools || [];
    if (sec.categoryCode === "PICKED") {
      const idSet = new Set(sec.toolIds || []);
      tools = (sec.toolIds || []).map((id) => tools.find((t) => t.id === id)).filter(Boolean);
      if (!tools.length && !idSet.size) tools = (data.tools || []).slice(0, 4);
    } else if (sec.categoryCode && sec.categoryCode !== "ALL") {
      const code = String(sec.categoryCode).toUpperCase();
      tools = tools.filter((t) => (t.categories || []).some((c) => String(c).toUpperCase() === code));
    }
    return `
      <section class="exp-below-section" style="${styleAttr}">
        ${headHTML}
        ${tools.length
          ? `<div class="exp-below-tools-grid${sec.layout === "row" ? " is-row" : ""}">${tools.map((t) => renderToolCardHTML(t, data.taxonomy, "exp-below-tool-card")).join("")}</div>`
          : `<div class="pg-card pg-empty-mini">No tools match this section filter yet.</div>`}
      </section>`;
  }

  if (sec.type === "spotlight") {
    return `
      <section class="exp-below-section" style="${styleAttr}">
        <div class="exp-below-spotlight">
          <div class="exp-spotlight-media"><img src="${esc(resolveAsset(sec.image || "/images/DESIGN _.jpg"))}" alt="${esc(sec.title)}" onerror="this.style.display='none'"  loading="lazy" decoding="async" /></div>
          <div class="exp-spotlight-copy">
            <h3>${esc(sec.title || "Studio Spotlight")}</h3>
            <p>${esc(sec.subtitle || "")}</p>
          </div>
          ${sec.ctaLabel ? `<button type="button" class="exp-spotlight-cta" data-exp-link="${esc(sec.ctaLink || "#room/create")}">${esc(sec.ctaLabel)} <i class="fa-solid fa-arrow-right"></i></button>` : ""}
        </div>
      </section>`;
  }

  if (sec.type === "resources") {
    const items = Array.isArray(sec.items) ? sec.items : [];
    return `
      <section class="exp-below-section" style="${styleAttr}">
        ${headHTML}
        <div class="exp-below-res-grid">
          ${items.map((it) => `
            <button type="button" class="exp-below-res-card" data-exp-link="${esc(it.link || "#room")}">
              <span class="exp-below-res-ico">${renderFontAwesomeIconHTML(it.icon, "fa-solid fa-bolt")}</span>
              <span class="exp-below-res-copy"><b>${esc(it.label || "Link")}</b><small>${esc(it.desc || "")}</small></span>
            </button>`).join("")}
        </div>
      </section>`;
  }

  if (sec.type === "saved") {
    const saved = getSavedItems();
    const savedTools = (saved.tools || []).map((id) => (data.tools || []).find((t) => t.id === id)).filter(Boolean);
    return `
      <section class="exp-below-section" style="${styleAttr}">
        ${headHTML}
        ${savedTools.length
          ? `<div class="exp-below-tools-grid is-row">${savedTools.map((t) => renderToolCardHTML(t, data.taxonomy, "exp-below-tool-card")).join("")}</div>`
          : `<div class="pg-card pg-empty-mini">Bookmark tools or interest cards to surface your saved picks right here.</div>`}
      </section>`;
  }

  return "";
}

// 9. EXPLORE (Carries main header + Explore hero + Categories + Interests + Custom Sections Below)
const exploreRoute = {
  parentTab: "explore",
  keepHeader: true,
  render: () => {
    const data = getAppData();
    const expCfg = data.exploreConfig || DEFAULT_EXPLORE_CONFIG;
    const categories = data.categories || [];
    const allInterests = data.interests || [];
    const { activeCat, items: filteredInterests } = filterInterestsByCategory(allInterests, categories, activeExploreCat);
    if (!activeCat) activeExploreCat = "__all__";
    const catButtons = [
      `<button type="button" class="hmpg-category-item${activeExploreCat === "__all__" ? " is-active" : ""}" data-exp-cat="__all__">
        <div class="hmpg-cat-bg-layer" aria-hidden="true"><img class="hmpg-cat-bg-img" src="${esc(resolveAsset(DEFAULT_FALLBACK_IMAGE))}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'" /><div class="hmpg-cat-bg-overlay"></div></div>
        <div class="hmpg-cat-content"><span class="hmpg-cat-icon-badge"><i class="fa-solid fa-layer-group"></i></span><span class="hmpg-category-label">All</span></div>
      </button>`,
      ...categories.map((cat) => {
        const catSrc = esc(resolveAsset(cat.src));
        return `<button type="button" class="hmpg-category-item${cat.id === activeExploreCat ? " is-active" : ""}" data-exp-cat="${esc(cat.id)}">
          <div class="hmpg-cat-bg-layer" aria-hidden="true"><img class="hmpg-cat-bg-img" src="${catSrc}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'" /><div class="hmpg-cat-bg-overlay"></div></div>
          <div class="hmpg-cat-content"><img class="hmpg-category-image" src="${catSrc}" alt="${esc(cat.label)}" onerror="this.style.display='none'"  loading="lazy" decoding="async" /><span class="hmpg-category-label">${esc(cat.label)}</span><span class="hmpg-cat-code-tag">${esc(cat.code || "")}</span></div>
        </button>`;
      })
    ].join("");

    const categoriesHTML = expCfg.showCategories !== false ? `
      <section class="exp-categories-section">
        <div class="hmpg-section-head">
          <h2 class="hmpg-categories-title">${esc(expCfg.categoriesTitle || "Categories")}</h2>
          <span class="hmpg-scroll-hint" id="exp-cat-hint" data-default-hint="${esc(expCfg.categoriesHint || "Filter Interests")}">${activeCat ? `${esc(activeCat.label)} • ${filteredInterests.length}` : esc(expCfg.categoriesHint || "Filter Interests")}</span>
        </div>
        <div class="hmpg-categories-viewport exp-categories-viewport" id="exp-categories-viewport" data-overflow="true">
          <div class="hmpg-cat-blur-edge hmpg-blur-left" aria-hidden="true"></div>
          <div class="hmpg-categories-container" id="exp-categories-track">${catButtons}</div>
          <div class="hmpg-cat-blur-edge hmpg-blur-right" aria-hidden="true"></div>
        </div>
      </section>` : "";

    const interestsHTML = expCfg.showInterests !== false ? `
      <section class="exp-interests-section">
        <div class="exp-interests-head">
          <h2 class="exp-interests-title">${esc(expCfg.interestsTitle || "Interests")}</h2>
          <span class="exp-interests-hint">${esc(expCfg.interestsHint || "Swipe or use arrows")} <i class="fa-solid fa-arrow-right"></i></span>
        </div>
        <div class="exp-interests-viewport" id="exp-interests-viewport" tabindex="0" aria-roledescription="carousel" aria-label="${esc(expCfg.interestsTitle || "Interests")}">
          <div class="exp-interests-track${filteredInterests.length ? "" : " is-empty"}" id="exp-interests-track">
            ${filteredInterests.length
              ? filteredInterests.map((item) => renderInterestCardHTML(item, data.tools)).join("")
              : `<div class="pg-card pg-empty-mini">No interests match <b>${esc(activeCat?.label || "this category")}</b>. <button type="button" class="pg-pill-btn" id="exp-reset-cat">Show All</button></div>`}
          </div>
          <div class="exp-c-controls" id="exp-c-controls" aria-label="Interests controls">
            <button type="button" class="exp-c-btn exp-c-prev" aria-label="Previous interest">&#8249;</button>
            <button type="button" class="exp-c-btn exp-c-next" aria-label="Next interest">&#8250;</button>
          </div>
        </div>
        <div class="exp-c-dots" id="exp-c-dots" role="tablist" aria-label="Interests pagination"></div>
      </section>` : "";

    const orbTools = (data.tools || []).filter((t) => t?.src).slice(0, 8);
    const orbSlots = [1, 2, 3, 4, 5, 6, 7, 8];
    const orbsShowcaseHTML = `
      <section class="exp-orbs-showcase" aria-label="Connect and discover studio tools">
        <div class="exp-orbs-actions">
          <button type="button" class="exp-orbs-btn-connect" data-exp-orbs-connect>Connect</button>
          <button type="button" class="exp-orbs-btn-learn" data-exp-orbs-learn>Learn more</button>
        </div>
        <div class="exp-orbs-stage">
          ${orbSlots.map((slot, idx) => {
            const tool = orbTools[idx % Math.max(1, orbTools.length)];
            const src = tool ? esc(resolveAsset(tool.src)) : esc(resolveAsset(DEFAULT_FALLBACK_IMAGE));
            const name = tool ? esc(tool.name || "Studio tool") : "SP-Flow Studio";
            const tid = tool ? esc(tool.id || "") : "";
            return `<button type="button" class="exp-orb exp-orb-${slot}" ${tid ? `data-exp-orb-tool="${tid}"` : ""} aria-label="Open ${name}" title="${name}"><img src="${src}" alt="${name}" loading="lazy" decoding="async" onerror="this.style.display='none'" /></button>`;
          }).join("")}
        </div>
      </section>`;

    const mainSections = expCfg.sectionOrder === "interests-first"
      ? `${interestsHTML}${orbsShowcaseHTML}${categoriesHTML}`
      : `${categoriesHTML}${interestsHTML}${orbsShowcaseHTML}`;

    const belowSectionsHTML = (expCfg.sectionsBelow || [])
      .map((sec) => renderExploreBelowSectionHTML(sec, data))
      .join("");

    const adminActionsHTML = isAdminProfile() ? `
      <div class="exp-hero-admin-bar">
        <button type="button" class="exp-admin-edit-pill" data-exp-edit-tab="explore"><i class="fa-solid fa-sliders"></i> Edit Explore</button>
        <button type="button" class="exp-admin-edit-pill" data-exp-edit-tab="interests"><i class="fa-solid fa-compass"></i> Edit Interests</button>
      </div>` : "";

    return `
      <section class="exp-hero-section">
        <div class="exp-hero-stage">
          <div class="exp-hero-bg" aria-hidden="true"></div>
          <div class="exp-hero-left">
            <div class="exp-hero-title-wrap">
              <span class="exp-hero-aura" aria-hidden="true"></span>
              <h1 class="exp-hero-title">${esc(expCfg.heroTitle || "Explore")}</h1>
            </div>
            ${adminActionsHTML}
          </div>
        </div>
      </section>
      ${mainSections}
      ${belowSectionsHTML}
    `;
  },
  mount: (page, { navigate }) => {
    const catTrack = page.querySelector("#exp-categories-track");
    const catHint = page.querySelector("#exp-cat-hint");
    const viewport = page.querySelector("#exp-interests-viewport");
    const track = page.querySelector("#exp-interests-track");
    const controls = page.querySelector("#exp-c-controls");
    const dotsEl = page.querySelector("#exp-c-dots");

    page.querySelectorAll("[data-exp-edit-tab]").forEach((btn) => btn.addEventListener("click", () => {
      navigate("profile/admin-home", { tab: btn.dataset.expEditTab }, { triggerEl: btn });
    }));

    const data = getAppData();
    page.querySelectorAll(".exp-below-tool-card").forEach((c) => {
      const open = (e) => {
        if (e?.target?.closest?.("[data-save-tool]")) return;
        navigate("tool", { id: c.dataset.toolId }, { triggerEl: c });
      };
      c.addEventListener("click", open);
      c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    });
    page.querySelector("[data-exp-orbs-connect]")?.addEventListener("click", (e) => {
      navigate("profile", {}, { triggerEl: e.currentTarget });
    });
    page.querySelector("[data-exp-orbs-learn]")?.addEventListener("click", (e) => {
      navigate("dev/flow", {}, { triggerEl: e.currentTarget });
    });
    page.querySelectorAll("[data-exp-orb-tool]").forEach((btn) => btn.addEventListener("click", () => {
      navigate("tool", { id: btn.dataset.expOrbTool }, { triggerEl: btn });
    }));
    page.querySelectorAll("[data-exp-link]").forEach((btn) => btn.addEventListener("click", () => {
      safeOpenLink(btn.dataset.expLink, navigate, btn);
    }));

    const openCard = (card, toolBtn) => {
      if (toolBtn?.dataset?.openTool) {
        navigate("tool", { id: toolBtn.dataset.openTool }, { triggerEl: toolBtn });
        return;
      }
      if (!card?.dataset?.interestId) return;
      navigate("explore/interest", { id: card.dataset.interestId }, { triggerEl: card });
    };

    const mountCarousel = () => {
      if (!viewport || !track) return;
      page.querySelector("#exp-reset-cat")?.addEventListener("click", () => applyCategory("__all__"));
      mountInterestsCarousel(viewport, track, controls, dotsEl, openCard);
    };

    const applyCategory = (nextId) => {
      const latest = getAppData();
      activeExploreCat = nextId || "__all__";
      const { activeCat, items } = filterInterestsByCategory(latest.interests || [], latest.categories || [], activeExploreCat);
      if (!activeCat) activeExploreCat = "__all__";
      catTrack?.querySelectorAll("[data-exp-cat]").forEach((el) => {
        el.classList.toggle("is-active", el.dataset.expCat === activeExploreCat);
      });
      const defHint = catHint?.dataset?.defaultHint || "Filter Interests";
      if (catHint) catHint.textContent = activeCat ? `${activeCat.label} • ${items.length}` : defHint;
      if (track) {
        if (typeof track._expDestroy === "function") track._expDestroy();
        track.innerHTML = items.length
          ? items.map((item) => renderInterestCardHTML(item, latest.tools)).join("")
          : `<div class="pg-card pg-empty-mini">No interests match <b>${esc(activeCat?.label || "this category")}</b>. <button type="button" class="pg-pill-btn" id="exp-reset-cat">Show All</button></div>`;
        mountCarousel();
      }
    };

    if (catTrack) {
      bindTrackDragScroll(catTrack);
      catTrack.querySelectorAll("[data-exp-cat]").forEach((btn) => btn.addEventListener("click", () => {
        if (catTrack.dataset.dragging === "1") return;
        const picked = btn.dataset.expCat;
        applyCategory(activeExploreCat === picked && picked !== "__all__" ? "__all__" : picked);
      }));
    }

    mountCarousel();
  },
};

// 10. EXPLORE -> INTEREST DETAIL (Carries main header + feature container + responsible tools)
const exploreInterestRoute = {
  parentTab: "explore",
  keepHeader: true,
  render: ({ params }) => {
    const data = getAppData();
    const interest = (data.interests || []).find((i) => i.id === params?.id) || data.interests?.[0];
    if (!interest) {
      return `
        <div class="pg-card pg-empty-state">
          <h3>Interest Not Found</h3>
          <button type="button" class="pg-primary-btn" data-action="back">Back to Explore</button>
        </div>`;
    }
    const relTools = getToolsForInterest(interest, data.tools);
    const saved = isItemSaved("interests", interest.id);
    return `
      <div class="exp-int-hero" style="${buildInterestStyleVars(interest)}">
        <div class="exp-int-hero-left">
          <button class="pg-icon-btn pg-back-btn" type="button" data-action="back" aria-label="Back to Explore"><i class="fa-solid fa-chevron-left"></i></button>
          <div class="exp-int-title-block">
            <span class="exp-interest-ico">${renderFontAwesomeIconHTML(interest.icon)}</span>
            <div>
              <h1 class="exp-int-title">${esc(interest.label)}</h1>
              <p class="pg-sub">${esc(interest.tagline || "")}</p>
            </div>
          </div>
        </div>
        <button type="button" class="pg-pill-btn" data-save-interest="${esc(interest.id)}">
          <i class="${saved ? "fa-solid" : "fa-regular"} fa-bookmark"></i>
          <span>${saved ? "Saved" : "Save"}</span>
        </button>
      </div>
      <section class="exp-int-feature-stage" style="--int-glow:${esc(interest.glow || "rgba(56,189,248,0.16)")}">
        <p class="exp-int-feature-note"><i class="fa-solid fa-layer-group"></i> <b>${esc(interest.label)}</b> hub ready for your custom modules and workspace features.</p>
        <span class="pg-count-badge">${esc(interest.badge || "Interest")}</span>
      </section>
      <section class="pg-section">
        <div class="pg-sec-head">
          <div>
            <h2 class="pg-h2">Tools for ${esc(interest.label)}</h2>
            <p class="pg-sub">Responsible studio tools connected to this interest</p>
          </div>
          <span class="pg-count-badge">${relTools.length}</span>
        </div>
        ${relTools.length
          ? `<div class="pg-tools-grid">${relTools.map((t) => renderToolCardHTML(t, data.taxonomy, "exp-interest-tool-card")).join("")}</div>`
          : `<div class="pg-card pg-empty-state"><p>No tools linked to ${esc(interest.label)} yet.</p></div>`}
      </section>
    `;
  },
  mount: (page, { back, navigate }) => {
    bindBack(page, back);
    const data = getAppData();
    page.querySelectorAll(".exp-interest-tool-card").forEach((c) => {
      const open = (e) => {
        if (e?.target?.closest?.("[data-save-tool]")) return;
        navigate("tool", { id: c.dataset.toolId }, { triggerEl: c });
      };
      c.addEventListener("click", open);
      c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    });
  },
};

// 11. EXPLORE -> SAVED (Carries main header + saved tools, interests & resources)
const exploreSavedRoute = {
  parentTab: "explore",
  keepHeader: true,
  render: () => {
    const data = getAppData(), saved = getSavedItems();
    const savedTools = saved.tools.map((id) => data.tools.find((t) => t.id === id)).filter(Boolean);
    const savedInterests = saved.interests.map((id) => (data.interests || []).find((i) => i.id === id)).filter(Boolean);
    const savedCats = saved.categories.map((id) => data.categories.find((c) => c.id === id)).filter(Boolean);
    const total = savedTools.length + savedInterests.length + savedCats.length;
    return `
      <div class="exp-saved-head">
        <div class="pg-head-left">
          <button class="pg-icon-btn pg-back-btn" type="button" data-action="back" aria-label="Back to Explore"><i class="fa-solid fa-chevron-left"></i></button>
          <div>
            <h1 class="exp-saved-title">Saved</h1>
            <p class="pg-sub">Your bookmarked tools and resources</p>
          </div>
        </div>
        <div class="pg-head-right">
          <span class="pg-count-badge">${total} saved</span>
          ${total ? `<button type="button" class="pg-ghost-danger" id="exp-clear-saved">Clear All</button>` : ""}
        </div>
      </div>
      ${savedTools.length ? `
        <section class="pg-section">
          <div class="pg-sec-head"><h2 class="pg-h2">Saved Tools</h2><span class="pg-count-badge">${savedTools.length}</span></div>
          <div class="pg-tools-grid">${savedTools.map((t) => renderToolCardHTML(t, data.taxonomy, "exp-saved-tool-card")).join("")}</div>
        </section>` : ""}
      ${savedInterests.length ? `
        <section class="pg-section">
          <div class="pg-sec-head"><h2 class="pg-h2">Saved Interests</h2><span class="pg-count-badge">${savedInterests.length}</span></div>
          <div class="pg-card pg-list">${savedInterests.map((item) => `
            <div class="pg-row" data-open-saved-interest="${esc(item.id)}">
              <span class="exp-interest-ico" style="--int-accent:${esc(item.accent || "#2563eb")};--int-glow:${esc(item.glow || "rgba(59,130,246,0.22)")}">${renderFontAwesomeIconHTML(item.icon)}</span>
              <div class="pg-grow"><b>${esc(item.label)}</b><small>${esc(item.tagline || item.badge || "Interest")}</small></div>
              <button type="button" class="pg-icon-mini is-danger" data-unsave-interest="${esc(item.id)}" aria-label="Remove"><i class="fa-solid fa-xmark"></i></button>
            </div>`).join("")}</div>
        </section>` : ""}
      ${savedCats.length ? `
        <section class="pg-section">
          <div class="pg-sec-head"><h2 class="pg-h2">Saved Categories</h2><span class="pg-count-badge">${savedCats.length}</span></div>
          <div class="pg-card pg-list">${savedCats.map((c) => `
            <div class="pg-row">
              <img src="${esc(c.src)}" alt="" class="pg-ico" style="object-fit:cover" onerror="this.style.display='none'"  loading="lazy" decoding="async" />
              <div class="pg-grow"><b>${esc(c.label)}</b><small>${esc(c.code || "Resource")}</small></div>
              <button type="button" class="pg-icon-mini is-danger" data-unsave-cat="${esc(c.id)}" aria-label="Remove"><i class="fa-solid fa-xmark"></i></button>
            </div>`).join("")}</div>
        </section>` : ""}
      ${!total ? `
        <div class="pg-card pg-empty-state">
          <div class="pg-empty-ico"><i class="fa-regular fa-bookmark"></i></div>
          <h3>No Saved Tools Yet</h3>
          <p>Tap the bookmark icon on any tool or interest card to keep your favorites here.</p>
          <button type="button" class="pg-primary-btn" data-action="back"><i class="fa-solid fa-compass"></i> Back to Explore</button>
        </div>` : ""}
    `;
  },
  mount: (page, { back, navigate, rerender }) => {
    bindBack(page, back);
    const data = getAppData();
    page.querySelectorAll(".exp-saved-tool-card").forEach((c) => c.addEventListener("click", (e) => {
      if (e.target.closest("[data-save-tool]")) return;
      navigate("tool", { id: c.dataset.toolId }, { triggerEl: c });
    }));
    page.querySelectorAll("[data-open-saved-interest]").forEach((row) => row.addEventListener("click", (e) => {
      if (e.target.closest("[data-unsave-interest]")) return;
      navigate("explore/interest", { id: row.dataset.openSavedInterest }, { triggerEl: row });
    }));
    page.querySelectorAll("[data-unsave-interest]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSavedItem("interests", b.dataset.unsaveInterest);
      rerender();
    }));
    page.querySelectorAll("[data-unsave-cat]").forEach((b) => b.addEventListener("click", () => {
      toggleSavedItem("categories", b.dataset.unsaveCat);
      rerender();
    }));
    page.querySelector("#exp-clear-saved")?.addEventListener("click", () => {
      clearSavedItems();
      showToast("Cleared saved items");
      rerender();
    });
  },
};

import { audioStudioRoute } from "./studios/audio/audio-studio-ui.js?v=20261219-device-notifications";
import { devShawnChatRoute } from "./shawn-assistant.js";
import { flowShowcaseRoute } from "./flow-showcase.js";
import { treeLinkRoute } from "./tree-link.js";

export function registerBuiltInRoutes(registerRoute) {
  registerRoute("explore", exploreRoute);
  registerRoute("explore/interest", exploreInterestRoute);
  registerRoute("explore/saved", exploreSavedRoute);
  registerRoute("room", roomRoute);
  registerRoute("room/create", roomCreateRoute);
  registerRoute("room/workspace", roomWorkspaceRoute);
  registerRoute("tool", toolPageRoute);
  registerRoute("audio-studio", audioStudioRoute);
  registerRoute("dev", devRoute);
  registerRoute("dev/flow", flowShowcaseRoute);
  registerRoute("dev/tree-link", treeLinkRoute);
  registerRoute("dev/shawn-chat", devShawnChatRoute);
  registerRoute("profile", profileRoute);
  registerRoute("profile/admin", adminDashboardRoute);
  registerRoute("notifications", notificationCenterRoute);
  registerRoute("profile/admin-notifications", adminNotificationsRoute);
  registerRoute("profile/admin-home", adminHomeRoute);
  registerRoute("profile/pouch", adminPouchRoute);
}

export const pages = { explore: () => exploreRoute.render({}), room: () => roomRoute.render({}), dev: () => devRoute.render({}), profile: () => profileRoute.render({}) };