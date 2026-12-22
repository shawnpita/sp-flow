// Flow Website Engine: deterministic project checks and optional Sandpack runtime.
// Sandpack is loaded only for package-based projects; classic HTML/CSS/JS stays fully local.
const SAFE_DEPENDENCIES = new Set([
  "react", "react-dom", "lucide-react", "framer-motion", "recharts",
  "react-router-dom", "clsx", "date-fns", "lucide", "react-icons"
]);
const sandpackStates = new WeakMap();

const text = (value, max = 1200) => String(value ?? "").slice(0, max);
const pathKey = (value) => text(value, 180).replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();

export function ensureFlowWebsiteStyles() {
  if (typeof document === "undefined" || document.getElementById("flow-website-engine-styles")) return;
  const style = document.createElement("style");
  style.id = "flow-website-engine-styles";
  style.textContent = `
    .flow-artifact-head {
      display:flex; align-items:flex-start; justify-content:space-between; flex-wrap:wrap;
      gap:12px; padding:14px 16px; border:1px solid var(--line-soft, rgba(148,163,184,.18));
      border-radius:16px; background:var(--surface-elevated, rgba(20,25,34,.72));
    }
    .flow-artifact-heading { display:grid; gap:4px; min-width:0; }
    .flow-artifact-heading strong { font-size:14px; line-height:1.35; overflow-wrap:anywhere; }
    .flow-artifact-heading small { color:var(--ink-secondary, #94a3b8); font-size:11px; line-height:1.45; }
    .flow-artifact-kicker { color:var(--accent, #38bdf8); font-size:9px; font-weight:800; letter-spacing:.16em; }
    .flow-artifact-actions { display:flex; flex-wrap:wrap; align-items:center; gap:7px; }
    .flow-artifact-action {
      appearance:none; border:1px solid var(--line-soft, rgba(148,163,184,.25));
      background:var(--surface, rgba(30,41,59,.72)); color:var(--ink, #e2e8f0);
      border-radius:10px; padding:8px 11px; font:600 11px/1.2 system-ui,sans-serif; cursor:pointer;
      transition:transform .16s ease,border-color .16s ease,background .16s ease;
    }
    .flow-artifact-action:hover { transform:translateY(-1px); border-color:var(--accent, #38bdf8); }
    .flow-artifact-action:disabled { opacity:.55; cursor:wait; transform:none; }
    .flow-artifact-action.primary { background:var(--accent-soft, rgba(56,189,248,.14)); border-color:var(--accent, #38bdf8); }
    .flow-artifact-stage { display:grid; gap:12px; min-width:0; width:100%; padding-top:12px; }
    .flow-artifact-website-preview {
      display:block; width:100%; min-height:460px; height:min(68vh,760px);
      border:1px solid var(--line-soft, rgba(148,163,184,.24)); border-radius:14px;
      background:#fff; color:#0f172a; overflow:hidden;
    }
    .flow-live-build-preview { display:grid; gap:10px; min-width:0; width:100%; }
    .flow-live-build-preview-head {
      display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap;
      gap:10px; padding:12px 14px; border:1px solid var(--line-soft, rgba(148,163,184,.18));
      border-radius:14px; background:var(--surface-elevated, rgba(20,25,34,.72));
    }
    .flow-live-build-preview-tools { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
    .flow-live-build-test-report, .flow-website-test-report {
      padding:12px 14px; border:1px solid var(--line-soft, rgba(148,163,184,.2));
      border-radius:12px; background:var(--surface, rgba(15,23,42,.55));
      color:var(--ink, #e2e8f0); font-size:11px; line-height:1.5;
    }
    .flow-live-build-test-report[hidden], .flow-website-test-report[hidden] { display:none !important; }
    .flow-live-build-test-report ul, .flow-website-test-report ul {
      display:grid; gap:5px; margin:9px 0 0; padding-left:18px;
    }
    .flow-live-build-test-report li, .flow-website-test-report li { overflow-wrap:anywhere; }
    .flow-live-build-preview .flow-artifact-website-preview { min-height:400px; height:min(62vh,680px); }
    @media (max-width:680px) {
      .flow-artifact-head { padding:12px; }
      .flow-artifact-actions { width:100%; }
      .flow-artifact-action { flex:1 1 auto; }
      .flow-artifact-website-preview { min-height:360px; height:58vh; }
      .flow-live-build-preview .flow-artifact-website-preview { min-height:340px; height:54vh; }
    }
  `;
  document.head?.appendChild(style);
}

