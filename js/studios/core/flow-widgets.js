// Pure helpers for Flow AI live weather widgets, code viewport syntax/diff highlighting,
// and structured response turn ordering. Safe to import in both browser and Node unit tests.

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function safeHttpUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

const WEATHER_KEYWORDS_RE = /\b(weather|forecast|temperature|temp\b|climate|humidity|uv index|wind speed|will it rain|is it raining|raining in|snowing in|how hot is|how cold is|what(?:'s| is) it like outside)\b/i;

export function detectWeatherIntent(prompt) {
  const raw = String(prompt || "").trim();
  if (!raw || raw.length > 260) return { isWeather: false, query: "" };
  if (!WEATHER_KEYWORDS_RE.test(raw)) return { isWeather: false, query: "" };
  // Skip code-building prompts that merely mention "weather app" or "weather widget"
  if (/\b(build|create|code|design|write|make|generate|implement|component|html|css|react|api)\b/i.test(raw) && /\b(app|widget|card|page|website|ui|component|clone|script|endpoint)\b/i.test(raw)) {
    return { isWeather: false, query: "" };
  }

  let query = "";
  const prepMatch = raw.match(/\b(?:in|for|at|around|near|of)\s+([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,'-]{1,60})/i);
  if (prepMatch?.[1]) {
    query = prepMatch[1]
      .replace(/\b(today|tomorrow|tonight|now|right now|currently|this week|next week|please|forecast|weather|update|updates|report|like)\b.*$/i, "")
      .replace(/[?.!,;:]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (!query) {
    const leadingMatch = raw.match(/^([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,'-]{1,40})\s+(?:weather|forecast|temperature)\b/i);
    if (leadingMatch?.[1]) {
      const candidate = leadingMatch[1].replace(/^(?:the|what'?s|what is|check|show|get|give me|tell me)\s+/i, "").trim();
      if (candidate && !/^(today|tomorrow|current|live|local|my|the)$/i.test(candidate)) {
        query = candidate;
      }
    }
  }
  return { isWeather: true, query };
}

export function describeWmoCode(code, isDay = 1) {
  const c = Number(code);
  const day = Number(isDay) !== 0;
  if (c === 0) return { label: day ? "Clear sky" : "Clear night", iconKey: day ? "sun" : "moon" };
  if (c === 1) return { label: day ? "Mostly clear" : "Mostly clear", iconKey: day ? "sun" : "moon" };
  if (c === 2) return { label: "Partly cloudy", iconKey: "partly-cloudy" };
  if (c === 3) return { label: "Overcast", iconKey: "cloudy" };
  if (c === 45 || c === 48) return { label: "Foggy", iconKey: "fog" };
  if (c === 51 || c === 53 || c === 55 || c === 56 || c === 57) return { label: "Drizzle", iconKey: "drizzle" };
  if (c === 61 || c === 63 || c === 65 || c === 66 || c === 67) return { label: "Rain", iconKey: "rain" };
  if (c === 71 || c === 73 || c === 75 || c === 77) return { label: "Snow", iconKey: "snow" };
  if (c === 80 || c === 81 || c === 82) return { label: "Rain showers", iconKey: "rain" };
  if (c === 85 || c === 86) return { label: "Snow showers", iconKey: "snow" };
  if (c === 95 || c === 96 || c === 99) return { label: "Thunderstorm", iconKey: "storm" };
  return { label: "Fair", iconKey: "partly-cloudy" };
}

export function weatherIconSvg(iconKey, variant = "mono", size = 28) {
  const s = Math.max(14, Number(size) || 28);
  const color = variant === "color";
  const sunFill = color ? "#facc15" : "currentColor";
  const cloudFill = color ? "#60a5fa" : "currentColor";
  const mutedCloud = color ? "#94a3b8" : "currentColor";
  const rainCloud = color ? "#64748b" : "currentColor";
  const rainDrop = color ? "#38bdf8" : "currentColor";
  const bolt = color ? "#fbbf24" : "currentColor";
  const snowDot = color ? "#e0f2fe" : "currentColor";

  const icons = {
    sun: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="6.2" fill="${sunFill}"/>
      <g stroke="${sunFill}" stroke-width="2.3" stroke-linecap="round">
        <line x1="16" y1="3.5" x2="16" y2="6.5"/><line x1="16" y1="25.5" x2="16" y2="28.5"/>
        <line x1="3.5" y1="16" x2="6.5" y2="16"/><line x1="25.5" y1="16" x2="28.5" y2="16"/>
        <line x1="7.2" y1="7.2" x2="9.3" y2="9.3"/><line x1="22.7" y1="22.7" x2="24.8" y2="24.8"/>
        <line x1="24.8" y1="7.2" x2="22.7" y2="9.3"/><line x1="9.3" y1="22.7" x2="7.2" y2="24.8"/>
      </g>
    </svg>`,
    moon: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M22.8 19.6A8.8 8.8 0 0 1 12.4 9.2a8.9 8.9 0 0 1 .5-2.9A9.6 9.6 0 1 0 25.7 19.1a8.9 8.9 0 0 1-2.9.5Z" fill="${color ? "#e2e8f0" : "currentColor"}"/>
    </svg>`,
    "partly-cloudy": `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="11.5" cy="11.5" r="4.6" fill="${sunFill}"/>
      <g stroke="${sunFill}" stroke-width="1.9" stroke-linecap="round">
        <line x1="11.5" y1="3.4" x2="11.5" y2="5.1"/><line x1="3.4" y1="11.5" x2="5.1" y2="11.5"/>
        <line x1="5.8" y1="5.8" x2="7" y2="7"/><line x1="17.2" y1="5.8" x2="16" y2="7"/>
      </g>
      <path d="M12.2 25h11.3a5.1 5.1 0 0 0 .6-10.1A6.6 6.6 0 0 0 11.4 13a4.6 4.6 0 0 0-3.1 4.4A4.6 4.6 0 0 0 12.2 25Z" fill="${cloudFill}"/>
    </svg>`,
    cloudy: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M9.8 23.8h12.8a5.4 5.4 0 0 0 .5-10.8A7.2 7.2 0 0 0 9.4 11.6a5.1 5.1 0 0 0-3.5 4.8 5.2 5.2 0 0 0 3.9 7.4Z" fill="${mutedCloud}"/>
    </svg>`,
    fog: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M9.5 18.8h13.2a4.6 4.6 0 0 0 .3-9.2A6.2 6.2 0 0 0 10.6 8.9a4.4 4.4 0 0 0-1.1 9.9Z" fill="${mutedCloud}"/>
      <g stroke="${mutedCloud}" stroke-width="2" stroke-linecap="round">
        <line x1="7" y1="22.8" x2="25" y2="22.8"/><line x1="9.5" y1="26.5" x2="22.5" y2="26.5"/>
      </g>
    </svg>`,
    drizzle: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M9.8 20h12.6a4.7 4.7 0 0 0 .4-9.4A6.4 6.4 0 0 0 10.4 9.5a4.6 4.6 0 0 0-.6 10.5Z" fill="${rainCloud}"/>
      <g stroke="${rainDrop}" stroke-width="1.9" stroke-linecap="round">
        <line x1="12" y1="23.2" x2="11" y2="25.6"/><line x1="17" y1="23.2" x2="16" y2="25.6"/><line x1="22" y1="23.2" x2="21" y2="25.6"/>
      </g>
    </svg>`,
    rain: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M9.6 19.6h13a4.8 4.8 0 0 0 .4-9.6A6.5 6.5 0 0 0 10.4 8.9a4.7 4.7 0 0 0-.8 10.7Z" fill="${rainCloud}"/>
      <g stroke="${rainDrop}" stroke-width="2.1" stroke-linecap="round">
        <line x1="11.5" y1="22.5" x2="9.8" y2="27.2"/><line x1="16.5" y1="22.5" x2="14.8" y2="27.2"/><line x1="21.5" y1="22.5" x2="19.8" y2="27.2"/>
      </g>
    </svg>`,
    snow: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M9.6 19.6h13a4.8 4.8 0 0 0 .4-9.6A6.5 6.5 0 0 0 10.4 8.9a4.7 4.7 0 0 0-.8 10.7Z" fill="${mutedCloud}"/>
      <g fill="${snowDot}">
        <circle cx="11.2" cy="24.2" r="1.7"/><circle cx="16.2" cy="26.2" r="1.7"/><circle cx="21.2" cy="24.2" r="1.7"/>
      </g>
    </svg>`,
    storm: `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M9.5 18.8h13.1a4.7 4.7 0 0 0 .4-9.4A6.4 6.4 0 0 0 10.5 8.4a4.6 4.6 0 0 0-1 10.4Z" fill="${rainCloud}"/>
      <polygon points="17.2,17.8 12.6,23.6 15.8,23.6 14.3,29 20.1,22 16.8,22" fill="${bolt}"/>
    </svg>`
  };
  return icons[iconKey] || icons["partly-cloudy"];
}

export function windDirectionArrow(degrees) {
  const deg = ((Number(degrees) || 0) % 360 + 360) % 360;
  // Meteorological wind direction indicates where wind comes FROM; arrow points direction wind moves TO.
  const dirs = [
    { arrow: "↑", label: "N" },
    { arrow: "↗", label: "NE" },
    { arrow: "→", label: "E" },
    { arrow: "↘", label: "SE" },
    { arrow: "↓", label: "S" },
    { arrow: "↙", label: "SW" },
    { arrow: "←", label: "W" },
    { arrow: "↖", label: "NW" }
  ];
  const idx = Math.round(((deg + 180) % 360) / 45) % 8;
  return dirs[idx];
}

export function formatTemperature(celsius, unit = "C") {
  const c = Number(celsius);
  if (!Number.isFinite(c)) return "--°";
  const value = unit === "F" ? (c * 9) / 5 + 32 : c;
  return `${Math.round(value)}°`;
}

export function formatWindValue(kmh, unit = "C") {
  const k = Number(kmh);
  if (!Number.isFinite(k)) return { value: "--", unitLabel: unit === "F" ? "mph" : "km/h" };
  if (unit === "F") {
    return { value: String(Math.round(k * 0.621371)), unitLabel: "mph" };
  }
  return { value: String(Math.round(k)), unitLabel: "km/h" };
}

export function formatShortHour(isoTime) {
  const match = String(isoTime || "").match(/T(\d{2}):/);
  return match ? match[1] : "--";
}

export function formatDayName(isoDate, index = 0) {
  if (index === 0) return "Today";
  const parts = String(isoDate || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return String(isoDate || "Day");
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

export function normalizeOpenMeteoPayload(place, raw) {
  const current = raw?.current || {};
  const hourlyRaw = raw?.hourly || {};
  const dailyRaw = raw?.daily || {};
  const currentInfo = describeWmoCode(current.weather_code, current.is_day);
  const currentTime = String(current.time || "");
  const hourlyTimes = Array.isArray(hourlyRaw.time) ? hourlyRaw.time : [];
  let startIdx = hourlyTimes.findIndex((t) => String(t) >= currentTime);
  if (startIdx < 0) startIdx = 0;

  const hourly = [];
  for (let i = startIdx; i < Math.min(hourlyTimes.length, startIdx + 24); i++) {
    const info = describeWmoCode(hourlyRaw.weather_code?.[i], hourlyRaw.is_day?.[i] ?? 1);
    hourly.push({
      time: hourlyTimes[i],
      hourLabel: formatShortHour(hourlyTimes[i]),
      tempC: Number(hourlyRaw.temperature_2m?.[i]),
      precipProb: Number(hourlyRaw.precipitation_probability?.[i] ?? 0),
      windKmh: Number(hourlyRaw.wind_speed_10m?.[i] ?? 0),
      windDeg: Number(hourlyRaw.wind_direction_10m?.[i] ?? 0),
      humidity: Number(hourlyRaw.relative_humidity_2m?.[i] ?? 0),
      code: Number(hourlyRaw.weather_code?.[i] ?? 0),
      label: info.label,
      iconKey: info.iconKey
    });
  }

  const dailyTimes = Array.isArray(dailyRaw.time) ? dailyRaw.time : [];
  const daily = dailyTimes.slice(0, 7).map((date, idx) => {
    const info = describeWmoCode(dailyRaw.weather_code?.[idx], 1);
    return {
      date,
      dayName: formatDayName(date, idx),
      highC: Number(dailyRaw.temperature_2m_max?.[idx]),
      lowC: Number(dailyRaw.temperature_2m_min?.[idx]),
      windKmh: Number(dailyRaw.wind_speed_10m_max?.[idx] ?? 0),
      windDeg: Number(dailyRaw.wind_direction_10m_dominant?.[idx] ?? 0),
      precipProb: Number(dailyRaw.precipitation_probability_max?.[idx] ?? 0),
      precipSumMm: Number(dailyRaw.precipitation_sum?.[idx] ?? 0),
      uvMax: Number(dailyRaw.uv_index_max?.[idx] ?? 0),
      code: Number(dailyRaw.weather_code?.[idx] ?? 0),
      label: info.label,
      iconKey: info.iconKey
    };
  });

  const lat = Number(place.latitude ?? raw?.latitude ?? 0);
  const lon = Number(place.longitude ?? raw?.longitude ?? 0);
  const cityLabel = [place.name, place.admin1 && place.admin1 !== place.name ? place.admin1 : "", place.country]
    .filter(Boolean)
    .slice(0, 2)
    .join(", ");

  return {
    location: {
      name: String(place.name || "Selected location"),
      label: cityLabel || String(place.name || "Selected location"),
      country: String(place.country || ""),
      admin1: String(place.admin1 || ""),
      latitude: lat,
      longitude: lon,
      timezone: String(raw?.timezone || place.timezone || "auto")
    },
    current: {
      tempC: Number(current.temperature_2m),
      feelsLikeC: Number(current.apparent_temperature ?? current.temperature_2m),
      humidity: Number(current.relative_humidity_2m ?? 0),
      windKmh: Number(current.wind_speed_10m ?? 0),
      windDeg: Number(current.wind_direction_10m ?? 0),
      precipMm: Number(current.precipitation ?? 0),
      isDay: Number(current.is_day ?? 1),
      code: Number(current.weather_code ?? 0),
      label: currentInfo.label,
      iconKey: currentInfo.iconKey,
      time: currentTime
    },
    hourly,
    daily,
    sources: [
      {
        title: `Open-Meteo live forecast for ${place.name || "location"}`,
        url: `https://open-meteo.com/en/docs`,
        domain: "open-meteo.com"
      },
      {
        title: "Open-Meteo Geocoding API (NOAA / DWD / ECMWF blends)",
        url: `https://geocoding-api.open-meteo.com/`,
        domain: "geocoding-api.open-meteo.com"
      }
    ],
    fetchedAt: new Date().toISOString()
  };
}

export async function fetchLiveWeather(query = "Amsterdam", signal) {
  const cleanQuery = String(query || "").trim() || "Amsterdam";
  try {
    const res = await fetch(`/api/weather?q=${encodeURIComponent(cleanQuery)}`, { signal });
    if (res.ok) {
      const payload = await res.json();
      if (payload?.location && payload?.current && Array.isArray(payload?.daily)) {
        return payload;
      }
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // Fall through to direct Open-Meteo browser fetch.
  }

  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQuery)}&count=1&language=en&format=json`,
    { signal }
  );
  if (!geoRes.ok) throw new Error(`Geocoding service unavailable (${geoRes.status}).`);
  const geo = await geoRes.json();
  const place = geo?.results?.[0];
  if (!place) throw new Error(`No weather location found for "${cleanQuery}".`);

  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m",
    hourly: "temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant",
    timezone: "auto",
    forecast_days: "7"
  });
  const fcRes = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal });
  if (!fcRes.ok) throw new Error(`Forecast service unavailable (${fcRes.status}).`);
  const raw = await fcRes.json();
  return normalizeOpenMeteoPayload(place, raw);
}

export function buildWeatherSummaryText(data, unit = "C") {
  if (!data?.location || !data?.current) return "";
  const today = data.daily?.[0];
  const wind = formatWindValue(data.current.windKmh, unit);
  const dir = windDirectionArrow(data.current.windDeg);
  const temp = formatTemperature(data.current.tempC, unit);
  const feels = formatTemperature(data.current.feelsLikeC, unit);
  const hi = today ? formatTemperature(today.highC, unit) : temp;
  const lo = today ? formatTemperature(today.lowC, unit) : temp;
  const precip = today ? `${Math.round(today.precipProb || 0)}% chance of rain` : "Live precipitation updated";
  const nextDays = (data.daily || []).slice(1, 4).map((d) =>
    `- **${d.dayName}**: ${d.label}, ${formatTemperature(d.lowC, unit)} / ${formatTemperature(d.highC, unit)}, wind ${formatWindValue(d.windKmh, unit).value} ${wind.unitLabel}`
  ).join("\n");

  return [
    `Live weather update for **${data.location.label}**: currently **${temp}** (${data.current.label}), feeling like ${feels}. Wind is moving ${dir.arrow} ${dir.label} at **${wind.value} ${wind.unitLabel}** with **${Math.round(data.current.humidity)}%** humidity.`,
    "",
    "### Summary",
    `Today ranges from **${lo}** to **${hi}** with **${precip}**${today?.uvMax ? ` and peak UV **${today.uvMax.toFixed(1)}**` : ""}. Open the interactive Weather Widget popup to inspect hourly slots and daily breakdowns or switch °C / °F.`,
    "",
    nextDays ? `### Research & Multi-Day Outlook\n${nextDays}\nSource: Open-Meteo (https://open-meteo.com/en/docs) · ${data.location.latitude.toFixed(2)}°, ${data.location.longitude.toFixed(2)}°` : ""
  ].filter(Boolean).join("\n");
}

// ============================================================================
// CODE VIEWPORT HIGHLIGHTING & FILE METADATA
// ============================================================================

const EXT_TO_LANG = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  rb: "ruby",
  go: "go",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  curl: "curl",
  json: "json",
  html: "html",
  htm: "html",
  css: "css",
  scss: "css",
  sql: "sql",
  md: "markdown",
  txt: "text"
};

export function normalizeCodeLanguage(rawLang = "", path = "") {
  const fromRaw = String(rawLang || "").trim().toLowerCase();
  if (fromRaw && EXT_TO_LANG[fromRaw]) return EXT_TO_LANG[fromRaw];
  if (fromRaw) return fromRaw;
  const ext = String(path || "").split(".").pop()?.toLowerCase() || "";
  return EXT_TO_LANG[ext] || "text";
}

export function inferFilename(block = {}, index = 0) {
  if (block.path) return String(block.path);
  if (block.filename) return String(block.filename);
  const lang = normalizeCodeLanguage(block.language, "");
  const defaults = {
    python: "main.py",
    javascript: index === 0 ? "app.js" : `module-${index + 1}.js`,
    typescript: index === 0 ? "index.ts" : `module-${index + 1}.ts`,
    json: "data.json",
    html: "index.html",
    css: "styles.css",
    ruby: "app.rb",
    go: "main.go",
    bash: "terminal.sh",
    curl: "request.sh",
    sql: "query.sql"
  };
  return defaults[lang] || `snippet-${index + 1}.txt`;
}

const KEYWORD_SETS = {
  javascript: new Set(["const", "let", "var", "function", "return", "if", "else", "for", "while", "async", "await", "import", "export", "from", "default", "class", "new", "try", "catch", "throw", "true", "false", "null", "undefined", "typeof", "in", "of"]),
  typescript: new Set(["const", "let", "var", "function", "return", "if", "else", "for", "while", "async", "await", "import", "export", "from", "default", "class", "new", "try", "catch", "throw", "true", "false", "null", "undefined", "type", "interface", "enum", "as", "implements", "extends"]),
  python: new Set(["from", "import", "def", "return", "class", "if", "elif", "else", "for", "while", "try", "except", "with", "as", "True", "False", "None", "and", "or", "not", "in", "lambda", "async", "await", "pass", "yield"]),
  ruby: new Set(["def", "end", "class", "module", "require", "if", "elsif", "else", "do", "return", "true", "false", "nil", "puts", "yield", "begin", "rescue"]),
  go: new Set(["package", "import", "func", "return", "var", "const", "type", "struct", "interface", "if", "else", "for", "range", "go", "defer", "true", "false", "nil"]),
  bash: new Set(["curl", "npm", "node", "git", "cd", "ls", "mkdir", "export", "echo", "if", "then", "fi", "for", "do", "done", "cat", "grep", "python3"]),
  curl: new Set(["curl", "GET", "POST", "PUT", "DELETE", "PATCH", "export"]),
  sql: new Set(["SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "JOIN", "ON", "AND", "OR", "ORDER", "BY", "LIMIT", "AS", "NULL", "select", "from", "where", "insert", "update", "delete", "create", "table", "join", "on", "and", "or", "order", "by", "limit", "as"])
};

function tokenizeGeneralCode(rawLine, lang) {
  const escapedLine = rawLine;
  const keywords = KEYWORD_SETS[lang] || KEYWORD_SETS.javascript;
  // Single-pass tokenizer avoids corrupting injected HTML attributes.
  const commentRe = lang === "python" || lang === "bash" || lang === "curl" || lang === "ruby"
    ? "(#.*$)"
    : "(//.*$|/\\*.*?\\*/)";
  const tokenPattern = new RegExp(
    [
      commentRe,
      "(\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*'|`(?:\\\\.|[^`\\\\])*`)",
      "(@[a-zA-Z_][a-zA-Z0-9_.]*)",
      "(\\bhttps?://[^\\s'\"`]+)",
      "(\\b\\d+(?:\\.\\d+)?\\b)",
      "(\\b[A-Za-z_][A-Za-z0-9_]*\\b)"
    ].join("|"),
    "g"
  );

  let out = "";
  let cursor = 0;
  let match;
  while ((match = tokenPattern.exec(escapedLine)) !== null) {
    if (match.index > cursor) {
      out += escapeHtml(escapedLine.slice(cursor, match.index));
    }
    const [full, comment, str, decorator, url, num, ident] = match;
    if (comment) out += `<span class="tok-com">${escapeHtml(comment)}</span>`;
    else if (str) {
      if (lang === "json" && /^\s*:\s*/.test(escapedLine.slice(tokenPattern.lastIndex))) {
        out += `<span class="tok-key">${escapeHtml(str)}</span>`;
      } else {
        out += `<span class="tok-str">${escapeHtml(str)}</span>`;
      }
    } else if (decorator) out += `<span class="tok-dec">${escapeHtml(decorator)}</span>`;
    else if (url) out += `<span class="tok-url">${escapeHtml(url)}</span>`;
    else if (num) out += `<span class="tok-num">${escapeHtml(num)}</span>`;
    else if (ident) {
      if (keywords.has(ident) || (lang === "json" && (ident === "true" || ident === "false" || ident === "null"))) {
        out += `<span class="tok-kw">${escapeHtml(ident)}</span>`;
      } else if (escapedLine[tokenPattern.lastIndex] === "(") {
        out += `<span class="tok-fn">${escapeHtml(ident)}</span>`;
      } else {
        out += escapeHtml(ident);
      }
    } else {
      out += escapeHtml(full);
    }
    cursor = tokenPattern.lastIndex;
  }
  if (cursor < escapedLine.length) {
    out += escapeHtml(escapedLine.slice(cursor));
  }
  return out || "&nbsp;";
}

export function highlightCodeLine(line, rawLanguage = "text") {
  const text = String(line ?? "");
  const lang = normalizeCodeLanguage(rawLanguage, "");
  let diff = "none";
  let body = text;
  if (/^\+\s?/.test(text) && !/^\+\+\+/.test(text)) {
    diff = "add";
    body = text.slice(1);
  } else if (/^-\s?/.test(text) && !/^---/.test(text)) {
    diff = "del";
    body = text.slice(1);
  }
  if (lang === "html") {
    const html = body.replace(/(<!--.*?-->|<\/?[a-zA-Z0-9-]+|\s[a-zA-Z:-]+(?==)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/?>)/g, (tok) => {
      if (tok.startsWith("<!--")) return `<span class="tok-com">${escapeHtml(tok)}</span>`;
      if (tok.startsWith("<")) return `<span class="tok-tag">${escapeHtml(tok)}</span>`;
      if (tok.startsWith('"') || tok.startsWith("'")) return `<span class="tok-str">${escapeHtml(tok)}</span>`;
      if (tok === ">" || tok === "/>") return `<span class="tok-tag">${escapeHtml(tok)}</span>`;
      return `<span class="tok-key">${escapeHtml(tok)}</span>`;
    });
    return { diff, html: html || "&nbsp;", marker: diff === "add" ? "+" : diff === "del" ? "-" : "" };
  }
  if (lang === "css") {
    const css = body.replace(/(\/\*.*?\*\/|@[a-zA-Z-]+|#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|dvh|%|s|ms|deg)?\b|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g, (tok) => {
      if (tok.startsWith("/*")) return `<span class="tok-com">${escapeHtml(tok)}</span>`;
      if (tok.startsWith("@")) return `<span class="tok-dec">${escapeHtml(tok)}</span>`;
      if (tok.startsWith("#") || /^\d/.test(tok)) return `<span class="tok-num">${escapeHtml(tok)}</span>`;
      if (tok.startsWith('"') || tok.startsWith("'")) return `<span class="tok-str">${escapeHtml(tok)}</span>`;
      return escapeHtml(tok);
    });
    return { diff, html: css || "&nbsp;", marker: diff === "add" ? "+" : diff === "del" ? "-" : "" };
  }
  if (lang === "text" || lang === "markdown") {
    return { diff, html: escapeHtml(body) || "&nbsp;", marker: diff === "add" ? "+" : diff === "del" ? "-" : "" };
  }
  return {
    diff,
    html: tokenizeGeneralCode(body, lang),
    marker: diff === "add" ? "+" : diff === "del" ? "-" : ""
  };
}

export function buildHighlightedCodeModel(code, rawLanguage = "text") {
  const lang = normalizeCodeLanguage(rawLanguage, "");
  const rawLines = String(code ?? "").replace(/\r\n/g, "\n").split("\n");
  let hasDiff = false;
  const lines = rawLines.map((line, idx) => {
    const highlighted = highlightCodeLine(line, lang);
    if (highlighted.diff !== "none") hasDiff = true;
    return {
      num: idx + 1,
      diff: highlighted.diff,
      marker: highlighted.marker,
      html: highlighted.html
    };
  });
  return {
    language: lang,
    lines,
    lineCount: lines.length,
    hasDiff,
    isTerminal: lang === "bash" || lang === "curl"
  };
}

// ============================================================================
// STRUCTURED END-OF-CHAT-CARD RESPONSE ORDERING
// 1. Replying response
// 2. Summary / Conclusion
// 3. Rest (Research, Code, PPT/Docs, Images, Suggestions, Weather)
// ============================================================================

const SUMMARY_HEADING_RE = /^(?:#{1,4}\s*|\*\*)?(summary|conclusion|key takeaways|takeaways|tl;?dr|wrap[\s-]?up)(?:\*\*)?\s*:?\s*$/i;
const RESEARCH_HEADING_RE = /^(?:#{1,4}\s*|\*\*)?(research(?:\s*&\s*.*)?|sources|references|outlook|findings|details)(?:\*\*)?\s*:?\s*$/i;
const SUGGESTIONS_HEADING_RE = /^(?:#{1,4}\s*|\*\*)?(next steps|suggestions|recommended actions|try next|actions)(?:\*\*)?\s*:?\s*$/i;

export function structureFlowTurnSections(rawText) {
  const source = String(rawText || "").trim();
  if (!source) return { reply: "", summary: "", extras: [] };

  const lines = source.split(/\r?\n/);
  const replyLines = [];
  const summaryLines = [];
  const researchLines = [];
  const suggestionLines = [];

  let bucket = "reply";
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (SUMMARY_HEADING_RE.test(line)) {
      bucket = "summary";
      continue;
    }
    if (RESEARCH_HEADING_RE.test(line)) {
      bucket = "research";
      continue;
    }
    if (SUGGESTIONS_HEADING_RE.test(line)) {
      bucket = "suggestions";
      continue;
    }
    if (bucket === "summary") summaryLines.push(rawLine);
    else if (bucket === "research") researchLines.push(rawLine);
    else if (bucket === "suggestions") suggestionLines.push(rawLine);
    else replyLines.push(rawLine);
  }

  const extras = [];
  const researchText = researchLines.join("\n").trim();
  const suggestionText = suggestionLines.join("\n").trim();
  if (researchText) extras.push({ kind: "research", title: "Research & Sources", text: researchText });
  if (suggestionText) extras.push({ kind: "suggestions", title: "Suggested Next Steps", text: suggestionText });

  return {
    reply: replyLines.join("\n").trim(),
    summary: summaryLines.join("\n").trim(),
    extras
  };
}
