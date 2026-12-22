import test from "node:test";
import assert from "node:assert/strict";
import {
  detectFlowArtifactIntent,
  normalizeFlowArtifact,
  createFlowHandoffPack,
  validateFlowHandoffPack,
  buildFlowHandoffContext,
  planFlowArtifactParts,
  assembleFlowArtifact,
  buildWebsitePreviewHtml
} from "../js/studios/core/flow-artifacts.js";

test("detectFlowArtifactIntent routes PowerPoint, website, Word and Excel tasks", () => {
  assert.equal(detectFlowArtifactIntent("Create a researched PowerPoint presentation about renewable energy"), "presentation");
  assert.equal(detectFlowArtifactIntent("Build a fully functional responsive website for a photography portfolio"), "website");
  assert.equal(detectFlowArtifactIntent("Draft a Word document proposal for the new project"), "document");
  assert.equal(detectFlowArtifactIntent("Generate an Excel workbook to track monthly spending"), "spreadsheet");
  assert.equal(detectFlowArtifactIntent("Explain how a website works"), null);
});

test("normalizeFlowArtifact validates presentation slides and keeps safe source links", () => {
  const artifact = normalizeFlowArtifact({
    type: "presentation",
    title: "Energy transition",
    theme: { accent: "#38BDF8", background: "#07111F", text: "#FFFFFF" },
    slides: Array.from({ length: 4 }, (_, index) => ({
      layout: index === 0 ? "title" : "content",
      title: "Slide " + (index + 1),
      bullets: ["Evidence", "Implication"],
      notes: "Speaker notes"
    })),
    sources: [
      { title: "Valid", url: "https://example.com/source" },
      { title: "Unsafe", url: "javascript:alert(1)" }
    ]
  });
  assert.equal(artifact.slides.length, 4);
  assert.equal(artifact.theme.accent, "38BDF8");
  assert.equal(artifact.sources.length, 1);
  assert.equal(artifact.sources[0].url, "https://example.com/source");
  assert.throws(() => normalizeFlowArtifact({ type: "presentation", title: "Too short", slides: [] }), /no slides/i);
});

test("normalizeFlowArtifact sanitizes website paths and enforces index.html", () => {
  const artifact = normalizeFlowArtifact({
    type: "website",
    title: "Portfolio",
    summary: "Responsive static website",
    files: [
      { path: "index.html", language: "html", content: "<main>Portfolio</main>" },
      { path: "styles.css", language: "css", content: "body{margin:0}" },
      { path: "app.js", language: "javascript", content: "document.body.dataset.ready='true';" },
      { path: "../private.txt", language: "text", content: "must not escape" }
    ]
  });
  assert.deepEqual(artifact.files.map((file) => file.path), ["index.html", "styles.css", "app.js"]);
  assert.match(artifact.files[0].content, /href="styles\.css"/i);
  assert.match(artifact.files[0].content, /src="app\.js"/i);
  assert.throws(() => normalizeFlowArtifact({ type: "website", files: [{ path: "../index.html", content: "x" }] }), /index\.html/i);
  assert.throws(() => normalizeFlowArtifact({ type: "website", files: [{ path: "index.html", content: "x" }] }), /styles\.css/i);
});

