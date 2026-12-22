import { createProject as createAudioProject, clipDuration, MAX_SONGS } from "./audio-project.js";
import { registerAudioEngine } from "./audio-engine.js";
import { createHistory } from "./audio-history.js";
import { bindDeviceOperationAlertButton, notifyDeviceOperation } from "../core/device-operation-notifications.js";
import { createWorkspaceFullscreen } from "../core/workspace-fullscreen.js";
import { computePeaks, drawWaveform } from "./audio-waveform.js";
import { STEM_KEYS, STEM_META, mixSelectedStems, activeStemCount, createDefaultStemMask } from "./audio-stems.js";
import { encodeWav } from "./audio-export.js";
import { computeMasteringMetrics } from "./audio-renderer.js";
import {
  valueToKnobAngle,
  applyKnobDragDelta,
  peakToVuAngle,
  buildEqCurvePoints,
  buildAnalyzerBars,
  buildCompressorCurvePath,
  buildSpaceDecayPath,
  getEqPresetMeta,
  formatPanReadout,
  formatGainDb,
} from "./audio-studio-controls.js";
import { separateInstantPreviewInBrowser } from "./audio-stem-preview.js";
import {
  separateSCNetInBrowser,
  cancelAllSCNetJobs,
  hasActiveSCNetJob,
  disposeSCNetWorker,
} from "./audio-stem-local.js";
import {
  STEM_BUCKET,
  PROCESSING_STATES,
  PROCESSING_STATE_LABELS,
  STEM_RESTORE_PROBE_ORDER,
  safeStemModel,
  getSeparationModelMeta,
  isHostedModel,
  hostedStemNames,
  stemKeyMap,
  stemLabelsForModel,
  stemAssetPath,
  stemManifestPath,
  stemFolderPrefix,
  buildStemCompletionManifest,
  validateStemCompletionManifest,
  getMissingStemNames,
  createStemBenchmarkEntry,
  summarizeLocalChunkProgress,
  detectBrowserExecutionInfo,
  nextPollDelayMs,
  classifySeparationError,
} from "./audio-stem-pipeline.js";
import { db, session } from "../../db.js";
import { adapters, tools } from "../core/tool-registry.js";
import { createScheduler } from "../core/task-scheduler.js";
import { normalizeAudioSessionState, migrateLegacyAudioSettings, normalizeWorkspaceSession } from "../core/session-state.js";
import {
  addFilesToProject,
  getProject,
  getProjectFileRecord,
  loadWorkspaceSession,
  saveWorkspaceSession,
  setActiveProjectId,
} from "../../store.js";

const TOOL = "sp-audio-remix";
const AUDIO_FILE_RE = /\.(wav|mp3|flac|ogg|m4a|aac|webm)$/i;
const TRACK_ACCENTS = ["#f97316", "#0ea5e9", "#a855f7", "#10b981", "#f43f5e", "#eab308"];

const htmlEscape = (value = "") => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const STYLE = "<style>" + [
".as-studio-shell{width:100%;max-width:1240px;margin:0 auto;padding:6px 0 42px;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;overflow-x:clip;color:var(--as-ink);font-family:'Plus Jakarta Sans',var(--apple-font),system-ui,sans-serif;--as-ink:#0f172a;--as-muted:#516075;--as-chassis:linear-gradient(180deg,#f7f9fc 0%,#edf1f7 100%);--as-surface:#f4f7fb;--as-panel-solid:#ffffff;--as-module:linear-gradient(180deg,#fcfdff 0%,#eef2f8 100%);--as-well:#e4eaf3;--as-slot:#e9eef5;--as-hairline:rgba(15,23,42,0.10);--as-hairline-strong:rgba(15,23,42,0.17);--as-oled:#0b101b;--as-oled-2:#121927;--as-oled-line:rgba(148,163,184,0.15);--as-oled-ink:#eef4ff;--as-oled-muted:#8da0bc;--as-lane-bg:#eef2f7;--as-grid-line:rgba(15,23,42,0.065);--as-accent:#f97316;--as-cyan:#06b6d4;--as-violet:#7c3aed;--as-amber:#f59e0b;--as-good:#10b981;--as-danger:#ef4444;--as-shadow:0 18px 42px -18px rgba(15,23,42,0.16),0 1px 0 rgba(255,255,255,0.9) inset;--as-knob-bg:radial-gradient(circle at 32% 28%,#ffffff 0%,#e2e8f0 74%,#cbd5e1 100%);--as-knob-ring:rgba(15,23,42,0.14);--as-screw:radial-gradient(circle at 35% 35%,#ffffff 0%,#cbd5e1 68%,#94a3b8 100%);--as-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace}",
".hmpg-dark-mode .as-studio-shell{--as-ink:#eef2f8;--as-muted:#94a3b8;--as-chassis:linear-gradient(180deg,#191f2a 0%,#12161f 100%);--as-surface:#151a24;--as-panel-solid:#121721;--as-module:linear-gradient(180deg,#1f2633 0%,#171c26 100%);--as-well:#0e121a;--as-slot:#10151f;--as-hairline:rgba(255,255,255,0.085);--as-hairline-strong:rgba(255,255,255,0.15);--as-oled:#080b12;--as-oled-2:#0f1420;--as-oled-line:rgba(148,163,184,0.14);--as-oled-ink:#f1f5f9;--as-oled-muted:#7d8ea8;--as-lane-bg:#0d1119;--as-grid-line:rgba(255,255,255,0.055);--as-shadow:0 22px 48px -18px rgba(0,0,0,0.68),0 1px 0 rgba(255,255,255,0.06) inset;--as-knob-bg:radial-gradient(circle at 32% 26%,#3b4659 0%,#1f2532 68%,#131821 100%);--as-knob-ring:rgba(255,255,255,0.12);--as-screw:radial-gradient(circle at 35% 35%,#475569 0%,#1e293b 70%,#0f172a 100%)}",
".as-studio-shell *{box-sizing:border-box}",
".as-studio-shell>*,.as-console-deck>*,.as-master-rack>*,.as-fx-modules>*{min-width:0;max-width:100%}",
".as-studio-shell.is-embedded{padding:0;gap:12px}",
".as-panel,.as-topbar{position:relative;min-width:0;max-width:100%;background:var(--as-chassis);border:1px solid var(--as-hairline);box-shadow:var(--as-shadow);border-radius:18px}",
".as-rack-screws::before,.as-rack-screws::after{content:'';position:absolute;width:8px;height:8px;border-radius:50%;background:var(--as-screw);box-shadow:inset 0 1px 1px rgba(0,0,0,0.28);pointer-events:none;z-index:2;opacity:.85}",
".as-rack-screws::before{top:10px;left:10px}.as-rack-screws::after{top:10px;right:10px}",
".as-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px 14px;padding:12px 18px;flex-wrap:wrap}",
".as-top-left{display:flex;align-items:center;gap:11px;min-width:0;flex:1 1 320px}",
".as-back{width:38px;height:38px;flex:0 0 38px;border:1px solid var(--as-hairline-strong);border-radius:11px;background:var(--as-module);color:var(--as-ink);display:grid;place-items:center;cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,.08);transition:transform .16s ease,border-color .16s ease}.as-back:hover{transform:translateY(-1px);border-color:rgba(249,115,22,.55)}",
".as-brand-icon{width:40px;height:40px;flex:0 0 40px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(145deg,#0f172a,#1e293b);border:1px solid rgba(56,189,248,.32);color:#38bdf8;font-size:15px;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 6px 14px rgba(15,23,42,.22)}",
".as-heading{min-width:0;flex:1}.as-heading-row{display:flex;align-items:center;gap:8px;flex-wrap:nowrap;min-width:0}.as-heading h1{font-size:clamp(16px,1.5vw,19.5px);font-weight:800;letter-spacing:-.035em;line-height:1.15;margin:0;color:var(--as-ink);white-space:nowrap}.as-heading p{font-size:11.5px;color:var(--as-muted);margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}.as-save-pill{flex:0 0 auto}",
".as-top-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;min-width:0;flex:0 1 auto}",
".as-btn{min-height:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:7px 11px;border-radius:10px;border:1px solid var(--as-hairline-strong);background:var(--as-module);color:var(--as-ink);font:650 11.5px/1 'Plus Jakarta Sans',var(--apple-font),sans-serif;cursor:pointer;box-shadow:0 2px 4px rgba(15,23,42,.06);transition:transform .14s ease,box-shadow .14s ease,border-color .14s ease,background .14s ease;white-space:nowrap}.as-btn:hover:not(:disabled){transform:translateY(-1px);border-color:rgba(249,115,22,.5);box-shadow:0 6px 14px rgba(15,23,42,.12)}.as-btn:active:not(:disabled){transform:translateY(0)}.as-btn:disabled{opacity:.42;cursor:not-allowed;transform:none}",
".as-btn:focus-visible,.as-tool-btn:focus-visible,.as-mini-btn:focus-visible,.as-mode:focus-visible,.as-fx-power:focus-visible,.as-eq-chip:focus-visible,.as-knob:focus-visible{outline:2px solid var(--as-cyan);outline-offset:2px}",
".as-btn-primary{background:linear-gradient(135deg,#f97316 0%,#ea580c 100%);border-color:rgba(255,255,255,.22);color:#ffffff;box-shadow:0 6px 16px -6px rgba(249,115,22,.52),inset 0 1px 0 rgba(255,255,255,.26)}.as-btn-primary:hover:not(:disabled){border-color:rgba(255,255,255,.45);box-shadow:0 10px 20px -6px rgba(249,115,22,.62)}",
".as-studio-shell .as-export.sp-iri-btn{background:linear-gradient(135deg,#0ea5e9 0%,#2563eb 100%)!important;color:#fff!important;border:1px solid rgba(125,211,252,.45)!important;box-shadow:0 6px 16px -6px rgba(14,165,233,.48),inset 0 1px 0 rgba(255,255,255,.24)!important}",
".as-studio-shell .as-export-stems.sp-iri-btn-dark{background:linear-gradient(135deg,#1e293b 0%,#0f172a 100%)!important;color:#f8fafc!important;border:1px solid rgba(125,211,252,.28)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.1)!important}",
".as-btn-dark{background:linear-gradient(180deg,#1f2937 0%,#0f172a 100%);border-color:rgba(249,115,22,.55);color:#f8fafc;box-shadow:0 6px 16px -4px rgba(0,0,0,.35)}.hmpg-dark-mode .as-btn-dark{background:linear-gradient(180deg,#f8fafc 0%,#e2e8f0 100%);color:#0f172a;border-color:rgba(255,255,255,.45)}",
".as-btn-record{border-color:rgba(244,63,94,.38);color:#e11d48;background:rgba(244,63,94,.08)}.hmpg-dark-mode .as-btn-record{color:#fda4af;background:rgba(244,63,94,.12)}.as-btn-record.is-recording{background:#e11d48;color:#fff;border-color:#fb7185;animation:asRecPulse 1.2s ease-in-out infinite}",
"@keyframes asRecPulse{0%,100%{box-shadow:0 0 0 0 rgba(225,29,72,.38)}50%{box-shadow:0 0 0 8px rgba(225,29,72,0)}}",
".as-btn-icon{width:38px;min-width:38px;padding:0}.as-file-input{display:none}",
".as-btn-save-session{border-color:rgba(16,185,129,.38);color:#047857;background:rgba(16,185,129,.08)}.hmpg-dark-mode .as-btn-save-session{color:#6ee7b7;background:rgba(16,185,129,.12)}.as-btn-save-session:hover:not(:disabled){border-color:rgba(16,185,129,.6)}",
".as-leave-backdrop{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:22px;background:rgba(7,12,20,.62)}",
".as-leave-dialog{width:min(440px,100%);padding:24px;border-radius:20px;border:1px solid var(--as-hairline-strong);background:var(--as-panel-solid);color:var(--as-ink);box-shadow:0 26px 80px rgba(0,0,0,.4)}",
".as-leave-dialog h2{margin:0 0 9px;font-size:20px;letter-spacing:-.4px}.as-leave-dialog p{margin:0;color:var(--as-muted);font-size:13px;line-height:1.6}.as-leave-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;margin-top:20px}.as-leave-actions button{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--as-hairline-strong);background:var(--as-module);color:inherit;font:650 12px var(--apple-font);cursor:pointer}.as-leave-actions .is-save{background:linear-gradient(135deg,#10b981,#059669);border-color:transparent;color:white}.as-leave-actions button:disabled{opacity:.6;cursor:wait}",
".as-missing-banner{display:flex;align-items:flex-start;gap:12px;padding:12px 16px;border-radius:14px;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);color:#b91c1c;margin-bottom:4px}.hmpg-dark-mode .as-missing-banner{color:#fca5a5;background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.4)}.as-missing-banner strong{display:block;font-size:13px;font-weight:700;margin-bottom:2px}.as-missing-banner p{margin:0;font-size:11.5px;line-height:1.4}.as-missing-dismiss{margin-left:auto;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;font:650 11px var(--apple-font);padding:4px 8px;cursor:pointer}",
".as-session-name{width:170px;max-width:42vw;min-height:40px;border:1px solid var(--as-hairline);border-radius:10px;padding:8px 11px;background:var(--as-well);color:var(--as-ink);font:600 12px var(--apple-font);outline:0}.as-session-name:focus{border-color:#f97316}",
/* ---- CONSOLE DECK: OLED SPECTROGRAM + TRANSPORT + ANALOG VU BRIDGE ---- */
".as-console-deck{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(290px,1fr);gap:14px;align-items:stretch}",
".as-oled-unit{display:flex;flex-direction:column;gap:0;padding:12px;overflow:hidden}",
".as-oled-screen{position:relative;border-radius:12px;background:linear-gradient(180deg,var(--as-oled) 0%,var(--as-oled-2) 100%);border:1px solid rgba(148,163,184,0.22);box-shadow:inset 0 2px 14px rgba(0,0,0,0.68);overflow:hidden;min-height:186px;display:flex;flex-direction:column}",
".as-oled-hud{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 14px 4px;font:600 11px var(--as-mono);color:var(--as-oled-muted);letter-spacing:.04em;position:relative;z-index:2;flex-wrap:wrap}",
".as-oled-title{display:inline-flex;align-items:center;gap:8px;color:var(--as-oled-ink);font-weight:700}",
".as-oled-preset-code{color:#38bdf8;font-variant-numeric:tabular-nums}",
".as-oled-meta{display:inline-flex;align-items:center;gap:10px;font-variant-numeric:tabular-nums}",
".as-oled-canvas-wrap{position:relative;flex:1;min-height:126px;width:100%}",
".as-oled-svg{display:block;width:100%;height:100%;min-height:126px}",
".as-oled-axis{display:flex;justify-content:space-between;padding:2px 14px 7px;font:500 9.5px var(--as-mono);color:rgba(148,163,184,.55);letter-spacing:.04em;pointer-events:none;font-variant-numeric:tabular-nums}",
".as-deck-transport{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 4px 2px;flex-wrap:wrap}",
".as-transport-core{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
".as-transport-clock{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:9px;background:var(--as-oled);border:1px solid rgba(148,163,184,.2);color:var(--as-oled-ink);font:700 14px/1 var(--as-mono);font-variant-numeric:tabular-nums;box-shadow:inset 0 2px 6px rgba(0,0,0,.45)}",
".as-transport-clock small{font-size:9px;color:var(--as-oled-muted);letter-spacing:.08em}",
".as-transport{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
".as-play{border-color:rgba(249,115,22,.65)!important;background:linear-gradient(180deg,#1a2232 0%,#0f1522 100%)!important;color:#fff!important;box-shadow:0 0 0 1px rgba(249,115,22,.28),0 6px 16px -4px rgba(249,115,22,.45)!important;padding-inline:16px!important}",
".as-play:hover:not(:disabled){border-color:#fb923c!important;box-shadow:0 0 0 2px rgba(249,115,22,.35),0 8px 20px -4px rgba(249,115,22,.58)!important}",
/* ---- ANALOG VU BRIDGE & 4-UP TELEMETRY ---- */
".as-vu-unit{padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;min-width:0;overflow:hidden}",
".as-vu-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;flex:1;align-items:stretch}",
".as-vu-meter{position:relative;display:flex;flex-direction:column;justify-content:flex-end;min-width:0;border-radius:12px;padding:10px 10px 22px;background:linear-gradient(180deg,#191009 0%,#351e0c 46%,#66350f 100%);border:1px solid rgba(251,191,36,0.38);box-shadow:inset 0 4px 18px rgba(0,0,0,0.7),inset 0 1px 0 rgba(254,243,199,0.16),0 2px 6px rgba(15,23,42,.16);overflow:hidden}",
".as-vu-meter::before{content:'';position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,0.08) 0%,transparent 36%);pointer-events:none}",
".as-vu-meter svg{display:block;width:100%;height:108px}",
".as-vu-needle{transform-origin:70px 76px;transition:transform .16s cubic-bezier(0.22,1,0.36,1)}",
".as-vu-tag{position:absolute;bottom:6px;left:10px;right:10px;display:flex;justify-content:space-between;font:700 9px var(--as-mono);color:rgba(254,243,199,.84);letter-spacing:.08em;pointer-events:none}",
".as-bus-strip{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:8px;background:var(--as-well);border:1px solid var(--as-hairline);font:700 9.5px var(--as-mono);color:var(--as-muted);letter-spacing:.06em;min-width:0}",
".as-bus-strip-live{display:inline-flex;align-items:center;gap:5px;color:var(--as-ink)}",
".as-bus-led{width:6px;height:6px;border-radius:50%;background:#10b981;box-shadow:0 0 6px rgba(16,185,129,.7)}",
".as-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;min-width:0}",
".as-metric{min-width:0;padding:9px 9px;border-radius:10px;background:var(--as-oled);border:1px solid rgba(148,163,184,0.16);box-shadow:inset 0 2px 6px rgba(0,0,0,.42)}",
".as-metric-label{display:flex;align-items:center;gap:5px;font-size:9px;font-weight:700;letter-spacing:.06em;color:var(--as-oled-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-metric-value{display:block;margin-top:4px;font:700 13.5px/1.15 var(--as-mono);color:var(--as-oled-ink);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-metric-note{display:block;margin-top:3px;color:var(--as-oled-muted);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
/* ---- ARRANGEMENT & AI ENGINE BAR ---- */
".as-workbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 16px;flex-wrap:wrap}",
".as-arrange{display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-width:0}",
".as-control-label{display:block;font-size:10px;font-weight:700;letter-spacing:.07em;color:var(--as-muted);margin-bottom:5px}",
".as-mode-switch{display:inline-flex;gap:3px;padding:3px;border:1px solid var(--as-hairline-strong);border-radius:10px;background:var(--as-well)}.as-mode{border:0;border-radius:7px;background:transparent;color:var(--as-muted);padding:7px 11px;font:650 11.5px 'Plus Jakarta Sans',sans-serif;cursor:pointer;min-height:34px;white-space:nowrap;transition:background .14s ease,color .14s ease}.as-mode.is-active{background:var(--as-panel-solid);color:var(--as-ink);box-shadow:0 2px 6px rgba(15,23,42,.12)}",
".hmpg-dark-mode .as-mode.is-active{background:#232b3b;color:#f8fafc}",
".as-crossfade{display:grid;gap:4px;min-width:136px}.as-crossfade-row{display:flex;align-items:center;gap:7px}.as-crossfade input{width:88px;accent-color:var(--as-accent);cursor:pointer}.as-crossfade output{min-width:30px;font:700 11px var(--as-mono);color:var(--as-ink);font-variant-numeric:tabular-nums}",
".as-select{background:var(--as-panel-solid);color:var(--as-ink);border:1px solid var(--as-hairline-strong);border-radius:9px;padding:7px 10px;font:650 11.5px 'Plus Jakarta Sans',sans-serif;outline:0;cursor:pointer;min-height:36px}",
".hmpg-dark-mode .as-select{background:#0e131c;color:#f1f5f9}",
".as-ai-toggle{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:10px;border:1px solid var(--as-hairline-strong);background:var(--as-module);color:var(--as-ink);font-size:12px;font-weight:650;cursor:pointer;min-height:38px;white-space:nowrap}.as-ai-toggle input{accent-color:var(--as-accent);width:15px;height:15px;margin:0;cursor:pointer}",
/* ---- MODULAR MASTERING & FX RACK WITH PATCH CABLES ---- */
".as-master-rack{display:grid;grid-template-columns:46px minmax(0,1fr) minmax(248px,286px);gap:0;padding:0;overflow:hidden;align-items:stretch}",
".as-patch-bay{position:relative;background:var(--as-well);border-right:1px solid var(--as-hairline);display:flex;flex-direction:column;justify-content:space-around;align-items:center;padding:18px 0;min-width:46px}",
".as-patch-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}",
".as-patch-jack{width:14px;height:14px;border-radius:50%;background:radial-gradient(circle,#090d16 0 42%,#94a3b8 46% 68%,#475569 72% 100%);border:1px solid rgba(255,255,255,.35);box-shadow:0 2px 4px rgba(0,0,0,.35);z-index:1}",
".as-fx-modules{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--as-hairline);min-width:0}",
".as-fx-mod{background:var(--as-module);padding:12px 13px;display:flex;flex-direction:column;gap:10px;min-width:0;transition:opacity .18s ease}",
".as-fx-mod.is-bypassed{opacity:.58}",
".as-fx-mod-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}",
".as-fx-brand{display:flex;align-items:center;gap:8px;min-width:0}",
".as-fx-icon{width:30px;height:30px;flex:0 0 30px;border-radius:8px;background:#0b101b;border:1px solid rgba(255,255,255,.1);display:grid;place-items:center;box-shadow:inset 0 2px 6px rgba(0,0,0,.55)}",
".as-fx-title{min-width:0}.as-fx-title strong{display:block;font-size:12px;font-weight:800;letter-spacing:-.01em;color:var(--as-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.as-fx-title span{display:block;font:600 9.5px var(--as-mono);color:var(--as-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-fx-power{width:28px;height:28px;flex:0 0 28px;border-radius:8px;border:1px solid var(--as-hairline-strong);background:var(--as-panel-solid);color:var(--as-muted);display:grid;place-items:center;cursor:pointer;font-size:11px;transition:all .14s ease}",
".as-fx-power.is-on{background:rgba(124,58,237,.14);border-color:rgba(124,58,237,.55);color:#7c3aed;box-shadow:0 0 10px rgba(124,58,237,.22)}",
".hmpg-dark-mode .as-fx-power.is-on{background:rgba(139,92,246,.22);border-color:rgba(167,139,250,.65);color:#c4b5fd}",
".as-fx-scope{position:relative;width:100%;min-width:0;overflow:hidden;border-radius:9px;background:var(--as-oled);border:1px solid rgba(148,163,184,.18);padding:4px 6px;box-shadow:inset 0 2px 8px rgba(0,0,0,.6);min-height:60px;display:flex;align-items:center;justify-content:center}",
".as-fx-scope svg{display:block;width:100%;max-width:100%;height:54px;overflow:hidden;background:var(--as-oled)}",
".as-fx-controls{display:flex;align-items:center;justify-content:space-between;gap:10px}",
".as-eq-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;width:100%}",
".as-eq-chip{min-height:30px;padding:4px 8px;border-radius:7px;border:1px solid var(--as-hairline-strong);background:var(--as-panel-solid);color:var(--as-muted);font:700 10.5px 'Plus Jakarta Sans',sans-serif;cursor:pointer;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:all .14s ease}",
".hmpg-dark-mode .as-eq-chip{background:#0e131c}",
".as-eq-chip.is-active{border-color:rgba(249,115,22,.7);color:#ea580c;background:rgba(249,115,22,.11)}",
".hmpg-dark-mode .as-eq-chip.is-active{color:#fdba74;background:rgba(249,115,22,.18)}",
".as-tube-glow{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:7px;background:var(--as-oled);border:1px solid rgba(148,163,184,.14);font:600 9.5px var(--as-mono);color:var(--as-oled-muted)}",
".as-tube-bulb{width:14px;height:14px;border-radius:4px;background:#26211c;border:1px solid rgba(255,255,255,.12);transition:all .2s ease}",
".as-tube-bulb.is-lit{background:radial-gradient(circle,#fef08a 0%,#f97316 58%,#7c2d12 100%);box-shadow:0 0 12px rgba(249,115,22,.85)}",
/* ---- INTERACTIVE ROTARY KNOB ---- */
".as-knob-wrap{display:flex;align-items:center;gap:10px;min-width:0;width:100%}",
".as-knob{position:relative;width:54px;height:54px;flex:0 0 54px;border-radius:50%;border:0;background:transparent;padding:0;cursor:ns-resize;touch-action:none;user-select:none;display:grid;place-items:center}",
".as-knob svg{position:absolute;inset:0;width:54px;height:54px;pointer-events:none}",
".as-knob-cap{position:relative;width:36px;height:36px;border-radius:50%;background:var(--as-knob-bg);border:1px solid var(--as-knob-ring);box-shadow:0 4px 10px rgba(0,0,0,.28),inset 0 1px 1px rgba(255,255,255,.45);display:block;transition:transform .04s linear}",
".as-knob-cap::after{content:'';position:absolute;top:4px;left:50%;width:2.5px;height:10px;margin-left:-1.25px;border-radius:2px;background:var(--knob-color,#f97316)}",
".as-knob-readout{display:grid;gap:2px;min-width:0;flex:1}",
".as-knob-readout strong{font:700 13px var(--as-mono);color:var(--as-ink);font-variant-numeric:tabular-nums}",
".as-knob-readout small{font-size:10px;color:var(--as-muted);font-weight:600}",
".as-knob-sr{width:100%;height:10px;accent-color:var(--knob-color,#f97316);margin:2px 0 0;cursor:pointer}",
/* ---- MASTER OUTPUT COLUMN (LUFS / RMS / TP / STEMS / JSON) ---- */
".as-master-out{background:var(--as-well);border-left:1px solid var(--as-hairline);padding:12px 13px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;min-width:0}",
".as-master-out-head{display:flex;align-items:center;justify-content:space-between;font:700 10px var(--as-mono);color:var(--as-muted);letter-spacing:.08em}",
".as-meter-readouts{display:grid;gap:5px}",
".as-metric-pill{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;background:var(--as-oled);border:1px solid rgba(148,163,184,.18);border-radius:8px;font:700 11px var(--as-mono);color:var(--as-oled-ink);font-variant-numeric:tabular-nums;box-shadow:inset 0 2px 5px rgba(0,0,0,.45)}",
".as-metric-pill .as-mp-key{font-size:9.5px;color:var(--as-oled-muted);letter-spacing:.05em}",
".as-rack-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px}",
".as-rack-actions .as-btn{min-height:36px;padding:6px 9px;font-size:11px}",
/* ---- HIDDEN NATIVE SELECT SYNC (kept accessible for tests & screen readers) ---- */
".as-eq-native-wrap{position:relative;display:flex;align-items:center;gap:6px;width:100%}.as-eq-native-wrap .as-select{width:100%;min-height:32px;padding:4px 8px;font-size:11px}",
/* ---- MULTITRACK TIMELINE (TRACKTION-INSPIRED) ---- */
".as-editor{overflow:hidden;display:flex;flex-direction:column}",
".as-editor-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-bottom:1px solid var(--as-hairline);background:var(--as-module);flex-wrap:wrap}",
".as-editor-title{display:flex;align-items:center;gap:10px;min-width:0}.as-editor-title h2{font-size:14px;font-weight:800;letter-spacing:-.02em;margin:0;color:var(--as-ink)}.as-editor-title p{font-size:11.5px;color:var(--as-muted);margin:2px 0 0}",
".as-editor-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
".as-tool-btn{min-height:36px;padding:6px 11px;border-radius:9px;border:1px solid var(--as-hairline-strong);background:var(--as-panel-solid);color:var(--as-ink);font:650 11.5px 'Plus Jakarta Sans',sans-serif;display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;transition:all .14s ease}.hmpg-dark-mode .as-tool-btn{background:#0f1420}.as-tool-btn:hover:not(:disabled){border-color:rgba(249,115,22,.5)}.as-tool-btn.is-active{background:rgba(249,115,22,.14);border-color:rgba(249,115,22,.55);color:#ea580c}.hmpg-dark-mode .as-tool-btn.is-active{color:#fdba74}.as-tool-btn.is-danger:hover:not(:disabled){border-color:rgba(239,68,68,.55);color:#ef4444}.as-tool-btn:disabled{opacity:.38;cursor:not-allowed}",
".as-zoom-group{display:inline-flex;align-items:center;border:1px solid var(--as-hairline-strong);border-radius:9px;background:var(--as-panel-solid);overflow:hidden}.hmpg-dark-mode .as-zoom-group{background:#0f1420}.as-zoom-group button{border:0;background:transparent;color:var(--as-ink);width:32px;height:34px;cursor:pointer;font-weight:700}.as-zoom-group span{padding:0 8px;font:650 11px var(--as-mono);font-variant-numeric:tabular-nums;color:var(--as-muted)}",
".as-timeline-scroll{overflow:auto;max-width:100%;min-width:0;flex:1;background:var(--as-lane-bg);scrollbar-width:none;-ms-overflow-style:none}.as-timeline-scroll::-webkit-scrollbar{display:none;width:0;height:0}",
".as-timeline-content{position:relative;min-width:100%;width:max-content}",
".as-timeline-content.is-empty{width:100%!important;min-width:0}",
".as-timeline-content.is-empty .as-timeline-head{grid-template-columns:minmax(112px,210px) minmax(0,1fr)}",
".as-timeline-content.is-empty .as-ruler{width:100%!important;overflow:hidden}",
".as-timeline-content.is-empty .as-playhead{display:none}",
".as-timeline-head,.as-track-row{display:grid;grid-template-columns:var(--as-gutter,304px) var(--as-lane-width,780px)}",
".as-timeline-head{position:sticky;top:0;z-index:6;background:var(--as-panel-solid);border-bottom:1px solid var(--as-hairline-strong)}",
".as-track-head-label{display:flex;align-items:center;justify-content:space-between;padding:0 12px;min-height:38px;border-right:1px solid var(--as-hairline-strong);font:700 10px var(--as-mono);letter-spacing:.08em;color:var(--as-muted);position:sticky;left:0;z-index:7;background:var(--as-panel-solid)}",
".as-ruler{position:relative;height:38px;cursor:pointer;background:repeating-linear-gradient(to right,var(--as-grid-line) 0,var(--as-grid-line) 1px,transparent 1px,transparent var(--as-px-sec,76px))}",
".as-ruler-tick{position:absolute;top:0;height:100%;border-left:1px solid rgba(148,163,184,.36);padding:6px 0 0 6px;color:var(--as-muted);font:600 10px var(--as-mono);font-variant-numeric:tabular-nums;pointer-events:none}",
".as-track-row{min-height:156px;border-bottom:1px solid var(--as-hairline)}",
".as-track-panel{position:sticky;left:0;z-index:5;padding:10px 12px;border-right:1px solid var(--as-hairline-strong);background:var(--as-panel-solid);display:grid;align-content:start;gap:7px;min-width:0}",
".as-track-top{display:flex;align-items:center;gap:7px;min-width:0}",
".as-track-swatch{width:5px;height:24px;border-radius:3px;background:var(--as-accent,#f97316);flex-shrink:0}",
".as-track-number{width:26px;height:24px;flex:0 0 26px;display:grid;place-items:center;border-radius:6px;background:var(--as-well);font:700 9.5px var(--as-mono);color:var(--as-muted)}",
".as-track-name{width:100%;min-width:0;border:0;border-bottom:1px solid transparent;outline:0;background:transparent;color:var(--as-ink);font:700 12.5px 'Plus Jakarta Sans',sans-serif;padding:3px 2px}.as-track-name:focus{border-color:#f97316}",
".as-track-meta{font:500 10px var(--as-mono);color:var(--as-muted);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-stem-box{border:1px solid var(--as-hairline);border-radius:10px;padding:7px;background:var(--as-well);display:grid;gap:5px}",
".as-stem-head{display:flex;align-items:center;justify-content:space-between;font-size:9.5px;font-weight:700;letter-spacing:.06em;color:var(--as-muted)}",
".as-stem-quick{display:flex;gap:4px}.as-stem-quick button{border:0;background:transparent;color:var(--as-muted);font:700 9.5px 'Plus Jakarta Sans',sans-serif;cursor:pointer;padding:2px 5px;border-radius:4px}.as-stem-quick button:hover{color:#f97316;background:rgba(249,115,22,.1)}",
".as-stem-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}",
".as-stem-btn{min-height:27px;padding:3px 6px;border-radius:7px;border:1px solid var(--as-hairline);background:var(--as-panel-solid);color:var(--as-muted);font:650 10px 'Plus Jakarta Sans',sans-serif;display:flex;align-items:center;gap:5px;cursor:pointer;text-align:left;overflow:hidden}.as-stem-btn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.as-stem-led{width:6px;height:6px;border-radius:50%;background:rgba(148,163,184,.4);flex-shrink:0}",
".as-stem-btn.is-on{color:var(--as-ink);border-color:var(--stem-color,#f97316);background:color-mix(in srgb,var(--stem-color,#f97316) 11%,transparent)}.as-stem-btn.is-on .as-stem-led{background:var(--stem-color,#f97316);box-shadow:0 0 6px var(--stem-color,#f97316)}",
".as-track-buttons{display:flex;align-items:center;gap:4px;flex-wrap:wrap}",
".as-mini-btn{height:27px;min-width:29px;padding:0 7px;border:1px solid var(--as-hairline-strong);border-radius:6px;background:var(--as-well);color:var(--as-muted);font:700 9.5px var(--as-mono);cursor:pointer;transition:all .14s ease}.as-mini-btn.is-active{background:rgba(249,115,22,.18);border-color:rgba(249,115,22,.58);color:#ea580c}.hmpg-dark-mode .as-mini-btn.is-active{color:#fdba74}.as-mini-btn:disabled{opacity:.3;cursor:not-allowed}",
".as-basic-controls{display:grid;grid-template-columns:1fr 1fr;gap:8px}",
".as-control{display:grid;gap:3px;min-width:0}.as-control-caption{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:10px;color:var(--as-muted)}.as-control-caption b{font:700 9.5px var(--as-mono);color:var(--as-ink);font-variant-numeric:tabular-nums}.as-control input[type=range]{width:100%;height:12px;margin:0;accent-color:#f97316;cursor:pointer}",
".as-advanced{border-top:1px solid var(--as-hairline);padding-top:5px}.as-advanced summary{font-size:10px;font-weight:700;color:var(--as-muted);cursor:pointer;list-style:none}.as-advanced summary::-webkit-details-marker{display:none}.as-advanced summary:after{content:'+';float:right}.as-advanced[open] summary:after{content:'−'}.as-advanced-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding-top:6px}",
".as-track-lane{position:relative;min-height:156px;overflow:hidden;background-image:repeating-linear-gradient(to right,var(--as-grid-line) 0,var(--as-grid-line) 1px,transparent 1px,transparent var(--as-px-sec,76px))}",
".as-clip{position:absolute;top:12px;bottom:12px;min-width:36px;overflow:hidden;border:1.5px solid var(--as-accent,#f97316);border-radius:10px;background:linear-gradient(180deg,color-mix(in srgb,var(--as-accent,#f97316) 24%,var(--as-oled)),color-mix(in srgb,var(--as-accent,#f97316) 9%,var(--as-oled)));box-shadow:0 6px 18px rgba(15,23,42,.18);cursor:grab;user-select:none;touch-action:none;transition:box-shadow .12s ease,border-color .12s ease}",
".as-clip:hover{box-shadow:0 8px 22px rgba(15,23,42,.26)}.as-clip.is-selected{border-width:2px;box-shadow:0 0 0 3px color-mix(in srgb,var(--as-accent,#f97316) 35%,transparent),0 10px 24px rgba(15,23,42,.28)}.as-clip.is-dragging{cursor:grabbing;opacity:.92;z-index:3}",
".as-clip-head{position:absolute;left:0;right:0;top:0;height:22px;padding:0 8px;display:flex;align-items:center;justify-content:space-between;gap:6px;background:color-mix(in srgb,var(--as-accent,#f97316) 38%,rgba(10,14,22,.8));border-bottom:1px solid rgba(255,255,255,.12);font-size:10px;font-weight:700;pointer-events:none}",
".as-clip-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fff}.as-clip-time{font:600 9.5px var(--as-mono);font-variant-numeric:tabular-nums;color:rgba(255,255,255,.82);flex-shrink:0}",
".as-wave{position:absolute;left:4px;right:4px;top:25px;width:calc(100% - 8px);height:calc(100% - 29px);color:var(--as-accent,#f97316);opacity:.96;pointer-events:none}",
".as-playhead{position:absolute;z-index:4;top:38px;bottom:0;width:2px;left:var(--as-gutter,304px);transform:translate3d(0,0,0);will-change:transform;background:#f97316;box-shadow:0 0 10px rgba(249,115,22,.72);pointer-events:none}",
".as-playhead:before{content:'';position:absolute;top:-1px;left:-5px;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #f97316}",
".as-empty{min-height:248px;display:grid;place-items:center;text-align:center;padding:34px 20px;gap:8px;color:var(--as-muted);background:radial-gradient(520px 180px at 50% 0%,rgba(56,189,248,.07),transparent 70%)}",
".as-empty-icon{width:54px;height:54px;border-radius:14px;display:grid;place-items:center;background:var(--as-oled);border:1px solid rgba(56,189,248,.34);color:#38bdf8;font-size:21px;margin:0 auto 10px;box-shadow:0 10px 26px rgba(15,23,42,.2)}",
".as-empty h3{font-size:16px;font-weight:800;letter-spacing:-.02em;color:var(--as-ink);margin:0 0 6px}.as-empty p{font-size:12.5px;max-width:440px;line-height:1.55;margin:0 auto}.as-empty-actions{display:flex;gap:9px;justify-content:center;flex-wrap:wrap;margin-top:16px}",
/* ---- BOTTOM CONSOLE METER & STATUS BAR ---- */
".as-bottom{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:11px 16px}",
".as-status{display:flex;align-items:center;gap:8px;min-height:20px;color:var(--as-muted);font-size:12px;font-weight:500}.as-status-dot{width:7px;height:7px;border-radius:50%;background:#64748b;flex:0 0 7px}.as-status-dot.is-working{background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.18)}.as-status-dot.is-good{background:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,.18)}",
".as-master{display:flex;align-items:center;gap:10px;font:700 11px var(--as-mono);color:var(--as-muted);font-variant-numeric:tabular-nums}.as-meter{position:relative;width:128px;height:8px;border-radius:999px;background:var(--as-oled);border:1px solid rgba(148,163,184,.2);overflow:hidden;box-shadow:inset 0 1px 4px rgba(0,0,0,.55)}.as-meter-fill{height:100%;width:0;background:linear-gradient(90deg,#10b981 0%,#22c55e 52%,#f59e0b 78%,#ef4444 100%);transition:width .16s ease}",
".as-editor.is-fullscreen{position:fixed;inset:0;z-index:2200;border-radius:0;background:var(--page-bg);border:0;height:100dvh;width:100vw}",
".as-fs-bar{display:none;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--as-hairline);background:var(--as-surface);flex-wrap:wrap}",
".as-editor.is-fullscreen .as-fs-bar{display:flex}",
".as-fs-group{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
".as-save-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:8px;font:700 11px var(--as-mono);border:1px solid var(--as-hairline-strong);background:var(--as-panel-solid);color:var(--as-muted);white-space:nowrap}.as-save-pill.is-saving{color:#b45309;border-color:rgba(245,158,11,.42);background:rgba(245,158,11,.12)}.as-save-pill.is-saved{color:#047857;border-color:rgba(16,185,129,.4);background:rgba(16,185,129,.1)}.as-save-pill.is-error{color:#be123c;border-color:rgba(244,63,94,.42);background:rgba(244,63,94,.12)}",
".hmpg-dark-mode .as-save-pill.is-saving{color:#fcd34d}.hmpg-dark-mode .as-save-pill.is-saved{color:#6ee7b7}.hmpg-dark-mode .as-save-pill.is-error{color:#fda4af}",
".as-stem-status{font-size:10px;line-height:1.35;padding:4px 6px;border-radius:6px;border:1px solid var(--as-hairline);background:var(--as-panel-solid);color:var(--as-muted);display:grid;gap:2px}",
".as-stem-status strong{font-size:10px;font-weight:750;color:var(--as-ink)}",
".as-stem-status.is-working{border-color:rgba(245,158,11,.42);background:rgba(245,158,11,.1)}",
".as-stem-status.is-good{border-color:rgba(16,185,129,.36);background:rgba(16,185,129,.09)}",
".as-stem-status.is-error{border-color:rgba(239,68,68,.42);background:rgba(239,68,68,.1);color:#b91c1c}.hmpg-dark-mode .as-stem-status.is-error{color:#fca5a5}",
".as-stem-actions-row{display:flex;gap:4px;flex-wrap:wrap}.as-stem-actions-row .as-mini-btn{flex:1 1 auto}",
".as-mode-badge{display:inline-flex;align-items:center;gap:4px;font:700 9px var(--as-mono);padding:2px 6px;border-radius:6px;border:1px solid var(--as-hairline);background:var(--as-panel-solid);color:var(--as-muted)}",
".as-mode-badge.is-local{color:#047857;border-color:rgba(16,185,129,.35)}.hmpg-dark-mode .as-mode-badge.is-local{color:#6ee7b7}",
".as-mode-badge.is-hosted{color:#0369a1;border-color:rgba(14,165,233,.35)}.hmpg-dark-mode .as-mode-badge.is-hosted{color:#7dd3fc}",
/* ---- RESPONSIVE BREAKPOINTS (TABLET & MOBILE) ---- */
"@media(max-width:1180px){.as-topbar{flex-wrap:wrap}.as-top-actions{flex-wrap:wrap;justify-content:flex-start}.as-master-rack{grid-template-columns:1fr}.as-patch-bay{display:none}.as-fx-modules{grid-template-columns:repeat(3,minmax(0,1fr))}.as-master-out{border-left:0;border-top:1px solid var(--as-hairline)}}",
"@media(max-width:1024px){.as-console-deck{grid-template-columns:minmax(0,1fr)}.as-vu-meter svg{height:88px}.as-summary{grid-template-columns:repeat(4,minmax(0,1fr))}}",
"@media(max-width:820px){.as-fx-modules{grid-template-columns:minmax(0,1fr)}.as-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}",
"@media(max-width:640px){.as-studio-shell{gap:10px;padding:2px 0 18px}.as-topbar{padding:11px 12px;border-radius:14px;gap:10px}.as-top-left{flex:1 1 100%;gap:9px}.as-heading h1{font-size:16px}.as-heading p{font-size:11px}.as-rack-screws::before,.as-rack-screws::after{display:none}.as-top-actions{width:100%;max-width:100%;justify-content:flex-start;flex-wrap:nowrap;overflow-x:auto;padding-bottom:3px;scrollbar-width:none}.as-top-actions::-webkit-scrollbar{display:none}.as-top-actions .as-btn{flex:0 0 auto;min-height:40px;padding:7px 11px}.as-oled-unit{padding:9px}.as-oled-screen{min-height:146px}.as-oled-hud{padding:8px 10px 2px;font-size:10px}.as-deck-transport{gap:8px;padding:9px 2px 0}.as-transport-core{width:100%;justify-content:space-between}.as-transport{width:100%;display:grid;grid-template-columns:1fr 1fr;gap:6px}.as-transport .as-btn{width:100%;min-height:42px;padding:8px 10px;font-size:11.5px}.as-vu-unit{padding:10px;gap:9px}.as-vu-meter{padding:8px 8px 20px}.as-vu-meter svg{height:76px}.as-bus-strip{font-size:8.5px;padding:5px 8px}.as-summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.as-metric{padding:8px 9px}.as-metric-value{font-size:13px}.as-workbar{padding:10px 12px}.as-arrange{width:100%;gap:10px}.as-arrange>div,.as-arrange label{width:100%;min-width:0}.as-mode-switch{width:100%;display:grid;grid-template-columns:1fr 1fr}.as-mode{min-height:40px}.as-crossfade input{width:100%}.as-select{width:100%;min-width:0;min-height:42px}.as-ai-toggle{width:100%;min-height:42px}.as-editor-head{padding:10px 12px}.as-editor-tools{width:100%;max-width:100%;justify-content:flex-start;overflow-x:auto;flex-wrap:nowrap;padding-bottom:2px;scrollbar-width:none}.as-editor-tools::-webkit-scrollbar{display:none}.as-tool-btn{min-height:40px;flex:0 0 auto}.as-zoom-group{flex:0 0 auto}.as-zoom-group button{height:38px;width:34px}.as-fx-mod{padding:11px 12px}.as-eq-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.as-eq-chip{min-height:36px;font-size:10.5px;padding:4px 4px}.as-rack-actions .as-btn{min-height:40px}.as-empty{min-height:220px;padding:24px 16px}.as-bottom{padding:10px 12px}.as-meter{width:84px}}",
"@media screen and (max-width:767px),(hover:none) and (pointer:coarse){.as-session-name,.as-track-name{font-size:max(16px,1rem)}}",
".as-fullscreen-toggle{border-color:rgba(249,115,22,.38);background:rgba(249,115,22,.09);color:var(--as-ink)}",
".as-studio-shell.is-fullscreen{position:fixed!important;inset:0!important;z-index:100001!important;width:100vw!important;height:100dvh!important;max-width:none!important;margin:0!important;padding:12px max(12px,env(safe-area-inset-right)) 14px max(12px,env(safe-area-inset-left))!important;overflow-y:auto!important;overflow-x:hidden!important;display:flex!important;flex-direction:column!important;gap:12px!important;border:0!important;border-radius:0!important;background:var(--page-bg,#0c1018)!important}",
".as-studio-shell.is-fullscreen>*{flex:0 0 auto!important;width:100%!important}",
".as-studio-shell.is-fullscreen:fullscreen{width:100vw;height:100dvh}.as-studio-shell.is-fullscreen .as-topbar{min-width:0;padding:10px 14px;border-radius:14px;gap:10px}.as-studio-shell.is-fullscreen .as-top-left{flex:0 0 auto}.as-studio-shell.is-fullscreen .as-top-actions{flex:1 1 auto;min-width:0;max-width:100%;flex-wrap:nowrap;overflow-x:auto;justify-content:flex-end;scrollbar-width:thin;padding:2px}.as-studio-shell.is-fullscreen .as-top-actions .as-btn{flex:0 0 auto}.as-studio-shell.is-fullscreen .as-summary{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.as-studio-shell.is-fullscreen .as-metric{padding:8px 10px;border-radius:10px}.as-studio-shell.is-fullscreen .as-metric-value{font-size:13px}.as-studio-shell.is-fullscreen .as-workbar{padding:9px 14px;border-radius:13px;gap:9px}.as-studio-shell.is-fullscreen .as-editor{flex:1 0 auto!important;min-height:300px;overflow:hidden;border-radius:15px;display:flex;flex-direction:column}.as-studio-shell.is-fullscreen .as-editor-head{flex:0 0 auto;padding:10px 14px;gap:9px}.as-studio-shell.is-fullscreen .as-timeline-scroll{flex:1 1 auto;min-height:0;height:auto;max-height:none;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.45) transparent}.as-studio-shell.is-fullscreen .as-track-row{min-height:clamp(120px,17vh,190px)}.as-studio-shell.is-fullscreen .as-bottom{padding:9px 14px;border-radius:13px}.as-studio-shell.is-fullscreen .as-fs-bar{display:none!important}",
"@media(max-width:1050px){.as-studio-shell.is-fullscreen{padding:8px!important;gap:8px!important}.as-studio-shell.is-fullscreen .as-topbar{align-items:flex-start;flex-wrap:wrap}.as-studio-shell.is-fullscreen .as-top-actions{flex:1 1 100%;width:100%;justify-content:flex-start}.as-studio-shell.is-fullscreen .as-workbar{align-items:flex-start}.as-studio-shell.is-fullscreen .as-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}",
"@media(max-width:760px){.as-studio-shell.is-fullscreen{padding:env(safe-area-inset-top,6px) max(6px,env(safe-area-inset-right)) env(safe-area-inset-bottom,6px) max(6px,env(safe-area-inset-left))!important;gap:8px!important;overflow-y:auto!important;overflow-x:hidden!important}.as-studio-shell.is-fullscreen .as-summary{display:none!important}.as-studio-shell.is-fullscreen .as-topbar{padding:8px 9px;gap:7px;flex-wrap:wrap}.as-studio-shell.is-fullscreen .as-top-left{flex:1 1 100%}.as-studio-shell.is-fullscreen .as-top-actions{flex:1 1 100%;width:100%;justify-content:flex-start;overflow-x:auto;flex-wrap:nowrap}.as-studio-shell.is-fullscreen .as-top-actions .as-btn{min-height:40px;padding:7px 10px}.as-studio-shell.is-fullscreen .as-workbar{display:grid;gap:8px;padding:8px 9px}.as-studio-shell.is-fullscreen .as-arrange{width:100%;gap:9px;flex-wrap:nowrap;overflow-x:auto;padding-bottom:3px}.as-studio-shell.is-fullscreen .as-arrange>div,.as-studio-shell.is-fullscreen .as-arrange label{flex:0 0 auto;width:auto}.as-studio-shell.is-fullscreen .as-transport{width:100%;gap:5px;display:grid;grid-template-columns:1fr 1fr}.as-studio-shell.is-fullscreen .as-transport .as-btn{min-height:42px}.as-studio-shell.is-fullscreen .as-editor{min-height:260px;flex:1 0 auto!important;border-radius:12px}.as-studio-shell.is-fullscreen .as-editor-head{padding:8px 9px;align-items:flex-start;flex-wrap:wrap}.as-studio-shell.is-fullscreen .as-editor-title p{display:none}.as-studio-shell.is-fullscreen .as-editor-tools{width:100%;justify-content:flex-start;flex-wrap:nowrap;overflow-x:auto}.as-studio-shell.is-fullscreen .as-timeline-scroll{min-height:180px}.as-studio-shell.is-fullscreen .as-track-row{min-height:126px}.as-studio-shell.is-fullscreen .as-bottom{padding:7px 9px}.as-studio-shell.is-fullscreen .as-meter{width:58px}}"
].join("\n") + "</style>";

