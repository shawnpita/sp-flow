import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { normalizeOpenMeteoPayload } from "./js/studios/core/flow-widgets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

// Serve the static application at root and preserve /sp-flow/ compatibility
app.use("/sp-flow", express.static(__dirname));
app.use(express.static(__dirname));

// Live weather proxy backed by Open-Meteo (free, keyless, real forecast data).
app.get("/api/weather", async (req, res) => {
  try {
    const rawQuery = String(req.query.q || "").trim();
    const latParam = Number(req.query.lat);
    const lonParam = Number(req.query.lon);
    let place = null;

    if (Number.isFinite(latParam) && Number.isFinite(lonParam) && req.query.lat !== undefined && req.query.lon !== undefined) {
      place = {
        name: rawQuery || "Current Location",
        country: "",
        admin1: "",
        latitude: Math.max(-90, Math.min(90, latParam)),
        longitude: Math.max(-180, Math.min(180, lonParam))
      };
    } else {
      const searchName = (rawQuery || "Amsterdam").slice(0, 80);
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchName)}&count=1&language=en&format=json`;
      const geoRes = await fetch(geoUrl);
      if (!geoRes.ok) {
        return res.status(502).json({ error: "Geocoding upstream unavailable." });
      }
      const geo = await geoRes.json();
      place = geo?.results?.[0] || null;
      if (!place) {
        return res.status(404).json({ error: `Location "${searchName}" not found.` });
      }
    }

    const params = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m",
      hourly: "temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant",
      timezone: "auto",
      forecast_days: "7"
    });
    const forecastRes = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
    if (!forecastRes.ok) {
      return res.status(502).json({ error: "Forecast upstream unavailable." });
    }
    const forecast = await forecastRes.json();
    res.set("Cache-Control", "public, max-age=300");
    return res.json(normalizeOpenMeteoPayload(place, forecast));
  } catch (err) {
    return res.status(502).json({ error: err?.message || "Weather lookup failed." });
  }
});

// Fallback to root index.html for unmatched non-asset routes
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`sp-flow server running at http://${HOST}:${PORT}`);
});
