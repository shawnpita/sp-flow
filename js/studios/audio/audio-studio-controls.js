// Pure mathematical helpers for Audio Remix Studio hardware controls & OLED displays.
// Kept DOM-free so they can be verified directly via Node's built-in test runner.

export const KNOB_MIN_DEG = -135;
export const KNOB_MAX_DEG = 135;

export const EQ_PRESET_CURVES = {
  flat: {
    label: "Flat Studio",
    code: "REF",
    bands: [0, 0, 0, 0, 0], // Low, Lo-Mid, Mid, Presence, Air (dB)
    accent: "#38bdf8",
    note: "Transparent reference response",
  },
  warm: {
    label: "Warm Analog Punch",
    code: "TUBE",
    bands: [4.2, 2.6, 0.4, -0.8, -1.6],
    accent: "#f97316",
    note: "Silky tape warmth & rounded highs",
  },
  air: {
    label: "Vocal Air & Presence",
    code: "AIR",
    bands: [-1.8, -0.6, 1.4, 3.6, 4.8],
    accent: "#22d3ee",
    note: "Forward lead clarity & open top end",
  },
  club: {
    label: "Club Sub & Air",
    code: "SUB",
    bands: [6.0, 1.8, -1.8, 1.6, 4.4],
    accent: "#a855f7",
    note: "Tight sub weight & crisp transient lift",
  },
};

