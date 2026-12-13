// Snapshot undo/redo for tracks, stem masks, and multi-clip cuts/positions. Audio buffers are shared, never copied.
export function createHistory(project, limit = 50) {
  const snap = () => ({
    tracks: [...project.tracks],
    values: project.tracks.map((t) => ({
      t,
      gain: t.gain,
      pan: t.pan,
      mute: t.mute,
      solo: t.solo,
      name: t.name,
      enabledStems: t.enabledStems ? { ...t.enabledStems } : null,
      clips: t.clips.map((c) => ({
        c,
        tempo: c.tempo,
        aiTempoRatio: c.aiTempoRatio ?? 1,
        semitones: c.semitones,
        delay: c.delay,
        start: c.start,
      })),
    })),
  });
  const apply = (s) => {
    project.tracks = [...s.tracks];
    for (const v of s.values) {
      Object.assign(v.t, { gain: v.gain, pan: v.pan, mute: v.mute, solo: v.solo });
      if (v.name !== undefined) v.t.name = v.name;
      if (v.enabledStems) v.t.enabledStems = { ...v.enabledStems };
      v.t.clips = v.clips.map((k) => {
        Object.assign(k.c, {
          tempo: k.tempo,
          aiTempoRatio: k.aiTempoRatio,
          semitones: k.semitones,
          delay: k.delay,
          start: k.start,
        });
        return k.c;
      });
    }
  };
  let undoStack = [], redoStack = [];
  return {
    commit() { undoStack.push(snap()); if (undoStack.length > limit) undoStack.shift(); redoStack = []; },
    undo() { if (!undoStack.length) return false; redoStack.push(snap()); apply(undoStack.pop()); return true; },
    redo() { if (!redoStack.length) return false; undoStack.push(snap()); apply(redoStack.pop()); return true; },
  };
}
