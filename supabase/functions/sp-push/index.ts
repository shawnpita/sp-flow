import * as webpush from "jsr:@negrel/webpush@0.5.0";

const APP_ORIGIN = "https://shawnpita.github.io";
const APP_BASE = "/sp-flow/";
const KINDS = new Set(["announcements", "new-tools", "studio", "audio", "maintenance", "account"]);
const ROUTES = new Set([
  "home", "explore", "explore/interest", "explore/saved", "room", "room/create",
  "room/workspace", "tool", "audio-studio", "dev", "profile", "notifications",
  "profile/admin", "profile/admin-home", "profile/admin-notifications", "profile/pouch",
]);

const PROJECT_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const VAPID_JSON = Deno.env.get("SP_FLOW_VAPID_KEYS") || "";
const VAPID_SUBJECT = Deno.env.get("SP_FLOW_VAPID_SUBJECT") || "";
const ADMIN_EMAILS = (Deno.env.get("SP_FLOW_ADMIN_EMAILS") || "")
  .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);

let serverPromise: Promise<webpush.ApplicationServer> | null = null;

function cors(origin: string) {
  const allowed = origin === APP_ORIGIN || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    allowed,
    headers: {
      "Access-Control-Allow-Origin": allowed ? origin : APP_ORIGIN,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  };
}

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error || "Unexpected error");
}

async function rest(
  table: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  filters: Record<string, string> = {},
  body?: unknown,
  prefer = "",
) {
  if (!PROJECT_URL || !SERVICE_KEY) throw new Error("Supabase service role is not configured.");
  const url = new URL(PROJECT_URL + "/rest/v1/" + table);
  for (const [key, value] of Object.entries(filters)) url.searchParams.set(key, value);
  const headers: Record<string, string> = {
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try { data = JSON.parse(raw); } catch { data = raw; }
  }
  if (!response.ok) {
    const detail = data && typeof data === "object" ? data as Record<string, unknown> : {};
    throw new Error(String(detail.message || detail.details || raw || ("Database request failed: " + response.status)));
  }
  return data;
}

function safeRoute(raw: unknown) {
  const value = String(raw || "#notifications").trim();
  if (/^(?:https?:|javascript:|data:|\/\/)/i.test(value)) return "#notifications";
  const [route, query = ""] = (value.startsWith("#") ? value.slice(1) : value).split("?");
  if (!ROUTES.has(route)) return "#notifications";
  const safe = new URLSearchParams();
  for (const [key, val] of new URLSearchParams(query).entries()) {
    if (["id", "project", "tab", "tool"].includes(key) && val && val.length <= 120) safe.set(key, val);
  }
  return "#" + route + (safe.toString() ? "?" + safe.toString() : "");
}

function allowedPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    const host = url.hostname.toLowerCase();
    const allowedHost = host === "fcm.googleapis.com" ||
      host === "web.push.apple.com" ||
      host === "push.services.mozilla.com" ||
      host.endsWith(".push.services.mozilla.com") ||
      host === "notify.windows.com" ||
      host.endsWith(".notify.windows.com");
    return url.protocol === "https:" &&
      (!url.port || url.port === "443") &&
      !url.username && !url.password &&
      allowedHost;
  } catch { return false; }
}

function validSubscription(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const endpoint = String(item.endpoint || "");
  const keys = item.keys as Record<string, unknown> | undefined;
  if (!endpoint || endpoint.length > 2048 || !allowedPushEndpoint(endpoint)) return null;
  const p256dh = String(keys?.p256dh || "");
  const auth = String(keys?.auth || "");
  if (!p256dh || !auth || p256dh.length > 256 || auth.length > 256) return null;
  return { endpoint, keys: { p256dh, auth } };
}

async function applicationServer() {
  if (!VAPID_JSON || !VAPID_SUBJECT.startsWith("mailto:")) {
    throw new Error("VAPID keys or a mailto contact address are missing.");
  }
  if (!serverPromise) {
    serverPromise = (async () => {
      const keys = await webpush.importVapidKeys(JSON.parse(VAPID_JSON), { extractable: false });
      return await webpush.ApplicationServer.new({ contactInformation: VAPID_SUBJECT, vapidKeys: keys });
    })();
  }
  return await serverPromise;
}

