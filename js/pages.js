// js/pages.js — Room, Dev, Profile, Admin Dashboard, Edit Home Page, & Admin Pouch screens.
import { defaultData, normalizeAppData, getToolCategoriesDisplay, isToolNew, getToolNewDaysLeft, getAcceptedFilesInfo, slugify } from "./data.js";
import { readCache, loadData, saveData, uploadImage, uploadPouchFileToCloud, session, signIn, signOut } from "./db.js";
import {
  getProfile, updateProfile, processAvatarFile, isAdminProfile, setAdminLocal, setSupabaseAdminActive,
  getProjects, getProject, createProject, addFilesToProject, getProjectFileRecord, deleteProjectFile,
  attachToolToProject, updateProjectInfo, deleteProject, getSuggestedRoomTools,
  getPouches, createPouch, deletePouch, addPouchNote, addPouchFiles, getPouchFileRecord,
  setPouchFileCloudUrl, deletePouchItem, formatBytes, formatRelativeTime,
} from "./store.js";

export const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const getAppData = () => readCache() || normalizeAppData(defaultData);

export function showToast(msg, type = "info") {
  let host = document.getElementById("sp-toast-host");
  if (!host) { host = Object.assign(document.createElement("div"), { id: "sp-toast-host", className: "sp-toast-host" }); document.body.appendChild(host); }
  const t = Object.assign(document.createElement("div"), { className: `sp-toast sp-toast-${type}`, textContent: msg });
  host.appendChild(t);
  requestAnimationFrame(() => t.classList.add("is-visible"));
  setTimeout(() => { t.classList.remove("is-visible"); setTimeout(() => t.remove(), 300); }, 2800);
}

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
  return `
    <article class="hmpg-tool-card ${extraClass}" data-tool-id="${esc(tool.id)}" tabindex="0" role="button" aria-label="Open ${esc(tool.name)} in Room">
      ${isToolNew(tool) ? '<span class="hmpg-tool-new">NEW</span>' : ""}
      <div class="hmpg-tool-thumb">
        <img src="${esc(tool.src)}" alt="${esc(tool.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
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
    return head("Room", { rightHtml: `<button type="button" class="pg-pill-btn" data-go="room/create"><i class="fa-solid fa-plus"></i><span>New Project</span></button>` }) + `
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
          const fc = p.files?.length || 0;
          return `<div class="pg-card pg-project-card" data-project-id="${esc(p.id)}" tabindex="0" role="button">
            <div class="pg-project-top"><div><h3 class="pg-project-name">${esc(p.name)}</h3><span class="pg-project-time">${formatRelativeTime(p.updatedAt)}</span></div>
              <button type="button" class="pg-ghost-danger" data-delete-project="${esc(p.id)}" aria-label="Delete project"><i class="fa-regular fa-trash-can"></i></button></div>
            ${p.notes ? `<p class="pg-project-notes">${esc(p.notes)}</p>` : ""}
            <div class="pg-project-tools-row">${used.length ? used.map((t) => `<span class="pg-mini-tool-chip"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'"/> ${esc(t.name)}</span>`).join("") : '<span class="pg-mini-tool-chip">General Workspace</span>'}</div>
            <div class="pg-project-footer">
              <div class="pg-project-files-wrap"><span class="pg-file-count"><i class="fa-solid fa-folder-open"></i> ${fc} file${fc === 1 ? "" : "s"}</span>${(p.files || []).slice(0, 3).map((f) => `<span class="pg-file-mini"><i class="fa-regular fa-file"></i> ${esc(f.name)}</span>`).join("")}</div>
              <span class="pg-open-arrow">Open <i class="fa-solid fa-arrow-right"></i></span>
            </div></div>`;
        }).join("")}</div>` : `<div class="pg-card pg-empty-state"><div class="pg-empty-ico"><i class="fa-solid fa-cubes"></i></div><h3>No projects yet</h3><p>Pick any tool above or tap New Project to create your workspace and store files locally.</p><button type="button" class="pg-primary-btn" data-go="room/create"><i class="fa-solid fa-plus"></i> Create First Project</button></div>`}
      </section>`;
  },
  mount: (page, { navigate, rerender }) => {
    page.querySelectorAll(".pg-room-tool-card").forEach((c) => c.addEventListener("click", () => navigate("room/create", { tool: c.dataset.toolId }, { triggerEl: c })));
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
  render: ({ params }) => {
    const data = getAppData(), pre = params?.tool || "", sel = data.tools.find((t) => t.id === pre) || null;
    const info = getAcceptedFilesInfo(sel || data.tools[0], data.taxonomy);
    return head("Create Project", { backBtn: true }) + `
      <form id="pg-create-project-form" class="pg-form-stack">
        <div class="pg-card pg-form-card">
          <label class="pg-label">1. Select Tool(s) for this Project</label>
          <p class="pg-hint">Uploaded files stay bound locally inside this project for any linked tool.</p>
          <div class="pg-tool-selector">${data.tools.map((t) => `<button type="button" class="pg-tool-chip-select ${t.id === pre ? "is-selected" : ""}" data-select-tool="${esc(t.id)}"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'"/><span>${esc(t.name)}</span><em class="pg-chip-code">${esc((t.categories || [])[0] || "GEN")}</em></button>`).join("")}</div>
        </div>
        <div class="pg-card pg-form-card">
          <label class="pg-label" for="pg-proj-name">2. Project Info</label>
          <input id="pg-proj-name" class="pg-input" type="text" required placeholder="${sel ? `e.g. ${esc(sel.name)} Session 01` : "e.g. Midnight Beat / Brand Scene"}" />
          <textarea id="pg-proj-notes" class="pg-input pg-textarea" rows="2" placeholder="Optional project brief, tempo, notes..."></textarea>
        </div>
        <div class="pg-card pg-form-card">
          <label class="pg-label">3. Upload Project Files (Saved Locally)</label>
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

    const refreshGuidance = () => {
      const active = data.tools.filter((t) => selected.has(t.id)), exts = new Set(), hints = [];
      active.forEach((t) => { const i = getAcceptedFilesInfo(t, data.taxonomy); i.extensions.forEach((e) => exts.add(e)); hints.push(`${t.name}: ${i.hintText}`); });
      const list = Array.from(exts);
      gTxt.textContent = active.length ? hints.join(" • ") : "Select a tool above for recommended file formats, or attach any files.";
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
      selected.has(id) ? selected.delete(id) : selected.add(id);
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
        const proj = await createProject({ name, notes, toolIds: Array.from(selected), files: staged });
        showToast(`Project "${proj.name}" saved locally`);
        navigate("room/workspace", { project: proj.id });
      } catch (err) {
        showToast("Failed: " + err.message, "error"); btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rocket"></i> Create &amp; Open in Room';
      }
    });
  },
};

