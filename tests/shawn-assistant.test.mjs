import test from "node:test";
import assert from "node:assert/strict";
import { buildShawnDecision, resolveAssistantDisplayName } from "../js/shawn-assistant.js";

const tools = [
  { id: "audio-remix", name: "Audio Remix Studio", categories: ["AUD"], pageLink: "#room/create?tool=audio-remix", acceptedFiles: ".wav,.mp3,.flac" },
  { id: "creative-suite", name: "Creative Suite", categories: ["IMG", "VFX", "DSN"], pageLink: "#room/create?tool=creative-suite" },
  { id: "code-workbench", name: "Code Bench", categories: ["DEV"], pageLink: "#room/create?tool=code-workbench" }
];

test("Shawn recommends a matching tool using the app catalogue", () => {
  const decision = buildShawnDecision("I want to remix an audio track", { tools, projects: [], routeName: "home" });
  assert.match(decision.title, /Audio Remix Studio/);
  assert.equal(decision.target.route, "room/create");
  assert.equal(decision.target.params.tool, "audio-remix");
  assert.match(decision.reason, /audio category/);
});

test("Shawn routes project creation through project setup", () => {
  const decision = buildShawnDecision("Create a new project for my music", { tools, projects: [], routeName: "home" });
  assert.equal(decision.target.route, "room/create");
  assert.equal(decision.target.params.tool, "audio-remix");
});

test("Shawn reports the current route and local project context", () => {
  const activeProject = { id: "p-1", name: "My Film", files: [{ id: "f-1" }] };
  const decision = buildShawnDecision("Where am I?", { tools, projects: [activeProject], activeProject, routeName: "room/workspace" });
  assert.match(decision.summary, /Project Workspace/);
  assert.match(decision.summary, /My Film/);
  assert.match(decision.steps.join(" "), /1 attached files/);
});

test("Shawn resumes a project through its workspace route", () => {
  const activeProject = { id: "p-2", name: "Beat Project", files: [] };
  const decision = buildShawnDecision("Continue my project", { tools, projects: [activeProject], activeProject, routeName: "home" });
  assert.equal(decision.target.route, "room/workspace");
  assert.equal(decision.target.params.project, "p-2");
});

test("Shawn does not invent a project when none exists", () => {
  const decision = buildShawnDecision("Resume my latest project", { tools, projects: [], routeName: "home" });
  assert.equal(decision.target.route, "room/create");
  assert.match(decision.title, /No project to resume/);
});

test("Shawn never follows arbitrary external links stored on tool cards", () => {
  const unsafeTools = [{ id: "x-tool", name: "Image Tool", categories: ["IMG"], pageLink: "https://example.com" }];
  const decision = buildShawnDecision("Find an image editor", { tools: unsafeTools, projects: [] });
  assert.equal(decision.target.route, "room/create");
  assert.equal(decision.target.params.tool, "x-tool");
});


test("assistant display name follows the saved profile name", () => {
  assert.equal(resolveAssistantDisplayName({ name: "Birungi Shawn" }), "Birungi Shawn");
  assert.equal(resolveAssistantDisplayName({ name: "  Alex  " }), "Alex");
});

test("assistant display name has a safe fallback for an empty profile", () => {
  assert.equal(resolveAssistantDisplayName({ name: "" }), "Assistant");
  assert.equal(resolveAssistantDisplayName(null), "Assistant");
});
