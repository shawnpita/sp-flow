import { createProject as createAudioProject, clipDuration, MAX_SONGS } from "./audio-project.js";
import { registerAudioEngine } from "./audio-engine.js";
import { createHistory } from "./audio-history.js";
import { computePeaks, drawWaveform } from "./audio-waveform.js";
import { STEM_KEYS, STEM_META, mixSelectedStems, activeStemCount, createDefaultStemMask } from "./audio-stems.js";
import { encodeWav } from "./audio-export.js";
import { computeMasteringMetrics } from "./audio-renderer.js";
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
".as-studio-shell{width:100%;max-width:1480px;margin:0 auto;padding:6px 0 42px;display:grid;gap:14px;color:var(--ink-primary);font-family:var(--apple-font);--as-surface:rgba(255,255,255,0.86);--as-panel-solid:#f8fafc;--as-well:rgba(241,245,249,0.88);--as-hairline:rgba(15,23,42,0.09);--as-lane-bg:#f8fafc;--as-grid-line:rgba(15,23,42,0.06)}",
".hmpg-dark-mode .as-studio-shell{--as-surface:rgba(17,24,39,0.88);--as-panel-solid:#0f172a;--as-well:rgba(9,13,22,0.92);--as-hairline:rgba(255,255,255,0.1);--as-lane-bg:#0a0f1a;--as-grid-line:rgba(255,255,255,0.06)}",
".as-studio-shell.is-embedded{padding:0;gap:12px}",
".as-panel,.as-topbar{background:var(--as-surface);border:1px solid var(--as-hairline);backdrop-filter:var(--glass-blur);-webkit-backdrop-filter:var(--glass-blur);box-shadow:var(--glass-highlight),0 14px 34px rgba(15,23,42,0.08);border-radius:20px}",
".hmpg-dark-mode .as-panel,.hmpg-dark-mode .as-topbar{box-shadow:inset 0 1px 0 rgba(255,255,255,0.06),0 18px 40px rgba(0,0,0,0.42)}",
".as-topbar{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 18px;flex-wrap:wrap}",
".as-top-left{display:flex;align-items:center;gap:13px;min-width:0}",
".as-back{width:40px;height:40px;flex:0 0 40px;border:1px solid var(--as-hairline);border-radius:12px;background:var(--as-well);color:inherit;display:grid;place-items:center;cursor:pointer;transition:transform .18s ease,border-color .18s ease}.as-back:hover{transform:translateY(-1px);border-color:rgba(249,115,22,.45)}",
".as-brand-icon{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(145deg,rgba(249,115,22,.18),rgba(14,165,233,.14));border:1px solid rgba(249,115,22,.28);color:#f97316;font-size:17px}",
".as-heading{min-width:0}.as-heading h1{font-size:clamp(18px,2.1vw,23px);font-weight:800;letter-spacing:-.55px;line-height:1.12;margin:0 0 3px}.as-heading p{font-size:12px;color:var(--ink-secondary);margin:0;overflow-wrap:anywhere}",
".as-top-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}",
".as-btn{min-height:40px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:8px 14px;border-radius:11px;border:1px solid var(--as-hairline);background:var(--as-well);color:var(--ink-primary);font:650 12px var(--apple-font);cursor:pointer;transition:transform .16s ease,box-shadow .16s ease,border-color .16s ease,background .16s ease;white-space:nowrap}.as-btn:hover:not(:disabled){transform:translateY(-1px);border-color:rgba(249,115,22,.42);box-shadow:0 6px 16px rgba(15,23,42,.08)}.as-btn:disabled{opacity:.42;cursor:not-allowed;transform:none}",
".as-btn-primary{background:linear-gradient(135deg,#f97316,#ea580c);border-color:rgba(255,255,255,.22);color:#fff;box-shadow:0 8px 20px rgba(249,115,22,.24)}.as-btn-primary:hover:not(:disabled){border-color:rgba(255,255,255,.45);box-shadow:0 10px 24px rgba(249,115,22,.32)}",
".as-btn-dark{background:#0f172a;border-color:rgba(255,255,255,.12);color:#f8fafc}.hmpg-dark-mode .as-btn-dark{background:#f8fafc;color:#0f172a}",
".as-btn-record{border-color:rgba(244,63,94,.35);color:#e11d48;background:rgba(244,63,94,.08)}.hmpg-dark-mode .as-btn-record{color:#fda4af}.as-btn-record.is-recording{background:#e11d48;color:#fff;border-color:#fb7185;animation:asRecPulse 1.2s ease-in-out infinite}",
"@keyframes asRecPulse{0%,100%{box-shadow:0 0 0 0 rgba(225,29,72,.35)}50%{box-shadow:0 0 0 8px rgba(225,29,72,0)}}",
".as-btn-icon{width:40px;min-width:40px;padding:0}.as-file-input{display:none}",
".as-leave-backdrop{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:22px;background:rgba(7,12,20,.58);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}",
".as-leave-dialog{width:min(440px,100%);padding:24px;border-radius:22px;border:1px solid var(--as-hairline);background:var(--as-panel-solid);color:var(--ink-primary);box-shadow:0 26px 80px rgba(0,0,0,.35)}",
".as-leave-dialog h2{margin:0 0 9px;font-size:20px;letter-spacing:-.4px}.as-leave-dialog p{margin:0;color:var(--ink-secondary);font-size:13px;line-height:1.6}.as-leave-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;margin-top:20px}.as-leave-actions button{min-height:40px;padding:0 14px;border-radius:11px;border:1px solid var(--as-hairline);background:var(--as-well);color:inherit;font:650 12px var(--apple-font);cursor:pointer}.as-leave-actions .is-save{background:linear-gradient(135deg,#10b981,#059669);border-color:transparent;color:white}.as-leave-actions button:disabled{opacity:.6;cursor:wait}",".as-btn-save-session{border-color:rgba(16,185,129,.35);color:#059669;background:rgba(16,185,129,.08)}.hmpg-dark-mode .as-btn-save-session{color:#6ee7b7;background:rgba(16,185,129,.14)}.as-btn-save-session:hover:not(:disabled){border-color:rgba(16,185,129,.55);box-shadow:0 6px 16px rgba(16,185,129,.2)}",
".as-missing-banner{display:flex;align-items:flex-start;gap:12px;padding:12px 16px;border-radius:14px;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);color:#b91c1c;margin-bottom:8px}.hmpg-dark-mode .as-missing-banner{color:#fca5a5;background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.4)}.as-missing-banner strong{display:block;font-size:13px;font-weight:700;margin-bottom:2px}.as-missing-banner p{margin:0;font-size:11.5px;line-height:1.4}.as-missing-dismiss{margin-left:auto;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;font:650 11px var(--apple-font);padding:4px 8px;cursor:pointer}",
".as-session-name{width:170px;max-width:42vw;min-height:40px;border:1px solid var(--as-hairline);border-radius:11px;padding:8px 11px;background:var(--as-well);color:var(--ink-primary);font:600 12px var(--apple-font);outline:0}.as-session-name:focus{border-color:#f97316}",
".as-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}",
".as-metric{min-width:0;padding:13px 15px;border-radius:16px;background:var(--as-surface);border:1px solid var(--as-hairline);box-shadow:var(--glass-highlight)}",
".as-metric-label{display:flex;align-items:center;gap:6px;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-secondary)}",
".as-metric-value{display:block;margin-top:6px;font-size:20px;font-weight:800;letter-spacing:-.5px;line-height:1.1;font-variant-numeric:tabular-nums}",
".as-metric-note{display:block;margin-top:4px;color:var(--ink-secondary);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-workbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;flex-wrap:wrap}",
".as-master-rack{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;background:var(--as-well);border:1px solid var(--as-hairline);border-radius:16px;flex-wrap:wrap}",
".as-rack-group{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
".as-rack-label{font-size:10.5px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:var(--ink-secondary);display:flex;align-items:center;gap:6px}",
".as-select{background:var(--as-surface);color:var(--ink-primary);border:1px solid var(--as-hairline);border-radius:9px;padding:6px 10px;font:650 11.5px var(--apple-font);outline:0;cursor:pointer}",
".as-metric-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;background:var(--as-surface);border:1px solid var(--as-hairline);border-radius:10px;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}",
".as-arrange{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.as-control-label{display:block;font-size:10px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:var(--ink-secondary);margin-bottom:5px}",
".as-mode-switch{display:inline-flex;gap:3px;padding:3px;border:1px solid var(--as-hairline);border-radius:10px;background:var(--as-well)}.as-mode{border:0;border-radius:8px;background:transparent;color:var(--ink-secondary);padding:7px 11px;font:650 11.5px var(--apple-font);cursor:pointer;min-height:34px}.as-mode.is-active{background:var(--as-surface);color:var(--ink-primary);box-shadow:0 2px 6px rgba(15,23,42,.1)}",
".as-crossfade{display:grid;gap:4px;min-width:136px}.as-crossfade-row{display:flex;align-items:center;gap:7px}.as-crossfade input{width:84px;accent-color:#f97316}.as-crossfade output{min-width:30px;font-size:11px;color:var(--ink-secondary);font-variant-numeric:tabular-nums}",
".as-ai-toggle{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border-radius:10px;border:1px solid var(--as-hairline);background:var(--as-well);font-size:11.5px;font-weight:650;cursor:pointer;min-height:40px}.as-ai-toggle input{accent-color:#f97316;width:15px;height:15px;margin:0}",
".as-transport{display:flex;align-items:center;gap:7px;flex-wrap:wrap}",
".as-editor{overflow:hidden;display:flex;flex-direction:column;backdrop-filter:none;-webkit-backdrop-filter:none}.as-editor-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px;border-bottom:1px solid var(--as-hairline);flex-wrap:wrap}",
".as-editor-title{display:flex;align-items:center;gap:10px;min-width:0}.as-editor-title h2{font-size:14px;font-weight:800;letter-spacing:-.2px;margin:0}.as-editor-title p{font-size:11.5px;color:var(--ink-secondary);margin:3px 0 0}",
".as-editor-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
".as-tool-btn{min-height:36px;padding:6px 10px;border-radius:9px;border:1px solid var(--as-hairline);background:var(--as-well);color:var(--ink-primary);font:650 11.5px var(--apple-font);display:inline-flex;align-items:center;gap:5px;cursor:pointer}.as-tool-btn:hover:not(:disabled){border-color:rgba(249,115,22,.45)}.as-tool-btn.is-active{background:rgba(249,115,22,.14);border-color:rgba(249,115,22,.45);color:#ea580c}.hmpg-dark-mode .as-tool-btn.is-active{color:#fdba74}.as-tool-btn.is-danger:hover:not(:disabled){border-color:rgba(239,68,68,.5);color:#ef4444}.as-tool-btn:disabled{opacity:.38;cursor:not-allowed}",
".as-zoom-group{display:inline-flex;align-items:center;border:1px solid var(--as-hairline);border-radius:9px;background:var(--as-well);overflow:hidden}.as-zoom-group button{border:0;background:transparent;color:inherit;width:32px;height:34px;cursor:pointer;font-weight:700}.as-zoom-group span{padding:0 7px;font-size:11px;font-variant-numeric:tabular-nums;color:var(--ink-secondary)}",
".as-timeline-scroll{overflow:auto;max-width:100%;flex:1;background:var(--as-lane-bg);scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.45) transparent}",
".as-timeline-content{position:relative;min-width:100%;width:max-content}",
".as-timeline-head,.as-track-row{display:grid;grid-template-columns:var(--as-gutter,304px) var(--as-lane-width,780px)}",
".as-timeline-head{position:sticky;top:0;z-index:6;background:var(--as-panel-solid);border-bottom:1px solid var(--as-hairline)}",
".as-track-head-label{display:flex;align-items:center;justify-content:space-between;padding:0 12px;min-height:40px;border-right:1px solid var(--as-hairline);font-size:9.5px;font-weight:800;letter-spacing:.11em;color:var(--ink-secondary);position:sticky;left:0;z-index:7;background:var(--as-panel-solid)}",
".as-ruler{position:relative;height:40px;cursor:pointer;background:repeating-linear-gradient(to right,var(--as-grid-line) 0,var(--as-grid-line) 1px,transparent 1px,transparent var(--as-px-sec,76px))}",
".as-ruler-tick{position:absolute;top:0;height:100%;border-left:1px solid rgba(148,163,184,.36);padding:6px 0 0 6px;color:var(--ink-secondary);font-size:10px;font-variant-numeric:tabular-nums;pointer-events:none}",
".as-track-row{min-height:152px;border-bottom:1px solid var(--as-hairline)}",
".as-track-panel{position:sticky;left:0;z-index:5;padding:10px 11px;border-right:1px solid var(--as-hairline);background:var(--as-panel-solid);display:grid;align-content:start;gap:7px;min-width:0}",
".as-track-top{display:flex;align-items:center;gap:7px;min-width:0}",
".as-track-swatch{width:4px;height:22px;border-radius:3px;background:var(--as-accent,#f97316);flex-shrink:0}",
".as-track-number{width:24px;height:24px;flex:0 0 24px;display:grid;place-items:center;border-radius:7px;background:var(--as-well);font-size:10px;font-weight:800;color:var(--ink-secondary)}",
".as-track-name{width:100%;min-width:0;border:0;border-bottom:1px solid transparent;outline:0;background:transparent;color:var(--ink-primary);font:700 12.5px var(--apple-font);padding:3px 2px}.as-track-name:focus{border-color:#f97316}",
".as-track-meta{font-size:10.5px;color:var(--ink-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-stem-box{border:1px solid var(--as-hairline);border-radius:10px;padding:6px 7px;background:var(--as-well);display:grid;gap:5px}",
".as-stem-head{display:flex;align-items:center;justify-content:space-between;font-size:9.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-secondary)}",
".as-stem-quick{display:flex;gap:4px}.as-stem-quick button{border:0;background:transparent;color:var(--ink-secondary);font:700 9.5px var(--apple-font);cursor:pointer;padding:1px 4px;border-radius:4px}.as-stem-quick button:hover{color:#f97316}",
".as-stem-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}",
".as-stem-btn{min-height:26px;padding:3px 6px;border-radius:7px;border:1px solid var(--as-hairline);background:var(--as-surface);color:var(--ink-secondary);font:650 10px var(--apple-font);display:flex;align-items:center;gap:5px;cursor:pointer;text-align:left;overflow:hidden}.as-stem-btn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.as-stem-led{width:6px;height:6px;border-radius:50%;background:rgba(148,163,184,.4);flex-shrink:0}",
".as-stem-btn.is-on{color:var(--ink-primary);border-color:var(--stem-color,#f97316);background:rgba(249,115,22,.08)}.as-stem-btn.is-on .as-stem-led{background:var(--stem-color,#f97316);box-shadow:0 0 6px var(--stem-color,#f97316)}",
".as-track-buttons{display:flex;align-items:center;gap:4px;flex-wrap:wrap}",
".as-mini-btn{height:27px;min-width:29px;padding:0 7px;border:1px solid var(--as-hairline);border-radius:7px;background:var(--as-well);color:var(--ink-secondary);font:750 9.5px var(--apple-font);cursor:pointer}.as-mini-btn.is-active{background:rgba(249,115,22,.14);border-color:rgba(249,115,22,.45);color:#ea580c}.hmpg-dark-mode .as-mini-btn.is-active{color:#fdba74}.as-mini-btn:disabled{opacity:.3;cursor:not-allowed}",
".as-basic-controls{display:grid;grid-template-columns:1fr 1fr;gap:7px}",
".as-control{display:grid;gap:3px;min-width:0}.as-control-caption{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:9.5px;color:var(--ink-secondary)}.as-control-caption b{font-size:9.5px;color:var(--ink-primary);font-variant-numeric:tabular-nums}.as-control input[type=range]{width:100%;height:12px;margin:0;accent-color:#f97316;cursor:pointer}",
".as-advanced{border-top:1px solid var(--as-hairline);padding-top:4px}.as-advanced summary{font-size:10px;font-weight:700;color:var(--ink-secondary);cursor:pointer;list-style:none}.as-advanced summary::-webkit-details-marker{display:none}.as-advanced summary:after{content:'+';float:right}.as-advanced[open] summary:after{content:'−'}.as-advanced-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding-top:6px}",
".as-track-lane{position:relative;min-height:152px;overflow:hidden;background-image:repeating-linear-gradient(to right,var(--as-grid-line) 0,var(--as-grid-line) 1px,transparent 1px,transparent var(--as-px-sec,76px))}",
".as-clip{position:absolute;top:14px;bottom:14px;min-width:36px;overflow:hidden;border:1.5px solid var(--as-accent,#f97316);border-radius:11px;background:linear-gradient(155deg,color-mix(in srgb,var(--as-accent,#f97316) 16%,transparent),color-mix(in srgb,var(--as-accent,#f97316) 5%,transparent));box-shadow:0 4px 12px rgba(15,23,42,.08);cursor:grab;user-select:none;touch-action:none;transition:box-shadow .12s ease,border-color .12s ease}",
".as-clip:hover{box-shadow:0 6px 18px rgba(15,23,42,.14)}.as-clip.is-selected{border-width:2px;box-shadow:0 0 0 3px color-mix(in srgb,var(--as-accent,#f97316) 34%,transparent),0 8px 20px rgba(15,23,42,.18)}.as-clip.is-dragging{cursor:grabbing;opacity:.92;z-index:3}",
".as-clip-head{position:absolute;left:0;right:0;top:0;height:21px;padding:0 8px;display:flex;align-items:center;justify-content:space-between;gap:6px;background:rgba(15,23,42,.07);border-bottom:1px solid rgba(148,163,184,.16);font-size:9.5px;font-weight:750;pointer-events:none}.hmpg-dark-mode .as-clip-head{background:rgba(255,255,255,.06)}",
".as-clip-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink-primary)}.as-clip-time{font-variant-numeric:tabular-nums;color:var(--ink-secondary);flex-shrink:0}",
".as-wave{position:absolute;left:4px;right:4px;top:24px;width:calc(100% - 8px);height:calc(100% - 28px);color:var(--as-accent,#f97316);opacity:.92;pointer-events:none}",
".as-playhead{position:absolute;z-index:4;top:40px;bottom:0;width:2px;left:var(--as-gutter,304px);transform:translate3d(0,0,0);will-change:transform;background:#f97316;box-shadow:0 0 10px rgba(249,115,22,.65);pointer-events:none}",
".as-playhead:before{content:'';position:absolute;top:-1px;left:-5px;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #f97316}",
".as-empty{min-height:240px;display:grid;place-items:center;text-align:center;padding:28px 18px;gap:8px;color:var(--ink-secondary)}.as-empty-icon{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;background:rgba(249,115,22,.12);color:#f97316;font-size:20px;margin:0 auto 5px}.as-empty h3{font-size:15px;color:var(--ink-primary);margin:0}.as-empty p{font-size:12.5px;max-width:410px;line-height:1.5;margin:0}.as-empty-actions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:8px}",
".as-bottom{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 15px}",
".as-status{display:flex;align-items:center;gap:8px;min-height:20px;color:var(--ink-secondary);font-size:12px}.as-status-dot{width:7px;height:7px;border-radius:50%;background:#94a3b8;flex:0 0 7px}.as-status-dot.is-working{background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.14)}.as-status-dot.is-good{background:#10b981}",
".as-master{display:flex;align-items:center;gap:9px;font-size:11px;color:var(--ink-secondary);font-variant-numeric:tabular-nums}.as-meter{width:96px;height:6px;border-radius:999px;background:rgba(148,163,184,.22);overflow:hidden}.as-meter-fill{height:100%;width:0;background:linear-gradient(90deg,#10b981,#f59e0b,#ef4444);transition:width .18s ease}",
".as-editor.is-fullscreen{position:fixed;inset:0;z-index:2200;border-radius:0;background:var(--page-bg);border:0;height:100dvh;width:100vw}",
".as-fs-bar{display:none;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--as-hairline);background:var(--as-surface);flex-wrap:wrap}",
".as-editor.is-fullscreen .as-fs-bar{display:flex}",
".as-fs-group{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
".as-save-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;font:700 11px var(--apple-font);border:1px solid var(--as-hairline);background:var(--as-well);color:var(--ink-secondary);white-space:nowrap}.as-save-pill.is-saving{color:#b45309;border-color:rgba(245,158,11,.35);background:rgba(245,158,11,.12)}.as-save-pill.is-saved{color:#047857;border-color:rgba(16,185,129,.35);background:rgba(16,185,129,.12)}.as-save-pill.is-error{color:#be123c;border-color:rgba(244,63,94,.4);background:rgba(244,63,94,.12)}",
".hmpg-dark-mode .as-save-pill.is-saving{color:#fcd34d}.hmpg-dark-mode .as-save-pill.is-saved{color:#6ee7b7}.hmpg-dark-mode .as-save-pill.is-error{color:#fda4af}",
".as-stem-status{font-size:10px;line-height:1.35;padding:4px 6px;border-radius:6px;border:1px solid var(--as-hairline);background:var(--as-surface);color:var(--ink-secondary);display:grid;gap:2px}",
".as-stem-status strong{font-size:10px;font-weight:750;color:var(--ink-primary)}",
".as-stem-status.is-working{border-color:rgba(245,158,11,.42);background:rgba(245,158,11,.1)}",
".as-stem-status.is-good{border-color:rgba(16,185,129,.36);background:rgba(16,185,129,.09)}",
".as-stem-status.is-error{border-color:rgba(239,68,68,.42);background:rgba(239,68,68,.1);color:#b91c1c}.hmpg-dark-mode .as-stem-status.is-error{color:#fca5a5}",
".as-stem-actions-row{display:flex;gap:4px;flex-wrap:wrap}.as-stem-actions-row .as-mini-btn{flex:1 1 auto}",
".as-mode-badge{display:inline-flex;align-items:center;gap:4px;font-size:9px;font-weight:750;padding:2px 6px;border-radius:999px;border:1px solid var(--as-hairline);background:var(--as-surface);color:var(--ink-secondary)}",
".as-mode-badge.is-local{color:#047857;border-color:rgba(16,185,129,.35)}.hmpg-dark-mode .as-mode-badge.is-local{color:#6ee7b7}",
".as-mode-badge.is-hosted{color:#0369a1;border-color:rgba(14,165,233,.35)}.hmpg-dark-mode .as-mode-badge.is-hosted{color:#7dd3fc}",
"@media(max-width:900px){.as-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}",
"@media(max-width:640px){.as-topbar{padding:12px;border-radius:16px}.as-top-actions{width:100%}.as-top-actions .as-btn{flex:1}.as-metric{padding:11px}.as-metric-value{font-size:18px}.as-workbar{padding:11px 12px}.as-arrange{width:100%}.as-transport{width:100%}.as-transport .as-btn{flex:1;min-height:44px}.as-editor-head{padding:11px 12px}.as-editor-tools{width:100%;justify-content:space-between}.as-tool-btn{min-height:40px}}",
"@media screen and (max-width:767px),(hover:none) and (pointer:coarse){.as-session-name,.as-track-name{font-size:max(16px,1rem)}}"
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

  hostEl.innerHTML = STYLE +
    `<main class="as-studio-shell${embedded ? " is-embedded" : ""}" data-testid="audio-studio-shell">` +
    (embedded ? "" :
      `<header class="as-topbar"><div class="as-top-left">` +
      `<button type="button" class="as-back" aria-label="Back"><i class="fa-solid fa-arrow-left"></i></button>` +
      `<div class="as-brand-icon"><i class="fa-solid fa-wave-square"></i></div>` +
      `<div class="as-heading"><h1>Audio Remix Studio</h1><p>${htmlEscape(saved.name)}</p></div></div>` +
      `<div class="as-top-actions">` +
      `<span class="as-metric-note" style="font-weight:700">Project: ${htmlEscape(saved.name)}</span><span class="as-save-pill is-saved" data-as-save-status title="Session saved to local storage"><i class="fa-solid fa-check"></i><span>Saved</span></span>` +
      `<button type="button" class="as-btn as-btn-save-session" title="Save session immediately"><i class="fa-solid fa-floppy-disk"></i> <span>Save</span></button>` +
      `<button type="button" class="as-btn as-btn-icon as-restore-session" title="Restore last saved session" aria-label="Restore last saved session"><i class="fa-solid fa-clock-rotate-left"></i></button>` +
      `<button type="button" class="as-btn as-btn-record as-rec-btn"><i class="fa-solid fa-microphone"></i> <span>Record voice</span></button>` +
      `<button type="button" class="as-btn as-btn-primary as-import"><i class="fa-solid fa-plus"></i> Add songs</button>` +
      `<input class="as-file-input" type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.webm" multiple></div></header>`) +
    (embedded ?
      `<div class="as-topbar" style="padding:11px 14px"><div class="as-top-left"><div class="as-brand-icon" style="width:34px;height:34px;font-size:14px"><i class="fa-solid fa-wave-square"></i></div><div class="as-heading"><h1 style="font-size:16px">Audio Remix Studio</h1><p>Max 5 songs · Stem split · Cut &amp; drag · 2-Pass AI blend</p></div></div><div class="as-top-actions">` +
      `<span class="as-save-pill is-saved" data-as-save-status title="Session saved to local storage"><i class="fa-solid fa-check"></i><span>Saved</span></span>` +
      `<button type="button" class="as-btn as-btn-save-session" title="Save session immediately"><i class="fa-solid fa-floppy-disk"></i> <span>Save</span></button>` +
      `<button type="button" class="as-btn as-btn-icon as-restore-session" title="Restore last saved session" aria-label="Restore last saved session"><i class="fa-solid fa-clock-rotate-left"></i></button>` +
      `<button type="button" class="as-btn as-btn-record as-rec-btn"><i class="fa-solid fa-microphone"></i> <span>Record voice</span></button>` +
      `<button type="button" class="as-btn as-btn-primary as-import"><i class="fa-solid fa-plus"></i> Add songs</button>` +
      `<input class="as-file-input" type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.webm" multiple></div></div>` : "") +
    `<section class="as-summary">` +
      `<div class="as-metric"><span class="as-metric-label"><i class="fa-solid fa-layer-group"></i> Songs</span><strong class="as-metric-value as-track-count">0 / 5</strong><small class="as-metric-note as-rec-count">0 voice recordings</small></div>` +
      `<div class="as-metric"><span class="as-metric-label"><i class="fa-regular fa-clock"></i> Timeline</span><strong class="as-metric-value as-duration">00:00</strong><small class="as-metric-note as-mode-note">Layered mix</small></div>` +
      `<div class="as-metric"><span class="as-metric-label"><i class="fa-solid fa-wand-magic-sparkles"></i> AI Engine</span><strong class="as-metric-value as-ai-stage">Standby</strong><small class="as-metric-note as-ai-note">Pass 1 on Play · Pass 2 after edit</small></div>` +
      `<div class="as-metric"><span class="as-metric-label"><i class="fa-solid fa-volume-high"></i> Master peak</span><strong class="as-metric-value as-peak">— dB</strong><small class="as-metric-note as-sample-rate">44.1 kHz stereo</small></div>` +
    `</section>` +
    `<section class="as-panel as-workbar"><div class="as-arrange"><div><span class="as-control-label">Arrangement</span><div class="as-mode-switch"><button type="button" class="as-mode is-active" data-mode="layer">Layered mix</button><button type="button" class="as-mode" data-mode="sequence">Song sequence</button></div></div>` +
      `<label class="as-crossfade"><span class="as-control-label">Crossfade</span><span class="as-crossfade-row"><input class="as-crossfade-input" type="range" min="0" max="20" step="0.5" value="4"><output class="as-crossfade-value">4s</output></span></label>` +
      `<label class="as-crossfade as-stem-model-label" title="Choose between Fast local SCNet (runs on device) or hosted Studio Quality Demucs models (cloud)."><span class="as-control-label">AI stem separation</span><select class="as-select as-separation-model" aria-label="AI stem separation model"><option value="scnet">Fast local · SCNet (4 stems · on device)</option><option value="htdemucs_ft">Studio Quality · Demucs fine-tuned (4 stems · cloud)</option><option value="htdemucs_6s">Studio Quality · Demucs 6-stem (6 stems · cloud)</option></select></label>` +
      `<label class="as-ai-toggle" title="Auto-align tempo & polish edited seams on Play"><input type="checkbox" class="as-ai-check" checked><span>2-Pass AI Blend</span></label></div>` +
      `<div class="as-transport">` +
      `<button type="button" class="as-btn as-btn-icon as-undo" title="Undo" aria-label="Undo"><i class="fa-solid fa-rotate-left"></i></button>` +
      `<button type="button" class="as-btn as-btn-icon as-redo" title="Redo" aria-label="Redo"><i class="fa-solid fa-rotate-right"></i></button>` +
      `<button type="button" class="as-btn as-btn-icon as-restore-session" title="Restore last saved session" aria-label="Restore last saved session"><i class="fa-solid fa-clock-rotate-left"></i></button>` +
      `<button type="button" class="as-btn as-btn-dark as-play"><i class="fa-solid fa-play"></i> Play mix</button>` +
      `<button type="button" class="as-btn as-stop"><i class="fa-solid fa-stop"></i> Stop</button>` +
      `<button type="button" class="as-btn as-save-mix-proj"><i class="fa-solid fa-cloud-arrow-up"></i> Save to Project</button>` +
      `<button type="button" class="as-btn as-btn-primary as-export"><i class="fa-solid fa-download"></i> Export WAV</button></div></section>` +
     `<section class="as-panel as-master-rack"><div class="as-rack-group"><span class="as-rack-label"><i class="fa-solid fa-sliders"></i> Mastering &amp; Effects</span><label class="as-rack-label" style="font-size:11px">EQ: <select class="as-select as-eq-select"><option value="flat">Flat Studio</option><option value="warm">Warm Analog Punch</option><option value="air">Vocal Air &amp; Presence</option><option value="club">Club Sub &amp; Air</option></select></label><label class="as-rack-label" style="font-size:11px">Comp: <input type="range" class="as-comp-input" min="0" max="1" step="0.05" value="0.5" style="width:72px"></label><label class="as-rack-label" style="font-size:11px">Space: <input type="range" class="as-reverb-input" min="0" max="1" step="0.05" value="0.2" style="width:72px"></label></div><div class="as-rack-group"><span class="as-metric-pill" title="Integrated Loudness (LUFS)"><i class="fa-solid fa-gauge-high"></i> <span class="as-lufs-val">— LUFS</span></span><span class="as-metric-pill" title="RMS loudness"><i class="fa-solid fa-wave-square"></i> <span class="as-rms-val">— dB RMS</span></span><span class="as-metric-pill" title="True Peak ceiling"><i class="fa-solid fa-bolt"></i> <span class="as-truepeak-val">— dB TP</span></span><button type="button" class="as-btn as-export-stems" title="Export individual stem tracks"><i class="fa-solid fa-folder-tree"></i> Export Stems</button><button type="button" class="as-btn as-export-json" title="Export session JSON backup"><i class="fa-solid fa-file-code"></i> Session JSON</button></div></section>` +
    `<section class="as-panel as-editor" data-testid="audio-editor">` +
      `<div class="as-fs-bar">` +
        `<div class="as-fs-group"><button type="button" class="as-tool-btn as-fs-exit"><i class="fa-solid fa-compress"></i> Exit Fullscreen</button><button type="button" class="as-btn as-btn-dark as-fs-play" style="min-height:36px;padding:6px 12px"><i class="fa-solid fa-play"></i> Play</button><button type="button" class="as-btn as-btn-record as-fs-rec" style="min-height:36px;padding:6px 12px"><i class="fa-solid fa-microphone"></i> Rec</button></div>` +
        `<div class="as-fs-group"><button type="button" class="as-tool-btn as-fs-cut"><i class="fa-solid fa-scissors"></i> Cut</button><button type="button" class="as-tool-btn is-danger as-fs-del"><i class="fa-solid fa-eraser"></i> Remove</button><button type="button" class="as-tool-btn as-fs-zout">−</button><button type="button" class="as-tool-btn as-fs-zin">+</button></div>` +
      `</div>` +
      `<div class="as-editor-head"><div class="as-editor-title"><i class="fa-solid fa-sliders"></i><div><h2>Multitrack stem &amp; cut timeline</h2><p>Pick stems per song on the left · Tap ruler to place playhead · Cut, remove gaps &amp; drag segments.</p></div></div>` +
      `<div class="as-editor-tools">` +
        `<button type="button" class="as-tool-btn as-cut-btn" title="Split clip at playhead"><i class="fa-solid fa-scissors"></i> Cut at Playhead</button>` +
        `<button type="button" class="as-tool-btn is-danger as-del-clip-btn" title="Delete selected segment and leave a silence gap" disabled><i class="fa-solid fa-eraser"></i> Delete Segment</button>` +
        `<button type="button" class="as-tool-btn as-snap-btn is-active" title="Snap dragged segments to 0.25s grid"><i class="fa-solid fa-magnet"></i> Snap</button>` +
        `<div class="as-zoom-group" aria-label="Timeline zoom"><button type="button" class="as-zoom-out" aria-label="Zoom out">−</button><span class="as-zoom-val">76px/s</span><button type="button" class="as-zoom-in" aria-label="Zoom in">+</button></div>` +
        `<button type="button" class="as-tool-btn as-fullscreen-btn" title="Expand timeline to fullscreen focus"><i class="fa-solid fa-expand"></i> Fullscreen</button>` +
      `</div></div>` +
      `<div class="as-timeline-scroll" data-testid="timeline-scroll"><div class="as-timeline-content"><div class="as-timeline-head"><div class="as-track-head-label"><span>SONG STEMS &amp; MIX</span><span class="as-gutter-count">0/5</span></div><div class="as-ruler"></div></div><div class="as-playhead"></div>` +
      `<div class="as-track-rows"><div class="as-empty"><div><div class="as-empty-icon"><i class="fa-solid fa-music"></i></div><h3>Ready for multi-song remixing</h3><p>Add up to 5 songs (auto-split into Lead, Backing, Guitar/Keys, Bass &amp; Drums) or record live vocals straight onto the timeline.</p><div class="as-empty-actions"><button type="button" class="as-btn as-btn-primary as-empty-add"><i class="fa-solid fa-plus"></i> Import first song</button><button type="button" class="as-btn as-btn-record as-empty-rec"><i class="fa-solid fa-microphone"></i> Record voice</button></div></div></div></div></div></div></section>` +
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
    if (isFullscreen && window.innerWidth <= 700) return 220;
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
      const deadline = Date.now() + 25 * 60 * 1000;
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
          detail: `Cloud Demucs ${job.status || "processing"} (check ${checks})`,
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
        executionProvider: "replicate-demucs",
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
        executionProvider: "replicate-demucs",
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
    const meta = getSeparationModelMeta("scnet");
    if (!sourceId || !projectId) throw new Error("Save the source song into this project before separating it.");
    if (file.size > meta.maxFileBytes) throw new Error("Local SCNet currently accepts source audio files up to 50 MB.");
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
        model: "scnet",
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
        throw new Error("Local SCNet currently supports tracks up to 8 minutes so each saved WAV stays within the project's 100 MB file limit.");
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
        model: "scnet",
        mode: "local",
        detail: "Initializing SCNet ONNX runtime…",
      });
      status("Preparing local SCNet four-stem separation…", "working");

      const result = await separateSCNetInBrowser(modelChannels, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (progress.stage === "model") {
            stage = PROCESSING_STATES.LOADING_MODEL;
            const detail = progress.cached
              ? "Loading SCNet from local browser cache…"
              : "Downloading SCNet model (~45 MB) & caching locally…";
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.LOADING_MODEL, model: "scnet", mode: "local", detail });
            status(detail, "working");
          } else if (progress.stage === "model-fallback") {
            stage = PROCESSING_STATES.LOADING_MODEL;
            const detail = "WebGPU unavailable · switching to CPU WebAssembly…";
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.LOADING_MODEL, model: "scnet", mode: "local", detail });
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
              ? "GPU acceleration active · WebGPU"
              : `CPU mode · ${localEngineLabel}`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.LOADING_MODEL, model: "scnet", mode: "local", detail });
            status(`SCNet ready · ${detail}`, "working");
          } else if (progress.stage === "stft") {
            stage = PROCESSING_STATES.SEPARATING;
            const summary = summarizeLocalChunkProgress({
              completedChunks: Math.max(0, Number(progress.chunk) - 1),
              totalChunks: progress.total,
              executionProvider: localExecutionProvider,
              wasmThreads: localWasmThreads,
            });
            const detail = `Preparing segment ${progress.chunk}/${progress.total} · ${summary.percent}%`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model: "scnet", mode: "local", detail });
            status(`Preparing audio · ${detail} · ${localEngineLabel}`, "working");
          } else if (progress.stage === "inference") {
            stage = PROCESSING_STATES.SEPARATING;
            const summary = summarizeLocalChunkProgress({
              completedChunks: Math.max(0, Number(progress.chunk) - 1),
              totalChunks: progress.total,
              executionProvider: localExecutionProvider,
              wasmThreads: localWasmThreads,
            });
            const detail = `Separating segment ${progress.chunk}/${progress.total} · ${summary.percent}%`;
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model: "scnet", mode: "local", detail });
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
            setTrackSeparationState(sourceId, { state: PROCESSING_STATES.SEPARATING, model: "scnet", mode: "local", detail });
            status(`SCNet · ${detail}`, "working");
          }
        },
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

  const setFullscreen = (on) => {
    isFullscreen = Boolean(on);
    $(".as-editor").classList.toggle("is-fullscreen", isFullscreen);
    const fsBtn = $(".as-fullscreen-btn");
    if (fsBtn) fsBtn.innerHTML = isFullscreen ? '<i class="fa-solid fa-compress"></i> Exit' : '<i class="fa-solid fa-expand"></i> Fullscreen';
    redrawTimeline();
  };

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
  $(".as-fullscreen-btn").addEventListener("click", () => setFullscreen(!isFullscreen));
  $(".as-fs-exit").addEventListener("click", () => setFullscreen(false));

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
          const a = Object.assign(document.createElement("a"), { href: url, download: `${t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${stemKey}.wav` });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          count++;
        }
      }
      status(`Exported ${count} stem files successfully.`, "good");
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

  redrawTimeline();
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
