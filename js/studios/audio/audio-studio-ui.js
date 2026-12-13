import { createProject as createAudioProject, clipDuration } from "./audio-project.js";
import { registerAudioEngine } from "./audio-engine.js";
import { createHistory } from "./audio-history.js";
import { drawWaveform } from "./audio-waveform.js";
import { adapters, tools } from "../core/tool-registry.js";
import { createScheduler } from "../core/task-scheduler.js";
import { addFilesToProject, createProject as createStoredProject, getProject, getProjectFileRecord } from "../../store.js";

const TOOL = "sp-audio-remix";
const AUDIO_FILE_RE = /\.(wav|mp3|flac|ogg|m4a|aac|webm)$/i;
const PX_PER_SECOND = 76;
const TRACK_GUTTER = 284;
const htmlEscape = (value = "") => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const STYLE = "<style>" + [
".as-studio-shell{width:100%;max-width:1480px;margin:0 auto;padding:8px 0 38px;display:grid;gap:15px;color:var(--ink-primary);font-family:var(--apple-font)}",
".as-panel,.as-topbar{background:var(--glass-surface);border:1px solid var(--glass-border);backdrop-filter:var(--glass-blur);-webkit-backdrop-filter:var(--glass-blur);box-shadow:var(--glass-highlight),var(--glass-shadow);border-radius:23px}",
".as-topbar{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:15px 18px;flex-wrap:wrap}.as-top-left{display:flex;align-items:center;gap:13px;min-width:0}",
".as-back{width:40px;height:40px;flex:0 0 40px;border:1px solid var(--glass-border);border-radius:50%;background:var(--glass-bg);color:inherit;display:grid;place-items:center;cursor:pointer}",
".as-brand-icon{width:42px;height:42px;border-radius:14px;display:grid;place-items:center;background:linear-gradient(145deg,rgba(252,122,0,.19),rgba(56,189,248,.15));border:1px solid rgba(252,122,0,.22);color:#e87920;font-size:17px}",
".as-heading{min-width:0}.as-heading h1{font-size:clamp(19px,2.2vw,25px);font-weight:800;letter-spacing:-.65px;line-height:1.1;margin:0 0 5px}.as-heading p{font-size:12px;color:var(--ink-secondary);margin:0;overflow-wrap:anywhere}",
".as-top-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}",
".as-btn{min-height:38px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:8px 13px;border-radius:999px;border:1px solid var(--glass-border);background:var(--glass-bg);color:var(--ink-primary);font:600 12px var(--apple-font);cursor:pointer;transition:transform .2s var(--apple-spring),box-shadow .2s ease;white-space:nowrap}.as-btn:hover{transform:translateY(-1px);box-shadow:0 5px 15px rgba(15,23,42,.09)}.as-btn:disabled{opacity:.45;cursor:not-allowed;transform:none}",
".as-btn-primary{background:linear-gradient(135deg,#fc7a00,#ffad45);border-color:rgba(255,255,255,.34);color:#fff;box-shadow:0 6px 18px rgba(252,122,0,.2)}.as-btn-dark{background:linear-gradient(135deg,#172033,#34445e);border-color:rgba(255,255,255,.12);color:#fff}.hmpg-dark-mode .as-btn-dark{background:linear-gradient(135deg,#f97316,#ea580c)}.as-btn-icon{width:36px;min-width:36px;padding:0}.as-file-input{display:none}",
".as-session-name{width:160px;max-width:42vw;border:1px solid var(--glass-border);border-radius:999px;padding:8px 11px;background:var(--glass-bg);color:var(--ink-primary);font:600 11px var(--apple-font);outline:0}.as-session-name:focus{border-color:rgba(252,122,0,.55)}",
".as-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.as-metric{min-width:0;padding:14px 16px;border-radius:18px;background:var(--glass-surface);border:1px solid var(--glass-border);box-shadow:var(--glass-highlight)}",
".as-metric-label{display:flex;align-items:center;gap:7px;font-size:10px;font-weight:800;letter-spacing:.11em;text-transform:uppercase;color:var(--ink-secondary)}.as-metric-value{display:block;margin-top:7px;font-size:21px;font-weight:800;letter-spacing:-.6px;line-height:1.1;font-variant-numeric:tabular-nums}.as-metric-note{display:block;margin-top:4px;color:var(--ink-secondary);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".as-workbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;flex-wrap:wrap}.as-arrange{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.as-control-label{display:block;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-secondary);margin-bottom:5px}",
".as-mode-switch{display:inline-flex;gap:3px;padding:3px;border:1px solid var(--glass-border);border-radius:999px;background:rgba(148,163,184,.1)}.as-mode{border:0;border-radius:999px;background:transparent;color:var(--ink-secondary);padding:8px 12px;font:650 11.5px var(--apple-font);cursor:pointer}.as-mode.is-active{background:var(--glass-surface);color:var(--ink-primary);box-shadow:0 2px 7px rgba(15,23,42,.12)}",
".as-crossfade{display:grid;gap:4px;min-width:150px}.as-crossfade-row{display:flex;align-items:center;gap:7px}.as-crossfade input{width:88px;accent-color:#fc7a00}.as-crossfade output{min-width:30px;font-size:11px;color:var(--ink-secondary);font-variant-numeric:tabular-nums}.as-transport{display:flex;align-items:center;gap:7px;flex-wrap:wrap}",
".as-editor{overflow:hidden}.as-editor-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 17px;border-bottom:1px solid rgba(148,163,184,.17);flex-wrap:wrap}.as-editor-title{display:flex;align-items:center;gap:10px}.as-editor-title h2{font-size:14px;font-weight:800;letter-spacing:-.2px;margin:0}.as-editor-title p{font-size:11px;color:var(--ink-secondary);margin:3px 0 0}",
".as-live-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border-radius:999px;border:1px solid rgba(16,185,129,.2);background:rgba(16,185,129,.08);color:#059669;font-size:10px;font-weight:750}.hmpg-dark-mode .as-live-pill{color:#6ee7b7}.as-dot{width:6px;height:6px;border-radius:50%;background:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,.12)}",
".as-timeline-scroll{overflow:auto;max-width:100%;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.5) transparent}.as-timeline-content{position:relative;min-width:100%;width:max-content}.as-timeline-head,.as-track-row{display:grid;grid-template-columns:var(--as-gutter,284px) var(--as-lane-width,760px)}.as-timeline-head{position:sticky;top:0;z-index:4;background:var(--glass-surface)}",
".as-track-head-label{display:flex;align-items:center;padding:0 14px;min-height:43px;border-right:1px solid rgba(148,163,184,.16);font-size:9px;font-weight:800;letter-spacing:.12em;color:var(--ink-secondary)}.as-ruler{position:relative;height:43px;border-bottom:1px solid rgba(148,163,184,.2);background:repeating-linear-gradient(to right,rgba(148,163,184,.09) 0,rgba(148,163,184,.09) 1px,transparent 1px,transparent 76px)}",
".as-ruler-tick{position:absolute;top:0;height:100%;border-left:1px solid rgba(148,163,184,.3);padding:7px 0 0 6px;color:var(--ink-secondary);font-size:10px;font-variant-numeric:tabular-nums}.as-ruler-tick:after{content:'';position:absolute;left:0;bottom:0;height:7px;border-left:1px solid rgba(148,163,184,.3)}",
".as-track-row{min-height:126px;border-bottom:1px solid rgba(148,163,184,.15)}.as-track-panel{padding:11px 12px;border-right:1px solid rgba(148,163,184,.16);background:rgba(148,163,184,.035);display:grid;align-content:start;gap:8px;min-width:0}",
".as-track-top{display:flex;align-items:center;gap:8px;min-width:0}.as-track-number{width:25px;height:25px;flex:0 0 25px;display:grid;place-items:center;border-radius:8px;background:rgba(148,163,184,.15);font-size:10px;font-weight:800;color:var(--ink-secondary)}.as-track-name{width:100%;min-width:0;border:0;border-bottom:1px solid transparent;outline:0;background:transparent;color:var(--ink-primary);font:700 12px var(--apple-font);padding:4px 2px}.as-track-name:focus{border-color:#fc7a00}.as-track-meta{font-size:10px;color:var(--ink-secondary);padding-left:33px;margin-top:-7px}",
".as-track-buttons{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.as-mini-btn{height:25px;min-width:28px;padding:0 7px;border:1px solid var(--glass-border);border-radius:7px;background:var(--glass-bg);color:var(--ink-secondary);font:750 9px var(--apple-font);cursor:pointer}.as-mini-btn.is-active{background:rgba(252,122,0,.13);border-color:rgba(252,122,0,.38);color:#d96800}.hmpg-dark-mode .as-mini-btn.is-active{color:#ffb56b}.as-mini-btn:disabled{opacity:.3;cursor:not-allowed}",
".as-basic-controls{display:grid;grid-template-columns:1fr 1fr;gap:7px}.as-control{display:grid;gap:4px;min-width:0}.as-control-caption{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:9px;color:var(--ink-secondary)}.as-control-caption b{font-size:9px;color:var(--ink-primary);font-variant-numeric:tabular-nums}.as-control input[type=range]{width:100%;height:12px;margin:0;accent-color:#fc7a00;cursor:pointer}",
".as-advanced{border-top:1px solid rgba(148,163,184,.15);padding-top:5px}.as-advanced summary{font-size:10px;font-weight:700;color:var(--ink-secondary);cursor:pointer;list-style:none}.as-advanced summary::-webkit-details-marker{display:none}.as-advanced summary:after{content:'＋';float:right}.as-advanced[open] summary:after{content:'−'}.as-advanced-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding-top:8px}",
".as-track-lane{position:relative;min-height:126px;overflow:hidden;background-color:rgba(148,163,184,.025);background-image:repeating-linear-gradient(to right,rgba(148,163,184,.08) 0,rgba(148,163,184,.08) 1px,transparent 1px,transparent 76px)}.as-clip{position:absolute;top:14px;bottom:14px;min-width:110px;overflow:hidden;border:1px solid rgba(252,122,0,.38);border-radius:12px;background:linear-gradient(130deg,rgba(252,122,0,.14),rgba(56,189,248,.12));box-shadow:inset 0 1px 0 rgba(255,255,255,.22)}.as-clip:before{content:'';position:absolute;inset:0 0 auto;height:20px;background:linear-gradient(90deg,rgba(252,122,0,.12),rgba(56,189,248,.07));pointer-events:none}",
".as-wave{position:absolute;left:8px;right:8px;top:20px;width:calc(100% - 16px);height:58px;color:#e87920;opacity:.9}.hmpg-dark-mode .as-wave{color:#ffb66d}.as-clip-name{position:absolute;left:9px;top:5px;right:8px;z-index:1;font-size:9px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ink-primary)}",
".as-playhead{position:absolute;z-index:3;top:43px;bottom:0;width:2px;left:284px;background:#fc7a00;box-shadow:0 0 9px rgba(252,122,0,.6);pointer-events:none}.as-playhead:before{content:'';position:absolute;top:-1px;left:-4px;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #fc7a00}",
".as-empty{min-height:245px;display:grid;place-items:center;text-align:center;padding:28px 18px;gap:8px;color:var(--ink-secondary)}.as-empty-icon{width:52px;height:52px;border-radius:17px;display:grid;place-items:center;background:rgba(252,122,0,.1);color:#e87920;font-size:20px;margin:0 auto 5px}.as-empty h3{font-size:15px;color:var(--ink-primary);margin:0}.as-empty p{font-size:12px;max-width:390px;line-height:1.55;margin:0}.as-empty button{margin-top:8px}",
".as-bottom{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 15px}.as-status{display:flex;align-items:center;gap:8px;min-height:20px;color:var(--ink-secondary);font-size:11px}.as-status-dot{width:7px;height:7px;border-radius:50%;background:#94a3b8;flex:0 0 7px}.as-status-dot.is-working{background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.13)}.as-status-dot.is-good{background:#10b981}",
".as-master{display:flex;align-items:center;gap:8px;font-size:10px;color:var(--ink-secondary)}.as-meter{width:92px;height:6px;border-radius:999px;background:rgba(148,163,184,.2);overflow:hidden}.as-meter-fill{height:100%;width:0;background:linear-gradient(90deg,#10b981,#f59e0b,#ef4444);transition:width .2s ease}",
"@media(max-width:900px){.as-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.as-track-head-label,.as-track-panel{width:250px}.as-timeline-head,.as-track-row{grid-template-columns:250px var(--as-lane-width,760px)}.as-playhead{left:250px}}",
"@media(max-width:620px){.as-studio-shell{gap:11px;padding-top:4px}.as-topbar{padding:12px;border-radius:18px}.as-brand-icon{width:36px;height:36px}.as-heading h1{font-size:18px}.as-top-actions{width:100%;justify-content:stretch}.as-top-actions .as-btn{flex:1}.as-summary{gap:7px}.as-metric{padding:11px}.as-metric-value{font-size:18px}.as-workbar{align-items:flex-start}.as-arrange{width:100%}.as-transport{width:100%}.as-transport .as-btn{flex:1}.as-editor-head{padding:12px}.as-playhead{left:250px}}",
"</style>"
].join("\n");

