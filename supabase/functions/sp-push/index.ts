import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const APP_ORIGIN = "https://shawnpita.github.io";
const APP_BASE_PATH = "/sp-flow/";
const VALID_KINDS = new Set(["announcements", "new-tools", "studio", "audio", "maintenance", "account"]);
const ALLOWED_ROUTES = new Set([
  "home", "explore", "explore/interest", "explore/saved", "room", "room/create",
  "room/workspace", "tool", "audio-studio", "dev", "profile", "notifications",
  "profile/admin", "profile/admin-home", "profile/admin-notifications", "profile/pouch",
]);

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const VAPID_KEYS_SECRET = Deno.env.get("SP_FLOW_VAPID_KEYS") || "";
const VAPID_SUBJECT = Deno.env.get("SP_FLOW_VAPID_SUBJECT") || "";
const ADMIN_EMAILS = (Deno.env.get("SP_FLOW_ADMIN_EMAILS") || "")
  .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);

const adminDb = SUPABASE_URL && SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

let applicationServerPromise: Promise<webpush.ApplicationServer> | null = null;
let publicVapidKeyPromise: Promise<string> | null = null;

function corsFor(origin: string) {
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

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error || "Unexpected error");
}

function normalizeRoute(raw: unknown) {
  const value = String(raw || "#notifications").trim();
  if (/^(?:https?:|javascript:|data:|\/\/)/i.test(value)) return "#notifications";
  const clean = value.startsWith("#") ? value.slice(1) : value;
  const [route, query = ""] = clean.split("?");
  if (!ALLOWED_ROUTES.has(route)) return "#notifications";
  const safe = new URLSearchParams();
  for (const [key, val] of new URLSearchParams(query).entries()) {
    if (["id", "project", "tab", "tool"].includes(key) && val && val.length <= 120) safe.set(key, val);
  }
  const suffix = safe.toString();
  return "#" + route + (suffix ? "?" + suffix : "");
}

function validateSubscription(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const endpoint = String(input.endpoint || "");
  const keys = input.keys as Record<string, unknown> | undefined;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:" || endpoint.length > 2048) return null;
  } catch {
    return null;
  }
  const p256dh = String(keys?.p256dh || "");
  const auth = String(keys?.auth || "");
  if (!p256dh || !auth || p256dh.length > 256 || auth.length > 256) return null;
  return { endpoint, keys: { p256dh, auth } };
}

async function getApplicationServer() {
  if (!VAPID_KEYS_SECRET || !VAPID_SUBJECT) {
    throw new Error("VAPID keys or contact information are missing.");
  }
  if (!applicationServerPromise) {
    applicationServerPromise = (async () => {
      const exported = JSON.parse(VAPID_KEYS_SECRET);
      const vapidKeys = await webpush.importVapidKeys(exported, { extractable: false });
      return await webpush.ApplicationServer.new({
        contactInformation: VAPID_SUBJECT,
        vapidKeys,
      });
    })();
  }
  return await applicationServerPromise;
}

async function getPublicVapidKey() {
  if (!publicVapidKeyPromise) {
    publicVapidKeyPromise = (async () => {
      const server = await getApplicationServer();
      return await webpush.exportApplicationServerKey(server.vapidKeys);
    })();
  }
  return await publicVapidKeyPromise;
}

async function requireAllowedAdmin(request: Request) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || !SUPABASE_URL || !ANON_KEY) {
    return {
      user: null,
      response: jsonResponse({
        ok: false,
        error: "Sign in with an approved Supabase admin account to send notifications.",
      }, 401),
    };
  }

  const authResponse = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: ANON_KEY, Authorization: "Bearer " + token },
  });
  if (!authResponse.ok) {
    return {
      user: null,
      response: jsonResponse({ ok: false, error: "Your Supabase session is not valid. Sign in again." }, 401),
    };
  }

  const user = await authResponse.json();
  const email = String(user.email || "").toLowerCase();
  const appRole = String(user.app_metadata?.role || "").toLowerCase();
  if (appRole !== "admin" && !ADMIN_EMAILS.includes(email)) {
    return {
      user: null,
      response: jsonResponse({
        ok: false,
        error: "This Supabase account is not on the SP-Flow notification admin allowlist.",
      }, 403),
    };
  }
  return { user, response: null };
}