// 3. ROOM WORKSPACE SHELL
const roomWorkspaceRoute = {
  parentTab: "room",
  render: ({ params }) => {
    const project = getProject(params?.project), data = getAppData();
    if (!project) return head("Workspace", { backBtn: true }) + `<div class="pg-card pg-empty-state"><h3>Project not found</h3><p>This project may have been removed from local storage.</p><button type="button" class="pg-primary-btn" data-go="room">Back to Room</button></div>`;
    const used = (project.toolIds || []).map((id) => data.tools.find((t) => t.id === id)).filter(Boolean);
    const avail = data.tools.filter((t) => !(project.toolIds || []).includes(t.id));
    return head(project.name, { backBtn: true }) + `
      <section class="pg-card pg-ws-hero">
        <div class="pg-ws-meta"><span class="pg-status-dot"></span><span>Local Workspace • Updated ${formatRelativeTime(project.updatedAt)}</span></div>
        <div class="pg-ws-title-row"><input id="pg-ws-name" class="pg-ws-title-input" value="${esc(project.name)}" /><button type="button" id="pg-ws-save-meta" class="pg-pill-btn">Save Info</button></div>
        <textarea id="pg-ws-notes" class="pg-input pg-textarea" rows="2" placeholder="Project notes...">${esc(project.notes || "")}</textarea>
      </section>
      <section class="pg-section">
        <div class="pg-sec-head"><div><h2 class="pg-h2">Project Files</h2><p class="pg-sub">Stored offline inside IndexedDB</p></div>
          <label class="pg-pill-btn"><i class="fa-solid fa-plus"></i> Add Files<input type="file" id="pg-ws-add-files" multiple hidden /></label></div>
        <div class="pg-card pg-list">${project.files?.length ? project.files.map((f) => `
          <div class="pg-row"><span class="pg-ico"><i class="fa-regular fa-file"></i></span><span class="pg-grow"><b>${esc(f.name)}</b><small>${formatBytes(f.size)} • ${esc(f.type || "file")}</small></span>
            <div class="pg-row-actions">
              <button type="button" class="pg-icon-mini" data-preview-file="${esc(f.id)}"><i class="fa-regular fa-eye"></i></button>
              <button type="button" class="pg-icon-mini" data-download-file="${esc(f.id)}"><i class="fa-solid fa-download"></i></button>
              <button type="button" class="pg-icon-mini is-danger" data-del-file="${esc(f.id)}"><i class="fa-regular fa-trash-can"></i></button>
            </div></div>`).join("") : `<div class="pg-empty-mini">No files yet. Tap <b>Add Files</b> above to upload assets.</div>`}</div>
        <div id="pg-ws-preview-box" class="pg-card pg-preview-box" style="display:none"></div>
      </section>
      <section class="pg-section">
        <div class="pg-sec-head"><div><h2 class="pg-h2">Tool Execution Dock</h2><p class="pg-sub">Processing interface ready for future studio execution modules</p></div></div>
        <div class="pg-ws-tools-deck">${used.map((t) => `<div class="pg-card pg-ws-tool-module"><div class="pg-ws-mod-head"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'"/><div><strong>${esc(t.name)}</strong>${renderToolPillsHTML(t, data.taxonomy)}</div></div>
          <div class="pg-ws-mod-stage"><span><i class="fa-solid fa-wave-square"></i> Studio engine slot ready for <b>${esc(t.name)}</b></span><em class="pg-chip">Ready</em></div></div>`).join("")}</div>
        ${avail.length ? `<div class="pg-attach-bar"><span>Attach another tool:</span><select id="pg-ws-attach-select" class="pg-input pg-select-sm"><option value="">Choose tool...</option>${avail.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select><button type="button" id="pg-ws-attach-btn" class="pg-pill-btn">Attach</button></div>` : ""}
      </section>`;
  },
  mount: (page, { params, back, rerender }) => {
    bindBack(page, back);
    const pid = params?.project;
    if (!pid) return;
    page.querySelector("#pg-ws-save-meta")?.addEventListener("click", () => { updateProjectInfo(pid, { name: page.querySelector("#pg-ws-name").value, notes: page.querySelector("#pg-ws-notes").value }); showToast("Project info saved"); });
    page.querySelector("#pg-ws-add-files")?.addEventListener("change", async (e) => { const f = Array.from(e.target.files || []); if (f.length) { await addFilesToProject(pid, f); showToast(`Added ${f.length} file(s)`); rerender(); } });
    page.querySelector("#pg-ws-attach-btn")?.addEventListener("click", () => { const v = page.querySelector("#pg-ws-attach-select")?.value; if (v) { attachToolToProject(pid, v); showToast("Tool attached"); rerender(); } });
    page.querySelectorAll("[data-del-file]").forEach((b) => b.addEventListener("click", async () => { await deleteProjectFile(pid, b.dataset.delFile); showToast("File removed"); rerender(); }));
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
      if (t.startsWith("image/")) body = `<img src="${url}" class="pg-preview-media" />`;
      else if (t.startsWith("audio/")) body = `<audio controls src="${url}" style="width:100%"></audio>`;
      else if (t.startsWith("video/")) body = `<video controls src="${url}" class="pg-preview-media"></video>`;
      else if (t.startsWith("text/") || /\.(json|js|ts|css|html|md|txt|svg)$/i.test(rec.name)) body = `<pre class="pg-preview-code">${esc((await rec.blob.text()).slice(0, 6000))}</pre>`;
      box.innerHTML = `<div class="pg-preview-head"><b>${esc(rec.name)}</b><button type="button" class="pg-icon-mini" id="pg-close-pv"><i class="fa-solid fa-xmark"></i></button></div>${body}`;
      box.style.display = "block";
      box.querySelector("#pg-close-pv").addEventListener("click", () => { box.style.display = "none"; URL.revokeObjectURL(url); });
    }));
  },
};

