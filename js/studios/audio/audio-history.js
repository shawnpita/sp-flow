// Snapshot undo/redo for track and clip settings. Audio buffers are shared, never copied.
export function createHistory(project, limit = 50) {
  const snap = () => ({
    tracks: [...project.tracks],
    values: project.tracks.map((t) => ({ t, gain: t.gain, pan: t.pan, mute: t.mute, solo: t.solo, clips: t.clips.map((c) => ({ c, tempo: c.tempo, semitones: c.semitones, delay: c.delay })) })),
  });
  const apply = (s) => {
    project.tracks = [...s.tracks];
    for (const v of s.values) {
      Object.assign(v.t, { gain: v.gain, pan: v.pan, mute: v.mute, solo: v.solo });
      for (const k of v.clips) Object.assign(k.c, { tempo: k.tempo, semitones: k.semitones, delay: k.delay });
    }
  };
  let undoStack = [], redoStack = [];
  return {
    commit() { undoStack.push(snap()); if (undoStack.length > limit) undoStack.shift(); redoStack = []; }, // call just BEFORE a change
    undo() { if (!undoStack.length) return false; redoStack.push(snap()); apply(undoStack.pop()); return true; },
    redo() { if (!redoStack.length) return false; undoStack.push(snap()); apply(redoStack.pop()); return true; },
  };
}
