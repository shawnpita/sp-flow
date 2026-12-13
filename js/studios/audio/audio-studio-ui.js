import { createProject } from "./audio-project.js";
import { registerAudioEngine } from "./audio-engine.js";
import { createHistory } from "./audio-history.js";
import { drawWaveform } from "./audio-waveform.js";
import { adapters, tools } from "../core/tool-registry.js";
import { createScheduler } from "../core/task-scheduler.js";

const TOOL = "sp-audio-remix";
const STYLE = `<style>
.as-studio{max-width:880px;margin:0 auto;padding:16px;display:grid;gap:14px}
.as-studio h1{font-size:1.35rem;margin:0}
.as-studio p{margin:0}
.as-row{display:grid;grid-template-columns:minmax(120px,1.4fr) repeat(5,minmax(80px,1fr)) auto;gap:10px;align-items:end;padding:10px 0;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.as-row label{display:grid;gap:4px;font-size:.78rem}
.as-bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.as-wave{grid-column:1/-1;width:100%;height:48px;opacity:.75}
.as-studio button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer}
.as-status{min-height:1.2em;font-size:.85rem;opacity:.8}
@media(max-width:640px){.as-row{grid-template-columns:1fr 1fr}}
</style>`;

async function runSteps(steps) {
  if (!tools.has(TOOL)) registerAudioEngine(adapters, tools);
  const res = await createScheduler(tools).run({ id: "audio-studio", steps });
  const failed = Object.values(res.steps).find((s) => s.status === "failed");
  if (failed) throw new Error(failed.error);
  return res.steps;
}

export const audioStudioRoute = {
  parentTab: "room",
  render: () => `${STYLE}<div class="as-studio">
  <h1>Audio Remix Studio</h1>
  <p>Add songs, set each one's volume, pan, tempo and pitch, then preview or export the mix as a WAV file.</p>
  <div class="as-bar">
    <label>Add songs <input class="as-files" type="file" accept="audio/*" multiple></label>
    <label><input class="as-seq" type="checkbox"> Play songs one after another</label>
    <label>Crossfade (seconds) <input class="as-xfade" type="number" min="0" max="30" step="0.5" value="4"></label>
  </div>
  <div class="as-tracks" aria-live="polite"></div>
  <div class="as-bar">
    <button type="button" class="as-undo">Undo</button>
    <button type="button" class="as-redo">Redo</button>
    <button type="button" class="as-preview">Preview mix</button>
    <button type="button" class="as-stop">Stop</button>
    <button type="button" class="as-export">Export WAV</button>
  </div>
  <p class="as-status" role="status"></p>
</div>`,

  mount(page) {
    const root = page.querySelector(".as-studio");
    const $ = (s) => root.querySelector(s);
    const project = createProject(), hist = createHistory(project);
    let ctx = null, source = null, dragging = false;
    const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); return ctx; };
    const status = (m) => { $(".as-status").textContent = m; };
    const stop = () => { try { source?.stop(); } catch { /* already stopped */ } source = null; };

    const field = (label, min, max, step, value, set) => {
      const wrap = document.createElement("label"), text = document.createElement("span"), input = document.createElement("input");
      Object.assign(input, { type: "range", min, max, step, value });
      const show = () => { text.textContent = `${label}: ${input.value}`; };
      input.addEventListener("input", () => { if (!dragging) { hist.commit(); dragging = true; } set(Number(input.value)); show(); });
      input.addEventListener("change", () => { dragging = false; });
      show(); wrap.append(text, input);
      return wrap;
    };
    const wave = (clip) => {
      const c = document.createElement("canvas");
      c.className = "as-wave"; c.width = 600; c.height = 48; c.setAttribute("role", "img"); c.setAttribute("aria-label", "Waveform");
      if (clip.peaks) drawWaveform(c, clip.peaks);
      return c;
    };
    const rowFor = (t) => {
      const clip = t.clips[0], row = document.createElement("div"), name = document.createElement("strong"), rm = document.createElement("button");
      row.className = "as-row"; name.textContent = t.name; rm.type = "button"; rm.textContent = "Remove";
      rm.addEventListener("click", () => { hist.commit(); project.removeTrack(t.id); redraw(); });
      row.append(name, field("Volume", 0, 2, 0.05, t.gain, (v) => { t.gain = v; }), field("Pan", -1, 1, 0.1, t.pan, (v) => { t.pan = v; }),
        field("Tempo %", 50, 200, 1, Math.round(clip.tempo * 100), (v) => { clip.tempo = v / 100; }), field("Pitch (semitones)", -12, 12, 1, clip.semitones, (v) => { clip.semitones = v; }), field("Start at (s)", 0, 120, 1, clip.delay, (v) => { clip.delay = v; }), rm, wave(clip));
      return row;
    };
    const redraw = () => {
      if (!project.tracks.length) { const p = document.createElement("p"); p.textContent = "No songs yet. Add audio files to begin."; $(".as-tracks").replaceChildren(p); return; }
      $(".as-tracks").replaceChildren(...project.tracks.map(rowFor));
    };

    $(".as-files").addEventListener("change", async (e) => {
      const files = [...e.target.files]; e.target.value = "";
      for (const f of files) {
        try {
          const buf = await audio().decodeAudioData(await f.arrayBuffer());
          if (!project.tracks.length) project.sampleRate = buf.sampleRate;
          const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice());
          hist.commit();
          const clip = project.addClip(project.addTrack(f.name.replace(/\.[^.]+$/, "")), { channels, sampleRate: buf.sampleRate });
          clip.peaks = (await runSteps([{ id: "wave", tool: TOOL, capability: "audio.waveform", input: { channels, buckets: 600 } }])).wave.output.peaks;
        } catch { status(`Couldn't read ${f.name}. Try a WAV, MP3 or M4A file.`); }
      }
      redraw();
    });

    const build = async (steps) => {
      if (!project.tracks.length) { status("Add at least one song first."); return null; }
      project.arrange($(".as-seq").checked ? "sequence" : "layer", Number($(".as-xfade").value) || 0);
      status("Rendering…");
      await new Promise((r) => setTimeout(r, 30)); // let the status paint before the heavy work
      try { const out = await runSteps(steps); status("Done."); return out; } catch (err) { status(`Couldn't render the mix: ${err.message}`); return null; }
    };
    const mixStep = { id: "mix", tool: TOOL, capability: "audio.mix", input: { project } };

    $(".as-preview").addEventListener("click", async () => {
      const out = await build([mixStep]); if (!out) return;
      const mix = out.mix.output, ac = audio(), buf = ac.createBuffer(2, mix.length, mix.sampleRate);
      buf.copyToChannel(mix.channels[0], 0); buf.copyToChannel(mix.channels[1], 1);
      stop(); source = ac.createBufferSource(); source.buffer = buf; source.connect(ac.destination); source.start();
    });
    $(".as-stop").addEventListener("click", stop);
    $(".as-undo").addEventListener("click", () => { if (hist.undo()) redraw(); });
    $(".as-redo").addEventListener("click", () => { if (hist.redo()) redraw(); });
    $(".as-export").addEventListener("click", async () => {
      const out = await build([mixStep, { id: "wav", tool: TOOL, capability: "audio.export", after: ["mix"] }]); if (!out) return;
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([out.wav.output.wav], { type: "audio/wav" })), download: "sp-flow-mix.wav" });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    });
    redraw();
  },
};
