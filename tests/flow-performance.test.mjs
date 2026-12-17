import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyAssistantRoute,
  extractSseTextDelta,
  formatSseEvent,
  isCodeGenerationPrompt
} from "../supabase/functions/sp-assistant/model-router.ts";
import {
  FLOW_BENCHMARK_STORAGE_KEY,
  createFlowPerformanceEntry,
  parseSseEventBlock,
  readFlowPerformanceHistory,
  recordFlowPerformanceEntry,
  shouldLookupFlowMemory,
  summarizeFlowPerformanceHistory
} from "../js/studios/core/flow-performance.js";
import { shouldUseFlowResearch } from "../js/shawn-assistant.js";

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); }
  };
}

test("classifyAssistantRoute keeps simple questions, greetings, definitions, and short follow-ups on the fast route", () => {
  const defaultFlowUi = { deepThink: true, webResearch: true, workWithInApp: false, flowState: false, innovate: false };

  const maxVerstappen = classifyAssistantRoute({
    messages: [{ role: "user", content: "Who is Max Verstappen?" }],
    flowOptions: defaultFlowUi
  });
  assert.equal(maxVerstappen.route, "fast");
  assert.equal(maxVerstappen.concise, true);
  assert.equal(maxVerstappen.maxTokens, 1400);

  const greeting = classifyAssistantRoute({
    messages: [{ role: "user", content: "hey!" }],
    flowOptions: defaultFlowUi
  });
  assert.equal(greeting.route, "fast");

  const definition = classifyAssistantRoute({
    messages: [{ role: "user", content: "What is sample rate?" }],
    flowOptions: defaultFlowUi
  });
  assert.equal(definition.route, "fast");

  const explanation = classifyAssistantRoute({
    messages: [{ role: "user", content: "How does an audio compressor work?" }],
    flowOptions: defaultFlowUi
  });
  assert.equal(explanation.route, "advanced");

  const followUp = classifyAssistantRoute({
    messages: [
      { role: "user", content: "Who is Max Verstappen?" },
      { role: "assistant", content: "Max Verstappen is a Dutch Formula 1 driver who races for Red Bull Racing." },
      { role: "user", content: "Which team does he drive for?" }
    ],
    flowOptions: defaultFlowUi
  });
  assert.equal(followUp.route, "fast");
});

test("classifyAssistantRoute routes complex reasoning, coding, long docs, research, and explicit DeepThink to stronger models", () => {
  const explicitDeepThink = classifyAssistantRoute({
    messages: [{ role: "user", content: "Who is Max Verstappen?" }],
    flowOptions: { deepThink: true, forceDeepThink: true }
  });
  assert.equal(explicitDeepThink.route, "advanced");
  assert.equal(explicitDeepThink.reason, "deep_think_requested");

  const reasoningWithoutDeepThink = classifyAssistantRoute({
    messages: [{ role: "user", content: "Analyze the architectural tradeoffs between WebGPU and WASM SIMD step by step." }],
    flowOptions: { deepThink: false }
  });
  assert.equal(reasoningWithoutDeepThink.route, "advanced");
  assert.equal(reasoningWithoutDeepThink.reason, "complex_reasoning_or_planning");

  const planning = classifyAssistantRoute({
    messages: [{ role: "user", content: "Create a detailed project plan and strategy for launching an indie label." }],
    flowOptions: { deepThink: true }
  });
  assert.equal(planning.route, "advanced");

  const research = classifyAssistantRoute({
    messages: [{ role: "user", content: "Who is remiboy494?" }],
    flowOptions: { researchContext: "{\"sources\":[{\"title\":\"Profile\"}]}" }
  });
  assert.equal(research.route, "advanced");
  assert.equal(research.reason, "research_synthesis");

  const longDoc = classifyAssistantRoute({
    messages: [{ role: "user", content: "Summarize the following specification: " + "audio pipeline timing ".repeat(22) }],
    flowOptions: { deepThink: false }
  });
  assert.equal(longDoc.route, "advanced");
  assert.equal(longDoc.reason, "long_document_or_context");

  assert.equal(isCodeGenerationPrompt("Build a React audio spectrum analyzer component"), true);
  const codeBuild = classifyAssistantRoute({
    messages: [{ role: "user", content: "Build a React audio spectrum analyzer component" }],
    flowOptions: { deepThink: true }
  });
  assert.equal(codeBuild.route, "code");
  assert.ok(codeBuild.maxTokens >= 4000);

  const debugTask = classifyAssistantRoute({
    messages: [{ role: "user", content: "Debug this TypeError in my async JavaScript fetch handler" }],
    flowOptions: { deepThink: false }
  });
  assert.equal(debugTask.route, "code");
});