// 4. DEV PAGE
const resources = [
  { icon: "fa-solid fa-book", name: "MDN Web Docs", note: "HTML, CSS and JS reference", href: "https://developer.mozilla.org" },
  { icon: "fa-solid fa-check-double", name: "Can I use", note: "Browser support tables", href: "https://caniuse.com" },
  { icon: "fa-solid fa-icons", name: "Font Awesome", note: "Icon search", href: "https://fontawesome.com/icons" },
  { icon: "fa-solid fa-bolt", name: "web.dev", note: "Performance and PWA guides", href: "https://web.dev" },
  { icon: "fa-brands fa-github", name: "GitHub", note: "Your repositories", href: "https://github.com/shawnpita" },
];
const devTools = [
  { icon: "fa-solid fa-terminal", name: "Console", note: "Run snippets" },
  { icon: "fa-solid fa-palette", name: "Colors", note: "Pick and convert" },
  { icon: "fa-solid fa-bezier-curve", name: "Easing", note: "Curve playground" },
  { icon: "fa-solid fa-bug", name: "Debug", note: "Logs and checks" },
];
const devRoute = {
  parentTab: "dev",
  render: () => head("Dev") + `<h2 class="pg-h2">Resources</h2><div class="pg-card pg-list">${resources.map((t) => `<a class="pg-row" href="${esc(t.href)}" target="_blank" rel="noopener"><span class="pg-ico"><i class="${esc(t.icon)}"></i></span><span class="pg-grow"><b>${esc(t.name)}</b><small>${esc(t.note)}</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></a>`).join("")}</div><h2 class="pg-h2" style="margin-top:18px">Tools</h2><div class="pg-grid">${devTools.map((t) => `<button type="button" class="pg-card pg-tile"><span class="pg-ico"><i class="${esc(t.icon)}"></i></span><strong>${esc(t.name)}</strong><small>${esc(t.note)}</small><em class="pg-chip">Soon</em></button>`).join("")}</div>`,
};

// 5. PROFILE PAGE
const profileRoute = {
  parentTab: "profile",
  render: () => {
    const profile = getProfile(), dark = document.documentElement.classList.contains("hmpg-dark-mode"), adminOn = isAdminProfile(), pouches = getPouches();
    return head("Profile") + `
      <section class="pg-card pg-profile">
        <label class="pg-avatar-picker" title="Choose profile icon">
          <input type="file" id="pg-avatar-input" accept="image/*" hidden />
          ${profile.avatarDataUrl ? `<img class="pg-avatar" src="${esc(profile.avatarDataUrl)}" alt="Profile Icon" />` : `<div class="pg-avatar pg-avatar-placeholder">${avatarPlaceholderSvg}</div>`}
          <span class="pg-avatar-cam"><i class="fa-solid fa-camera"></i></span>
        </label>
        <div class="pg-profile-meta">
          <div class="pg-profile-name-row"><b>${esc(profile.name)}</b>${adminOn ? '<span class="pg-admin-badge"><i class="fa-solid fa-shield-halved"></i> Admin</span>' : ""}</div>
          <small>${esc(profile.email)}</small>
          <div class="pg-profile-btns">
            <label class="hmpg-profile-btn" for="pg-avatar-input">Choose Icon</label>
            ${profile.avatarDataUrl ? `<button type="button" id="pg-reset-avatar" class="pg-ghost-btn">Use Placeholder</button>` : ""}
          </div>
        </div>
      </section>
      <section class="pg-card pg-list" style="margin-top:14px">
        <div class="pg-row"><span class="pg-ico"><i class="fa-solid fa-user-pen"></i></span><span class="pg-grow"><input id="pg-edit-name" class="pg-inline-input" value="${esc(profile.name)}" placeholder="Display name" /><input id="pg-edit-email" class="pg-inline-input pg-inline-sub" value="${esc(profile.email)}" placeholder="Email / Handle" /></span><button type="button" id="pg-save-profile" class="pg-pill-btn">Save</button></div>
        <div class="pg-row"><span class="pg-ico"><i class="fa-solid fa-moon"></i></span><span class="pg-grow"><b>Dark mode</b><small>Syncs across Studio &amp; Offline page</small></span><label class="hmpg-switch"><input type="checkbox" id="pg-theme" ${dark ? "checked" : ""} onclick="toggleTheme()" /><span class="hmpg-slider"></span></label></div>
      </section>
      ${adminOn ? `
        <section class="pg-section" style="margin-top:20px">
          <div class="pg-sec-head">
            <div><h2 class="pg-h2">Admin Studio</h2><p class="pg-sub">Backend controls &amp; private vault on your Admin Profile</p></div>
            <button type="button" id="pg-quick-create-pouch" class="pg-pill-btn pg-accent-pill"><i class="fa-solid fa-vault"></i> New Pouch</button>
          </div>
          <div class="pg-card pg-list">
            <button type="button" class="pg-row" data-go="profile/admin"><span class="pg-ico pg-ico-accent"><i class="fa-solid fa-gauge-high"></i></span><span class="pg-grow"><b>Admin Dashboard</b><small>Customize Home, inspect routes &amp; cloud sync</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
            <button type="button" class="pg-row" data-go="profile/admin-home"><span class="pg-ico pg-ico-blue"><i class="fa-solid fa-sliders"></i></span><span class="pg-grow"><b>Edit Home Page</b><small>Tools, categories, slideshow &amp; NEW labels</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
            <button type="button" class="pg-row" data-go="profile/pouch"><span class="pg-ico pg-ico-purple"><i class="fa-solid fa-box-archive"></i></span><span class="pg-grow"><b>Admin File Pouch</b><small>${pouches.length} pouch${pouches.length === 1 ? "" : "es"} — store info &amp; files</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
            <button type="button" class="pg-row" id="pg-lock-admin"><span class="pg-ico"><i class="fa-solid fa-lock"></i></span><span class="pg-grow"><b>Lock Admin Profile</b><small>Switch back to standard user view</small></span></button>
          </div>
        </section>` : `
        <section class="pg-card pg-list" style="margin-top:14px">
          <button type="button" class="pg-row" onclick="openDashboardModal()"><span class="pg-ico"><i class="fa-solid fa-shield-halved"></i></span><span class="pg-grow"><b>Admin Profile Access</b><small>Unlock Dashboard, Edit Home &amp; File Pouch</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>
        </section>`}`;
  },
  mount: (page, { navigate, rerender }) => {
    page.querySelector("#pg-avatar-input")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try { await processAvatarFile(f); showToast("Profile icon updated across navigation"); rerender(); }
      catch (err) { showToast("Icon error: " + err.message, "error"); }
    });
    page.querySelector("#pg-reset-avatar")?.addEventListener("click", () => { updateProfile({ avatarDataUrl: "" }); showToast("Reverted to placeholder"); rerender(); });
    page.querySelector("#pg-save-profile")?.addEventListener("click", () => {
      updateProfile({ name: page.querySelector("#pg-edit-name").value.trim() || "Shawn Pita", email: page.querySelector("#pg-edit-email").value.trim() });
      showToast("Profile saved");
    });
    page.querySelector("#pg-quick-create-pouch")?.addEventListener("click", () => navigate("profile/pouch", { create: "1" }));
    page.querySelector("#pg-lock-admin")?.addEventListener("click", async () => { setAdminLocal(false); setSupabaseAdminActive(false); await signOut(); showToast("Admin mode locked"); rerender(); });
  },
};