async function handleSubscribe(body: Record<string, unknown>) {
  if (!adminDb) return jsonResponse({ ok: false, error: "Supabase service role is not configured." }, 503);
  const subscription = validateSubscription(body.subscription);
  if (!subscription) return jsonResponse({ ok: false, error: "The browser supplied an invalid push subscription." }, 400);

  const deviceId = String(body.deviceId || "").slice(0, 100);
  const rawCategories = Array.isArray(body.categories) ? body.categories : [];
  const categories = [...new Set(rawCategories.map(String).filter((item) => VALID_KINDS.has(item)))];
  if (!deviceId || !categories.length) {
    return jsonResponse({ ok: false, error: "A device ID and at least one notification type are required." }, 400);
  }

  const { error } = await adminDb.from("sp_push_subscriptions").upsert({
    endpoint: subscription.endpoint,
    subscription,
    device_id: deviceId,
    categories,
    user_agent: String(body.userAgent || "").slice(0, 500),
    updated_at: new Date().toISOString(),
  }, { onConflict: "endpoint" });

  if (error) return jsonResponse({ ok: false, error: "Could not save this device subscription: " + error.message }, 500);
  return jsonResponse({ ok: true, subscribed: true });
}

async function handleUnsubscribe(body: Record<string, unknown>) {
  if (!adminDb) return jsonResponse({ ok: false, error: "Supabase service role is not configured." }, 503);
  const endpoint = String(body.endpoint || "");
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:" || endpoint.length > 2048) throw new Error("Invalid endpoint");
  } catch {
    return jsonResponse({ ok: false, error: "Invalid push endpoint." }, 400);
  }
  const { error } = await adminDb.from("sp_push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return jsonResponse({ ok: false, error: "Could not remove this subscription: " + error.message }, 500);
  return jsonResponse({ ok: true, subscribed: false });
}

async function handleHistory() {
  if (!adminDb) return jsonResponse({ ok: false, error: "Supabase service role is not configured." }, 503);
  const { data, error } = await adminDb.from("sp_notifications")
    .select("id,title,body,kind,url,audience,targeted_count,delivered_count,failed_count,status,created_at,sent_at")
    .in("status", ["sent", "partial"])
    .order("sent_at", { ascending: false })
    .limit(40);
  if (error) return jsonResponse({ ok: false, error: "Could not load notification history: " + error.message }, 500);
  return jsonResponse({ ok: true, notifications: data || [] });
}

