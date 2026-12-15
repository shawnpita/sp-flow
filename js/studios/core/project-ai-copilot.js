// Project-scoped AI Copilot. This panel sits above the normal tool stack and never consumes a tool slot.
import { db, session } from "../../db.js";
import {
  addFilesToProject, getProject, getProjectFileRecord,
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
            <strong><i class="fa-solid fa-wand-magic-sparkles"></i> Project AI Copilot</strong>
            <p class="pg-sub" style="margin:5px 0 0">A project-aware assistant that can inspect selected files, improve prompts and validate compatible outputs. It stays above the tool stack.</p>
          </div>
          <button type="button" class="pg-primary-btn" id="pg-enable-project-ai"><i class="fa-solid fa-sparkles"></i> Add AI Copilot</button>
        </div>
      </section>`;
  }
  const categories = [...new Set(tools.flatMap((tool) => tool.categories || []).map((item) => String(item).toUpperCase()))];
  const files = project.files || [];
  const firstFile = files[0] || null;
  const options = actionOptions(categories, firstFile, false);
  return `
    <section class="pg-section" id="pg-project-ai-panel">
      <div class="pg-card" style="padding:18px;display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div>
            <h2 class="pg-h2" style="margin:0"><i class="fa-solid fa-wand-magic-sparkles"></i> Project AI Copilot</h2>
            <p class="pg-sub" style="margin:5px 0 0">Working with this project's files and selected tools · separate from the 3-tool stack</p>
          </div>
          <button type="button" class="pg-icon-mini" id="pg-disable-project-ai" title="Remove Copilot from this project" aria-label="Remove Copilot"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px">
          <label class="pg-label">Project file
            <select id="pg-ai-file" class="pg-input pg-select-sm">
              <option value="">No file selected</option>
              ${files.map((file) => `<option value="${esc(file.id)}">${esc(file.name)}</option>`).join("")}
            </select>
          </label>
          <label class="pg-label">Compatible action
            <select id="pg-ai-action" class="pg-input pg-select-sm">${options || '<option value="chat">Ask project copilot</option>'}</select>
          </label>
        </div>
        <label class="pg-label" for="pg-ai-prompt">Instruction / question</label>
        <textarea id="pg-ai-prompt" class="pg-input pg-textarea" rows="3" placeholder="Ask about this project, improve a prompt, review a selected file, or describe the result you need..."></textarea>
        <label class="pg-sub" style="display:flex;align-items:flex-start;gap:8px">
          <input type="checkbox" id="pg-ai-include-drafts" checked style="margin-top:2px" />
          <span>Include current tool prompts / text drafts when asking the Copilot. Only fields marked for AI context are included.</span>
        </label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="pg-pill-btn" id="pg-ai-improve"><i class="fa-solid fa-wand-magic-sparkles"></i> Improve Prompt</button>
          <button type="button" class="pg-primary-btn" id="pg-ai-run"><i class="fa-solid fa-play"></i> Run</button>
          <span id="pg-ai-status" class="pg-sub" role="status" style="align-self:center">Ready · file processing starts only when you choose an action</span>
        </div>
        <div id="pg-ai-result-wrap" hidden>
          <div class="pg-sec-head" style="margin-top:4px">
            <strong>Copilot result</strong>
            <button type="button" class="pg-pill-btn" id="pg-ai-save" hidden><i class="fa-solid fa-floppy-disk"></i> Save as new project file</button>
          </div>
          <pre id="pg-ai-result" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:360px;overflow:auto;margin:0;padding:14px;border-radius:12px;background:rgba(127,127,127,.08);font:13px/1.5 inherit"></pre>
        </div>
        <p class="pg-sub" style="margin:0">Privacy: only the selected file is sent for the selected task. Original files are never overwritten. AI outputs need your review before saving.</p>
      </div>
    </section>`;
}

async function invokeProjectAI(action, payload = {}) {
  const activeSession = await session();
  if (!activeSession?.access_token) {
    throw new Error("Sign in to your SP-Flow account before using the project AI Copilot.");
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

export function mountProjectAICopilot({ host, toolStackHost = null, projectId, projectTools = [], onFilesUpdated = () => {}, onToast = () => {} } = {}) {
  if (!host) return { destroy() {}, refreshFiles() {} };
  const history = [];
  let destroyed = false;
  let pendingSave = null;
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
  const resultText = (value) => { if (resultEl) resultEl.textContent = String(value ?? ""); };
  const setStatus = (message) => { if (statusEl) statusEl.textContent = message; };
  const selectedMeta = () => getProject(projectId)?.files?.find((item) => item.id === fileSelect?.value) || null;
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
    return {
      project: { id: projectId, name: latest.name || "Untitled", notes: latest.notes || "" },
      tools: projectTools.map((tool) => ({ id: tool.id, name: tool.name, categories: tool.categories || [] })),
      files: (latest.files || []).slice(0, 40).map((file) => ({ id: file.id, name: file.name, type: file.type, size: file.size })),
      toolDrafts
    };
  };
  const showOutput = (value, save = null) => {
    pendingSave = save;
    if (resultWrap) resultWrap.hidden = false;
    resultText(value);
    if (saveBtn) saveBtn.hidden = !save;
  };
  const filesForOptions = () => (getProject(projectId)?.files || []);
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
      actionSelect.innerHTML = options || '<option value="chat">Ask project copilot</option>';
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
    if (!userPrompt && ["chat", "improve_prompt", "search_project", "review_text"].includes(action)) {
      throw new Error("Enter an instruction or question first.");
    }
    if (["classify_image", "transcribe_audio", "classify_text", "review_text", "index_text"].includes(action) && !meta) {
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
      return retrieval.length ? "Answered using indexed project context." : "Answer ready.";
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
      return "Project file indexed for semantic search.";
    }

    throw new Error("That action is not supported.");
  };

  const runAction = async (action) => {
    if (!runBtn || runBtn.disabled) return;
    runBtn.disabled = true;
    improveBtn && (improveBtn.disabled = true);
    if (saveBtn) saveBtn.disabled = true;
    setStatus("Working…");
    try {
      const status = await run(action);
      setStatus(status || "Done.");
    } catch (error) {
      const message = String(error?.message || error || "Unknown AI error");
      showOutput("The AI action did not complete.\n\n" + message);
      setStatus("Needs attention.");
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
  runBtn?.addEventListener("click", onRunClick);
  improveBtn?.addEventListener("click", onImproveClick);
  saveBtn?.addEventListener("click", onSaveClick);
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
  return {
    refreshFiles,
    destroy() {
      destroyed = true;
      window.removeEventListener("sp:project-files-changed", onProjectFilesChanged);
      runBtn?.removeEventListener("click", onRunClick);
      improveBtn?.removeEventListener("click", onImproveClick);
      saveBtn?.removeEventListener("click", onSaveClick);
    }
  };
}
