// js/store.js — Local IndexedDB binary storage, Workspace Sessions, Saved Items, Pending Room Demo, & Physical Folder Exporter.
import { normalizeWorkspaceSession } from "./studios/core/session-state.js";
import { db, session, uploadPouchFileToCloud, downloadPrivateFileBlob, deletePrivateFile } from "./db.js";
import { formatTreeLinkPouchNote, normalizeTreeLink } from "./tree-link-data.js";

const DB_NAME = "sp_flow_db", DB_VERSION = 4;
const STORE_PROJECT_FILES = "project_files", STORE_POUCH_FILES = "pouch_files", STORE_WORKSPACE_SESSIONS = "workspace_sessions", STORE_PROJECT_AI_VECTORS = "project_ai_vectors", STORE_RESEARCH_ARCHIVES = "research_archives";
const KEY_PROJECTS = "sp_projects_meta", KEY_USAGE = "sp_tool_usage", KEY_PROFILE = "sp_profile", KEY_POUCHES = "sp_pouches_meta";
const KEY_SAVED = "sp_saved_items", KEY_PENDING_DEMO = "sp_pending_room_demo", KEY_ACTIVE_PROJECT = "sp_active_project_id";
let dbPromise = null, supabaseAdminActive = false;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const idb = e.target.result;
      if (!idb.objectStoreNames.contains(STORE_PROJECT_FILES)) idb.createObjectStore(STORE_PROJECT_FILES, { keyPath: "id" });
      if (!idb.objectStoreNames.contains(STORE_POUCH_FILES)) idb.createObjectStore(STORE_POUCH_FILES, { keyPath: "id" });
      if (!idb.objectStoreNames.contains(STORE_WORKSPACE_SESSIONS)) idb.createObjectStore(STORE_WORKSPACE_SESSIONS, { keyPath: "projectId" });
      if (!idb.objectStoreNames.contains(STORE_PROJECT_AI_VECTORS)) {
        const vectors = idb.createObjectStore(STORE_PROJECT_AI_VECTORS, { keyPath: "id" });
        vectors.createIndex("projectId", "projectId", { unique: false });
        vectors.createIndex("fileId", "fileId", { unique: false });
      }
      if (!idb.objectStoreNames.contains(STORE_RESEARCH_ARCHIVES)) {
        const archives = idb.createObjectStore(STORE_RESEARCH_ARCHIVES, { keyPath: "conversationId" });
        archives.createIndex("updatedAt", "updatedAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const idbOp = async (store, mode, fn) => {
  const idb = await openDB();
  return new Promise((res, rej) => {
    const tx = idb.transaction(store, mode), req = fn(tx.objectStore(store));
    tx.oncomplete = () => res(req?.result ?? true);
    tx.onerror = () => rej(tx.error);
  });
};
const idbPut = (s, r) => idbOp(s, "readwrite", (os) => os.put(r));
const idbGet = (s, id) => idbOp(s, "readonly", (os) => os.get(id));
const idbGetAll = (s) => idbOp(s, "readonly", (os) => os.getAll());
const idbDelete = (s, id) => idbOp(s, "readwrite", (os) => os.delete(id));

export const putResearchArchiveRecord = (record) => idbPut(STORE_RESEARCH_ARCHIVES, record);
export const getResearchArchiveRecord = (conversationId) => idbGet(STORE_RESEARCH_ARCHIVES, conversationId);
export const getAllResearchArchiveRecords = () => idbGetAll(STORE_RESEARCH_ARCHIVES);
export const deleteResearchArchiveRecord = (conversationId) => idbDelete(STORE_RESEARCH_ARCHIVES, conversationId);
const uid = (p = "id") => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const readJSON = (k, fb) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } };
const writeJSON = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export function formatBytes(b = 0) {
  if (!b) return "0 B";
  const u = ["B", "KB", "MB", "GB"], i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  const v = b / Math.pow(1024, i);
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}

