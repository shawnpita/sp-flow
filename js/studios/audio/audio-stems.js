// Legacy lightweight Mid/Side + crossover approximation for local previews/tests. Audio Remix Studio uses hosted Demucs for real source separation.

export const STEM_KEYS = ["mainVoice", "backingVoice", "guitarKeys", "bass", "drums", "piano"];

export const STEM_META = {
  mainVoice: { id: "mainVoice", label: "Main Voice", short: "Lead", icon: "fa-solid fa-microphone", color: "#fb7185" },
  backingVoice: { id: "backingVoice", label: "Backing Voice", short: "Sub/Vox", icon: "fa-solid fa-users", color: "#c084fc" },
  guitarKeys: { id: "guitarKeys", label: "Guitar & Keys", short: "Harmonic", icon: "fa-solid fa-guitar", color: "#38bdf8" },
  bass: { id: "bass", label: "Bass", short: "Low End", icon: "fa-solid fa-waveform-lines", color: "#f59e0b" },
  drums: { id: "drums", label: "Drums", short: "Rhythm", icon: "fa-solid fa-drum", color: "#10b981" },
  piano: { id: "piano", label: "Piano", short: "Piano", icon: "fa-solid fa-keyboard", color: "#a3a3a3" },
};

export function createDefaultStemMask(enabled = true) {
  return {
    mainVoice: enabled,
    backingVoice: enabled,
    guitarKeys: enabled,
    bass: enabled,
    drums: enabled,
    piano: enabled,
  };
}

export function allStemsEnabled(mask = {}, availableKeys = STEM_KEYS) {
  return availableKeys.every((k) => mask[k] !== false);
}

export function activeStemCount(mask = {}, availableKeys = STEM_KEYS) {
  return availableKeys.filter((k) => mask[k] !== false).length;
}

// Flat-passband 4th-order Butterworth Biquad crossover (two cascaded 2nd-order biquads).
function runBiquad(input, type, cutoffHz, sampleRate) {
  const sr = Math.max(8000, sampleRate);
  const fc = Math.max(20, Math.min(sr * 0.44, cutoffHz));
  const w0 = (2 * Math.PI * fc) / sr;
  const cos = Math.cos(w0), sin = Math.sin(w0);
  const alpha = sin / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = ((type === "low" ? 1 - cos : 1 + cos) / 2) / a0;
  const b1 = (type === "low" ? 1 - cos : -(1 + cos)) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;

  const n = input.length;
  const out = new Float32Array(n);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < n; i++) {
    const x = input[i];
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    out[i] = y;
  }
  return out;
}

function lowpassChannel(input, cutoffHz, sampleRate) {
  return runBiquad(runBiquad(input, "low", cutoffHz, sampleRate), "low", cutoffHz, sampleRate);
}

function highpassChannel(input, cutoffHz, sampleRate) {
  return runBiquad(runBiquad(input, "high", cutoffHz, sampleRate), "high", cutoffHz, sampleRate);
}

function bandpassChannel(input, lowHz, highHz, sampleRate) {
  return lowpassChannel(highpassChannel(input, lowHz, sampleRate), highHz, sampleRate);
}

/**
 * Separates stereo or mono Float32Array channels into 5 controllable stereo stem buffers:
 * - mainVoice: center-locked vocal fundamental & formants (260Hz - 3.9kHz)
 * - backingVoice: stereo side harmonies & ambient chorus layers
 * - guitarKeys: tonal mid-high instrumentation outside center vocal focus & drum transients
 * - bass: mono-tightened sub & bass warmth (<= 220Hz minus transient kick)
 * - drums: transient percussive attacks (kick punch 55-180Hz + snare/hats snap > 4.2kHz)
 */