async function runSteps(steps) {
  if (!tools.has(TOOL)) registerAudioEngine(adapters, tools);
  const result = await createScheduler(tools).run({ id: "audio-studio", steps });
  const failed = Object.values(result.steps).find((s) => s.status === "failed");
  if (failed) throw new Error(failed.error);
  return result.steps;
}

export function mountAudioStudio(hostEl, { projectId = "", embedded = false, navigate = null, onMixSaved = null, onSaveStatus = null } = {}) {
  if (!hostEl) return null;
  const pid = String(projectId || "").trim();
  const saved = pid ? getProject(pid) : null;
  if (!saved) {
    hostEl.innerHTML = STYLE +
      `<div class="pg-card pg-empty-state" style="margin-top:16px" data-testid="audio-studio-gate">` +
      `<div class="pg-empty-ico"><i class="fa-solid fa-folder-plus"></i></div>` +
      `<h3>Select or Create a Project First</h3>` +
      `<p>Audio Remix Studio requires a project workspace so imported audio, stems, and timeline cuts stay saved.</p>` +
      `<button type="button" class="pg-primary-btn as-gate-create-btn">Create or Open Project</button>` +
      `</div>`;
    hostEl.querySelector(".as-gate-create-btn")?.addEventListener("click", () => {
      const gateParams = { tool: TOOL, redirect: "audio-studio", reason: pid ? "missing-project" : "project-required" };
      if (navigate) navigate("room/create", gateParams);
      else if (window.spRouter?.navigate) window.spRouter.navigate("room/create", gateParams);
    });
    return {
      project: null,
      flush: async () => {},
      suspend: () => {},
      resume: () => {},
      onProjectsChanged: () => {},
      destroy: () => {},
    };
  }
  projectId = pid;
  setActiveProjectId(projectId);

  const vuGaugeSvg = (id, label) =>
    `<div class="as-vu-meter" aria-label="Analog VU Meter ${label}">` +
    `<svg viewBox="0 0 140 84" preserveAspectRatio="xMidYMax meet" aria-hidden="true">` +
    `<defs><radialGradient id="vuGlow-${id}" cx="50%" cy="95%" r="85%"><stop offset="0%" stop-color="#fef08a" stop-opacity=".85"/><stop offset="48%" stop-color="#f59e0b" stop-opacity=".42"/><stop offset="100%" stop-color="#451a03" stop-opacity="0"/></radialGradient></defs>` +
    `<rect x="0" y="0" width="140" height="84" fill="url(#vuGlow-${id})"/>` +
    `<path d="M 22 60 A 58 58 0 0 1 94 26" fill="none" stroke="rgba(254,243,199,.68)" stroke-width="1.6"/>` +
    `<path d="M 94 26 A 58 58 0 0 1 118 60" fill="none" stroke="#f87171" stroke-width="2.6"/>` +
    `<g stroke="rgba(254,243,199,.78)" stroke-width="1.2">` +
    `<line x1="25" y1="54" x2="29" y2="57"/><line x1="39" y1="36" x2="42" y2="40"/><line x1="58" y1="25" x2="60" y2="30"/><line x1="79" y1="24" x2="78" y2="29"/><line x1="99" y1="31" x2="96" y2="35"/><line x1="115" y1="50" x2="111" y2="53"/>` +
    `</g>` +
    `<text x="70" y="47" text-anchor="middle" fill="rgba(254,243,199,.72)" font-family="JetBrains Mono,monospace" font-size="9" font-weight="700">VU</text>` +
    `<g class="as-vu-needle" data-vu-needle="${id}" style="transform:rotate(-42deg)">` +
    `<line x1="70" y1="76" x2="70" y2="18" stroke="#fef3c7" stroke-width="1.7" stroke-linecap="round"/>` +
    `</g>` +
    `<circle cx="70" cy="76" r="5" fill="#1c1917" stroke="rgba(254,243,199,.55)" stroke-width="1.2"/>` +
    `</svg>` +
    `<div class="as-vu-tag"><span>${label}</span><span>-20 · 0 · +3</span></div>` +
    `</div>`;

  const dotIconSvg = (kind) => {
    const color = kind === "eq" ? "#f97316" : kind === "comp" ? "#ec4899" : "#38bdf8";
    const dots = kind === "eq"
      ? [[7,17],[11,13],[15,10],[19,14],[23,9]]
      : kind === "comp"
        ? [[8,10],[15,10],[22,10],[8,16],[15,16],[22,16],[11,22],[19,22]]
        : [[15,7],[11,12],[19,12],[7,17],[15,17],[23,17],[15,23]];
    return `<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">${dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="${color}"/>`).join("")}</svg>`;
  };

  hostEl.innerHTML = STYLE +
    `<main class="as-studio-shell${embedded ? " is-embedded" : ""}" data-testid="audio-studio-shell">` +
    (embedded ? "" :
      `<header class="as-topbar as-rack-screws"><div class="as-top-left">` +
      `<button type="button" class="as-back" aria-label="Back"><i class="fa-solid fa-arrow-left"></i></button>` +
      `<div class="as-brand-icon" aria-hidden="true"><i class="fa-solid fa-wave-square"></i></div>` +
      `<div class="as-heading"><div class="as-heading-row"><h1>Audio Remix Studio</h1><span class="as-save-pill is-saved" data-as-save-status title="Session saved to local storage"><i class="fa-solid fa-check"></i><span>Saved</span></span></div><p>${htmlEscape(saved.name)} · Multitrack Stem Console</p></div></div>` +
      `<div class="as-top-actions">` +
      `<button type="button" class="as-btn as-btn-save-session" title="Save session immediately"><i class="fa-solid fa-floppy-disk"></i> <span>Save</span></button>` +
      `<button type="button" class="as-btn as-btn-icon as-restore-session" title="Restore last saved session" aria-label="Restore last saved session"><i class="fa-solid fa-clock-rotate-left"></i></button>` +
      `<button type="button" class="as-btn as-btn-record as-rec-btn"><i class="fa-solid fa-microphone"></i> <span>Record voice</span></button>` +
      `<button type="button" class="as-btn as-btn-primary as-import"><i class="fa-solid fa-plus"></i> Add songs</button>` +
      `<button type="button" class="as-btn as-fullscreen-toggle" data-as-fullscreen aria-label="Enter full screen" aria-pressed="false" title="Enter full screen"><i class="fa-solid fa-expand"></i> Full screen</button>` +
      `<button type="button" class="as-btn as-device-alerts" data-as-device-alerts aria-label="Enable device completion alerts" title="Enable device completion alerts"><i class="fa-regular fa-bell"></i> Alerts</button>` +
      `<input class="as-file-input" type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.webm" multiple></div></header>`) +
    (embedded ?
      `<div class="as-topbar as-rack-screws" style="padding:11px 16px"><div class="as-top-left"><div class="as-brand-icon" style="width:36px;height:36px;flex:0 0 36px;font-size:14px"><i class="fa-solid fa-wave-square"></i></div><div class="as-heading"><div class="as-heading-row"><h1 style="font-size:16px">Audio Remix Studio</h1><span class="as-save-pill is-saved" data-as-save-status title="Session saved to local storage"><i class="fa-solid fa-check"></i><span>Saved</span></span></div><p>Max 5 songs · Stem split · Cut &amp; drag · 2-Pass AI blend</p></div></div><div class="as-top-actions">` +
      `<button type="button" class="as-btn as-btn-save-session" title="Save session immediately"><i class="fa-solid fa-floppy-disk"></i> <span>Save</span></button>` +
      `<button type="button" class="as-btn as-btn-icon as-restore-session" title="Restore last saved session" aria-label="Restore last saved session"><i class="fa-solid fa-clock-rotate-left"></i></button>` +
      `<button type="button" class="as-btn as-btn-record as-rec-btn"><i class="fa-solid fa-microphone"></i> <span>Record voice</span></button>` +
      `<button type="button" class="as-btn as-btn-primary as-import"><i class="fa-solid fa-plus"></i> Add songs</button>` +
      `<button type="button" class="as-btn as-fullscreen-toggle" data-as-fullscreen aria-label="Enter full screen" aria-pressed="false" title="Enter full screen"><i class="fa-solid fa-expand"></i> Full screen</button>` +
      `<button type="button" class="as-btn as-device-alerts" data-as-device-alerts aria-label="Enable device completion alerts" title="Enable device completion alerts"><i class="fa-regular fa-bell"></i> Alerts</button>` +
      `<input class="as-file-input" type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.webm" multiple></div></div>` : "") +

    /* ---- CONSOLE DECK: OLED SPECTRUM ANALYZER + TRANSPORT + DUAL VU BRIDGE ---- */
    `<section class="as-console-deck">` +
      `<div class="as-panel as-oled-unit as-rack-screws">` +
        `<div class="as-oled-screen">` +
          `<div class="as-oled-hud">` +
            `<span class="as-oled-title"><i class="fa-solid fa-wave-square" style="color:#38bdf8" aria-hidden="true"></i> Master Spectrum &amp; EQ Monitor</span>` +
            `<span class="as-oled-meta"><span class="as-oled-preset-code" data-as-oled-eq-label>Flat Studio</span><span data-as-oled-chain-label>EQ → COMP → SPACE</span></span>` +
          `</div>` +
          `<div class="as-oled-canvas-wrap">` +
            `<svg class="as-oled-svg" data-as-oled-svg viewBox="0 0 640 132" preserveAspectRatio="none" role="img" aria-label="Live master frequency spectrum and EQ curve"></svg>` +
          `</div>` +
          `<div class="as-oled-axis" aria-hidden="true"><span>20 Hz</span><span>60 Hz</span><span>250 Hz</span><span>1 kHz</span><span>4 kHz</span><span>12 kHz</span><span>20 kHz</span></div>` +
        `</div>` +
        `<div class="as-deck-transport">` +
          `<div class="as-transport-core">` +
            `<div class="as-transport-clock" aria-label="Playhead time"><small>POS</small><span class="as-deck-clock">00:00</span></div>` +
            `<button type="button" class="as-btn as-btn-icon as-undo" title="Undo" aria-label="Undo"><i class="fa-solid fa-rotate-left"></i></button>` +
            `<button type="button" class="as-btn as-btn-icon as-redo" title="Redo" aria-label="Redo"><i class="fa-solid fa-rotate-right"></i></button>` +
            `<button type="button" class="as-btn as-btn-icon as-restore-session" title="Restore last saved session" aria-label="Restore last saved session"><i class="fa-solid fa-clock-rotate-left"></i></button>` +
          `</div>` +
          `<div class="as-transport">` +
            `<button type="button" class="as-btn as-btn-dark as-play"><i class="fa-solid fa-play"></i> Play mix</button>` +
            `<button type="button" class="as-btn as-stop"><i class="fa-solid fa-stop"></i> Stop</button>` +
            `<button type="button" class="as-btn as-save-mix-proj"><i class="fa-solid fa-cloud-arrow-up"></i> Save to Project</button>` +
            `<button type="button" class="as-btn as-btn-primary as-export sp-iri-btn"><i class="fa-solid fa-download"></i> Export WAV</button>` +
          `</div>` +
        `</div>` +
      `</div>` +

      `<div class="as-panel as-vu-unit as-rack-screws">` +
        `<div class="as-vu-pair">${vuGaugeSvg("l", "CH L")}${vuGaugeSvg("r", "CH R")}</div>` +
        `<div class="as-bus-strip" aria-hidden="true"><span class="as-bus-strip-live"><span class="as-bus-led"></span>STEREO MASTER BUS</span><span>44.1 kHz · 24-BIT</span></div>` +
        `<section class="as-summary" aria-label="Session telemetry">` +
          `<div class="as-metric"><span class="as-metric-label">Songs</span><strong class="as-metric-value as-track-count">0 / 5</strong><small class="as-metric-note as-rec-count">0 voice takes</small></div>` +
          `<div class="as-metric"><span class="as-metric-label">Timeline</span><strong class="as-metric-value as-duration">00:00</strong><small class="as-metric-note as-mode-note">Layered mix</small></div>` +
          `<div class="as-metric"><span class="as-metric-label">AI Engine</span><strong class="as-metric-value as-ai-stage">Ready</strong><small class="as-metric-note as-ai-note">Pass 1 ready</small></div>` +
          `<div class="as-metric"><span class="as-metric-label">Peak</span><strong class="as-metric-value as-peak">— dB</strong><small class="as-metric-note as-sample-rate">44.1 kHz</small></div>` +
        `</section>` +
      `</div>` +
    `</section>` +

    /* ---- MODULAR MASTERING & FX RACK WITH PATCH CABLES ---- */
    `<section class="as-panel as-master-rack" aria-label="Mastering and effects rack">` +
      `<div class="as-patch-bay" aria-hidden="true">` +
        `<span class="as-patch-jack"></span><span class="as-patch-jack"></span><span class="as-patch-jack"></span><span class="as-patch-jack"></span>` +
        `<svg class="as-patch-svg" viewBox="0 0 46 180" preserveAspectRatio="none">` +
          `<path data-patch-cable="eq-comp" d="M 23 24 C -4 44, -4 62, 23 72" fill="none" stroke="#f97316" stroke-width="2.6" stroke-linecap="round"/>` +
          `<path data-patch-cable="comp-space" d="M 23 72 C 48 92, 48 110, 23 120" fill="none" stroke="#ec4899" stroke-width="2.6" stroke-linecap="round"/>` +
          `<path data-patch-cable="space-out" d="M 23 120 C -2 138, -2 150, 23 158" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/>` +
        `</svg>` +
      `</div>` +
      `<div class="as-fx-modules">` +
        /* Module 1: Tone EQ */
        `<div class="as-fx-mod" data-fx-mod="eq">` +
          `<div class="as-fx-mod-head">` +
            `<div class="as-fx-brand"><div class="as-fx-icon">${dotIconSvg("eq")}</div><div class="as-fx-title"><strong>01 · Tone EQ</strong><span data-as-eq-sub>Transparent reference</span></div></div>` +
            `<button type="button" class="as-fx-power is-on" data-fx-toggle="eq" aria-pressed="true" aria-label="Toggle Tone EQ module" title="Bypass Tone EQ"><i class="fa-solid fa-power-off"></i></button>` +
          `</div>` +
          `<div class="as-eq-grid" role="group" aria-label="EQ curve presets">` +
            `<button type="button" class="as-eq-chip is-active" data-eq-preset="flat">Flat</button>` +
            `<button type="button" class="as-eq-chip" data-eq-preset="warm">Warm</button>` +
            `<button type="button" class="as-eq-chip" data-eq-preset="air">Air</button>` +
            `<button type="button" class="as-eq-chip" data-eq-preset="club">Club</button>` +
          `</div>` +
          `<div class="as-eq-native-wrap"><select class="as-select as-eq-select" aria-label="EQ Preset"><option value="flat">Flat Studio</option><option value="warm">Warm Analog Punch</option><option value="air">Vocal Air &amp; Presence</option><option value="club">Club Sub &amp; Air</option></select></div>` +
          `<div class="as-tube-glow"><span>Analog Stage</span><span class="as-tube-bulb" data-as-tube-bulb aria-hidden="true"></span></div>` +
        `</div>` +
        /* Module 2: Dynamics / Compressor */
        `<div class="as-fx-mod" data-fx-mod="comp">` +
          `<div class="as-fx-mod-head">` +
            `<div class="as-fx-brand"><div class="as-fx-icon">${dotIconSvg("comp")}</div><div class="as-fx-title"><strong>02 · Dynamics</strong><span data-as-comp-sub>Glue compressor</span></div></div>` +
            `<button type="button" class="as-fx-power is-on" data-fx-toggle="comp" aria-pressed="true" aria-label="Toggle Dynamics Compressor module" title="Bypass Dynamics"><i class="fa-solid fa-power-off"></i></button>` +
          `</div>` +
          `<div class="as-fx-scope"><svg data-as-comp-svg viewBox="0 0 128 56" preserveAspectRatio="none" aria-hidden="true"></svg></div>` +
          `<div class="as-fx-controls">` +
            `<div class="as-knob-wrap" style="--knob-color:#ec4899">` +
              `<button type="button" class="as-knob" data-knob="comp" role="slider" aria-label="Compressor amount" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" title="Drag vertically or scroll to adjust compression. Double-click to reset.">` +
                `<svg viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="23" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="3.5" stroke-dasharray="108 38" stroke-dashoffset="-19" stroke-linecap="round"/><circle data-knob-arc="comp" cx="27" cy="27" r="23" fill="none" stroke="#ec4899" stroke-width="3.5" stroke-dasharray="54 145" stroke-dashoffset="-19" stroke-linecap="round"/></svg>` +
                `<span class="as-knob-cap" data-knob-cap="comp"></span>` +
              `</button>` +
              `<div class="as-knob-readout"><strong data-as-comp-val>50%</strong><small data-as-comp-ratio>5.5:1 · -18 dB</small><input type="range" class="as-comp-input as-knob-sr" min="0" max="1" step="0.05" value="0.5" aria-label="Compressor intensity"></div>` +
            `</div>` +
          `</div>` +
        `</div>` +
        /* Module 3: Space / Reverb */
        `<div class="as-fx-mod" data-fx-mod="space">` +
          `<div class="as-fx-mod-head">` +
            `<div class="as-fx-brand"><div class="as-fx-icon">${dotIconSvg("space")}</div><div class="as-fx-title"><strong>03 · Space</strong><span data-as-space-sub>Room tail &amp; depth</span></div></div>` +
            `<button type="button" class="as-fx-power is-on" data-fx-toggle="space" aria-pressed="true" aria-label="Toggle Space Reverb module" title="Bypass Space"><i class="fa-solid fa-power-off"></i></button>` +
          `</div>` +
          `<div class="as-fx-scope"><svg data-as-space-svg viewBox="0 0 128 56" preserveAspectRatio="none" aria-hidden="true"></svg></div>` +
          `<div class="as-fx-controls">` +
            `<div class="as-knob-wrap" style="--knob-color:#38bdf8">` +
              `<button type="button" class="as-knob" data-knob="space" role="slider" aria-label="Space reverb amount" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20" title="Drag vertically or scroll to adjust reverb. Double-click to reset.">` +
                `<svg viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="23" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="3.5" stroke-dasharray="108 38" stroke-dashoffset="-19" stroke-linecap="round"/><circle data-knob-arc="space" cx="27" cy="27" r="23" fill="none" stroke="#38bdf8" stroke-width="3.5" stroke-dasharray="22 145" stroke-dashoffset="-19" stroke-linecap="round"/></svg>` +
                `<span class="as-knob-cap" data-knob-cap="space"></span>` +
              `</button>` +
              `<div class="as-knob-readout"><strong data-as-space-val>20%</strong><small data-as-space-decay>1.1s tail</small><input type="range" class="as-reverb-input as-knob-sr" min="0" max="1" step="0.05" value="0.2" aria-label="Space reverb intensity"></div>` +
            `</div>` +
          `</div>` +
        `</div>` +
      `</div>` +
      `<div class="as-master-out">` +
        `<div class="as-master-out-head"><span>MASTER BUS OUT</span><span>24-BIT</span></div>` +
        `<div class="as-meter-readouts">` +
          `<span class="as-metric-pill" title="Integrated Loudness (LUFS)"><span class="as-mp-key">LUFS</span><span class="as-lufs-val">— LUFS</span></span>` +
          `<span class="as-metric-pill" title="RMS loudness"><span class="as-mp-key">RMS</span><span class="as-rms-val">— dB RMS</span></span>` +
          `<span class="as-metric-pill" title="True Peak ceiling"><span class="as-mp-key">TRUE PK</span><span class="as-truepeak-val">— dB TP</span></span>` +
        `</div>` +
        `<div class="as-rack-actions">` +
          `<button type="button" class="as-btn as-export-stems sp-iri-btn-dark" title="Export individual stem tracks"><i class="fa-solid fa-folder-tree"></i> Export Stems</button>` +
          `<button type="button" class="as-btn as-export-json" title="Export session JSON backup"><i class="fa-solid fa-file-code"></i> Session JSON</button>` +
        `</div>` +
      `</div>` +
    `</section>` +

    /* ---- ARRANGEMENT & AI STEM ENGINE BAR ---- */
    `<section class="as-panel as-workbar"><div class="as-arrange"><div><span class="as-control-label">Arrangement</span><div class="as-mode-switch"><button type="button" class="as-mode is-active" data-mode="layer">Layered mix</button><button type="button" class="as-mode" data-mode="sequence">Song sequence</button></div></div>` +
      `<label class="as-crossfade"><span class="as-control-label">Crossfade</span><span class="as-crossfade-row"><input class="as-crossfade-input" type="range" min="0" max="20" step="0.5" value="4"><output class="as-crossfade-value">4s</output></span></label>` +
      `<label class="as-crossfade as-stem-model-label" title="AI separation creates independent instrument stems. Studio Quality 6-Stem is the default; Quick Preview is a non-AI approximation."><span class="as-control-label">AI stem separation</span><select class="as-select as-separation-model" aria-label="AI stem separation model"><option value="htdemucs_6s">AI · Demucs 6-Stem (self-hosted worker)</option><option value="htdemucs_ft">AI · Demucs 4-Stem (self-hosted worker)</option><option value="scnet">AI Local · SCNet (4 stems · on device)</option><option value="fast_preview">No-AI Quick Preview · approximate (instant)</option></select></label>` +
      `<label class="as-ai-toggle" title="Auto-align tempo & polish edited seams on Play"><input type="checkbox" class="as-ai-check" checked><span>2-Pass AI Blend</span></label></div></section>` +

    /* ---- MULTITRACK STEM & CUT TIMELINE ---- */
    `<section class="as-panel as-editor" data-testid="audio-editor">` +
      `<div class="as-fs-bar">` +
        `<div class="as-fs-group"><button type="button" class="as-tool-btn as-fs-exit"><i class="fa-solid fa-compress"></i> Exit Fullscreen</button><button type="button" class="as-btn as-btn-dark as-fs-play" style="min-height:36px;padding:6px 12px"><i class="fa-solid fa-play"></i> Play</button><button type="button" class="as-btn as-btn-record as-fs-rec" style="min-height:36px;padding:6px 12px"><i class="fa-solid fa-microphone"></i> Rec</button></div>` +
        `<div class="as-fs-group"><button type="button" class="as-tool-btn as-fs-cut"><i class="fa-solid fa-scissors"></i> Cut</button><button type="button" class="as-tool-btn is-danger as-fs-del"><i class="fa-solid fa-eraser"></i> Remove</button><button type="button" class="as-tool-btn as-fs-zout">−</button><button type="button" class="as-tool-btn as-fs-zin">+</button></div>` +
      `</div>` +
      `<div class="as-editor-head"><div class="as-editor-title"><i class="fa-solid fa-sliders" style="color:#f97316" aria-hidden="true"></i><div><h2>Multitrack stem &amp; cut timeline</h2><p>Pick stems per song on the left · Tap ruler to place playhead · Cut, remove gaps &amp; drag segments.</p></div></div>` +
      `<div class="as-editor-tools">` +
        `<button type="button" class="as-tool-btn as-cut-btn" title="Split clip at playhead"><i class="fa-solid fa-scissors"></i> Cut at Playhead</button>` +
        `<button type="button" class="as-tool-btn is-danger as-del-clip-btn" title="Delete selected segment and leave a silence gap" disabled><i class="fa-solid fa-eraser"></i> Delete Segment</button>` +
        `<button type="button" class="as-tool-btn as-snap-btn is-active" title="Snap dragged segments to 0.25s grid"><i class="fa-solid fa-magnet"></i> Snap</button>` +
        `<div class="as-zoom-group" aria-label="Timeline zoom"><button type="button" class="as-zoom-out" aria-label="Zoom out">−</button><span class="as-zoom-val">76px/s</span><button type="button" class="as-zoom-in" aria-label="Zoom in">+</button></div>` +
      `</div></div>` +
      `<div class="as-timeline-scroll" data-testid="timeline-scroll"><div class="as-timeline-content"><div class="as-timeline-head"><div class="as-track-head-label"><span>SONG STEMS &amp; MIX</span><span class="as-gutter-count">0/5</span></div><div class="as-ruler"></div></div><div class="as-playhead"></div>` +
      `<div class="as-track-rows"><div class="as-empty"><div><div class="as-empty-icon"><i class="fa-solid fa-wave-square"></i></div><h3>Session bay armed and ready</h3><p>Import up to 5 tracks to unlock color-coded stem lanes, live spectrum analysis, and seamless 2-pass mixing — or record live vocals directly to the timeline.</p><div class="as-empty-actions"><button type="button" class="as-btn as-btn-primary as-empty-add"><i class="fa-solid fa-plus"></i> Import first song</button><button type="button" class="as-btn as-btn-record as-empty-rec"><i class="fa-solid fa-microphone"></i> Record voice</button></div></div></div></div></div></div></section>` +
    `<footer class="as-panel as-bottom"><div class="as-status" role="status"><i class="as-status-dot"></i><span class="as-status-text">Ready. Import up to 5 songs or record voice.</span></div><div class="as-master"><span class="as-play-time">00:00</span><div class="as-meter"><div class="as-meter-fill"></div></div><span>MASTER</span></div></footer></main>`;

  const root = hostEl.querySelector(".as-studio-shell");
  if (!root) return null;
  const $ = (s) => root.querySelector(s);
  const project = createAudioProject();
  const history = createHistory(project);
  const loaded = new Set(), projectAudioIds = new Set(), excluded = new Set(), autoSeparateIds = new Set();
  const sourceCache = new Map(); // sourceId -> { channels, stems, sampleRate, aiFeatures }
  const settingsKey = `sp-audio-mix:${projectId}`;

  let ctx = null, source = null, rendered = null, playing = false, startedAt = 0, offset = 0, raf = 0;
  let sliderDragging = false, mode = "layer", duration = 0;
  let pxPerSec = 76, snapEnabled = true, isFullscreen = false;
  let selectedClip = null; // { trackId, clipId }
  let aiEnabled = true, hasPlayedPass1 = false, editsPendingPass2 = false, lastAiPass = 0, detectedAnchorBpm = null;
  let saveTimer = 0, initialLoadDone = false, destroyed = false, lastSyncedSessionAt = 0, sessionDirty = false, savePromise = null;
  let currentSessionId = `as_sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let sessionCreatedAt = Date.now();
  let lastSavedAtMs = 0;
  const missingAssetsSet = new Set();

  // Voice recording runtime state
  let micRecording = false, micStream = null, micNode = null, micSource = null, micChunks = [], micRecTimer = 0, micRecStartMs = 0;

  const setSaveStatus = (state) => {
    const pill = root.querySelector("[data-as-save-status]");
    if (pill) {
      pill.className = `as-save-pill is-${state}`;
      if (state === "saving") {
        pill.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i><span>Saving…</span>';
      } else if (state === "error") {
        pill.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i><span>Save error</span>';
      } else {
        const timeStr = lastSavedAtMs ? new Date(lastSavedAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
        pill.innerHTML = '<i class="fa-solid fa-check"></i><span>Saved</span>';
        if (timeStr) pill.setAttribute("title", `Last saved at ${timeStr}`);
      }
    }
    onSaveStatus?.(state);
  };

  const getTrackGutter = () => {
    if (isFullscreen && window.innerWidth <= 700) return 168;
    if (window.innerWidth <= 680) return 246;
    return 304;
  };

  const status = (msg, state) => {
    const dot = $(".as-status-dot");
    if (dot) dot.className = "as-status-dot" + (state === "working" ? " is-working" : state === "good" ? " is-good" : "");
    const txt = $(".as-status-text");
    if (txt) txt.textContent = msg;
  };

  const BENCHMARK_STORAGE_KEY = "sp_audio_stem_benchmarks_v1";
  const trackSeparationState = new Map(); // sourceId -> { state, label, detail, model, mode, failureKind, failureStage, error, canRetry, canSwitchMode, predictionId }
  const activeSeparationAbort = new Map(); // sourceId -> AbortController
  const resumingJobIds = new Set();
  const inFlightSourceIds = new Set();

  const updateTrackStateUi = (sourceId, targetPanel = null) => {
    if (!sourceId || destroyed) return;
    const panel = targetPanel || root.querySelector(`.as-stem-box[data-source-id="${CSS.escape(sourceId)}"]`);
    if (!panel) return;
    const info = trackSeparationState.get(sourceId);
    const statusBox = panel.querySelector(".as-stem-status");
    if (!statusBox) return;
    if (!info) {
      statusBox.hidden = true;
      return;
    }
    statusBox.hidden = false;
    const isWorking = [
      PROCESSING_STATES.PREPARING_AUDIO,
      PROCESSING_STATES.LOADING_MODEL,
      PROCESSING_STATES.SEPARATING,
      PROCESSING_STATES.SAVING_STEMS,
      PROCESSING_STATES.RESTORING_CACHED_STEMS,
    ].includes(info.state);
    const isError = info.state === PROCESSING_STATES.RECOVERABLE_FAILURE || info.state === PROCESSING_STATES.PERMANENT_FAILURE;
    const isGood = info.state === PROCESSING_STATES.COMPLETED;
    statusBox.className = "as-stem-status" + (isWorking ? " is-working" : isError ? " is-error" : isGood ? " is-good" : "");
    const title = PROCESSING_STATE_LABELS[info.state] || "Ready";
    const meta = getSeparationModelMeta(info.model || "scnet");
    statusBox.innerHTML =
      `<strong>${htmlEscape(title)} · ${htmlEscape(meta.shortLabel)}</strong>` +
      (info.detail ? `<span>${htmlEscape(info.detail)}</span>` : "");
  };

  const setTrackSeparationState = (sourceId, next, { redraw = false } = {}) => {
    if (!sourceId) return;
    const prev = trackSeparationState.get(sourceId) || {};
    const merged = { ...prev, ...next };
    trackSeparationState.set(sourceId, merged);
    if (merged.state === PROCESSING_STATES.COMPLETED && prev.state !== PROCESSING_STATES.COMPLETED) {
      const track = project.tracks.find((item) => item.id === sourceId);
      notifyDeviceOperation({ title: "Audio stems ready", body: (track?.name || "Your track") + " has finished separation and is ready in the timeline.", tag: "audio-stems-" + sourceId, route: "#room", tool: "audio-remix" });
    }
    if (redraw) redrawTimeline();
    else updateTrackStateUi(sourceId);
  };

  const decodeStemBlob = async (blob) => {
    const buffer = await audio().decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice());
    if (!channels[0]?.length) throw new Error("Decoded stem contained zero audio samples.");
    return { channels, sampleRate: buffer.sampleRate, duration: buffer.duration };
  };

  const decodeFileDurationSec = async (file) => {
    let tempCtx = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return 0;
      tempCtx = new AC();
      const decoded = await tempCtx.decodeAudioData(await file.arrayBuffer());
      return Number.isFinite(decoded?.duration) ? decoded.duration : 0;
    } catch {
      return 0;
    } finally {
      if (tempCtx && tempCtx.state !== "closed") {
        await tempCtx.close().catch(() => {});
      }
    }
  };

  const resampleChannels = (channels, fromRate, toRate) => {
    if (!fromRate || !toRate || Math.abs(fromRate - toRate) < 1) return channels;
    const nextLength = Math.max(1, Math.round(channels[0].length * toRate / fromRate));
    return channels.map((input) => {
      const output = new Float32Array(nextLength);
      const ratio = fromRate / toRate;
      for (let i = 0; i < nextLength; i++) {
        const position = i * ratio;
        const left = Math.min(input.length - 1, Math.floor(position));
        const right = Math.min(input.length - 1, left + 1);
        const mix = position - left;
        output[i] = input[left] * (1 - mix) + input[right] * mix;
      }
      return output;
    });
  };

  const readBenchmarks = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(BENCHMARK_STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const recordStemBenchmark = (details = {}) => {
    const entry = createStemBenchmarkEntry(details);
    try {
      const previous = readBenchmarks();
      localStorage.setItem(BENCHMARK_STORAGE_KEY, JSON.stringify([entry, ...previous].slice(0, 40)));
    } catch { /* local benchmark history is optional */ }
    try {
      window.dispatchEvent(new CustomEvent("sp:audio-benchmark", { detail: entry }));
    } catch { /* ignore */ }
    return entry;
  };

  const readStorageManifest = async (storage, userId, sourceId, model) => {
    try {
      const path = stemManifestPath(userId, projectId, sourceId, model);
      const { data, error } = await storage.createSignedUrl(path, 120);
      if (error || !data?.signedUrl) return null;
      const res = await fetch(data.signedUrl, { cache: "no-store" });
      if (!res.ok) return null;
      const parsed = JSON.parse(await res.text());
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  };

  const writeStorageManifest = async (storage, userId, manifest) => {
    const path = stemManifestPath(userId, projectId, manifest.sourceId, manifest.model);
    const payload = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/octet-stream" });
    const uploaded = await storage.upload(path, payload, {
      upsert: true,
      contentType: "application/octet-stream",
      cacheControl: "31536000",
    });
    if (uploaded.error) {
      throw new Error("Stems uploaded, but completion manifest could not be saved: " + uploaded.error.message);
    }
    return path;
  };

  const inspectExistingStemsInStorage = async (storage, userId, sourceId, model) => {
    const manifest = await readStorageManifest(storage, userId, sourceId, model);
    const manifestCheck = validateStemCompletionManifest(manifest, { projectId, sourceId, model });
    let listedNames = new Set();
    const listedSizes = {};
    try {
      const folder = stemFolderPrefix(userId, projectId, sourceId, model);
      const { data } = await storage.list(folder, { limit: 20 });
      if (Array.isArray(data)) {
        for (const entry of data) {
          if (!entry?.name || String(entry.name).startsWith(".")) continue;
          const stemName = String(entry.name).replace(/\.wav$/i, "");
          listedNames.add(stemName);
          const sz = Number(entry?.metadata?.size || 0);
          if (sz > 0) listedSizes[stemName] = sz;
        }
      }
    } catch {
      listedNames = new Set();
    }

    if (manifestCheck.valid && listedNames.size === 0) {
      // storage.list might be empty if policy/listing isn't enabled; trust manifest storagePaths and verify on sign/fetch
      manifest.availableStems.forEach((s) => listedNames.add(s));
    }

    const missingStems = getMissingStemNames(listedNames.size ? listedNames : manifest?.storagePaths, model);
    return {
      manifest,
      manifestValid: manifestCheck.valid,
      existingStemNames: listedNames,
      existingStemSizes: listedSizes,
      missingStems,
    };
  };

  const loadStemsForModelFromStorage = async (storage, userId, sourceId, model, targetSampleRate) => {
    const names = hostedStemNames(model);
    const inspection = await inspectExistingStemsInStorage(storage, userId, sourceId, model);
    // If manifest explicitly says incomplete/partial/failed or folder listing confirms missing stems, skip full download
    if (inspection.manifest && !inspection.manifestValid && inspection.missingStems.length > 0) {
      return null;
    }

    const urls = await Promise.all(names.map(async (name) => {
      const path = inspection.manifest?.storagePaths?.[name] || stemAssetPath(userId, projectId, sourceId, model, name);
      const { data, error } = await storage.createSignedUrl(path, 3600);
      return error || !data?.signedUrl ? null : { name, path, url: data.signedUrl };
    }));
    if (urls.some((item) => !item)) return null;

    const map = stemKeyMap(model);
    const storagePaths = {};
    const stemSizes = {};
    let decodedRate = targetSampleRate || 44100;
    const decoded = await Promise.all(urls.map(async (item) => {
      const response = await fetch(item.url);
      if (!response.ok) throw new Error("A saved separated stem could not be downloaded.");
      const blob = await response.blob();
      const result = await decodeStemBlob(blob);
      decodedRate = result.sampleRate || decodedRate;
      storagePaths[item.name] = item.path;
      stemSizes[item.name] = blob.size;
      return [map[item.name], resampleChannels(result.channels, result.sampleRate, targetSampleRate || result.sampleRate)];
    }));

    // Backfill manifest if stems were saved before manifest tracking existed
    let manifest = inspection.manifest;
    if (!inspection.manifestValid) {
      manifest = buildStemCompletionManifest({
        sourceId,
        projectId,
        model,
        sampleRate: decodedRate,
        storagePaths,
        stemSizes,
        status: "complete",
      });
      writeStorageManifest(storage, userId, manifest).catch(() => {});
    }

    return {
      stems: Object.fromEntries(decoded),
      stemModel: model,
      stemLabels: stemLabelsForModel(model),
      availableStemKeys: Object.values(map),
      manifest,
      cached: true,
    };
  };

  const loadSavedStemAssets = async (sourceId, preferredModel, targetSampleRate, { probeAllModels = false } = {}) => {
    if (!sourceId) return null;
    const activeSession = await session();
    if (!activeSession?.user?.id) return null;
    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const userId = activeSession.user.id;

    const candidates = [];
    if (preferredModel) candidates.push(safeStemModel(preferredModel));
    if (probeAllModels) {
      for (const m of STEM_RESTORE_PROBE_ORDER) {
        if (!candidates.includes(m)) candidates.push(m);
      }
    }
    if (!candidates.length) candidates.push("scnet");

    for (const model of candidates) {
      const loadedModel = await loadStemsForModelFromStorage(storage, userId, sourceId, model, targetSampleRate);
      if (loadedModel) return loadedModel;
    }
    return null;
  };

  const fetchWithRetry = async (fn, retries = 2, baseDelayMs = 900) => {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fn(attempt);
      } catch (err) {
        lastError = err;
        if (err?.name === "AbortError" || attempt >= retries) throw err;
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * (attempt + 1)));
      }
    }
    throw lastError;
  };

  const completeHostedJobFromPrediction = async ({
    predictionId,
    model,
    sourceId,
    file = null,
    targetSampleRate = 44100,
    startedAt = performance.now(),
    initialJob = null,
    sourceDurationSec = 0,
    sourceUploadMs = 0,
  }) => {
    const activeSession = await session();
    if (!activeSession?.user?.id || !activeSession.access_token) {
      throw new Error("Sign in to SP-Flow to resume Studio Quality cloud separation.");
    }
    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const userId = activeSession.user.id;
    const meta = getSeparationModelMeta(model);

    let job = initialJob || { predictionId, status: "processing" };
    let pollMs = 0;
    let currentStage = PROCESSING_STATES.SEPARATING;

    try {
      const pollStartedAt = performance.now();
      const deadline = Date.now() + 90 * 60 * 1000;
      let checks = 0;

      while (job.status !== "succeeded" && !job.providerUrlsReady && !(job.stems && !job.savedStems && !job.allStemsSaved)) {
        if (Date.now() >= deadline) {
          throw new Error("Studio Quality is still processing on cloud workers. Reopen this project later to resume without restarting.");
        }
        const waitMs = nextPollDelayMs(checks);
        await new Promise((resolve) => setTimeout(resolve, waitMs));

        const statusResult = await fetchWithRetry(async () => {
          const res = await client.functions.invoke("audio-separate", {
            body: { action: "status", predictionId },
          });
          if (res.error) throw new Error(res.error.message || "Could not read cloud separation progress.");
          return res.data || {};
        }, 2, 1000);

        job = statusResult;
        if (!job.ok) throw new Error(String(job.error || "Studio Quality failed."));
        if (job.status === "failed" || job.status === "canceled") {
          throw new Error(String(job.error || "Studio Quality failed."));
        }
        checks++;
        const nextDelaySec = (nextPollDelayMs(checks) / 1000).toFixed(1);
        const msg = `${meta.shortLabel} running · check ${checks} (${job.status || "processing"}, next in ${nextDelaySec}s)…`;
        status(msg, "working");
        setTrackSeparationState(sourceId, {
          state: PROCESSING_STATES.SEPARATING,
          model,
          mode: "hosted",
          detail: `Self-hosted Demucs ${job.status || "processing"} (check ${checks})`,
          predictionId,
        });
      }
      pollMs = Math.round(performance.now() - pollStartedAt);

      currentStage = PROCESSING_STATES.SAVING_STEMS;
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.SAVING_STEMS,
        model,
        mode: "hosted",
        detail: "Checking saved stems & uploading missing outputs…",
        predictionId,
      });

      const inspection = await inspectExistingStemsInStorage(storage, userId, sourceId, model);
      const names = hostedStemNames(model);
      const map = stemKeyMap(model);
      const mappedStems = {};
      const savedStoragePaths = {};
      const stemSizes = {};
      let downloadMs = 0;
      let stemUploadMs = 0;
      let decodeMs = 0;
      let resampleMs = 0;
      let detectedRate = targetSampleRate || 44100;

      for (const name of names) {
        const path = stemAssetPath(userId, projectId, sourceId, model, name);
        let blob = null;

        // Partial-upload recovery: reuse already-uploaded validated stem from storage when present
        if (inspection.existingStemNames.has(name)) {
          try {
            const { data: signedStem } = await storage.createSignedUrl(path, 300);
            if (signedStem?.signedUrl) {
              const existingRes = await fetch(signedStem.signedUrl);
              if (existingRes.ok) {
                const candidateBlob = await existingRes.blob();
                if (candidateBlob.size > 44) {
                  blob = candidateBlob;
                }
              }
            }
          } catch {
            blob = null;
          }
        }

        if (!blob) {
          status(`Downloading ${meta.shortLabel} ${name} stem…`, "working");
          const dlStart = performance.now();
          blob = await fetchWithRetry(async () => {
            const response = await client.functions.invoke("audio-separate", {
              body: { action: "download", predictionId, stem: name },
              responseType: "blob",
            });
            if (response.error) throw new Error(`Could not download ${name}: ${response.error.message}`);
            const downloadedBlob = response.data instanceof Blob
              ? response.data
              : response.data instanceof ArrayBuffer
                ? new Blob([response.data], { type: "audio/wav" })
                : null;
            if (!downloadedBlob?.size || downloadedBlob.size <= 44) {
              throw new Error(`The cloud worker returned an empty ${name} stem.`);
            }
            return downloadedBlob;
          }, 2, 1000);
          downloadMs += performance.now() - dlStart;

          status(`Saving ${meta.shortLabel} ${name} stem privately…`, "working");
          const upStart = performance.now();
          const saved = await fetchWithRetry(async () => {
            const res = await storage.upload(path, blob, {
              upsert: true,
              contentType: "audio/wav",
              cacheControl: "31536000",
            });
            if (res.error) throw new Error(`Could not save ${name} stem: ${res.error.message}`);
            return res;
          }, 1, 800);
          stemUploadMs += performance.now() - upStart;
          if (saved.error) throw new Error(`Could not save ${name} stem: ${saved.error.message}`);
        }

        const decStart = performance.now();
        const decodedStem = await decodeStemBlob(blob);
        decodeMs += performance.now() - decStart;
        detectedRate = decodedStem.sampleRate || detectedRate;
        if (!sourceDurationSec && decodedStem.duration > 0) {
          sourceDurationSec = decodedStem.duration;
        }

        const resStart = performance.now();
        mappedStems[map[name]] = resampleChannels(
          decodedStem.channels,
          decodedStem.sampleRate,
          targetSampleRate || decodedStem.sampleRate
        );
        resampleMs += performance.now() - resStart;

        savedStoragePaths[name] = path;
        stemSizes[name] = blob.size;
      }

      if (Object.keys(mappedStems).length !== names.length) {
        throw new Error("Not all Studio Quality stems were validated and saved.");
      }

      const manifest = buildStemCompletionManifest({
        sourceId,
        projectId,
        model,
        modelVersion: meta.version,
        sampleRate: detectedRate,
        storagePaths: savedStoragePaths,
        stemSizes,
        predictionId,
        status: "complete",
      });
      const manifestCheck = validateStemCompletionManifest(manifest, { projectId, sourceId, model });
      if (!manifestCheck.valid) {
        throw new Error(manifestCheck.reason || "Stem completion manifest validation failed.");
      }

      const manifestUpStart = performance.now();
      const manifestPath = await writeStorageManifest(storage, userId, manifest);
      stemUploadMs += performance.now() - manifestUpStart;

      // Update hosted job record with saved storage stem paths + manifest
      await client.functions.invoke("audio-separate", {
        body: {
          action: "complete",
          predictionId,
          savedStems: Object.fromEntries(
            Object.entries(savedStoragePaths).map(([stem, p]) => [stem, { path: p }])
          ),
          manifestPath,
        },
      }).catch(() => {});

      const totalMs = Math.round(performance.now() - startedAt);
      const benchmark = recordStemBenchmark({
        model,
        modelVersion: meta.version,
        sourceId,
        fileName: file?.name || "",
        sourceDurationSec,
        fileBytes: Number(file?.size) || 0,
        decodeMs,
        resampleMs,
        modelInitMs: 0,
        inferenceMs: pollMs,
        encodeMs: 0,
        uploadMs: sourceUploadMs + stemUploadMs,
        downloadMs,
        pollMs,
        totalMs,
        modelCached: Boolean(job.cached),
        cachedOutputsUsed: false,
        executionProvider: String(job.provider || "self-hosted-demucs"),
        browserInfo: detectBrowserExecutionInfo(),
        status: "completed",
      });

      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.COMPLETED,
        model,
        mode: "hosted",
        detail: `${names.length} stems saved (${(totalMs / 1000).toFixed(1)}s${benchmark.rtf ? `, RTF ${benchmark.rtf}x` : ""})`,
        predictionId,
        error: null,
      });

      return {
        stems: mappedStems,
        stemModel: model,
        stemLabels: stemLabelsForModel(model),
        availableStemKeys: Object.values(map),
        manifest,
        benchmark,
        cached: false,
      };
    } catch (error) {
      const classified = classifySeparationError(error, currentStage);
      recordStemBenchmark({
        model,
        modelVersion: meta.version,
        sourceId,
        fileName: file?.name || "",
        sourceDurationSec,
        fileBytes: Number(file?.size) || 0,
        totalMs: Math.round(performance.now() - startedAt),
        executionProvider: String(job.provider || "self-hosted-demucs"),
        browserInfo: detectBrowserExecutionInfo(),
        status: classified.kind,
        failureStage: classified.stage,
        error: classified.message,
      });
      setTrackSeparationState(sourceId, {
        state: classified.kind,
        model,
        mode: "hosted",
        detail: classified.message,
        failureKind: classified.kind,
        failureStage: classified.stage,
        error: classified.message,
        canRetry: classified.canRetry,
        canSwitchMode: classified.canSwitchMode,
        predictionId,
      });
      throw error;
    }
  };

  const separateAudioLocal = async (file, sourceId, model, targetSampleRate) => {
    const startedAt = performance.now();
    const meta = getSeparationModelMeta(model);
    const engineName = model === "fast_preview" ? "Quick Preview" : "SCNet";
    if (!sourceId || !projectId) throw new Error("Save the source song into this project before separating it.");
    if (file.size > meta.maxFileBytes) throw new Error("Local separation currently accepts source audio files up to 50 MB.");
    const activeSession = await session();
    if (!activeSession?.user?.id) throw new Error("Sign in to SP-Flow to save separated stems to your private project storage.");
    if (hasActiveSCNetJob()) {
      throw new Error("A local SCNet separation is already running. Wait or cancel it before starting another.");
    }

    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const userId = activeSession.user.id;
    const MODEL_SAMPLE_RATE = 44100;
    let stage = PROCESSING_STATES.PREPARING_AUDIO;
    let sourceDurationSec = 0;
    let decodeMs = 0;
    let resampleMs = 0;
    let encodeMs = 0;
    let uploadMs = 0;
    let localExecutionProvider = "wasm";
    let localWasmThreads = 1;
    let localEngineLabel = "WebAssembly · 1 thread";
    const localChunkDurationsMs = [];
    const formatRemainingMs = (value) => {
      const seconds = Math.max(0, Math.ceil(Number(value) / 1000));
      if (!seconds) return "finishing up";
      return seconds < 60 ? `~${seconds}s left` : `~${Math.ceil(seconds / 60)}m left`;
    };

    const controller = new AbortController();
    activeSeparationAbort.set(sourceId, controller);

    try {
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.PREPARING_AUDIO,
        model,
        mode: "local",
        detail: "Decoding & preparing stereo PCM…",
        error: null,
      }, { redraw: true });

      const decodeStart = performance.now();
      let decodeContext;
      let decoded;
      try {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextCtor) throw new Error("This browser does not support Web Audio decoding.");
        try { decodeContext = new AudioContextCtor({ sampleRate: MODEL_SAMPLE_RATE }); }
        catch { decodeContext = new AudioContextCtor(); }
        decoded = await decodeContext.decodeAudioData(await file.arrayBuffer());
      } catch (error) {
        throw new Error("Could not decode this song for local separation: " + error.message);
      } finally {
        if (decodeContext && decodeContext.state !== "closed") {
          await decodeContext.close().catch(() => {});
        }
      }
      decodeMs = Math.round(performance.now() - decodeStart);

      if (!decoded || !Number.isFinite(decoded.duration)) throw new Error("The browser could not read this audio file.");
      if (decoded.duration > meta.maxDurationSec) {
        throw new Error("Local separation currently supports tracks up to 8 minutes so each saved WAV stays within the project's 100 MB file limit.");
      }

      const resampleStart = performance.now();
      const sourceLeft = Float32Array.from(decoded.getChannelData(0));
      const sourceRight = decoded.numberOfChannels > 1
        ? Float32Array.from(decoded.getChannelData(1))
        : sourceLeft.slice();
      const modelChannels = resampleChannels([sourceLeft, sourceRight], decoded.sampleRate, MODEL_SAMPLE_RATE);
      decoded = null;
      // Capture duration BEFORE transferring ArrayBuffers to the worker!
      sourceDurationSec = modelChannels[0].length / MODEL_SAMPLE_RATE;
      resampleMs = Math.round(performance.now() - resampleStart);

      stage = PROCESSING_STATES.LOADING_MODEL;
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.LOADING_MODEL,
        model,
        mode: "local",
        detail: "Initializing SCNet ONNX runtime…",
      });
      status("Preparing local audio separation…", "working");

      const onLocalProgress = (progress) => {
          if (progress.stage === "preview") {
            stage = PROCESSING_STATES.SEPARATING;
            const detail = "Building quick spectral preview · no AI model download";
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model, mode: "local", detail });
            status(detail, "working");
          } else if (progress.stage === "model") {
            stage = PROCESSING_STATES.LOADING_MODEL;
            const detail = progress.cached
              ? "Loading SCNet from local browser cache…"
              : "Downloading SCNet model (~45 MB) & caching locally…";
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.LOADING_MODEL, model, mode: "local", detail });
            status(detail, "working");
          } else if (progress.stage === "model-fallback") {
            stage = PROCESSING_STATES.LOADING_MODEL;
            const detail = "WebGPU unavailable · switching to CPU WebAssembly…";
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.LOADING_MODEL, model, mode: "local", detail });
            status(detail, "working");
          } else if (progress.stage === "engine-ready") {
            localExecutionProvider = String(progress.executionProvider || "wasm");
            localWasmThreads = Math.max(1, Math.floor(Number(progress.wasmThreads) || 1));
            const summary = summarizeLocalChunkProgress({
              completedChunks: 0,
              totalChunks: 1,
              averageChunkMs: 0,
              executionProvider: localExecutionProvider,
              wasmThreads: localWasmThreads,
            });
            localEngineLabel = summary.engine;
            const detail = /webgpu/i.test(localExecutionProvider)
              ? "WebGPU preferred · CPU fallback may handle unsupported operations"
              : `CPU mode · ${localEngineLabel}`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.LOADING_MODEL, model, mode: "local", detail });
            status(`${engineName} ready · ${detail}`, "working");
          } else if (progress.stage === "stft") {
            stage = PROCESSING_STATES.SEPARATING;
            const summary = summarizeLocalChunkProgress({
              completedChunks: Math.max(0, Number(progress.chunk) - 1),
              totalChunks: progress.total,
              executionProvider: localExecutionProvider,
              wasmThreads: localWasmThreads,
            });
            const detail = `Preparing segment ${progress.chunk}/${progress.total} · ${summary.percent}%`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model, mode: "local", detail });
            status(`Preparing audio · ${detail} · ${localEngineLabel}`, "working");
          } else if (progress.stage === "stft-progress") {
            stage = PROCESSING_STATES.SEPARATING;
            const detail = `Analyzing segment ${progress.chunk}/${progress.total} · ${Math.max(0, Math.min(100, Number(progress.progress) || 0))}%`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model, mode: "local", detail });
            status(`${detail} · ${localEngineLabel}`, "working");
          } else if (progress.stage === "inference") {
            stage = PROCESSING_STATES.SEPARATING;
            const detail = `Running AI inference · segment ${progress.chunk}/${progress.total}`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model, mode: "local", detail });
            status(`${detail} · ${localEngineLabel}`, "working");
          } else if (progress.stage === "chunk-complete") {
            const completedDuration = Math.max(0, Number(progress.durationMs) || 0);
            if (completedDuration > 0) localChunkDurationsMs.push(completedDuration);
            const recentDurations = localChunkDurationsMs.slice(-5);
            const averageChunkMs = recentDurations.length
              ? recentDurations.reduce((sum, duration) => sum + duration, 0) / recentDurations.length
              : 0;
            const summary = summarizeLocalChunkProgress({
              completedChunks: progress.chunk,
              totalChunks: progress.total,
              averageChunkMs,
              executionProvider: localExecutionProvider,
              wasmThreads: localWasmThreads,
            });
            const eta = summary.estimatedRemainingMs > 0
              ? ` · ${formatRemainingMs(summary.estimatedRemainingMs)}`
              : "";
            const detail = `Segment ${summary.completed}/${summary.total} · ${summary.percent}%${eta} · ${summary.engine}`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model, mode: "local", detail });
            status(`${engineName} · ${detail}`, "working");
          }
      };

      const result = model === "fast_preview"
        ? await separateInstantPreviewInBrowser(modelChannels, { signal: controller.signal, sampleRate: MODEL_SAMPLE_RATE, onProgress: onLocalProgress })
        : await separateSCNetInBrowser(modelChannels, { signal: controller.signal, onProgress: onLocalProgress });

      stage = PROCESSING_STATES.SAVING_STEMS;
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.SAVING_STEMS,
        model,
        mode: "local",
        detail: "Validating & saving stems to private storage…",
      });

      const localInspection = await inspectExistingStemsInStorage(storage, userId, sourceId, model).catch(() => ({
        existingStemNames: new Set(),
        existingStemSizes: {},
      }));
      const names = hostedStemNames(model);
      const map = stemKeyMap(model);
      const mappedStems = {};
      const savedStoragePaths = {};
      const stemSizes = {};

      for (const name of names) {
        if (controller.signal.aborted) {
          const abortErr = new Error("Local audio separation canceled.");
          abortErr.name = "AbortError";
          throw abortErr;
        }
        const pair = result.stems[name];
        if (!pair || !pair[0]?.length || !pair[1]?.length) {
          throw new Error("The separator did not return valid stereo data for the " + name + " stem.");
        }
        status("Encoding & saving the " + name + " stem privately…", "working");
        const encStart = performance.now();
        const wav = encodeWav(pair, MODEL_SAMPLE_RATE);
        encodeMs += performance.now() - encStart;

        const blob = new Blob([wav], { type: "audio/wav" });
        const path = stemAssetPath(userId, projectId, sourceId, model, name);
        const alreadySameSize = localInspection.existingStemNames?.has(name) &&
          Number(localInspection.existingStemSizes?.[name]) === blob.size;
        if (!alreadySameSize) {
          const upStart = performance.now();
          const saved = await fetchWithRetry(async () => {
            const res = await storage.upload(path, blob, {
              upsert: true,
              contentType: "audio/wav",
              cacheControl: "31536000",
            });
            if (res.error) throw new Error("Local separation finished, but the " + name + " stem could not be saved: " + res.error.message);
            return res;
          }, 1, 700);
          uploadMs += performance.now() - upStart;
          if (saved.error) throw new Error("Local separation finished, but the " + name + " stem could not be saved: " + saved.error.message);
        }

        savedStoragePaths[name] = path;
        stemSizes[name] = blob.size;
        const rsStart = performance.now();
        mappedStems[map[name]] = resampleChannels(pair, MODEL_SAMPLE_RATE, targetSampleRate || MODEL_SAMPLE_RATE);
        resampleMs += Math.round(performance.now() - rsStart);
      }

      if (Object.keys(mappedStems).length !== names.length) {
        throw new Error("Not all separated stems were saved.");
      }

      const manifest = buildStemCompletionManifest({
        sourceId,
        projectId,
        model,
        modelVersion: result.modelVersion || meta.version,
        sampleRate: MODEL_SAMPLE_RATE,
        storagePaths: savedStoragePaths,
        stemSizes,
        status: "complete",
      });
      const manifestCheck = validateStemCompletionManifest(manifest, { projectId, sourceId, model });
      if (!manifestCheck.valid) throw new Error(manifestCheck.reason || "Local stem manifest validation failed.");

      const manifestUpStart = performance.now();
      await writeStorageManifest(storage, userId, manifest);
      uploadMs += performance.now() - manifestUpStart;

      const totalMs = Math.round(performance.now() - startedAt);
      const workerMetrics = result.metrics || {};
      const benchmark = recordStemBenchmark({
        model,
        modelVersion: result.modelVersion || meta.version,
        sourceId,
        fileName: file?.name || "",
        sourceDurationSec,
        fileBytes: Number(file?.size) || 0,
        decodeMs,
        resampleMs,
        modelInitMs: workerMetrics.modelInitMs || 0,
        stftMs: workerMetrics.stftMs || 0,
        inferenceMs: workerMetrics.inferenceMs || 0,
        istftMs: workerMetrics.istftMs || 0,
        encodeMs,
        uploadMs,
        totalMs,
        modelCached: Boolean(workerMetrics.modelCached),
        cachedOutputsUsed: false,
        executionProvider: workerMetrics.executionProvider || (model === "fast_preview" ? "cpu-preview" : "wasm"),
        browserInfo: {
          ...detectBrowserExecutionInfo(),
          wasmThreads: workerMetrics.wasmThreads || 1,
          crossOriginIsolated: Boolean(workerMetrics.crossOriginIsolated),
        },
        status: "completed",
      });

      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.COMPLETED,
        model,
        mode: "local",
        detail: `${engineName} · ${names.length} stems saved (${(totalMs / 1000).toFixed(1)}s${benchmark.rtf ? `, RTF ${benchmark.rtf}x` : ""})`,
        error: null,
      });

      return {
        stems: mappedStems,
        stemModel: model,
        stemLabels: stemLabelsForModel(model),
        availableStemKeys: Object.values(map),
        manifest,
        benchmark,
        cached: false,
      };
    } catch (error) {
      const classified = classifySeparationError(error, stage);
      recordStemBenchmark({
        model,
        modelVersion: meta.version,
        sourceId,
        fileName: file?.name || "",
        sourceDurationSec,
        fileBytes: Number(file?.size) || 0,
        decodeMs,
        resampleMs,
        encodeMs,
        uploadMs,
        totalMs: Math.round(performance.now() - startedAt),
        executionProvider: model === "fast_preview" ? "cpu-preview" : "wasm",
        browserInfo: detectBrowserExecutionInfo(),
        status: classified.kind,
        failureStage: classified.stage,
        error: classified.message,
      });
      setTrackSeparationState(sourceId, {
        state: classified.kind,
        model,
        mode: "local",
        detail: classified.message,
        failureKind: classified.kind,
        failureStage: classified.stage,
        error: classified.message,
        canRetry: classified.canRetry,
        canSwitchMode: classified.canSwitchMode,
      });
      throw error;
    } finally {
      activeSeparationAbort.delete(sourceId);
    }
  };

  const separateAudioHosted = async (file, sourceId, model, targetSampleRate, { knownDurationSec = 0 } = {}) => {
    if (!sourceId || !projectId) throw new Error("Save the source song into this project before using Studio Quality.");
    if (!["htdemucs_ft", "htdemucs_6s"].includes(model)) throw new Error("Choose a supported Studio Quality model.");
    const meta = getSeparationModelMeta(model);
    if (file.size > meta.maxFileBytes) throw new Error("Studio Quality accepts source files up to 100 MB.");
    const startedAt = performance.now();
    const activeSession = await session();
    if (!activeSession?.user?.id || !activeSession.access_token) {
      throw new Error("Sign in to SP-Flow to use Studio Quality cloud separation.");
    }

    setTrackSeparationState(sourceId, {
      state: PROCESSING_STATES.RESTORING_CACHED_STEMS,
      model,
      mode: "hosted",
      detail: "Checking saved cloud stems…",
      error: null,
    }, { redraw: true });

    // Deterministic private paths + manifest let reopened projects reuse completed outputs without rerunning inference.
    const cached = await loadSavedStemAssets(sourceId, model, targetSampleRate);
    if (cached) {
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.COMPLETED,
        model,
        mode: "hosted",
        detail: `${Object.keys(cached.stems).length} cached cloud stems restored`,
        error: null,
      });
      return { ...cached, cached: true };
    }

    let sourceDurationSec = Number(knownDurationSec) || 0;
    if (!sourceDurationSec) {
      sourceDurationSec = await decodeFileDurationSec(file);
    }

    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const userId = activeSession.user.id;
    const safeName = String(file.name || "source-audio.wav").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 90);
    const sourcePath = userId + "/" + projectId + "/" + sourceId + "/source/" + safeName;

    let stage = PROCESSING_STATES.PREPARING_AUDIO;
    let sourceUploadMs = 0;

    try {
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.PREPARING_AUDIO,
        model,
        mode: "hosted",
        detail: `Uploading source to private storage for ${meta.shortLabel}…`,
      });
      status(`Uploading source audio securely for ${meta.shortLabel}…`, "working");

      const upStart = performance.now();
      const uploaded = await storage.upload(sourcePath, file, {
        upsert: true,
        contentType: file.type || "audio/mpeg",
        cacheControl: "31536000",
      });
      sourceUploadMs = Math.round(performance.now() - upStart);
      if (uploaded.error) throw new Error("Could not upload source audio: " + uploaded.error.message);

      const signed = await storage.createSignedUrl(sourcePath, 3600);
      if (signed.error || !signed.data?.signedUrl) throw new Error("Could not create a secure source link.");

      stage = PROCESSING_STATES.LOADING_MODEL;
      setTrackSeparationState(sourceId, {
        state: PROCESSING_STATES.LOADING_MODEL,
        model,
        mode: "hosted",
        detail: `Starting ${meta.shortLabel} job…`,
      });
      status(`Starting ${meta.shortLabel}…`, "working");

      const started = await client.functions.invoke("audio-separate", {
        body: { action: "start", sourcePath, signedUrl: signed.data.signedUrl, model },
      });
      if (started.error) {
        let detail = started.error.message || "Studio Quality could not start.";
        const response = started.error.context;
        const httpStatus = Number(response?.status) || 0;
        if (response && typeof response.json === "function") {
          try {
            const bodyResponse = typeof response.clone === "function" ? response.clone() : response;
            const payload = await bodyResponse.json();
            const providerMessage = payload?.error || payload?.message || payload?.details;
            if (providerMessage) detail = String(providerMessage);
          } catch { /* Keep the original client message when no JSON body is available. */ }
        }
        if (httpStatus && !/HTTP \\d{3}/i.test(detail)) detail += ` (HTTP ${httpStatus})`;
        throw new Error(detail);
      }
      const job = started.data || {};
      if (!job.ok) throw new Error(String(job.error || "Studio Quality could not start."));
      const predictionId = String(job.predictionId || "");
      if (!predictionId) throw new Error("The cloud worker returned no job reference.");

      // Persist pending hosted prediction in track session so closing/reopening the app recovers it.
      const targetTrack = project.tracks.find((tr) => tr.sourceId === sourceId);
      if (targetTrack) {
        targetTrack.pendingSeparationJob = {
          predictionId,
          model,
          sourcePath,
          status: job.status || "processing",
          updatedAt: new Date().toISOString(),
        };
        persist(0);
      }

      const result = await completeHostedJobFromPrediction({
        predictionId,
        model,
        sourceId,
        file,
        targetSampleRate,
        startedAt,
        initialJob: job,
        sourceDurationSec,
        sourceUploadMs,
      });

      if (targetTrack) {
        delete targetTrack.pendingSeparationJob;
        targetTrack.stemManifest = result.manifest || null;
      }
      return result;
    } catch (error) {
      if (stage === PROCESSING_STATES.PREPARING_AUDIO || stage === PROCESSING_STATES.LOADING_MODEL) {
        const classified = classifySeparationError(error, stage);
        recordStemBenchmark({
          model,
          modelVersion: meta.version,
          sourceId,
          fileName: file?.name || "",
          sourceDurationSec,
          fileBytes: Number(file?.size) || 0,
          uploadMs: sourceUploadMs,
          totalMs: Math.round(performance.now() - startedAt),
          executionProvider: String(job.provider || "self-hosted-demucs"),
          browserInfo: detectBrowserExecutionInfo(),
          status: classified.kind,
          failureStage: classified.stage,
          error: classified.message,
        });
        setTrackSeparationState(sourceId, {
          state: classified.kind,
          model,
          mode: "hosted",
          detail: classified.message,
          failureKind: classified.kind,
          failureStage: classified.stage,
          error: classified.message,
          canRetry: classified.canRetry,
          canSwitchMode: classified.canSwitchMode,
        });
      }
      throw error;
    }
  };

  const separateAudio = async (file, sourceId, model, targetSampleRate, opts = {}) => {
    if (!isHostedModel(model)) {
      return separateAudioLocal(file, sourceId, model, targetSampleRate);
    }
    // Keep cloud model failures visible. A non-AI spectral preview must never be returned
    // as though it were an AI separation result.
    return separateAudioHosted(file, sourceId, model, targetSampleRate, opts);
  };

  const resumePendingHostedJobForTrack = async (track, targetSampleRate) => {
    if (!track?.sourceId || !projectId || track.role === "recording") return false;
    if (resumingJobIds.has(track.sourceId)) return false;
    if (track.clips?.[0]?.stems && Object.keys(track.clips[0].stems).length >= 4) return false;

    const activeSession = await session();
    if (!activeSession?.user?.id || !activeSession.access_token) return false;

    resumingJobIds.add(track.sourceId);
    try {
      const client = await db();
      let candidateJob = track.pendingSeparationJob?.predictionId ? track.pendingSeparationJob : null;
      if (!candidateJob) {
        const activeRes = await client.functions.invoke("audio-separate", {
          body: { action: "active", projectId, sourceId: track.sourceId },
        }).catch(() => null);
        const jobs = activeRes?.data?.ok && Array.isArray(activeRes.data.jobs) ? activeRes.data.jobs : [];
        candidateJob = jobs.find((item) => item.predictionId && ["starting", "processing", "succeeded"].includes(item.status)) || null;
      }
      if (!candidateJob?.predictionId) return false;

      const model = safeStemModel(candidateJob.model || track.stemModel || "htdemucs_ft");
      if (!isHostedModel(model)) return false;

      setTrackSeparationState(track.sourceId, {
        state: candidateJob.status === "succeeded" ? PROCESSING_STATES.SAVING_STEMS : PROCESSING_STATES.SEPARATING,
        model,
        mode: "hosted",
        detail: "Resuming interrupted cloud separation job…",
        predictionId: candidateJob.predictionId,
      }, { redraw: true });

      const record = await getProjectFileRecord(track.sourceId).catch(() => null);
      const file = record?.blob
        ? new File([record.blob], record.name || track.name + ".wav", { type: record.type || record.blob.type || "audio/wav" })
        : null;
      const knownDurationSec = track.clips?.[0]?.channels?.[0]?.length
        ? track.clips[0].channels[0].length / (track.clips[0].sampleRate || targetSampleRate || 44100)
        : 0;

      const separated = await completeHostedJobFromPrediction({
        predictionId: candidateJob.predictionId,
        model,
        sourceId: track.sourceId,
        file,
        targetSampleRate: targetSampleRate || track.clips?.[0]?.sampleRate || project.sampleRate,
        startedAt: performance.now(),
        initialJob: candidateJob,
        sourceDurationSec: knownDurationSec,
      });

      if (destroyed) return false;
      track.stemModel = separated.stemModel;
      track.stemLabels = { ...separated.stemLabels };
      track.stemManifest = separated.manifest || null;
      delete track.pendingSeparationJob;

      sourceCache.set(track.sourceId, {
        ...(sourceCache.get(track.sourceId) || {}),
        stems: separated.stems,
        sampleRate: track.clips?.[0]?.sampleRate || project.sampleRate,
      });
      for (const clip of track.clips) {
        const sr = clip.sampleRate || project.sampleRate;
        const start = Math.max(0, Math.round((clip.sourceOffsetSec || 0) * sr));
        const end = start + clip.channels[0].length;
        clip.stems = Object.fromEntries(Object.entries(separated.stems).map(([key, pair]) => [
          key,
          pair.map((ch) => (start === 0 && end >= ch.length ? ch : ch.slice(start, end))),
        ]));
        clip.peaks = computePeaks(mixSelectedStems(clip.channels, clip.stems, track.enabledStems), 360);
      }
      if (track.stemSourceReference) {
        track.mute = true;
        track.solo = false;
      }
      if (separated.stemModel !== "fast_preview") rebuildStemTimelineTracks([], track);
      await persistNow();
      redrawTimeline();
      status(`Resumed & restored ${Object.keys(separated.stems).length} Studio Quality stems for ${track.name}.`, "good");
      return true;
    } catch (error) {
      if (!destroyed) {
        status(`Could not resume cloud stems for ${track.name}: ${error.message}`, "error");
        redrawTimeline();
      }
      return false;
    } finally {
      resumingJobIds.delete(track.sourceId);
    }
  };

  const audio = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error("This browser does not support Web Audio.");
    ctx = ctx || new AC();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };

  const time = (s) => {
    const n = Math.max(0, Number(s) || 0);
    const m = Math.floor(n / 60), sec = Math.floor(n % 60);
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };
  const fineTime = (s) => `${Math.max(0, Number(s) || 0).toFixed(1)}s`;

  const readLegacy = () => {
    if (!settingsKey) return null;
    try { return migrateLegacyAudioSettings(localStorage.getItem(settingsKey) || ""); } catch { return null; }
  };

  const serializeAudioState = () => {
    const tl = $(".as-timeline-scroll");
    const selTrackIdx = selectedClip ? project.tracks.findIndex((t) => t.id === selectedClip.trackId) : -1;
    const selClipIdx = selTrackIdx >= 0 ? project.tracks[selTrackIdx].clips.findIndex((c) => c.id === selectedClip.clipId) : -1;
    return normalizeAudioSessionState({
      sessionId: currentSessionId,
      sessionName: saved?.name || "Audio Studio Session",
      createdAt: sessionCreatedAt,
      updatedAt: Date.now(),
      audioEngineVersion: "2.1.0",
      sampleRate: ctx?.sampleRate || 44100,
      masterSettings: {
        gain: 1,
        limiter: true,
        peakDbfs: null,
      },
      missingAssets: Array.from(missingAssetsSet),
      mode,
      aiEnabled,
      crossfade: Number($(".as-crossfade-input")?.value ?? 4) || 0,
      pxPerSec,
      snapEnabled,
      playheadSec: offset,
      timelineScrollLeft: tl ? tl.scrollLeft || 0 : 0,
      selectedClip: selectedClip ? {
        trackId: selectedClip.trackId,
        clipId: selectedClip.clipId,
        trackIndex: Math.max(0, selTrackIdx),
        clipIndex: Math.max(0, selClipIdx),
      } : null,
      excluded: Array.from(excluded),
      tracks: project.tracks.map((t) => ({
        id: t.id,
        sourceId: t.sourceId || "",
        name: t.name,
        role: t.role || "song",
        ...(t.role === "stem" ? {
          stemLane: true,
          stemSourceId: t.stemSourceId || "",
          stemKey: t.stemKey || "",
          stemLabel: t.stemLabel || "",
        } : {}),
        ...(t.stemSourceReference ? {
          stemSourceReference: true,
          stemOriginalMute: Boolean(t.stemOriginalMute),
          stemOriginalSolo: Boolean(t.stemOriginalSolo),
          stemLaneKeys: Array.isArray(t.stemLaneKeys) ? [...t.stemLaneKeys] : [],
        } : {}),
        gain: t.gain,
        pan: t.pan,
        mute: t.mute,
        solo: t.solo,
        manualGainLocked: Boolean(t.manualGainLocked),
        manualPanLocked: Boolean(t.manualPanLocked),
        manualTempoLocked: Boolean(t.manualTempoLocked),
        enabledStems: { ...t.enabledStems },
        stemLabels: { ...(t.stemLabels || {}) },
        stemModel: t.stemModel || undefined,
        ...(t.stemManifest ? { stemManifest: { ...t.stemManifest } } : {}),
        ...(t.pendingSeparationJob ? { pendingSeparationJob: { ...t.pendingSeparationJob } } : {}),
        clips: t.clips.map((c) => ({
          id: c.id,
          label: c.label || t.name,
          delay: c.delay,
          start: c.start,
          sourceOffsetSec: c.sourceOffsetSec || 0,
          rawDurationSec: c.channels?.[0]?.length ? c.channels[0].length / c.sampleRate : 0,
          gain: c.gain,
          tempo: c.tempo,
          aiTempoRatio: c.aiTempoRatio || 1,
          semitones: c.semitones,
          fadeIn: c.fadeIn || 0,
          fadeOut: c.fadeOut || 0,
        })),
      })),
    });
  };

  const persistNow = async () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = 0;
    }
    if (!projectId || !initialLoadDone) return false;
    if (savePromise) return savePromise;
    const saving = (async () => {
      const audioState = serializeAudioState();
      if (settingsKey) {
        try { localStorage.setItem(settingsKey, JSON.stringify(audioState)); } catch { /* quota */ }
      }
      try {
        setSaveStatus("saving");
        const current = (await loadWorkspaceSession(projectId)) || normalizeWorkspaceSession(null, projectId);
        const savedSession = await saveWorkspaceSession(projectId, {
          ...current,
          audioStudio: audioState,
        });
        lastSyncedSessionAt = savedSession?.updatedAt || Date.now();
        lastSavedAtMs = Date.now();
        sessionDirty = false;
        setSaveStatus("saved");
        return true;
      } catch (e) {
        setSaveStatus("error");
        const isQuota = e?.name === "QuotaExceededError" || String(e?.message || "").toLowerCase().includes("quota");
        if (isQuota) {
          status("Storage quota exceeded. Free browser space or export mix.", "error");
          window.dispatchEvent(new CustomEvent("sp:toast", { detail: { text: "Storage quota exceeded.", type: "error" } }));
        }
        return false;
      }
    })();
    savePromise = saving;
    try { return await saving; }
    finally { if (savePromise === saving) savePromise = null; }
  };

  const persist = (delayMs = 260) => {
    if (!projectId || !initialLoadDone) return;
    sessionDirty = true;
    setSaveStatus("saving");
    if (saveTimer) clearTimeout(saveTimer);
    if (delayMs <= 0) {
      persistNow().catch(() => {});
      return;
    }
    saveTimer = setTimeout(() => {
      persistNow().catch(() => {});
    }, delayMs);
  };

  const updateAiCard = () => {
    const stageEl = $(".as-ai-stage"), noteEl = $(".as-ai-note");
    if (!aiEnabled) {
      stageEl.textContent = "Raw Mix";
      noteEl.textContent = "AI tempo & seam blend bypassed";
      return;
    }
    if (editsPendingPass2) {
      stageEl.textContent = "Pass 2 Queued";
      noteEl.textContent = "Edits made · Press Play to seamless-blend";
    } else if (lastAiPass >= 2) {
      stageEl.textContent = detectedAnchorBpm ? `${Math.round(detectedAnchorBpm)} BPM · Pass 2` : "Pass 2 Polished";
      noteEl.textContent = "Vocal glue, splice fades & groove locked";
    } else if (lastAiPass === 1) {
      stageEl.textContent = detectedAnchorBpm ? `${Math.round(detectedAnchorBpm)} BPM · Pass 1` : "Pass 1 Synced";
      noteEl.textContent = "Tempo matched · Pause & edit to refine";
    } else {
      stageEl.textContent = "Ready";
      noteEl.textContent = "Pass 1 ready";
    }
  };

  const fxState = { eq: true, comp: true, space: true };
  let lastVuPeak = 0;

  const setVuNeedles = (peakLinear = 0) => {
    lastVuPeak = Math.max(0, Number(peakLinear) || 0);
    const angleL = peakToVuAngle(lastVuPeak);
    const angleR = peakToVuAngle(lastVuPeak * 0.94);
    const nL = root.querySelector('[data-vu-needle="l"]');
    const nR = root.querySelector('[data-vu-needle="r"]');
    if (nL) nL.style.transform = `rotate(${angleL}deg)`;
    if (nR) nR.style.transform = `rotate(${angleR}deg)`;
  };

  const renderStudioRackVisuals = () => {
    const eqKey = $(".as-eq-select")?.value || "flat";
    const eqMeta = getEqPresetMeta(eqKey);
    const compVal = Number($(".as-comp-input")?.value ?? 0.5);
    const spaceVal = Number($(".as-reverb-input")?.value ?? 0.2);

    // Sync EQ chip buttons & tube bulb
    root.querySelectorAll("[data-eq-preset]").forEach((btn) => {
      const active = btn.dataset.eqPreset === eqKey;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const eqSub = root.querySelector("[data-as-eq-sub]");
    if (eqSub) eqSub.textContent = fxState.eq ? eqMeta.note : "Bypassed";
    const oledEqLabel = root.querySelector("[data-as-oled-eq-label]");
    if (oledEqLabel) oledEqLabel.textContent = fxState.eq ? eqMeta.label : "EQ Bypassed";
    const tubeBulb = root.querySelector("[data-as-tube-bulb]");
    if (tubeBulb) tubeBulb.classList.toggle("is-lit", fxState.eq && (eqKey === "warm" || eqKey === "club"));

    // Sync FX module bypass state & patch cable opacity
    ["eq", "comp", "space"].forEach((key) => {
      const mod = root.querySelector(`[data-fx-mod="${key}"]`);
      const btn = root.querySelector(`[data-fx-toggle="${key}"]`);
      const on = Boolean(fxState[key]);
      if (mod) mod.classList.toggle("is-bypassed", !on);
      if (btn) {
        btn.classList.toggle("is-on", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      }
    });
    const cableMap = {
      "eq-comp": fxState.eq && fxState.comp,
      "comp-space": fxState.comp && fxState.space,
      "space-out": fxState.space,
    };
    Object.entries(cableMap).forEach(([id, lit]) => {
      const path = root.querySelector(`[data-patch-cable="${id}"]`);
      if (path) {
        path.setAttribute("opacity", lit ? "0.95" : "0.28");
        path.setAttribute("stroke-dasharray", lit ? "none" : "4 4");
      }
    });
    const chainLabel = root.querySelector("[data-as-oled-chain-label]");
    if (chainLabel) {
      const active = [fxState.eq ? "EQ" : "BYP", fxState.comp ? "COMP" : "BYP", fxState.space ? "SPACE" : "BYP"];
      chainLabel.textContent = active.join(" → ");
    }

    // Update rotary knobs & arcs (arc full sweep = 108 on r=23)
    const updateKnobUi = (key, val, text) => {
      const cap = root.querySelector(`[data-knob-cap="${key}"]`);
      const arc = root.querySelector(`[data-knob-arc="${key}"]`);
      const knob = root.querySelector(`[data-knob="${key}"]`);
      const valEl = root.querySelector(`[data-as-${key}-val]`);
      const deg = valueToKnobAngle(val, 0, 1);
      if (cap) cap.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      if (arc) arc.setAttribute("stroke-dasharray", `${(val * 108).toFixed(1)} 145`);
      if (knob) knob.setAttribute("aria-valuenow", String(Math.round(val * 100)));
      if (valEl) valEl.textContent = text;
    };
    updateKnobUi("comp", compVal, `${Math.round(compVal * 100)}%`);
    updateKnobUi("space", spaceVal, `${Math.round(spaceVal * 100)}%`);

    // Compressor scope
    const compCurve = buildCompressorCurvePath(compVal, { width: 128, height: 56, bypassed: !fxState.comp });
    const compSvg = root.querySelector("[data-as-comp-svg]");
    if (compSvg) {
      compSvg.innerHTML =
        `<g stroke="rgba(148,163,184,0.12)" stroke-width="1"><line x1="6" y1="28" x2="122" y2="28"/><line x1="64" y1="6" x2="64" y2="50"/><line x1="6" y1="50" x2="122" y2="6" stroke-dasharray="3 3"/></g>` +
        `<path d="${compCurve.path}" fill="none" stroke="${fxState.comp ? "#ec4899" : "#64748b"}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<circle cx="${compCurve.kneeX}" cy="${compCurve.kneeY}" r="3.4" fill="#fff" stroke="${fxState.comp ? "#ec4899" : "#64748b"}" stroke-width="1.6"/>`;
    }
    const compRatio = root.querySelector("[data-as-comp-ratio]");
    if (compRatio) compRatio.textContent = `${compCurve.ratioLabel} · ${compCurve.threshLabel}`;
    const compSub = root.querySelector("[data-as-comp-sub]");
    if (compSub) compSub.textContent = fxState.comp ? "Glue compressor" : "Bypassed";

    // Space decay scope
    const spaceCurve = buildSpaceDecayPath(spaceVal, { width: 128, height: 56, bypassed: !fxState.space });
    const spaceSvg = root.querySelector("[data-as-space-svg]");
    if (spaceSvg) {
      spaceSvg.innerHTML =
        `<defs><linearGradient id="asSpaceGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${fxState.space ? "#38bdf8" : "#64748b"}" stop-opacity=".42"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></linearGradient></defs>` +
        `<g stroke="rgba(148,163,184,0.12)" stroke-width="1"><line x1="6" y1="28" x2="122" y2="28"/><line x1="42" y1="6" x2="42" y2="50"/><line x1="84" y1="6" x2="84" y2="50"/></g>` +
        `<path d="${spaceCurve.areaPath}" fill="url(#asSpaceGrad)"/>` +
        `<path d="${spaceCurve.linePath}" fill="none" stroke="${fxState.space ? "#38bdf8" : "#64748b"}" stroke-width="2" stroke-linecap="round"/>`;
    }
    const spaceDecay = root.querySelector("[data-as-space-decay]");
    if (spaceDecay) spaceDecay.textContent = fxState.space ? `${spaceCurve.decayLabel} tail` : "Bypassed";
    const spaceSub = root.querySelector("[data-as-space-sub]");
    if (spaceSub) spaceSub.textContent = fxState.space ? "Room tail & depth" : "Bypassed";

    // Master OLED Spectrum & EQ Monitor
    const oledSvg = root.querySelector("[data-as-oled-svg]");
    if (!oledSvg) return;
    const eq = buildEqCurvePoints(eqKey, {
      width: 640,
      height: 132,
      compAmount: fxState.comp ? compVal : 0,
      reverbAmount: fxState.space ? spaceVal : 0,
      eqBypassed: !fxState.eq,
    });
    const activePeaks = project.tracks[0]?.clips?.[0]?.peaks || null;
    const barsA = buildAnalyzerBars(44, {
      peaks: activePeaks,
      eqPreset: eqKey,
      compAmount: fxState.comp ? compVal : 0,
      reverbAmount: fxState.space ? spaceVal : 0,
      phase: 0.4,
      eqBypassed: !fxState.eq,
    });
    const barsB = buildAnalyzerBars(44, {
      peaks: project.tracks[1]?.clips?.[0]?.peaks || null,
      eqPreset: eqKey,
      compAmount: fxState.comp ? compVal : 0,
      reverbAmount: fxState.space ? spaceVal : 0,
      phase: 2.1,
      eqBypassed: !fxState.eq,
    });
    const makeSmoothArea = (values, maxH) => {
      const pts = values.map((v, idx) => ({
        x: (idx / (values.length - 1)) * 640,
        y: 128 - v * maxH,
      }));
      let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const mx = (prev.x + curr.x) / 2;
        d += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)}, ${mx.toFixed(1)} ${((prev.y + curr.y) / 2).toFixed(1)}`;
      }
      const last = pts[pts.length - 1];
      return `${d} L ${last.x.toFixed(1)} ${last.y.toFixed(1)} L 640 132 L 0 132 Z`;
    };
    const gridV = [96, 192, 290, 390, 490, 560].map((x) => `<line x1="${x}" y1="0" x2="${x}" y2="132"/>`).join("");
    const nodesMarkup = eq.nodes.map((n) =>
      `<circle cx="${n.x}" cy="${n.y}" r="4.2" fill="#0b101b" stroke="${fxState.eq ? eq.accent : "#64748b"}" stroke-width="2"/>`
    ).join("");
    oledSvg.innerHTML =
      `<defs>` +
        `<linearGradient id="asSpecViolet" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#6366f1" stop-opacity=".55"/><stop offset="52%" stop-color="#a855f7" stop-opacity=".42"/><stop offset="100%" stop-color="#38bdf8" stop-opacity=".18"/></linearGradient>` +
        `<linearGradient id="asSpecAmber" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#f97316" stop-opacity=".18"/><stop offset="44%" stop-color="#fb923c" stop-opacity=".46"/><stop offset="100%" stop-color="#f472b6" stop-opacity=".12"/></linearGradient>` +
        `<linearGradient id="asEqFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${fxState.eq ? eq.accent : "#64748b"}" stop-opacity=".22"/><stop offset="100%" stop-color="${fxState.eq ? eq.accent : "#64748b"}" stop-opacity="0"/></linearGradient>` +
      `</defs>` +
      `<g stroke="rgba(148,163,184,0.10)" stroke-width="1">${gridV}<line x1="0" y1="66" x2="640" y2="66" stroke-dasharray="3 4"/><line x1="0" y1="33" x2="640" y2="33"/><line x1="0" y1="99" x2="640" y2="99"/></g>` +
      `<path d="${makeSmoothArea(barsA, 88)}" fill="url(#asSpecViolet)"/>` +
      `<path d="${makeSmoothArea(barsB, 72)}" fill="url(#asSpecAmber)"/>` +
      `<path d="${eq.areaPath}" fill="url(#asEqFill)"/>` +
      `<path d="${eq.linePath}" fill="none" stroke="${fxState.eq ? eq.accent : "#64748b"}" stroke-width="2.4" stroke-linecap="round"/>` +
      nodesMarkup;
  };

  const edited = (reason = "Edits changed.") => {
    rendered = null;
    if (hasPlayedPass1) editsPendingPass2 = true;
    $(".as-peak").textContent = "— dB";
    $(".as-meter-fill").style.width = "0%";
    setVuNeedles(0);
    updateAiCard();
    renderStudioRackVisuals();
    status(hasPlayedPass1 ? `${reason} Press Play for Pass 2 AI seamless blend.` : `${reason} Press Play to auto-sync & mix.`);
  };

  const syncExcluded = () => {
    const active = new Set(project.tracks.map((t) => t.sourceId).filter(Boolean));
    for (const id of projectAudioIds) {
      if (active.has(id)) excluded.delete(id);
      else excluded.add(id);
    }
  };

  const restoreFromSession = (savedCfg) => {
    if (!savedCfg) return;
    project.tracks = project.tracks.filter((track) => track.role !== "stem");
    const savedTracks = Array.isArray(savedCfg.tracks) ? savedCfg.tracks : [];
    if (savedCfg.sessionId) currentSessionId = savedCfg.sessionId;
    if (savedCfg.createdAt) sessionCreatedAt = savedCfg.createdAt;
    if (savedCfg.updatedAt) lastSavedAtMs = savedCfg.updatedAt;
    if (Array.isArray(savedCfg.missingAssets)) {
      missingAssetsSet.clear();
      savedCfg.missingAssets.forEach((id) => missingAssetsSet.add(id));
    }
    mode = savedCfg.mode === "sequence" ? "sequence" : "layer";
    if (typeof savedCfg.aiEnabled === "boolean") {
      aiEnabled = savedCfg.aiEnabled;
      const aiChk = $(".as-ai-check");
      if (aiChk) aiChk.checked = aiEnabled;
    }
    const cfInp = $(".as-crossfade-input");
    if (cfInp) cfInp.value = String(Number(savedCfg.crossfade ?? 4));
    if (Number.isFinite(savedCfg.pxPerSec)) pxPerSec = Math.max(28, Math.min(160, savedCfg.pxPerSec));
    if (typeof savedCfg.snapEnabled === "boolean") {
      snapEnabled = savedCfg.snapEnabled;
      $(".as-snap-btn")?.classList.toggle("is-active", snapEnabled);
    }
    if (Number.isFinite(savedCfg.playheadSec)) offset = Math.max(0, savedCfg.playheadSec);
    (savedCfg.excluded || []).forEach((id) => excluded.add(id));

    for (const [i, t] of project.tracks.entries()) {
      const item = savedTracks.find((x) => x.role !== "stem" && !x.stemLane && x.sourceId && x.sourceId === t.sourceId)
        || savedTracks.find((x) => x.role !== "stem" && !x.stemLane && !x.sourceId && x.name === t.name)
        || (savedTracks[i]?.role !== "stem" && !savedTracks[i]?.stemLane ? savedTracks[i] : null);
      if (!item) continue;
      if (item.name) t.name = item.name;
      Object.assign(t, {
        gain: Number(item.gain ?? 1),
        pan: Number(item.pan ?? 0),
        mute: Boolean(item.mute),
        solo: Boolean(item.solo),
        manualGainLocked: Boolean(item.manualGainLocked),
        manualPanLocked: Boolean(item.manualPanLocked),
        manualTempoLocked: Boolean(item.manualTempoLocked),
      });
      if (item.enabledStems) t.enabledStems = { ...createDefaultStemMask(true), ...item.enabledStems };
      if (item.stemLabels) t.stemLabels = { ...item.stemLabels };
      if (item.stemModel) t.stemModel = safeStemModel(item.stemModel);
      if (item.stemManifest) t.stemManifest = { ...item.stemManifest };
      if (item.pendingSeparationJob) t.pendingSeparationJob = { ...item.pendingSeparationJob };
      if (item.stemSourceReference) {
        t.stemSourceReference = true;
        t.stemOriginalMute = Boolean(item.stemOriginalMute);
        t.stemOriginalSolo = Boolean(item.stemOriginalSolo);
      }
      if (Array.isArray(item.stemLaneKeys)) t.stemLaneKeys = [...item.stemLaneKeys];

      const srcAsset = t.sourceId ? sourceCache.get(t.sourceId) : null;
      if (Array.isArray(item.clips) && srcAsset) {
        const sr = srcAsset.sampleRate;
        const totalSamp = srcAsset.channels[0].length;
        const rebuiltClips = [];
        for (const cMeta of item.clips) {
          const rawDur = Number(cMeta.rawDurationSec || 0);
          const startSamp = rawDur > 0
            ? Math.max(0, Math.min(totalSamp - 1, Math.round((cMeta.sourceOffsetSec || 0) * sr)))
            : 0;
          const lenSamp = rawDur > 0
            ? Math.max(1, Math.min(totalSamp - startSamp, Math.round(rawDur * sr)))
            : totalSamp;
          const endSamp = Math.min(totalSamp, startSamp + lenSamp);
          const sliceCh = (pairs) => pairs.map((ch) => ch.slice(startSamp, endSamp));
          const slicedChannels = sliceCh(srcAsset.channels);
          let slicedStems = null;
          if (srcAsset.stems) {
            slicedStems = {};
            for (const k of STEM_KEYS) {
              if (srcAsset.stems[k]) slicedStems[k] = sliceCh(srcAsset.stems[k]);
            }
          }
          const clipObj = project.addClip(t, {
            channels: slicedChannels,
            sampleRate: sr,
            start: Number(cMeta.start ?? cMeta.delay ?? 0),
            delay: Number(cMeta.delay ?? cMeta.start ?? 0),
            gain: Number(cMeta.gain ?? 1),
            tempo: Number(cMeta.tempo ?? 1),
            semitones: Number(cMeta.semitones ?? 0),
            fadeIn: Number(cMeta.fadeIn ?? 0),
            fadeOut: Number(cMeta.fadeOut ?? 0),
            stems: slicedStems,
            sourceOffsetSec: Number(cMeta.sourceOffsetSec ?? 0),
            label: cMeta.label || t.name,
          });
          if (cMeta.id) clipObj.id = cMeta.id;
          if (Number.isFinite(cMeta.aiTempoRatio)) clipObj.aiTempoRatio = cMeta.aiTempoRatio;
          // Replace the temporary original full-track clip later
          rebuiltClips.push(clipObj);
        }
        // Keep only newly reconstructed clips (since project.addClip pushed onto t.clips)
        t.clips = rebuiltClips;
      } else if (Array.isArray(item.clips) && item.clips.length && t.clips[0]) {
        const c0 = item.clips[0];
        Object.assign(t.clips[0], {
          tempo: Number(c0.tempo ?? 1),
          semitones: Number(c0.semitones ?? 0),
          delay: Number(c0.delay ?? 0),
          start: Number(c0.start ?? c0.delay ?? 0),
        });
      }
    }

    if (savedCfg.selectedClip) {
      const st = project.tracks.find((t) => t.id === savedCfg.selectedClip.trackId)
        || project.tracks[savedCfg.selectedClip.trackIndex ?? 0]
        || project.tracks[0];
      const sc = st ? (st.clips.find((c) => c.id === savedCfg.selectedClip.clipId) || st.clips[savedCfg.selectedClip.clipIndex ?? 0] || st.clips[0]) : null;
      selectedClip = st && sc ? { trackId: st.id, clipId: sc.id } : null;
    }
  };

  const rebuildStemTimelineTracks = (savedTracks = [], onlyParent = null) => {
    const savedRows = Array.isArray(savedTracks) ? savedTracks : [];
    const preservedLanes = onlyParent
      ? project.tracks.filter((track) => track.role === "stem" && track.stemSourceId !== onlyParent.sourceId)
      : [];
    project.tracks = project.tracks.filter((track) => track.role !== "stem");
    const parents = onlyParent ? [onlyParent] : project.tracks.filter((track) => track.role === "song");
    const createdLanes = [];

    for (const parent of parents) {
      if (!parent?.sourceId || !parent.clips?.length) continue;
      const sourceAsset = sourceCache.get(parent.sourceId);
      const availableKeys = STEM_KEYS.filter((key) =>
        parent.clips.some((clip) => Boolean(clip.stems?.[key])) || Boolean(sourceAsset?.stems?.[key])
      );
      if (!availableKeys.length || parent.stemModel === "fast_preview") continue;

      if (!parent.stemSourceReference) {
        parent.stemOriginalMute = Boolean(parent.mute);
        parent.stemOriginalSolo = Boolean(parent.solo);
        parent.stemSourceReference = true;
        parent.mute = true;
        parent.solo = false;
      }
      const requestedKeys = Array.isArray(parent.stemLaneKeys) ? parent.stemLaneKeys : availableKeys;
      const laneKeys = requestedKeys.filter((key) => availableKeys.includes(key));
      parent.stemLaneKeys = [...laneKeys];

      for (const key of laneKeys) {
        const saved = savedRows.find((row) =>
          (row.role === "stem" || row.stemLane) &&
          row.stemSourceId === parent.sourceId &&
          row.stemKey === key
        );
        const label = parent.stemLabels?.[key] || STEM_META[key]?.label || key;
        const child = project.addTrack(saved?.name || `${parent.name} · ${label}`, { role: "stem" });
        child.stemLane = true;
        child.stemSourceId = parent.sourceId;
        child.stemKey = key;
        child.stemLabel = saved?.stemLabel || label;
        child.stemModel = parent.stemModel;
        child.stemLabels = { ...(parent.stemLabels || {}) };
        child.gain = Number(saved?.gain ?? parent.gain ?? 1);
        child.pan = Number(saved?.pan ?? parent.pan ?? 0);
        child.mute = saved ? Boolean(saved.mute) : Boolean(parent.stemOriginalMute || parent.enabledStems?.[key] === false);
        child.solo = saved ? Boolean(saved.solo) : Boolean(parent.stemOriginalSolo);
        child.manualGainLocked = Boolean(saved?.manualGainLocked);
        child.manualPanLocked = Boolean(saved?.manualPanLocked);
        child.manualTempoLocked = Boolean(saved?.manualTempoLocked);
        child.enabledStems = createDefaultStemMask(false);
        child.enabledStems[key] = true;

        const savedClips = saved && Array.isArray(saved.clips) ? saved.clips : null;
        const sourcePair = sourceAsset?.stems?.[key];
        const sourceRate = Number(sourceAsset?.sampleRate) || parent.clips[0]?.sampleRate || project.sampleRate;
        if (savedClips && sourcePair?.[0]?.length) {
          for (const clipMeta of savedClips) {
            const start = Math.max(0, Math.min(sourcePair[0].length - 1, Math.round((Number(clipMeta.sourceOffsetSec) || 0) * sourceRate)));
            const requestedLength = Number(clipMeta.rawDurationSec) > 0
              ? Math.round(Number(clipMeta.rawDurationSec) * sourceRate)
              : sourcePair[0].length - start;
            const end = Math.min(sourcePair[0].length, start + Math.max(1, requestedLength));
            if (end <= start) continue;
            const channels = sourcePair.map((channel) => channel.slice(start, end));
            project.addClip(child, {
              channels,
              peaks: computePeaks(channels, 360),
              sampleRate: sourceRate,
              start: Number(clipMeta.start ?? clipMeta.delay ?? 0),
              delay: Number(clipMeta.delay ?? clipMeta.start ?? 0),
              gain: Number(clipMeta.gain ?? 1),
              tempo: Number(clipMeta.tempo ?? 1),
              aiTempoRatio: Number(clipMeta.aiTempoRatio ?? 1),
              semitones: Number(clipMeta.semitones ?? 0),
              fadeIn: Number(clipMeta.fadeIn ?? 0),
              fadeOut: Number(clipMeta.fadeOut ?? 0),
              sourceOffsetSec: Number(clipMeta.sourceOffsetSec ?? 0),
              label: clipMeta.label || child.name,
            });
          }
        } else if (!saved) {
          for (const sourceClip of parent.clips) {
            const pair = sourceClip.stems?.[key];
            if (!pair?.[0]?.length) continue;
            const channels = pair.map((channel) => channel.slice());
            project.addClip(child, {
              channels,
              peaks: computePeaks(channels, 360),
              sampleRate: sourceClip.sampleRate,
              start: sourceClip.start,
              delay: sourceClip.delay,
              gain: sourceClip.gain,
              tempo: sourceClip.tempo,
              aiTempoRatio: sourceClip.aiTempoRatio,
              semitones: sourceClip.semitones,
              fadeIn: sourceClip.fadeIn,
              fadeOut: sourceClip.fadeOut,
              sourceOffsetSec: sourceClip.sourceOffsetSec,
              label: child.name,
            });
          }
        }
        if (!child.clips.length) {
          project.tracks = project.tracks.filter((track) => track.id !== child.id);
          continue;
        }
        createdLanes.push(child);
      }
    }

    const allLanes = [...preservedLanes, ...createdLanes];
    const nonStemTracks = project.tracks.filter((track) => track.role !== "stem");
    const ordered = [];
    for (const track of nonStemTracks) {
      ordered.push(track);
      if (track.role === "song" && track.sourceId) {
        ordered.push(...allLanes.filter((lane) => lane.stemSourceId === track.sourceId));
      }
    }
    ordered.push(...allLanes.filter((lane) => !nonStemTracks.some((track) => track.sourceId === lane.stemSourceId)));
    project.tracks.splice(0, project.tracks.length, ...ordered);
  };

  const restoreStemLaneSelection = (savedCfg) => {
    const selected = savedCfg?.selectedClip;
    if (!selected) return;
    const savedTrack = (savedCfg.tracks || []).find((track) => track.id === selected.trackId)
      || (savedCfg.tracks || [])[selected.trackIndex ?? -1];
    if (!savedTrack || (savedTrack.role !== "stem" && !savedTrack.stemLane)) return;
    const lane = project.tracks.find((track) =>
      track.role === "stem" &&
      track.stemSourceId === savedTrack.stemSourceId &&
      track.stemKey === savedTrack.stemKey
    );
    const clip = lane?.clips[selected.clipIndex ?? 0] || lane?.clips[0];
    if (lane && clip) selectedClip = { trackId: lane.id, clipId: clip.id };
  };

  const refreshTrackWaveforms = (track) => {
    for (const c of track.clips) {
      const displayCh = track.role === "recording" || !c.stems
        ? c.channels
        : mixSelectedStems(c.channels, c.stems, track.enabledStems);
      c.peaks = computePeaks(displayCh, 360);
    }
  };

  const slider = (label, min, max, step, value, set, layout, suffix) => {
    const wrap = document.createElement("label"), cap = document.createElement("span"), left = document.createElement("span"), right = document.createElement("b"), input = document.createElement("input");
    wrap.className = "as-control"; cap.className = "as-control-caption"; input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = value; left.textContent = label;
    const show = () => {
      const val = Number(input.value);
      if (label === "Volume") right.textContent = formatGainDb(val);
      else if (label === "Pan") right.textContent = formatPanReadout(val);
      else right.textContent = val.toFixed(step < 1 ? 2 : 0) + (suffix || "");
    };
    input.addEventListener("input", () => { if (!sliderDragging) { history.commit(); sliderDragging = true; } set(Number(input.value)); show(); edited("Track mix adjusted."); });
    input.addEventListener("change", () => { sliderDragging = false; persist(); if (layout) redrawTimeline(); });
    cap.append(left, right); wrap.append(cap, input); show(); return wrap;
  };

  const toggle = (label, active, handler) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "as-mini-btn" + (active ? " is-active" : ""); b.textContent = label;
    b.addEventListener("click", handler); return b;
  };

  const wave = (clip, accent) => {
    const c = document.createElement("canvas"); c.className = "as-wave"; c.width = 360; c.height = 68;
    c.style.color = accent; c.setAttribute("role", "img"); c.setAttribute("aria-label", "Audio waveform");
    if (clip.peaks) requestAnimationFrame(() => drawWaveform(c, clip.peaks));
    return c;
  };

  const updateToolbarStates = () => {
    const delBtn = $(".as-del-clip-btn"), fsDelBtn = $(".as-fs-del");
    const hasSel = Boolean(selectedClip && project.tracks.some((t) => t.id === selectedClip.trackId && t.clips.some((c) => c.id === selectedClip.clipId)));
    if (delBtn) delBtn.disabled = !hasSel;
    if (fsDelBtn) fsDelBtn.disabled = !hasSel;
    const cutBtn = $(".as-cut-btn"), fsCutBtn = $(".as-fs-cut");
    if (cutBtn) cutBtn.disabled = !project.tracks.length;
    if (fsCutBtn) fsCutBtn.disabled = !project.tracks.length;

    const songs = project.songCount();
    const importBtns = root.querySelectorAll(".as-import");
    importBtns.forEach((b) => {
      b.disabled = songs >= MAX_SONGS;
      b.innerHTML = songs >= MAX_SONGS
        ? '<i class="fa-solid fa-check"></i> 5/5 Songs Max'
        : `<i class="fa-solid fa-plus"></i> Add songs (${songs}/${MAX_SONGS})`;
    });
  };

  const bindClipDrag = (clipBox, track, clip) => {
    clipBox.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      selectedClip = { trackId: track.id, clipId: clip.id };
      root.querySelectorAll(".as-clip").forEach((el) => el.classList.toggle("is-selected", el.dataset.clipId === clip.id));
      updateToolbarStates();
      if (mode === "sequence") return; // Sequence mode auto-chains clips; Layer mode allows full horizontal drag

      const startX = e.clientX;
      const origDelay = clip.delay;
      let moved = false;
      try { clipBox.setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < 4) return;
        if (!moved) {
          moved = true;
          history.commit();
          clipBox.classList.add("is-dragging");
        }
        let nextSec = Math.max(0, origDelay + dx / pxPerSec);
        if (snapEnabled) nextSec = Math.round(nextSec * 4) / 4;
        clipBox.style.left = (nextSec * pxPerSec) + "px";
        const timeEl = clipBox.querySelector(".as-clip-time");
        if (timeEl) timeEl.textContent = `${fineTime(nextSec)} · ${fineTime(clipDuration(clip))}`;
        clipBox.dataset.pendingDelay = String(nextSec);
      };

      const onEnd = () => {
        clipBox.removeEventListener("pointermove", onMove);
        clipBox.removeEventListener("pointerup", onEnd);
        clipBox.removeEventListener("pointercancel", onEnd);
        clipBox.classList.remove("is-dragging");
        if (moved) {
          const finalSec = Number(clipBox.dataset.pendingDelay ?? origDelay);
          project.moveClip(track.id, clip.id, finalSec);
          edited(`Moved segment to ${fineTime(clip.delay)}.`);
          persist();
          redrawTimeline();
        }
      };

      clipBox.addEventListener("pointermove", onMove);
      clipBox.addEventListener("pointerup", onEnd);
      clipBox.addEventListener("pointercancel", onEnd);
    });
  };

  const redrawTracks = () => {
    const rows = project.tracks.map((t, index) => {
      const accent = t.role === "recording" ? "#f43f5e" : t.role === "stem" ? (STEM_META[t.stemKey]?.color || TRACK_ACCENTS[index % TRACK_ACCENTS.length]) : TRACK_ACCENTS[index % TRACK_ACCENTS.length];
      const primaryClip = t.clips[0];
      const row = document.createElement("div"), panel = document.createElement("div"), top = document.createElement("div");
      row.className = "as-track-row";
      row.style.setProperty("--as-accent", accent);
      panel.className = "as-track-panel";
      top.className = "as-track-top";

      const swatch = document.createElement("span"); swatch.className = "as-track-swatch";
      const no = document.createElement("span"); no.className = "as-track-number"; no.textContent = t.role === "recording" ? "REC" : String(index + 1).padStart(2, "0");
      const name = document.createElement("input"); name.className = "as-track-name"; name.value = t.name; name.setAttribute("aria-label", "Track name");
      name.addEventListener("change", () => {
        t.name = name.value.trim() || "Untitled track";
        t.clips.forEach((c) => { c.label = t.name; });
        edited("Renamed track.");
        persist();
        redrawTimeline();
      });
      top.append(swatch, no, name);

      const bpmText = t.aiFeatures?.bpm ? ` · ${Math.round(t.aiFeatures.bpm)} BPM` : "";
      const availableStemKeys = t.role !== "song" ? [] : STEM_KEYS.filter((key) => t.clips.some((clip) => Boolean(clip.stems?.[key])));
      const stemSummary = t.role === "recording" ? "Voice Mic" : t.role === "stem" ? `Stem lane · ${t.stemLabel || STEM_META[t.stemKey]?.label || "Instrument"}` : `${activeStemCount(t.enabledStems, availableStemKeys)}/${availableStemKeys.length || 0} stems${t.stemSourceReference ? (t.mute ? " · Original mix (muted)" : " · Original mix reference") : ""}`;
      const meta = document.createElement("div"); meta.className = "as-track-meta";
      meta.textContent = `${t.clips.length} seg · ${stemSummary}${bpmText}`;

      panel.append(top, meta);

      // Left-side pre-edit Stem Selector Box for songs
      if (t.role === "song") {
        const stemBox = document.createElement("div");
        stemBox.className = "as-stem-box";
        if (t.sourceId) stemBox.dataset.sourceId = t.sourceId;

        const stemHead = document.createElement("div"); stemHead.className = "as-stem-head";
        const activeMeta = getSeparationModelMeta(t.stemModel || $(".as-separation-model")?.value || "scnet");
        const modeBadge = document.createElement("span");
        modeBadge.className = "as-mode-badge " + (activeMeta.executionMode === "hosted" ? "is-hosted" : "is-local");
        modeBadge.textContent = availableStemKeys.length
          ? `${activeMeta.executionMode === "hosted" ? "Cloud" : "Local"} · ${activeMeta.shortLabel}`
          : "Active Stems";
        const stemQuick = document.createElement("div"); stemQuick.className = "as-stem-quick";

        const applyStemMask = (mask, desc) => {
          history.commit();
          t.enabledStems = { ...mask };
          refreshTrackWaveforms(t);
          edited(desc);
          persist();
          redrawTimeline();
        };

        const btnAll = document.createElement("button"); btnAll.type = "button"; btnAll.textContent = "All";
        btnAll.addEventListener("click", () => applyStemMask({ ...createDefaultStemMask(false), ...Object.fromEntries(availableStemKeys.map((key) => [key, true])) }, `${t.name}: all stems active.`));
        const btnInst = document.createElement("button"); btnInst.type = "button"; btnInst.textContent = "Inst";
        btnInst.title = "Keep available instrument stems active and mute vocals";
        btnInst.addEventListener("click", () => applyStemMask({ ...createDefaultStemMask(false), ...Object.fromEntries(availableStemKeys.filter((key) => key !== "mainVoice" && (key !== "backingVoice" || t.stemLabels?.[key] === "Guitar")).map((key) => [key, true])) }, `${t.name}: instrumental stems selected.`));
        stemQuick.append(btnAll, btnInst);
        if (t.stemSourceReference) stemHead.append(modeBadge);
        else stemHead.append(modeBadge, stemQuick);

        const stemGrid = document.createElement("div"); stemGrid.className = "as-stem-grid";
        if (!t.stemSourceReference) for (const key of availableStemKeys) {
          const info = STEM_META[key];
          const isOn = t.enabledStems?.[key] !== false;
          const b = document.createElement("button");
          b.type = "button";
          b.className = "as-stem-btn" + (isOn ? " is-on" : "");
          b.style.setProperty("--stem-color", info.color);
          b.dataset.stemKey = key;
          b.dataset.trackId = t.id;
          b.setAttribute("aria-pressed", isOn ? "true" : "false");
          b.title = `Toggle ${t.stemLabels?.[key] || info.label} stem on ${t.name}`;
          b.innerHTML = `<i class="as-stem-led"></i><span>${htmlEscape(t.stemLabels?.[key] || info.label)}</span>`;
          b.addEventListener("click", () => {
            history.commit();
            t.enabledStems[key] = !(t.enabledStems[key] !== false);
            refreshTrackWaveforms(t);
            edited(`${t.name} ${info.label} ${t.enabledStems[key] ? "enabled" : "muted"}.`);
            persist();
            redrawTimeline();
          });
          stemGrid.appendChild(b);
        }

        const sepState = t.sourceId ? trackSeparationState.get(t.sourceId) : null;
        const statusBox = document.createElement("div");
        statusBox.className = "as-stem-status";
        statusBox.hidden = !sepState;

        stemBox.append(stemHead);
        if (!t.stemSourceReference) stemBox.append(stemGrid);
        stemBox.append(statusBox);

        const runTrackSeparation = async (forcedModel = null) => {
          const modelSelect = $(".as-separation-model");
          const chosenModel = safeStemModel(forcedModel || modelSelect?.value || t.stemModel || "htdemucs_6s");
          const chosenMeta = getSeparationModelMeta(chosenModel);
          const targetRate = t.clips[0]?.sampleRate || project.sampleRate;
          const knownDurationSec = t.clips[0]?.channels?.[0]?.length ? t.clips[0].channels[0].length / targetRate : 0;

          try {
            setTrackSeparationState(t.sourceId, {
              state: PROCESSING_STATES.RESTORING_CACHED_STEMS,
              model: chosenModel,
              mode: chosenMeta.executionMode,
              detail: `Checking saved ${chosenMeta.shortLabel} stems…`,
              error: null,
            }, { redraw: true });

            const cached = await loadSavedStemAssets(t.sourceId, chosenModel, targetRate);
            let separated = cached;
            if (!separated) {
              const record = await getProjectFileRecord(t.sourceId);
              if (!record?.blob) throw new Error("The original project audio file is missing.");
              const file = new File([record.blob], record.name || t.name + ".wav", {
                type: record.type || record.blob.type || "audio/wav",
              });
              separated = await separateAudio(file, t.sourceId, chosenModel, targetRate, { knownDurationSec });
            }

            const fullStems = separated.stems;
            history.commit();
            t.stemModel = separated.stemModel;
            t.stemLabels = { ...separated.stemLabels };
            t.stemManifest = separated.manifest || null;
            delete t.pendingSeparationJob;
            delete t.stemLaneKeys;

            sourceCache.set(t.sourceId, {
              ...(sourceCache.get(t.sourceId) || {}),
              stems: fullStems,
              sampleRate: targetRate,
            });
            for (const clip of t.clips) {
              const sourceRate = clip.sampleRate || project.sampleRate;
              const start = Math.max(0, Math.round((clip.sourceOffsetSec || 0) * sourceRate));
              const end = start + clip.channels[0].length;
              clip.stems = Object.fromEntries(Object.entries(fullStems).map(([key, pair]) => [
                key,
                pair.map((channel) => (start === 0 && end >= channel.length ? channel : channel.slice(start, end))),
              ]));
              const display = mixSelectedStems(clip.channels, clip.stems, t.enabledStems);
              clip.peaks = computePeaks(display, 360);
            }
            if (separated.stemModel !== "fast_preview") {
              if (t.stemSourceReference) {
                t.mute = true;
                t.solo = false;
              }
              rebuildStemTimelineTracks([], t);
            }
            if (cached) {
              setTrackSeparationState(t.sourceId, {
                state: PROCESSING_STATES.COMPLETED,
                model: chosenModel,
                mode: chosenMeta.executionMode,
                detail: `${Object.keys(fullStems).length} cached stems restored`,
                error: null,
              });
            }
            const isApproximatePreview = separated.stemModel === "fast_preview";
            const completedLabel = isApproximatePreview ? "Quick Preview · approximate" : chosenMeta.shortLabel;
            edited((isApproximatePreview ? "Approximate preview stems are ready for " : "AI stems are ready for ") + t.name + ".");
            if (!isApproximatePreview) edited(`${t.name} separated into ${Object.keys(fullStems).length} independent timeline lanes.`);
            await persistNow();
            status(
              (cached ? "Restored saved " : "Created ") + Object.keys(fullStems).length + " " + completedLabel +
              " stems for " + t.name + "." + (separated.cloudFallback ? " Cloud processing failed, so this is an approximate local fallback." : "") +
              (separated.benchmark?.elapsedMs ? ` (${(separated.benchmark.elapsedMs / 1000).toFixed(1)}s)` : ""),
              "good"
            );
            redrawTimeline();
          } catch (error) {
            if (error?.name === "AbortError") {
              status("Canceled audio separation for " + t.name + ".");
            } else {
              status("Could not separate " + t.name + ": " + error.message, "error");
            }
            redrawTimeline();
          }
        };

        const isWorkingState = sepState && [
          PROCESSING_STATES.PREPARING_AUDIO,
          PROCESSING_STATES.LOADING_MODEL,
          PROCESSING_STATES.SEPARATING,
          PROCESSING_STATES.SAVING_STEMS,
          PROCESSING_STATES.RESTORING_CACHED_STEMS,
        ].includes(sepState.state);

        const actionRow = document.createElement("div");
        actionRow.className = "as-stem-actions-row";
        const modelSelect = $(".as-separation-model");
        const selectedUiModel = safeStemModel(modelSelect?.value || t.stemModel || "htdemucs_6s");
        const selectedMeta = getSeparationModelMeta(selectedUiModel);

        if (isWorkingState && activeSeparationAbort.has(t.sourceId)) {
          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button";
          cancelBtn.className = "as-mini-btn is-active";
          cancelBtn.textContent = "Cancel local separation";
          cancelBtn.addEventListener("click", () => {
            activeSeparationAbort.get(t.sourceId)?.abort();
          });
          actionRow.appendChild(cancelBtn);
        } else {
          if (selectedUiModel !== "fast_preview") {
            const previewBtn = document.createElement("button");
            previewBtn.type = "button";
            previewBtn.className = "as-mini-btn";
            previewBtn.textContent = "Quick Preview";
            previewBtn.title = "Create immediate approximate spectral stems without downloading or running an AI model.";
            previewBtn.disabled = !t.sourceId || !projectId || Boolean(isWorkingState);
            previewBtn.addEventListener("click", () => { if (!previewBtn.disabled) void runTrackSeparation("fast_preview"); });
            actionRow.appendChild(previewBtn);
          }
          const separateBtn = document.createElement("button");
          separateBtn.type = "button";
          separateBtn.className = "as-mini-btn";
          const isFailed = sepState?.state === PROCESSING_STATES.RECOVERABLE_FAILURE || sepState?.state === PROCESSING_STATES.PERMANENT_FAILURE;
          separateBtn.textContent = isWorkingState
            ? "Processing…"
            : isFailed
              ? "Retry (" + selectedMeta.shortLabel + ")"
              : availableStemKeys.length
                ? "Re-separate (" + (selectedMeta.executionMode === "hosted" ? "Cloud" : selectedMeta.shortLabel) + ")"
                : "Separate (" + (selectedMeta.executionMode === "hosted" ? "Self-hosted Demucs" : selectedMeta.shortLabel) + ")";
          separateBtn.title = selectedMeta.executionMode === "hosted"
            ? "Intentional cloud separation using " + selectedMeta.shortLabel + ". Completed stems stay saved privately."
            : selectedMeta.label + ". Completed stems stay saved privately.";
          separateBtn.disabled = !t.sourceId || !projectId || Boolean(isWorkingState);
          separateBtn.addEventListener("click", () => {
            if (!separateBtn.disabled) void runTrackSeparation();
          });
          actionRow.appendChild(separateBtn);

          // Explicit user-triggered mode switch only on failure (never silent cross-mode fallback).
          if (isFailed && sepState?.canSwitchMode) {
            const altModel = sepState.mode === "local" ? "htdemucs_ft" : "scnet";
            const altBtn = document.createElement("button");
            altBtn.type = "button";
            altBtn.className = "as-mini-btn";
            altBtn.textContent = sepState.mode === "local" ? "Try Self-hosted Demucs" : "Use Local SCNet";
            altBtn.addEventListener("click", () => {
              if (modelSelect) {
                modelSelect.value = altModel;
                modelSelect.dataset.userSelected = "true";
              }
              void runTrackSeparation(altModel);
            });
            actionRow.appendChild(altBtn);
          }
        }
        stemBox.appendChild(actionRow);
        panel.appendChild(stemBox);
        if (t.sourceId) updateTrackStateUi(t.sourceId, stemBox);
      }

      const actions = document.createElement("div"); actions.className = "as-track-buttons";
      const up = toggle("↑", false, () => { if (index < 1) return; history.commit(); [project.tracks[index - 1], project.tracks[index]] = [project.tracks[index], project.tracks[index - 1]]; edited("Reordered track."); persist(); redrawTimeline(); });
      const down = toggle("↓", false, () => { if (index >= project.tracks.length - 1) return; history.commit(); [project.tracks[index + 1], project.tracks[index]] = [project.tracks[index], project.tracks[index + 1]]; edited("Reordered track."); persist(); redrawTimeline(); });
      up.disabled = index === 0; down.disabled = index === project.tracks.length - 1;
      actions.append(
        toggle("MUTE", t.mute, () => { history.commit(); t.mute = !t.mute; edited(t.mute ? `Muted ${t.name}.` : `Unmuted ${t.name}.`); persist(); redrawTimeline(); }),
        toggle("SOLO", t.solo, () => { history.commit(); t.solo = !t.solo; edited(`Updated solo for ${t.name}.`); persist(); redrawTimeline(); }),
        up, down,
        toggle("REMOVE", false, () => {
          history.commit();
          if (t.sourceId) excluded.add(t.sourceId);
          project.removeTrack(t.id);
          if (selectedClip && !project.tracks.some((tr) => tr.id === selectedClip.trackId && tr.clips.some((clip) => clip.id === selectedClip.clipId))) {
            const firstT = project.tracks.find((tr) => tr.clips.length);
            selectedClip = firstT ? { trackId: firstT.id, clipId: firstT.clips[0].id } : null;
          }
          edited(`Removed ${t.name}.`);
          persist();
          redrawTimeline();
        })
      );

      const basic = document.createElement("div"); basic.className = "as-basic-controls";
      basic.append(
        slider("Volume", 0, 2, .05, t.gain, (v) => { t.gain = v; t.manualGainLocked = true; }, false, "×"),
        slider("Pan", -1, 1, .05, t.pan, (v) => { t.pan = v; t.manualPanLocked = true; }, false, "")
      );
      panel.append(actions, basic);

      if (primaryClip) {
        const details = document.createElement("details"), summary = document.createElement("summary"), advanced = document.createElement("div");
        details.className = "as-advanced"; summary.textContent = "Tempo, pitch & start"; advanced.className = "as-advanced-grid";
        advanced.append(
          slider("Tempo", 60, 180, 1, Math.round(primaryClip.tempo * 100), (v) => { t.manualTempoLocked = true; t.clips.forEach((c) => { c.tempo = v / 100; }); }, true, "%"),
          slider("Pitch", -12, 12, 1, primaryClip.semitones, (v) => { t.clips.forEach((c) => { c.semitones = v; }); }, false, " st")
        );
        details.append(summary, advanced);
        panel.appendChild(details);
      }

      const lane = document.createElement("div"); lane.className = "as-track-lane"; lane.dataset.trackId = t.id;
      for (const clip of t.clips) {
        const clipBox = document.createElement("div");
        const isSel = selectedClip && selectedClip.trackId === t.id && selectedClip.clipId === clip.id;
        clipBox.className = "as-clip" + (isSel ? " is-selected" : "");
        clipBox.dataset.clipId = clip.id;
        clipBox.dataset.trackId = t.id;
        clipBox.style.left = Math.max(0, clip.start * pxPerSec) + "px";
        clipBox.style.width = Math.max(40, clipDuration(clip) * pxPerSec) + "px";

        const cHead = document.createElement("div"); cHead.className = "as-clip-head";
        const cName = document.createElement("span"); cName.className = "as-clip-name"; cName.textContent = clip.label || t.name;
        const cTime = document.createElement("span"); cTime.className = "as-clip-time"; cTime.textContent = `${fineTime(clip.start)} · ${fineTime(clipDuration(clip))}`;
        cHead.append(cName, cTime);
        clipBox.append(cHead, wave(clip, accent));
        bindClipDrag(clipBox, t, clip);
        lane.appendChild(clipBox);
      }

      row.append(panel, lane);
      return row;
    });

    if (!rows.length) {
      const empty = document.createElement("div"); empty.className = "as-empty";
      empty.innerHTML = '<div><div class="as-empty-icon"><i class="fa-solid fa-wave-square"></i></div><h3>Session bay armed and ready</h3><p>Import up to 5 tracks to unlock color-coded stem lanes, live spectrum analysis, and seamless 2-pass mixing — or record live vocals directly to the timeline.</p><div class="as-empty-actions"><button type="button" class="as-btn as-btn-primary as-empty-add"><i class="fa-solid fa-plus"></i> Import first song</button><button type="button" class="as-btn as-btn-record as-empty-rec"><i class="fa-solid fa-microphone"></i> Record voice</button></div></div>';
      $(".as-track-rows").replaceChildren(empty);
      $(".as-empty-add")?.addEventListener("click", () => $(".as-file-input").click());
      $(".as-empty-rec")?.addEventListener("click", () => toggleMicRecord());
    } else {
      $(".as-track-rows").replaceChildren(...rows);
    }
  };

  const updatePlayhead = () => {
    const gutter = getTrackGutter();
    const head = $(".as-playhead");
    head.style.left = gutter + "px";
    head.style.transform = `translate3d(${Math.round(offset * pxPerSec)}px, 0, 0)`;
    const formatted = time(offset);
    const playTimeEl = $(".as-play-time");
    if (playTimeEl) playTimeEl.textContent = formatted;
    const deckClock = $(".as-deck-clock");
    if (deckClock) deckClock.textContent = formatted;
  };

  const redrawTimeline = () => {
    const gutter = getTrackGutter();
    project.arrange(mode, Number($(".as-crossfade-input").value) || 0);
    const ends = project.tracks.flatMap((t) => t.clips.map((c) => Math.max(0, c.start) + clipDuration(c)));
    duration = ends.length ? Math.max.apply(null, ends) : 0;
    const display = Math.max(18, Math.ceil(duration + 4));
    const width = Math.max(680, display * pxPerSec);
    const isEmpty = project.tracks.length === 0;
    const content = $(".as-timeline-content");
    content.classList.toggle("is-empty", isEmpty);
    content.style.setProperty("--as-gutter", gutter + "px");
    content.style.setProperty("--as-lane-width", width + "px");
    content.style.setProperty("--as-px-sec", pxPerSec + "px");
    content.style.width = isEmpty ? "100%" : (gutter + width) + "px";

    const ruler = $(".as-ruler"); ruler.style.width = isEmpty ? "100%" : width + "px"; ruler.replaceChildren();
    const tickStep = pxPerSec >= 110 ? 2 : display <= 40 ? 5 : display <= 150 ? 10 : 30;
    const rulerLimit = isEmpty ? 12 : display;
    for (let t = 0; t <= rulerLimit; t += tickStep) {
      const tick = document.createElement("span"); tick.className = "as-ruler-tick"; tick.style.left = (t * pxPerSec) + "px"; tick.textContent = time(t);
      ruler.appendChild(tick);
    }

    redrawTracks();
    const songs = project.songCount();
    const recs = project.tracks.filter((t) => t.role === "recording").length;
    $(".as-track-count").textContent = `${songs} / ${MAX_SONGS}`;
    $(".as-gutter-count").textContent = `${songs}/${MAX_SONGS}`;
    $(".as-rec-count").textContent = `${recs} voice take${recs === 1 ? "" : "s"}`;
    $(".as-duration").textContent = time(duration);
    $(".as-sample-rate").textContent = (project.sampleRate / 1000).toFixed(1) + " kHz";
    $(".as-mode-note").textContent = mode === "sequence" ? "End-to-end" : "Layered mix";
    $(".as-crossfade-value").textContent = Number($(".as-crossfade-input").value) + "s";
    $(".as-zoom-val").textContent = `${pxPerSec}px/s`;
    root.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("is-active", b.dataset.mode === mode));
    updateToolbarStates();
    updateAiCard();
    updatePlayhead();
  };

  const addAudio = async (file, id, { role = "song", stemModel = null, stemLabels = null, autoSeparate = false } = {}) => {
    if (role !== "recording" && !project.canAddSong()) {
      status(`5-song limit reached. Remove a song or record a voice layer instead.`);
      return null;
    }
    const buffer = await audio().decodeAudioData(await file.arrayBuffer());
    if (!project.tracks.length) project.sampleRate = buffer.sampleRate;
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice());
    history.commit();
    const track = project.addTrack(file.name.replace(/\.[^.]+$/, ""), { role });
    track.sourceId = id || "";
    const clip = project.addClip(track, { channels, sampleRate: buffer.sampleRate, delay: role === "recording" ? offset : 0 });
    const uiModel = safeStemModel($(".as-separation-model")?.value || "htdemucs_6s");
    const preferredModel = stemModel ? safeStemModel(stemModel) : uiModel;
    track.stemModel = preferredModel;
    if (stemLabels) track.stemLabels = { ...stemLabels };

    if (role !== "recording") {
      try {
        let separated = null;
        if (id) {
          setTrackSeparationState(id, {
            state: PROCESSING_STATES.RESTORING_CACHED_STEMS,
            model: preferredModel,
            mode: isHostedModel(preferredModel) ? "hosted" : "local",
            detail: "Checking saved project stems…",
          });
          // Probe across models on project load if no specific saved model was set (supports cross-device reopen).
          separated = await loadSavedStemAssets(id, stemModel ? preferredModel : null, buffer.sampleRate, {
            probeAllModels: !stemModel,
          });
        }
        // Only run automatic local separation on initial import; never silently upload a source file to hosted cloud Demucs.
        if (!separated && autoSeparate && !isHostedModel(preferredModel)) {
          separated = await separateAudio(file, id, preferredModel, buffer.sampleRate, { knownDurationSec: buffer.duration });
        }
        if (separated) {
          clip.stems = separated.stems;
          track.stemModel = separated.stemModel;
          track.stemLabels = { ...separated.stemLabels };
          track.stemManifest = separated.manifest || null;
          const modelMeta = getSeparationModelMeta(track.stemModel);
          clip.peaks = computePeaks(mixSelectedStems(channels, clip.stems, track.enabledStems), 360);
          setTrackSeparationState(id, {
            state: PROCESSING_STATES.COMPLETED,
            model: track.stemModel,
            mode: modelMeta.executionMode,
            detail: separated.cached
              ? `Restored ${Object.keys(clip.stems).length} saved stems (${modelMeta.shortLabel})`
              : `${modelMeta.shortLabel} separated ${Object.keys(clip.stems).length} stems`,
            error: null,
          });
          status(
            (separated.cached ? "Restored " : modelMeta.shortLabel + " separated ") +
            Object.keys(clip.stems).length + " stems for " + track.name + "; saved privately to this project.",
            "good"
          );
        } else {
          clip.peaks = computePeaks(channels, 360);
          setTrackSeparationState(id, {
            state: PROCESSING_STATES.IDLE,
            model: preferredModel,
            mode: isHostedModel(preferredModel) ? "hosted" : "local",
            detail: isHostedModel(preferredModel)
              ? "Click Separate (Self-hosted Demucs) to start Studio Quality separation."
              : "Click Separate (Local SCNet) to split stems.",
            error: null,
          });
          status(
            autoSeparate && isHostedModel(preferredModel)
              ? "Song loaded. Click Separate (Self-hosted Demucs) on the track to confirm self-hosted Demucs processing."
              : "Song loaded. Use Separate on its track to split stems."
          );
        }
      } catch (e) {
        clip.peaks = computePeaks(channels, 360);
        const msg = e?.name === "AbortError" ? "Local separation canceled." : e.message;
        status("Song loaded without separated stems: " + msg, e?.name === "AbortError" ? undefined : "error");
      }
    } else {
      clip.peaks = computePeaks(channels, 360);
    }
    if (id) {
      sourceCache.set(id, {
        channels: channels.map((ch) => ch.slice()),
        stems: clip.stems ? Object.fromEntries(Object.entries(clip.stems).map(([k, p]) => [k, p.map((ch) => ch.slice())])) : null,
        sampleRate: buffer.sampleRate,
        aiFeatures: track.aiFeatures || null,
      });
    }
    selectedClip = { trackId: track.id, clipId: clip.id };
    return track;
  };

  const applyScrollRestored = (scrollLeft = 0) => {
    const tl = $(".as-timeline-scroll");
    if (!tl || !Number.isFinite(scrollLeft)) return;
    tl.scrollLeft = Math.max(0, scrollLeft);
    requestAnimationFrame(() => {
      if (!destroyed && tl) tl.scrollLeft = Math.max(0, scrollLeft);
    });
  };

  const renderMissingBanner = (missingNames) => {
    let banner = root.querySelector(".as-missing-banner");
    if (!missingNames || !missingNames.length) {
      banner?.remove();
      return;
    }
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "as-missing-banner";
      const workbar = root.querySelector(".as-workbar");
      if (workbar) workbar.parentNode.insertBefore(banner, workbar);
      else root.appendChild(banner);
    }
    banner.innerHTML =
      `<i class="fa-solid fa-triangle-exclamation" style="font-size:16px;margin-top:2px"></i>` +
      `<div>` +
      `<strong>Missing audio assets (${missingNames.length})</strong>` +
      `<p>The following audio file(s) could not be retrieved from local project storage: <em>${missingNames.map(htmlEscape).join(", ")}</em>. You can re-import them or continue editing remaining tracks.</p>` +
      `</div>` +
      `<button type="button" class="as-missing-dismiss" aria-label="Dismiss warning">Dismiss</button>`;
    banner.querySelector(".as-missing-dismiss")?.addEventListener("click", () => {
      banner.remove();
    });
  };

  const loadProjectAudio = async () => {
    if (!projectId) {
      initialLoadDone = true;
      return;
    }
    const savedProj = getProject(projectId);
    if (!savedProj) {
      status("Project not found. Return to Room.");
      initialLoadDone = true;
      return;
    }

    const wsSession = await loadWorkspaceSession(projectId);
    let previous = wsSession?.audioStudio || null;
    if (!previous) {
      previous = readLegacy();
      if (previous) {
        // Migrate legacy localStorage mix settings into IndexedDB cleanly
        saveWorkspaceSession(projectId, {
          ...(wsSession || normalizeWorkspaceSession(null, projectId)),
          audioStudio: previous,
        }).catch(() => {});
      }
    }
    lastSyncedSessionAt = wsSession?.updatedAt || Date.now();

    (previous?.excluded || []).forEach((id) => excluded.add(id));
    const files = (savedProj.files || []).filter(
      (f) => f.role !== "mix-export" && (String(f.type || "").startsWith("audio/") || AUDIO_FILE_RE.test(f.name || ""))
    );
    const missingList = [];
    for (const meta of files) {
      const role = meta.role === "recording" ? "recording" : "song";
      if (role !== "recording" && !project.canAddSong()) break;
      projectAudioIds.add(meta.id);
      if (loaded.has(meta.id) || excluded.has(meta.id) || inFlightSourceIds.has(meta.id)) continue;
      inFlightSourceIds.add(meta.id);
      try {
        const record = await getProjectFileRecord(meta.id);
        if (!record?.blob) throw new Error("Saved file record missing.");
        const file = new File([record.blob], meta.name || record.name || "audio-file", { type: meta.type || record.type || record.blob.type || "application/octet-stream" });
        const savedTrack = previous?.tracks?.find((item) => item.sourceId === meta.id);
        await addAudio(file, meta.id, {
          role,
          stemModel: savedTrack?.stemModel,
          stemLabels: savedTrack?.stemLabels,
          autoSeparate: autoSeparateIds.has(meta.id),
        });
        autoSeparateIds.delete(meta.id);
        loaded.add(meta.id);
        missingAssetsSet.delete(meta.id);
      } catch (e) {
        missingAssetsSet.add(meta.id);
        missingList.push(meta.name || meta.id);
        status("Could not load " + (meta.name || meta.id) + ": " + e.message);
      } finally {
        inFlightSourceIds.delete(meta.id);
      }
    }
    renderMissingBanner(missingList);
    restoreFromSession(previous);
    rebuildStemTimelineTracks(previous?.tracks || []);
    restoreStemLaneSelection(previous);
    const restoredTrackWithModel = project.tracks.find((tr) => tr.role === "song" && tr.stemModel === "htdemucs_6s" && tr.clips?.[0]?.stems)
      || project.tracks.find((tr) => tr.role === "song" && tr.stemModel && tr.stemModel !== "fast_preview" && tr.clips?.[0]?.stems);
    if (restoredTrackWithModel && $(".as-separation-model") && $(".as-separation-model").dataset.userSelected !== "true") {
      $(".as-separation-model").value = safeStemModel(restoredTrackWithModel.stemModel);
    }
    project.tracks.forEach(refreshTrackWaveforms);
    redrawTimeline();
    if (previous?.timelineScrollLeft) applyScrollRestored(previous.timelineScrollLeft);
    initialLoadDone = true;
    await persistNow();
    status(files.length ? `${project.songCount()} song(s) loaded and ready.` : "Project ready. Import up to 5 songs or record voice.");

    // Check and resume any interrupted cloud separation jobs on unseparated song tracks.
    for (const track of project.tracks) {
      if (track.role !== "recording" && track.sourceId && !track.clips?.[0]?.stems) {
        void resumePendingHostedJobForTrack(track, track.clips?.[0]?.sampleRate || project.sampleRate);
      }
    }
  };

  const syncFromStorage = async () => {
    if (!projectId || destroyed) return;
    const wsSession = await loadWorkspaceSession(projectId);
    if (!wsSession || (wsSession.updatedAt || 0) <= lastSyncedSessionAt) {
      await loadProjectAudio();
      return;
    }
    lastSyncedSessionAt = wsSession.updatedAt || Date.now();
    // Ensure any newly added project files are loaded first
    const savedProj = getProject(projectId);
    const files = (savedProj?.files || []).filter(
      (f) => f.role !== "mix-export" && (String(f.type || "").startsWith("audio/") || AUDIO_FILE_RE.test(f.name || ""))
    );
    const missingList = [];
    for (const meta of files) {
      const role = meta.role === "recording" ? "recording" : "song";
      if (role !== "recording" && !project.canAddSong()) break;
      projectAudioIds.add(meta.id);
      if (loaded.has(meta.id) || excluded.has(meta.id) || inFlightSourceIds.has(meta.id)) continue;
      inFlightSourceIds.add(meta.id);
      try {
        const record = await getProjectFileRecord(meta.id);
        if (!record?.blob) throw new Error("Saved file record missing.");
        const file = new File([record.blob], meta.name || record.name || "audio-file", { type: meta.type || record.type || record.blob.type || "application/octet-stream" });
        const savedTrack = wsSession.audioStudio?.tracks?.find((item) => item.sourceId === meta.id);
        await addAudio(file, meta.id, {
          role,
          stemModel: savedTrack?.stemModel,
          stemLabels: savedTrack?.stemLabels,
          autoSeparate: autoSeparateIds.has(meta.id),
        });
        autoSeparateIds.delete(meta.id);
        loaded.add(meta.id);
        missingAssetsSet.delete(meta.id);
      } catch (e) {
        missingAssetsSet.add(meta.id);
        missingList.push(meta.name || meta.id);
      } finally {
        inFlightSourceIds.delete(meta.id);
      }
    }
    if (missingList.length) renderMissingBanner(missingList);
    if (wsSession.audioStudio) {
      restoreFromSession(wsSession.audioStudio);
      rebuildStemTimelineTracks(wsSession.audioStudio.tracks || []);
      restoreStemLaneSelection(wsSession.audioStudio);
      project.tracks.forEach(refreshTrackWaveforms);
      redrawTimeline();
      applyScrollRestored(wsSession.audioStudio.timelineScrollLeft || 0);
      await persistNow();
    }
  };



  const cutAtPlayhead = () => {
    if (!project.tracks.length) return;
    let didSplit = false;
    history.commit();
    const targetTrack = selectedClip ? project.tracks.find((t) => t.id === selectedClip.trackId) : null;
    const targetClip = targetTrack?.clips.find((c) => c.id === selectedClip?.clipId);
    if (targetClip && offset > targetClip.start + 0.08 && offset < targetClip.start + clipDuration(targetClip) - 0.08) {
      const split = project.splitClipAt(targetTrack.id, targetClip.id, offset);
      if (split) { selectedClip = { trackId: targetTrack.id, clipId: split[1].id }; didSplit = true; }
    }
    if (!didSplit) {
      for (const t of project.tracks) {
        for (const c of [...t.clips]) {
          if (offset > c.start + 0.08 && offset < c.start + clipDuration(c) - 0.08) {
            const split = project.splitClipAt(t.id, c.id, offset);
            if (split && !selectedClip) selectedClip = { trackId: t.id, clipId: split[1].id };
            if (split) {
              selectedClip = { trackId: t.id, clipId: split[1].id };
              didSplit = true;
            }
          }
        }
      }
    }
    if (!didSplit) {
      status("Place the playhead inside a segment before cutting.");
      return;
    }
    edited(`Cut segment at ${fineTime(offset)}.`);
    persist();
    redrawTimeline();
  };

  const deleteSelectedSegment = () => {
    if (!selectedClip) return;
    history.commit();
    const tid = selectedClip.trackId;
    const ok = project.removeClip(tid, selectedClip.clipId);
    if (!ok) return;
    const remTrack = project.tracks.find((t) => t.id === tid && t.clips.length) || project.tracks.find((t) => t.clips.length);
    selectedClip = remTrack ? { trackId: remTrack.id, clipId: remTrack.clips[0].id } : null;
    edited("Removed cut segment — silent gap preserved on timeline.");
    persist();
    redrawTimeline();
  };

  const toggleMicRecord = async () => {
    const btns = root.querySelectorAll(".as-rec-btn, .as-fs-rec");
    if (micRecording) {
      micRecording = false;
      clearInterval(micRecTimer);
      try { micNode?.disconnect(); } catch {}
      try { micSource?.disconnect(); } catch {}
      try { micStream?.getTracks().forEach((tr) => tr.stop()); } catch {}
      micNode = null; micSource = null; micStream = null;
      btns.forEach((b) => { b.classList.remove("is-recording"); b.innerHTML = '<i class="fa-solid fa-microphone"></i> <span>Record voice</span>'; });

      const totalLen = micChunks.reduce((s, a) => s + a.length, 0);
      if (totalLen > 128) {
        const ac = audio();
        const merged = new Float32Array(totalLen);
        let p = 0;
        for (const chunk of micChunks) { merged.set(chunk, p); p += chunk.length; }
        micChunks = [];
        history.commit();
        const recNum = project.tracks.filter((t) => t.role === "recording").length + 1;
        const track = project.addTrack(`Voice Take ${recNum}`, { role: "recording" });
        const channels = [merged, merged.slice()];
        const clip = project.addClip(track, {
          channels,
          sampleRate: ac.sampleRate,
          delay: offset,
        });
        clip.peaks = computePeaks(clip.channels, 360);
        selectedClip = { trackId: track.id, clipId: clip.id };
        if (projectId) {
          try {
            const wav = encodeWav(channels, ac.sampleRate);
            const recFileName = `voice-take-${recNum}-${Date.now().toString(36)}.wav`;
            const recFile = new File([wav], recFileName, { type: "audio/wav" });
            const updatedProj = await addFilesToProject(projectId, [{ file: recFile, role: "recording" }], { silent: true });
            const savedMeta = updatedProj?.files?.[updatedProj.files.length - 1];
            if (savedMeta?.id) {
              track.sourceId = savedMeta.id;
              projectAudioIds.add(savedMeta.id);
              loaded.add(savedMeta.id);
              sourceCache.set(savedMeta.id, {
                channels: channels.map((c) => c.slice()),
                stems: null,
                sampleRate: ac.sampleRate,
                aiFeatures: null,
              });
            }
          } catch { /* fallback to in-memory take if quota reached */ }
        }
        edited(`Recorded voice take (${fineTime(totalLen / ac.sampleRate)}) placed at ${fineTime(offset)}.`);
        persist(0);
        redrawTimeline();
      } else {
        micChunks = [];
        status("Voice capture was too short.");
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      status("Microphone capture is unavailable in this browser context.");
      return;
    }
    try {
      stopPlayback(false);
      const ac = audio();
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      micSource = ac.createMediaStreamSource(micStream);
      micChunks = [];
      micNode = ac.createScriptProcessor(2048, 1, 1);
      micNode.onaudioprocess = (ev) => {
        if (!micRecording) return;
        micChunks.push(ev.inputBuffer.getChannelData(0).slice());
      };
      micSource.connect(micNode);
      micNode.connect(ac.destination);
      micRecording = true;
      micRecStartMs = Date.now();
      btns.forEach((b) => { b.classList.add("is-recording"); b.innerHTML = '<i class="fa-solid fa-stop"></i> <span>Stop 0.0s</span>'; });
      micRecTimer = setInterval(() => {
        const sec = ((Date.now() - micRecStartMs) / 1000).toFixed(1);
        btns.forEach((b) => { const sp = b.querySelector("span"); if (sp) sp.textContent = `Stop ${sec}s`; });
      }, 150);
      status(`Recording voice onto timeline at ${fineTime(offset)}…`, "working");
    } catch (e) {
      status(`Microphone access unavailable: ${e.message}`);
    }
  };

  const buildMix = async ({ forcePass = null } = {}) => {
    if (!project.tracks.length) { status("Add at least one song or voice recording first."); return null; }
    const pass = forcePass || (hasPlayedPass1 && editsPendingPass2 ? 2 : 1);
    project.aiBlendEnabled = aiEnabled;
    project.aiPass = pass;
    project.arrange(mode, Number($(".as-crossfade-input").value) || 0);
    status(aiEnabled ? (pass >= 2 ? "Running Pass 2 AI seamless splice & vocal blend…" : "Running Pass 1 AI tempo & groove blend…") : "Rendering raw multitrack mix…", "working");
    await new Promise((r) => setTimeout(r, 25));

    try {
      const cap = aiEnabled ? "audio.ai_blend" : "audio.mix";
      const out = await runSteps([{ id: "mix", tool: TOOL, capability: cap, input: { project, pass } }]);
      const mix = out.mix.output;
      if (!mix.length) { status("All segments are muted or empty."); return null; }
      const buffer = audio().createBuffer(2, mix.length, mix.sampleRate);
      buffer.copyToChannel(mix.channels[0], 0);
      buffer.copyToChannel(mix.channels[1] || mix.channels[0], 1);
      rendered = buffer;

      if (aiEnabled) {
        hasPlayedPass1 = true;
        editsPendingPass2 = false;
        lastAiPass = pass;
        if (mix.plan?.anchorBpm) detectedAnchorBpm = mix.plan.anchorBpm;
      }

      const peak = Math.max(0, Number(mix.peak) || 0), db = peak ? 20 * Math.log10(peak) : -Infinity;
      $(".as-peak").textContent = Number.isFinite(db) ? db.toFixed(1) + " dB" : "−∞ dB";
      $(".as-meter-fill").style.width = Math.min(100, peak * 100) + "%";
      setVuNeedles(peak);
      renderStudioRackVisuals();
      redrawTimeline();
      persist();
      status(aiEnabled ? (pass >= 2 ? "Pass 2 AI blend complete — seams & vocals tuned." : `Pass 1 groove sync ready (${Math.round(detectedAnchorBpm || 120)} BPM). Pause & edit to refine.`) : "Mix rendered.", "good");
      return out;
    } catch (e) {
      status("Could not render mix: " + e.message);
      return null;
    }
  };

  const stopSource = () => {
    const old = source; source = null;
    if (old) { old.onended = null; try { old.stop(); } catch {} try { old.disconnect(); } catch {} }
  };
  const setPlayLabel = () => {
    const html = playing ? '<i class="fa-solid fa-pause"></i> Pause' : '<i class="fa-solid fa-play"></i> Play mix';
    $(".as-play").innerHTML = html;
    const fsP = $(".as-fs-play");
    if (fsP) fsP.innerHTML = playing ? '<i class="fa-solid fa-pause"></i> Pause' : '<i class="fa-solid fa-play"></i> Play';
  };
  const stopPlayback = (reset) => {
    playing = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0; stopSource();
    if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
    if (reset) offset = 0;
    setPlayLabel();
    updatePlayhead();
  };
  const pause = () => {
    if (!playing || !ctx) return;
    offset = Math.min(rendered?.duration || 0, Math.max(0, ctx.currentTime - startedAt));
    stopPlayback(false);
    status("Paused — cut segments, drag clips, or toggle stems, then press Play.");
  };
  let mixing = false;
  const play = async () => {
    if (mixing) return;
    if (!rendered || editsPendingPass2) {
      mixing = true;
      let out = null;
      try {
        out = await buildMix();
      } finally {
        mixing = false;
      }
      if (!out || !rendered) return;
    }
    const ac = audio();
    if (offset >= rendered.duration) offset = 0;
    stopSource();
    const next = ac.createBufferSource();
    next.buffer = rendered;
    next.connect(ac.destination);
    source = next; playing = true; startedAt = ac.currentTime - offset;
    setPlayLabel();
    next.onended = () => {
      if (source !== next) return;
      source = null; playing = false; offset = 0;
      if (raf) cancelAnimationFrame(raf);
      raf = 0; setPlayLabel(); updatePlayhead();
      status("Playback finished.", "good");
    };
    next.start(0, offset);
    const tick = () => {
      if (!playing) return;
      offset = Math.min(rendered.duration, Math.max(0, ac.currentTime - startedAt));
      updatePlayhead();
      if (playing) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    status(lastAiPass >= 2 ? "Playing Pass 2 AI-blended master." : "Playing Pass 1 synced mix.", "good");
  };

  const updateMasteringDisplay = (channels, sr) => {
    const metrics = computeMasteringMetrics(channels, sr);
    const lufsEl = $(".as-lufs-val"), rmsEl = $(".as-rms-val"), tpEl = $(".as-truepeak-val");
    if (lufsEl) lufsEl.textContent = `${metrics.lufsEstimate} LUFS`;
    if (rmsEl) rmsEl.textContent = `${metrics.rmsDbfs} dB RMS`;
    if (tpEl) {
      tpEl.textContent = `${metrics.truePeak} dB TP${metrics.isClipping ? " (CLIP)" : ""}`;
      tpEl.style.color = metrics.isClipping ? "#ef4444" : "inherit";
    }
  };

  const renderWavBuffer = async () => {
    const pass = aiEnabled ? (hasPlayedPass1 || project.tracks.some((t) => t.role === "recording" || t.clips.length > 1) ? 2 : 1) : 0;
    project.aiBlendEnabled = aiEnabled;
    project.aiPass = pass;
    project.arrange(mode, Number($(".as-crossfade-input").value) || 0);
    const out = await runSteps([
      { id: "mix", tool: TOOL, capability: aiEnabled ? "audio.ai_blend" : "audio.mix", input: { project, pass } },
      { id: "wav", tool: TOOL, capability: "audio.export", after: ["mix"] },
    ]);
    if (out.mix?.output?.channels) {
      updateMasteringDisplay(out.mix.output.channels, project.sampleRate);
    }
    return out.wav.output.wav;
  };

  const importFiles = async (files) => {
    if (!files.length) return;
    stopPlayback(true);
    status("Adding songs to project storage…", "working");
    try {
      const existingIds = new Set((getProject(projectId)?.files || []).map((item) => item.id));
      const updatedProject = await addFilesToProject(projectId, files, { silent: embedded });
      (updatedProject?.files || []).forEach((item) => {
        if (item.id && !existingIds.has(item.id) && item.role !== "mix-export" && (String(item.type || "").startsWith("audio/") || AUDIO_FILE_RE.test(item.name || ""))) {
          autoSeparateIds.add(item.id);
        }
      });
      await loadProjectAudio();
    } catch (e) {
      status("Could not save songs: " + e.message);
    }
  };

  const fullscreenController = createWorkspaceFullscreen(root, {
    onChange: (active) => {
      isFullscreen = active;
      if (destroyed) return;
      root.querySelectorAll("[data-as-fullscreen]").forEach((button) => {
        button.innerHTML = active ? '<i class="fa-solid fa-compress"></i> Exit full screen' : '<i class="fa-solid fa-expand"></i> Full screen';
        button.setAttribute("aria-label", active ? "Exit full screen" : "Enter full screen");
        button.setAttribute("title", active ? "Exit full screen" : "Enter full screen");
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      redrawTimeline();
    },
  });
  const setFullscreen = (on) => on ? fullscreenController.enter() : fullscreenController.exit();

  const confirmBeforeLeave = async () => {
    if (!sessionDirty && !saveTimer && !savePromise) return true;
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "as-leave-backdrop";
      backdrop.innerHTML = `<section class="as-leave-dialog" role="dialog" aria-modal="true" aria-labelledby="as-leave-title">
        <h2 id="as-leave-title">Save this studio project?</h2>
        <p>Your latest audio edits or stem results have not finished saving. Save the project before leaving so your timeline and work remain available next time.</p>
        <div class="as-leave-actions">
          <button type="button" data-as-stay>Stay here</button>
          <button type="button" class="is-save" data-as-save-leave>Save &amp; Leave</button>
        </div>
      </section>`;
      root.appendChild(backdrop);
      const stay = backdrop.querySelector("[data-as-stay]");
      const save = backdrop.querySelector("[data-as-save-leave]");
      const finish = (allowed) => {
        backdrop.remove();
        resolve(allowed);
      };
      stay?.addEventListener("click", () => finish(false), { once: true });
      backdrop.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      });
      save?.addEventListener("click", async () => {
        save.disabled = true;
        save.textContent = "Saving…";
        const saved = await persistNow();
        if (saved) finish(true);
        else {
          save.disabled = false;
          save.textContent = "Retry save";
          const note = backdrop.querySelector("p");
          if (note) note.textContent = "The project could not be saved. Check your connection or storage access, then retry. Stay here to avoid losing your changes.";
        }
      });
      save?.focus();
    });
  };

  const onBeforeUnload = (event) => {
    if (!sessionDirty && !saveTimer && !savePromise) return;
    event.preventDefault();
    event.returnValue = "";
    return "";
  };
  window.addEventListener("beforeunload", onBeforeUnload);

  $(".as-back")?.addEventListener("click", () => {
    stopPlayback(true);
    if (navigate) navigate(projectId ? "room/workspace" : "room", projectId ? { project: projectId } : {});
  });
  root.querySelectorAll(".as-btn-save-session").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await persistNow();
        status("Session saved to project storage.", "good");
      } catch (err) {
        status("Save failed: " + err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });
  });
  root.querySelectorAll(".as-restore-session").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!projectId) return;
      btn.disabled = true;
      try {
        status("Restoring last saved session…", "working");
        const wsSession = await loadWorkspaceSession(projectId);
        const savedCfg = wsSession?.audioStudio || readLegacy();
        if (savedCfg) {
          restoreFromSession(savedCfg);
          project.tracks.forEach(refreshTrackWaveforms);
          redrawTimeline();
          if (savedCfg.timelineScrollLeft) applyScrollRestored(savedCfg.timelineScrollLeft);
          setSaveStatus("saved");
          status("Session restored.", "good");
        } else {
          status("No saved session found for this project.");
        }
      } catch (err) {
        status("Restore failed: " + err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });
  });
  root.querySelectorAll(".as-import").forEach((b) => b.addEventListener("click", () => $(".as-file-input").click()));
  $(".as-separation-model")?.addEventListener("change", (event) => { event.currentTarget.dataset.userSelected = "true"; });
  $(".as-file-input").addEventListener("change", async (e) => { const files = Array.from(e.target.files || []); e.target.value = ""; await importFiles(files); });
  root.querySelectorAll(".as-rec-btn, .as-fs-rec").forEach((b) => b.addEventListener("click", () => toggleMicRecord()));
  root.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
    mode = b.dataset.mode === "sequence" ? "sequence" : "layer";
    edited(`Switched to ${mode} mode.`);
    redrawTimeline();
    persist();
  }));
  $(".as-crossfade-input").addEventListener("input", () => { $(".as-crossfade-value").textContent = Number($(".as-crossfade-input").value) + "s"; edited("Crossfade updated."); });
  $(".as-crossfade-input").addEventListener("change", () => { redrawTimeline(); persist(); });
  $(".as-ai-check").addEventListener("change", (e) => { aiEnabled = Boolean(e.target.checked); edited(aiEnabled ? "2-Pass AI Blend enabled." : "AI Blend bypassed."); persist(); });
  $(".as-undo").addEventListener("click", () => { if (history.undo()) { syncExcluded(); project.tracks.forEach(refreshTrackWaveforms); edited("Undid edit."); redrawTimeline(); persist(); } });
  $(".as-redo").addEventListener("click", () => { if (history.redo()) { syncExcluded(); project.tracks.forEach(refreshTrackWaveforms); edited("Redid edit."); redrawTimeline(); persist(); } });
  root.querySelectorAll(".as-play, .as-fs-play").forEach((b) => b.addEventListener("click", () => {
    if (playing) pause();
    else play().catch((e) => status("Playback failed: " + e.message));
  }));
  $(".as-stop").addEventListener("click", () => stopPlayback(true));
  root.querySelectorAll(".as-cut-btn, .as-fs-cut").forEach((b) => b.addEventListener("click", cutAtPlayhead));
  root.querySelectorAll(".as-del-clip-btn, .as-fs-del").forEach((b) => b.addEventListener("click", deleteSelectedSegment));
  $(".as-snap-btn").addEventListener("click", (e) => {
    snapEnabled = !snapEnabled;
    e.currentTarget.classList.toggle("is-active", snapEnabled);
    persist();
  });
  root.querySelectorAll(".as-zoom-in, .as-fs-zin").forEach((b) => b.addEventListener("click", () => {
    pxPerSec = Math.min(160, pxPerSec + 16);
    redrawTimeline();
    persist();
  }));
  root.querySelectorAll(".as-zoom-out, .as-fs-zout").forEach((b) => b.addEventListener("click", () => {
    pxPerSec = Math.max(28, pxPerSec - 16);
    redrawTimeline();
    persist();
  }));
  root.querySelectorAll("[data-as-fullscreen]").forEach((button) => button.addEventListener("click", () => fullscreenController.toggle()));
  bindDeviceOperationAlertButton(root.querySelector("[data-as-device-alerts]"), { onStatus: (message) => status(message, "good") });
  $(".as-fs-exit")?.addEventListener("click", () => setFullscreen(false));

  $(".as-export").addEventListener("click", async () => {
    if (!project.tracks.length) { status("Add at least one audio file before exporting."); return; }
    const btn = $(".as-export"); btn.disabled = true; stopPlayback(true);
    try {
      status("Mastering final WAV with AI blend…", "working");
      const wav = await renderWavBuffer();
      const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
      const base = (getProject(projectId)?.name || "sp-flow-remix").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const a = Object.assign(document.createElement("a"), { href: url, download: `${base}-mix.wav` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status("WAV exported cleanly.", "good");
      notifyDeviceOperation({ title: "Audio export complete", body: base + "-mix.wav is ready to use.", tag: "audio-export-" + projectId, route: "#room", tool: "audio-remix" });
    } catch (e) {
      status("WAV export failed: " + e.message);
    } finally {
      btn.disabled = false;
    }
  });

  $(".as-save-mix-proj")?.addEventListener("click", async () => {
    if (!projectId || !project.tracks.length) { status("Add at least one track before saving mix."); return; }
    const btn = $(".as-save-mix-proj"); btn.disabled = true; stopPlayback(false);
    try {
      status("Rendering & saving master WAV into Project Files…", "working");
      const wav = await renderWavBuffer();
      const fileName = `sp-mix-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.wav`;
      const wavFile = new File([wav], fileName, { type: "audio/wav" });
      const updated = await addFilesToProject(projectId, [{ file: wavFile, role: "mix-export" }], { silent: embedded });
      const latestMeta = updated?.files?.[updated.files.length - 1] || { name: fileName, type: "audio/wav", size: wav.byteLength };
      status(`Saved ${fileName} to Project Files.`, "good");
      notifyDeviceOperation({ title: "Audio mix saved", body: fileName + " was saved to your project files.", tag: "audio-project-save-" + projectId, route: "#room", tool: "audio-remix" });
      if (typeof onMixSaved === "function") onMixSaved(latestMeta, updated);
    } catch (e) {
      status("Could not save mix: " + e.message);
    } finally {
      btn.disabled = false;
    }
  });

  $(".as-export-json")?.addEventListener("click", () => {
    const sessionState = serializeAudioState();
    const jsonStr = JSON.stringify(sessionState, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: `sp-flow-session-${projectId || "audio"}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status("Session JSON exported successfully.", "good");
    notifyDeviceOperation({ title: "Audio session backup ready", body: "Your SP-Flow session JSON backup has been exported.", tag: "audio-session-json-" + projectId, route: "#room", tool: "audio-remix" });
  });

  $(".as-export-stems")?.addEventListener("click", async () => {
    if (!project.tracks.length) { status("Add tracks before exporting stems."); return; }
    status("Exporting individual stem tracks…", "working");
    try {
      let count = 0;
      for (const t of project.tracks) {
        for (const [stemKey, pair] of Object.entries(t.clips[0]?.stems || {})) {
          if (!pair || !pair[0]) continue;
          const wav = encodeWav(pair, project.sampleRate);
          const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
          const stemName = String(t.stemLabels?.[stemKey] || STEM_META[stemKey]?.label || stemKey).toLowerCase().replace(/[^a-z0-9]+/g, "-");
          const a = Object.assign(document.createElement("a"), { href: url, download: `${t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${stemName}.wav` });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          count++;
        }
      }
      status(`Exported ${count} stem files successfully.`, "good");
      notifyDeviceOperation({ title: "Audio stems exported", body: count + " individual stem file(s) have been exported.", tag: "audio-stems-export-" + projectId, route: "#room", tool: "audio-remix" });
    } catch (e) {
      status("Stem export failed: " + e.message);
    }
  });

  $(".as-timeline-scroll").addEventListener("click", (e) => {
    if (e.target.closest(".as-track-panel") || e.target.closest(".as-clip")) return;
    const gutter = getTrackGutter();
    const rect = $(".as-timeline-content").getBoundingClientRect();
    const seconds = Math.max(0, (e.clientX - rect.left - gutter) / pxPerSec);
    const wasPlaying = playing;
    if (wasPlaying) pause();
    offset = Math.min(Math.max(duration, 18), seconds);
    updatePlayhead();
    persist();
    if (wasPlaying) play().catch((err) => status("Could not seek: " + err.message));
  });

  const timeline = $(".as-timeline-scroll");
  timeline.addEventListener("scroll", () => {
    if (initialLoadDone) persist(420);
  }, { passive: true });
  timeline.addEventListener("dragover", (e) => { e.preventDefault(); timeline.classList.add("is-dragging"); });
  timeline.addEventListener("dragleave", () => timeline.classList.remove("is-dragging"));
  timeline.addEventListener("drop", async (e) => {
    e.preventDefault(); timeline.classList.remove("is-dragging");
    await importFiles(Array.from(e.dataTransfer?.files || []).filter((f) => String(f.type || "").startsWith("audio/") || AUDIO_FILE_RE.test(f.name || "")));
  });

  // Interactive FX Rack: EQ chips, bypass toggles, rotary knobs & range sync
  root.querySelectorAll("[data-eq-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sel = $(".as-eq-select");
      if (sel) sel.value = btn.dataset.eqPreset;
      fxState.eq = true;
      renderStudioRackVisuals();
      status(`EQ preset set to ${getEqPresetMeta(btn.dataset.eqPreset).label}.`);
    });
  });
  $(".as-eq-select")?.addEventListener("change", () => {
    renderStudioRackVisuals();
    status(`EQ preset set to ${getEqPresetMeta($(".as-eq-select").value).label}.`);
  });
  root.querySelectorAll("[data-fx-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.fxToggle;
      fxState[key] = !fxState[key];
      renderStudioRackVisuals();
      status(`${key.toUpperCase()} module ${fxState[key] ? "engaged" : "bypassed"}.`);
    });
  });
  $(".as-comp-input")?.addEventListener("input", renderStudioRackVisuals);
  $(".as-reverb-input")?.addEventListener("input", renderStudioRackVisuals);

  const bindRotaryKnob = (knobKey, inputSelector, defaultVal) => {
    const knob = root.querySelector(`[data-knob="${knobKey}"]`);
    const input = $(inputSelector);
    if (!knob || !input) return;
    const setVal = (next) => {
      const v = Math.max(0, Math.min(1, Math.round(next * 20) / 20));
      input.value = String(v);
      fxState[knobKey] = true;
      renderStudioRackVisuals();
    };
    knob.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      const startY = e.clientY;
      const startVal = Number(input.value);
      try { knob.setPointerCapture?.(e.pointerId); } catch {}
      const onMove = (ev) => setVal(applyKnobDragDelta(startVal, ev.clientY - startY, { min: 0, max: 1, step: 0.05, sensitivity: 140 }));
      const onUp = () => {
        knob.removeEventListener("pointermove", onMove);
        knob.removeEventListener("pointerup", onUp);
        knob.removeEventListener("pointercancel", onUp);
      };
      knob.addEventListener("pointermove", onMove);
      knob.addEventListener("pointerup", onUp);
      knob.addEventListener("pointercancel", onUp);
    });
    knob.addEventListener("dblclick", () => setVal(defaultVal));
    knob.addEventListener("wheel", (e) => {
      e.preventDefault();
      setVal(Number(input.value) + (e.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: false });
    knob.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); setVal(Number(input.value) + 0.05); }
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); setVal(Number(input.value) - 0.05); }
      else if (e.key === "Home") { e.preventDefault(); setVal(0); }
      else if (e.key === "End") { e.preventDefault(); setVal(1); }
    });
  };
  bindRotaryKnob("comp", ".as-comp-input", 0.5);
  bindRotaryKnob("space", ".as-reverb-input", 0.2);

  redrawTimeline();
  renderStudioRackVisuals();
  setVuNeedles(0);
  loadProjectAudio().catch((e) => { initialLoadDone = true; status("Studio could not load: " + e.message); });

  return {
    project,
    importFiles,
    redrawTimeline,
    setFullscreen,
    getState: serializeAudioState,
    getBenchmarks: readBenchmarks,
    getTrackSeparationState: (sourceId) => trackSeparationState.get(sourceId) || null,
    flush: () => (!sessionDirty && !saveTimer) ? Promise.resolve(true) : persistNow(),
    beforeLeave: confirmBeforeLeave,
    suspend() {
      stopPlayback(false);
      persistNow().catch(() => {});
    },
    resume() {
      if (projectId) syncFromStorage().catch(() => {});
    },
    onProjectsChanged() {
      if (projectId) syncFromStorage().catch(() => {});
    },
    destroy() {
      destroyed = true;
      fullscreenController.destroy();
      window.removeEventListener("beforeunload", onBeforeUnload);
      for (const ctrl of activeSeparationAbort.values()) ctrl.abort();
      activeSeparationAbort.clear();
      cancelAllSCNetJobs();
      disposeSCNetWorker();
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = 0;
      }
      stopPlayback(true);
      if (micRecording) toggleMicRecord();
      if (raf) cancelAnimationFrame(raf);
      if (ctx && typeof ctx.close === "function" && ctx.state !== "closed") {
        ctx.close().catch(() => {});
        ctx = null;
      }
      sourceCache.clear();
      loaded.clear();
      projectAudioIds.clear();
      trackSeparationState.clear();
    },
  };
}

export const audioStudioRoute = {
  parentTab: "room",
  render: ({ params }) => {
    const pid = params?.project || "";
    const proj = pid ? getProject(pid) : null;
    if (!proj) {
      return `
        <div class="pg-card pg-empty-state" style="margin-top:24px">
          <div class="pg-empty-ico"><i class="fa-solid fa-folder-plus"></i></div>
          <h3>Select or Create a Project First</h3>
          <p>Audio Remix Studio requires a project workspace so tracks, stems, and timeline cuts stay saved.</p>
          <button type="button" class="pg-primary-btn" data-go="room/create?tool=sp-audio-remix&redirect=audio-studio&reason=project-required">Create or Open Project</button>
        </div>`;
    }
    return '<div class="as-route-host"></div>';
  },
  mount(page, { params, navigate }) {
    const pid = params?.project || "";
    if (!pid || !getProject(pid)) return;
    setActiveProjectId(pid);
    const host = page.querySelector(".as-route-host");
    if (!host) return;
    const api = mountAudioStudio(host, { projectId: pid, embedded: false, navigate });
    if (api) {
      page._spLifecycle = {
        flush: () => api.flush?.(),
        beforeLeave: () => api.beforeLeave?.(),
        suspend: () => api.suspend?.(),
        resume: () => api.resume?.(),
        onProjectsChanged: () => api.onProjectsChanged?.(),
        destroy: () => api.destroy?.(),
      };
    }
  },
};