async function requireAdmin(request: Request) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || !PROJECT_URL || !ANON_KEY) {
    return { user: null, response: json({ ok: false, error: "Sign in with an approved Supabase admin account to send notifications." }, 401) };
  }
  const response = await fetch(PROJECT_URL + "/auth/v1/user", {
    headers: { apikey: ANON_KEY, Authorization: "Bearer " + token },
  });
  if (!response.ok) return {
    user: null,
    response: json({ ok: false, error: "Your Supabase session is not valid. Sign in again." }, 401),
  };
  const user = await response.json();
  const email = String(user.email || "").toLowerCase();
  const role = String(user.app_metadata?.role || "").toLowerCase();
  if (role !== "admin" && !ADMIN_EMAILS.includes(email)) return {
    user: null,
    response: json({ ok: false, error: "This Supabase account is not on the SP-Flow notification admin allowlist." }, 403),
  };
  return { user, response: null };
}

async function subscribe(body: Record<string, unknown>) {
  const subscription = validSubscription(body.subscription);
  if (!subscription) return json({ ok: false, error: "Invalid push subscription or unsupported push-service endpoint." }, 400);
  const deviceId = String(body.deviceId || "").slice(0, 100);
  const categories = [...new Set((Array.isArray(body.categories) ? body.categories : [])
    .map(String).filter((kind) => KINDS.has(kind)))];
  if (!deviceId || !categories.length) return json({ ok: false, error: "A device ID and at least one notification type are required." }, 400);

  await rest("sp_push_subscriptions", "POST", { on_conflict: "endpoint" }, {
    endpoint: subscription.endpoint,
    subscription,
    device_id: deviceId,
    categories,
    user_agent: String(body.userAgent || "").slice(0, 500),
    updated_at: new Date().toISOString(),
  }, "resolution=merge-duplicates,return=minimal");
  return json({ ok: true, subscribed: true });
}

async function unsubscribe(body: Record<string, unknown>) {
  const endpoint = String(body.endpoint || "");
  if (!endpoint || endpoint.length > 2048 || !allowedPushEndpoint(endpoint)) {
    return json({ ok: false, error: "Invalid push endpoint." }, 400);
  }
  await rest("sp_push_subscriptions", "DELETE", { endpoint: "eq." + endpoint });
  return json({ ok: true, subscribed: false });
}

async function history() {
  const rows = await rest("sp_notifications", "GET", {
    select: "id,title,body,kind,url,audience,targeted_count,delivered_count,failed_count,status,created_at,sent_at",
    status: "in.(sent,partial)",
    order: "sent_at.desc,id.desc",
    limit: "1000",
  });
  return json({ ok: true, notifications: Array.isArray(rows) ? rows : [] });
}

async function deleteNotification(request: Request, body: Record<string, unknown>) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;
  const id = String(body.id || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ ok: false, error: "A valid notification ID is required." }, 400);
  }
  const deleted = await rest("sp_notifications", "DELETE", {
    id: "eq." + id,
    status: "in.(sent,partial,failed)",
  }, undefined, "return=representation");
  if (!Array.isArray(deleted) || deleted.length === 0) {
    return json({ ok: false, error: "The notification was not found or is still being sent." }, 404);
  }
  return json({ ok: true, deleted: true, id });
}