export function formatRelativeTime(ts) {
  if (!ts) return "Recently";
  const min = Math.floor(Math.max(0, Date.now() - Number(ts)) / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days < 30 ? `${days}d ago` : new Date(ts).toLocaleDateString();
}

const DEFAULT_PROFILE = { name: "", username: "", email: "", bio: "", avatarDataUrl: "", isAdminLocal: false };
export function normalizeUsername(raw = "") {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 30);
}
export const isSystemResourceFile = (meta = {}) => {
  const role = String(meta?.role || "").toLowerCase();
  const path = String(meta?.folderPath || meta?.path || "").replace(/\\/g, "/");
  return role === "creative-suite-resource" || role === "system-resource" || path.startsWith("Creative Suite Resources/");
};
export const getUserProjectFiles = (files = []) => (Array.isArray(files) ? files : []).filter((file) => !isSystemResourceFile(file));
export const getSystemResourceFiles = (files = []) => (Array.isArray(files) ? files : []).filter((file) => isSystemResourceFile(file));
export const getProfile = () => {
  const stored = readJSON(KEY_PROFILE, {});
  const clean = { ...DEFAULT_PROFILE, ...stored };
  if (clean.name === "Shawn Pita") clean.name = "";
  if (clean.email === "Shawnpita@email.com") clean.email = "";
  clean.username = normalizeUsername(clean.username || "");
  clean.bio = String(clean.bio || "").slice(0, 200);
  return clean;
};
export function updateProfile(patch) {
  const safePatch = { ...(patch || {}) };
  if (Object.prototype.hasOwnProperty.call(safePatch, "username")) {
    safePatch.username = normalizeUsername(safePatch.username);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, "bio")) {
    safePatch.bio = String(safePatch.bio || "").trim().slice(0, 200);
  }
  const next = { ...getProfile(), ...safePatch };
  writeJSON(KEY_PROFILE, next);
  window.dispatchEvent(new CustomEvent("sp:profile-changed", { detail: next }));
  return next;
}
export const setAdminLocal = (f) => updateProfile({ isAdminLocal: Boolean(f) });
export function setSupabaseAdminActive(flag) {
  const next = Boolean(flag);
  if (supabaseAdminActive !== next) { supabaseAdminActive = next; window.dispatchEvent(new CustomEvent("sp:profile-changed", { detail: getProfile() })); }
}
export const isAdminProfile = (sbSess = null) => Boolean(
  supabaseAdminActive
  || String(sbSess?.user?.app_metadata?.role || "").toLowerCase() === "admin"
  || (sbSess ? Boolean(sbSess?.access_token && getProfile().isAdminLocal) : Boolean(getProfile().isAdminLocal))
);
export const isCloudAdminProfile = (sbSess = null) => Boolean(
  supabaseAdminActive
  || String(sbSess?.user?.app_metadata?.role || "").toLowerCase() === "admin"
);
export const isMemberProfile = (sbSess = null, profileOverride = null) => {
  if (sbSess || supabaseAdminActive) return true;
  const profile = profileOverride && typeof profileOverride === "object" ? profileOverride : getProfile();
  return Boolean(
    profile?.isAdminLocal
    || String(profile?.name || "").trim()
    || String(profile?.username || "").trim()
    || String(profile?.email || "").trim()
  );
};

export function processAvatarFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format"));
      img.onload = () => {
        const size = 256, c = document.createElement("canvas");
        c.width = size; c.height = size;
        const m = Math.min(img.width, img.height);
        c.getContext("2d").drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
        resolve(updateProfile({ avatarDataUrl: c.toDataURL("image/jpeg", 0.88) }));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* =========================================================
   SAVED ITEMS (Persistent across sessions)
   ========================================================= */
const DEFAULT_SAVED = { tools: [], demos: [], categories: [], interests: [] };
export function getSavedItems() {
  const raw = readJSON(KEY_SAVED, DEFAULT_SAVED);
  return {
    tools: Array.isArray(raw?.tools) ? raw.tools : [],
    demos: Array.isArray(raw?.demos) ? raw.demos : [],
    categories: Array.isArray(raw?.categories) ? raw.categories : [],
    interests: Array.isArray(raw?.interests) ? raw.interests : [],
  };
}
export function getSavedTotalCount() {
  const s = getSavedItems();
  return s.tools.length + s.demos.length + s.categories.length + s.interests.length;
}
export function isItemSaved(kind, id) {
  const list = getSavedItems()[kind] || [];
  return list.includes(id);
}
export function toggleSavedItem(kind, id) {
  if (!id) return false;
  const s = getSavedItems();
  const list = s[kind] || [];
  const exists = list.includes(id);
  s[kind] = exists ? list.filter((x) => x !== id) : [id, ...list];
  writeJSON(KEY_SAVED, s);
  window.dispatchEvent(new CustomEvent("sp:saved-changed", { detail: { kind, id, saved: !exists, state: s } }));
  return !exists;
}
export function clearSavedItems() {
  writeJSON(KEY_SAVED, DEFAULT_SAVED);
  window.dispatchEvent(new CustomEvent("sp:saved-changed", { detail: { state: DEFAULT_SAVED } }));
}

/* =========================================================
   PENDING DEMO -> ROOM STAGING
   ========================================================= */
export function setPendingRoomDemo(demoPayload) {
  if (!demoPayload) { sessionStorage.removeItem(KEY_PENDING_DEMO); return; }
  sessionStorage.setItem(KEY_PENDING_DEMO, JSON.stringify(demoPayload));
}
export function getPendingRoomDemo() {
  try { const r = sessionStorage.getItem(KEY_PENDING_DEMO); return r ? JSON.parse(r) : null; }
  catch { return null; }
}
export function clearPendingRoomDemo() { sessionStorage.removeItem(KEY_PENDING_DEMO); }

/* =========================================================
   PURE-JS ZIP & PHYSICAL FOLDER DOWNLOADER
   ========================================================= */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function buildZipBlob(entries = []) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const item of entries) {
    const nameBytes = enc.encode(item.path.replace(/^\/+/, ""));
    const data = item.bytes instanceof Uint8Array
      ? item.bytes
      : item.blob
        ? new Uint8Array(await item.blob.arrayBuffer())
        : enc.encode(String(item.content || ""));
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    parts.push(local, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);

    offset += local.length + data.length;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, eocd], { type: "application/zip" });
}