async function runSteps(steps){
  if(!tools.has(TOOL))registerAudioEngine(adapters,tools);
  const result=await createScheduler(tools).run({id:"audio-studio",steps});
  const failed=Object.values(result.steps).find(s=>s.status==="failed");
  if(failed)throw new Error(failed.error);
  return result.steps;
}

export const audioStudioRoute={
  parentTab:"room",
  render:({params})=>{
    const projectId=params?.project||"", saved=projectId?getProject(projectId):null;
    return STYLE+
      '<main class="as-studio-shell"><header class="as-topbar"><div class="as-top-left">'+
      '<button type="button" class="as-back" aria-label="Back"><i class="fa-solid fa-arrow-left"></i></button>'+
      '<div class="as-brand-icon"><i class="fa-solid fa-wave-square"></i></div>'+
      '<div class="as-heading"><h1>Audio Remix Studio</h1><p>'+(saved?htmlEscape(saved.name):"Standalone remix session")+'</p></div></div>'+
      '<div class="as-top-actions">'+
      (saved?'<span class="as-live-pill"><i class="as-dot"></i> SAVED IN PROJECT</span>':'<input class="as-session-name" type="text" maxlength="70" value="Audio Remix Session" aria-label="New project name"><button type="button" class="as-btn as-save-session"><i class="fa-solid fa-folder-plus"></i> Save as project</button>')+
      '<button type="button" class="as-btn as-btn-primary as-import"><i class="fa-solid fa-plus"></i> Add songs</button><input class="as-file-input" type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aac,.webm" multiple></div></header>'+
      '<section class="as-summary">'+
      '<div class="as-metric"><span class="as-metric-label"><i class="fa-solid fa-layer-group"></i> Tracks</span><strong class="as-metric-value as-track-count">0</strong><small class="as-metric-note">Songs in this session</small></div>'+
      '<div class="as-metric"><span class="as-metric-label"><i class="fa-regular fa-clock"></i> Arrangement length</span><strong class="as-metric-value as-duration">00:00</strong><small class="as-metric-note as-mode-note">Layered mix</small></div>'+
      '<div class="as-metric"><span class="as-metric-label"><i class="fa-solid fa-wave-square"></i> Sample rate</span><strong class="as-metric-value as-sample-rate">44.1 kHz</strong><small class="as-metric-note">Stereo master output</small></div>'+
      '<div class="as-metric"><span class="as-metric-label"><i class="fa-solid fa-volume-high"></i> Master peak</span><strong class="as-metric-value as-peak">— dB</strong><small class="as-metric-note">After mix rendering</small></div></section>'+
      '<section class="as-panel as-workbar"><div class="as-arrange"><div><span class="as-control-label">Arrangement</span><div class="as-mode-switch"><button type="button" class="as-mode is-active" data-mode="layer">Layered mix</button><button type="button" class="as-mode" data-mode="sequence">Song sequence</button></div></div>'+
      '<label class="as-crossfade"><span class="as-control-label">Crossfade</span><span class="as-crossfade-row"><input class="as-crossfade-input" type="range" min="0" max="20" step="0.5" value="4"><output class="as-crossfade-value">4s</output></span></label></div>'+
      '<div class="as-transport"><button type="button" class="as-btn as-btn-icon as-undo" title="Undo" aria-label="Undo"><i class="fa-solid fa-rotate-left"></i></button><button type="button" class="as-btn as-btn-icon as-redo" title="Redo" aria-label="Redo"><i class="fa-solid fa-rotate-right"></i></button>'+
      '<button type="button" class="as-btn as-btn-dark as-play"><i class="fa-solid fa-play"></i> Play mix</button><button type="button" class="as-btn as-stop"><i class="fa-solid fa-stop"></i> Stop</button><button type="button" class="as-btn as-btn-primary as-export"><i class="fa-solid fa-download"></i> Export WAV</button></div></section>'+
      '<section class="as-panel as-editor"><div class="as-editor-head"><div class="as-editor-title"><i class="fa-solid fa-sliders"></i><div><h2>Multitrack arrangement</h2><p>Shape every song independently, then preview the complete mix.</p></div></div><span class="as-live-pill"><i class="as-dot"></i> EDITOR READY</span></div>'+
      '<div class="as-timeline-scroll"><div class="as-timeline-content"><div class="as-timeline-head"><div class="as-track-head-label">TRACK / MIX CONTROLS</div><div class="as-ruler"></div></div><div class="as-playhead"></div>'+
      '<div class="as-track-rows"><div class="as-empty"><div><div class="as-empty-icon"><i class="fa-solid fa-music"></i></div><h3>Your session is empty</h3><p>Add songs to build a layered remix or sequence them one after another.</p><button type="button" class="as-btn as-btn-primary as-empty-add">Import first song</button></div></div></div></div></div></section>'+
      '<footer class="as-panel as-bottom"><div class="as-status" role="status"><i class="as-status-dot"></i><span class="as-status-text">Ready. Add songs to start editing.</span></div><div class="as-master"><span class="as-play-time">00:00</span><div class="as-meter"><div class="as-meter-fill"></div></div><span>MASTER</span></div></footer></main>';
  },
  mount(page,{params,navigate}){
    const root=page.querySelector(".as-studio-shell");if(!root)return;
    const $=s=>root.querySelector(s), projectId=params?.project||"", project=createAudioProject(), history=createHistory(project);
    const sessionFiles=[],loaded=new Set(),projectAudioIds=new Set(),excluded=new Set(),settingsKey=projectId?"sp-audio-mix:"+projectId:"";
    let ctx=null,source=null,rendered=null,playing=false,startedAt=0,offset=0,raf=0,dragging=false,mode="layer",duration=0;
    const status=(msg,state)=>{
      const dot=$(".as-status-dot");dot.className="as-status-dot"+(state==="working"?" is-working":state==="good"?" is-good":"");
      $(".as-status-text").textContent=msg;
    };
    const audio=()=>{
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw new Error("This browser does not support Web Audio.");
      ctx=ctx||new AC();if(ctx.state==="suspended")ctx.resume();return ctx;
    };
    const time=s=>{const n=Math.max(0,Math.floor(Number(s)||0)),m=Math.floor(n/60),sec=n%60;return String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");};
    const read=()=>{try{return JSON.parse(localStorage.getItem(settingsKey)||"null");}catch{return null;}};
    const persist=()=>{
      if(!settingsKey)return;
      const data={mode,crossfade:Number($(".as-crossfade-input").value)||0,excluded:Array.from(excluded),
        tracks:project.tracks.map(t=>({sourceId:t.sourceId||"",name:t.name,gain:t.gain,pan:t.pan,mute:t.mute,solo:t.solo,
          clip:{tempo:t.clips[0].tempo,semitones:t.clips[0].semitones,delay:t.clips[0].delay}}))};
      try{localStorage.setItem(settingsKey,JSON.stringify(data));}catch{status("Mix settings could not be saved.");}
    };
    const edited=()=>{rendered=null;$(".as-peak").textContent="— dB";$(".as-meter-fill").style.width="0%";status("Edits changed. Play the mix to hear the update.");};
    const syncExcluded=()=>{
      const active=new Set(project.tracks.map(t=>t.sourceId).filter(Boolean));
      for(const id of projectAudioIds){if(active.has(id))excluded.delete(id);else excluded.add(id);}
    };
    const restore=()=>{
      const saved=read();if(!saved)return;
      mode=saved.mode==="sequence"?"sequence":"layer";$(".as-crossfade-input").value=String(Number(saved.crossfade??4));
      (saved.excluded||[]).forEach(id=>excluded.add(id));
      for(const [i,t] of project.tracks.entries()){
        const item=(saved.tracks||[]).find(x=>x.sourceId&&x.sourceId===t.sourceId)||(saved.tracks||[]).find(x=>!x.sourceId&&x.name===t.name)||(saved.tracks||[])[i];
        if(!item)continue;
        if(item.name)t.name=item.name;
        Object.assign(t,{gain:Number(item.gain??1),pan:Number(item.pan??0),mute:!!item.mute,solo:!!item.solo});
        if(item.clip)Object.assign(t.clips[0],{tempo:Number(item.clip.tempo??1),semitones:Number(item.clip.semitones??0),delay:Number(item.clip.delay??0)});
      }
    };
    const slider=(label,min,max,step,value,set,layout,suffix)=>{
      const wrap=document.createElement("label"),cap=document.createElement("span"),left=document.createElement("span"),right=document.createElement("b"),input=document.createElement("input");
      wrap.className="as-control";cap.className="as-control-caption";input.type="range";input.min=min;input.max=max;input.step=step;input.value=value;left.textContent=label;
      const show=()=>{right.textContent=Number(input.value).toFixed(step<1?2:0)+(suffix||"");};
      input.addEventListener("input",()=>{if(!dragging){history.commit();dragging=true;}set(Number(input.value));show();edited();});
      input.addEventListener("change",()=>{dragging=false;persist();if(layout)redrawTimeline();});
      cap.append(left,right);wrap.append(cap,input);show();return wrap;
    };
    const toggle=(label,active,handler)=>{
      const b=document.createElement("button");b.type="button";b.className="as-mini-btn"+(active?" is-active":"");b.textContent=label;
      b.addEventListener("click",handler);return b;
    };
    const wave=clip=>{
      const c=document.createElement("canvas");c.className="as-wave";c.width=720;c.height=58;c.setAttribute("role","img");c.setAttribute("aria-label","Audio waveform");
      if(clip.peaks)drawWaveform(c,clip.peaks);return c;
    };
    const redrawTracks=()=>{
      const rows=project.tracks.map((t,index)=>{
        const clip=t.clips[0],row=document.createElement("div"),panel=document.createElement("div"),top=document.createElement("div");
        row.className="as-track-row";panel.className="as-track-panel";top.className="as-track-top";
        const no=document.createElement("span");no.className="as-track-number";no.textContent=String(index+1).padStart(2,"0");
        const name=document.createElement("input");name.className="as-track-name";name.value=t.name;name.setAttribute("aria-label","Track name");
        name.addEventListener("change",()=>{t.name=name.value.trim()||"Untitled track";edited();persist();const label=row.querySelector(".as-clip-name");if(label)label.textContent=t.name;});
        top.append(no,name);
        const meta=document.createElement("div");meta.className="as-track-meta";meta.textContent=time(clipDuration(clip))+" · "+Math.round(clip.sampleRate/1000)+" kHz";
        const actions=document.createElement("div");actions.className="as-track-buttons";
        const up=toggle("↑",false,()=>{if(index<1)return;history.commit();[project.tracks[index-1],project.tracks[index]]=[project.tracks[index],project.tracks[index-1]];edited();persist();redrawTimeline();});
        const down=toggle("↓",false,()=>{if(index>=project.tracks.length-1)return;history.commit();[project.tracks[index+1],project.tracks[index]]=[project.tracks[index],project.tracks[index+1]];edited();persist();redrawTimeline();});
        up.disabled=index===0;down.disabled=index===project.tracks.length-1;
        actions.append(toggle("MUTE",t.mute,()=>{history.commit();t.mute=!t.mute;edited();persist();redrawTimeline();}),
          toggle("SOLO",t.solo,()=>{history.commit();t.solo=!t.solo;edited();persist();redrawTimeline();}),up,down,
          toggle("REMOVE",false,()=>{history.commit();if(t.sourceId)excluded.add(t.sourceId);project.removeTrack(t.id);edited();persist();redrawTimeline();}));
        const basic=document.createElement("div");basic.className="as-basic-controls";
        basic.append(slider("Volume",0,2,.05,t.gain,v=>t.gain=v,false,"×"),slider("Pan",-1,1,.05,t.pan,v=>t.pan=v,false,""));
        const details=document.createElement("details"),summary=document.createElement("summary"),advanced=document.createElement("div");
        details.className="as-advanced";summary.textContent="Tempo, pitch and timing";advanced.className="as-advanced-grid";
        advanced.append(slider("Tempo",50,200,1,Math.round(clip.tempo*100),v=>clip.tempo=v/100,true,"%"),
          slider("Pitch",-12,12,1,clip.semitones,v=>clip.semitones=v,false," st"),
          slider("Start offset",0,120,1,clip.delay,v=>clip.delay=v,true,"s"));
        details.append(summary,advanced);panel.append(top,meta,actions,basic,details);
        const lane=document.createElement("div");lane.className="as-track-lane";
        const clipBox=document.createElement("div");clipBox.className="as-clip";
        clipBox.style.left=Math.max(0,clip.start)*PX_PER_SECOND+"px";clipBox.style.width=Math.max(112,clipDuration(clip)*PX_PER_SECOND)+"px";
        const clipName=document.createElement("span");clipName.className="as-clip-name";clipName.textContent=t.name;clipBox.append(clipName,wave(clip));lane.appendChild(clipBox);
        row.append(panel,lane);return row;
      });
      if(!rows.length){
        const empty=document.createElement("div");empty.className="as-empty";
        empty.innerHTML='<div><div class="as-empty-icon"><i class="fa-solid fa-music"></i></div><h3>Your session is empty</h3><p>Add songs to build a layered remix or sequence them one after another.</p><button type="button" class="as-btn as-btn-primary as-empty-add">Import first song</button></div>';
        $(".as-track-rows").replaceChildren(empty);$(".as-empty-add")?.addEventListener("click",()=>$(".as-file-input").click());
      }else $(".as-track-rows").replaceChildren(...rows);
    };
    const redrawTimeline=()=>{
      project.arrange(mode,Number($(".as-crossfade-input").value)||0);
      const ends=project.tracks.flatMap(t=>t.clips.map(c=>Math.max(0,c.start)+clipDuration(c)));
      duration=ends.length?Math.max.apply(null,ends):0;
      const display=Math.max(20,duration),width=Math.max(760,display*PX_PER_SECOND),content=$(".as-timeline-content");
      content.style.setProperty("--as-gutter",TRACK_GUTTER+"px");content.style.setProperty("--as-lane-width",width+"px");content.style.width=(TRACK_GUTTER+width)+"px";
      const ruler=$(".as-ruler");ruler.style.width=width+"px";ruler.replaceChildren();
      const tickStep=display<=45?5:display<=180?10:30;
      for(let t=0;t<=display;t+=tickStep){const tick=document.createElement("span");tick.className="as-ruler-tick";tick.style.left=t*PX_PER_SECOND+"px";tick.textContent=time(t);ruler.appendChild(tick);}
      redrawTracks();
      $(".as-track-count").textContent=String(project.tracks.length);$(".as-duration").textContent=time(duration);$(".as-sample-rate").textContent=(project.sampleRate/1000).toFixed(1)+" kHz";
      $(".as-mode-note").textContent=mode==="sequence"?"Songs play one after another":"Songs play together";$(".as-crossfade-value").textContent=Number($(".as-crossfade-input").value)+"s";
      root.querySelectorAll("[data-mode]").forEach(b=>b.classList.toggle("is-active",b.dataset.mode===mode));
      updatePlayhead();
    };
    const updatePlayhead=()=>{$(".as-playhead").style.left=(TRACK_GUTTER+offset*PX_PER_SECOND)+"px";$(".as-play-time").textContent=time(offset);};
    const addAudio=async(file,id)=>{
      const buffer=await audio().decodeAudioData(await file.arrayBuffer());
      if(!project.tracks.length)project.sampleRate=buffer.sampleRate;
      const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i).slice());
      history.commit();const track=project.addTrack(file.name.replace(/\.[^.]+$/,""));track.sourceId=id||"";
      const clip=project.addClip(track,{channels,sampleRate:buffer.sampleRate});
      try{clip.peaks=(await runSteps([{id:"wave",tool:TOOL,capability:"audio.waveform",input:{channels,buckets:720}}])).wave.output.peaks;}
      catch(e){status("Song loaded; waveform could not be generated: "+e.message);}
    };
    const loadProjectAudio=async()=>{
      if(!projectId)return;
      const saved=getProject(projectId);if(!saved){status("Project not found. Return to Room.");return;}
      const previous=read();(previous?.excluded||[]).forEach(id=>excluded.add(id));
      const files=(saved.files||[]).filter(f=>String(f.type||"").startsWith("audio/")||AUDIO_FILE_RE.test(f.name||""));
      for(const meta of files){
        projectAudioIds.add(meta.id);if(loaded.has(meta.id)||excluded.has(meta.id))continue;
        try{
          const record=await getProjectFileRecord(meta.id);if(!record?.blob)throw new Error("Saved file record missing.");
          const file=new File([record.blob],meta.name||record.name||"audio-file",{type:meta.type||record.type||record.blob.type||"application/octet-stream"});
          await addAudio(file,meta.id);loaded.add(meta.id);
        }catch(e){status("Could not load "+meta.name+": "+e.message);}
      }
      restore();redrawTimeline();persist();status(files.length?project.tracks.length+" song(s) loaded from project "+saved.name+".":"Project ready. Add audio files to begin.");
    };
    const importStandalone=async(files)=>{
      for(const file of files){try{await addAudio(file,"");sessionFiles.push(file);}catch(e){status("Could not read "+file.name+": "+e.message);}}
      redrawTimeline();status(project.tracks.length+" song(s) ready in this session.");
    };
    const buildMix=async()=>{
      if(!project.tracks.length){status("Add at least one audio file first.");return null;}
      project.arrange(mode,Number($(".as-crossfade-input").value)||0);redrawTimeline();persist();status("Rendering your arrangement…","working");
      await new Promise(r=>setTimeout(r,25));
      try{
        const out=await runSteps([{id:"mix",tool:TOOL,capability:"audio.mix",input:{project}}]),mix=out.mix.output;
        const buffer=audio().createBuffer(2,mix.length,mix.sampleRate);buffer.copyToChannel(mix.channels[0],0);buffer.copyToChannel(mix.channels[1],1);rendered=buffer;
        const peak=Math.max(0,Number(mix.peak)||0),db=peak?20*Math.log10(peak):-Infinity;
        $(".as-peak").textContent=Number.isFinite(db)?db.toFixed(1)+" dB":"−∞ dB";$(".as-meter-fill").style.width=Math.min(100,peak*100)+"%";
        status("Mix rendered. Ready to play.","good");return out;
      }catch(e){status("Could not render this mix: "+e.message);return null;}
    };
    const stopSource=()=>{const old=source;source=null;if(old){old.onended=null;try{old.stop();}catch{}try{old.disconnect();}catch{}}};
    const setPlayLabel=()=>{$(".as-play").innerHTML=playing?'<i class="fa-solid fa-pause"></i> Pause mix':'<i class="fa-solid fa-play"></i> Play mix';};
    const stopPlayback=reset=>{playing=false;if(raf)cancelAnimationFrame(raf);raf=0;stopSource();if(reset)offset=0;setPlayLabel();updatePlayhead();};
    const pause=()=>{if(!playing||!ctx)return;offset=Math.min(rendered?.duration||0,Math.max(0,ctx.currentTime-startedAt));stopPlayback(false);};
    const play=async()=>{
      if(!rendered){const out=await buildMix();if(!out||!rendered)return;}
      const ac=audio();if(offset>=rendered.duration)offset=0;stopSource();
      const next=ac.createBufferSource();next.buffer=rendered;next.connect(ac.destination);source=next;playing=true;startedAt=ac.currentTime-offset;setPlayLabel();
      next.onended=()=>{if(source!==next)return;source=null;playing=false;offset=0;if(raf)cancelAnimationFrame(raf);raf=0;setPlayLabel();updatePlayhead();status("Playback finished.","good");};
      next.start(0,offset);
      const tick=()=>{if(!playing)return;offset=Math.min(rendered.duration,Math.max(0,ac.currentTime-startedAt));updatePlayhead();if(playing)raf=requestAnimationFrame(tick);};
      raf=requestAnimationFrame(tick);status("Playing your mix.","good");
    };
    const saveSession=async()=>{
      const btn=$(".as-save-session");btn.disabled=true;status("Saving session and source songs to a new project…","working");
      try{const saved=await createStoredProject({name:$(".as-session-name").value.trim()||"Audio Remix Session",notes:"Created in Audio Remix Studio.",toolIds:[TOOL],files:sessionFiles});navigate("audio-studio",{project:saved.id});}
      catch(e){btn.disabled=false;status("Could not create project: "+e.message);}
    };
    const importFiles=async(files)=>{
      if(!files.length)return;stopPlayback(true);
      if(projectId){status("Adding songs to project storage…","working");try{await addFilesToProject(projectId,files);await loadProjectAudio();}catch(e){status("Could not save songs: "+e.message);}}
      else{status("Reading audio files…","working");await importStandalone(files);}
    };
    $(".as-back").addEventListener("click",()=>{if(projectId)navigate("room/workspace",{project:projectId});else navigate("room");});
    $(".as-import").addEventListener("click",()=>$(".as-file-input").click());
    $(".as-file-input").addEventListener("change",async e=>{const files=Array.from(e.target.files||[]);e.target.value="";await importFiles(files);});
    $(".as-save-session")?.addEventListener("click",saveSession);
    root.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>{mode=b.dataset.mode==="sequence"?"sequence":"layer";edited();redrawTimeline();persist();}));
    $(".as-crossfade-input").addEventListener("input",()=>{$(".as-crossfade-value").textContent=Number($(".as-crossfade-input").value)+"s";edited();});
    $(".as-crossfade-input").addEventListener("change",()=>{redrawTimeline();persist();});
    $(".as-undo").addEventListener("click",()=>{if(history.undo()){syncExcluded();edited();redrawTimeline();persist();}});
    $(".as-redo").addEventListener("click",()=>{if(history.redo()){syncExcluded();edited();redrawTimeline();persist();}});
    $(".as-play").addEventListener("click",()=>{if(playing)pause();else play().catch(e=>status("Playback failed: "+e.message));});
    $(".as-stop").addEventListener("click",()=>stopPlayback(true));
    $(".as-export").addEventListener("click",async()=>{
      if(!project.tracks.length){status("Add at least one audio file before exporting.");return;}
      const btn=$(".as-export");btn.disabled=true;stopPlayback(true);
      try{
        project.arrange(mode,Number($(".as-crossfade-input").value)||0);redrawTimeline();persist();status("Preparing WAV export…","working");
        const out=await runSteps([{id:"mix",tool:TOOL,capability:"audio.mix",input:{project}},{id:"wav",tool:TOOL,capability:"audio.export",after:["mix"]}]);
        const url=URL.createObjectURL(new Blob([out.wav.output.wav],{type:"audio/wav"}));
        const base=(getProject(projectId)?.name||$(".as-session-name")?.value||"sp-flow-remix").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
        const a=Object.assign(document.createElement("a"),{href:url,download:base+"-mix.wav"});document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
        status("WAV exported successfully.","good");
      }catch(e){status("WAV export failed: "+e.message);}finally{btn.disabled=false;}
    });
    $(".as-timeline-scroll").addEventListener("click",e=>{
      if(e.target.closest(".as-track-panel"))return;
      const rect=$(".as-timeline-content").getBoundingClientRect(),seconds=Math.max(0,(e.clientX-rect.left-TRACK_GUTTER)/PX_PER_SECOND),wasPlaying=playing;
      if(wasPlaying)pause();offset=Math.min(duration,seconds);updatePlayhead();if(wasPlaying)play().catch(err=>status("Could not seek: "+err.message));
    });
    const timeline=$(".as-timeline-scroll");
    timeline.addEventListener("dragover",e=>{e.preventDefault();timeline.classList.add("is-dragging");});
    timeline.addEventListener("dragleave",()=>timeline.classList.remove("is-dragging"));
    timeline.addEventListener("drop",async e=>{e.preventDefault();timeline.classList.remove("is-dragging");await importFiles(Array.from(e.dataTransfer?.files||[]).filter(f=>String(f.type||"").startsWith("audio/")||AUDIO_FILE_RE.test(f.name||"")));});
    redrawTimeline();
    if(projectId)loadProjectAudio().catch(e=>status("Studio could not load: "+e.message));
    else status("Standalone session. Import songs, then save them into a project when ready.");
  }
};