test("website preview embeds only local CSS and JavaScript in its isolated document", () => {
  const artifact = normalizeFlowArtifact({
    type: "website",
    title: "Preview isolation",
    files: [
      { path: "index.html", content: '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><main>Preview</main><script src="app.js" defer></script></body></html>' },
      { path: "styles.css", content: "body{color:#123}" },
      { path: "app.js", content: "document.body.dataset.ready='yes';" }
    ]
  });
  const preview = buildWebsitePreviewHtml(artifact);
  assert.match(preview, /<style>body\{color:#123\}<\/style>/);
  assert.match(preview, /<script>document\.body\.dataset\.ready='yes';<\/script>/);
  assert.doesNotMatch(preview, /<link[^>]+styles\.css/i);
  assert.doesNotMatch(preview, /<script[^>]+src=/i);
  assert.match(preview, /connect-src \'none\'/);
});

test("normalizeFlowArtifact creates Word and Excel structures with bounded cells", () => {
  const document = normalizeFlowArtifact({
    type: "document",
    title: "Project brief",
    blocks: [{ kind: "title", text: "Project brief" }, { kind: "heading1", text: "Goals" }, { kind: "bullet", text: "Deliver value" }]
  });
  assert.equal(document.blocks.length, 3);
  const spreadsheet = normalizeFlowArtifact({
    type: "spreadsheet",
    title: "Budget",
    sheets: [{ name: "Overview", headers: ["Item", "Cost"], rows: [["Hosting", 50], ["Design", 100]] }]
  });
  assert.equal(spreadsheet.sheets[0].rows[0][0], "Item");
  assert.equal(spreadsheet.sheets[0].rows[1][1], 50);
  assert.throws(() => normalizeFlowArtifact({ type: "spreadsheet", sheets: [] }), /no table data/i);
});

test("React website plans normalize into a Sandpack-compatible project", () => {
  const outline = {
    type: "website",
    runtime: "react-sandpack",
    title: "React portfolio",
    summary: "A component-driven portfolio",
    designSystem: "Editorial grid, responsive typography and accessible controls.",
    features: ["Project filtering", "Contact form"],
    acceptanceTests: ["Filtering changes visible project cards", "Contact form validates required fields"],
    files: [
      { path: "index.html", role: "React HTML shell", requirements: ["Root element", "Module entry"] },
      { path: "package.json", role: "Dependencies", requirements: ["React", "React DOM"] },
      { path: "src/main.jsx", role: "React entry", requirements: ["Mount App"] },
      { path: "src/App.jsx", role: "Application", requirements: ["Portfolio interactions"] },
      { path: "src/styles.css", role: "Styles", requirements: ["Responsive layout"] }
    ]
  };
  const plan = planFlowArtifactParts("website", outline);
  assert.deepEqual(plan.map((part) => part.path), [
    "index.html", "package.json", "src/main.jsx", "src/App.jsx", "src/styles.css"
  ]);
  const artifact = assembleFlowArtifact("website", outline, plan.map((part) => ({
    index: part.index,
    file: {
      path: part.path,
      language: part.path.split(".").pop(),
      content: part.path === "index.html"
        ? '<!doctype html><html><head><title>React portfolio</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>'
        : part.path === "package.json"
          ? JSON.stringify({ main: "src/main.jsx", dependencies: { react: "latest", "react-dom": "latest" } })
          : part.path === "src/main.jsx"
            ? 'import React from "react"; import { createRoot } from "react-dom/client"; import App from "./App.jsx"; import "./styles.css"; createRoot(document.getElementById("root")).render(<App />);'
            : part.path === "src/App.jsx"
              ? "export default function App(){return <main>Portfolio</main>}"
              : "body{margin:0}"
    }
  })), []);
  assert.equal(artifact.runtime, "react-sandpack");
  assert.equal(artifact.acceptanceTests.length, 2);
  assert.match(artifact.designSystem, /Editorial/);
});

test("project handoff packs preserve goals, decisions, sources and file metadata independently of chat storage", () => {
  const pack = createFlowHandoffPack({
    conversation: {
      title: "Website build",
      updatedAt: 100,
      messages: [
        { role: "user", content: "Build a creator portfolio with a release archive." },
        { role: "assistant", content: "We chose a responsive dark editorial layout." }
      ]
    },
    attachedChats: [{
      title: "Earlier planning",
      messages: [{ role: "user", content: "Keep music playback persistent across pages." }]
    }],
    research: [{
      query: "portfolio UX patterns",
      searchedAt: "2026-12-20T00:00:00Z",
      sources: [{ title: "Reference", url: "https://example.com/ux" }],
      confidenceSummary: "Reviewed three public references."
    }],
    artifacts: [{ type: "website", title: "Creator portfolio", files: [{ path: "index.html" }, { path: "app.js" }] }]
  });
  const checked = validateFlowHandoffPack(pack);
  const context = buildFlowHandoffContext(checked);
  assert.equal(checked.schema, "sp-flow-handoff");
  assert.match(context, /creator portfolio/i);
  assert.match(context, /persistent across pages/i);
  assert.match(context, /portfolio UX patterns/i);
  assert.match(context, /index\.html/i);
  assert.throws(() => validateFlowHandoffPack({ schema: "other", version: 1 }), /not a supported/i);
});

test("spreadsheet normalization avoids duplicate headers and duplicate worksheet names", () => {
  const workbook = normalizeFlowArtifact({
    type: "spreadsheet",
    title: "Operations",
    sheets: [
      { name: "Summary", headers: ["Month", "Total"], rows: [["Month", "Total"], ["Jan", 10]] },
      { name: "Summary", headers: ["Month", "Total"], rows: [["Feb", 12]] }
    ]
  });
  assert.equal(workbook.sheets.length, 2);
  assert.deepEqual(workbook.sheets[0].rows, [["Month", "Total"], ["Jan", 10]]);
  assert.notEqual(workbook.sheets[0].name.toLowerCase(), workbook.sheets[1].name.toLowerCase());
});

test("staged artifact plans assemble websites, slide batches, Word sections and worksheets", () => {
  const websiteOutline = {
    type: "website",
    title: "Studio portfolio",
    summary: "A responsive studio portfolio",
    designSystem: "Editorial dark layout",
    files: [
      { path: "styles.css", role: "Design tokens and responsive layouts", requirements: ["Mobile navigation"] },
      { path: "index.html", role: "Semantic application structure", requirements: ["Accessible navigation"] },
      { path: "app.js", role: "Interactive behavior", requirements: ["Working menu", "Contact form validation"] }
    ]
  };
  const websitePlan = planFlowArtifactParts("website", websiteOutline);
  assert.deepEqual(websitePlan.map((part) => part.path), ["index.html", "styles.css", "app.js"]);
  const website = assembleFlowArtifact("website", websiteOutline, websitePlan.map((part) => ({
    index: part.index,
    file: { path: part.path, language: part.path.split(".").pop(), content: part.path === "index.html" ? "<main>Studio</main>" : part.path === "styles.css" ? "body{margin:0}" : "document.body.dataset.ready='true';" }
  })), []);
  assert.equal(website.files.length, 3);
  assert.match(website.files[0].content, /styles\.css/);

  const presentationOutline = {
    type: "presentation",
    title: "Market entry",
    slides: Array.from({ length: 6 }, (_, index) => ({
      title: "Slide " + (index + 1),
      purpose: "Explain point " + (index + 1),
      layout: index === 0 ? "title" : "content"
    }))
  };
  const slidePlan = planFlowArtifactParts("presentation", presentationOutline);
  assert.equal(slidePlan.length, 3);
  assert.ok(slidePlan.every((part) => part.slides.length <= 2));
  const presentation = assembleFlowArtifact("presentation", presentationOutline, slidePlan.map((part) => ({
    index: part.index,
    slides: part.slides.map((slide) => ({ layout: slide.layout, title: slide.title, bullets: ["Evidence"], notes: "Speaker notes" }))
  })), []);
  assert.equal(presentation.slides.length, 6);

  const documentOutline = {
    type: "document",
    title: "Implementation plan",
    sections: Array.from({ length: 6 }, (_, index) => ({ title: "Section " + (index + 1), purpose: "Purpose " + (index + 1), kind: "heading1" }))
  };
  const documentPlan = planFlowArtifactParts("document", documentOutline);
  assert.equal(documentPlan.length, 2);
  const document = assembleFlowArtifact("document", documentOutline, documentPlan.map((part) => ({
    index: part.index,
    blocks: part.sections.flatMap((section) => [{ kind: "heading1", text: section.title }, { kind: "paragraph", text: section.purpose + " with useful implementation detail." }])
  })), []);
  assert.equal(document.blocks.filter((block) => block.kind === "heading1").length, 6);

  const spreadsheetOutline = {
    type: "spreadsheet",
    title: "Operations model",
    sheets: [
      { name: "Inputs", headers: ["Assumption", "Value"], description: "Editable inputs" },
      { name: "Summary", headers: ["Metric", "Value"], description: "Calculated outputs" }
    ]
  };
  const workbookPlan = planFlowArtifactParts("spreadsheet", spreadsheetOutline);
  const workbook = assembleFlowArtifact("spreadsheet", spreadsheetOutline, workbookPlan.map((part) => ({
    index: part.index,
    sheet: { name: part.sheet.name, description: part.sheet.description, rows: [part.sheet.headers, ["Example", 42]] }
  })), []);
  assert.equal(workbook.sheets.length, 2);
});
