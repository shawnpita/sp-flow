// js/db.js — Supabase data layer + local cache normalization.
import { defaultData, normalizeAppData } from "./data.js";
import { optimizePublicImage } from "./image-upload-optimizer.js";

const SUPABASE_URL = "https://wburofbjvlexogtyleto.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndidXJvZmJqdmxleG9ndHlsZXRvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5NzEwNDMsImV4cCI6MjExMjU0NzA0M30.uHMkDW6XclmgzOIG4iVy3Wwn0mdx6M0cwuwKAApK2ig";
const CACHE_KEY = "appData";

const GLOBAL_SB_PROMISE_KEY = "__spSupabaseClientPromise";

export async function db() {
  if (!globalThis[GLOBAL_SB_PROMISE_KEY]) {
    globalThis[GLOBAL_SB_PROMISE_KEY] = import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm")
      .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: "pkce",
          storageKey: "sp-flow-auth-client",
        },
      }));
  }
  return globalThis[GLOBAL_SB_PROMISE_KEY];
}

export const readCache = () => { try { const r = localStorage.getItem(CACHE_KEY); return r ? normalizeAppData(JSON.parse(r)) : null; } catch { return null; } };
export const writeCache = (d, { silentIfSame = false } = {}) => {
  const norm = normalizeAppData(d);
  try {
    const nextJson = JSON.stringify(norm);
    const prevJson = localStorage.getItem(CACHE_KEY);
    localStorage.setItem(CACHE_KEY, nextJson);
    if (!silentIfSame || prevJson !== nextJson) {
      window.dispatchEvent(new CustomEvent("sp:data-changed", { detail: norm }));
    }
    return norm;
  } catch { return norm; }
};

export async function loadData() {
  try {
    const sb = await db();
    const { data, error } = await Promise.race([
      sb.from("site_data").select("data").eq("id", "main").maybeSingle(),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 4000)),
    ]);
    if (error) {
      // Remote site_data table may require auth; fall back gracefully to local cache or defaults.
      return readCache() || normalizeAppData(defaultData);
    }
    if (data?.data) return writeCache(data.data, { silentIfSame: true });
  } catch {
    // Offline or network timeout — fallback to local cache
  }
  return readCache() || normalizeAppData(defaultData);
}

export async function saveData(d, { allowLocalOnly = false } = {}) {
  const norm = normalizeAppData(d);
  try {
    const sb = await db();
    const { error } = await sb.from("site_data").upsert({ id: "main", data: norm, updated_at: new Date().toISOString() });
    if (error) throw error;
    writeCache(norm);
    return { synced: true, data: norm };
  } catch (err) {
    if (allowLocalOnly) { writeCache(norm); return { synced: false, error: err, data: norm }; }
    throw err;
  }
}

export async function uploadImage(file) {
  const sb = await db();
  const uploadFile = await optimizePublicImage(file);
  const ext = uploadFile.type === "image/webp"
    ? "webp"
    : (uploadFile.name?.split(".").pop() || "png").toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from("images").upload(path, uploadFile, {
    cacheControl: "31536000",
    contentType: uploadFile.type || file.type || "application/octet-stream"
  });
  if (error) throw error;
  return sb.storage.from("images").getPublicUrl(path).data.publicUrl;
}

export async function uploadPouchFileToCloud(file, folder = "pouch") {
  if (!(file instanceof Blob)) throw new Error("Choose a valid file before uploading.");
  const sb = await db();
  const active = await session();
  const userId = String(active?.user?.id || "");
  if (!userId) throw new Error("Sign in to your SP-Flow account before syncing private files.");
  const safeFolder = String(folder || "pouch").replace(/[^a-z0-9_-]/gi, "").slice(0, 48) || "pouch";
  const originalName = String(file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file";
  const uniqueName = `${globalThis.crypto?.randomUUID?.() || Date.now().toString(36)}-${originalName}`;
  const path = `${userId}/${safeFolder}/${uniqueName}`;
  const { error } = await sb.storage.from("sp-user-files").upload(path, file, {
    cacheControl: "3600",
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function createPrivateFileSignedUrl(path, expiresIn = 900) {
  const sb = await db();
  const active = await session();
  const userId = String(active?.user?.id || "");
  const safePath = String(path || "").replace(/^\/+/, "");
  if (!userId || !safePath.startsWith(userId + "/")) {
    throw new Error("This private file does not belong to the signed-in account.");
  }
  const ttl = Math.max(60, Math.min(3600, Number(expiresIn) || 900));
  const { data, error } = await sb.storage.from("sp-user-files").createSignedUrl(safePath, ttl);
  if (error) throw error;
  if (!data?.signedUrl) throw new Error("A temporary download link could not be created.");
  return data.signedUrl;
}

export async function deletePrivateFile(path) {
  const sb = await db();
  const active = await session();
  const userId = String(active?.user?.id || "");
  const safePath = String(path || "").replace(/^\/+/, "");
  if (!userId || !safePath.startsWith(userId + "/")) {
    throw new Error("This private file does not belong to the signed-in account.");
  }
  const { error } = await sb.storage.from("sp-user-files").remove([safePath]);
  if (error) throw error;
  return true;
}

export async function downloadPrivateFileBlob(path) {
  const sb = await db();
  const active = await session();
  const userId = String(active?.user?.id || "");
  const safePath = String(path || "").replace(/^\/+/, "");
  if (!userId || !safePath.startsWith(userId + "/")) {
    throw new Error("This private file does not belong to the signed-in account.");
  }
  const { data, error } = await sb.storage.from("sp-user-files").download(safePath);
  if (error) throw error;
  if (!(data instanceof Blob)) throw new Error("The private file could not be restored.");
  return data;
}

export async function session() { try { return (await (await db()).auth.getSession()).data.session; } catch { return null; } }
export async function signIn(email, password) {
  const { error } = await (await db()).auth.signInWithPassword({ email, password });
  if (error) throw error;
  window.dispatchEvent(new CustomEvent("sp:profile-changed"));
}
export async function signUp(email, password) {
  const { data, error } = await (await db()).auth.signUp({ email, password });
  if (error) throw error;
  window.dispatchEvent(new CustomEvent("sp:profile-changed"));
  return data;
}
export async function signInWithGoogle() {
  const sb = await db();
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) throw error;
  return data;
}
export async function onAuthStateChange(handler) {
  const sb = await db();
  const { data } = sb.auth.onAuthStateChange((event, nextSession) => {
    handler(event, nextSession);
  });
  return () => data?.subscription?.unsubscribe?.();
}
export function getFunctionEndpoint(functionName) {
  const cleanName = String(functionName || "").replace(/[^a-z0-9_-]/gi, "");
  return {
    url: `${SUPABASE_URL}/functions/v1/${cleanName}`,
    apikey: SUPABASE_KEY
  };
}

export async function signOut() {
  try { await (await db()).auth.signOut(); }
  finally { window.dispatchEvent(new CustomEvent("sp:profile-changed")); }
}