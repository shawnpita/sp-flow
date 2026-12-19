import { db, session } from "./db.js";
import { isAdminProfile } from "./store.js";
import { DEFAULT_PUSH_CATEGORIES, PUSH_NOTIFICATION_TYPES, normalizeNotificationUrl, normalizePushCategories, validateNotificationDraft } from "./push-utils.js";

const DEVICE_KEY = "sp_flow_push_device_id";
const PREF_KEY = "sp_flow_push_categories";
const READ_KEY = "sp_flow_push_read";
const ICON_URL = new URL("../images/icon.jpeg", import.meta.url).href;
const esc = (v = "") => String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const readJson = (key, fallback) => { try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return "sp-" + Date.now().toString(36); }
}
const preferences = () => normalizePushCategories(readJson(PREF_KEY, [...DEFAULT_PUSH_CATEGORIES]));
const readIds = () => new Set((Array.isArray(readJson(READ_KEY, [])) ? readJson(READ_KEY, []) : []).map(String));
const saveReadIds = (ids) => writeJson(READ_KEY, [...ids].slice(-500));
function setBadge(count) {
  const badge = document.getElementById("sp-nav-notification-count");
  if (!badge) return;
  const n = Math.max(0, Number(count) || 0);
  badge.textContent = n > 99 ? "99+" : String(n);
  badge.hidden = n === 0;
}
async function api(action, payload = {}) {
  const client = await db();
  const { data, error } = await client.functions.invoke("sp-push", { body: { action, ...payload } });
  if (error) {
    let detail = data?.error;
    const response = error.context;
    if (!detail && response && typeof response.clone === "function") {
      try {
        const payload = await response.clone().json();
        detail = payload?.error || payload?.message;
      } catch { /* Keep the SDK error when the response body is unavailable. */ }
    }
    throw new Error(detail || error.message || "Push service unavailable.");
  }
  if (data?.ok === false) throw new Error(data.error || "Push request failed.");
  return data || {};
}
function status(el, message, kind = "info") {
  if (!el) return;
  el.textContent = message;
  el.className = "sp-push-status is-" + kind;
}
function typeFor(id) { return PUSH_NOTIFICATION_TYPES.find((item) => item.id === id) || PUSH_NOTIFICATION_TYPES[0]; }
function renderHistory(container, rows, admin = false) {
  if (!container) return;
  if (!rows?.length) {
    container.innerHTML = '<div class="sp-push-empty"><i class="fa-regular fa-bell-slash"></i><b>No notifications yet</b><span>New SP-Flow updates will appear here.</span></div>';
    return;
  }
  const read = readIds();
  container.innerHTML = rows.map((row) => {
    const type = typeFor(row.kind);
    const unread = !admin && !read.has(String(row.id));
    const date = row.sent_at || row.created_at;
    const meta = admin
      ? esc(row.delivered_count || 0) + " delivered · " + esc(row.failed_count || 0) + " failed · " + esc(row.targeted_count || 0) + " targeted"
      : (date ? new Date(date).toLocaleString() : "Recently");
    return '<article class="sp-push-notice-card' + (unread ? " is-unread" : "") + '">' +
      '<span class="sp-push-notice-icon"><i class="fa-solid ' + esc(type.icon) + '"></i></span>' +
      '<div class="sp-push-notice-content"><div class="sp-push-notice-top"><span class="sp-push-kind">' + esc(type.label) +
      '</span>' + (unread ? '<span class="sp-push-unread-dot" aria-label="Unread"></span>' : "") + '</div>' +
      '<h3>' + esc(row.title || "SP-Flow update") + '</h3><p>' + esc(row.body || "") + '</p><small class="sp-push-history-meta">' + esc(meta) + '</small>' +
      (admin
        ? '<button type="button" class="pg-ghost-danger sp-push-delete" data-delete-notification="' + esc(row.id) + '" aria-label="Delete published notification"><i class="fa-regular fa-trash-can"></i> Delete broadcast</button>'
        : '<button type="button" class="sp-push-open-link" data-open-notification="' + esc(row.id) +
          '" data-notification-url="' + esc(normalizeNotificationUrl(row.url)) + '">Open update <i class="fa-solid fa-arrow-right"></i></button>') +
      '</div></article>';
  }).join("");
}
async function refreshBadge() {
  try {
    const result = await api("history");
    const read = readIds();
    setBadge((result.notifications || []).filter((row) => !read.has(String(row.id))).length);
  } catch { /* backend may not be configured yet */ }
}
function decodeKey(value) {
  const base64 = String(value || "").replace(/-/g,"+").replace(/_/g,"/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}
async function readyPushManager() {
  if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Web Push is not supported in this browser context.");
  }
  const reg = await navigator.serviceWorker.ready;
  if (!reg.pushManager) throw new Error("This browser does not support Web Push.");
  return reg.pushManager;
}
async function enableDevice() {
  if (!("Notification" in window)) throw new Error("This browser does not support notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error(permission === "denied"
    ? "Notifications are blocked in browser settings." : "Notification permission was not granted.");
  const config = await api("config");
  if (!config.configured || !config.publicKey) throw new Error("The push service is not configured by the SP-Flow admin yet.");
  const manager = await readyPushManager();
  let sub = await manager.getSubscription();
  if (!sub) sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(config.publicKey) });
  await api("subscribe", {
    subscription: sub.toJSON(), deviceId: deviceId(),
    categories: preferences(), userAgent: navigator.userAgent || "",
  });
}
async function disableDevice() {
  const manager = await readyPushManager();
  const sub = await manager.getSubscription();
  if (!sub) return;
  try { await api("unsubscribe", { endpoint: sub.endpoint }); }
  finally { await sub.unsubscribe(); }
}
function openRoute(value) {
  const hash = normalizeNotificationUrl(value);
  const [route, query = ""] = hash.slice(1).split("?");
  const params = Object.fromEntries(new URLSearchParams(query).entries());
  if (window.spRouter?.navigate) window.spRouter.navigate(route, params);
  else window.location.hash = hash;
}
function preferenceMarkup(selected) {
  return PUSH_NOTIFICATION_TYPES.map((item) => '<label class="sp-push-pref"><input type="checkbox" data-sp-push-category="' +
    esc(item.id) + '"' + (selected.includes(item.id) ? " checked" : "") + '><span><b>' + esc(item.label) +
    '</b><small>' + esc(item.description) + "</small></span></label>").join("");
}

