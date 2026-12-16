import { createProject as createAudioProject, clipDuration, MAX_SONGS } from "./audio-project.js";
import { registerAudioEngine } from "./audio-engine.js";
import { createHistory } from "./audio-history.js";
import { computePeaks, drawWaveform } from "./audio-waveform.js";
import { STEM_KEYS, STEM_META, mixSelectedStems, activeStemCount, createDefaultStemMask } from "./audio-stems.js";
import { encodeWav } from "./audio-export.js";
import { computeMasteringMetrics } from "./audio-renderer.js";
import { separateSCNetInBrowser, disposeSCNetWorker } from "./audio-stem-local.js";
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
      `<label class="as-crossfade as-stem-model-label" title="Local SCNet AI separation. The smaller model downloads once; your source audio stays on this device."><span class="as-control-label">AI stem separation</span><select class="as-select as-separation-model" aria-label="AI stem separation model"><option value="scnet">Fast local · SCNet (about 45 MB)</option><option value="htdemucs_ft">Studio Quality · Demucs fine-tuned (cloud)</option></select></label>` +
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
  const STEM_BUCKET = "sp-audio-stems";
  const hostedStemNames = (model) => model === "htdemucs_6s"
    ? ["vocals", "drums", "bass", "other", "guitar", "piano"]
    : ["vocals", "drums", "bass", "other"];
  const stemKeyMap = (model) => model === "htdemucs_6s"
    ? { vocals: "mainVoice", drums: "drums", bass: "bass", other: "guitarKeys", guitar: "backingVoice", piano: "piano" }
    : { vocals: "mainVoice", drums: "drums", bass: "bass", other: "guitarKeys" };
  const stemLabelsForModel = (model) => model === "htdemucs_6s"
    ? { mainVoice: "Vocals", drums: "Drums", bass: "Bass", guitarKeys: "Other Instruments", backingVoice: "Guitar", piano: "Piano" }
    : { mainVoice: "Vocals", drums: "Drums", bass: "Bass", guitarKeys: "Other Instruments" };
  const safeStemModel = (model = "scnet") => ["scnet", "htdemucs_ft", "htdemucs_6s"].includes(String(model)) ? String(model) : "scnet";
  const stemAssetPath = (userId, sourceId, model, stem) =>
    userId + "/" + projectId + "/" + sourceId + "/" + model + "/stems/" + stem + ".wav";

  const decodeStemBlob = async (blob) => {
    const buffer = await audio().decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice());
    return { channels, sampleRate: buffer.sampleRate };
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

  const recordStemBenchmark = (model, file, startedAt, audioSeconds) => {
    const elapsedMs = Math.max(0, Math.round(performance.now() - startedAt));
    const entry = {
      model,
      elapsedMs,
      audioSeconds: Math.max(0, Number(audioSeconds) || 0),
      fileBytes: Number(file?.size) || 0,
      completedAt: new Date().toISOString(),
      ratio: audioSeconds > 0 ? Number((elapsedMs / 1000 / audioSeconds).toFixed(3)) : null
    };
    try {
      const key = "sp_audio_stem_benchmarks_v1";
      const previous = JSON.parse(localStorage.getItem(key) || "[]");
      localStorage.setItem(key, JSON.stringify([entry, ...(Array.isArray(previous) ? previous : [])].slice(0, 30)));
    } catch { /* local benchmark history is optional */ }
    return entry;
  };

  const loadSavedStemAssets = async (sourceId, model, targetSampleRate) => {
    if (!sourceId) return null;
    const activeSession = await session();
    if (!activeSession?.user?.id) return null;
    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const names = hostedStemNames(model);
    const urls = await Promise.all(names.map(async (name) => {
      const path = stemAssetPath(activeSession.user.id, sourceId, model, name);
      const { data, error } = await storage.createSignedUrl(path, 3600);
      return error || !data?.signedUrl ? null : { name, url: data.signedUrl };
    }));
    if (urls.some((item) => !item)) return null;
    const map = stemKeyMap(model);
    const decoded = await Promise.all(urls.map(async (item) => {
      const response = await fetch(item.url);
      if (!response.ok) throw new Error("A saved separated stem could not be downloaded.");
      const result = await decodeStemBlob(await response.blob());
      return [map[item.name], resampleChannels(result.channels, result.sampleRate, targetSampleRate)];
    }));
    return {
      stems: Object.fromEntries(decoded),
      stemModel: model,
      stemLabels: stemLabelsForModel(model),
      availableStemKeys: Object.values(map)
    };
  };

  const separateAudioLocal = async (file, sourceId, model, targetSampleRate) => {
    const startedAt = performance.now();
    if (!sourceId || !projectId) throw new Error("Save the source song into this project before separating it.");
    if (file.size > 50 * 1024 * 1024) throw new Error("Local SCNet currently accepts source audio files up to 50 MB.");
    const activeSession = await session();
    if (!activeSession?.user?.id) throw new Error("Sign in to SP-Flow to save separated stems to your private project storage.");

    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const userId = activeSession.user.id;
    const MODEL_SAMPLE_RATE = 44100;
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

    if (!decoded || !Number.isFinite(decoded.duration)) throw new Error("The browser could not read this audio file.");
    if (decoded.duration > 8 * 60) throw new Error("Local SCNet currently supports tracks up to 8 minutes so each saved WAV stays within the project's 100 MB file limit.");

    // Keep one transferable copy only; release the decoded AudioBuffer before
    // model inference so the browser does not hold duplicate full-song PCM.
    const sourceLeft = Float32Array.from(decoded.getChannelData(0));
    const sourceRight = decoded.numberOfChannels > 1
      ? Float32Array.from(decoded.getChannelData(1))
      : sourceLeft.slice();
    const modelChannels = resampleChannels([sourceLeft, sourceRight], decoded.sampleRate, MODEL_SAMPLE_RATE);
    decoded = null;
    const modelSize = "about 45 MB";
    status("Preparing local SCNet four-stem separation…", "working");

    const result = await separateSCNetInBrowser(modelChannels, (progress) => {
      if (progress.stage === "model") {
        status("Loading the SCNet model (" + modelSize + "). First use downloads it; later runs may use the browser cache.", "working");
      } else if (progress.stage === "stft") {
        status("Preparing audio for SCNet · chunk " + progress.chunk + "/" + progress.total + "…", "working");
      } else if (progress.stage === "inference") {
        status("Separating locally with SCNet · chunk " + progress.chunk + "/" + progress.total + "…", "working");
      }
    });

    const names = hostedStemNames(model);
    const map = stemKeyMap(model);
    const mappedStems = {};
    for (const name of names) {
      const pair = result.stems[name];
      if (!pair || !pair[0] || !pair[1]) throw new Error("SCNet did not return the expected " + name + " stem.");
      status("Saving the " + name + " stem to your private project storage…", "working");
      const wav = encodeWav(pair, MODEL_SAMPLE_RATE);
      const blob = new Blob([wav], { type: "audio/wav" });
      const path = stemAssetPath(userId, sourceId, model, name);
      const saved = await storage.upload(path, blob, {
        upsert: true,
        contentType: "audio/wav",
        cacheControl: "31536000"
      });
      if (saved.error) throw new Error("Local separation finished, but the " + name + " stem could not be saved: " + saved.error.message);
      mappedStems[map[name]] = resampleChannels(pair, MODEL_SAMPLE_RATE, targetSampleRate || MODEL_SAMPLE_RATE);
    }

    if (Object.keys(mappedStems).length !== names.length) throw new Error("Not all separated stems were saved.");
    const benchmark = recordStemBenchmark(model, file, startedAt, modelChannels[0].length / MODEL_SAMPLE_RATE);
    return {
      stems: mappedStems,
      stemModel: model,
      stemLabels: stemLabelsForModel(model),
      availableStemKeys: Object.values(map)
    };
  };


  const separateAudioHosted = async (file, sourceId, model, targetSampleRate) => {
    if (!sourceId || !projectId) throw new Error("Save the source song into this project before using Studio Quality.");
    if (!["htdemucs_ft", "htdemucs_6s"].includes(model)) throw new Error("Choose a supported Studio Quality model.");
    if (file.size > 100 * 1024 * 1024) throw new Error("Studio Quality accepts source files up to 100 MB.");
    const startedAt = performance.now();
    const activeSession = await session();
    if (!activeSession?.user?.id || !activeSession.access_token) {
      throw new Error("Sign in to SP-Flow to use Studio Quality cloud separation.");
    }

    // Deterministic private paths let reopened projects reuse outputs without rerunning inference.
    const cached = await loadSavedStemAssets(sourceId, model, targetSampleRate);
    if (cached) return { ...cached, cached: true };

    const client = await db();
    const storage = client.storage.from(STEM_BUCKET);
    const userId = activeSession.user.id;
    const safeName = String(file.name || "source-audio.wav").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 90);
    const sourcePath = userId + "/" + projectId + "/" + sourceId + "/source/" + safeName;
    status("Uploading source audio securely for Studio Quality…", "working");
    const uploaded = await storage.upload(sourcePath, file, {
      upsert: true,
      contentType: file.type || "audio/mpeg",
      cacheControl: "31536000"
    });
    if (uploaded.error) throw new Error("Could not upload source audio: " + uploaded.error.message);
    const signed = await storage.createSignedUrl(sourcePath, 3600);
    if (signed.error || !signed.data?.signedUrl) throw new Error("Could not create a secure source link.");

    status("Starting Studio Quality · Demucs fine-tuned…", "working");
    const started = await client.functions.invoke("audio-separate", {
      body: { action: "start", sourcePath, signedUrl: signed.data.signedUrl, model }
    });
    if (started.error) throw new Error(started.error.message || "Studio Quality could not start.");
    let job = started.data || {};
    if (!job.ok) throw new Error(String(job.error || "Studio Quality could not start."));
    const predictionId = String(job.predictionId || "");
    if (!predictionId) throw new Error("The cloud worker returned no job reference.");

    const deadline = Date.now() + 25 * 60 * 1000;
    let checks = 0;
    while (job.status !== "succeeded" && !job.stems) {
      if (Date.now() >= deadline) throw new Error("Studio Quality is still processing. Your project remains safe; reopen it and retry to reuse any completed stems.");
      await new Promise((resolve) => setTimeout(resolve, 2200));
      const statusResult = await client.functions.invoke("audio-separate", {
        body: { action: "status", predictionId }
      });
      if (statusResult.error) throw new Error(statusResult.error.message || "Could not read cloud separation progress.");
      job = statusResult.data || {};
      if (!job.ok) throw new Error(String(job.error || "Studio Quality failed."));
      if (job.status === "failed" || job.status === "canceled") {
        throw new Error(String(job.error || "Studio Quality failed."));
      }
      checks++;
      status("Studio Quality running · check " + checks + "…", "working");
    }

    const names = hostedStemNames(model);
    const map = stemKeyMap(model);
    const mappedStems = {};
    for (const name of names) {
      status("Saving Studio Quality " + name + " stem to this project…", "working");
      const response = await client.functions.invoke("audio-separate", {
        body: { action: "download", predictionId, stem: name },
        responseType: "blob"
      });
      if (response.error) throw new Error("Could not download " + name + ": " + response.error.message);
      const blob = response.data instanceof Blob
        ? response.data
        : response.data instanceof ArrayBuffer
          ? new Blob([response.data], { type: "audio/wav" })
          : null;
      if (!blob?.size) throw new Error("The cloud worker returned an empty " + name + " stem.");
      const path = stemAssetPath(userId, sourceId, model, name);
      const saved = await storage.upload(path, blob, {
        upsert: true,
        contentType: "audio/wav",
        cacheControl: "31536000"
      });
      if (saved.error) throw new Error("Could not save " + name + " stem: " + saved.error.message);
      const decodedStem = await decodeStemBlob(blob);
      mappedStems[map[name]] = resampleChannels(decodedStem.channels, decodedStem.sampleRate, targetSampleRate || decodedStem.sampleRate);
    }

    if (Object.keys(mappedStems).length !== names.length) throw new Error("Not all Studio Quality stems were saved.");
    return {
      stems: mappedStems,
      stemModel: model,
      stemLabels: stemLabelsForModel(model),
      availableStemKeys: Object.values(map),
      benchmark: recordStemBenchmark(model, file, startedAt, 0),
      cached: false
    };
  };

  const separateAudio = (file, sourceId, model, targetSampleRate) =>
    model === "scnet"
      ? separateAudioLocal(file, sourceId, model, targetSampleRate)
      : separateAudioHosted(file, sourceId, model, targetSampleRate);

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
        gain: t.gain,
        pan: t.pan,
        mute: t.mute,
        solo: t.solo,
        manualGainLocked: Boolean(t.manualGainLocked),
        manualPanLocked: Boolean(t.manualPanLocked),
        manualTempoLocked: Boolean(t.manualTempoLocked),
        enabledStems: { ...t.enabledStems },
        stemLabels: { ...(t.stemLabels || {}) },
        stemModel: t.stemModel || "scnet",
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
      noteEl.textContent = "Pass 1 on Play · Pass 2 after pause/edit";
    }
  };

  const edited = (reason = "Edits changed.") => {
    rendered = null;
    if (hasPlayedPass1) editsPendingPass2 = true;
    $(".as-peak").textContent = "— dB";
    $(".as-meter-fill").style.width = "0%";
    updateAiCard();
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
      const item = (savedCfg.tracks || []).find((x) => x.sourceId && x.sourceId === t.sourceId)
        || (savedCfg.tracks || []).find((x) => !x.sourceId && x.name === t.name)
        || (savedCfg.tracks || [])[i];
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
    const show = () => { right.textContent = Number(input.value).toFixed(step < 1 ? 2 : 0) + (suffix || ""); };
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
      const accent = t.role === "recording" ? "#f43f5e" : TRACK_ACCENTS[index % TRACK_ACCENTS.length];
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
      const availableStemKeys = t.role === "recording" ? [] : STEM_KEYS.filter((key) => Boolean(t.clips[0]?.stems?.[key]));
      const stemSummary = t.role === "recording" ? "Voice Mic" : `${activeStemCount(t.enabledStems, availableStemKeys)}/${availableStemKeys.length || 0} stems`;
      const meta = document.createElement("div"); meta.className = "as-track-meta";
      meta.textContent = `${t.clips.length} seg · ${stemSummary}${bpmText}`;

      panel.append(top, meta);

      // Left-side pre-edit Stem Selector Box for songs
      if (t.role !== "recording") {
        const stemBox = document.createElement("div"); stemBox.className = "as-stem-box";
        const stemHead = document.createElement("div"); stemHead.className = "as-stem-head";
        const stemLabel = document.createElement("span"); stemLabel.textContent = "Active Stems";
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
        stemHead.append(stemLabel, stemQuick);

        const stemGrid = document.createElement("div"); stemGrid.className = "as-stem-grid";
        for (const key of availableStemKeys) {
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
        stemBox.append(stemHead, stemGrid);
        if (t.role !== "recording") {
          const separateBtn = document.createElement("button");
          separateBtn.type = "button";
          separateBtn.className = "as-mini-btn";
          separateBtn.textContent = availableStemKeys.length ? "Re-separate with AI" : "Separate with AI";
          separateBtn.title = "Uses the selected separation mode. Completed stems are stored in this project and reused when reopened.";
          separateBtn.disabled = !t.sourceId || !projectId;
          separateBtn.addEventListener("click", async () => {
            if (separateBtn.disabled) return;
            separateBtn.disabled = true;
            separateBtn.textContent = "Separating…";
            try {
              const record = await getProjectFileRecord(t.sourceId);
              if (!record?.blob) throw new Error("The original project audio file is missing.");
              const file = new File([record.blob], record.name || t.name + ".wav", {
                type: record.type || record.blob.type || "audio/wav"
              });
              const modelSelect = $(".as-separation-model");
              const model = safeStemModel(modelSelect?.dataset.userSelected === "true" ? modelSelect.value : (t.stemModel || modelSelect?.value || "scnet"));
              const targetRate = t.clips[0]?.sampleRate || project.sampleRate;
              const cached = await loadSavedStemAssets(t.sourceId, model, targetRate);
              const separated = cached || await separateAudio(file, t.sourceId, model, targetRate);
              const fullStems = separated.stems;
              history.commit();
              t.stemModel = separated.stemModel;
              t.stemLabels = { ...separated.stemLabels };
              sourceCache.set(t.sourceId, {
                ...(sourceCache.get(t.sourceId) || {}),
                stems: fullStems,
                sampleRate: t.clips[0]?.sampleRate || project.sampleRate
              });
              for (const clip of t.clips) {
                const sourceRate = clip.sampleRate || project.sampleRate;
                const start = Math.max(0, Math.round((clip.sourceOffsetSec || 0) * sourceRate));
                const end = start + clip.channels[0].length;
                clip.stems = Object.fromEntries(Object.entries(fullStems).map(([key, pair]) => [
                  key,
                  pair.map((channel) => start === 0 && end >= channel.length ? channel : channel.slice(start, end))
                ]));
                const display = mixSelectedStems(clip.channels, clip.stems, t.enabledStems);
                clip.peaks = computePeaks(display, 360);
              }
              edited("Real AI stems are ready for " + t.name + ".");
              await persistNow();
              status((cached ? "Reused saved " : "Created ") + Object.keys(fullStems).length + (model === "scnet" ? " fast local SCNet" : " Studio Quality") + " stems for " + t.name + ". " + (separated.benchmark?.elapsedMs ? "Processing: " + (separated.benchmark.elapsedMs / 1000).toFixed(1) + "s." : "Cached project stems loaded."), "good");
              redrawTimeline();
            } catch (error) {
              status("Could not separate " + t.name + ": " + error.message, "error");
              separateBtn.disabled = false;
              separateBtn.textContent = "Retry separation";
            }
          });
          stemBox.appendChild(separateBtn);
        }
        panel.appendChild(stemBox);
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
          if (selectedClip?.trackId === t.id) {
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
      empty.innerHTML = '<div><div class="as-empty-icon"><i class="fa-solid fa-music"></i></div><h3>Ready for multi-song remixing</h3><p>Add up to 5 songs (auto-split into Lead, Backing, Guitar/Keys, Bass &amp; Drums) or record live vocals straight onto the timeline.</p><div class="as-empty-actions"><button type="button" class="as-btn as-btn-primary as-empty-add"><i class="fa-solid fa-plus"></i> Import first song</button><button type="button" class="as-btn as-btn-record as-empty-rec"><i class="fa-solid fa-microphone"></i> Record voice</button></div></div>';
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
    $(".as-play-time").textContent = time(offset);
  };

  const redrawTimeline = () => {
    const gutter = getTrackGutter();
    project.arrange(mode, Number($(".as-crossfade-input").value) || 0);
    const ends = project.tracks.flatMap((t) => t.clips.map((c) => Math.max(0, c.start) + clipDuration(c)));
    duration = ends.length ? Math.max.apply(null, ends) : 0;
    const display = Math.max(18, Math.ceil(duration + 4));
    const width = Math.max(680, display * pxPerSec);
    const content = $(".as-timeline-content");
    content.style.setProperty("--as-gutter", gutter + "px");
    content.style.setProperty("--as-lane-width", width + "px");
    content.style.setProperty("--as-px-sec", pxPerSec + "px");
    content.style.width = (gutter + width) + "px";

    const ruler = $(".as-ruler"); ruler.style.width = width + "px"; ruler.replaceChildren();
    const tickStep = pxPerSec >= 110 ? 2 : display <= 40 ? 5 : display <= 150 ? 10 : 30;
    for (let t = 0; t <= display; t += tickStep) {
      const tick = document.createElement("span"); tick.className = "as-ruler-tick"; tick.style.left = (t * pxPerSec) + "px"; tick.textContent = time(t);
      ruler.appendChild(tick);
    }

    redrawTracks();
    const songs = project.songCount();
    const recs = project.tracks.filter((t) => t.role === "recording").length;
    $(".as-track-count").textContent = `${songs} / ${MAX_SONGS}`;
    $(".as-gutter-count").textContent = `${songs}/${MAX_SONGS}`;
    $(".as-rec-count").textContent = `${recs} voice recording${recs === 1 ? "" : "s"}`;
    $(".as-duration").textContent = time(duration);
    $(".as-sample-rate").textContent = (project.sampleRate / 1000).toFixed(1) + " kHz stereo";
    $(".as-mode-note").textContent = mode === "sequence" ? "Clips play end-to-end" : "Cut & drag tracks together";
    $(".as-crossfade-value").textContent = Number($(".as-crossfade-input").value) + "s";
    $(".as-zoom-val").textContent = `${pxPerSec}px/s`;
    root.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("is-active", b.dataset.mode === mode));
    updateToolbarStates();
    updateAiCard();
    updatePlayhead();
  };

  const addAudio = async (file, id, { role = "song", stemModel = null, autoSeparate = false } = {}) => {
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
    const selectedStemModel = safeStemModel(stemModel || $(".as-separation-model")?.value || "scnet");
    track.stemModel = selectedStemModel;

    if (role !== "recording") {
      try {
        let separated = null;
        if (id) separated = await loadSavedStemAssets(id, selectedStemModel, buffer.sampleRate);
        if (!separated && autoSeparate) separated = await separateAudio(file, id, selectedStemModel, buffer.sampleRate);
        if (separated) {
          clip.stems = separated.stems;
          track.stemModel = separated.stemModel;
          track.stemLabels = { ...separated.stemLabels };
          clip.peaks = computePeaks(mixSelectedStems(channels, clip.stems, track.enabledStems), 360);
          status("Local SCNet separated " + Object.keys(clip.stems).length + " real stems for " + track.name + "; saved privately to this project.", "good");
        } else {
          clip.peaks = computePeaks(channels, 360);
          status(autoSeparate ? "Song loaded without separated stems." : "Song loaded. Use Separate with AI on its track to create real stems.");
        }
      } catch (e) {
        clip.peaks = computePeaks(channels, 360);
        status("Song loaded without separated stems: " + e.message, "error");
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
      if (loaded.has(meta.id) || excluded.has(meta.id)) continue;
      try {
        const record = await getProjectFileRecord(meta.id);
        if (!record?.blob) throw new Error("Saved file record missing.");
        const file = new File([record.blob], meta.name || record.name || "audio-file", { type: meta.type || record.type || record.blob.type || "application/octet-stream" });
        const savedTrack = previous?.tracks?.find((item) => item.sourceId === meta.id);
        await addAudio(file, meta.id, { role, stemModel: savedTrack?.stemModel, autoSeparate: autoSeparateIds.has(meta.id) });
        autoSeparateIds.delete(meta.id);
        loaded.add(meta.id);
        missingAssetsSet.delete(meta.id);
      } catch (e) {
        missingAssetsSet.add(meta.id);
        missingList.push(meta.name || meta.id);
        status("Could not load " + (meta.name || meta.id) + ": " + e.message);
      }
    }
    renderMissingBanner(missingList);
    restoreFromSession(previous);
    project.tracks.forEach(refreshTrackWaveforms);
    redrawTimeline();
    if (previous?.timelineScrollLeft) applyScrollRestored(previous.timelineScrollLeft);
    initialLoadDone = true;
    await persistNow();
    status(files.length ? `${project.songCount()} song(s) loaded and ready.` : "Project ready. Import up to 5 songs or record voice.");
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
      if (loaded.has(meta.id) || excluded.has(meta.id)) continue;
      try {
        const record = await getProjectFileRecord(meta.id);
        if (!record?.blob) throw new Error("Saved file record missing.");
        const file = new File([record.blob], meta.name || record.name || "audio-file", { type: meta.type || record.type || record.blob.type || "application/octet-stream" });
        const savedTrack = wsSession.audioStudio?.tracks?.find((item) => item.sourceId === meta.id);
        await addAudio(file, meta.id, { role, stemModel: savedTrack?.stemModel, autoSeparate: autoSeparateIds.has(meta.id) });
        autoSeparateIds.delete(meta.id);
        loaded.add(meta.id);
        missingAssetsSet.delete(meta.id);
      } catch (e) {
        missingAssetsSet.add(meta.id);
        missingList.push(meta.name || meta.id);
      }
    }
    if (missingList.length) renderMissingBanner(missingList);
    if (wsSession.audioStudio) {
      restoreFromSession(wsSession.audioStudio);
      project.tracks.forEach(refreshTrackWaveforms);
      redrawTimeline();
      applyScrollRestored(wsSession.audioStudio.timelineScrollLeft || 0);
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