export async function downloadProjectBundle(project, fileRecords = []) {
  const safeSlug = String(project?.name || "sp-project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "sp-project";
  const entries = [];
  for (const meta of getUserProjectFiles(project?.files)) {
    const rec = fileRecords.find((r) => r?.id === meta.id) || (await getProjectFileRecord(meta.id));
    if (!rec?.blob) continue;
    const relPath = meta.folderPath ? `${safeSlug}/${meta.folderPath}` : `${safeSlug}/${meta.name}`;
    entries.push({ path: relPath, blob: rec.blob });
  }
  entries.push({
    path: `${safeSlug}/sp-flow.project.json`,
    content: JSON.stringify({ id: project.id, name: project.name, notes: project.notes, toolIds: project.toolIds, exportedAt: new Date().toISOString() }, null, 2),
  });
  const zipBlob = await buildZipBlob(entries);
  const url = URL.createObjectURL(zipBlob);
  const a = Object.assign(document.createElement("a"), { href: url, download: `${safeSlug}.zip` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function saveProjectFolderToDisk(project) {
  if (!("showDirectoryPicker" in window)) {
    await downloadProjectBundle(project);
    return { mode: "zip" };
  }
  const rootDir = await window.showDirectoryPicker({ mode: "readwrite" });
  const safeSlug = String(project?.name || "sp-project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "sp-project";
  const projDir = await rootDir.getDirectoryHandle(safeSlug, { create: true });
  for (const meta of getUserProjectFiles(project?.files)) {
    const rec = await getProjectFileRecord(meta.id);
    if (!rec?.blob) continue;
    const segments = String(meta.folderPath || meta.name).split("/").filter(Boolean);
    let curDir = projDir;
    for (let i = 0; i < segments.length - 1; i++) curDir = await curDir.getDirectoryHandle(segments[i], { create: true });
    const fh = await curDir.getFileHandle(segments[segments.length - 1], { create: true });
    const w = await fh.createWritable();
    await w.write(rec.blob);
    await w.close();
  }
  return { mode: "folder", folderName: safeSlug };
}

/* =========================================================
   PROJECTS & WORKSPACE STORAGE
   ========================================================= */
export function getProjects() {
  const list = readJSON(KEY_PROJECTS, []);
  return Array.isArray(list) ? list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)) : [];
}
export const getProject = (id) => getProjects().find((p) => p.id === id) || null;
export const getLastProject = () => getProjects()[0] || null;
export const getActiveProjectId = () => {
  try { return sessionStorage.getItem(KEY_ACTIVE_PROJECT) || localStorage.getItem(KEY_ACTIVE_PROJECT) || ""; } catch { return ""; }
};
export function setActiveProjectId(projectId) {
  const pid = String(projectId || "").trim();
  try {
    if (pid) {
      sessionStorage.setItem(KEY_ACTIVE_PROJECT, pid);
      localStorage.setItem(KEY_ACTIVE_PROJECT, pid);
    } else {
      sessionStorage.removeItem(KEY_ACTIVE_PROJECT);
      localStorage.removeItem(KEY_ACTIVE_PROJECT);
    }
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent("sp:active-project-changed", { detail: { projectId: pid } }));
  return pid;
}
export const getToolUsage = () => readJSON(KEY_USAGE, {});

const CLOUD_SYNCED_AT_KEY = "sp_cloud_workspace_synced_at";
const CLOUD_WORKSPACE_OWNER_KEY = "sp_cloud_workspace_owner_uid";
let workspaceSyncPromise = null;

function claimLocalWorkspaceForUser(userId) {
  const nextOwner = String(userId || "");
  if (!nextOwner) return;
  let previousOwner = "";
  try { previousOwner = localStorage.getItem(CLOUD_WORKSPACE_OWNER_KEY) || ""; } catch { /* ignore */ }
  if (previousOwner && previousOwner !== nextOwner) {
    // Never copy the previous signed-in account's local metadata into a new account.
    writeJSON(KEY_PROJECTS, []);
    writeJSON(KEY_POUCHES, []);
    writeJSON(KEY_SAVED, DEFAULT_SAVED);
    writeJSON(KEY_USAGE, {});
    writeJSON(KEY_PROFILE, DEFAULT_PROFILE);
    try { localStorage.removeItem("sp_flow_conversations_v1"); } catch { /* optional */ }
    setActiveProjectId("");
  }
  try { localStorage.setItem(CLOUD_WORKSPACE_OWNER_KEY, nextOwner); } catch { /* optional */ }
}

async function workspaceStateSnapshot() {
  const profile = getProfile();
  const avatarValue = String(profile.avatarDataUrl || "");
  const safeAvatar = /^https:\/\//i.test(avatarValue)
    ? avatarValue
    : (/^data:image\/(?:jpeg|png|webp);base64,/i.test(avatarValue) && avatarValue.length <= 350_000 ? avatarValue : "");
  let workspaceSessions = [];
  try {
    workspaceSessions = (await idbGetAll(STORE_WORKSPACE_SESSIONS))
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      .slice(0, 50);
  } catch { /* Local workspace metadata can still sync without this optional collection. */ }

  let flowChatState = null;
  try {
    const rawChats = JSON.parse(localStorage.getItem("sp_flow_conversations_v1") || "{}");
    const conversations = (Array.isArray(rawChats?.conversations) ? rawChats.conversations : [])
      .slice()
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      .slice(0, 24)
      .map((chat) => ({
        id: String(chat?.id || "").slice(0, 80),
        title: String(chat?.title || "New chat").slice(0, 48),
        createdAt: Number(chat?.createdAt) || Date.now(),
        updatedAt: Number(chat?.updatedAt) || Date.now(),
        linkedChatIds: Array.isArray(chat?.linkedChatIds) ? chat.linkedChatIds.slice(0, 5).map((id) => String(id).slice(0, 80)) : [],
        attachments: Array.isArray(chat?.attachments) ? chat.attachments.slice(-20).map((file) => ({
          type: String(file?.type || "file").slice(0, 24),
          name: String(file?.name || "File").slice(0, 180),
          size: Math.max(0, Number(file?.size) || 0),
          status: String(file?.status || "ready").slice(0, 24),
        })) : [],
        messages: (Array.isArray(chat?.messages) ? chat.messages : []).slice(-30).map((message) => ({
          role: message?.role === "user" ? "user" : "assistant",
          content: String(message?.content || "").slice(0, 4000),
          createdAt: Number(message?.createdAt) || Date.now(),
        })),
      })).filter((chat) => chat.id);
    flowChatState = {
      activeId: String(rawChats?.activeId || ""),
      navigationAnchorId: String(rawChats?.navigationAnchorId || ""),
      conversations,
    };
    const stateSize = () => JSON.stringify(flowChatState).length;
    while (stateSize() > 300_000 && flowChatState.conversations.length) {
      const oldest = flowChatState.conversations[flowChatState.conversations.length - 1];
      if (oldest.messages.length > 2) oldest.messages.shift();
      else if (flowChatState.conversations.length > 1) flowChatState.conversations.pop();
      else break;
    }
  } catch { flowChatState = null; }

  return {
    version: 1,
    profile: {
      name: String(profile.name || "").slice(0, 60),
      username: normalizeUsername(profile.username || ""),
      bio: String(profile.bio || "").slice(0, 200),
      avatarDataUrl: safeAvatar,
    },
    projects: getProjects(),
    pouches: getPouches(),
    saved: getSavedItems(),
    usage: getToolUsage(),
    workspaceSessions,
    flowChatState,
    activeProjectId: getActiveProjectId(),
  };
}

/**
 * Account-scoped, offline-first metadata sync. Binary objects remain in IndexedDB
 * until explicitly backed up to the private Storage bucket.
 */
export async function syncWorkspaceStateToCloud() {
  if (workspaceSyncPromise) return workspaceSyncPromise;
  workspaceSyncPromise = (async () => {
    const active = await session();
    const userId = String(active?.user?.id || "");
    if (!userId) return { synced: false, reason: "signed-out" };
    claimLocalWorkspaceForUser(userId);
    const client = await db();
    const now = new Date().toISOString();
    const { error } = await client.from("user_workspace_state").upsert({
      user_id: userId,
      payload: await workspaceStateSnapshot(),
      updated_at: now,
    }, { onConflict: "user_id" });
    if (error) throw error;
    try { localStorage.setItem(CLOUD_SYNCED_AT_KEY, now); } catch { /* optional cache marker */ }
    window.dispatchEvent(new CustomEvent("sp:workspace-state-synced", { detail: { updatedAt: now } }));
    return { synced: true, updatedAt: now };
  })().finally(() => { workspaceSyncPromise = null; });
  return workspaceSyncPromise;
}

export async function hydrateWorkspaceStateFromCloud() {
  const active = await session();
  const userId = String(active?.user?.id || "");
  if (!userId) return { hydrated: false, reason: "signed-out" };
  claimLocalWorkspaceForUser(userId);
  const client = await db();
  const { data, error } = await client.from("user_workspace_state")
    .select("payload,updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data?.payload || typeof data.payload !== "object") return { hydrated: false, reason: "no-cloud-state" };

  const payload = data.payload;
  if (payload.version !== 1) return { hydrated: false, reason: "unsupported-version" };
  if (Array.isArray(payload.projects)) writeJSON(KEY_PROJECTS, payload.projects);
  if (Array.isArray(payload.pouches)) writeJSON(KEY_POUCHES, payload.pouches);
  if (payload.saved && typeof payload.saved === "object") {
    writeJSON(KEY_SAVED, {
      tools: Array.isArray(payload.saved.tools) ? payload.saved.tools : [],
      demos: Array.isArray(payload.saved.demos) ? payload.saved.demos : [],
      categories: Array.isArray(payload.saved.categories) ? payload.saved.categories : [],
      interests: Array.isArray(payload.saved.interests) ? payload.saved.interests : [],
    });
  }
  if (payload.usage && typeof payload.usage === "object") writeJSON(KEY_USAGE, payload.usage);
  if (payload.profile && typeof payload.profile === "object") {
    const local = getProfile();
    updateProfile({
      name: typeof payload.profile.name === "string" ? payload.profile.name : local.name,
      username: typeof payload.profile.username === "string" ? payload.profile.username : local.username,
      bio: typeof payload.profile.bio === "string" ? payload.profile.bio : local.bio,
      avatarDataUrl: /^https:\/\//i.test(String(payload.profile.avatarDataUrl || ""))
        || (/^data:image\/(?:jpeg|png|webp);base64,/i.test(String(payload.profile.avatarDataUrl || "")) && String(payload.profile.avatarDataUrl || "").length <= 350_000)
        ? payload.profile.avatarDataUrl : local.avatarDataUrl,
      isAdminLocal: local.isAdminLocal,
    });
  }
  if (Array.isArray(payload.workspaceSessions)) {
    for (const savedSession of payload.workspaceSessions.slice(0, 50)) {
      if (savedSession?.projectId) {
        try { await idbPut(STORE_WORKSPACE_SESSIONS, normalizeWorkspaceSession(savedSession, savedSession.projectId)); } catch { /* skip corrupt or incompatible records */ }
      }
    }
  }
  if (payload.flowChatState && typeof payload.flowChatState === "object" && Array.isArray(payload.flowChatState.conversations)) {
    try {
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify({
        activeId: String(payload.flowChatState.activeId || ""),
        navigationAnchorId: String(payload.flowChatState.navigationAnchorId || ""),
        conversations: payload.flowChatState.conversations.slice(0, 24),
      }));
    } catch { /* Flow history can remain local if browser storage is unavailable. */ }
  }
  if (typeof payload.activeProjectId === "string") setActiveProjectId(payload.activeProjectId);
  try { localStorage.setItem(CLOUD_SYNCED_AT_KEY, data.updated_at || new Date().toISOString()); } catch { /* optional */ }
  window.dispatchEvent(new CustomEvent("sp:projects-changed"));
  window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  window.dispatchEvent(new CustomEvent("sp:saved-changed"));
  return { hydrated: true, updatedAt: data.updated_at || null };
}

export async function loadWorkspaceSession(projectId) {
  const pid = String(projectId || "").trim();
  if (!pid) return null;
  try {
    const row = await idbGet(STORE_WORKSPACE_SESSIONS, pid);
    return row ? normalizeWorkspaceSession(row, pid) : null;
  } catch {
    return null;
  }
}

export async function saveWorkspaceSession(projectId, sessionData = {}) {
  const pid = String(projectId || "").trim();
  if (!pid) return null;
  const normalized = normalizeWorkspaceSession({ ...sessionData, projectId: pid, updatedAt: Date.now() }, pid);
  await idbPut(STORE_WORKSPACE_SESSIONS, normalized);
  window.dispatchEvent(new CustomEvent("sp:workspace-session-changed", { detail: { projectId: pid } }));
  return normalized;
}

export async function deleteWorkspaceSession(projectId) {
  const pid = String(projectId || "").trim();
  if (!pid) return;
  try { await idbDelete(STORE_WORKSPACE_SESSIONS, pid); } catch { /* ignore */ }
}

export function recordToolUsage(toolIds = []) {
  const usage = getToolUsage(), now = Date.now();
  toolIds.forEach((id) => { if (id) usage[id] = { count: (usage[id]?.count || 0) + 1, lastUsedAt: now }; });
  writeJSON(KEY_USAGE, usage);
}

export const MAX_TOOLS_PER_PROJECT = 3;

export async function createProject({ name, notes = "", toolIds = [], files = [], aiCopilotEnabled = false }) {
  const uniqueTools = [...new Set(toolIds.filter(Boolean))].slice(0, MAX_TOOLS_PER_PROJECT);
  const projectId = uid("proj"), now = Date.now(), fileMeta = [];
  for (const item of files) {
    const f = item?.file instanceof File || item?.blob instanceof Blob ? (item.file || item.blob) : item;
    const fileName = item?.name || f.name || "file.txt";
    const folderPath = item?.folderPath || fileName;
    const role = item?.role || "";
    const fileId = uid("pf");
    await idbPut(STORE_PROJECT_FILES, { id: fileId, projectId, name: fileName, folderPath, role, size: f.size, type: f.type || "application/octet-stream", blob: f, addedAt: now });
    fileMeta.push({ id: fileId, name: fileName, folderPath, role, size: f.size, type: f.type || "application/octet-stream", addedAt: now });
  }
  const project = { id: projectId, name: String(name || "").trim() || "Untitled Project", notes: String(notes || "").trim(), toolIds: uniqueTools, primaryToolId: uniqueTools[0] || null, files: fileMeta, aiCopilotEnabled: Boolean(aiCopilotEnabled), createdAt: now, updatedAt: now };
  const list = getProjects(); list.unshift(project); writeJSON(KEY_PROJECTS, list);
  setActiveProjectId(project.id);
  recordToolUsage(uniqueTools);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project } }));
  fileMeta.forEach((meta) => queueProjectFileCloudBackup(project.id, meta.id));
  return project;
}