export const notificationCenterRoute = {
  parentTab: "profile",
  render: () => '<header class="pg-head"><div class="pg-head-left">' +
    '<button class="pg-icon-btn pg-back-btn" type="button" data-action="back" aria-label="Go back"><i class="fa-solid fa-chevron-left"></i></button>' +
    '<div><h1 class="pg-title">Notifications</h1><p class="pg-sub">Your SP-Flow updates and device preferences</p></div></div>' +
    '<span class="pg-count-badge" id="sp-push-unread-count">Inbox</span></header>' +
    '<section class="pg-section"><div class="pg-card sp-push-hero"><div class="sp-push-hero-icon"><i class="fa-solid fa-bell"></i></div>' +
    '<div class="sp-push-hero-copy"><span class="sp-push-eyebrow">DEVICE NOTIFICATIONS</span><h2>Stay in the loop</h2>' +
    '<p id="sp-push-device-state">Checking notification support on this device…</p></div>' +
    '<div class="sp-push-hero-actions"><button type="button" class="pg-primary-btn" id="sp-push-enable">Enable notifications</button>' +
    '<button type="button" class="pg-ghost-btn" id="sp-push-disable" hidden>Turn off on this device</button></div></div>' +
    '<p id="sp-push-status" class="sp-push-status" role="status" aria-live="polite"></p></section>' +
    '<section class="pg-section"><div class="pg-sec-head"><div><h2 class="pg-h2">Notification preferences</h2><p class="pg-sub">Choose which updates this device can receive.</p></div></div>' +
    '<div class="pg-card sp-push-pref-grid" id="sp-push-preferences">' + preferenceMarkup(preferences()) + '</div></section>' +
    '<section class="pg-section"><div class="pg-sec-head"><div><h2 class="pg-h2">Your inbox</h2><p class="pg-sub">Recent announcements and studio updates.</p></div>' +
    '<button type="button" class="pg-ghost-btn" id="sp-push-mark-all">Mark all read</button></div>' +
    '<div id="sp-push-inbox" class="sp-push-inbox"><div class="sp-push-empty">Loading notifications…</div></div></section>',
  mount: (page, { back }) => {
    page.querySelector("[data-action='back']")?.addEventListener("click", back);
    const state = page.querySelector("#sp-push-device-state");
    const notice = page.querySelector("#sp-push-status");
    const enable = page.querySelector("#sp-push-enable");
    const disable = page.querySelector("#sp-push-disable");
    const inbox = page.querySelector("#sp-push-inbox");
    const count = page.querySelector("#sp-push-unread-count");
    const prefs = page.querySelector("#sp-push-preferences");
    const refresh = async () => {
      try {
        const supported = window.isSecureContext && "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
        const manager = supported ? await readyPushManager() : null;
        const sub = manager ? await manager.getSubscription() : null;
        state.textContent = !supported ? "Web Push is not supported in this browser context."
          : Notification.permission === "denied" ? "Notifications are blocked in this browser's site settings."
          : sub ? "Notifications are enabled on this device." : "Notifications are not enabled on this device yet.";
        enable.hidden = Boolean(sub);
        disable.hidden = !sub;
        enable.disabled = !supported || Notification.permission === "denied";
      } catch (error) {
        state.textContent = error.message || "Push notifications are not available.";
        enable.disabled = true;
      }
      try {
        const result = await api("history");
        const rows = result.notifications || [];
        renderHistory(inbox, rows);
        const read = readIds();
        const unread = rows.filter((row) => !read.has(String(row.id))).length;
        count.textContent = unread ? unread + " unread" : "All caught up";
        setBadge(unread);
      } catch (error) {
        inbox.innerHTML = '<div class="sp-push-empty"><b>Inbox unavailable</b><span>' + esc(error.message) + "</span></div>";
        count.textContent = "Unavailable";
      }
    };
    enable?.addEventListener("click", async () => {
      enable.disabled = true;
      status(notice, "Requesting permission and registering this device…");
      try { await enableDevice(); status(notice, "This device is subscribed to SP-Flow notifications.", "success"); }
      catch (error) { status(notice, error.message || "Could not enable notifications.", "error"); }
      await refresh();
    });
    disable?.addEventListener("click", async () => {
      disable.disabled = true;
      try { await disableDevice(); status(notice, "Push notifications were turned off on this device.", "success"); }
      catch (error) { status(notice, error.message || "Could not turn off notifications.", "error"); }
      disable.disabled = false;
      await refresh();
    });
    prefs?.addEventListener("change", async () => {
      const selected = [...prefs.querySelectorAll("[data-sp-push-category]:checked")].map((item) => item.dataset.spPushCategory);
      if (!selected.length) {
        status(notice, "Keep at least one notification type selected.", "error");
        const first = prefs.querySelector("[data-sp-push-category]");
        if (first) first.checked = true;
        return;
      }
      writeJson(PREF_KEY, normalizePushCategories(selected));
      try {
        const manager = await readyPushManager();
        const sub = await manager.getSubscription();
        if (sub) await api("subscribe", { subscription: sub.toJSON(), deviceId: deviceId(), categories: selected, userAgent: navigator.userAgent || "" });
        status(notice, "Notification preferences saved for this device.", "success");
      } catch { status(notice, "Preferences saved locally. They will sync when push is enabled.", "info"); }
    });
    page.querySelector("#sp-push-mark-all")?.addEventListener("click", () => {
      const ids = readIds();
      inbox.querySelectorAll("[data-open-notification]").forEach((button) => ids.add(String(button.dataset.openNotification)));
      saveReadIds(ids);
      refresh();
    });
    inbox?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-open-notification]");
      if (!button) return;
      const ids = readIds();
      ids.add(String(button.dataset.openNotification));
      saveReadIds(ids);
      openRoute(button.dataset.notificationUrl);
    });
    refresh();
  },
};

