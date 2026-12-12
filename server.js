import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

// Serve the static application at root and preserve /sp-flow/ compatibility
app.use("/sp-flow", express.static(__dirname));
app.use(express.static(__dirname));

// Fallback to root index.html for unmatched non-asset routes
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`sp-flow server running at http://${HOST}:${PORT}`);
});