export async function addFilesToProject(projectId, files = [], { silent = false } = {}) {
  const list = getProjects(), project = list.find((p) => p.id === projectId);
  if (!project) return null;
  const now = Date.now(); project.files = project.files || [];
  for (const item of files) {
    const f = item?.file instanceof File || item?.blob instanceof Blob ? (item.file || item.blob) : item;
    const fileName = item?.name || f.name || "file.txt";
    const folderPath = item?.folderPath || fileName;
    const role = item?.role || "";
    const fileId = uid("pf");
    await idbPut(STORE_PROJECT_FILES, { id: fileId, projectId, name: fileName, folderPath, role, size: f.size, type: f.type || "application/octet-stream", blob: f, addedAt: now });
    project.files.push({ id: fileId, name: fileName, folderPath, role, size: f.size, type: f.type || "application/octet-stream", addedAt: now });
  }
  project.updatedAt = now; writeJSON(KEY_PROJECTS, list);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project, silent } }));
  window.dispatchEvent(new CustomEvent("sp:project-files-changed", { detail: { project } }));
  if (files.length) project.files.slice(-files.length).forEach((meta) => queueProjectFileCloudBackup(projectId, meta.id));
  return project;
}

export function setProjectFileCloudPath(projectId, fileId, cloudPath) {
  const list = getProjects();
  const project = list.find((item) => item.id === String(projectId || ""));
  const meta = project?.files?.find((item) => item.id === String(fileId || ""));
  if (!meta) return null;
  meta.cloudPath = String(cloudPath || "");
  project.updatedAt = Date.now();
  writeJSON(KEY_PROJECTS, list);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project } }));
  return meta;
}