export function clamp(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

export function normalizeControlValue(value, min, max) {
  const lo = Number(min);
  const hi = Number(max);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return 0;
  return clamp((Number(value) - lo) / (hi - lo), 0, 1);
}

export function valueToKnobAngle(value, min, max) {
  const norm = normalizeControlValue(value, min, max);
  return KNOB_MIN_DEG + norm * (KNOB_MAX_DEG - KNOB_MIN_DEG);
}

export function valueToKnobArcFraction(value, min, max) {
  return normalizeControlValue(value, min, max);
}

export function applyKnobDragDelta(startValue, deltaY, { min = 0, max = 1, step = 0.05, sensitivity = 150 } = {}) {
  const lo = Number(min);
  const hi = Number(max);
  const span = Math.max(1e-6, hi - lo);
  const raw = Number(startValue) + (-Number(deltaY) / Math.max(40, sensitivity)) * span;
  const clamped = clamp(raw, lo, hi);
  if (!step || step <= 0) return clamped;
  const snapped = Math.round((clamped - lo) / step) * step + lo;
  return Number(clamp(snapped, lo, hi).toFixed(4));
}

export function dbToMeterPercent(db, { minDb = -60, maxDb = 0 } = {}) {
  const val = Number(db);
  if (!Number.isFinite(val) || val <= minDb) return 0;
  if (val >= maxDb) return 100;
  return Math.round(((val - minDb) / (maxDb - minDb)) * 100);
}

export function peakToVuAngle(peakLinear) {
  const p = clamp(peakLinear, 0, 1.35);
  // Map 0..1.35 to -48deg..+42deg needle sweep
  const db = p > 0.0001 ? 20 * Math.log10(p) : -48;
  const norm = clamp((db + 36) / 39, 0, 1);
  return Number((-48 + norm * 90).toFixed(1));
}

export function getEqPresetMeta(presetKey) {
  return EQ_PRESET_CURVES[presetKey] || EQ_PRESET_CURVES.flat;
}

/**
 * Generates an SVG path string & node coordinates for a 5-band parametric EQ display.
 * All coordinates live inside a fixed `width x height` viewBox.
 */
export function buildEqCurvePoints(presetKey = "flat", {
  width = 320,
  height = 104,
  compAmount = 0.5,
  reverbAmount = 0.2,
  eqBypassed = false,
} = {}) {
  const meta = getEqPresetMeta(presetKey);
  const padX = 18;
  const padY = 16;
  const midY = height / 2;
  const usableW = Math.max(10, width - padX * 2);
  const usableH = Math.max(10, height - padY * 2);
  const maxDb = 8;

  const bands = eqBypassed ? [0, 0, 0, 0, 0] : meta.bands;
  const labels = ["60Hz", "250Hz", "1kHz", "4kHz", "12kHz"];
  const nodes = bands.map((db, idx) => {
    const x = padX + (usableW * idx) / Math.max(1, bands.length - 1);
    const compLift = eqBypassed ? 0 : (Number(compAmount) - 0.5) * 1.4;
    const airLift = eqBypassed ? 0 : idx === bands.length - 1 ? Number(reverbAmount) * 1.5 : 0;
    const effectiveDb = clamp(db + compLift * (idx === 1 || idx === 3 ? 0.5 : 0.15) + airLift, -maxDb, maxDb);
    const y = midY - (effectiveDb / maxDb) * (usableH * 0.44);
    return {
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      db: Number(effectiveDb.toFixed(1)),
      label: labels[idx],
    };
  });

  // Smooth Catmull-Rom-style cubic Bezier curve through nodes
  const points = [{ x: 0, y: midY }, ...nodes, { x: width, y: midY }];
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clamp(p1.y + (p2.y - p0.y) / 6, 4, height - 4);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clamp(p2.y - (p3.y - p1.y) / 6, 4, height - 4);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  const areaPath = `${d} L ${width} ${height} L 0 ${height} Z`;
  return { linePath: d, areaPath, nodes, accent: meta.accent, meta };
}

/**
 * Generates smooth secondary spectrum silhouette curve for OLED analyzer display
 * from real track peaks or subtle idle harmonic baseline when no tracks loaded.
 */
export function buildAnalyzerBars(count = 48, {
  peaks = null,
  eqPreset = "flat",
  compAmount = 0.5,
  reverbAmount = 0.2,
  phase = 0,
  eqBypassed = false,
} = {}) {
  const meta = getEqPresetMeta(eqPreset);
  const safeCount = Math.max(8, Math.min(96, Math.round(count)));
  const hasPeaks = Array.isArray(peaks) && peaks.length > 0;
  const out = [];
  for (let i = 0; i < safeCount; i++) {
    const t = i / (safeCount - 1);
    const bandPos = t * (meta.bands.length - 1);
    const bi = Math.min(meta.bands.length - 2, Math.floor(bandPos));
    const frac = bandPos - bi;
    const eqDb = eqBypassed ? 0 : meta.bands[bi] * (1 - frac) + meta.bands[bi + 1] * frac;
    const eqGain = clamp(1 + eqDb / 18, 0.55, 1.45);

    let energy;
    if (hasPeaks) {
      const pi = Math.min(peaks.length - 1, Math.floor(t * peaks.length));
      energy = clamp(Number(peaks[pi]) || 0, 0.04, 1);
    } else {
      // Gentle deterministic reference contour (low idle signal, never fake playback)
      const bell1 = Math.exp(-Math.pow((t - 0.24) / 0.16, 2)) * 0.42;
      const bell2 = Math.exp(-Math.pow((t - 0.54) / 0.22, 2)) * 0.34;
      const bell3 = Math.exp(-Math.pow((t - 0.84) / 0.14, 2)) * 0.26 * (0.65 + reverbAmount * 0.6);
      const ripple = 0.06 * Math.sin(t * 22 + phase);
      energy = clamp(0.08 + bell1 + bell2 + bell3 + ripple, 0.05, 0.92);
    }

    const compShape = 1 - compAmount * 0.18 + (energy < 0.35 ? compAmount * 0.12 : 0);
    out.push(Number(clamp(energy * eqGain * compShape, 0.04, 1).toFixed(3)));
  }
  return out;
}

/**
 * Generates an SVG transfer curve path for the Dynamics / Compressor OLED scope.
 */
export function buildCompressorCurvePath(compAmount = 0.5, { width = 128, height = 56, bypassed = false } = {}) {
  const amt = bypassed ? 0 : clamp(compAmount, 0, 1);
  const pad = 6;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const threshX = pad + w * (0.72 - amt * 0.38);
  const threshY = height - pad - h * (0.72 - amt * 0.38);
  const ratio = 1 + amt * 9;
  const remainX = width - pad - threshX;
  const outGainY = threshY - remainX / ratio;
  const makeupShift = amt * 6;
  const endY = clamp(outGainY - makeupShift, pad, height - pad);
  const startY = height - pad;
  return {
    path: `M ${pad} ${startY.toFixed(1)} L ${threshX.toFixed(1)} ${threshY.toFixed(1)} L ${(width - pad).toFixed(1)} ${endY.toFixed(1)}`,
    kneeX: Number(threshX.toFixed(1)),
    kneeY: Number(threshY.toFixed(1)),
    ratioLabel: bypassed ? "1:1" : `${ratio.toFixed(1)}:1`,
    threshLabel: bypassed ? "0 dB" : `${(-6 - amt * 24).toFixed(0)} dB`,
  };
}

/**
 * Generates decay tail points for the Space / Reverb OLED scope.
 */
export function buildSpaceDecayPath(reverbAmount = 0.2, { width = 128, height = 56, bypassed = false } = {}) {
  const amt = bypassed ? 0 : clamp(reverbAmount, 0, 1);
  const pad = 6;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const steps = 16;
  let line = "";
  const decayRate = Math.max(0.8, 5.2 - amt * 3.8);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = pad + t * w;
    const amp = amt <= 0.01 ? 0.04 : Math.exp(-decayRate * t) * (0.35 + amt * 0.62);
    const y = height - pad - amp * h;
    line += (i === 0 ? "M " : " L ") + `${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  const area = `${line} L ${(width - pad).toFixed(1)} ${(height - pad).toFixed(1)} L ${pad} ${(height - pad).toFixed(1)} Z`;
  const decaySec = bypassed || amt <= 0.01 ? "0.0s" : `${(0.3 + amt * 3.9).toFixed(1)}s`;
  return { linePath: line, areaPath: area, decayLabel: decaySec };
}

export function formatPanReadout(pan) {
  const v = clamp(pan, -1, 1);
  if (Math.abs(v) < 0.03) return "C";
  const pct = Math.round(Math.abs(v) * 100);
  return v < 0 ? `${pct}L` : `${pct}R`;
}

export function formatGainDb(gainLinear) {
  const g = Number(gainLinear);
  if (!Number.isFinite(g) || g <= 0.001) return "−∞ dB";
  const db = 20 * Math.log10(g);
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)} dB`;
}
