const APP_ORIGIN = "https://shawnpita.github.io";
const PROJECT_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN") || "";
const DEFAULT_MODEL_VERSION = "ff5ad47d2685b27c0f820ee134c4394140804f08fa755cb20c846459faa4b337";
const ALLOWED_MODELS = new Set(["htdemucs", "htdemucs_ft", "htdemucs_6s"]);

function cors(origin: string) {
  const allowed = origin === APP_ORIGIN || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    allowed,
    headers: {
      "Access-Control-Allow-Origin": allowed ? origin : APP_ORIGIN,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    }
  };
}

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

function clean(value: unknown, max = 300) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

function row(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function authenticate(request: Request, corsHeaders: Record<string, string>) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || !PROJECT_URL || !ANON_KEY) {
    return { user: null, token: "", response: json({ ok: false, error: "Sign in to SP-Flow before separating audio." }, 401, corsHeaders) };
  }
  const response = await fetch(PROJECT_URL + "/auth/v1/user", {
    headers: { apikey: ANON_KEY, Authorization: "Bearer " + token }
  });
  if (!response.ok) {
    return { user: null, token: "", response: json({ ok: false, error: "Your session expired. Sign in again." }, 401, corsHeaders) };
  }
  return { user: row(await response.json()), token, response: null };
}

function restHeaders(token: string, extra: Record<string, string> = {}) {
  return { apikey: ANON_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json", ...extra };
}

async function getJob(predictionId: string, userId: string, token: string) {
  const query = new URLSearchParams({
    select: "*",
    prediction_id: "eq." + predictionId,
    user_id: "eq." + userId,
    limit: "1"
  });
  const response = await fetch(PROJECT_URL + "/rest/v1/audio_stem_jobs?" + query, { headers: restHeaders(token) });
  if (!response.ok) throw new Error("Could not read the stem job.");
  const items = await response.json();
  return Array.isArray(items) ? row(items[0]) : {};
}

async function updateJob(id: string, token: string, patch: Record<string, unknown>) {
  const query = new URLSearchParams({ id: "eq." + id });
  const response = await fetch(PROJECT_URL + "/rest/v1/audio_stem_jobs?" + query, {
    method: "PATCH",
    headers: restHeaders(token, { Prefer: "return=minimal" }),
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() })
  });
  if (!response.ok) throw new Error("Could not update the stem job.");
}

async function createJob(value: Record<string, unknown>, token: string) {
  const response = await fetch(PROJECT_URL + "/rest/v1/audio_stem_jobs", {
    method: "POST",
    headers: restHeaders(token, { Prefer: "return=representation" }),
    body: JSON.stringify(value)
  });
  if (!response.ok) throw new Error("Could not save the stem job.");
  const items = await response.json();
  return row(Array.isArray(items) ? items[0] : items);
}

async function findReusableJob(sourcePath: string, model: string, userId: string, token: string) {
  const query = new URLSearchParams({
    select: "*",
    user_id: "eq." + userId,
    source_path: "eq." + sourcePath,
    model_name: "eq." + model,
    order: "created_at.desc",
    limit: "1"
  });
  const response = await fetch(PROJECT_URL + "/rest/v1/audio_stem_jobs?" + query, { headers: restHeaders(token) });
  if (!response.ok) throw new Error("Could not check previous stem jobs.");
  const items = await response.json();
  return Array.isArray(items) ? row(items[0]) : {};
}

function stemUrls(output: unknown, model: string) {
  const source = row(output);
  const normalized: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(source)) {
    const key = rawKey.toLowerCase().replace(/\.(wav|mp3|flac)$/i, "");
    const value = typeof rawValue === "string" ? rawValue : clean(row(rawValue).url || row(rawValue).href, 2000);
    if (["vocals", "drums", "bass", "other", "guitar", "piano"].includes(key) && /^https:\/\//i.test(value)) {
      normalized[key] = value;
    }
  }
  const expected = model === "htdemucs_6s" ? ["vocals", "drums", "bass", "other", "guitar", "piano"] : ["vocals", "drums", "bass", "other"];
  const missing = expected.filter((key) => !normalized[key]);
  if (missing.length) throw new Error("The separation provider did not return these expected stems: " + missing.join(", ") + ".");
  return normalized;
}