async function broadcast(request: Request, body: Record<string, unknown>) {
  const auth = await requireAdmin(request);
  if (auth.response) return auth.response;

  const title = String(body.title || "").trim();
  const text = String(body.body || "").trim();
  const kind = String(body.kind || "");
  const audience = String(body.audience || "interested");
  const url = safeRoute(body.url);
  if (title.length < 3 || title.length > 80) return json({ ok: false, error: "Title must be between 3 and 80 characters." }, 400);
  if (text.length < 3 || text.length > 240) return json({ ok: false, error: "Message must be between 3 and 240 characters." }, 400);
  if (!KINDS.has(kind)) return json({ ok: false, error: "Choose a valid notification type." }, 400);
  if (!["all", "interested"].includes(audience)) return json({ ok: false, error: "Choose a valid recipient group." }, 400);

  // Read every opted-in device in bounded pages; PostgREST commonly caps one
  // response at 1,000 rows even when the underlying project has more subscribers.
  const subscriptions: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const page = await rest("sp_push_subscriptions", "GET", {
      select: "id,subscription,categories",
      order: "created_at.asc,id.asc",
      limit: String(pageSize),
      offset: String(offset),
    });
    const rows = Array.isArray(page) ? page as Record<string, unknown>[] : [];
    subscriptions.push(...rows);
    if (rows.length < pageSize) break;
  }
  const recipients = subscriptions.filter((row) =>
    audience === "all" || (Array.isArray(row.categories) && row.categories.includes(kind))
  );
  if (!recipients.length) {
    return json({ ok: false, error: "No subscribed devices match this notification. Check preferences or choose all opted-in devices." }, 409);
  }

  const server = await applicationServer();
  const createdAt = new Date().toISOString();
  const inserted = await rest("sp_notifications", "POST", {}, {
    title,
    body: text,
    kind,
    audience,
    url,
    status: "sending",
    targeted_count: recipients.length,
    created_by: auth.user?.email || null,
    created_at: createdAt,
  }, "return=representation");
  const notification = Array.isArray(inserted) ? inserted[0] : null;
  if (!notification?.id) throw new Error("Could not create the notification history record.");

  const id = String(notification.id);
  const payload = JSON.stringify({
    id, title, body: text, kind, url,
    icon: APP_ORIGIN + APP_BASE + "images/icon.jpeg",
    badge: APP_ORIGIN + APP_BASE + "images/icon.jpeg",
    sentAt: createdAt,
  });
  const delivered: string[] = [];
  const expired: string[] = [];
  let failed = 0;

  for (let offset = 0; offset < recipients.length; offset += 20) {
    const batch = recipients.slice(offset, offset + 20);
    await Promise.all(batch.map(async (row) => {
      try {
        const client = server.subscribe(row.subscription as webpush.PushSubscription);
        await client.pushTextMessage(payload, {
          urgency: webpush.Urgency.High,
          ttl: 86400,
          topic: id.slice(0, 32),
        });
        delivered.push(String(row.id));
      } catch (error) {
        failed += 1;
        const item = error as { response?: { status?: number }; isGone?: () => boolean };
        const code = Number(item?.response?.status || 0);
        if (code === 404 || code === 410 || item?.isGone?.()) expired.push(String(row.id));
      }
    }));
  }

  const sentAt = new Date().toISOString();
  if (delivered.length) {
    await rest("sp_push_subscriptions", "PATCH", { id: "in.(" + delivered.join(",") + ")" }, { last_sent_at: sentAt });
  }
  if (expired.length) {
    await rest("sp_push_subscriptions", "DELETE", { id: "in.(" + expired.join(",") + ")" });
  }
  const state = delivered.length === recipients.length ? "sent" : delivered.length ? "partial" : "failed";
  await rest("sp_notifications", "PATCH", { id: "eq." + id }, {
    status: state,
    targeted_count: recipients.length,
    delivered_count: delivered.length,
    failed_count: failed,
    sent_at: sentAt,
  });

  if (!delivered.length) return json({
    ok: false, error: "The notification could not be delivered to any subscribed device.",
    notificationId: id, targeted: recipients.length, delivered: 0, failed,
  }, 502);
  return json({ ok: true, notificationId: id, targeted: recipients.length, delivered: delivered.length, failed, status: state });
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin") || APP_ORIGIN;
  const corsState = cors(origin);
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsState.headers });
  if (!corsState.allowed) return json({ ok: false, error: "This origin is not allowed." }, 403, corsState.headers);
  if (request.method !== "POST") return json({ ok: false, error: "Use POST for push service requests." }, 405, corsState.headers);

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Request body must be valid JSON." }, 400, corsState.headers); }

  let response: Response;
  try {
    const action = String(body.action || "");
   if (action === "config") {
  try {
    const server = await applicationServer();
    const publicKey = await webpush.exportApplicationServerKey(server.vapidKeys);
    response = json({ ok: true, configured: true, publicKey });
  } catch {
    const reason = !VAPID_JSON
      ? "missing_vapid_keys"
      : !VAPID_SUBJECT.startsWith("mailto:")
      ? "missing_vapid_subject"
      : (() => {
          try {
            JSON.parse(VAPID_JSON);
            return "invalid_vapid_key";
          } catch {
            return "invalid_vapid_json";
          }
        })();

    console.error("SP-Flow VAPID configuration check failed:", reason);

    response = json({
      ok: true,
      configured: false,
      publicKey: null,
      reason
    });
  }
} else if (action === "subscribe") response = await subscribe(body);
    else if (action === "unsubscribe") response = await unsubscribe(body);
    else if (action === "history") response = await history();
    else if (action === "broadcast") response = await broadcast(request, body);
    else if (action === "delete") response = await deleteNotification(request, body);
    else response = json({ ok: false, error: "Unknown push service action." }, 400);
  } catch (error) {
    response = json({ ok: false, error: message(error) }, 500);
  }

  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsState.headers)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
});
