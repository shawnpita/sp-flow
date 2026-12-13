import { transformAudio } from "./audio-pitch.js";
import { renderProject } from "./audio-renderer.js";
import { encodeWav } from "./audio-export.js";
import { computePeaks } from "./audio-waveform.js";
import { separateStems, mixSelectedStems } from "./audio-stems.js";
import { analyzeAudioFeatures, computePass1BlendPlan } from "./audio-ai-blender.js";

const CAPABILITIES = [
  "audio.multitrack",
  "audio.mix",
  "audio.pitch",
  "audio.time_stretch",
  "audio.export",
  "audio.waveform",
  "audio.stems",
  "audio.ai_blend",
];

export const AUDIO_MANIFEST = {
  id: "sp-audio-remix",
  name: "Audio Remix Studio",
  version: "2.0.0",
  type: "native",
  category: "audio",
  capabilities: CAPABILITIES,
  adapter: "sp.audio.engine",
  execution: { runtime: "browser", resourceClass: "medium", maxConcurrent: 1 },
};

export const audioAdapter = {
  id: "sp.audio.engine",
  capabilities: CAPABILITIES,
  async run({ capability, input, inputs }) {
    switch (capability) {
      case "audio.pitch": return { channels: transformAudio(input.channels, { semitones: input.semitones }), sampleRate: input.sampleRate };
      case "audio.time_stretch": return { channels: transformAudio(input.channels, { tempo: input.tempo }), sampleRate: input.sampleRate };
      case "audio.waveform": return { peaks: computePeaks(input.channels, input.buckets || 600) };
      case "audio.stems": {
        const stems = separateStems(input.channels, input.sampleRate);
        const features = analyzeAudioFeatures(input.channels, input.sampleRate);
        const mixed = input.enabledStems ? mixSelectedStems(input.channels, stems, input.enabledStems) : input.channels;
        return { stems, features, peaks: computePeaks(mixed, input.buckets || 720) };
      }
      case "audio.ai_blend": {
        const pass = input.pass || 1;
        const plan = computePass1BlendPlan(input.project, { applyTempo: input.applyTempo !== false });
        const rendered = renderProject(input.project, { aiBlend: true, aiPass: pass });
        return { ...rendered, plan };
      }
      case "audio.mix":
      case "audio.multitrack": return renderProject(input.project, input.options);
      case "audio.export": {
        const src = input.channels ? input : Object.values(inputs)[0];
        return { wav: encodeWav(src.channels, src.sampleRate) };
      }
      default: throw new Error(`Unsupported capability "${capability}"`);
    }
  },
};

export function registerAudioEngine(adapters, tools) {
  adapters.register(audioAdapter);
  return tools.register(AUDIO_MANIFEST);
}
