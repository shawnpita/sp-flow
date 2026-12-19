// Project-scoped AI Flow. This panel sits above the normal tool stack and never consumes a tool slot.
import { db, session } from "../../db.js";
import {
  addFilesToProject, getProject, getProjectFileRecord, getUserProjectFiles,
  getProjectAIEmbeddings, saveProjectAIEmbeddings
} from "../../store.js";
import {
  getCompatibleAIActions, splitTextIntoChunks, cosineSimilarity, getProjectFileKind, canFitProjectIndex
} from "./ai-capability-registry.js";

const MAX_TEXT_BYTES = 80 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

function esc(value = "") {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function safeFileStem(name = "project-file") {
  return String(name).replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "project-file";
}

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}


function flowDisplayName(item) {
  return String(item?.label || item?.name || item?.title || item?.interest || "").trim();
}

function flowEscapeRegExp(value) {
  const special = new Set(["\\", ".", "*", "+", "?", "^", "$", "(", ")", "{", "}", "|", "[", "]"]);
  return [...String(value)].map((character) => special.has(character) ? "\\" + character : character).join("");
}

function buildFlowContext(project = {}, tools = [], appData = {}, savedItems = {}) {
  const categoryRows = Array.isArray(appData?.categories) ? appData.categories : [];
  const interestRows = Array.isArray(appData?.interests) ? appData.interests : [];
  const savedCategoryIds = new Set(Array.isArray(savedItems?.categories) ? savedItems.categories : []);
  const savedInterestIds = new Set(Array.isArray(savedItems?.interests) ? savedItems.interests : []);
  const toolCodes = [...new Set((tools || []).flatMap((tool) => tool.categories || []).map((code) => String(code).toUpperCase()))];
  const categories = categoryRows.filter((item) =>
    savedCategoryIds.has(item.id) || toolCodes.includes(String(item.code || "").toUpperCase())
  ).map((item) => ({
    id: String(item.id || ""),
    code: String(item.code || "").toUpperCase(),
    label: flowDisplayName(item)
  })).filter((item) => item.label).slice(0, 12);
  const interests = interestRows.filter((item) => savedInterestIds.has(item.id)).map((item) => ({
    id: String(item.id || ""),
    label: flowDisplayName(item)
  })).filter((item) => item.label).slice(0, 12);
  const terms = [];
  const addTerm = (term, kind, priority) => {
    const clean = String(term || "").trim();
    if (clean.length < 2 || terms.some((item) => item.term.toLowerCase() === clean.toLowerCase())) return;
    terms.push({ term: clean, kind, priority });
  };
  addTerm(project?.name, "project", 100);
  interests.forEach((item) => addTerm(item.label, "interest", 96));
  categories.forEach((item) => addTerm(item.label, "category", savedCategoryIds.has(item.id) ? 94 : 90));
  (tools || []).forEach((tool) => addTerm(tool?.name, "tool", 82));
  toolCodes.forEach((code) => addTerm(code, "category", 76));
  return {
    categories,
    interests,
    toolCodes,
    terms: terms.sort((a, b) => b.priority - a.priority || b.term.length - a.term.length)
  };
}

function highlightFlowText(value, terms = []) {
  const source = String(value ?? "");
  const usable = (terms || []).filter((item) => item?.term)
    .sort((a, b) => String(b.term).length - String(a.term).length);
  if (!usable.length) return esc(source);
  const expression = new RegExp("(" + usable.map((item) => flowEscapeRegExp(item.term)).join("|") + ")", "giu");
  let html = "", cursor = 0;
  for (const match of source.matchAll(expression)) {
    html += esc(source.slice(cursor, match.index));
    const term = usable.find((item) => item.term.toLowerCase() === match[0].toLowerCase());
    const kind = ["project", "interest", "category", "tool"].includes(term?.kind) ? term.kind : "other";
    const importance = Number(term?.priority || 0) >= 96 ? " is-primary" : Number(term?.priority || 0) >= 88 ? " is-secondary" : "";
    html += '<mark class="flow-keyword flow-keyword-' + kind + importance + '">' + esc(match[0]) + "</mark>";
    cursor = match.index + match[0].length;
  }
  html += esc(source.slice(cursor));
  return html;
}

function renderFlowInline(value, terms = []) {
  const links = [];
  const source = String(value ?? "").replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_match, label, href) => {
    const index = links.push('<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + highlightFlowText(label, terms) + "</a>") - 1;
    return "\uE000" + index + "\uE001";
  });
  let html = highlightFlowText(source, terms);
  html = html.replace(/\x60([^\x60]+)\x60/g, "<code>$1</code>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^\*])\*([^\*]+)\*(?!\*)/g, "$1<em>$2</em>");
  html = html.replace(/~~(.+?)~~/g, "<del>$1</del>");
  html = html.replace(/\uE000(\d+)\uE001/g, (_match, index) => links[Number(index)] || "");
  return html;
}

