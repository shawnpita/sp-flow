// Typed AI capability contracts for project-scoped workflows.
// Compatibility is decided from both the selected project tools and the selected file.
export const AI_CAPABILITY_DEFINITIONS = Object.freeze([
  { id: "chat", label: "Ask Flow", input: "text+project-context", output: "text", model: "text-llm", tools: [] },
  { id: "improve_prompt", label: "Improve my prompt", input: "text", output: "text", model: "text-llm", tools: [] },
  { id: "classify_image", label: "Classify image objects", input: "bitmap-image", output: "labels", model: "@cf/microsoft/resnet-50", tools: ["IMG", "VFX"], extensions: [".png", ".jpg", ".jpeg", ".webp"] },
  { id: "transcribe_audio", label: "Transcribe audio", input: "audio-file", output: "transcript", model: "@cf/openai/whisper", fallbackModel: "@cf/openai/whisper-large-v3-turbo", tools: ["AUD"], extensions: [".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm"] },
  { id: "classify_text", label: "Detect text sentiment", input: "plain-text", output: "sentiment-label", model: "@cf/huggingface/distilbert-sst-2-int8", tools: ["DSN", "DEV"], extensions: [".txt", ".md", ".csv"] },
  { id: "review_text", label: "Review / repair text or code", input: "plain-text", output: "revised-text-copy", model: "text-llm", tools: ["DSN", "DEV"] },
  { id: "draft_code_change", label: "Build a reviewed code change", input: "source-file+instruction", output: "reviewed-code-proposal", model: "Qwen Coder + independent reviewer", tools: ["DEV"], extensions: [".js", ".mjs", ".ts", ".tsx", ".jsx", ".css", ".html", ".json", ".sql", ".py", ".sh", ".yml", ".yaml"] },
  { id: "index_text", label: "Index file for project search", input: "plain-text", output: "local-vector-records", model: "@cf/google/embeddinggemma-300m", tools: [] },
  { id: "search_project", label: "Search indexed project files", input: "text-query", output: "ranked-snippets", model: "@cf/google/embeddinggemma-300m", tools: [] }
]);

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".markdown", ".csv", ".json", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".css", ".html", ".xml", ".yaml", ".yml", ".sql", ".py", ".java", ".c", ".cpp", ".h", ".sh"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const AUDIO_EXTENSIONS = new Set([".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm"]);

export function getProjectFileKind(file = {}) {
  const name = String(file.name || "").toLowerCase();
  const type = String(file.type || "").toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  if (type.startsWith("video/")) return "other";
  if (type.startsWith("audio/")) return "audio";
  if (AUDIO_EXTENSIONS.has(ext) && ext !== ".webm" && !type) return "audio";
  if (["image/png", "image/jpeg", "image/webp"].includes(type)) return IMAGE_EXTENSIONS.has(ext) ? "image" : "other";
  if (IMAGE_EXTENSIONS.has(ext) && !type) return "image";
  if (type.startsWith("text/") || TEXT_EXTENSIONS.has(ext) || ext === ".svg") return "text";
  return "other";
}

export function getCompatibleAIActions(toolCategories = [], file = null) {
  const categories = new Set((toolCategories || []).map((item) => String(item).toUpperCase()));
  const kind = file ? getProjectFileKind(file) : "none";
  const ext = String(file?.name || "").toLowerCase().match(/\.[^.]+$/)?.[0] || "";
  return AI_CAPABILITY_DEFINITIONS.filter((item) => {
    if (item.id === "chat" || item.id === "improve_prompt" || item.id === "search_project") return true;
    if (!file) return false;
    if (item.id === "draft_code_change") return kind === "text" && item.extensions.includes(ext);
    if (item.tools.length && !item.tools.some((category) => categories.has(category))) return false;
    if (item.id === "classify_image") return kind === "image" && item.extensions.includes(ext);
    if (item.id === "transcribe_audio") return kind === "audio";
    if (item.id === "classify_text") return kind === "text" && item.extensions.includes(ext);
    if (item.id === "review_text" || item.id === "index_text") return kind === "text";
    return false;
  }).map((item) => ({ ...item }));
}

export function splitTextIntoChunks(value, { chunkSize = 1200, overlap = 160, maxChunks = 12 } = {}) {
  const text = String(value || "").trim();
  const size = Math.max(200, Math.min(4000, Number(chunkSize) || 1200));
  const back = Math.max(0, Math.min(size - 1, Number(overlap) || 0));
  const limit = Math.max(1, Math.min(40, Number(maxChunks) || 12));
  const chunks = [];
  for (let start = 0; start < text.length && chunks.length < limit; start += size - back) {
    const chunk = text.slice(start, start + size).trim();
    if (chunk) chunks.push(chunk);
    if (start + size >= text.length) break;
  }
  return chunks;
}

export function canFitProjectIndex(existingChunks = 0, replacingChunks = 0, incomingChunks = 0, maxChunks = 250) {
  const existing = Math.max(0, Number(existingChunks) || 0);
  const replacing = Math.max(0, Number(replacingChunks) || 0);
  const incoming = Math.max(0, Number(incomingChunks) || 0);
  const limit = Math.max(1, Number(maxChunks) || 250);
  return Math.max(0, existing - replacing) + incoming <= limit;
}

export function cosineSimilarity(a = [], b = []) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number(a[i]), y = Number(b[i]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    dot += x * y; magA += x * x; magB += y * y;
  }
  const denom = Math.sqrt(magA * magB);
  return denom ? dot / denom : 0;
}