async function handleBroadcast(request: Request, body: Record<string, unknown>) {
  if (!adminDb) return jsonResponse({ ok: false, error: "Supabase service role is not configured." }, 503);
  const auth = await requireAllowedAdmin(request);
  if (auth.response) return auth.response;

  const title = String(body.title || "").trim();
  const message = String(body.body || "").trim();
  const kind = String(body.kind || "");
  const audience = String(body.audience || "interested");
  const url = normalizeRoute(body.url);
  if (title.length < 3 || title.length > 80) return jsonResponse({ ok: false, error: "Title must be between 3 and 80 characters." }, 400);
  if (message.length < 3 || message.length > 240) return jsonResponse({ ok: false, error: "Message must be between 3 and 240 characters." }, 400);
  if (!VALID_KINDS.has(kind)) return jsonResponse({ ok: false, error: "Choose a valid notification type." }, 400);
  if (!["all", "interested"].includes(audience)) return jsonResponse({ ok: false, error: "Choose a valid recipient group." }, 400);

  const { data: subscriptions, error: queryError } = await adminDb.from("sp_push_subscriptions")
    .select("id,subscription,categories")
    .order("created_at", { ascending: true })
    .limit(1000);
  if (queryError) return jsonResponse({ ok: false, error: "Could not load subscribed devices: " + queryError.message }, 500);

  const recipients = (subscriptions || []).filter((row) =>
    audience === "all" || (Array.isArray(row.categories) && row.categories.includes(kind))
  );
  if (!recipients.length) {
    return jsonResponse({
      ok: false,
      error: "No subscribed devices match this notification. Check preferences or choose all opted-in devices.",
    }, 409);
  }

  let appServer: webpush.ApplicationServer;
  try {
    appServer = await getApplicationServer();
  } catch (error) {
    return jsonResponse({ ok: false, error: "Push delivery is not configured: " + errorMessage(error) }, 503);
  }

  const createdAt = new Date().toISOString();
  const { data: notification, error: insertError } = await adminDb.from("sp_notifications").insert({
    title,
    body: message,
    kind,
    audience,
    url,
    status: "sending",
    targeted_count: recipients.length,
    created_by: auth.user?.email || null,
    created_at: createdAt,
  }).select("id").single();

  if (insertError || !notification) {
    return jsonResponse({
      ok: false,
      error: "Could not create the notification record: " + (insertError?.message || "unknown error"),
    }, 500);
  }

  const notificationId = String(notification.id);
  const payload = JSON.stringify({
    id: notificationId,
    title,
    body: message,
    kind,
    url,
    icon: APP_ORIGIN + APP_BASE_PATH + "images/icon.jpeg",
    badge: APP_ORIGIN + APP_BASE_PATH + "images/icon.jpeg",
    sentAt: createdAt,
  });

  const deliveredIds: string[] = [];
  const expiredIds: string[] = [];
  let failed = 0;

  for (let offset = 0; offset < recipients.length; offset += 20) {
    const batch = recipients.slice(offset, offset + 20);
    await Promise.all(batch.map(async (row) => {
      try {
        const subscriber = appServer.subscribe(row.subscription as webpush.PushSubscription);
        await subscriber.pushTextMessage(payload, {
          urgency: webpush.Urgency.High,
          ttl: 86400,
          topic: notificationId.slice(0, 32),
        });
        deliveredIds.push(String(row.id));
      } catch (error) {
        failed += 1;
        const detail = error as { response?: { status?: number }; isGone?: () => boolean };
        const code = Number(detail?.response?.status || 0);
        if (code === 404 || code === 410 || detail?.isGone?.()) expiredIds.push(String(row.id));
      }
    }));
  }

  const sentAt = new Date().toISOString();
  if (deliveredIds.length) {
    await adminDb.from("sp_push_subscriptions").update({ last_sent_at: sentAt }).in("id", deliveredIds);
  }
  if (expiredIds.length) await adminDb.from("sp_push_subscriptions").delete().in("id", expiredIds);

  const deliveryStatus = deliveredIds.length === recipients.length ? "sent" : deliveredIds.length ? "partial" : "failed";
  const { error: updateError } = await adminDb.from("sp_notifications").update({
    status: deliveryStatus,
    targeted_count: recipients.length,
    delivered_count: deliveredIds.length,
    failed_count: failed,
    sent_at: sentAt,
  }).eq("id", notificationId);

  if (updateError) {
    return jsonResponse({
      ok: true,
      notificationId,
      targeted: recipients.length,
      delivered: deliveredIds.length,
      failed,
      warning: "Messages were sent, but the history record could not be updated.",
    });
  }
  if (!deliveredIds.length) {
    return jsonResponse({
      ok: false,
      error: "The notification could not be delivered to any subscribed device.",
      notificationId,
      targeted: recipients.length,
      delivered: 0,
      failed,
    }, 502);
  }
  return jsonResponse({
    ok: true,
    notificationId,
    targeted: recipients.length,
    delivered: deliveredIds.length,
    failed,
    status: deliveryStatus,
  });
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin") || APP_ORIGIN;
  const cors = corsFor(origin);
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors.headers });
  if (!cors.allowed) return jsonResponse({ ok: false, error: "This origin is not allowed." }, 403, cors.headers);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "Use POST for push service requests." }, 405, cors.headers);

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return jsonResponse({ ok: false, error: "Request body must be valid JSON." }, 400, cors.headers); }

  const action = String(body.action || "");
  let response: Response;
  try {
    if (action === "config") {
      try {
        const server = await getApplicationServer();
        const publicKey = await webpush.exportApplicationServerKey(server.vapidKeys);
        response = jsonResponse({ ok: true, configured: true, publicKey });
      } catch {
        response = jsonResponse({ ok: true, configured: false, publicKey: null });
      }
    } else if (action === "subscribe") response = await handleSubscribe(body);
    else if (action === "unsubscribe") response = await handleUnsubscribe(body);
    else if (action === "history") response = await handleHistory();
    else if (action === "broadcast") response = await handleBroadcast(request, body);
    else response = jsonResponse({ ok: false, error: "Unknown push service action." }, 400);
  } catch (error) {
    response = jsonResponse({ ok: false, error: errorMessage(error) }, 500);
  }

  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(cors.headers)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
});