export async function getProjectFileRecord(fileId) {
  const localRecord = await idbGet(STORE_PROJECT_FILES, fileId);
  if (localRecord?.blob) return localRecord;
  const project = getProjects().find((item) => (item.files || []).some((meta) => meta.id === fileId));
  const meta = project?.files?.find((item) => item.id === fileId);
  if (!meta?.cloudPath) return localRecord || null;
  const blob = await downloadPrivateFileBlob(meta.cloudPath);
  const record = {
    id: fileId,
    projectId: project.id,
    name: meta.name || "file",
    folderPath: meta.folderPath || meta.name || "file",
    role: meta.role || "",
    size: meta.size || blob.size,
    type: meta.type || blob.type || "application/octet-stream",
    blob,
    addedAt: meta.addedAt || Date.now(),
  };
  await idbPut(STORE_PROJECT_FILES, record);
  return record;
}

const projectBackupInFlight = new Set();
let activeProjectBackups = 0;
async function backupProjectFileToCloud(projectId, fileId) {
  const key = String(projectId) + "::" + String(fileId);
  if (projectBackupInFlight.has(key)) return;
  projectBackupInFlight.add(key);
  let announced = false;
  try {
    const active = await session();
    if (!active?.user?.id) return;
    const project = getProject(projectId);
    const meta = project?.files?.find((item) => item.id === fileId);
    if (!meta || meta.cloudPath) return;
    const record = await idbGet(STORE_PROJECT_FILES, fileId);
    if (!record?.blob || record.blob.size > 100 * 1024 * 1024) return;
    activeProjectBackups += 1;
    announced = true;
    if (activeProjectBackups === 1) {
      window.dispatchEvent(new CustomEvent("sp:assistant-status", {
        detail: { active: true, message: "Backing up project files to your private cloud…" }
      }));
    }
    const path = await uploadPouchFileToCloud(record.blob, "projects");
    setProjectFileCloudPath(projectId, fileId, path);
  } catch (error) {
    console.warn("[SP-Flow] Project file cloud backup skipped:", error?.message || error);
  } finally {
    projectBackupInFlight.delete(key);
    if (announced) {
      activeProjectBackups = Math.max(0, activeProjectBackups - 1);
      if (activeProjectBackups === 0) {
        window.dispatchEvent(new CustomEvent("sp:assistant-status", { detail: { active: false } }));
      }
    }
  }
}
function queueProjectFileCloudBackup(projectId, fileId) {
  window.setTimeout(() => { void backupProjectFileToCloud(projectId, fileId); }, 0);
}

