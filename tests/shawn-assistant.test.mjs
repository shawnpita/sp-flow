import test from "node:test";
import assert from "node:assert/strict";
import { buildFlowCablePath, buildLocalMemberFlowReply, buildNotchedCardOutline, buildShawnDecision, devShawnChatRoute, parseFlowCodeBlocks, prepareFlowStreamingText, resolveAssistantDisplayName, shouldUseFlowAppContext, shouldUseFlowResearch } from "../js/shawn-assistant.js";
import { isMemberProfile } from "../js/store.js";

const tools = [
  { id: "audio-remix", name: "Audio Remix Studio", categories: ["AUD"], pageLink: "#room/create?tool=audio-remix", acceptedFiles: ".wav,.mp3,.flac" },
  { id: "creative-suite", name: "Creative Suite", categories: ["IMG", "VFX", "DSN"], pageLink: "#room/create?tool=creative-suite" },
  { id: "code-workbench", name: "Code Bench", categories: ["DEV"], pageLink: "#room/create?tool=code-workbench" }
];

test("generated code is extracted from chat prose and partial code fences stay out of chat", () => {
  const complete = parseFlowCodeBlocks("Here is the implementation.\n\n```javascript:app.js\nconsole.log('ready');\n```\n\nThe source is in the Code viewport.");
  assert.equal(complete.blocks.length, 1);
  assert.equal(complete.blocks[0].filename, "app.js");
  assert.match(complete.prose, /moved to the Code viewport/i);
  assert.doesNotMatch(complete.prose, /console\.log/);

  const partial = prepareFlowStreamingText("I am writing the file.\n```js\nconst secretSource = true;");
  assert.match(partial.prose, /writing the file/i);
  assert.doesNotMatch(partial.prose, /secretSource/);
  assert.match(partial.pendingCode, /secretSource/);
  assert.equal(partial.hasIncompleteBlock, true);
});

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

test("buildFlowCablePath builds connected horizontal and vertical Bezier paths", () => {
  const horizontal = buildFlowCablePath({ startX: -2, startY: 50, endX: 68, endY: 240, vertical: false });
  assert.equal(horizontal, "M -2.0 50.0 C 34.4 50.0, 31.6 240.0, 68.0 240.0");

  const vertical = buildFlowCablePath({ startX: 110, startY: 0, endX: 180, endY: 30, vertical: true });
  assert.equal(vertical, "M 110.0 0.0 C 110.0 14.4, 180.0 15.6, 180.0 30.0");
});

test("isMemberProfile permits saved members, admins, and authenticated sessions while gating empty guests", () => {
  assert.equal(isMemberProfile(null, { name: "", email: "", isAdminLocal: false }), false);
  assert.equal(isMemberProfile(null, { name: "   ", email: "" }), false);
  assert.equal(isMemberProfile(null, { name: "Alex Member", email: "", isAdminLocal: false }), true);
  assert.equal(isMemberProfile(null, { name: "", email: "member@spflow.app", isAdminLocal: false }), true);
  assert.equal(isMemberProfile(null, { name: "", email: "", isAdminLocal: true }), true);
  assert.equal(isMemberProfile({ user: { id: "u-1" } }, { name: "", email: "" }), true);
});

test("local member fallback keeps app guidance but never fabricates AI facts or code", () => {
  const context = { tools, projects: [], routeName: "dev/shawn-chat" };
  const decision = buildShawnDecision("How can I make a beat?", context);
  const reply = buildLocalMemberFlowReply("How can I make a beat?", context, decision, [{ title: "Drum Loop Ideas" }]);
  assert.match(reply, /Audio Remix Studio/);
  assert.match(reply, /Drum Loop Ideas/);
  assert.match(reply, /Full Flow AI/);

  const pricing = buildLocalMemberFlowReply("What is the current car pricing?", context);
  assert.doesNotMatch(pricing, /verified vehicle pricing|\$28,500|410 miles/i);
  assert.doesNotMatch(pricing, /I've generated the requested code implementation/i);
});

test("Shawn provides Flow-specific guidance when queried on the Flow route", () => {
  const attachDecision = buildShawnDecision("How do attached chats work?", { tools, projects: [], routeName: "dev/shawn-chat" });
  assert.equal(attachDecision.target?.selector, "#flow-menu-toggle");
  assert.match(attachDecision.title, /Connect previous chats/i);

  const modesDecision = buildShawnDecision("What do Flow modes do?", { tools, projects: [], routeName: "dev/shawn-chat" });
  assert.equal(modesDecision.target?.selector, ".flow-mode-controls");

  const newFlowDecision = buildShawnDecision("Start a new flow", { tools, projects: [], routeName: "dev/shawn-chat" });
  assert.equal(newFlowDecision.target?.selector, "#flow-new-chat");

  const promptDecision = buildShawnDecision("Focus Flow prompt bar", { tools, projects: [], routeName: "dev/shawn-chat" });
  assert.equal(promptDecision.target?.selector, "#dev-shawn-input");
});
test("devShawnChatRoute belongs to the dev parent tab and does not hide navigation footer", () => {
  assert.equal(devShawnChatRoute.parentTab, "dev");
  assert.equal(devShawnChatRoute.cacheable, false);
});



test("Flow research intent detects handles and natural person lookups without requiring a literal search command", () => {
  assert.equal(shouldUseFlowResearch("remiboi494"), true);
  assert.equal(shouldUseFlowResearch("@remiboi494"), true);
  assert.equal(shouldUseFlowResearch("remiboy 494"), true);
  assert.equal(shouldUseFlowResearch("who is remiboy 494"), true);
  assert.equal(shouldUseFlowResearch("who is Max Verstappen"), false);
  assert.equal(shouldUseFlowResearch("whois shawnpita from Uganda SPENA"), true);
  assert.equal(shouldUseFlowResearch("tell me what you can find about this creator"), true);
  assert.equal(shouldUseFlowResearch("search for jazz guitar techniques"), true);
  assert.equal(shouldUseFlowResearch("Build a React website for a design studio with searchable project cards."), false);
  assert.equal(shouldUseFlowResearch("Build a website and research current Ugandan tax requirements with citations."), true);
  assert.equal(shouldUseFlowResearch("hey bro"), false);
});

test("Flow app context is attached for explicit app commands and kept off for unrelated questions", () => {
  assert.equal(shouldUseFlowAppContext("Open Audio Remix Studio"), true);
  assert.equal(shouldUseFlowAppContext("create a new project for this track"), true);
  assert.equal(shouldUseFlowAppContext("where are my attached chats"), true);
  assert.equal(shouldUseFlowAppContext("explain how photosynthesis works"), false);
});

test("buildNotchedCardOutline traces a closed perimeter path including the top-left folder tab", () => {
  const mainOutline = buildNotchedCardOutline({ width: 760, height: 480, tabWidth: 260, tabHeight: 24, slopeWidth: 64 });
  assert.match(mainOutline, /^M 0 -2\.0 Q 0 -24\.0/);
  assert.match(mainOutline, /C .* 0 324\.0 0/);
  assert.match(mainOutline, /Z$/);
  const compactOutline = buildNotchedCardOutline({ width: 620, height: 220, tabWidth: 180, tabHeight: 16, slopeWidth: 44, topLeftRadius: 14, topRightRadius: 20, bottomRadius: 22 });
  assert.match(compactOutline, /^M 0 -2\.0 Q 0 -16\.0/);
  assert.match(compactOutline, /Z$/);
});
