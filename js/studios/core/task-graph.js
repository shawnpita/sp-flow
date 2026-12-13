export const MAX_TOOLS_PER_TASK = 3;

// graph = { id, steps: [{ id, tool, capability, input?, after?: [stepId] }] }
export function validateTaskGraph(graph, registry) {
  const errors = [];
  const steps = Array.isArray(graph?.steps) ? graph.steps : [];
  if (!steps.length) errors.push("Task has no steps");
  const ids = new Set();
  for (const s of steps) {
    if (!s?.id || ids.has(s.id)) errors.push(`Missing or duplicate step id "${s?.id}"`);
    else ids.add(s.id);
    const tool = registry.get(s?.tool);
    if (!tool) errors.push(`Step "${s?.id}" uses unregistered tool "${s?.tool}"`);
    else if (!tool.capabilities.includes(s.capability)) errors.push(`Tool "${tool.id}" does not provide "${s.capability}"`);
    for (const d of s?.after || []) if (!steps.some((x) => x.id === d)) errors.push(`Step "${s.id}" depends on unknown step "${d}"`);
  }
  const toolCount = new Set(steps.map((s) => s.tool)).size;
  if (toolCount > MAX_TOOLS_PER_TASK) errors.push(`A task can use at most ${MAX_TOOLS_PER_TASK} tools (this one uses ${toolCount})`);
  const order = [];
  if (!errors.length) {
    const left = new Map(steps.map((s) => [s.id, new Set(s.after || [])]));
    while (left.size) {
      const ready = [...left].filter(([, deps]) => ![...deps].some((d) => left.has(d))).map(([id]) => id);
      if (!ready.length) { errors.push("Task steps contain a dependency cycle"); break; }
      ready.forEach((id) => { order.push(id); left.delete(id); });
    }
  }
  return { ok: !errors.length, errors, order };
}