/** Project-local embedding records. Vectors stay in this browser's IndexedDB. */
export async function getProjectAIEmbeddings(projectId) {
  const all = await idbOp(STORE_PROJECT_AI_VECTORS, "readonly", (os) => os.getAll());
  return (all || []).filter((item) => item.projectId === String(projectId || ""));
}

export async function saveProjectAIEmbeddings(projectId, fileId, records = []) {
  const pid = String(projectId || ""), fid = String(fileId || "");
  if (!pid || !fid) throw new Error("A project and file are required to save embeddings.");
  const all = await idbOp(STORE_PROJECT_AI_VECTORS, "readonly", (os) => os.getAll());
  await idbOp(STORE_PROJECT_AI_VECTORS, "readwrite", (os) => {
    (all || []).filter((item) => item.projectId === pid && item.fileId === fid).forEach((item) => os.delete(item.id));
    records.forEach((item) => {
      if (Array.isArray(item.vector) && item.id && item.projectId === pid && item.fileId === fid) os.put(item);
    });
  });
  return records.length;
}

export async function deleteProjectAIEmbeddings(projectId, fileId = "") {
  const pid = String(projectId || ""), fid = String(fileId || "");
  if (!pid) return;
  const all = await idbOp(STORE_PROJECT_AI_VECTORS, "readonly", (os) => os.getAll());
  await idbOp(STORE_PROJECT_AI_VECTORS, "readwrite", (os) => {
    (all || []).filter((item) => item.projectId === pid && (!fid || item.fileId === fid)).forEach((item) => os.delete(item.id));
  });
}

