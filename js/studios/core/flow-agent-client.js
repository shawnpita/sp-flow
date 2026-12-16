import { db } from "../../db.js";

async function invoke(payload) {
  const client = await db();
  const { data, error } = await client.functions.invoke("sp-flow-agent", { body: payload });
  if (error) {
    let detail = error.message || "Flow Agent request failed.";
    try {
      const response = error.context;
      if (response && typeof response.clone === "function") {
        const value = await response.clone().json();
        detail = String(value?.error || value?.message || detail);
      }
    } catch { /* Keep the SDK error message. */ }
    throw new Error(detail);
  }
  if (!data?.ok) throw new Error(String(data?.error || "Flow Agent returned no result."));
  return data;
}

export async function getFlowAgentIdentity() {
  const data = await invoke({ action: "identity" });
  return { isAdmin: data.isAdmin === true, role: data.role === "admin" ? "admin" : "member" };
}

export async function searchFlowMemory(query = "") {
  const data = await invoke({ action: "memory_search", query: String(query || "").slice(0, 300) });
  return Array.isArray(data.memories) ? data.memories : [];
}

export async function planFlowActions(prompt, appContext) {
  const data = await invoke({ action: "plan", prompt: String(prompt || "").slice(0, 3000), appContext });
  const plan = data.plan || {};
  return {
    title: String(plan.title || "Flow action plan"),
    goal: String(plan.goal || ""),
    steps: Array.isArray(plan.steps) ? plan.steps : [],
    model: String(plan.model || "")
  };
}

export async function executeFlowAction(tool, args = {}, approved = false) {
  return invoke({ action: "execute", tool: String(tool || ""), args, approved: approved === true });
}