const renderAdminGate = (title) => head(title, { backBtn: true }) + `<div class="pg-card pg-empty-state"><div class="pg-empty-ico"><i class="fa-solid fa-lock"></i></div><h3>Admin Profile Required</h3><p>Unlock with your Admin passcode or sign in with Supabase Admin to manage app pages.</p><button type="button" class="pg-primary-btn" onclick="openDashboardModal()">Unlock Admin Access</button></div>`;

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
        <button type="button" class="pg-card pg-admin-tile" data-go="profile/admin-home"><div class="pg-ico pg-ico-blue"><i class="fa-solid fa-wand-magic-sparkles"></i></div><strong>Edit Home Page</strong><small>Slideshow cards, categories, tools, page links &amp; NEW badges</small></button>
        <button type="button" class="pg-card pg-admin-tile" data-go="profile/pouch"><div class="pg-ico pg-ico-accent"><i class="fa-solid fa-vault"></i></div><strong>Admin File Pouch</strong><small>Create private info &amp; file pouches (${pouches.length} active)</small></button>
        <button type="button" class="pg-card pg-admin-tile" data-go="room"><div class="pg-ico pg-ico-purple"><i class="fa-solid fa-cubes"></i></div><strong>Room &amp; Projects</strong><small>Inspect suggested tool logic &amp; local workspace projects</small></button>
      </div>
      <h2 class="pg-h2">Supabase Cloud Publishing</h2>
      <section class="pg-card pg-form-card" id="pg-sb-auth-card"><div id="pg-sb-auth-body">Checking authentication status...</div></section>
      <h2 class="pg-h2" style="margin-top:18px">Registered App Routes</h2>
      <div class="pg-card pg-list" id="pg-routes-inspector"></div>`;
  },
  mount: async (page, { back, rerender }) => {
    bindBack(page, back);
    if (!isAdminProfile()) return;
    const statusBadge = page.querySelector("#pg-sb-status"), authBody = page.querySelector("#pg-sb-auth-body"), routesBox = page.querySelector("#pg-routes-inspector");
    const descs = { home: "Main Studio Home & Tools Carousel", room: "Suggested Tools & Local Projects", "room/create": "Project Builder & File Binding", "room/workspace": "Project Assets & Processing Dock", dev: "Developer Resources & Tools", profile: "User Identity, Avatar & Admin Gate", "profile/admin": "Admin Control Center", "profile/admin-home": "Live Home Page & Tool Editor", "profile/pouch": "Admin Private File & Info Pouch" };
    const routes = [{ path: "home", desc: descs.home }, ...(window.spRouter?.getRegisteredRoutes?.() || []).map((r) => ({ path: r.name, desc: descs[r.name] || `Tab module (${r.parentTab})` }))];
    routesBox.innerHTML = routes.map((r) => `<button type="button" class="pg-row" data-go="${esc(r.path)}"><span class="pg-ico"><i class="fa-solid fa-route"></i></span><span class="pg-grow"><b>#${esc(r.path)}</b><small>${esc(r.desc)}</small></span><i class="fa-solid fa-chevron-right pg-chev"></i></button>`).join("");

    const sbSess = await session();
    if (sbSess) {
      statusBadge.className = "pg-sync-badge is-online"; statusBadge.innerHTML = '<i class="fa-solid fa-cloud-check"></i> Cloud Synced';
      authBody.innerHTML = `<div class="pg-sb-signed"><div><b>Signed in as ${esc(sbSess.user?.email || "Admin")}</b><small>Edits publish globally to Supabase and Storage.</small></div><button type="button" id="pg-sb-signout" class="pg-ghost-danger">Sign Out</button></div>`;
      authBody.querySelector("#pg-sb-signout")?.addEventListener("click", async () => { await signOut(); setSupabaseAdminActive(false); showToast("Signed out"); rerender(); });
    } else {
      statusBadge.className = "pg-sync-badge is-local"; statusBadge.innerHTML = '<i class="fa-solid fa-laptop-file"></i> Local Mode';
      authBody.innerHTML = `<form id="pg-sb-signin-form"><p class="pg-hint">Sign in with your Supabase Admin email &amp; password to publish Home edits globally.</p><div class="pg-two-col"><input type="email" id="pg-sb-email" class="pg-input" placeholder="Admin email" required /><input type="password" id="pg-sb-pass" class="pg-input" placeholder="Supabase password" required /></div><div class="pg-form-row-end"><button type="submit" class="pg-primary-btn">Connect Supabase Cloud</button></div></form>`;
      authBody.querySelector("#pg-sb-signin-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        try { await signIn(authBody.querySelector("#pg-sb-email").value.trim(), authBody.querySelector("#pg-sb-pass").value); setSupabaseAdminActive(true); showToast("Connected to Supabase Cloud"); rerender(); }
        catch (err) { showToast("Sign-in failed: " + err.message, "error"); }
      });
    }
  },
};