export function isSandpackWebsiteArtifact(artifact) {
  const files = Array.isArray(artifact?.files) ? artifact.files : [];
  const paths = new Set(files.map((file) => pathKey(file?.path)));
  return paths.has("package.json") && (
    paths.has("src/main.jsx") || paths.has("src/main.tsx") ||
    paths.has("src/index.jsx") || paths.has("src/index.tsx")
  );
}

export function inspectWebsiteArtifact(artifact) {
  const files = Array.isArray(artifact?.files) ? artifact.files : [];
  const byPath = new Map(files.map((file) => [pathKey(file?.path), file]));
  const diagnostics = [];
  const check = (code, message, severity = "error", file = "") => {
    diagnostics.push({ code, message, severity, file });
  };
  const html = text(byPath.get("index.html")?.content, 120000);
  const modern = isSandpackWebsiteArtifact(artifact);

  if (!html) check("missing-html", "The project has no index.html entry point.", "error", "index.html");
  else {
    if (!/<title\b[^>]*>[\s\S]*?<\/title>/i.test(html)) check("missing-title", "Add a descriptive document title.", "warning", "index.html");
    if (!/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html)) check("missing-viewport", "Add a responsive viewport meta tag.", "error", "index.html");
    if (modern && !/<script\b[^>]*type\s*=\s*["']module["']/i.test(html)) check("missing-module-entry", "The React project needs a module entry script.", "error", "index.html");
    const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1].trim()).filter(Boolean);
    const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) check("duplicate-id", "Duplicate HTML id: " + id, "error", "index.html");
      seen.add(id);
    }
    const references = [...html.matchAll(/\b(src|href)\s*=\s*["']([^"'#]+)["']/gi)];
    for (const match of references) {
      const attribute = String(match[1] || "").toLowerCase();
      const reference = String(match[2] || "").trim();
      if (/^(?:https?:|mailto:|tel:|data:|blob:|javascript:|[/]{2})/i.test(reference)) continue;
      // Ordinary in-app routes such as /about or #contact are not static files.
      // Only validate hrefs that look like assets (stylesheets, icons, documents, etc.).
      if (attribute === "href" && !/\.[a-z0-9]{2,8}(?:[?#]|$)/i.test(reference)) continue;
      const cleanRef = reference.split(/[?#]/)[0];
      if (!cleanRef || cleanRef.startsWith("#")) continue;
      const normalized = pathKey(cleanRef.replace(/^\.\//, ""));
      if (normalized && !byPath.has(normalized) && !normalized.endsWith("/")) {
        check("missing-local-asset", "Local HTML reference does not exist in the project: " + cleanRef, "error", "index.html");
      }
    }
    }

  if (modern) {
    let packageJson = {};
    try { packageJson = JSON.parse(text(byPath.get("package.json")?.content, 30000)); }
    catch { check("invalid-package-json", "package.json is not valid JSON.", "error", "package.json"); }
    if (!packageJson?.dependencies?.react || !packageJson?.dependencies?.["react-dom"]) {
      check("missing-react-dependencies", "Declare react and react-dom in package.json.", "error", "package.json");
    }
    const entry = byPath.get("src/main.jsx") || byPath.get("src/main.tsx") || byPath.get("src/index.jsx") || byPath.get("src/index.tsx");
    if (!entry?.content?.trim()) check("missing-react-entry", "The React entry file is empty.", "error", "src/main.jsx");
    if (![...byPath.keys()].some((path) => path.endsWith(".css"))) {
      check("missing-styles", "Add at least one CSS file to style the application.", "warning", "src/styles.css");
    }
  } else {
    if (!byPath.has("styles.css")) check("missing-stylesheet", "The project needs styles.css.", "error", "styles.css");
    if (!byPath.has("app.js")) check("missing-script", "The project needs app.js.", "error", "app.js");
    if (html && !/href\s*=\s*["'][^"']*styles\.css(?:[?#][^"']*)?["']/i.test(html)) {
      check("stylesheet-not-linked", "index.html does not link to styles.css.", "error", "index.html");
    }
    if (html && !/src\s*=\s*["'][^"']*app\.js(?:[?#][^"']*)?["']/i.test(html)) {
      check("script-not-linked", "index.html does not load app.js.", "error", "index.html");
    }
  }

  for (const file of files) {
    const path = pathKey(file?.path);
    if (path.endsWith(".css")) {
      const css = text(file.content, 120000).replace(/\/\*[\s\S]*?\*\//g, "");
      const opens = (css.match(/{/g) || []).length;
      const closes = (css.match(/}/g) || []).length;
      if (opens !== closes) check("css-brace-mismatch", "CSS has unmatched opening or closing braces.", "error", file.path);
    }
  }

  const placeholders = files.filter((file) => /\b(?:TODO|FIXME|PLACEHOLDER|IMPLEMENT THIS)\b/i.test(text(file?.content, 120000)));
  for (const file of placeholders.slice(0, 6)) {
    check("unfinished-marker", "Possible unfinished marker found; inspect before publishing.", "warning", file.path);
  }

  const acceptanceTests = Array.isArray(artifact?.acceptanceTests)
    ? artifact.acceptanceTests.map((item) => typeof item === "string" ? item : text(item?.description || item?.expected, 240)).filter(Boolean).slice(0, 20)
    : [];
  return {
    ok: !diagnostics.some((item) => item.severity === "error"),
    runtime: modern ? "sandpack-react" : "sandboxed-static",
    filesChecked: files.length,
    checks: diagnostics,
    acceptanceTests
  };
}

export function buildWebsiteSmokeBridge() {
  return `<script>
(function () {
  var captured = [];
  window.addEventListener("error", function (event) {
    captured.push({ code: "runtime-error", severity: "error", message: String(event.message || "Uncaught browser error").slice(0, 500), file: String(event.filename || "").slice(0, 180), line: Number(event.lineno || 0) });
  });
  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    captured.push({ code: "unhandled-rejection", severity: "error", message: String(reason && reason.message || reason || "Unhandled promise rejection").slice(0, 500) });
  });
  window.addEventListener("message", function (event) {
    var request = event.data || {};
    if (request.type !== "SP_FLOW_RUN_SMOKE_TESTS" || !request.nonce) return;
    var doc = document;
    var checks = [];
    var add = function (code, message, severity) { checks.push({ code: code, message: message, severity: severity || "error" }); };
    if (doc.body && doc.body.children.length) add("page-mounted", "The page mounted and contains rendered elements.", "pass");
    else add("page-empty", "The page body is empty.", "error");
    if (doc.title && doc.title.trim()) add("document-title", "The document has a title.", "pass");
    else add("document-title", "The document title is missing.", "warning");
    var buttons = Array.prototype.slice.call(doc.querySelectorAll("button,[role=button]"));
    var unnamedButtons = buttons.filter(function (button) {
      return !String(button.getAttribute("aria-label") || button.getAttribute("title") || button.innerText || button.textContent || "").trim();
    });
    if (unnamedButtons.length) add("unnamed-buttons", unnamedButtons.length + " buttons have no accessible name.", "warning");
    else add("button-names", "Buttons expose accessible names.", "pass");
    var fields = Array.prototype.slice.call(doc.querySelectorAll("input:not([type=hidden]),select,textarea"));
    var unnamedFields = fields.filter(function (field) {
      return !field.labels?.length && !field.getAttribute("aria-label") && !field.getAttribute("aria-labelledby");
    });
    if (unnamedFields.length) add("unnamed-fields", unnamedFields.length + " form fields have no accessible label.", "warning");
    else if (fields.length) add("field-labels", "Form fields expose labels.", "pass");
    var brokenImages = Array.prototype.slice.call(doc.images).filter(function (image) { return image.complete && image.naturalWidth === 0 && image.src; });
    if (brokenImages.length) add("broken-images", brokenImages.length + " images failed to load.", "warning");
    else add("image-loads", "No broken images were detected.", "pass");
    if (doc.documentElement && doc.documentElement.scrollWidth > window.innerWidth + 2) add("horizontal-overflow", "The page overflows horizontally at this viewport width.", "warning");
    else add("horizontal-fit", "The page fits the current viewport width.", "pass");
    var invalidLinks = Array.prototype.slice.call(doc.querySelectorAll("a[href]")).filter(function (link) {
      var href = String(link.getAttribute("href") || "").trim();
      return href === "javascript:void(0)" || href === "javascript:;" || href === "#";
    });
    if (invalidLinks.length) add("placeholder-links", invalidLinks.length + " links appear to be placeholders.", "warning");
    checks = checks.concat(captured);
    captured = [];
    try {
      parent.postMessage({ type: "SP_FLOW_SMOKE_RESULTS", nonce: request.nonce, checks: checks, viewport: { width: window.innerWidth, height: window.innerHeight }, counts: { buttons: buttons.length, fields: fields.length, images: doc.images.length } }, "*");
    } catch (_) {}
  });
})();
</script>`;
}

export function runWebsitePreviewChecks(frame, timeoutMs = 5000) {
  if (typeof window === "undefined" || !frame?.contentWindow) {
    return Promise.resolve({ checks: [{ code: "preview-unavailable", message: "The browser preview is not available for testing.", severity: "warning" }] });
  }
  const nonce = globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2));
  return new Promise((resolve) => {
    let finished = false;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", listener);
      resolve(value);
    };
    const listener = (event) => {
      if (event.source !== frame.contentWindow || event.data?.type !== "SP_FLOW_SMOKE_RESULTS" || event.data?.nonce !== nonce) return;
      finish({ checks: Array.isArray(event.data.checks) ? event.data.checks : [], viewport: event.data.viewport || null, counts: event.data.counts || null });
    };
    const timer = window.setTimeout(() => finish({
      checks: [{ code: "preview-test-timeout", message: "The preview did not respond to the test request. Reload it and try again.", severity: "warning" }]
    }), Math.max(1000, Math.min(12000, timeoutMs)));
    window.addEventListener("message", listener);
    frame.contentWindow.postMessage({ type: "SP_FLOW_RUN_SMOKE_TESTS", nonce }, "*");
  });
}

export async function mountSandpackPreview(frame, artifact, onStatus = () => {}) {
  if (!isSandpackWebsiteArtifact(artifact)) throw new Error("This project does not require the Sandpack runtime.");
  const packageFile = artifact.files.find((file) => pathKey(file.path) === "package.json");
  let packageJson;
  try { packageJson = JSON.parse(packageFile.content); }
  catch { throw new Error("The generated package.json is invalid."); }

  const requested = packageJson.dependencies && typeof packageJson.dependencies === "object" ? packageJson.dependencies : {};
  const dependencies = {};
  const blocked = [];
  for (const [name, version] of Object.entries(requested)) {
    if (!SAFE_DEPENDENCIES.has(name)) { blocked.push(name); continue; }
    if (typeof version === "string" && /^[\w.*^~<>=| -]{1,40}$/.test(version)) dependencies[name] = version;
  }
  dependencies.react ||= "latest";
  dependencies["react-dom"] ||= "latest";
  packageJson.dependencies = dependencies;
  packageJson.main = String(packageJson.main || "src/main.jsx");
  delete packageJson.devDependencies;
  delete packageJson.scripts;

  const files = {};
  for (const file of artifact.files) {
    const path = "/" + pathKey(file.path);
    files[path] = { code: path === "/package.json" ? JSON.stringify(packageJson, null, 2) : text(file.content, 120000) };
  }

  onStatus("Starting isolated React preview…");
  const imported = await import("https://esm.sh/@codesandbox/sandpack-client@2.20.0");
  if (typeof imported.loadSandpackClient !== "function") throw new Error("Sandpack's browser client could not be loaded.");
  const client = await imported.loadSandpackClient(frame, { files, template: "react" }, {
    showOpenInCodeSandbox: false,
    showErrorScreen: true,
    showLoadingScreen: true
  });
  const diagnostics = [];
  client.listen((message) => {
    const serialized = text(JSON.stringify(message), 1200);
    if (/error|failed|failure/i.test(serialized)) {
      if (!diagnostics.some((item) => item.message === serialized)) {
        diagnostics.push({ code: "sandpack-runtime", message: serialized, severity: "error" });
        if (diagnostics.length > 12) diagnostics.shift();
      }
    }
  });
  const state = { client, diagnostics, blockedDependencies: blocked };
  sandpackStates.set(frame, state);
  if (blocked.length) onStatus("Preview started. Unsupported dependencies were omitted: " + blocked.join(", "));
  else onStatus("React preview is running.");
  return state;
}

export function getSandpackPreviewDiagnostics(frame) {
  const state = frame && sandpackStates.get(frame);
  return state ? {
    checks: [...state.diagnostics, ...state.blockedDependencies.map((name) => ({
      code: "blocked-dependency",
      message: "Dependency was not installed in the isolated preview: " + name,
      severity: "warning"
    }))]
  } : null;
}
