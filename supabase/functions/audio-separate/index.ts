const APP_ORIGIN = "https://shawnpita.github.io";
const PROJECT_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN") || "";
const DEFAULT_MODEL_VERSION = "ff5ad47d2685b27c0f820ee134c4394140804f08fa755cb20c846459faa4b337";
// The six-source model has a different public Replicate schema from ryan5453/demucs.
const SIX_STEM_MODEL_VERSION = "25a173108cff36ef9f80f854c162d01df9e6528be175794b81158fa03836d953";
const ALLOWED_MODELS = new Set(["htdemucs", "htdemucs_ft", "htdemucs_6s"]);
const ALL_VALID_STEMS = ["vocals", "drums", "bass", "other", "guitar", "piano"];

function cors(origin: string) {
  const allowed = origin === APP_ORIGIN || /^http:\/\/localhost(:\d+)?$/.test(origin) || /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin);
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

function expectedStemList(model: string) {
  return model === "htdemucs_6s"
    ? ["vocals", "drums", "bass", "other", "guitar", "piano"]
    : ["vocals", "drums", "bass", "other"];
}

function extractSavedStoragePaths(outputPaths: unknown, model: string) {
  const raw = row(outputPaths);
  const candidate = row(raw.stems).vocals ? row(raw.stems) : raw;
  const saved: Record<string, { path: string }> = {};
  for (const stem of expectedStemList(model)) {
    const entry = row(candidate[stem]);
    const path = clean(entry.path, 600);
    if (path) saved[stem] = { path };
  }
  return saved;
}

function hasAllSavedStems(saved: Record<string, { path: string }>, model: string) {
  return expectedStemList(model).every((stem) => Boolean(saved[stem]?.path));
}

function extractProviderUrls(outputPaths: unknown) {
  const raw = row(outputPaths);
  const candidate = Object.keys(row(raw.providerUrls)).length ? row(raw.providerUrls) : raw;
  const urls: Record<string, string> = {};
  for (const stem of ALL_VALID_STEMS) {
    const val = clean(candidate[stem], 4000);
    if (/^https:\/\//i.test(val)) urls[stem] = val;
  }
  return urls;
}

function modelVersionForRequest(model: string) {
  if (model === "htdemucs_6s") {
    return Deno.env.get("REPLICATE_DEMUCS_6S_VERSION") || SIX_STEM_MODEL_VERSION;
  }
  return Deno.env.get("REPLICATE_DEMUCS_VERSION") || DEFAULT_MODEL_VERSION;
}

function replicateInputForModel(model: string, signedUrl: string) {
  if (model === "htdemucs_6s") {
    // cjwbw/demucs exposes the six-source output schema and names its inputs differently.
    return {
      audio: signedUrl,
      model_name: "htdemucs_6s",
      output_format: "wav",
      overlap: 0.25,
      shifts: 1,
      clip_mode: "rescale",
      float32: false,
    };
  }
  return {
    audio: signedUrl,
    model,
    format: "wav",
    isolate_stem: "none",
    split_overlap: 0.25,
    shifts: 1,
    clip_mode: "rescale",
  };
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
    limit: "5"
  });
  const response = await fetch(PROJECT_URL + "/rest/v1/audio_stem_jobs?" + query, { headers: restHeaders(token) });
  if (!response.ok) throw new Error("Could not check previous stem jobs.");
  const items = await response.json();
  if (!Array.isArray(items) || !items.length) return {};
  // Prefer completed/active jobs over older failed attempts.
  for (const item of items) {
    const r = row(item);
    if (["succeeded", "processing", "starting"].includes(String(r.status || ""))) return r;
  }
  return {};
}

async function listJobsForPrefix(prefix: string, userId: string, token: string) {
  const query = new URLSearchParams({
    select: "*",
    user_id: "eq." + userId,
    source_path: "like." + prefix + "*",
    order: "created_at.desc",
    limit: "10"
  });
  const response = await fetch(PROJECT_URL + "/rest/v1/audio_stem_jobs?" + query, { headers: restHeaders(token) });
  if (!response.ok) throw new Error("Could not check recent stem jobs.");
  const items = await response.json();
  return Array.isArray(items) ? items.map(row) : [];
}

