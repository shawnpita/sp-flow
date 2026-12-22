import test from "node:test";
import assert from "node:assert/strict";
import {
  buildHighlightedCodeModel,
  buildWeatherSummaryText,
  describeWmoCode,
  detectWeatherIntent,
  formatTemperature,
  formatWindValue,
  inferFilename,
  normalizeOpenMeteoPayload,
  safeHttpUrl,
  structureFlowTurnSections,
  weatherIconSvg,
  windDirectionArrow
} from "../js/studios/core/flow-widgets.js";

test("detectWeatherIntent extracts cities for weather queries and skips code widget prompts", () => {
  assert.deepEqual(detectWeatherIntent("What's the weather in Amsterdam?"), { isWeather: true, query: "Amsterdam" });
  assert.deepEqual(detectWeatherIntent("forecast for Tokyo tomorrow"), { isWeather: true, query: "Tokyo" });
  assert.deepEqual(detectWeatherIntent("Will it rain in London today"), { isWeather: true, query: "London" });
  assert.deepEqual(detectWeatherIntent("weather"), { isWeather: true, query: "" });
  assert.equal(detectWeatherIntent("Build a weather widget UI in React").isWeather, false);
  assert.equal(detectWeatherIntent("Explain recursion in JavaScript").isWeather, false);
});

test("weather formatting helpers convert units, wind direction arrows, and WMO codes accurately", () => {
  assert.equal(formatTemperature(24, "C"), "24°");
  assert.equal(formatTemperature(0, "F"), "32°");
  assert.deepEqual(formatWindValue(16, "C"), { value: "16", unitLabel: "km/h" });
  assert.deepEqual(formatWindValue(16, "F"), { value: "10", unitLabel: "mph" });
  assert.equal(windDirectionArrow(225).arrow, "↗");
  assert.equal(describeWmoCode(0, 1).iconKey, "sun");
  assert.equal(describeWmoCode(95, 1).iconKey, "storm");
  assert.match(weatherIconSvg("partly-cloudy", "color", 24), /<svg/);
  assert.equal(safeHttpUrl("javascript:alert(1)"), "");
  assert.equal(safeHttpUrl("https://open-meteo.com/en/docs"), "https://open-meteo.com/en/docs");
});

test("normalizeOpenMeteoPayload and buildWeatherSummaryText produce attributed research data", () => {
  const payload = normalizeOpenMeteoPayload(
    { name: "Amsterdam", country: "Netherlands", latitude: 52.37, longitude: 4.89 },
    {
      timezone: "Europe/Amsterdam",
      current: {
        time: "2026-07-01T12:00",
        temperature_2m: 23.6,
        apparent_temperature: 24.1,
        relative_humidity_2m: 58,
        wind_speed_10m: 14,
        wind_direction_10m: 225,
        precipitation: 0,
        is_day: 1,
        weather_code: 2
      },
      hourly: {
        time: ["2026-07-01T12:00", "2026-07-01T14:00", "2026-07-01T16:00"],
        temperature_2m: [20, 22, 24],
        relative_humidity_2m: [60, 58, 55],
        precipitation_probability: [10, 5, 0],
        weather_code: [0, 0, 2],
        wind_speed_10m: [12, 14, 15],
        wind_direction_10m: [225, 225, 210],
        is_day: [1, 1, 1]
      },
      daily: {
        time: ["2026-07-01", "2026-07-02"],
        weather_code: [2, 61],
        temperature_2m_max: [27, 22],
        temperature_2m_min: [15, 13],
        uv_index_max: [6.5, 3.2],
        precipitation_sum: [0, 4.1],
        precipitation_probability_max: [10, 75],
        wind_speed_10m_max: [18, 22],
        wind_direction_10m_dominant: [225, 270]
      }
    }
  );

  assert.equal(payload.location.name, "Amsterdam");
  assert.equal(payload.hourly.length, 3);
  assert.equal(payload.daily.length, 2);
  assert.equal(payload.sources[0].domain, "open-meteo.com");
  const summary = buildWeatherSummaryText(payload, "C");
  assert.match(summary, /Amsterdam/);
  assert.match(summary, /### Summary/);
  assert.match(summary, /open-meteo\.com/);
});

test("buildHighlightedCodeModel safely escapes HTML and flags diff lines", () => {
  const model = buildHighlightedCodeModel(
    "from flask import Flask\n- def old_fn():\n+ def new_fn():\n  return '<script>alert(1)</script>'",
    "python"
  );
  assert.equal(model.language, "python");
  assert.equal(model.hasDiff, true);
  assert.equal(model.lineCount, 4);
  assert.equal(model.lines[1].diff, "del");
  assert.equal(model.lines[2].diff, "add");
  assert.match(model.lines[0].html, /tok-kw/);
  assert.doesNotMatch(model.lines[3].html, /<script>/);
  assert.match(model.lines[3].html, /&lt;script&gt;/);
  assert.equal(inferFilename({ language: "py" }, 0), "main.py");
});

test("structureFlowTurnSections enforces reply -> summary -> rest ordering", () => {
  const parsed = structureFlowTurnSections([
    "Here is the live answer about the studio setup.",
    "",
    "### Research",
    "- Source A verified.",
    "",
    "### Summary",
    "Everything is ready to publish.",
    "",
    "### Next Steps",
    "- Open Audio Remix Studio."
  ].join("\n"));

  assert.equal(parsed.reply, "Here is the live answer about the studio setup.");
  assert.equal(parsed.summary, "Everything is ready to publish.");
  assert.equal(parsed.extras.length, 2);
  assert.equal(parsed.extras[0].kind, "research");
  assert.equal(parsed.extras[1].kind, "suggestions");
});
