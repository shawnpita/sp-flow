import test from "node:test";
import assert from "node:assert/strict";
import {
  detectFlowArtifactIntent,
  normalizeFlowArtifact,
  createFlowHandoffPack,
  validateFlowHandoffPack,
  buildFlowHandoffContext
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

