// Intelligent model routing and SSE stream parsing for SP-Flow Assistant.
// Uses erasable TypeScript so both Deno 2 Edge Functions and Node v22 test runner execute it directly.

export type ModelRouteKind = "fast" | "advanced" | "code";

export type AssistantRouteDecision = {
  route: ModelRouteKind;
  reason: string;
  maxTokens: number;
  temperature: number;
  concise: boolean;
};

type CleanMessage = {
  role: string;
  content: string;
};

export function isCodeGenerationPrompt(prompt: string): boolean {
  const value = String(prompt || "").toLowerCase();
  if (!value.trim()) return false;
  const technicalTarget = /\b(code|coding|program|script|app|application|website|web site|web app|frontend|front-end|backend|back-end|api|component|function|database|html|css|javascript|typescript|react|vue|svelte|node|python|sql|three\.js|game|tool|plugin|extension|software|debug|bug|error|refactor|repository|repo|terminal|runtime|browser preview|stack trace|typeerror|syntaxerror)\b/;
  const buildVerb = /\b(build|create|write|generate|implement|develop|program|code|debug|fix|refactor|edit|update|integrate|make|troubleshoot|review)\b/;
  return technicalTarget.test(value) && buildVerb.test(value);
}

function isSimpleFastPrompt(prompt: string): boolean {
  const value = String(prompt || "").trim().replace(/\s+/g, " ");
  if (!value || value.length > 140) return false;
  if (/^[`{}\[\]]/.test(value) || value.includes("\n")) return false;
  if (/^(?:hi|hey|hello|yo|good\s+(?:morning|afternoon|evening))\b.{0,90}$/i.test(value)) return true;
  if (/^(?:thanks?|thank\s+you|thx|ok(?:ay)?|got\s+it|sounds\s+good)\b.{0,45}$/i.test(value)) return true;
  if (/\b(deep|detailed|in[- ]depth|comprehensive|thorough|step[- ]by[- ]step|roadmap|strategy|architect(?:ure)?|compare|contrast|trade-?offs?|analy[sz]e|critique|audit|plan\s+out|explain|why|how)\b/i.test(value)) return false;
  if (/^(?:what\s+is|what\x27s|define|meaning\s+of)\b.{1,100}[.!?]*$/i.test(value)) return true;
  if (/^(?:who|which|where|when)\b.{1,100}[?!.]*$/i.test(value)) return true;
  return false;
}

export function classifyAssistantRoute(input: {
  messages: CleanMessage[];
  flowOptions?: Record<string, unknown>;
  isCodeRequest?: boolean;
}): AssistantRouteDecision {
  const messages = Array.isArray(input.messages) ? input.messages : [];
  const flowOptions = input.flowOptions && typeof input.flowOptions === "object" ? input.flowOptions : {};
  const latestPrompt = String(messages[messages.length - 1]?.content || "").trim();
  const totalChars = messages.reduce((sum, item) => sum + String(item?.content || "").length, 0);

  const isCode = typeof input.isCodeRequest === "boolean"
    ? input.isCodeRequest
    : isCodeGenerationPrompt(latestPrompt);

  if (isCode) {
    return {
      route: "code",
      reason: "coding_or_debugging",
      maxTokens: 6000,
      temperature: 0.18,
      concise: false
    };
  }

  const deepThink = flowOptions.deepThink === true;
  const forceDeepThink = flowOptions.forceDeepThink === true;
  const innovate = flowOptions.innovate === true;
  const flowState = flowOptions.flowState === true;
  const hasResearch = Boolean(String(flowOptions.researchContext || "").trim());

  if (hasResearch) {
    return { route: "advanced", reason: "research_synthesis", maxTokens: 2200, temperature: 0.45, concise: false };
  }
  if (innovate) {
    return { route: "advanced", reason: "innovate_enabled", maxTokens: 2000, temperature: 0.65, concise: false };
  }
  if (flowState) {
    return { route: "advanced", reason: "flow_state_enabled", maxTokens: 1800, temperature: 0.5, concise: false };
  }
  if (forceDeepThink) {
    return { route: "advanced", reason: "deep_think_requested", maxTokens: 2400, temperature: 0.55, concise: false };
  }

  const hasLongDocumentOrAttachment =
    latestPrompt.length > 360 ||
    totalChars > 2200 ||
    messages.some((item) => /Attached file content:|```|-----BEGIN|^\s*\{[\s\S]{160,}\}\s*$/i.test(String(item?.content || "")));

  if (hasLongDocumentOrAttachment) {
    return { route: "advanced", reason: "long_document_or_context", maxTokens: 1900, temperature: 0.45, concise: false };
  }

  const complexReasoningPattern = /\b(analy[sz]e|analysis|architect(?:ure)?|compare|comparison|contrast|trade-?offs?|step[- ]by[- ]step|detailed|comprehensive|in[- ]depth|roadmap|strategy|project\s+plan|plan\s+out|diagnose|troubleshoot|debug|refactor|prove|mathematical|essay|report|audit|critique|synthesize|multi[- ]step|pros\s+and\s+cons|explain|why\s+(?:is|does|do|can|should|would)|how\s+(?:does|do|can|should|would|could|to))\b/i;
  if (complexReasoningPattern.test(latestPrompt)) {
    return { route: "advanced", reason: "complex_reasoning_or_planning", maxTokens: 1800, temperature: 0.5, concise: false };
  }

  const simpleFast = isSimpleFastPrompt(latestPrompt);
  if (deepThink && !simpleFast) {
    return { route: "advanced", reason: "deep_think_enabled", maxTokens: 2200, temperature: 0.55, concise: false };
  }

  return {
    route: "fast",
    reason: "simple_factual_or_chat",
    maxTokens: 1400,
    temperature: 0.45,
    concise: true
  };
}

export function extractSseTextDelta(rawData: string): { text: string; done: boolean } {
  const trimmed = String(rawData || "").trim();
  if (!trimmed) return { text: "", done: false };
  if (trimmed === "[DONE]") return { text: "", done: true };
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof parsed.response === "string") {
      return { text: parsed.response, done: parsed.done === true };
    }
    const choices = Array.isArray(parsed.choices) ? parsed.choices as Array<Record<string, unknown>> : [];
    const first = choices[0];
    if (first) {
      const delta = first.delta && typeof first.delta === "object" ? first.delta as Record<string, unknown> : null;
      const message = first.message && typeof first.message === "object" ? first.message as Record<string, unknown> : null;
      const piece = typeof delta?.content === "string"
        ? delta.content
        : typeof message?.content === "string"
          ? message.content
          : "";
      const finished = Boolean(first.finish_reason);
      return { text: piece, done: finished };
    }
    return { text: "", done: false };
  } catch {
    return { text: "", done: false };
  }
}

export function formatSseEvent(eventName: string, payload: unknown): string {
  return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}
