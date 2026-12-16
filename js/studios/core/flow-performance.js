// Pure Flow client performance instrumentation, memory gating, and SSE stream parsing helpers.

export const FLOW_BENCHMARK_STORAGE_KEY = "sp_flow_ai_benchmarks_v1";

function msMetric(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
}

export function shouldLookupFlowMemory(prompt, flowOptions = {}, conversation = null) {
  const value = String(prompt || "").trim();
  if (!value) return false;
  if (flowOptions.flowState === true || flowOptions.innovate === true || flowOptions.forceDeepThink === true) {
    return true;
  }
  if (flowOptions.workWithInApp === true) {
    return true;
  }
  if (Array.isArray(conversation?.linkedChatIds) && conversation.linkedChatIds.length > 0) {
    return true;
  }
  return /\b(remember|memory|memories|earlier|before|last time|we discussed|we talked|preference|my name|my project|my projects|my goal|my track|my file|attached|continue|resume|what did i say|who am i)\b/i.test(value);
}

export function parseSseEventBlock(blockText) {
  const lines = String(blockText || "").split(/\r?\n/);
  let eventName = "message";
  const dataLines = [];
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim() || "message";
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (!dataLines.length) return null;
  const rawData = dataLines.join("\n");
  try {
    return { event: eventName, data: JSON.parse(rawData) };
  } catch {
    return { event: eventName, data: rawData };
  }
}

export function createFlowPerformanceEntry(input = {}) {
  const promptText = String(input.query || "").trim();
  return {
    id: "flow-perf-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
    recordedAt: new Date().toISOString(),
    queryPreview: promptText.slice(0, 80),
    route: ["fast", "advanced", "code"].includes(input.route) ? input.route : "advanced",
    routeReason: String(input.routeReason || ""),
    model: String(input.model || ""),
    fallbackUsed: input.fallbackUsed === true,
    streamed: input.streamed === true,
    researchSkipped: input.researchSkipped !== false,
    pushToFirstResponseMs: msMetric(input.pushToFirstResponseMs),
    totalResponseMs: msMetric(input.totalResponseMs),
    modelInitMs: msMetric(input.modelInitMs),
    modelRequestMs: msMetric(input.modelRequestMs),
    firstTokenMs: msMetric(input.firstTokenMs),
    researchDurationMs: msMetric(input.researchDurationMs),
    toolExecutionMs: msMetric(input.toolExecutionMs),
    responseChars: Math.max(0, Math.round(Number(input.responseChars) || 0))
  };
}

export function readFlowPerformanceHistory(storage = null) {
  const target = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!target) return [];
  try {
    const parsed = JSON.parse(target.getItem(FLOW_BENCHMARK_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordFlowPerformanceEntry(input = {}, storage = null) {
  const entry = createFlowPerformanceEntry(input);
  const target = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (target) {
    try {
      const previous = readFlowPerformanceHistory(target);
      target.setItem(FLOW_BENCHMARK_STORAGE_KEY, JSON.stringify([entry, ...previous].slice(0, 40)));
    } catch { /* local benchmark history is optional */ }
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try {
      window.dispatchEvent(new CustomEvent("sp:flow-performance", { detail: entry }));
    } catch { /* ignore */ }
  }
  return entry;
}

export function summarizeFlowPerformanceHistory(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const byRoute = {};
  for (const route of ["fast", "advanced", "code"]) {
    const matching = list.filter((item) => item?.route === route);
    if (!matching.length) {
      byRoute[route] = { count: 0, avgFirstResponseMs: 0, avgTotalMs: 0 };
      continue;
    }
    const avgFirst = Math.round(matching.reduce((sum, item) => sum + msMetric(item.pushToFirstResponseMs), 0) / matching.length);
    const avgTotal = Math.round(matching.reduce((sum, item) => sum + msMetric(item.totalResponseMs), 0) / matching.length);
    byRoute[route] = { count: matching.length, avgFirstResponseMs: avgFirst, avgTotalMs: avgTotal };
  }
  return { totalRuns: list.length, byRoute };
}
