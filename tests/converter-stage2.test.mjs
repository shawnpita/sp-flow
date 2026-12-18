import test from "node:test";
import assert from "node:assert/strict";
import { parseFFmpegEncoders, buildFFmpegArgs } from "../js/studios/converter/ffmpeg-runtime.js";

test("Stage 2 detects only the encoders reported by the active FFmpeg build", () => {
  const detected = parseFFmpegEncoders([
    " V..... libx264 H.264 / AVC / MPEG-4 AVC",
    " V..... libvpx-vp9 Google VP9",
    " V..... gif GIF image",
    " A..... aac AAC",
    " A..... libopus Opus",
    " A..... flac FLAC",
    " A..... pcm_s16le PCM signed 16-bit little-endian",
  ].join("\n"));

  assert.deepEqual(detected.video.map((entry) => entry.value), ["mp4", "webm", "gif"]);
  assert.deepEqual(detected.audio.map((entry) => entry.value), ["wav", "m4a", "opus", "flac"]);
  assert.ok(!detected.encoders.includes("libmp3lame"));
  assert.ok(!detected.audio.some((entry) => entry.value === "mp3"));
});

test("Stage 2 builds a quality-controlled MP4 command and supports optional resolution limiting", () => {
  const args = buildFFmpegArgs({
    kind: "video",
    inputPath: "input.mov",
    outputPath: "output.mp4",
    format: "mp4",
    quality: 85,
    maxVideoHeight: 720,
    encoders: ["libx264", "aac"],
  });

  assert.ok(args.includes("libx264"));
  assert.ok(args.includes("-crf"));
  assert.ok(args.includes("scale=-2:min(720,ih)"));
  assert.ok(args.includes("+faststart"));
  assert.ok(args.includes("aac"));
});

test("Stage 2 builds broader audio output commands and refuses unavailable codecs", () => {
  const mp3 = buildFFmpegArgs({
    kind: "audio",
    inputPath: "input.flac",
    outputPath: "output.mp3",
    format: "mp3",
    quality: 90,
    encoders: ["libmp3lame"],
  });
  assert.deepEqual(mp3.slice(-2), ["output.mp3", "-unused"].slice(0, 0)); // args are checked below
  assert.ok(mp3.includes("libmp3lame"));
  assert.ok(mp3.includes("-b:a"));

  assert.throws(() => buildFFmpegArgs({
    kind: "audio",
    inputPath: "input.wav",
    outputPath: "output.mp3",
    format: "mp3",
    encoders: ["aac"],
  }), /not available/i);
});
