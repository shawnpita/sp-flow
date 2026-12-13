// Validates tool manifests. A manifest only DESCRIBES a tool; it can never carry code or remote endpoints.
const ID = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const CAP = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const VER = /^\d+\.\d+\.\d+$/;
const TYPES = ["native", "external", "ai-model"];
const CATEGORIES = ["audio", "video", "image", "text", "utility"];
const RUNTIMES = ["browser", "worker", "server"];
const CLASSES = ["light", "medium", "heavy"];
const FORBIDDEN = ["script", "html", "code", "eval", "endpoint", "url", "src", "href"];

export function validateManifest(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return { ok: false, errors: ["Manifest must be an object"] };
  const errors = [];
  const ex = m.execution && typeof m.execution === "object" ? m.execution : {};
  if (!ID.test(m.id ?? "")) errors.push("id must be 2-64 lowercase letters, digits, '.', '_' or '-'");
  if (typeof m.name !== "string" || !m.name.trim()) errors.push("name is required");
  if (!VER.test(m.version ?? "")) errors.push("version must look like 1.0.0");
  if (!TYPES.includes(m.type)) errors.push(`type must be one of ${TYPES.join(", ")}`);
  if (!CATEGORIES.includes(m.category)) errors.push(`category must be one of ${CATEGORIES.join(", ")}`);
  if (!Array.isArray(m.capabilities) || !m.capabilities.length || !m.capabilities.every((c) => typeof c === "string" && CAP.test(c))) errors.push("capabilities must be a non-empty list like audio.mix");
  if (!ID.test(m.adapter ?? "")) errors.push("adapter must be the id of a registered adapter");
  if (!RUNTIMES.includes(ex.runtime)) errors.push(`execution.runtime must be one of ${RUNTIMES.join(", ")}`);
  const maxConcurrent = ex.maxConcurrent ?? 1;
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 8) errors.push("execution.maxConcurrent must be an integer from 1 to 8");
  const resourceClass = ex.resourceClass ?? "medium";
  if (!CLASSES.includes(resourceClass)) errors.push(`execution.resourceClass must be one of ${CLASSES.join(", ")}`);
  for (const k of [...Object.keys(m), ...Object.keys(ex)]) if (FORBIDDEN.includes(k)) errors.push(`"${k}" is not allowed: manifests cannot carry executable or remote content`);
  if (Object.values(m).some((v) => typeof v === "function")) errors.push("manifests cannot contain functions");
  if (errors.length) return { ok: false, errors };
  const manifest = Object.freeze({
    ...m,
    capabilities: Object.freeze([...new Set(m.capabilities)]),
    execution: Object.freeze({ runtime: ex.runtime, resourceClass, maxConcurrent }),
  });
  return { ok: true, errors, manifest };
}