// 7. EDIT HOME PAGE IN PROFILE (profile/admin-home)
const adminHomeRoute = {
  parentTab: "profile",
  render: () => {
    if (!isAdminProfile()) return renderAdminGate("Edit Home Page");
    return head("Edit Home Page", { backBtn: true, rightHtml: `<button type="button" id="pg-ah-undo" class="pg-ghost-btn">Undo</button><button type="button" id="pg-ah-save" class="pg-pill-btn pg-accent-pill"><i class="fa-solid fa-floppy-disk"></i> Save</button>` }) + `
      <div class="pg-tabs"><button type="button" class="pg-tab is-active" data-ah-tab="tools">Tools</button><button type="button" class="pg-tab" data-ah-tab="categories">Categories</button><button type="button" class="pg-tab" data-ah-tab="slideshow">Slideshow</button></div>
      <div id="pg-ah-body"></div>`;
  },
  mount: (page, { back }) => {
    bindBack(page, back);
    if (!isAdminProfile()) return;
    let draft = structuredClone(getAppData()), backup = structuredClone(draft), activeTab = "tools", editIdx = -1;
    loadData().then((latest) => { if (JSON.stringify(latest) !== JSON.stringify(backup)) { draft = structuredClone(latest); backup = structuredClone(latest); renderTab(); } });

    const body = page.querySelector("#pg-ah-body"), tabs = page.querySelectorAll("[data-ah-tab]");
    tabs.forEach((t) => t.addEventListener("click", () => { activeTab = t.dataset.ahTab; tabs.forEach((x) => x.classList.toggle("is-active", x === t)); renderTab(); }));
    const renderTab = () => (activeTab === "tools" ? renderTools() : activeTab === "categories" ? renderCats() : renderSlides());

    function renderTools() {
      const ed = editIdx >= 0 ? draft.tools[editIdx] : null, selCats = new Set(ed ? ed.categories : ["AUD"]);
      body.innerHTML = `
        <div class="pg-card pg-form-card">
          <h3 class="pg-h3">${ed ? `Edit Tool: ${esc(ed.name)}` : "Deploy New Tool Card"}</h3>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Tool Name</label><input id="ah-t-name" class="pg-input" value="${esc(ed?.name || "")}" placeholder="e.g. Synth Lab Pro" /></div>
            <div><label class="pg-mini-label">Page Link / Route</label><input id="ah-t-link" class="pg-input" value="${esc(ed?.pageLink || "")}" placeholder="#room/create?tool=..." /></div>
          </div>
          <div class="pg-two-col">
            <div><label class="pg-mini-label">Tool Image (Upload or URL)</label><input id="ah-t-img" class="pg-input" value="${esc(ed?.src || "")}" placeholder="/images/..." /><input type="file" id="ah-t-file" accept="image/*" class="pg-file-input-sm" /></div>
            <div><label class="pg-mini-label">Accepted File Types</label><input id="ah-t-acc" class="pg-input" value="${esc(ed?.acceptedFiles || "")}" placeholder=".wav,.mp3,.mid (blank = auto)" /></div>
          </div>
          <label class="pg-mini-label">Categories (up to 3 — remaining card slots auto-show dimmed possible codes)</label>
          <div class="pg-cat-picker">${draft.taxonomy.map((t) => `<button type="button" class="pg-cat-pick-btn ${selCats.has(t.code) ? "is-selected" : ""}" data-pick-code="${esc(t.code)}"><b>${esc(t.code)}</b><span>${esc(t.label)}</span></button>`).join("")}</div>
          <div class="pg-form-row-end">${ed ? `<button type="button" id="ah-t-cancel" class="pg-ghost-btn">Cancel</button>` : ""}<button type="button" id="ah-t-save" class="pg-primary-btn"><i class="fa-solid fa-plus"></i> ${ed ? "Update Tool" : "Add Tool (30-Day NEW Badge)"}</button></div>
        </div>
        <h3 class="pg-h2" style="margin-top:18px">Deployed Tools (${draft.tools.length})</h3>
        <div class="pg-admin-list">${draft.tools.map((tool, i) => {
          const isNew = isToolNew(tool), days = getToolNewDaysLeft(tool);
          return `<div class="pg-card pg-admin-item"><img src="${esc(tool.src)}" alt="" class="pg-admin-thumb" onerror="this.style.display='none'"/>
            <div class="pg-admin-item-info"><div class="pg-admin-item-head"><strong>${esc(tool.name)}</strong>${isNew ? `<span class="pg-new-pill">NEW • ${days}d left</span>` : `<span class="pg-muted-pill">${tool.hideNewBadge ? "NEW dismissed" : "Standard"}</span>`}</div>
              <small class="pg-mono">${esc(tool.pageLink || "#room/create")}</small>
              <div style="margin-top:6px">${renderToolPillsHTML(tool, draft.taxonomy)}</div></div>
            <div class="pg-admin-item-actions"><button type="button" class="pg-pill-btn" data-toggle-new="${i}">${isNew ? "Remove NEW" : "Mark NEW"}</button><button type="button" class="pg-pill-btn" data-edit-tool="${i}"><i class="fa-solid fa-pen"></i></button><button type="button" class="pg-ghost-danger" data-del-tool="${i}"><i class="fa-regular fa-trash-can"></i></button></div></div>`;
        }).join("")}</div>`;

      body.querySelectorAll("[data-pick-code]").forEach((b) => b.addEventListener("click", () => {
        const c = b.dataset.pickCode;
        if (selCats.has(c)) { if (selCats.size > 1) selCats.delete(c); }
        else { if (selCats.size >= 3) selCats.delete(selCats.values().next().value); selCats.add(c); }
        body.querySelectorAll("[data-pick-code]").forEach((x) => x.classList.toggle("is-selected", selCats.has(x.dataset.pickCode)));
      }));
      body.querySelector("#ah-t-file")?.addEventListener("change", async (e) => { if (e.target.files?.[0]) { body.querySelector("#ah-t-img").value = await smartUploadImage(e.target.files[0]); showToast("Image ready"); } });
      body.querySelector("#ah-t-cancel")?.addEventListener("click", () => { editIdx = -1; renderTools(); });
      body.querySelector("#ah-t-save")?.addEventListener("click", () => {
        const name = body.querySelector("#ah-t-name").value.trim(), src = body.querySelector("#ah-t-img").value.trim() || "/images/icon.jpeg";
        if (!name) return showToast("Enter a tool name", "error");
        const id = ed ? ed.id : `${slugify(name)}-${Date.now().toString(36).slice(-4)}`;
        const obj = { id, name, src, categories: Array.from(selCats).slice(0, 3), pageLink: body.querySelector("#ah-t-link").value.trim() || `#room/create?tool=${id}`, acceptedFiles: body.querySelector("#ah-t-acc").value.trim(), createdAt: ed ? ed.createdAt : Date.now(), hideNewBadge: ed ? ed.hideNewBadge : false };
        if (ed) { draft.tools[editIdx] = obj; editIdx = -1; showToast(`Updated "${name}"`); } else { draft.tools.push(obj); showToast(`Added "${name}" with 30d NEW badge`); }
        renderTools();
      });
      body.querySelectorAll("[data-toggle-new]").forEach((b) => b.addEventListener("click", () => {
        const t = draft.tools[Number(b.dataset.toggleNew)];
        if (isToolNew(t)) t.hideNewBadge = true; else { t.hideNewBadge = false; t.createdAt = Date.now(); }
        renderTools();
      }));
      body.querySelectorAll("[data-edit-tool]").forEach((b) => b.addEventListener("click", () => { editIdx = Number(b.dataset.editTool); renderTools(); page.scrollTo({ top: 0, behavior: "smooth" }); }));
      body.querySelectorAll("[data-del-tool]").forEach((b) => b.addEventListener("click", () => { draft.tools.splice(Number(b.dataset.delTool), 1); if (editIdx >= draft.tools.length) editIdx = -1; renderTools(); }));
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
        <div class="pg-admin-list">${draft.categories.map((c, i) => `<div class="pg-card pg-admin-item"><img src="${esc(c.src)}" alt="" class="pg-admin-thumb pg-round-thumb" onerror="this.style.display='none'"/><div class="pg-admin-item-info pg-two-col"><input class="pg-input" data-cl="${i}" value="${esc(c.label)}" /><input class="pg-input" data-cc="${i}" maxlength="4" value="${esc(c.code)}" /></div><div class="pg-admin-item-actions"><label class="pg-pill-btn">Image<input type="file" accept="image/*" data-ci="${i}" hidden /></label><button type="button" class="pg-ghost-danger" data-dc="${i}"><i class="fa-regular fa-trash-can"></i></button></div></div>`).join("")}</div>`;

      body.querySelector("#ah-c-file")?.addEventListener("change", async (e) => { if (e.target.files?.[0]) { body.querySelector("#ah-c-img").value = await smartUploadImage(e.target.files[0]); showToast("Image ready"); } });
      body.querySelector("#ah-c-add")?.addEventListener("click", () => {
        const label = body.querySelector("#ah-c-lbl").value.trim(), code = (body.querySelector("#ah-c-code").value.trim() || label.slice(0, 3)).toUpperCase().slice(0, 4), src = body.querySelector("#ah-c-img").value.trim() || "/images/icon.jpeg", color = body.querySelector("#ah-c-col").value || "#38bdf8";
        if (!label) return showToast("Enter label", "error");
        draft.categories.push({ id: `cat-${slugify(label)}-${Date.now().toString(36).slice(-3)}`, code, label, src, aliases: [label.toLowerCase(), code.toLowerCase()] });
        if (!draft.taxonomy.some((t) => t.code === code)) draft.taxonomy.push({ code, label, color, bg: `${color}28`, border: `${color}66`, accepts: "*", hint: `${label} project files`, aliases: [label.toLowerCase()] });
        renderCats();
      });
      body.querySelectorAll("[data-cl]").forEach((el) => el.addEventListener("change", () => (draft.categories[Number(el.dataset.cl)].label = el.value.trim())));
      body.querySelectorAll("[data-cc]").forEach((el) => el.addEventListener("change", () => (draft.categories[Number(el.dataset.cc)].code = el.value.trim().toUpperCase().slice(0, 4))));
      body.querySelectorAll("[data-ci]").forEach((el) => el.addEventListener("change", async (e) => { if (e.target.files?.[0]) { draft.categories[Number(el.dataset.ci)].src = await smartUploadImage(e.target.files[0]); renderCats(); } }));
      body.querySelectorAll("[data-dc]").forEach((el) => el.addEventListener("click", () => { draft.categories.splice(Number(el.dataset.dc), 1); renderCats(); }));
    }

    function renderSlides() {
      body.innerHTML = `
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
          return `<div class="pg-card pg-admin-item"><img src="${esc(s.src)}" alt="" class="pg-admin-thumb" onerror="this.style.display='none'"/><div class="pg-admin-item-info"><input class="pg-input" data-sa="${i}" value="${esc(s.alt)}" placeholder="Alt text" /><div class="pg-two-col"><input class="pg-input" data-sc="${i}-0-h" value="${esc(c1.heading)}" placeholder="Card 1 Heading" /><input class="pg-input" data-sc="${i}-0-t" value="${esc(c1.text)}" placeholder="Card 1 Text" /></div><div class="pg-two-col"><input class="pg-input" data-sc="${i}-1-h" value="${esc(c2.heading)}" placeholder="Card 2 Heading" /><input class="pg-input" data-sc="${i}-1-t" value="${esc(c2.text)}" placeholder="Card 2 Text" /></div></div><div class="pg-admin-item-actions"><label class="pg-pill-btn">Image<input type="file" accept="image/*" data-si="${i}" hidden /></label><button type="button" class="pg-ghost-danger" data-ds="${i}"><i class="fa-regular fa-trash-can"></i></button></div></div>`;
        }).join("")}</div>`;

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
      body.querySelectorAll("[data-si]").forEach((el) => el.addEventListener("change", async (e) => { if (e.target.files?.[0]) { draft.slideshow[Number(el.dataset.si)].src = await smartUploadImage(e.target.files[0]); renderSlides(); } }));
      body.querySelectorAll("[data-ds]").forEach((el) => el.addEventListener("click", () => { draft.slideshow.splice(Number(el.dataset.ds), 1); renderSlides(); }));
    }

    page.querySelector("#pg-ah-undo")?.addEventListener("click", () => { draft = structuredClone(backup); editIdx = -1; renderTab(); showToast("Reverted unsaved changes"); });
    page.querySelector("#pg-ah-save")?.addEventListener("click", async () => {
      const btn = page.querySelector("#pg-ah-save"); btn.disabled = true;
      try {
        const res = await saveData(draft, { allowLocalOnly: true });
        backup = structuredClone(res.data);
        showToast(res.synced ? "Published to Supabase & updated Home!" : "Saved locally! Connect Supabase in Dashboard to sync globally.");
      } catch (err) { showToast("Save error: " + err.message, "error"); } finally { btn.disabled = false; }
    });
    renderTab();
  },
};

// 8. ADMIN FILE & INFO POUCH (profile/pouch)
const adminPouchRoute = {
  parentTab: "profile",
  render: () => {
    if (!isAdminProfile()) return renderAdminGate("Admin File Pouch");
    const pouches = getPouches();
    return head("Admin Pouch", { backBtn: true }) + `
      <section class="pg-card pg-form-card">
        <h3 class="pg-h3"><i class="fa-solid fa-plus-circle"></i> Create New Pouch</h3>
        <p class="pg-hint">Store private notes, snippets, credentials or raw files inside your Admin vault.</p>
        <div class="pg-two-col"><input id="pouch-new-name" class="pg-input" placeholder="Pouch Name (e.g. Keys, Stems, Configs)" /><input id="pouch-new-desc" class="pg-input" placeholder="Short description (optional)" /></div>
        <div class="pg-form-row-end"><input id="pouch-new-color" type="color" value="#fc7a00" class="pg-color-dot-input" /><button type="button" id="pouch-create-btn" class="pg-primary-btn"><i class="fa-solid fa-vault"></i> Create Pouch</button></div>
      </section>
      <div>${pouches.length ? pouches.map((pouch) => `
        <section class="pg-card pg-pouch-card" style="--pouch-color:${esc(pouch.color || "#fc7a00")}">
          <div class="pg-pouch-head"><div class="pg-pouch-title"><span class="pg-pouch-dot"></span><div><strong>${esc(pouch.name)}</strong><small>${esc(pouch.description || `${pouch.items.length} item(s)`)} • ${formatRelativeTime(pouch.updatedAt)}</small></div></div>
            <button type="button" class="pg-ghost-danger" data-delete-pouch="${esc(pouch.id)}"><i class="fa-regular fa-trash-can"></i></button></div>
          <div class="pg-pouch-actions-bar">
            <label class="pg-pill-btn"><i class="fa-solid fa-file-arrow-up"></i> Add File(s)<input type="file" multiple data-pouch-upload="${esc(pouch.id)}" hidden /></label>
            <button type="button" class="pg-pill-btn" data-toggle-note="${esc(pouch.id)}"><i class="fa-solid fa-note-sticky"></i> Add Info / Note</button>
          </div>
          <div class="pg-pouch-note-composer" id="note-box-${esc(pouch.id)}" style="display:none">
            <input class="pg-input" data-note-title="${esc(pouch.id)}" placeholder="Info title" /><textarea class="pg-input pg-textarea" rows="3" data-note-body="${esc(pouch.id)}" placeholder="Write text, keys, URLs or notes..."></textarea>
            <button type="button" class="pg-primary-btn" data-save-note="${esc(pouch.id)}">Save to Pouch</button>
          </div>
          <div class="pg-pouch-items">${pouch.items.length ? pouch.items.map((item) => item.kind === "note"
            ? `<div class="pg-pouch-item"><div class="pg-pouch-item-head"><span><i class="fa-regular fa-note-sticky"></i> <b>${esc(item.title)}</b></span><div class="pg-row-actions"><button type="button" class="pg-icon-mini" data-copy-note="${esc(item.content)}"><i class="fa-regular fa-copy"></i></button><button type="button" class="pg-icon-mini is-danger" data-del-pouch-item="${esc(pouch.id)}::${esc(item.id)}"><i class="fa-solid fa-xmark"></i></button></div></div><pre class="pg-pouch-note-text">${esc(item.content)}</pre></div>`
            : `<div class="pg-pouch-item"><div class="pg-pouch-item-head"><span><i class="fa-regular fa-file"></i> <b>${esc(item.fileName)}</b> <small>(${formatBytes(item.fileSize)})</small></span><div class="pg-row-actions">${item.cloudUrl ? `<a class="pg-icon-mini" href="${esc(item.cloudUrl)}" target="_blank" rel="noopener"><i class="fa-solid fa-cloud"></i></a>` : `<button type="button" class="pg-icon-mini" data-cloud-pouch-file="${esc(pouch.id)}::${esc(item.id)}" title="Sync to Cloud"><i class="fa-solid fa-cloud-arrow-up"></i></button>`}<button type="button" class="pg-icon-mini" data-dl-pouch-file="${esc(item.id)}"><i class="fa-solid fa-download"></i></button><button type="button" class="pg-icon-mini is-danger" data-del-pouch-item="${esc(pouch.id)}::${esc(item.id)}"><i class="fa-solid fa-xmark"></i></button></div></div></div>`
          ).join("") : `<p class="pg-empty-mini">Pouch empty. Add files or notes above.</p>`}</div>
        </section>`).join("") : `<div class="pg-card pg-empty-state" style="margin-top:14px"><div class="pg-empty-ico"><i class="fa-solid fa-box-open"></i></div><h3>No Admin Pouches Yet</h3><p>Create a pouch above to store files and info securely on your Admin Profile.</p></div>`}</div>`;
  },
  mount: (page, { params, back, rerender }) => {
    bindBack(page, back);
    if (!isAdminProfile()) return;
    if (params?.create === "1") setTimeout(() => page.querySelector("#pouch-new-name")?.focus(), 200);
    page.querySelector("#pouch-create-btn")?.addEventListener("click", () => {
      const name = page.querySelector("#pouch-new-name").value.trim();
      if (!name) return showToast("Enter a pouch name", "error");
      createPouch({ name, description: page.querySelector("#pouch-new-desc").value.trim(), color: page.querySelector("#pouch-new-color").value });
      showToast(`Created pouch "${name}"`); rerender();
    });
    page.querySelectorAll("[data-delete-pouch]").forEach((b) => b.addEventListener("click", async () => { await deletePouch(b.dataset.deletePouch); showToast("Pouch deleted"); rerender(); }));
    page.querySelectorAll("[data-toggle-note]").forEach((b) => b.addEventListener("click", () => { const box = page.querySelector(`#note-box-${b.dataset.toggleNote}`); if (box) box.style.display = box.style.display === "none" ? "grid" : "none"; }));
    page.querySelectorAll("[data-save-note]").forEach((b) => b.addEventListener("click", () => {
      const pid = b.dataset.saveNote, content = page.querySelector(`[data-note-body="${pid}"]`)?.value;
      if (!content?.trim()) return showToast("Enter note text", "error");
      addPouchNote(pid, { title: page.querySelector(`[data-note-title="${pid}"]`)?.value.trim() || "Note", content });
      showToast("Saved to pouch"); rerender();
    }));
    page.querySelectorAll("[data-pouch-upload]").forEach((inp) => inp.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length) { await addPouchFiles(inp.dataset.pouchUpload, files); showToast(`Stored ${files.length} file(s)`); rerender(); }
    }));
    page.querySelectorAll("[data-copy-note]").forEach((b) => b.addEventListener("click", async () => { await navigator.clipboard?.writeText(b.dataset.copyNote); showToast("Copied"); }));
    page.querySelectorAll("[data-dl-pouch-file]").forEach((b) => b.addEventListener("click", async () => {
      const rec = await getPouchFileRecord(b.dataset.dlPouchFile);
      if (!rec?.blob) return showToast("Unavailable", "error");
      const url = URL.createObjectURL(rec.blob), a = Object.assign(document.createElement("a"), { href: url, download: rec.name || "pouch-file" });
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    }));
    page.querySelectorAll("[data-cloud-pouch-file]").forEach((b) => b.addEventListener("click", async () => {
      const [pouchId, itemId] = b.dataset.cloudPouchFile.split("::"), sb = await session();
      if (!sb) return showToast("Sign in to Supabase in Admin Dashboard first", "info");
      const rec = await getPouchFileRecord(itemId);
      if (!rec?.blob) return;
      try { b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; setPouchFileCloudUrl(pouchId, itemId, await uploadPouchFileToCloud(rec.blob)); showToast("Synced to Cloud"); rerender(); }
      catch (err) { showToast("Upload failed: " + err.message, "error"); }
    }));
    page.querySelectorAll("[data-del-pouch-item]").forEach((b) => b.addEventListener("click", async () => {
      const [pid, iid] = b.dataset.delPouchItem.split("::");
      await deletePouchItem(pid, iid); showToast("Removed"); rerender();
    }));
  },
};

export function registerBuiltInRoutes(registerRoute) {
  registerRoute("room", roomRoute);
  registerRoute("room/create", roomCreateRoute);
  registerRoute("room/workspace", roomWorkspaceRoute);
  registerRoute("dev", devRoute);
  registerRoute("profile", profileRoute);
  registerRoute("profile/admin", adminDashboardRoute);
  registerRoute("profile/admin-home", adminHomeRoute);
  registerRoute("profile/pouch", adminPouchRoute);
}

export const pages = { room: () => roomRoute.render({}), dev: () => devRoute.render({}), profile: () => profileRoute.render({}) };