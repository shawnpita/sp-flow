// js/admin-login.js — shows a sign-in sheet on the admin page until you are logged in.
import { db, session, signIn } from "./db.js";
import { setSupabaseAdminActive } from "./store.js";

async function hasApprovedAdminSession() {
  if (!(await session())) return false;
  const client = await db();
  const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
  return !error && data?.isAdmin === true;
}

const field = "padding:12px;border-radius:12px;border:1px solid #cbd5e1;font-size:16px";

export async function requireAdmin() {
  if (await hasApprovedAdminSession()) { setSupabaseAdminActive(true); return; }
  await new Promise((done) => {
    const wrap = document.createElement("div");
    wrap.style.cssText =
      "position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.55);backdrop-filter:blur(12px)";
    wrap.innerHTML = `
      <form style="width:100%;max-width:340px;padding:24px;border-radius:22px;background:#fff;color:#111827;display:grid;gap:12px;font-family:inherit">
        <h2 style="margin:0">Admin sign in</h2>
        <input name="email" type="email" placeholder="Email" autocomplete="username" required style="${field}">
        <input name="password" type="password" placeholder="Password" autocomplete="current-password" required style="${field}">
        <button style="padding:12px;border:0;border-radius:30px;background:#fc7a00;color:#fff;font-size:16px;font-weight:600">Sign in</button>
        <p class="err" style="margin:0;min-height:1em;color:#ff453a;font-size:14px"></p>
      </form>`;
    wrap.firstElementChild.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await signIn(f.email.value, f.password.value);
        if (!(await hasApprovedAdminSession())) throw new Error("This account is not an approved SP-Flow administrator.");
        setSupabaseAdminActive(true);
        wrap.remove();
        done();
      } catch (err) {
        setSupabaseAdminActive(false);
        f.querySelector(".err").textContent = err.message;
      }
    };
    document.body.appendChild(wrap);
  });
}