test("shouldUseFlowResearch skips live web research on simple factual questions and definitions", () => {
  assert.equal(shouldUseFlowResearch("Who is Max Verstappen?"), false);
  assert.equal(shouldUseFlowResearch("What is sample rate?"), false);
  assert.equal(shouldUseFlowResearch("Why does digital audio clip above 0 dBFS?"), false);
  assert.equal(shouldUseFlowResearch("Which team does he drive for?"), false);
  assert.equal(shouldUseFlowResearch("Explain how audio compression works"), false);
  assert.equal(shouldUseFlowResearch("What are the latest 2026 Formula 1 standings?"), true);
  assert.equal(shouldUseFlowResearch("remiboy 494"), true);
});

test("shouldLookupFlowMemory avoids extra agent round-trips on simple prompts", () => {
  assert.equal(shouldLookupFlowMemory("Who is Max Verstappen?", { flowState: false, innovate: false, workWithInApp: false }), false);
  assert.equal(shouldLookupFlowMemory("What is MIDI?", { workWithInApp: false }), false);
  assert.equal(shouldLookupFlowMemory("hello!", {}), false);

  assert.equal(shouldLookupFlowMemory("help me prioritize", { flowState: true }), true);
  assert.equal(shouldLookupFlowMemory("pitch a creative idea", { innovate: true }), true);
  assert.equal(shouldLookupFlowMemory("remember my preferred EQ curve", {}), true);
  assert.equal(shouldLookupFlowMemory("any update?", { workWithInApp: false }, { linkedChatIds: ["flow_1"] }), true);
});

test("SSE parsing handles Cloudflare, OpenAI, done, and Flow timing events", () => {
  assert.deepEqual(extractSseTextDelta('{"response":"Max "}'), { text: "Max ", done: false });
  assert.deepEqual(extractSseTextDelta('{"choices":[{"delta":{"content":"Verstappen"},"finish_reason":null}]}'), { text: "Verstappen", done: false });
  assert.deepEqual(extractSseTextDelta("[DONE]"), { text: "", done: true });

  const encoded = formatSseEvent("done", {
    ok: true,
    reply: "Max Verstappen is a Formula 1 driver.",
    route: "fast",
    timings: { firstTokenMs: 42, modelRequestMs: 118 }
  });
  const parsed = parseSseEventBlock(encoded.trim());
  assert.equal(parsed?.event, "done");
  assert.equal(parsed?.data?.route, "fast");
  assert.equal(parsed?.data?.timings?.firstTokenMs, 42);
});

test("flow-performance records all required latency metrics and caps persisted history", () => {
  const storage = makeMemoryStorage();
  for (let i = 0; i < 45; i++) {
    recordFlowPerformanceEntry({
      query: i % 2 === 0 ? "Who is Max Verstappen?" : "Build a mixer module",
      route: i % 2 === 0 ? "fast" : "code",
      routeReason: i % 2 === 0 ? "simple_factual_or_chat" : "coding_or_debugging",
      model: i % 2 === 0 ? "@cf/meta/llama-3.2-3b-instruct" : "@cf/qwen/qwen2.5-coder-32b-instruct",
      streamed: true,
      researchSkipped: i % 2 === 0,
      pushToFirstResponseMs: i % 2 === 0 ? 120 : 480,
      totalResponseMs: i % 2 === 0 ? 290 : 1900,
      modelInitMs: 12,
      modelRequestMs: i % 2 === 0 ? 260 : 1820,
      firstTokenMs: i % 2 === 0 ? 95 : 440,
      researchDurationMs: 0,
      toolExecutionMs: 4,
      responseChars: 84
    }, storage);
  }

  const history = readFlowPerformanceHistory(storage);
  assert.equal(history.length, 40);
  const raw = JSON.parse(storage.getItem(FLOW_BENCHMARK_STORAGE_KEY));
  assert.equal(raw.length, 40);

  const summary = summarizeFlowPerformanceHistory(history);
  assert.equal(summary.totalRuns, 40);
  assert.equal(summary.byRoute.fast.count, 20);
  assert.equal(summary.byRoute.fast.avgFirstResponseMs, 120);
  assert.equal(summary.byRoute.code.count, 20);
  assert.equal(summary.byRoute.code.avgTotalMs, 1900);

  const single = createFlowPerformanceEntry({
    query: "hi",
    route: "fast",
    pushToFirstResponseMs: -5,
    totalResponseMs: 55.6
  });
  assert.equal(single.pushToFirstResponseMs, 0);
  assert.equal(single.totalResponseMs, 56);
});
