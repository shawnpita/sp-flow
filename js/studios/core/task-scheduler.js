import { validateTaskGraph } from "./task-graph.js";

const DEAD = ["failed", "skipped", "cancelled"];

// Runs a validated task graph. Respects dependencies, each tool's maxConcurrent and a global limit.
export function createScheduler(registry, { globalConcurrency = 3 } = {}) {
  async function run(graph, { signal, onUpdate = () => {} } = {}) {
    const v = validateTaskGraph(graph, registry);
    if (!v.ok) throw new Error(`Invalid task: ${v.errors.join("; ")}`);
    const byId = new Map(graph.steps.map((s) => [s.id, s]));
    const state = Object.fromEntries(graph.steps.map((s) => [s.id, { status: "pending" }]));
    const perTool = new Map();
    let active = 0;

    return new Promise((resolve) => {
      const set = (id, st) => { state[id] = st; onUpdate(id, st); };
      const start = (s, tool) => {
        const adapter = registry.getAdapter(tool.adapter);
        const inputs = Object.fromEntries((s.after || []).map((d) => [d, state[d].output]));
        active++; perTool.set(tool.id, (perTool.get(tool.id) || 0) + 1);
        set(s.id, { status: "running" });
        Promise.resolve()
          .then(() => adapter.run({ stepId: s.id, tool, capability: s.capability, input: s.input ?? {}, inputs, signal }))
          .then((output) => set(s.id, { status: "done", output }), (err) => set(s.id, { status: "failed", error: String(err?.message || err) }))
          .finally(() => { active--; perTool.set(tool.id, perTool.get(tool.id) - 1); tick(); });
      };
      const tick = () => {
        for (const id of v.order) {
          const s = byId.get(id);
          if (state[id].status !== "pending") continue;
          const deps = s.after || [];
          if (signal?.aborted) { set(id, { status: "cancelled" }); continue; }
          if (deps.some((d) => DEAD.includes(state[d].status))) { set(id, { status: "skipped" }); continue; }
          if (!deps.every((d) => state[d].status === "done")) continue;
          const tool = registry.get(s.tool);
          if (active >= globalConcurrency || (perTool.get(tool.id) || 0) >= tool.execution.maxConcurrent) continue;
          start(s, tool);
        }
        const open = graph.steps.some((s) => ["pending", "running"].includes(state[s.id].status));
        if (!open) resolve({ status: signal?.aborted ? "cancelled" : graph.steps.some((s) => state[s.id].status === "failed") ? "failed" : "done", steps: state });
      };
      tick();
    });
  }
  return { run };
}
