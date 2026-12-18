import { createDefaultStemMask, mixSelectedStems, STEM_KEYS } from "./audio-stems.js";
import { computePeaks } from "./audio-waveform.js";

let uid = 0;
export const MAX_SONGS = 5;
export const clipEffectiveTempo = (c) => Math.max(0.25, (c.tempo || 1) * (c.aiTempoRatio || 1));
export const clipDuration = (c) => c.channels[0].length / c.sampleRate / clipEffectiveTempo(c);

function sliceChannels(channels, startSamp, endSamp) {
  return channels.map((ch) => ch.slice(startSamp, endSamp));
}

export function createProject({ sampleRate = 44100 } = {}) {
  const project = {
    sampleRate,
    tracks: [],
    aiBlendEnabled: false,
    aiPass: 0,
    songCount() {
      return project.tracks.filter((t) => (t.role || "song") === "song").length;
    },
    canAddSong() {
      return project.songCount() < MAX_SONGS;
    },
    addTrack(name = `Track ${project.tracks.length + 1}`, opts = {}) {
      const role = opts.role === "recording" ? "recording" : opts.role === "stem" ? "stem" : "song";
      if (role === "song" && !opts.bypassLimit && project.songCount() >= MAX_SONGS) {
        throw new Error(`Maximum ${MAX_SONGS} songs allowed per mix. Record voice tracks or remove a song first.`);
      }
      const t = {
        id: `track-${++uid}`,
        name,
        role,
        gain: opts.gain ?? 1,
        pan: opts.pan ?? 0,
        mute: Boolean(opts.mute),
        solo: Boolean(opts.solo),
        enabledStems: opts.enabledStems ? { ...opts.enabledStems } : createDefaultStemMask(true),
        aiFeatures: opts.aiFeatures || null,
        aiAutoGain: 1,
        aiPocketPan: 0,
        manualGainLocked: false,
        manualPanLocked: false,
        manualTempoLocked: false,
        clips: [],
      };
      project.tracks.push(t);
      return t;
    },
    removeTrack(id) {
      const removed = project.tracks.find((t) => t.id === id);
      if (!removed) return false;
      if (removed.role === "stem" && removed.stemSourceId) {
        const parent = project.tracks.find((t) => t.role === "song" && t.sourceId === removed.stemSourceId);
        if (parent && Array.isArray(parent.stemLaneKeys)) {
          parent.stemLaneKeys = parent.stemLaneKeys.filter((key) => key !== removed.stemKey);
          if (!parent.stemLaneKeys.length) {
            parent.mute = Boolean(parent.stemOriginalMute);
            parent.solo = Boolean(parent.stemOriginalSolo);
          }
        }
      }
      if (removed.role === "song" && removed.sourceId) {
        project.tracks = project.tracks.filter((t) => !(t.role === "stem" && t.stemSourceId === removed.sourceId));
      }
      project.tracks = project.tracks.filter((t) => t.id !== id);
      return true;
    },
    addClip(track, {
      channels,
      sampleRate: sr,
      start = 0,
      gain = 1,
      tempo = 1,
      semitones = 0,
      fadeIn = 0,
      fadeOut = 0,
      delay = 0,
      stems = null,
      peaks = null,
      aiTempoRatio = 1,
      sourceOffsetSec = 0,
      label = "",
    }) {
      if (!Array.isArray(channels) || channels.length < 1 || channels.length > 2 || !channels.every((c) => c instanceof Float32Array && c.length === channels[0].length)) {
        throw new TypeError("Clip needs 1 or 2 equal-length Float32Array channels");
      }
      if (!(sr > 0)) throw new RangeError("Clip needs a sampleRate");
      const clip = {
        id: `clip-${++uid}`,
        label: label || track.name,
        channels,
        sampleRate: sr,
        start,
        gain,
        tempo,
        aiTempoRatio,
        semitones,
        fadeIn,
        fadeOut,
        delay,
        stems,
        peaks,
        sourceOffsetSec,
      };
      track.clips.push(clip);
      return clip;
    },
    /**
     * Splits a clip on `trackId` cleanly at `timelineSec` into two independent segments so either segment
     * can be dragged independently or deleted to leave silence.
     */
    splitClipAt(trackId, clipId, timelineSec) {
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return null;
      const idx = track.clips.findIndex((c) => c.id === clipId);
      if (idx < 0) return null;
      const clip = track.clips[idx];
      const dur = clipDuration(clip);
      const localSec = timelineSec - clip.start;
      // Avoid tiny < 0.08s sliver splits
      if (localSec <= 0.08 || localSec >= dur - 0.08) return null;

      const ratio = localSec / dur;
      const splitSample = Math.max(1, Math.min(clip.channels[0].length - 1, Math.round(clip.channels[0].length * ratio)));

      const leftChannels = sliceChannels(clip.channels, 0, splitSample);
      const rightChannels = sliceChannels(clip.channels, splitSample, clip.channels[0].length);

      let leftStems = null, rightStems = null;
      if (clip.stems) {
        leftStems = {};
        rightStems = {};
        for (const k of STEM_KEYS) {
          if (clip.stems[k]) {
            leftStems[k] = sliceChannels(clip.stems[k], 0, splitSample);
            rightStems[k] = sliceChannels(clip.stems[k], splitSample, clip.channels[0].length);
          }
        }
      }

      const leftDisplay = track.role === "recording" || !leftStems ? leftChannels : mixSelectedStems(leftChannels, leftStems, track.enabledStems);
      const rightDisplay = track.role === "recording" || !rightStems ? rightChannels : mixSelectedStems(rightChannels, rightStems, track.enabledStems);

      const leftClip = {
        ...clip,
        id: `clip-${++uid}`,
        channels: leftChannels,
        stems: leftStems,
        peaks: computePeaks(leftDisplay, 360),
        delay: clip.delay,
        start: clip.start,
        fadeOut: Math.max(0.012, clip.fadeOut || 0),
      };
      const rightDelay = Number((clip.delay + localSec).toFixed(3));
      const rightClip = {
        ...clip,
        id: `clip-${++uid}`,
        channels: rightChannels,
        stems: rightStems,
        peaks: computePeaks(rightDisplay, 360),
        delay: rightDelay,
        start: rightDelay,
        sourceOffsetSec: (clip.sourceOffsetSec || 0) + localSec,
        fadeIn: Math.max(0.012, clip.fadeIn || 0),
      };

      track.clips.splice(idx, 1, leftClip, rightClip);
      return [leftClip, rightClip];
    },
    removeClip(trackId, clipId) {
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return false;
      const before = track.clips.length;
      track.clips = track.clips.filter((c) => c.id !== clipId);
      return track.clips.length !== before;
    },
    moveClip(trackId, clipId, nextDelaySec) {
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return false;
      const clip = track.clips.find((c) => c.id === clipId);
      if (!clip) return false;
      let target = Math.max(0, Number(nextDelaySec) || 0);
      const dur = clipDuration(clip);
      // Keep segments on the same track non-overlapping when dragged past neighbors
      const others = track.clips
        .filter((c) => c.id !== clipId)
        .sort((a, b) => a.delay - b.delay);
      for (const o of others) {
        const oStart = o.delay;
        const oEnd = oStart + clipDuration(o);
        if (target < oEnd && target + dur > oStart) {
          const pushRight = oEnd + 0.02;
          const pushLeft = Math.max(0, oStart - dur - 0.02);
          target = Math.abs(target - pushRight) <= Math.abs(target - pushLeft) || pushLeft === 0 && oStart < dur
            ? pushRight
            : pushLeft;
        }
      }
      clip.delay = Number(target.toFixed(3));
      clip.start = clip.delay;
      track.clips.sort((a, b) => a.delay - b.delay);
      return true;
    },
    duplicateClip(trackId, clipId) {
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return null;
      const clip = track.clips.find((c) => c.id === clipId);
      if (!clip) return null;
      const dur = clipDuration(clip);
      const newDelay = Number((clip.delay + dur + 0.1).toFixed(3));
      const cloned = {
        ...clip,
        id: `clip-${++uid}`,
        delay: newDelay,
        start: newDelay,
        channels: clip.channels.map((ch) => ch.slice()),
        stems: clip.stems ? Object.fromEntries(Object.entries(clip.stems).map(([k, pair]) => [k, pair.map((ch) => ch.slice())])) : null,
        peaks: clip.peaks ? clip.peaks.slice() : null,
      };
      track.clips.push(cloned);
      track.clips.sort((a, b) => a.delay - b.delay);
      return cloned;
    },
    setClipFade(trackId, clipId, fadeIn, fadeOut) {
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return false;
      const clip = track.clips.find((c) => c.id === clipId);
      if (!clip) return false;
      if (fadeIn !== undefined) clip.fadeIn = Math.max(0, Number(fadeIn) || 0);
      if (fadeOut !== undefined) clip.fadeOut = Math.max(0, Number(fadeOut) || 0);
      return true;
    },
    trimClip(trackId, clipId, trimStartSec, trimEndSec) {
      const track = project.tracks.find((t) => t.id === trackId);
      if (!track) return null;
      const clip = track.clips.find((c) => c.id === clipId);
      if (!clip) return null;
      const sr = clip.sampleRate;
      const totalDur = clip.channels[0].length / sr;
      const tStart = Math.max(0, Number(trimStartSec) || 0);
      const tEnd = Math.min(totalDur, Number(trimEndSec) || totalDur);
      if (tEnd - tStart < 0.1) return null;

      const startSamp = Math.round(tStart * sr);
      const endSamp = Math.round(tEnd * sr);
      const trimmedChannels = sliceChannels(clip.channels, startSamp, endSamp);
      let trimmedStems = null;
      if (clip.stems) {
        trimmedStems = {};
        for (const k of STEM_KEYS) {
          if (clip.stems[k]) {
            trimmedStems[k] = sliceChannels(clip.stems[k], startSamp, endSamp);
          }
        }
      }
      const displayCh = track.role === "recording" || !trimmedStems ? trimmedChannels : mixSelectedStems(trimmedChannels, trimmedStems, track.enabledStems);
      clip.channels = trimmedChannels;
      clip.stems = trimmedStems;
      clip.peaks = computePeaks(displayCh, 360);
      clip.delay = Number((clip.delay + tStart).toFixed(3));
      clip.start = clip.delay;
      clip.sourceOffsetSec = (clip.sourceOffsetSec || 0) + tStart;
      return clip;
    },
    // Stem lanes belonging to one song remain grouped in sequence mode, so the
    // vocals, drums and instruments never get placed one after another.
    arrange(mode = "layer", crossfade = 0) {
      const roots = project.tracks.filter((track) => track.role !== "stem");
      for (const track of project.tracks) {
        for (const clip of track.clips) {
          clip.fadeIn = 0;
          clip.fadeOut = 0;
          if (mode !== "sequence") clip.start = clip.delay;
        }
      }
      if (mode !== "sequence") return;

      let cursor = 0, previousGroupDuration = 0;
      for (const root of roots) {
        const groupTracks = root.role === "song" && root.sourceId
          ? [root, ...project.tracks.filter((track) => track.role === "stem" && track.stemSourceId === root.sourceId)]
          : [root];
        const clips = groupTracks.flatMap((track) => track.clips);
        if (!clips.length) continue;

        const groupStartOffset = Math.min(...clips.map((clip) => clip.delay));
        const groupEndOffset = Math.max(...clips.map((clip) => clip.delay + clipDuration(clip)));
        const groupDuration = Math.max(0, groupEndOffset - groupStartOffset);
        const overlap = previousGroupDuration
          ? Math.min(Math.max(0, Number(crossfade) || 0), groupDuration / 2, previousGroupDuration / 2)
          : 0;
        const groupStart = cursor - overlap;

        for (const clip of clips) {
          const relativeStart = clip.delay - groupStartOffset;
          const relativeEnd = relativeStart + clipDuration(clip);
          clip.start = groupStart + relativeStart;
          if (Math.abs(relativeStart) < 0.02) clip.fadeIn = overlap;
          if (Math.abs(relativeEnd - groupDuration) < 0.02) clip.fadeOut = overlap;
        }

        cursor = groupStart + groupDuration;
        previousGroupDuration = groupDuration;
      }
    },
  };
  return project;
}
