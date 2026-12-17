import test from "node:test";
import assert from "node:assert/strict";
import { classifyAssistantRoute, isCodeGenerationPrompt } from "../supabase/functions/sp-assistant/model-router.ts";

const messages = (content) => [{ role: "user", content }];

test("simple chat is routed to the lightweight fast model", () => {
  const route = classifyAssistantRoute({ messages: messages("hey, how are you?") });
  assert.equal(route.route, "fast");
  assert.equal(route.reason, "simple_factual_or_chat");
  assert.equal(route.maxTokens, 1400);
});

test("long analysis and research context are routed to the advanced model", () => {
  const complex = classifyAssistantRoute({
    messages: messages("Analyze this architecture and compare the trade-offs in detail."),
  });
  assert.equal(complex.route, "advanced");
  assert.equal(complex.reason, "complex_reasoning_or_planning");

  const researched = classifyAssistantRoute({
    messages: messages("Summarize the evidence."),
    flowOptions: { researchContext: '{"sources":[{"title":"Example"}]}' },
  });
  assert.equal(researched.route, "advanced");
  assert.equal(researched.reason, "research_synthesis");
});

test("software implementation requests use the dedicated coding model", () => {
  const prompt = "Build a React website with a responsive dashboard.";
  assert.equal(isCodeGenerationPrompt(prompt), true);
  const route = classifyAssistantRoute({ messages: messages(prompt) });
  assert.equal(route.route, "code");
  assert.equal(route.reason, "coding_or_debugging");
});

test("short explanations and open-ended requests use the advanced route", () => {
  const explanation = classifyAssistantRoute({
    messages: messages("How does an audio compressor work?"),
    flowOptions: { deepThink: true }
  });
  assert.equal(explanation.route, "advanced");

  const plan = classifyAssistantRoute({
    messages: messages("Give me a practical plan to launch my app."),
    flowOptions: { deepThink: true }
  });
  assert.equal(plan.route, "advanced");
});