export function renderFlowMarkdown(value, terms = []) {
  const fence = "\x60\x60\x60";
  const chunks = String(value ?? "").replace(/\r\n?/g, "\n").split(new RegExp("(" + fence + "[\\s\\S]*?" + fence + ")", "g"));
  return chunks.map((chunk) => {
    if (chunk.startsWith(fence) && chunk.endsWith(fence)) {
      const body = chunk.slice(3, -3).replace(/^[a-z0-9_-]*\n/i, "");
      return '<pre class="flow-code-block"><code>' + esc(body) + "</code></pre>";
    }
    const lines = chunk.split("\n");
    const blocks = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length;
        blocks.push("<h" + level + ">" + renderFlowInline(heading[2], terms) + "</h" + level + ">");
        index++;
        continue;
      }
      if (/^\s*([-*_])\1\1+\s*$/.test(line)) {
        blocks.push('<hr class="flow-response-rule">');
        index++;
        continue;
      }
      if (/^\s*>\s?/.test(line)) {
        const quote = [];
        while (index < lines.length && /^\s*>\s?/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ""));
        blocks.push("<blockquote>" + quote.map((item) => renderFlowInline(item, terms)).join("<br>") + "</blockquote>");
        continue;
      }
      const unordered = /^\s*[-*+]\s+/.test(line);
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      if (unordered || ordered) {
        const tag = ordered ? "ol" : "ul";
        const items = [];
        while (index < lines.length && (ordered ? /^\s*\d+[.)]\s+/.test(lines[index]) : /^\s*[-*+]\s+/.test(lines[index]))) {
          items.push("<li>" + renderFlowInline(lines[index].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/, ""), terms) + "</li>");
          index++;
        }
        blocks.push("<" + tag + ">" + items.join("") + "</" + tag + ">");
        continue;
      }
      const paragraph = [];
      while (index < lines.length && lines[index].trim() &&
        !/^(#{1,3})\s+/.test(lines[index]) && !/^\s*>\s?/.test(lines[index]) &&
        !/^\s*[-*+]\s+/.test(lines[index]) && !/^\s*\d+[.)]\s+/.test(lines[index])) {
        paragraph.push(lines[index++]);
      }
      blocks.push("<p>" + paragraph.map((item) => renderFlowInline(item, terms)).join("<br>") + "</p>");
    }
    return blocks.join("");
  }).join("");
}

function flowMessageHTML(message, index, terms) {
  const role = message.role === "user" ? "user" : "assistant";
  const label = role === "user" ? "You" : "Flow";
  const content = role === "user"
    ? "<p>" + highlightFlowText(message.content, terms).replace(/\n/g, "<br>") + "</p>"
    : renderFlowMarkdown(message.content, terms);
  const copy = role === "assistant"
    ? '<button type="button" class="flow-message-copy" data-flow-copy="' + index + '" aria-label="Copy Flow response"><i class="fa-regular fa-copy"></i><span>Copy</span></button>'
    : "";
  return '<article class="flow-message flow-message-' + role + (message.kind === "error" ? " is-error" : "") + '">' +
    '<div class="flow-message-top"><span class="flow-message-author">' +
    (role === "assistant" ? '<i class="fa-solid fa-sparkles"></i>' : '<i class="fa-regular fa-user"></i>') +
    label + '</span><span class="flow-message-tools">' + copy + "</span></div>" +
    '<div class="flow-message-body">' + content + "</div></article>";
}

function flowFocusCardKey(details, project = {}) {
  const codes = details?.toolCodes || [];
  if (codes.some((code) => ["IMG", "DSN", "VFX", "3D"].includes(code))) return "direction";
  if (codes.some((code) => ["AUD", "VID"].includes(code))) return "ideas";
  if (codes.some((code) => ["DEV", "CLD"].includes(code))) return "connect";
  if (getUserProjectFiles(project.files).length) return "assets";
  if ((details?.interests || []).length) return "ideas";
  return "brief";
}


function actionOptions(categories, file, vectorsAvailable) {
  return getCompatibleAIActions(categories, file)
    .filter((item) => item.id !== "search_project" || vectorsAvailable)
    .map((item) => `<option value="${esc(item.id)}">${esc(item.label)}</option>`).join("");
}