async function replicatePrediction(predictionId: string) {
  const response = await fetch("https://api.replicate.com/v1/predictions/" + encodeURIComponent(predictionId), {
    headers: { Authorization: "Bearer " + REPLICATE_API_TOKEN }
  });
  const payload = row(await response.json().catch(() => ({})));
  if (!response.ok) {
    throw new Error(clean(payload.detail || payload.error || "Could not read the processing status.", 500));
  }
  return payload;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin") || APP_ORIGIN;
  const corsState = cors(origin);
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsState.headers });
  if (!corsState.allowed) return json({ ok: false, error: "This origin is not allowed." }, 403, corsState.headers);
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405, corsState.headers);

  const auth = await authenticate(request, corsState.headers);
  if (auth.response) return auth.response;
  const user = row(auth.user);
  const userId = clean(user.id, 100);
  if (!userId) return json({ ok: false, error: "Your session is invalid." }, 401, corsState.headers);

  let body: Record<string, unknown>;
  try { body = row(await request.json()); }
  catch { return json({ ok: false, error: "Request body must be valid JSON." }, 400, corsState.headers); }

  const action = clean(body.action || "start", 24);
  try {
    if (action === "start") {
      if (!REPLICATE_API_TOKEN) return json({ ok: false, error: "Cloud stem separation is not configured yet. Add REPLICATE_API_TOKEN to Supabase Edge Function secrets." }, 503, corsState.headers);
      const sourcePath = clean(body.sourcePath, 500);
      const signedUrl = clean(body.signedUrl, 4000);
      const model = clean(body.model || "htdemucs", 40);
      if (!ALLOWED_MODELS.has(model)) return json({ ok: false, error: "Choose a supported separation model." }, 400, corsState.headers);
      if (!sourcePath.startsWith(userId + "/") || !/^https:\/\//i.test(signedUrl)) {
        return json({ ok: false, error: "The source file reference is invalid." }, 400, corsState.headers);
      }
      const signed = new URL(signedUrl);
      const project = new URL(PROJECT_URL);
      if (signed.origin !== project.origin || !signed.pathname.startsWith("/storage/v1/object/sign/sp-audio-stems/") || !signed.searchParams.has("token")) {
        return json({ ok: false, error: "The source must be a signed file in your private SP-Flow audio bucket." }, 400, corsState.headers);
      }

      const existing = await findReusableJob(sourcePath, model, userId, auth.token);
      const savedPaths = row(existing.output_paths);
      if (existing.status === "succeeded" && Object.keys(savedPaths).length === 4 && Object.values(savedPaths).every((item) => Boolean(row(item).path))) {
        return json({ ok: true, cached: true, predictionId: existing.prediction_id, stems: savedPaths }, 200, corsState.headers);
      }
      if (["starting", "processing"].includes(String(existing.status || "")) && existing.prediction_id) {
        return json({ ok: true, cached: false, predictionId: existing.prediction_id, status: existing.status }, 200, corsState.headers);
      }

      const predictionResponse = await fetch("https://api.replicate.com/v1/predictions", {
        method: "POST",
        headers: { Authorization: "Bearer " + REPLICATE_API_TOKEN, "Content-Type": "application/json", Prefer: "wait=15" },
        body: JSON.stringify({
          version: Deno.env.get("REPLICATE_DEMUCS_VERSION") || DEFAULT_MODEL_VERSION,
          input: { audio: signedUrl, model, format: "wav", isolate_stem: "none", split_overlap: 0.25, shifts: 1, clip_mode: "rescale" }
        })
      });
      const prediction = row(await predictionResponse.json().catch(() => ({})));
      if (!predictionResponse.ok || !prediction.id) {
        return json({ ok: false, error: clean(prediction.detail || prediction.error || "The separation request could not start.", 500) }, 502, corsState.headers);
      }
      const job = await createJob({
        user_id: userId,
        prediction_id: clean(prediction.id, 100),
        source_path: sourcePath,
        model_name: model,
        status: clean(prediction.status || "starting", 30) === "succeeded" ? "succeeded" : "processing",
        output_paths: prediction.status === "succeeded" ? stemUrls(prediction.output, model) : {}
      }, auth.token);
      if (prediction.status === "failed") {
        await updateJob(String(job.id), auth.token, { status: "failed", error: clean(prediction.error, 500) });
        return json({ ok: false, error: clean(prediction.error || "Audio separation failed.", 500) }, 502, corsState.headers);
      }
      return json({
        ok: true,
        cached: false,
        predictionId: prediction.id,
        status: prediction.status || "starting"
      }, 200, corsState.headers);
    }

    if (action === "status" || action === "download") {
      const predictionId = clean(body.predictionId, 100);
      const job = await getJob(predictionId, userId, auth.token);
      if (!job.id) return json({ ok: false, error: "This stem job was not found for your account." }, 404, corsState.headers);

      if (action === "download") {
        const stem = clean(body.stem, 20);
        const paths = row(job.output_paths);
        const url = clean(paths[stem], 4000);
        if (!["vocals", "drums", "bass", "other", "guitar", "piano"].includes(stem) || !/^https:\/\//i.test(url)) {
          return json({ ok: false, error: "That output stem is not ready." }, 404, corsState.headers);
        }
        const output = await fetch(url);
        if (!output.ok || !output.body) return json({ ok: false, error: "The temporary stem output could not be downloaded." }, 502, corsState.headers);
        const headers = new Headers(corsState.headers);
        headers.set("Content-Type", "audio/wav");
        headers.set("Cache-Control", "no-store");
        if (output.headers.get("Content-Length")) headers.set("Content-Length", output.headers.get("Content-Length")!);
        return new Response(output.body, { status: 200, headers });
      }

      if (job.status === "succeeded" && Object.values(row(job.output_paths)).every((item) => Boolean(row(item).path))) {
        return json({ ok: true, status: "succeeded", cached: true, stems: job.output_paths }, 200, corsState.headers);
      }
      const prediction = await replicatePrediction(predictionId);
      const state = clean(prediction.status || job.status, 30);
      if (state === "succeeded") {
        const urls = stemUrls(prediction.output, String(job.model_name || "htdemucs"));
        await updateJob(String(job.id), auth.token, { status: "succeeded", output_paths: urls, error: null });
        return json({ ok: true, status: "succeeded", stems: urls, metrics: prediction.metrics || null }, 200, corsState.headers);
      }
      if (state === "failed" || state === "canceled") {
        const message = clean(prediction.error || "The separation provider did not complete the job.", 500);
        await updateJob(String(job.id), auth.token, { status: state, error: message });
        return json({ ok: false, status: state, error: message }, 502, corsState.headers);
      }
      if (state === "processing" || state === "starting") {
        await updateJob(String(job.id), auth.token, { status: state });
      }
      return json({ ok: true, status: state, metrics: prediction.metrics || null }, 200, corsState.headers);
    }

    return json({ ok: false, error: "Unsupported audio separation action." }, 400, corsState.headers);
  } catch (error) {
    return json({ ok: false, error: clean(error instanceof Error ? error.message : error, 600) || "Audio separation failed." }, 500, corsState.headers);
  }
});
