# SP-Flow Audio Engine — Phase 1 Benchmark Report

**Environment & Execution Capabilities**
- **Browser**: `HeadlessChrome/155.0.8059.12` (Linux x86_64)
- **Hardware Concurrency**: `4`
- **Cross-Origin Isolated (`crossOriginIsolated`)**: `false` -> WASM threads gated to `1` (`ort.env.wasm.simd = true`)
- **WebGPU Adapter**: `navigator.gpu` present, no active GPU compute adapter in headless SwiftShader -> fell back cleanly to `wasm`
- **Test Material**: Rights-free synthetic 4-component stereo mixtures at 44.1 kHz (`5s` = 3,528,044 B source WAV; `15s` = 10,584,044 B / 2 overlapping SCNet chunks). No copyrighted commercial audio was committed or used.

---

## 1. Local SCNet (`scnet`, version `scnet_base_onnx_v1`) — Actual Browser Worker Measurements

| Scenario | Source Duration | Model Cached | Session Reused | Model Init (ms) | STFT (ms) | Inference (ms) | ISTFT (ms) | Total Worker/Pipeline (ms) | Total RTF (`total / dur`) | Inference RTF (`infer / dur`) | Execution Provider |
|---|---:|:---:|:---:|---:|---:|---:|---:|---:|---:|---:|---|
| 5s Cold (uncached download + Cache API store) | 5.000 s | `false` | `false` | 15,270 | 1,120 | 47,571 | 2,994 | 67,163 | `13.4326` | `9.5142` | `wasm` (1 thread) |
| 5s Warm (reloaded worker from Cache API `sp-scnet-model-v1`) | 5.000 s | `true` | `false` | 6,801 | 949 | 46,795 | 3,113 | 58,034 | `11.6068` | `9.3590` | `wasm` (1 thread) |
| 5s Warm (in-memory worker session reused) | 5.000 s | `true` | `true` | 0 | 544 | 42,797 | 2,578 | 46,109 | `9.2218` | `8.5594` | `wasm` (1 thread) |
| 15s Warm (2 overlapping chunks, in-memory session reused) | 15.000 s | `true` | `true` | 0 | — | 87,593 | — | 139,805 | `9.3203` | `5.8395` | `wasm` (1 thread) |

**Standalone 4-Stem WAV Encoding (`encodeWav` in Node v22)**
- `5s` (4 stereo 16-bit WAV stems, 3,528,176 B total): `29 ms`
- `15s` (4 stereo 16-bit WAV stems, 10,584,176 B total): `75 ms`
- `30s` (4 stereo 16-bit WAV stems, 21,168,176 B total): `156 ms`

**Worker Cancellation Verification (`AbortController`)**
- Aborted an in-flight SCNet job at `300 ms`: worker rejected cleanly with `AbortError`, preserved the cached model session, and executed the subsequent 15s multi-chunk separation cleanly.

**Objective Quality Metrics on Synthetic Multi-Stem Mixtures (`computeSeparationMetricsDb`)**
- Note: SCNet is trained on real musical vocals/drums/bass/other spectra rather than pure synthetic sine/pulse tones, so synthetic sine/impulse tones measure frequency-band separation behavior rather than perceptual music quality.
- **15s Synthetic Mixture (`44.1 kHz`)**:
  - `bass` (82.41 Hz fundamental): `SDR = 8.87 dB`, `SI-SDR = 8.85 dB`
  - `other` (329.63 Hz + 659.25 Hz): `SDR = 0.10 dB`, `SI-SDR = -3.70 dB`
  - `vocals` (523.25 Hz modulated sine — classified primarily into tonal/other by SCNet): `SDR = -0.01 dB`, `SI-SDR = -21.38 dB`
  - `drums` (140 Hz synthetic decay burst): `SDR = 0.03 dB`, `SI-SDR = -21.07 dB`
- **5s Synthetic Mixture (`44.1 kHz`)**:
  - `bass`: `SDR = 16.92 dB`, `SI-SDR = 16.87 dB`
  - `other`: `SDR = 0.24 dB`, `SI-SDR = -0.98 dB`
  - Objective perceptual SDR/SI-SDR evaluation on real commercial/licensed multi-track datasets (e.g., MUSDB18-HQ) was **not run in this sandbox** due to dataset availability and compute limits; no perceptual quality scores were invented.

---

## 2. Hosted Studio Quality Models (`htdemucs_ft`, `htdemucs_6s`) — Sandbox Status

| Model | Version | Execution Mode | Status in Sandbox | Notes |
|---|---|---|---|---|
| `htdemucs_ft` | `demucs_htdemucs_ft` | `hosted` (`audio-separate` -> Replicate) | **Not measured** | Requires live signed-in Supabase user JWT and configured `REPLICATE_API_TOKEN` secret on Supabase Edge Functions, which are unavailable offline/unauthenticated in this container. Full stage instrumentation (`uploadMs`, `pollMs`, `downloadMs`, `decodeMs`, `resampleMs`, `totalMs`, `rtf`, `failureStage`) is wired in `audio-studio-ui.js`. |
| `htdemucs_6s` | `demucs_htdemucs_6s` | `hosted` (`audio-separate` -> Replicate) | **Not measured** | Same hosted credential/provider requirement as `htdemucs_ft`. UI option, 6-stem edge validation (`vocals, drums, bass, other, guitar, piano`), manifest support, and benchmark logging are implemented and unit-tested. |