export function renderProjectAICopilotHTML(project, tools = []) {
  if (!project?.aiCopilotEnabled) {
    return `
      <section class="pg-section">
        <div class="pg-card" style="padding:18px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div style="min-width:220px;flex:1">
            <strong><i class="fa-solid fa-wand-magic-sparkles"></i> Flow</strong>
            <p class="pg-sub" style="margin:5px 0 0">A creative partner for this project, connected to the tools and details you choose to share.</p>
          </div>
          <button type="button" class="pg-primary-btn" id="pg-enable-project-ai"><i class="fa-solid fa-sparkles"></i> Add AI Flow</button>
        </div>
      </section>`;
  }
  const categories = [...new Set(tools.flatMap((tool) => tool.categories || []).map((item) => String(item).toUpperCase()))];
  const files = getUserProjectFiles(project.files);
  const firstFile = files[0] || null;
  const options = actionOptions(categories, firstFile, false);
  return `
    <section class="pg-section" id="pg-project-ai-panel">
      <div class="pg-card flow-shell" style="padding:18px;display:flex;flex-direction:column;gap:12px">
        <div class="flow-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <h2 class="pg-h2" style="margin:0"><i class="fa-solid fa-wand-magic-sparkles"></i> Flow</h2>
            <p class="pg-sub" style="margin:5px 0 0">A clear space to shape ideas, solve problems and move this project forward.</p>
          </div>
          <button type="button" class="pg-icon-mini" id="pg-disable-project-ai" title="Remove Flow from this project" aria-label="Remove Flow"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="flow-context-strip"><span class="flow-project-chip"><i class="fa-solid fa-folder-open"></i><span id="pg-ai-project-name">${esc(project.name || "Untitled project")}</span></span><div class="flow-context-badges" id="pg-ai-context-badges" aria-label="Project categories and interests"></div></div>
        <div class="flow-controls-grid" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px">
          <label class="pg-label">Project file
            <select id="pg-ai-file" class="pg-input pg-select-sm">
              <option value="">No file selected</option>
              ${files.map((file) => `<option value="${esc(file.id)}">${esc(file.name)}</option>`).join("")}
            </select>
          </label>
          <label class="pg-label">Compatible action
            <select id="pg-ai-action" class="pg-input pg-select-sm">${options || '<option value="chat">Ask Flow</option>'}</select>
          </label>
        </div>

        <div class="flow-conversation" id="pg-ai-result-wrap" aria-label="Conversation with Flow" aria-live="polite">
          <div class="flow-welcome" id="pg-ai-welcome">
            <span class="flow-welcome-mark"><i class="fa-solid fa-sparkles"></i></span>
            <div>
              <strong>Start anywhere. Flow will meet you there.</strong>
              <p>Share an idea, explain what feels stuck, or ask about this project.</p>
            </div>
          </div>
          <div id="pg-ai-result" class="flow-message-list"></div>
          <div id="pg-ai-progress" class="flow-progress" hidden role="status" aria-live="polite">
            <span class="flow-progress-orb" aria-hidden="true"><i class="fa-solid fa-sparkles"></i></span>
            <div class="flow-progress-copy"><strong id="pg-ai-progress-label">Taking in your brief</strong><span>Putting the right project details into place.</span></div>
            <div class="flow-progress-track"><span id="pg-ai-progress-bar"></span></div>
          </div>
        </div>
        <div class="flow-composer">
          <label class="pg-label" for="pg-ai-prompt">Your message</label>
          <textarea id="pg-ai-prompt" class="pg-input pg-textarea flow-prompt-input" rows="3" placeholder="Tell Flow what you're building, exploring or trying to solve..." aria-label="Message Flow"></textarea>
          <div class="flow-composer-bottom">
            <label class="flow-context-optin" title="Only fields specifically marked for AI context are included">
              <input type="checkbox" id="pg-ai-include-drafts" checked />
              <span>Include marked tool drafts</span>
            </label>
            <div class="flow-composer-actions">
              <button type="button" class="pg-pill-btn flow-secondary-action" id="pg-ai-improve"><i class="fa-solid fa-wand-magic-sparkles"></i> Shape prompt</button>
              <button type="button" class="pg-pill-btn flow-save-action" id="pg-ai-save" hidden><i class="fa-solid fa-floppy-disk"></i> Save new file</button>
              <button type="button" class="pg-pill-btn flow-apply-action" id="pg-ai-apply" hidden><i class="fa-solid fa-arrow-right-to-bracket"></i> Insert in active tool</button>
              <button type="button" class="pg-primary-btn flow-send-action" id="pg-ai-run"><i class="fa-solid fa-arrow-up"></i><span>Send to Flow</span></button>
            </div>
          </div>
          <span id="pg-ai-status" class="flow-status" role="status" aria-live="polite">Ready when you are.</span>
        </div>
        <section class="flow-capabilities" aria-labelledby="pg-ai-capabilities-title">
          <div class="flow-capabilities-head">
            <div><span class="flow-eyebrow">A LITTLE MORE FLOW</span><h3 id="pg-ai-capabilities-title">Things you can explore</h3></div>
            <span class="flow-planned-label"><i class="fa-regular fa-compass"></i> More on the way</span>
          </div>
          <div class="flow-capability-grid">
            <div class="flow-capability-card" data-flow-capability="direction">
              <span class="flow-capability-icon"><i class="fa-solid fa-compass-drafting"></i></span>
              <span class="flow-capability-copy"><strong>Shape a direction</strong><small>Turn a rough idea into a clear creative direction.</small></span>
              <span class="flow-capability-state">Planned</span>
            </div>
            <div class="flow-capability-card" data-flow-capability="prompt">
              <span class="flow-capability-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></span>
              <span class="flow-capability-copy"><strong>Strengthen prompts</strong><small>Make your intent, style and constraints more precise.</small></span>
              <span class="flow-capability-state">Planned</span>
            </div>
            <div class="flow-capability-card" data-flow-capability="assets">
              <span class="flow-capability-icon"><i class="fa-solid fa-file-circle-check"></i></span>
              <span class="flow-capability-copy"><strong>Understand your assets</strong><small>See how project files fit into the bigger picture.</small></span>
              <span class="flow-capability-state">Planned</span>
            </div>
            <div class="flow-capability-card" data-flow-capability="ideas">
              <span class="flow-capability-icon"><i class="fa-regular fa-lightbulb"></i></span>
              <span class="flow-capability-copy"><strong>Explore your interests</strong><small>Connect your favourite areas to fresh ideas.</small></span>
              <span class="flow-capability-state">Planned</span>
            </div>
            <div class="flow-capability-card" data-flow-capability="connect">
              <span class="flow-capability-icon"><i class="fa-solid fa-link"></i></span>
              <span class="flow-capability-copy"><strong>Connect your tools</strong><small>Plan how the parts of your project could work together.</small></span>
              <span class="flow-capability-state">Planned</span>
            </div>
            <div class="flow-capability-card" data-flow-capability="brief">
              <span class="flow-capability-icon"><i class="fa-solid fa-clipboard-list"></i></span>
              <span class="flow-capability-copy"><strong>Build a clear brief</strong><small>Bring goals, audience and deliverables into focus.</small></span>
              <span class="flow-capability-state">Planned</span>
            </div>
          </div>
          <p class="flow-capabilities-note">These are ideas for Flow's next capabilities. They are previews, not active actions yet.</p>
        </section>
        <p class="pg-sub flow-privacy-note">Only the selected file is sent for a file-specific task. Original files are never overwritten, and you review every output before saving.</p>
      </div>
    </section>`;
}

