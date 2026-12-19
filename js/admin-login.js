// js/admin-login.js — shows a sign-in sheet on the admin page until you are logged in.
import { db, session, signIn } from "./db.js";
import { isAdminProfile, setAdminLocal, setSupabaseAdminActive } from "./store.js";

async function checkCloudAdminSession(activeSession) {
  if (!activeSession?.access_token) return false;
  if (String(activeSession?.user?.app_metadata?.role || "").toLowerCase() === "admin") return true;
  try {
    const client = await db();
    const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
    return !error && data?.isAdmin === true;
  } catch {
    return false;
  }
}

const field = "padding:12px;border-radius:12px;border:1px solid #cbd5e1;font-size:16px";

export async function requireAdmin() {
  const existing = await session();
  if (existing?.access_token) {
    const cloudAdmin = await checkCloudAdminSession(existing);
    setSupabaseAdminActive(cloudAdmin);
    if (cloudAdmin || isAdminProfile(existing)) { setAdminLocal(true); return; }
  }
  await new Promise((done) => {
    const wrap = document.createElement("div");
    wrap.style.cssText =
      "position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.55);backdrop-filter:blur(12px)";
    wrap.innerHTML = `
      <form style="width:100%;max-width:340px;padding:24px;border-radius:22px;background:#fff;color:#111827;display:grid;gap:12px;font-family:inherit">
        <h2 style="margin:0">Admin sign in</h2>
        <p style="margin:0;color:#475569;font-size:13px;line-height:1.4">Sign in with your Supabase account to unlock Admin editing on this device.</p>
        <input name="email" type="email" placeholder="Email" autocomplete="username" required style="${field}">
        <input name="password" type="password" placeholder="Password" autocomplete="current-password" required style="${field}">
        <button style="padding:12px;border:0;border-radius:30px;background:#fc7a00;color:#fff;font-size:16px;font-weight:600">Sign in</button>
        <p class="err" style="margin:0;min-height:1em;color:#ff453a;font-size:14px"></p>
      </form>`;
    wrap.firstElementChild.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await signIn(f.email.value.trim(), f.password.value);
        const activeSession = await session();
        const cloudAdmin = await checkCloudAdminSession(activeSession);
        setSupabaseAdminActive(cloudAdmin);
        setAdminLocal(true);
        wrap.remove();
        done();
      } catch (err) {
        setSupabaseAdminActive(false);
        setAdminLocal(false);
        f.querySelector(".err").textContent = err.message || "Sign-in failed.";
      }
    };
    document.body.appendChild(wrap);
  });
}
