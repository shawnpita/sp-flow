import test from "node:test";
import assert from "node:assert/strict";
import { parseFFmpegEncoders, buildFFmpegArgs } from "../js/studios/converter/ffmpeg-runtime.js";
import { getAlternativeOutputFormats, getSupportedImageOutputFormats } from "../js/studios/converter/converter-engine.js";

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
  assert.ok(args.includes("scale=-2:min(720\\,ih):flags=lanczos"));
  assert.ok(args.includes("+faststart"));
  assert.ok(args.includes("aac"));
});

test("Bench Press adds a Lanczos 2x upscale and sharpening filter for video", () => {
  const args = buildFFmpegArgs({
    kind: "video",
    inputPath: "input.mp4",
    outputPath: "upscaled.mp4",
    format: "mp4",
    quality: 88,
    videoScaleFactor: 2,
    encoders: ["libx264", "aac"],
  });
  assert.ok(args.includes("-vf"));
  assert.ok(args.includes("scale=trunc(iw*2/2)*2:trunc(ih*2/2)*2:flags=lanczos,unsharp=5:5:0.55:3:3:0.25"));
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
  assert.equal(mp3.at(-1), "output.mp3");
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


test("Converter output choices exclude the detected source format and aliases", () => {
  const imageOptions = [
    { value: "png", label: "PNG" },
    { value: "jpg", label: "JPG" },
    { value: "webp", label: "WebP" },
    { value: "avif", label: "AVIF" },
  ];
  assert.deepEqual(
    getAlternativeOutputFormats("image", "jpeg", imageOptions).map((entry) => entry.value),
    ["png", "webp", "avif"],
  );
  assert.deepEqual(
    getAlternativeOutputFormats("image", "png", imageOptions).map((entry) => entry.value),
    ["jpg", "webp", "avif"],
  );
  assert.deepEqual(
    getAlternativeOutputFormats("audio", "oga", [
      { value: "wav" }, { value: "ogg" }, { value: "opus" },
    ]).map((entry) => entry.value),
    ["wav", "opus"],
  );
  assert.deepEqual(
    getAlternativeOutputFormats("video", "m4v", [
      { value: "mp4" }, { value: "webm" },
    ]).map((entry) => entry.value),
    ["webm"],
  );
});


test("Converter exposes broad local image output formats independent of native Canvas encoders", async () => {
  const formats = await getSupportedImageOutputFormats();
  assert.deepEqual(formats.map((entry) => entry.value), [
    "jpg", "png", "webp", "avif", "jxl", "tiff", "bmp", "gif", "qoi", "ico",
  ]);
  assert.ok(formats.every((entry) => entry.mime && entry.label));
  assert.deepEqual(
    getAlternativeOutputFormats("image", "png", formats).map((entry) => entry.value),
    ["jpg", "webp", "avif", "jxl", "tiff", "bmp", "gif", "qoi", "ico"],
  );
  assert.deepEqual(
    getAlternativeOutputFormats("image", "tif", formats).map((entry) => entry.value),
    ["jpg", "png", "webp", "avif", "jxl", "bmp", "gif", "qoi", "ico"],
  );
});


test("Image source aliases preserve RAW and HEIF format identity", async () => {
  const { sniffMediaFormat } = await import("../js/studios/converter/converter-engine.js");
  const rawTiffHeader = new Uint8Array([0x49, 0x49, 0x2a, 0x00]);
  const heicHeader = new Uint8Array(16);
  heicHeader.set([0x00,0x00,0x00,0x10,0x66,0x74,0x79,0x70,0x68,0x65,0x69,0x63]);
  const makeFile = (bytes, name, type) => new File([bytes], name, { type });
  assert.deepEqual(await sniffMediaFormat(makeFile(rawTiffHeader, "camera.dng", "image/x-adobe-dng")), { kind: "image", format: "dng" });
  assert.deepEqual(await sniffMediaFormat(makeFile(heicHeader, "photo.heic", "image/heic")), { kind: "image", format: "heic" });
});