export const adminNotificationsRoute = {
  parentTab: "profile",
  render: () => {
    if (!isAdminProfile()) return '<header class="pg-head"><div class="pg-head-left"><button class="pg-icon-btn" type="button" data-action="back" aria-label="Go back"><i class="fa-solid fa-chevron-left"></i></button><h1 class="pg-title">Push notifications</h1></div></header>' +
      '<div class="pg-card pg-empty-state"><div class="pg-empty-ico"><i class="fa-solid fa-lock"></i></div><h3>Admin Profile Required</h3>' +
      '<p>Unlock Admin Profile to compose and send notifications.</p><button type="button" class="pg-primary-btn" onclick="openDashboardModal()">Unlock Admin Access</button></div>';
    const options = PUSH_NOTIFICATION_TYPES.map((item) => '<option value="' + esc(item.id) + '">' + esc(item.label) + "</option>").join("");
    return '<header class="pg-head"><div class="pg-head-left"><button class="pg-icon-btn pg-back-btn" type="button" data-action="back" aria-label="Go back"><i class="fa-solid fa-chevron-left"></i></button>' +
      '<div><h1 class="pg-title">Push notifications</h1><p class="pg-sub">Compose updates for subscribed SP-Flow devices.</p></div></div></header>' +
      '<section class="pg-section"><div class="pg-card sp-push-admin-intro"><div class="sp-push-hero-icon"><i class="fa-solid fa-paper-plane"></i></div><div>' +
      '<span class="sp-push-eyebrow">ADMIN BROADCAST</span><h2>Send an update</h2><p id="sp-push-admin-auth">Checking Supabase admin access…</p>' +
      '<p id="sp-push-admin-config" class="sp-push-muted">Checking push delivery configuration…</p></div></div></section>' +
      '<section class="pg-section"><div class="pg-card pg-form-card sp-push-compose"><form id="sp-push-admin-form">' +
      '<div class="pg-sec-head"><div><h2 class="pg-h2">Compose notification</h2><p class="pg-sub">Messages are sent immediately, not scheduled.</p></div><span class="pg-count-badge">Live push</span></div>' +
      '<div class="pg-two-col"><div><label class="pg-mini-label" for="sp-push-title">Notification title</label><input id="sp-push-title" class="pg-input" maxlength="80" placeholder="e.g. Audio export is ready" required></div>' +
      '<div><label class="pg-mini-label" for="sp-push-kind">Notification type</label><select id="sp-push-kind" class="pg-input">' + options + '</select></div></div>' +
      '<label class="pg-mini-label" for="sp-push-body">Message</label><textarea id="sp-push-body" class="pg-input pg-textarea" rows="3" maxlength="240" placeholder="Write a useful, short message…" required></textarea>' +
      '<div class="pg-two-col"><div><label class="pg-mini-label" for="sp-push-audience">Recipients</label><select id="sp-push-audience" class="pg-input">' +
      '<option value="interested">Devices following this notification type</option><option value="all">All opted-in devices (ignore type preferences)</option></select></div>' +
      '<div><label class="pg-mini-label" for="sp-push-url">Open inside SP-Flow (optional)</label><input id="sp-push-url" class="pg-input" maxlength="200" placeholder="#explore or #room"></div></div>' +
      '<div class="sp-push-preview"><span class="sp-push-eyebrow">DEVICE PREVIEW</span><div class="sp-push-preview-row"><img src="' + esc(ICON_URL) + '" alt=""><div>' +
      '<b id="sp-push-preview-title">Your notification title</b><p id="sp-push-preview-body">Your message will appear here.</p><small>SP-Flow · now</small></div></div></div>' +
      '<div class="sp-push-form-footer"><p id="sp-push-admin-status" class="sp-push-status" role="status" aria-live="polite">Ready when delivery is configured.</p>' +
      '<button type="submit" class="pg-primary-btn" id="sp-push-send"><i class="fa-solid fa-paper-plane"></i> Send notification</button></div></form></div></section>' +
      '<section class="pg-section"><div class="pg-sec-head"><div><h2 class="pg-h2">Recent broadcasts</h2><p class="pg-sub">Delivery totals from the push service.</p></div></div>' +
      '<div id="sp-push-admin-history" class="sp-push-admin-history"><div class="sp-push-empty">Loading history…</div></div></section>';
  },
  mount: (page, { back }) => {
    page.querySelector("[data-action='back']")?.addEventListener("click", back);
    if (!isAdminProfile()) return;
    const authLabel = page.querySelector("#sp-push-admin-auth");
    const configLabel = page.querySelector("#sp-push-admin-config");
    const message = page.querySelector("#sp-push-admin-status");
    const form = page.querySelector("#sp-push-admin-form");
    const send = page.querySelector("#sp-push-send");
    const title = page.querySelector("#sp-push-title");
    const body = page.querySelector("#sp-push-body");
    const kind = page.querySelector("#sp-push-kind");
    const audience = page.querySelector("#sp-push-audience");
    const destination = page.querySelector("#sp-push-url");
    const history = page.querySelector("#sp-push-admin-history");
    let configured = false;
    let authenticated = false;
    const syncSend = () => { send.disabled = !configured || !authenticated; };
    const refreshHistory = async () => {
      try { const result = await api("history"); renderHistory(history, result.notifications || [], true); }
      catch (error) { history.innerHTML = '<div class="sp-push-empty"><b>History is unavailable</b><span>' + esc(error.message) + "</span></div>"; }
    };
    history?.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-delete-notification]");
      if (!button) return;
      const id = String(button.dataset.deleteNotification || "");
      if (!id || !window.confirm("Delete this published notification from the SP-Flow broadcast history? This cannot retract a notification already delivered to a device.")) return;
      button.disabled = true;
      try {
        await api("delete", { id });
        status(message, "Notification removed from broadcast history.", "success");
        await refreshHistory();
      } catch (error) {
        button.disabled = false;
        status(message, "Could not delete notification: " + (error?.message || "Please try again."), "error");
      }
    });
    session().then((current) => {
      authenticated = Boolean(current?.user?.email);
      authLabel.textContent = authenticated
        ? "Signed in as " + current.user.email + ". The server checks the approved admin list before sending."
        : "A Supabase-authenticated admin account is required. Local-only Admin mode cannot broadcast.";
      syncSend();
    }).catch(() => { authLabel.textContent = "A Supabase-authenticated admin account is required."; syncSend(); });
    api("config").then((value) => {
      configured = Boolean(value.configured && value.publicKey);
      configLabel.textContent = configured ? "Push delivery is configured." : "Push delivery is not configured: " + ({ missing_vapid_keys: "SP_FLOW_VAPID_KEYS is missing.", missing_vapid_subject: "SP_FLOW_VAPID_SUBJECT must begin with mailto:.", invalid_vapid_json: "SP_FLOW_VAPID_KEYS is not valid JSON.", invalid_vapid_key: "The VAPID key data could not be imported. Check that it was generated with the SP-Flow generator." }[value.reason] || "Unknown VAPID configuration error (" + String(value.reason || "no diagnostic returned") + ").");
      configLabel.className = configured ? "sp-push-muted is-ready" : "sp-push-muted is-warning";
      syncSend();
    }).catch((error) => {
      configLabel.textContent = "Push service unavailable: " + error.message;
      configLabel.className = "sp-push-muted is-warning";
      syncSend();
    });
    const preview = () => {
      page.querySelector("#sp-push-preview-title").textContent = title.value.trim() || "Your notification title";
      page.querySelector("#sp-push-preview-body").textContent = body.value.trim() || "Your message will appear here.";
    };
    title?.addEventListener("input", preview);
    body?.addEventListener("input", preview);
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const draft = validateNotificationDraft({ title: title.value, body: body.value, kind: kind.value, audience: audience.value, url: destination.value });
      if (!draft.ok) { status(message, draft.error, "error"); return; }
      if (!configured || !authenticated) {
        status(message, "Connect an approved Supabase admin account and configure push delivery first.", "error");
        return;
      }
      send.disabled = true;
      status(message, "Sending to subscribed devices…");
      try {
        const result = await api("broadcast", draft.value);
        status(message, "Sent: " + result.delivered + " delivered · " + result.failed + " failed · " + result.targeted + " targeted.",
          result.failed ? "info" : "success");
        form.reset();
        preview();
        await refreshHistory();
      } catch (error) { status(message, error.message || "The notification could not be sent.", "error"); }
      finally { syncSend(); }
    });
    refreshHistory();
  },
};

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "SP_FLOW_PUSH_RECEIVED") refreshBadge();
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", refreshBadge, { once: true });
else refreshBadge();