export function separateStems(channels, sampleRate = 44100) {
  const L = channels[0];
  const R = channels[1] || channels[0];
  const n = L.length;

  const bassL = lowpassChannel(L, 215, sampleRate);
  const bassR = lowpassChannel(R, 215, sampleRate);

  const airL = highpassChannel(L, 4600, sampleRate);
  const airR = highpassChannel(R, 4600, sampleRate);

  // Mid & Side decomposition on the full signal
  const mid = new Float32Array(n);
  const side = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    mid[i] = 0.5 * (L[i] + R[i]);
    side[i] = 0.5 * (L[i] - R[i]);
  }

  const midVocalBand = bandpassChannel(mid, 250, 3900, sampleRate);
  const sideVocalBand = bandpassChannel(side, 220, 6200, sampleRate);
  const kickBand = bandpassChannel(mid, 52, 175, sampleRate);
  const midHarmonic = bandpassChannel(mid, 215, 4800, sampleRate);

  // Fast/slow onset envelope to isolate percussive drum transients
  const fastAlpha = 1 - Math.exp(-1 / Math.max(1, sampleRate * 0.004));
  const slowAlpha = 1 - Math.exp(-1 / Math.max(1, sampleRate * 0.075));
  let envFast = 0, envSlow = 0;

  const mainL = new Float32Array(n), mainR = new Float32Array(n);
  const backL = new Float32Array(n), backR = new Float32Array(n);
  const gtrL = new Float32Array(n), gtrR = new Float32Array(n);
  const subL = new Float32Array(n), subR = new Float32Array(n);
  const drmL = new Float32Array(n), drmR = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const absM = Math.abs(mid[i]);
    envFast += fastAlpha * (absM - envFast);
    envSlow += slowAlpha * (absM - envSlow);
    const transient = envFast > envSlow * 1.38 ? Math.min(1, (envFast - envSlow * 1.2) * 5.5) : 0;

    // Drums: crisp top + transient kick punch
    const dL = airL[i] * (0.55 + 0.45 * transient) + kickBand[i] * transient * 0.92;
    const dR = airR[i] * (0.55 + 0.45 * transient) + kickBand[i] * transient * 0.92;
    drmL[i] = dL;
    drmR[i] = dR;

    // Bass: warm low-end minus pure transient snap, centered gently
    const bMono = 0.5 * (bassL[i] + bassR[i]) - kickBand[i] * transient * 0.65;
    subL[i] = bMono * 0.85 + bassL[i] * 0.15;
    subR[i] = bMono * 0.85 + bassR[i] * 0.15;

    // Main Voice: center focus vocal band attenuated when heavy side dominance or percussive hit
    const sideRatio = Math.min(1, Math.abs(sideVocalBand[i]) / (Math.abs(midVocalBand[i]) + 1e-4));
    const centerWeight = Math.max(0.15, 1 - sideRatio * 0.55) * (1 - transient * 0.42);
    const mv = midVocalBand[i] * centerWeight;
    mainL[i] = mv;
    mainR[i] = mv;

    // Backing / Sub Voice: stereo side voices + subtle upper harmonic shimmer
    const bvL = sideVocalBand[i] * 0.92 + airL[i] * 0.22 * (1 - transient);
    const bvR = -sideVocalBand[i] * 0.92 + airR[i] * 0.22 * (1 - transient);
    backL[i] = bvL;
    backR[i] = bvR;

    // Guitar & Keys: harmonic chords/guitars left after main voice & drums are extracted
    const remM = midHarmonic[i] - mv * 0.88;
    const gSide = (L[i] - bassL[i] - dL - (R[i] - bassR[i] - dR)) * 0.38;
    gtrL[i] = remM + gSide;
    gtrR[i] = remM - gSide;
  }

  return {
    mainVoice: [mainL, mainR],
    backingVoice: [backL, backR],
    guitarKeys: [gtrL, gtrR],
    bass: [subL, subR],
    drums: [drmL, drmR],
  };
}

/**
 * Reconstructs stereo channels for a track/clip given its active stem selection mask.
 * When all stems are enabled, returns original channels directly for zero coloration loss.
 */
export function mixSelectedStems(originalChannels, stemMap, enabledMask) {
  if (!enabledMask || allStemsEnabled(enabledMask, Object.keys(stemMap || {}).filter((key) => STEM_KEYS.includes(key)))) {
    return originalChannels;
  }
  const active = STEM_KEYS.filter((k) => enabledMask[k] !== false);
  const n = originalChannels[0].length;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  if (!active.length || !stemMap) return [L, R];

  for (const key of active) {
    const pair = stemMap[key];
    if (!pair) continue;
    const sL = pair[0], sR = pair[1] || pair[0];
    for (let i = 0; i < n; i++) {
      L[i] += sL[i];
      R[i] += sR[i];
    }
  }
  return [L, R];
}
