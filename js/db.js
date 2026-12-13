// js/db.js — Supabase data layer + local cache normalization.
import { defaultData, normalizeAppData } from "./data.js";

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
          detectSessionInUrl: false,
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
  let timeoutId = null;

  try {
    // Bound the complete load, including the initial dynamic Supabase SDK import.
    const request = (async () => {
      const sb = await db();
      const { data, error } = await sb
        .from("site_data")
        .select("data")
        .eq("id", "main")
        .maybeSingle();

      if (error) throw error;
      return data?.data || null;
    })();

    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Supabase load timeout")), 6000);
    });

    const remoteData = await Promise.race([request, timeout]);
    if (remoteData) return writeCache(remoteData, { silentIfSame: true });
  } catch (error) {
    // Keep the app usable when the SDK CDN, Supabase, or network is unavailable.
    console.warn("Using local app data after remote load failed:", error?.message || error);
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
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
  const ext = (file.name?.split(".").pop() || "png").toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from("images").upload(path, file, { cacheControl: "31536000", contentType: file.type });
  if (error) throw error;
  return sb.storage.from("images").getPublicUrl(path).data.publicUrl;
}

export async function uploadPouchFileToCloud(file) {
  const sb = await db();
  const path = `pouch/${Date.now()}-${(file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const { error } = await sb.storage.from("images").upload(path, file, { cacheControl: "31536000", contentType: file.type || "application/octet-stream" });
  if (error) throw error;
  return sb.storage.from("images").getPublicUrl(path).data.publicUrl;
}

export async function session() { try { return (await (await db()).auth.getSession()).data.session; } catch { return null; } }
export async function signIn(email, password) {
  const { error } = await (await db()).auth.signInWithPassword({ email, password });
  if (error) throw error;
  window.dispatchEvent(new CustomEvent("sp:profile-changed"));
}
export async function signOut() {
  try { await (await db()).auth.signOut(); }
  finally { window.dispatchEvent(new CustomEvent("sp:profile-changed")); }
}