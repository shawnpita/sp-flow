import { validateManifest } from "./tool-manifest.js";
import { createAdapterRegistry } from "./adapter-registry.js";

export function createToolRegistry(adapters) {
  const tools = new Map();
  const get = (id) => tools.get(id) || null;
  return {
    register(manifest) {
      const v = validateManifest(manifest);
      if (!v.ok) throw new Error(`Invalid tool manifest: ${v.errors.join("; ")}`);
      const m = v.manifest;
      const adapter = adapters.get(m.adapter);
      if (!adapter) throw new Error(`Adapter "${m.adapter}" is not registered`);
      const missing = m.capabilities.filter((c) => !adapter.capabilities.includes(c));
      if (missing.length) throw new Error(`Adapter "${adapter.id}" does not implement: ${missing.join(", ")}`);
      if (tools.has(m.id)) throw new Error(`Tool "${m.id}" is already registered`);
      tools.set(m.id, m);
      return m;
    },
    get,
    has: (id) => tools.has(id),
    list: ({ category, capability } = {}) => [...tools.values()].filter((t) => (!category || t.category === category) && (!capability || t.capabilities.includes(capability))),
    getAdapter: (id) => adapters.get(id),
    // A directory card becomes executable only through an explicit registryId that matches a registered tool.
    resolveCard: (card) => (typeof card?.registryId === "string" ? get(card.registryId) : null),
  };
}

export const adapters = createAdapterRegistry();
export const tools = createToolRegistry(adapters);
