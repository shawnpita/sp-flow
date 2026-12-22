import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWebsiteSmokeBridge,
  getSandpackPreviewDiagnostics,
  inspectWebsiteArtifact,
  isSandpackWebsiteArtifact,
  runWebsitePreviewChecks
} from "../js/studios/core/flow-website-engine.js";

const staticSite = {
  type: "website",
  title: "Flow test site",
  acceptanceTests: ["Search returns matching products", "The mobile navigation opens and closes"],
  files: [
    { path: "index.html", content: '<!doctype html><html><head><title>Flow test</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="styles.css"></head><body><main><h1>Ready</h1><a href="/about">About</a><button type="button" aria-label="Open menu">Menu</button></main><script src="app.js" defer></script></body></html>' },
    { path: "styles.css", content: "body{margin:0} main{display:grid;gap:1rem}" },
    { path: "app.js", content: "document.documentElement.dataset.ready='true';" }
  ]
};

const reactSite = {
  type: "website",
  title: "Flow React app",
  files: [
    { path: "index.html", content: '<!doctype html><html><head><title>Flow React</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>' },
    { path: "package.json", content: JSON.stringify({ name: "flow-react", main: "src/main.jsx", dependencies: { react: "latest", "react-dom": "latest" } }) },
    { path: "src/main.jsx", content: 'import React from "react"; import { createRoot } from "react-dom/client"; import App from "./App.jsx"; import "./styles.css"; createRoot(document.getElementById("root")).render(<App />);' },
    { path: "src/App.jsx", content: 'export default function App(){ return <main><h1>Hello Flow</h1></main>; }' },
    { path: "src/styles.css", content: "body{margin:0} main{padding:2rem}" }
  ]
};

test("static website inspection passes required structure and local references", () => {
  const report = inspectWebsiteArtifact(staticSite);
  assert.equal(report.runtime, "sandboxed-static");
  assert.equal(report.filesChecked, 3);
  assert.equal(report.ok, true);
  assert.equal(report.acceptanceTests.length, 2);
  assert.deepEqual(report.checks, []);
});

test("static website inspection catches duplicate IDs, missing files and missing viewport", () => {
  const broken = {
    ...staticSite,
    files: [
      { path: "index.html", content: '<html><head><title>Broken</title></head><body><div id="same"></div><div id="same"></div><img src="missing.webp"></body></html>' },
      { path: "styles.css", content: "body{color:red" },
      { path: "app.js", content: "" }
    ]
  };
  const report = inspectWebsiteArtifact(broken);
  const codes = report.checks.map((item) => item.code);
  assert.equal(report.ok, false);
  assert.ok(codes.includes("missing-viewport"));
  assert.ok(codes.includes("duplicate-id"));
  assert.ok(codes.includes("missing-local-asset"));
  assert.ok(codes.includes("css-brace-mismatch"));
});

test("React projects are detected for the isolated Sandpack runtime", () => {
  assert.equal(isSandpackWebsiteArtifact(reactSite), true);
  const report = inspectWebsiteArtifact(reactSite);
  assert.equal(report.runtime, "sandpack-react");
  assert.equal(report.ok, true);
});

test("preview smoke bridge captures browser errors and responds only to test requests", () => {
  const script = buildWebsiteSmokeBridge();
  assert.match(script, /SP_FLOW_RUN_SMOKE_TESTS/);
  assert.match(script, /SP_FLOW_SMOKE_RESULTS/);
  assert.match(script, /unhandledrejection/);
  assert.match(script, /horizontal-overflow/);
});

test("preview checks report unavailable runtime when no browser frame exists", async () => {
  const report = await runWebsitePreviewChecks(null);
  assert.equal(report.checks[0].code, "preview-unavailable");
});

test("Sandpack diagnostic lookup is safe before a runtime is mounted", () => {
  assert.equal(getSandpackPreviewDiagnostics(null), null);
});