export async function deleteProjectFile(projectId, fileId) {
  const list = getProjects(), p = list.find((x) => x.id === projectId);
  if (!p) return null;
  const meta = (p.files || []).find((file) => file.id === fileId);
  p.files = (p.files || []).filter((f) => f.id !== fileId); p.updatedAt = Date.now();
  await idbDelete(STORE_PROJECT_FILES, fileId);
  if (meta?.cloudPath) {
    try { await deletePrivateFile(meta.cloudPath); }
    catch (error) { console.warn("[SP-Flow] Private project-file cleanup deferred:", error?.message || error); }
  }
  await deleteProjectAIEmbeddings(projectId, fileId);
  writeJSON(KEY_PROJECTS, list);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project: p } }));
  return p;
}

export function attachToolToProject(projectId, toolId) {
  const list = getProjects(), p = list.find((x) => x.id === projectId);
  if (!p || !toolId) return null;
  const current = [...new Set(p.toolIds || [])];
  if (current.includes(toolId)) return p;
  if (current.length >= MAX_TOOLS_PER_PROJECT) return p;
  p.toolIds = [...current, toolId];
  p.updatedAt = Date.now();
  writeJSON(KEY_PROJECTS, list); recordToolUsage([toolId]);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project: p } }));
  return p;
}

export function removeToolFromProject(projectId, toolId) {
  const list = getProjects(), p = list.find((x) => x.id === projectId);
  if (!p || !toolId) return null;
  p.toolIds = (p.toolIds || []).filter((id) => id !== toolId);
  p.updatedAt = Date.now();
  writeJSON(KEY_PROJECTS, list);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project: p } }));
  return p;
}

export function updateProjectInfo(projectId, patch = {}) {
  const list = getProjects(), p = list.find((x) => x.id === projectId);
  if (!p) return null;
  if (typeof patch.name === "string" && patch.name.trim()) p.name = patch.name.trim();
  if (typeof patch.notes === "string") p.notes = patch.notes.trim();
  if (typeof patch.aiCopilotEnabled === "boolean") p.aiCopilotEnabled = patch.aiCopilotEnabled;
  p.updatedAt = Date.now(); writeJSON(KEY_PROJECTS, list);
  window.dispatchEvent(new CustomEvent("sp:projects-changed", { detail: { project: p } }));
  return p;
}

export async function deleteProject(projectId) {
  const list = getProjects(), target = list.find((p) => p.id === projectId);
  for (const file of target?.files || []) {
    await idbDelete(STORE_PROJECT_FILES, file.id);
    if (file.cloudPath) {
      try { await deletePrivateFile(file.cloudPath); }
      catch (error) { console.warn("[SP-Flow] Private project-file cleanup deferred:", error?.message || error); }
    }
  }
  await deleteProjectAIEmbeddings(projectId);
  await deleteWorkspaceSession(projectId);
  if (getActiveProjectId() === projectId) setActiveProjectId("");
  const next = list.filter((p) => p.id !== projectId); writeJSON(KEY_PROJECTS, next);
  window.dispatchEvent(new CustomEvent("sp:projects-changed"));
  return next;
}

let cachedRandomOrder = null;
export function getSuggestedRoomTools(allTools = []) {
  if (!allTools.length) return [];
  const usage = getToolUsage(), projects = getProjects();
  const latestTool = [...allTools].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] || allTools[allTools.length - 1];
  if (projects.length > 0 || Object.keys(usage).length > 0) {
    const usedIds = Object.keys(usage).sort((a, b) => (usage[b].lastUsedAt - usage[a].lastUsedAt) || (usage[b].count - usage[a].count));
    const picked = [];
    usedIds.forEach((id) => { const f = allTools.find((t) => t.id === id); if (f && !picked.includes(f) && picked.length < 6) picked.push(f); });
    if (picked.length < 6) {
      for (const item of allTools.filter((t) => !picked.includes(t) && t.id !== latestTool?.id)) {
        if (picked.length >= (latestTool && !picked.includes(latestTool) ? 5 : 6)) break;
        picked.push(item);
      }
      if (latestTool && !picked.includes(latestTool) && picked.length < 6) picked.push(latestTool);
    }
    return picked.slice(0, 6);
  }
  const pool = allTools.filter((t) => t.id !== latestTool?.id);
  if (!cachedRandomOrder || cachedRandomOrder.length !== pool.length) {
    cachedRandomOrder = [...pool];
    for (let i = cachedRandomOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cachedRandomOrder[i], cachedRandomOrder[j]] = [cachedRandomOrder[j], cachedRandomOrder[i]];
    }
  }
  const firstFive = cachedRandomOrder.slice(0, 5);
  return latestTool ? [...firstFive, latestTool] : firstFive.slice(0, 6);
}

/* =========================================================
   ADMIN POUCHES
   ========================================================= */
export function getPouches() {
  const list = readJSON(KEY_POUCHES, []);
  return Array.isArray(list) ? list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)) : [];
}

export function createPouch({ name, color = "#fc7a00", description = "" }) {
  const pouches = getPouches(), now = Date.now();
  const pouch = { id: uid("pouch"), name: String(name || "").trim() || "Private Pouch", color, description: String(description || "").trim(), items: [], createdAt: now, updatedAt: now };
  pouches.unshift(pouch); writeJSON(KEY_POUCHES, pouches);
  window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  return pouch;
}