async function invokeProjectAI(action, payload = {}) {
  const activeSession = await session();
  if (!activeSession?.access_token) {
    throw new Error("Sign in to your SP-Flow account before using Flow.");
  }
  const client = await db();
  const { data, error } = await client.functions.invoke("sp-assistant", {
    body: { mode: "project", action, ...payload }
  });
  if (error) {
    let detail = error.message || "The AI request failed.";
    try {
      const response = error.context;
      if (response && typeof response.clone === "function") {
        const body = await response.clone().json();
        detail = String(body?.error || body?.message || detail);
      }
    } catch { /* Keep the SDK error. */ }
    throw new Error(detail);
  }
  if (data?.ok === false) throw new Error(String(data.error || "The AI request failed."));
  return data || {};
}

function normalizeProviderText(data) {
  if (typeof data?.reply === "string" && data.reply.trim()) return data.reply.trim();
  if (typeof data?.result?.text === "string") return data.result.text;
  if (typeof data?.text === "string") return data.text;
  return JSON.stringify(data?.result ?? data, null, 2);
}

export function mountProjectAICopilot({ host, toolStackHost = null, projectId, projectTools = [], appData = {}, savedItems = {}, onFilesUpdated = () => {}, onToast = () => {} } = {}) {
  if (!host) return { destroy() {}, refreshFiles() {} };
  const history = [];
  let destroyed = false;
  let pendingSave = null;
  let pendingApplyCode = null;
  let focusedCodeEditor = null;
  const fileSelect = host.querySelector("#pg-ai-file");
  const actionSelect = host.querySelector("#pg-ai-action");
  const promptInput = host.querySelector("#pg-ai-prompt");
  const includeDraftsInput = host.querySelector("#pg-ai-include-drafts");
  const resultWrap = host.querySelector("#pg-ai-result-wrap");
  const resultEl = host.querySelector("#pg-ai-result");
  const statusEl = host.querySelector("#pg-ai-status");
  const runBtn = host.querySelector("#pg-ai-run");
  const improveBtn = host.querySelector("#pg-ai-improve");
  const saveBtn = host.querySelector("#pg-ai-save");
  const applyBtn = host.querySelector("#pg-ai-apply");
  const welcomeEl = host.querySelector("#pg-ai-welcome");
  const progressEl = host.querySelector("#pg-ai-progress");
  const progressLabel = host.querySelector("#pg-ai-progress-label");
  const progressBar = host.querySelector("#pg-ai-progress-bar");
  const projectNameEl = host.querySelector("#pg-ai-project-name");
  const contextBadgesEl = host.querySelector("#pg-ai-context-badges");
  const conversation = [];
  const progressStages = [
    "Taking in your brief",
    "Connecting your project details",
    "Shaping a useful response",
    "Polishing the final details"
  ];
  let progressTimer = null;
  let progressIndex = 0;
  let focusTerms = [];
  const setStatus = (message) => { if (statusEl) statusEl.textContent = message; };
  const renderConversation = () => {
    if (welcomeEl) welcomeEl.hidden = conversation.length > 0;
    if (resultEl) resultEl.innerHTML = conversation.map((message, index) => flowMessageHTML(message, index, focusTerms)).join("");
    if (resultWrap) resultWrap.scrollTop = resultWrap.scrollHeight;
  };
  const addMessage = (role, content, kind = "normal") => {
    conversation.push({ role, content: String(content ?? ""), kind });
    if (conversation.length > 32) conversation.splice(0, conversation.length - 32);
    renderConversation();
  };
  const refreshFlowContext = () => {
    const latest = getProject(projectId) || {};
    const details = buildFlowContext(latest, projectTools, appData, savedItems);
    focusTerms = details.terms;
    if (projectNameEl) projectNameEl.textContent = latest.name || "Untitled project";
    if (contextBadgesEl) {
      const badges = [
        ...details.categories.map((item) => ({ label: item.label, kind: "category" })),
        ...details.interests.map((item) => ({ label: item.label, kind: "interest" }))
      ].slice(0, 6);
      contextBadgesEl.innerHTML = badges.map((item) =>
        '<span class="flow-context-tag flow-context-tag-' + item.kind + '">' + esc(item.label) + "</span>"
      ).join("");
    }
    const focusKey = flowFocusCardKey(details, latest);
    host.querySelectorAll("[data-flow-capability]").forEach((card) => {
      const active = card.dataset.flowCapability === focusKey;
      card.classList.toggle("is-flow-focus", active);
      if (active) card.setAttribute("aria-label", card.textContent.trim() + ". Most relevant to this project.");
      else card.removeAttribute("aria-label");
    });
    renderConversation();
    return details;
  };
  const startProgress = () => {
    if (!progressEl) return;
    if (progressTimer) clearInterval(progressTimer);
    progressIndex = 0;
    progressEl.hidden = false;
    const paint = () => {
      if (progressLabel) progressLabel.textContent = progressStages[progressIndex];
      if (progressBar) progressBar.style.width = (((progressIndex + 1) / progressStages.length) * 100) + "%";
    };
    paint();
    progressTimer = setInterval(() => {
      progressIndex = Math.min(progressIndex + 1, progressStages.length - 1);
      paint();
    }, 1450);
  };
  const finishProgress = () => {
    if (progressTimer) clearInterval(progressTimer);
    progressTimer = null;
    if (progressEl) progressEl.hidden = true;
  };
  const selectedMeta = () => getUserProjectFiles(getProject(projectId)?.files).find((item) => item.id === fileSelect?.value) || null;
  const selectedRecord = async () => {
    const meta = selectedMeta();
    if (!meta) return null;
    const record = await getProjectFileRecord(meta.id);
    if (!record?.blob) throw new Error("The selected project file is missing from local storage.");
    return { ...meta, ...record };
  };
  const textFromRecord = async (record) => {
    if (record.blob.size > MAX_TEXT_BYTES) throw new Error("This text file is larger than the 80 KB AI processing limit.");
    return record.blob.text();
  };
  const context = () => {
    const latest = getProject(projectId) || {};
    const toolDrafts = includeDraftsInput?.checked && toolStackHost
      ? [...toolStackHost.querySelectorAll("[data-ai-prompt], [data-code-area]")]
        .slice(0, 3)
        .map((field) => {
          const slot = field.closest("[data-ws-slot]");
          const slotIndex = Number(slot?.dataset.wsSlot ?? -1);
          const tool = Number.isInteger(slotIndex) ? projectTools[slotIndex] : null;
          return {
            toolName: String(tool?.name || "Project tool").slice(0, 100),
            field: field.hasAttribute("data-ai-prompt") ? "prompt" : "text draft",
            text: String(field.value || "").trim().slice(0, 4000)
          };
        })
        .filter((item) => item.text)
      : [];
    const details = buildFlowContext(latest, projectTools, appData, savedItems);
    return {
      project: { id: projectId, name: latest.name || "Untitled", notes: latest.notes || "" },
      tools: projectTools.map((tool) => ({ id: tool.id, name: tool.name, categories: tool.categories || [] })),
      categories: details.categories,
      interests: details.interests,
      files: getUserProjectFiles(latest.files).slice(0, 40).map((file) => ({ id: file.id, name: file.name, type: file.type, size: file.size })),
      toolDrafts
    };
  };
  const showOutput = (value, save = null, kind = "normal", applyCode = null) => {
    pendingSave = save;
    pendingApplyCode = applyCode;
    addMessage("assistant", value, kind);
    if (saveBtn) saveBtn.hidden = !save;
    if (applyBtn) applyBtn.hidden = !applyCode;
  };
  refreshFlowContext();
  const filesForOptions = () => getUserProjectFiles(getProject(projectId)?.files);
  const refreshActions = async () => {
    const currentFile = selectedMeta();
    const vectors = await getProjectAIEmbeddings(projectId);
    const options = actionOptions(
      projectTools.flatMap((tool) => tool.categories || []),
      currentFile,
      vectors.length > 0
    );
    if (actionSelect) {
      const previous = actionSelect.value;
      actionSelect.innerHTML = options || '<option value="chat">Ask Flow</option>';
      if ([...actionSelect.options].some((item) => item.value === previous)) actionSelect.value = previous;
    }
  };
  const refreshFiles = async () => {
    if (!fileSelect) return;
    const current = fileSelect.value;
    const files = filesForOptions();
    fileSelect.innerHTML = '<option value="">No file selected</option>' + files.map((file) => `<option value="${esc(file.id)}">${esc(file.name)}</option>`).join("");
    if (files.some((item) => item.id === current)) fileSelect.value = current;
    else if (files.length) fileSelect.value = files[0].id;
    await refreshActions();
  };
  const findRelevantChunks = async (query) => {
    const stored = await getProjectAIEmbeddings(projectId);
    if (!stored.length) return [];
    const embedded = await invokeProjectAI("embed_text", { texts: [String(query).slice(0, 4000)] });
    const vector = embedded.vectors?.[0] || embedded.result?.data?.[0] || embedded.data?.[0];
    if (!Array.isArray(vector)) return [];
    return stored.map((item) => ({ ...item, score: cosineSimilarity(vector, item.vector) }))
      .sort((a, b) => b.score - a.score).filter((item) => item.score > 0.18).slice(0, 4);
  };
  const run = async (action) => {
    if (destroyed) return;
    const userPrompt = promptInput?.value?.trim() || "";
    const meta = selectedMeta();
    if (!userPrompt && ["chat", "improve_prompt", "search_project", "review_text", "draft_code_change"].includes(action)) {
      throw new Error("Enter an instruction or question first.");
    }
    if (["classify_image", "transcribe_audio", "classify_text", "review_text", "index_text", "draft_code_change"].includes(action) && !meta) {
      throw new Error("Choose a compatible project file first.");
    }

    if (action === "improve_prompt") {
      const data = await invokeProjectAI(action, { prompt: userPrompt, appContext: context() });
      const improved = normalizeProviderText(data);
      promptInput.value = improved;
      showOutput(improved);
      return "Prompt improved. Review it and edit before sending it to another tool.";
    }

    if (action === "chat") {
      const retrieval = await findRelevantChunks(userPrompt).catch(() => []);
      const message = { role: "user", content: userPrompt };
      history.push(message);
      if (history.length > 16) history.splice(0, history.length - 16);
      const data = await invokeProjectAI(action, {
        messages: history,
        appContext: context(),
        retrievedChunks: retrieval.map((item) => ({ fileName: item.fileName, text: item.text, score: Number(item.score.toFixed(3)) }))
      });
      const reply = normalizeProviderText(data);
      history.push({ role: "assistant", content: reply });
      if (history.length > 16) history.splice(0, history.length - 16);
      showOutput(reply);
      return retrieval.length ? "Answered using indexed project context." : "Your answer is ready.";
    }

    if (action === "search_project") {
      const matches = await findRelevantChunks(userPrompt);
      if (!matches.length) {
        showOutput("No matching indexed passages were found. Select a text file and run “Index file for project search” first.");
        return "No matching project passages.";
      }
      showOutput(matches.map((item, index) => `Match ${index + 1} · ${item.fileName} · score ${item.score.toFixed(3)}\n${item.text}`).join("\n\n"));
      return `Found ${matches.length} relevant passages.`;
    }

    const record = await selectedRecord();
    if (!record) throw new Error("Choose a project file first.");

    if (action === "transcribe_audio") {
      if (record.blob.size > MAX_AUDIO_BYTES) throw new Error("Audio files must be 4 MB or smaller for this beta.");
      const audio = bytesToBase64(await record.blob.arrayBuffer());
      const data = await invokeProjectAI(action, { fileName: record.name, mimeType: record.type || "audio/mpeg", audioBase64: audio, appContext: context() });
      const transcript = normalizeProviderText(data);
      showOutput(transcript, { name: safeFileStem(record.name) + ".transcript.txt", content: transcript, mime: "text/plain" });
      return "Transcript ready. Save it as a new project file when you're satisfied.";
    }

    if (action === "classify_image") {
      if (record.blob.size > MAX_IMAGE_BYTES) throw new Error("Images must be 3 MB or smaller for this beta.");
      const imageData = bytesToBase64(await record.blob.arrayBuffer());
      const data = await invokeProjectAI(action, { fileName: record.name, mimeType: record.type || "image/jpeg", imageBase64: imageData });
      const output = JSON.stringify(data.result ?? data, null, 2);
      showOutput(output, { name: safeFileStem(record.name) + ".classification.json", content: output, mime: "application/json" });
      return "Image labels ready. Save them as a new JSON file if useful.";
    }

    const text = await textFromRecord(record);
    if (action === "draft_code_change") {
      if (text.length > 16000) throw new Error("For the first reviewed code-change workflow, keep the selected source file under 16 KB.");
      const data = await invokeProjectAI(action, {
        textContent: text,
        fileName: record.name,
        prompt: userPrompt,
        appContext: context()
      });
      let proposal;
      try {
        proposal = JSON.parse(normalizeProviderText(data));
      } catch {
        throw new Error("Flow could not read the structured code proposal. The original source file was not changed.");
      }
      if (!proposal || typeof proposal.content !== "string" || !proposal.content.trim()) {
        throw new Error("The code model did not provide a complete replacement. The original file was not changed.");
      }
      const review = proposal.review || {};
      const verdict = String(review.verdict || "needs-review").toUpperCase();
      const modelSummary = [data.model, data.reviewModel].filter(Boolean).join(" → ");
      const changes = Array.isArray(proposal.changeLog) ? proposal.changeLog.map((item) => "- " + String(item)) : [];
      const checks = Array.isArray(proposal.validationPlan) ? proposal.validationPlan.map((item) => "- " + String(item)) : [];
      const findings = Array.isArray(review.findings) ? review.findings.map((item) => "- " + String(item)) : [];
      const extension = String(record.name || "").match(/\.[a-z0-9]{1,10}$/i)?.[0] || ".txt";
      const outputName = safeFileStem(record.name) + ".flow-proposed" + extension;
      const summary = [
        "### Proposed code change",
        String(proposal.summary || "Flow prepared a replacement for " + record.name + "."),
        "",
        "### Independent review · " + verdict,
        String(review.summary || "Review summary unavailable."),
        modelSummary ? "Models: " + modelSummary : "",
        findings.length ? findings.join("\n") : "- No review findings were returned.",
        "",
        "### Change summary",
        changes.length ? changes.join("\n") : "- See the proposed source file.",
        "",
        "### Validation plan",
        checks.length ? checks.join("\n") : "- Review the code and run the project's normal tests.",
        "",
        "The original file is unchanged. The proposal has not been executed. The two models provided a generation pass and a separate static review; this is not a compile or runtime test."
      ].join("\n");
      showOutput(summary, {
        name: outputName,
        content: proposal.content,
        mime: record.type && record.type !== "application/octet-stream" ? record.type : "text/plain"
      }, "normal", {
        name: record.name,
        content: proposal.content,
        verdict
      });
      return verdict === "APPROVE"
        ? "Code proposal created and independently reviewed. Insert it into the active editor or save it as a new file; run your normal tests before release."
        : "Code proposal created. The independent reviewer reported " + verdict + "; inspect the findings carefully before using it.";
    }
    if (action === "classify_text") {
      const data = await invokeProjectAI(action, { textContent: text.slice(0, 12000) });
      const output = JSON.stringify(data.result ?? data, null, 2);
      showOutput(output, { name: safeFileStem(record.name) + ".sentiment.json", content: output, mime: "application/json" });
      return "Sentiment result ready. This is sentiment classification, not general topic tagging.";
    }

    if (action === "review_text") {
      const data = await invokeProjectAI(action, {
        textContent: text.slice(0, 24000),
        fileName: record.name,
        prompt: userPrompt,
        appContext: context()
      });
      let revised = normalizeProviderText(data);
      const extension = String(record.name || "").match(/\.[a-z0-9]{1,10}$/i)?.[0] || ".txt";
      let jsonRepaired = false;
      if (extension.toLowerCase() === ".json") {
        try {
          JSON.parse(revised);
        } catch {
          const repair = await invokeProjectAI("repair_json", {
            textContent: revised.slice(0, 24000),
            fileName: record.name,
            appContext: context()
          });
          revised = normalizeProviderText(repair);
          JSON.parse(revised);
          jsonRepaired = true;
        }
      }
      const mime = record.type && record.type !== "application/octet-stream" ? record.type : "text/plain";
      const outputName = safeFileStem(record.name) + ".reviewed" + extension;
      showOutput(revised, { name: outputName, content: revised, mime });
      return jsonRepaired
        ? "A JSON repair pass was needed and the final output passed JSON parsing. The original file was not changed."
        : extension.toLowerCase() === ".json"
          ? "The revised JSON passed parsing. Save the reviewed copy when ready."
          : "A revised copy is ready. The original file has not been changed.";
    }

    if (action === "index_text") {
      const chunks = splitTextIntoChunks(text, { maxChunks: 12 });
      if (!chunks.length) throw new Error("This file has no text to index.");
      const currentIndex = await getProjectAIEmbeddings(projectId);
      const currentForFile = currentIndex.filter((item) => item.fileId === record.id).length;
      if (!canFitProjectIndex(currentIndex.length, currentForFile, chunks.length, 250)) {
        throw new Error("This project's local search index is limited to 250 passages. Remove older indexed files before adding more.");
      }
      const vectorRecords = [];
      for (let i = 0; i < chunks.length; i += 8) {
        const batch = chunks.slice(i, i + 8);
        const data = await invokeProjectAI("embed_text", { texts: batch });
        const vectors = data.vectors || data.result?.data || data.data || [];
        if (!Array.isArray(vectors) || vectors.length !== batch.length || vectors.some((vector) => !Array.isArray(vector))) {
          throw new Error("The embedding model returned an unexpected vector format. Nothing was indexed.");
        }
        batch.forEach((chunk, index) => vectorRecords.push({
          id: `${projectId}:${record.id}:${i + index}`,
          projectId,
          fileId: record.id,
          fileName: record.name,
          chunkIndex: i + index,
          text: chunk,
          vector: vectors[index],
          updatedAt: Date.now()
        }));
      }
      await saveProjectAIEmbeddings(projectId, record.id, vectorRecords);
      await refreshActions();
      showOutput(`Indexed ${vectorRecords.length} passages from ${record.name}. The vectors are stored locally in this browser, scoped to this project.`);
      return "Your project file is ready for semantic search.";
    }

    throw new Error("That action is not supported.");
  };

  const runAction = async (action) => {
    if (!runBtn || runBtn.disabled) return;
    runBtn.disabled = true;
    improveBtn && (improveBtn.disabled = true);
    if (saveBtn) saveBtn.disabled = true;
    const userMessage = promptInput?.value?.trim() || "";
    if (userMessage) addMessage("user", userMessage);
    startProgress();
    setStatus("Flow is thinking through your request.");
    try {
      const status = await run(action);
      finishProgress();
      setStatus(status || "Your answer is ready.");
    } catch (error) {
      finishProgress();
      const message = String(error?.message || error || "Unknown AI error");
      showOutput("I couldn't complete that just yet.\n\n" + message, null, "error");
      setStatus("Let's adjust that and try again.");
      onToast(message, "error");
    } finally {
      if (!destroyed) {
        runBtn.disabled = false;
        improveBtn && (improveBtn.disabled = false);
        if (saveBtn) saveBtn.disabled = false;
      }
    }
  };

  const onRunClick = () => runAction(actionSelect?.value || "chat");
  const onImproveClick = () => runAction("improve_prompt");
  const onSaveClick = async () => {
    if (!pendingSave) return;
    saveBtn.disabled = true;
    try {
      const file = new File([pendingSave.content], pendingSave.name, { type: pendingSave.mime || "text/plain" });
      const updated = await addFilesToProject(projectId, [file]);
      if (!updated) throw new Error("The project could not be updated.");
      pendingSave = null;
      saveBtn.hidden = true;
      await refreshFiles();
      onFilesUpdated(updated.files || []);
      setStatus("Saved as a new project file. Original source retained.");
      onToast("Saved new AI output to the project.");
    } catch (error) {
      setStatus(String(error?.message || error));
      onToast(String(error?.message || error), "error");
    } finally {
      saveBtn.disabled = false;
    }
  };
  const onToolCodeFocus = (event) => {
    const field = event.target?.closest?.("[data-code-area]");
    if (field) focusedCodeEditor = field;
  };
  const onApplyClick = () => {
    if (!pendingApplyCode?.content || !toolStackHost) {
      setStatus("Open a project tool with a code editor before inserting this proposal.");
      return;
    }
    const editors = [...toolStackHost.querySelectorAll("[data-code-area]")].filter((field) =>
      !field.disabled && !field.closest("[hidden]") && field.getClientRects().length
    );
    const target = focusedCodeEditor && editors.includes(focusedCodeEditor)
      ? focusedCodeEditor
      : editors.length === 1 ? editors[0] : null;
    if (!target) {
      setStatus(editors.length > 1
        ? "Focus the code editor you want to update, then choose Insert in active tool again."
        : "No visible code editor is available. Save the proposal as a new project file instead.");
      onToast(editors.length > 1 ? "Click the intended code editor first." : "Open a code-capable project tool first.", "error");
      return;
    }
    if ("value" in target) target.value = pendingApplyCode.content;
    else target.textContent = pendingApplyCode.content;
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    pendingApplyCode = null;
    applyBtn.hidden = true;
    setStatus("Code inserted into the active tool editor. Review it and use the tool's normal Run action when ready; Flow did not execute it.");
    onToast("Code inserted into the active editor. Review before running.");
    target.focus?.();
  };
  const onPromptKeydown = (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      onRunClick();
    }
  };
  const onFlowCopy = (event) => {
    const button = event.target.closest("[data-flow-copy]");
    if (!button) return;
    const message = conversation[Number(button.dataset.flowCopy)];
    if (!message) return;
    const copyText = message.content;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(copyText)
        .then(() => onToast("Flow response copied."))
        .catch(() => onToast("Could not copy this response.", "error"));
    } else {
      onToast("Copy is not available in this browser.", "error");
    }
  };
  toolStackHost?.addEventListener("focusin", onToolCodeFocus);
  runBtn?.addEventListener("click", onRunClick);
  improveBtn?.addEventListener("click", onImproveClick);
  saveBtn?.addEventListener("click", onSaveClick);
  applyBtn?.addEventListener("click", onApplyClick);
  promptInput?.addEventListener("keydown", onPromptKeydown);
  resultEl?.addEventListener("click", onFlowCopy);
  actionSelect?.addEventListener("change", () => {
    if (actionSelect.value === "improve_prompt") setStatus("Prompt improvement is selected.");
    else setStatus("Only compatible actions are listed for the selected file.");
  });
  fileSelect?.addEventListener("change", () => refreshActions().catch(() => {}));
  refreshFiles().catch((error) => setStatus(error.message || "Could not load project files."));
  const onProjectFilesChanged = (event) => {
    if (event.detail?.project?.id === projectId) refreshFiles().catch(() => {});
  };
  window.addEventListener("sp:project-files-changed", onProjectFilesChanged);
  const onProjectInfoChanged = (event) => {
    if (event.detail?.id === projectId || event.detail?.project?.id === projectId) refreshFlowContext();
  };
  window.addEventListener("sp:project-info-changed", onProjectInfoChanged);
  return {
    refreshFiles,
    refreshContext: refreshFlowContext,
    destroy() {
      destroyed = true;
      finishProgress();
      window.removeEventListener("sp:project-files-changed", onProjectFilesChanged);
      window.removeEventListener("sp:project-info-changed", onProjectInfoChanged);
      toolStackHost?.removeEventListener("focusin", onToolCodeFocus);
      runBtn?.removeEventListener("click", onRunClick);
      improveBtn?.removeEventListener("click", onImproveClick);
      saveBtn?.removeEventListener("click", onSaveClick);
      applyBtn?.removeEventListener("click", onApplyClick);
      promptInput?.removeEventListener("keydown", onPromptKeydown);
      resultEl?.removeEventListener("click", onFlowCopy);
    }
  };
}