function stemUrls(output: unknown, model: string) {
  const source = row(output);
  const normalized: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(source)) {
    const key = rawKey.toLowerCase().replace(/\.(wav|mp3|flac)$/i, "");
    const value = typeof rawValue === "string" ? rawValue : clean(row(rawValue).url || row(rawValue).href, 2000);
    if (ALL_VALID_STEMS.includes(key) && /^https:\/\//i.test(value)) {
      normalized[key] = value;
    }
  }
  const expected = expectedStemList(model);
  const missing = expected.filter((key) => !normalized[key]);
  if (missing.length) throw new Error("The separation provider did not return these expected stems: " + missing.join(", ") + ".");
  return normalized;
}

async function replicatePrediction(predictionId: string) {
  if (!REPLICATE_API_TOKEN) {
    throw new Error("Cloud stem separation is not configured yet. Add REPLICATE_API_TOKEN to Supabase Edge Function secrets.");
  }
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
  const configuredVersion = modelVersionForRequest(clean(body.model || "htdemucs", 40));

  try {
    if (action === "active") {
      const projectId = clean(body.projectId, 120);
      const sourceId = clean(body.sourceId, 120);
      const sourcePath = clean(body.sourcePath, 500);
      const prefix = sourcePath && sourcePath.startsWith(userId + "/")
        ? sourcePath
        : (projectId && sourceId ? `${userId}/${projectId}/${sourceId}/` : "");
      if (!prefix || !prefix.startsWith(userId + "/")) {
        return json({ ok: false, error: "A valid project and source prefix are required." }, 400, corsState.headers);
      }
      const rows = await listJobsForPrefix(prefix, userId, auth.token);
      const jobs = rows
        .filter((item) => ["starting", "processing", "succeeded"].includes(String(item.status || "")))
        .map((item) => {
          const model = clean(item.model_name || "htdemucs_ft", 40);
          const savedStems = extractSavedStoragePaths(item.output_paths, model);
          const providerUrls = extractProviderUrls(item.output_paths);
          const out = row(item.output_paths);
          return {
            predictionId: clean(item.prediction_id, 100),
            model,
            modelVersion: `demucs_${model}`,
            status: clean(item.status, 30),
            sourcePath: clean(item.source_path, 500),
            manifestPath: clean(out.manifestPath, 500) || null,
            savedStems,
            allStemsSaved: hasAllSavedStems(savedStems, model),
            hasProviderUrls: Object.keys(providerUrls).length >= expectedStemList(model).length,
            createdAt: item.created_at,
            updatedAt: item.updated_at,
          };
        });
      return json({ ok: true, jobs }, 200, corsState.headers);
    }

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
      if (existing.prediction_id) {
        const savedStems = extractSavedStoragePaths(existing.output_paths, model);
        const out = row(existing.output_paths);
        if (existing.status === "succeeded" && hasAllSavedStems(savedStems, model)) {
          return json({
            ok: true,
            cached: true,
            reusedJob: true,
            predictionId: existing.prediction_id,
            model,
            modelVersion: `demucs_${model}`,
            status: "succeeded",
            stems: savedStems,
            manifestPath: clean(out.manifestPath, 500) || null,
          }, 200, corsState.headers);
        }
        if (existing.status === "succeeded") {
          const urls = extractProviderUrls(existing.output_paths);
          return json({
            ok: true,
            cached: false,
            reusedJob: true,
            predictionId: existing.prediction_id,
            model,
            modelVersion: `demucs_${model}`,
            status: "succeeded",
            providerUrlsReady: Object.keys(urls).length >= expectedStemList(model).length,
            stems: urls,
            savedStems,
          }, 200, corsState.headers);
        }
        if (["starting", "processing"].includes(String(existing.status || ""))) {
          return json({
            ok: true,
            cached: false,
            reusedJob: true,
            predictionId: existing.prediction_id,
            model,
            modelVersion: `demucs_${model}`,
            status: existing.status,
          }, 200, corsState.headers);
        }
      }

      const input = replicateInputForModel(model, signedUrl);
      const predictionResponse = await fetch("https://api.replicate.com/v1/predictions", {
        method: "POST",
        headers: { Authorization: "Bearer " + REPLICATE_API_TOKEN, "Content-Type": "application/json", Prefer: "wait=15" },
        body: JSON.stringify({ version: configuredVersion, input })
      });
      const responseText = await predictionResponse.text();
      let predictionPayload: Record<string, unknown> = {};
      try { predictionPayload = row(JSON.parse(responseText)); } catch { predictionPayload = {}; }
      const prediction = predictionPayload;
      if (!predictionResponse.ok || !prediction.id) {
        const providerError = clean(
          prediction.detail ||
          row(prediction.error).message ||
          prediction.error ||
          prediction.title ||
          responseText ||
          "The separation request could not start.",
          500
        );
        console.error("Replicate Demucs start rejected", {
          model,
          version: configuredVersion,
          httpStatus: predictionResponse.status,
          detail: providerError,
        });
        return json({
          ok: false,
          error: `Replicate rejected the ${model} request (HTTP ${predictionResponse.status}): ${providerError}`,
          providerStatus: predictionResponse.status,
        }, 502, corsState.headers);
      }
      const initialStatus = clean(prediction.status || "starting", 30);
      const initialUrls = initialStatus === "succeeded" ? stemUrls(prediction.output, model) : {};
      const job = await createJob({
        user_id: userId,
        prediction_id: clean(prediction.id, 100),
        source_path: sourcePath,
        model_name: model,
        status: initialStatus === "succeeded" ? "succeeded" : initialStatus === "failed" ? "failed" : "processing",
        output_paths: initialStatus === "succeeded" ? { providerUrls: initialUrls, stems: {} } : {}
      }, auth.token);
      if (prediction.status === "failed") {
        await updateJob(String(job.id), auth.token, { status: "failed", error: clean(prediction.error, 500) });
        return json({ ok: false, error: clean(prediction.error || "Audio separation failed.", 500) }, 502, corsState.headers);
      }
      return json({
        ok: true,
        cached: false,
        reusedJob: false,
        predictionId: prediction.id,
        model,
        modelVersion: `demucs_${model}`,
        providerVersion: configuredVersion,
        status: initialStatus === "succeeded" ? "succeeded" : (prediction.status || "starting"),
        ...(initialStatus === "succeeded" ? { stems: initialUrls } : {}),
      }, 200, corsState.headers);
    }

    if (action === "status" || action === "download" || action === "complete") {
      const predictionId = clean(body.predictionId, 100);
      if (!predictionId) return json({ ok: false, error: "predictionId is required." }, 400, corsState.headers);
      const job = await getJob(predictionId, userId, auth.token);
      if (!job.id) return json({ ok: false, error: "This stem job was not found for your account." }, 404, corsState.headers);
      const model = clean(job.model_name || "htdemucs_ft", 40);

      if (action === "complete") {
        const rawSaved = row(body.savedStems);
        const manifestPath = clean(body.manifestPath, 500);
        const validatedSaved: Record<string, { path: string }> = {};
        for (const stem of expectedStemList(model)) {
          const entry = row(rawSaved[stem]);
          const path = clean(typeof rawSaved[stem] === "string" ? rawSaved[stem] : entry.path, 500);
          if (!path || !path.startsWith(userId + "/")) {
            return json({ ok: false, error: `Missing valid storage path for stem '${stem}'.` }, 400, corsState.headers);
          }
          validatedSaved[stem] = { path };
        }
        if (manifestPath && !manifestPath.startsWith(userId + "/")) {
          return json({ ok: false, error: "Invalid manifestPath." }, 400, corsState.headers);
        }
        const existingUrls = extractProviderUrls(job.output_paths);
        await updateJob(String(job.id), auth.token, {
          status: "succeeded",
          error: null,
          output_paths: {
            providerUrls: existingUrls,
            stems: validatedSaved,
            manifestPath: manifestPath || null,
            completedAt: new Date().toISOString(),
          }
        });
        return json({ ok: true, status: "succeeded", stems: validatedSaved, manifestPath: manifestPath || null }, 200, corsState.headers);
      }

      if (action === "download") {
        const stem = clean(body.stem, 20);
        if (!ALL_VALID_STEMS.includes(stem)) {
          return json({ ok: false, error: "Unsupported stem requested." }, 400, corsState.headers);
        }
        let urls = extractProviderUrls(job.output_paths);
        let url = clean(urls[stem], 4000);
        let output = url ? await fetch(url) : null;

        // If Replicate delivery URL expired or wasn't stored cleanly, refresh from prediction once without starting a new job.
        if (!output || !output.ok || !output.body) {
          try {
            const prediction = await replicatePrediction(predictionId);
            if (prediction.status === "succeeded" && prediction.output) {
              urls = stemUrls(prediction.output, model);
              const savedStems = extractSavedStoragePaths(job.output_paths, model);
              const existingManifest = clean(row(job.output_paths).manifestPath, 500) || null;
              await updateJob(String(job.id), auth.token, {
                status: "succeeded",
                output_paths: { providerUrls: urls, stems: savedStems, manifestPath: existingManifest },
              });
              url = clean(urls[stem], 4000);
              if (url) output = await fetch(url);
            }
          } catch {
            // Fall through to standard 404/502 error below
          }
        }

        if (!url) {
          return json({ ok: false, error: "That output stem is not ready." }, 404, corsState.headers);
        }
        if (!output || !output.ok || !output.body) {
          return json({ ok: false, error: "The temporary stem output could not be downloaded." }, 502, corsState.headers);
        }
        const headers = new Headers(corsState.headers);
        headers.set("Content-Type", "audio/wav");
        headers.set("Cache-Control", "no-store");
        if (output.headers.get("Content-Length")) headers.set("Content-Length", output.headers.get("Content-Length")!);
        return new Response(output.body, { status: 200, headers });
      }

      const savedStems = extractSavedStoragePaths(job.output_paths, model);
      if (job.status === "succeeded" && hasAllSavedStems(savedStems, model)) {
        return json({
          ok: true,
          status: "succeeded",
          cached: true,
          model,
          modelVersion: `demucs_${model}`,
          stems: savedStems,
          manifestPath: clean(row(job.output_paths).manifestPath, 500) || null,
        }, 200, corsState.headers);
      }

      if (job.status === "succeeded") {
        const cachedUrls = extractProviderUrls(job.output_paths);
        if (Object.keys(cachedUrls).length >= expectedStemList(model).length) {
          return json({
            ok: true,
            status: "succeeded",
            cached: false,
            model,
            modelVersion: `demucs_${model}`,
            stems: cachedUrls,
            savedStems,
          }, 200, corsState.headers);
        }
      }

      const prediction = await replicatePrediction(predictionId);
      const state = clean(prediction.status || job.status, 30);
      if (state === "succeeded") {
        const urls = stemUrls(prediction.output, model);
        await updateJob(String(job.id), auth.token, {
          status: "succeeded",
          output_paths: { providerUrls: urls, stems: savedStems },
          error: null
        });
        return json({
          ok: true,
          status: "succeeded",
          model,
          modelVersion: `demucs_${model}`,
          stems: urls,
          savedStems,
          metrics: prediction.metrics || null
        }, 200, corsState.headers);
      }
      if (state === "failed" || state === "canceled") {
        const message = clean(prediction.error || "The separation provider did not complete the job.", 500);
        await updateJob(String(job.id), auth.token, { status: state, error: message });
        return json({ ok: false, status: state, error: message }, 502, corsState.headers);
      }
      if (state === "processing" || state === "starting") {
        await updateJob(String(job.id), auth.token, { status: state });
      }
      return json({ ok: true, status: state, model, modelVersion: `demucs_${model}`, metrics: prediction.metrics || null }, 200, corsState.headers);
    }

    return json({ ok: false, error: "Unsupported audio separation action." }, 400, corsState.headers);
  } catch (error) {
    return json({ ok: false, error: clean(error instanceof Error ? error.message : error, 600) || "Audio separation failed." }, 500, corsState.headers);
  }
});
