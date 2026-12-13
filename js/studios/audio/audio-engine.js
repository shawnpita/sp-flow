import { transformAudio } from "./audio-pitch.js";
import { renderProject } from "./audio-renderer.js";
import { encodeWav } from "./audio-export.js";
import { computePeaks } from "./audio-waveform.js";

const CAPABILITIES = ["audio.multitrack", "audio.mix", "audio.pitch", "audio.time_stretch", "audio.export", "audio.waveform"];

export const AUDIO_MANIFEST = {
  id: "sp-audio-remix", name: "Audio Remix Studio", version: "1.0.0", type: "native", category: "audio",
  capabilities: CAPABILITIES, adapter: "sp.audio.engine",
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
      case "audio.mix":
      case "audio.multitrack": return renderProject(input.project);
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
