import test from "node:test";
import assert from "node:assert/strict";
import {
  valueToKnobAngle,
  applyKnobDragDelta,
  dbToMeterPercent,
  peakToVuAngle,
  buildEqCurvePoints,
  buildAnalyzerBars,
  buildCompressorCurvePath,
  buildSpaceDecayPath,
  formatPanReadout,
  formatGainDb,
} from "../js/studios/audio/audio-studio-controls.js";

test("valueToKnobAngle maps normalized bounds cleanly to -135..+135 deg", () => {
  assert.equal(valueToKnobAngle(0, 0, 1), -135);
  assert.equal(valueToKnobAngle(0.5, 0, 1), 0);
  assert.equal(valueToKnobAngle(1, 0, 1), 135);
  assert.equal(valueToKnobAngle(5, 0, 1), 135);
  assert.equal(valueToKnobAngle(-2, 0, 1), -135);
});

test("applyKnobDragDelta responds to upward drag and respects step & clamping", () => {
  const raised = applyKnobDragDelta(0.5, -75, { min: 0, max: 1, step: 0.05, sensitivity: 150 });
  assert.equal(raised, 1);
  const lowered = applyKnobDragDelta(0.5, 30, { min: 0, max: 1, step: 0.05, sensitivity: 150 });
  assert.equal(lowered, 0.3);
  const clamped = applyKnobDragDelta(0.1, 200, { min: 0, max: 1, step: 0.05, sensitivity: 150 });
  assert.equal(clamped, 0);
});

test("dbToMeterPercent and peakToVuAngle behave monotonically across studio range", () => {
  assert.equal(dbToMeterPercent(-90), 0);
  assert.equal(dbToMeterPercent(-30), 50);
  assert.equal(dbToMeterPercent(0), 100);
  assert.ok(peakToVuAngle(0) < peakToVuAngle(0.25));
  assert.ok(peakToVuAngle(0.25) < peakToVuAngle(0.9));
  assert.ok(peakToVuAngle(0.9) <= 42);
});

test("buildEqCurvePoints returns valid SVG paths and honors bypass state", () => {
  const club = buildEqCurvePoints("club", { width: 320, height: 104, compAmount: 0.7, reverbAmount: 0.4 });
  assert.equal(club.nodes.length, 5);
  assert.match(club.linePath, /^M /);
  assert.match(club.areaPath, /Z$/);

  const bypassed = buildEqCurvePoints("club", { width: 320, height: 104, eqBypassed: true });
  assert.ok(bypassed.nodes.every((n) => n.db === 0));
});

test("buildAnalyzerBars, compressor curve, and space decay generate bounded geometry", () => {
  const bars = buildAnalyzerBars(32, { eqPreset: "warm", compAmount: 0.6, reverbAmount: 0.3 });
  assert.equal(bars.length, 32);
  assert.ok(bars.every((v) => v >= 0.04 && v <= 1));

  const peaksBars = buildAnalyzerBars(16, { peaks: [0.1, 0.8, 0.4, 0.9] });
  assert.equal(peaksBars.length, 16);
  assert.ok(peaksBars[Math.floor(0.8 * 16)] > peaksBars[0]);

  const comp = buildCompressorCurvePath(0.6);
  assert.match(comp.path, /^M /);
  assert.match(comp.ratioLabel, /:1$/);

  const compOff = buildCompressorCurvePath(0.6, { bypassed: true });
  assert.equal(compOff.ratioLabel, "1:1");

  const space = buildSpaceDecayPath(0.5);
  assert.match(space.linePath, /^M /);
  assert.match(space.decayLabel, /s$/);
});

test("formatPanReadout and formatGainDb produce readable console values", () => {
  assert.equal(formatPanReadout(0), "C");
  assert.equal(formatPanReadout(-0.5), "50L");
  assert.equal(formatPanReadout(0.75), "75R");
  assert.equal(formatGainDb(0), "−∞ dB");
  assert.equal(formatGainDb(1), "+0.0 dB");
});
