let uid = 0;
export const clipDuration = (c) => c.channels[0].length / c.sampleRate / c.tempo;

export function createProject({ sampleRate = 44100 } = {}) {
  const project = {
    sampleRate,
    tracks: [],
    addTrack(name = `Track ${project.tracks.length + 1}`) {
      const t = { id: `track-${++uid}`, name, gain: 1, pan: 0, mute: false, solo: false, clips: [] };
      project.tracks.push(t);
      return t;
    },
    removeTrack(id) { project.tracks = project.tracks.filter((t) => t.id !== id); },
    addClip(track, { channels, sampleRate: sr, start = 0, gain = 1, tempo = 1, semitones = 0, fadeIn = 0, fadeOut = 0, delay = 0 }) {
      if (!Array.isArray(channels) || channels.length < 1 || channels.length > 2 || !channels.every((c) => c instanceof Float32Array && c.length === channels[0].length)) throw new TypeError("Clip needs 1 or 2 equal-length Float32Array channels");
      if (!(sr > 0)) throw new RangeError("Clip needs a sampleRate");
      const clip = { id: `clip-${++uid}`, channels, sampleRate: sr, start, gain, tempo, semitones, fadeIn, fadeOut, delay };
      track.clips.push(clip);
      return clip;
    },
    // "layer": every song starts together (mixing). "sequence": songs play one after another with an equal-power crossfade.
    arrange(mode = "layer", crossfade = 0) {
      const clips = project.tracks.flatMap((t) => t.clips);
      let cursor = 0, prev = null;
      for (const c of clips) {
        c.fadeIn = 0; c.fadeOut = 0;
        if (mode !== "sequence") { c.start = c.delay; continue; }
        const d = clipDuration(c);
        const x = prev ? Math.min(crossfade, d / 2, clipDuration(prev) / 2) : 0;
        c.start = cursor - x;
        c.fadeIn = x;
        if (prev) prev.fadeOut = x;
        cursor = c.start + d;
        prev = c;
      }
    },
  };
  return project;
}