export async function deletePouch(pouchId) {
  const pouches = getPouches(), target = pouches.find((p) => p.id === pouchId);
  for (const item of target?.items || []) {
    if (item.kind !== "file") continue;
    await idbDelete(STORE_POUCH_FILES, item.id);
    if (item.cloudPath) {
      try { await deletePrivateFile(item.cloudPath); }
      catch (error) { console.warn("[SP-Flow] Private Pouch-file cleanup deferred:", error?.message || error); }
    }
  }
  const next = pouches.filter((p) => p.id !== pouchId); writeJSON(KEY_POUCHES, next);
  window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  return next;
}

export function addPouchNote(pouchId, { title, content }) {
  const pouches = getPouches(), pouch = pouches.find((p) => p.id === pouchId);
  if (!pouch) return null;
  const now = Date.now();
  pouch.items.unshift({ id: uid("pnote"), kind: "note", title: String(title || "").trim() || "Note", content: String(content || ""), createdAt: now });
  pouch.updatedAt = now; writeJSON(KEY_POUCHES, pouches);
  window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  return pouch;
}

export async function addPouchFiles(pouchId, files = []) {
  const pouches = getPouches(), pouch = pouches.find((p) => p.id === pouchId);
  if (!pouch) return null;
  const now = Date.now();
  for (const f of files) {
    const fileId = uid("pfile");
    await idbPut(STORE_POUCH_FILES, { id: fileId, pouchId, name: f.name, size: f.size, type: f.type || "application/octet-stream", blob: f, createdAt: now });
    pouch.items.unshift({ id: fileId, kind: "file", title: f.name, fileName: f.name, fileSize: f.size, fileType: f.type || "application/octet-stream", cloudUrl: "", createdAt: now });
  }
  pouch.updatedAt = now; writeJSON(KEY_POUCHES, pouches);
  window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  return pouch;
}

export function setPouchFileCloudPath(pouchId, itemId, cloudPath) {
  const pouches = getPouches(), pouch = pouches.find((p) => p.id === pouchId);
  const item = pouch?.items.find((i) => i.id === itemId);
  if (item) {
    item.cloudPath = String(cloudPath || "");
    writeJSON(KEY_POUCHES, pouches);
    window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  }
  return item || null;
}

// Kept for legacy public-image Pouch links created before private user storage.
export function setPouchFileCloudUrl(pouchId, itemId, cloudUrl) {
  const pouches = getPouches(), pouch = pouches.find((p) => p.id === pouchId);
  const item = pouch?.items.find((i) => i.id === itemId);
  if (item) { item.cloudUrl = cloudUrl; writeJSON(KEY_POUCHES, pouches); window.dispatchEvent(new CustomEvent("sp:pouches-changed")); }
  return item || null;
}

export async function getPouchFileRecord(fileId) {
  const localRecord = await idbGet(STORE_POUCH_FILES, fileId);
  if (localRecord?.blob) return localRecord;
  const itemWithPouch = getPouches().flatMap((pouch) =>
    (pouch.items || []).map((item) => ({ pouch, item }))
  ).find((entry) => entry.item.id === fileId);
  const item = itemWithPouch?.item;
  if (!item?.cloudPath) return localRecord || null;
  const blob = await downloadPrivateFileBlob(item.cloudPath);
  const record = {
    id: fileId,
    pouchId: itemWithPouch.pouch.id,
    name: item.fileName || item.title || "file",
    size: item.fileSize || blob.size,
    type: item.fileType || blob.type || "application/octet-stream",
    blob,
    createdAt: item.createdAt || Date.now(),
  };
  await idbPut(STORE_POUCH_FILES, record);
  return record;
}

export async function deletePouchItem(pouchId, itemId) {
  const pouches = getPouches(), pouch = pouches.find((p) => p.id === pouchId);
  if (!pouch) return null;
  const target = pouch.items.find((i) => i.id === itemId);
  if (target?.kind === "file") await idbDelete(STORE_POUCH_FILES, itemId);
  pouch.items = pouch.items.filter((i) => i.id !== itemId); pouch.updatedAt = Date.now();
  writeJSON(KEY_POUCHES, pouches);
  window.dispatchEvent(new CustomEvent("sp:pouches-changed"));
  return pouch;
}

export function saveLinkToPouch(link, targetPouchId = "") {
  const normalized = normalizeTreeLink(link || {}, 0);
  const pouches = getPouches();
  let pouch = targetPouchId
    ? pouches.find((p) => p.id === targetPouchId)
    : pouches.find((p) => p.name.toLowerCase() === "tree links") || pouches[0] || null;

  if (!pouch) {
    pouch = createPouch({
      name: "Tree Links",
      color: "#22c55e",
      description: "Saved free resources from Dev Tree Link",
    });
  }

  const alreadyExists = (pouch.items || []).some(
    (item) => item.kind === "note" && String(item.content || "").includes(normalized.url)
  );
  if (alreadyExists) {
    return { status: "exists", pouch, link: normalized };
  }

  const note = formatTreeLinkPouchNote(normalized);
  const updated = addPouchNote(pouch.id, note);
  return { status: "added", pouch: updated || pouch, link: normalized };
}