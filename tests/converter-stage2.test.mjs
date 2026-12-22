import test from "node:test";
import assert from "node:assert/strict";
import { parseFFmpegEncoders, buildFFmpegArgs, validateMediaOutput } from "../js/studios/converter/ffmpeg-runtime.js";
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

  assert.deepEqual(detected.video.map((entry) => entry.value), ["mp4", "mov", "mkv", "webm", "gif"]);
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


test("Bench Press offers balanced, compact and fast H.264 rate-control profiles", () => {
  const options = { kind: "video", inputPath: "in.mp4", outputPath: "out.mp4", format: "mp4", quality: 90, encoders: ["libx264", "aac"] };
  const balanced = buildFFmpegArgs({ ...options, encodePreset: "balanced" });
  const compact = buildFFmpegArgs({ ...options, encodePreset: "compact" });
  const fast = buildFFmpegArgs({ ...options, encodePreset: "fast" });
  assert.ok(balanced.includes("medium"));
  assert.ok(compact.includes("slow"));
  assert.ok(fast.includes("veryfast"));
  assert.ok(balanced.includes("-crf"));
  assert.ok(balanced.includes("0:0") === false);
  assert.ok(balanced.includes("-map_metadata"));
  assert.ok(balanced.includes("-map_chapters"));
});

test("Bench Press exposes MOV and MKV H.264 container exports", () => {
  const detected = parseFFmpegEncoders(" V..... libx264 H.264 / AVC\n A..... aac AAC");
  assert.deepEqual(detected.video.map((entry) => entry.value), ["mp4", "mov", "mkv"]);
  for (const format of ["mov", "mkv"]) {
    const args = buildFFmpegArgs({
      kind: "video", inputPath: "in.mp4", outputPath: "out." + format, format,
      quality: 88, encodePreset: "compact", encoders: ["libx264", "aac"],
    });
    assert.ok(args.includes("libx264"));
    assert.ok(args.includes("slow"));
    assert.ok(args.includes("out." + format));
  }
});

test("FFmpeg output validation rejects mismatched and truncated containers", async () => {
  const mp4 = new File([new Uint8Array([0,0,0,24,0x66,0x74,0x79,0x70,...new Array(32).fill(0)])], "video.mp4");
  const wav = new File([new Uint8Array([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x41,0x56,0x45,...new Array(32).fill(0)])], "audio.wav");
  const bad = new File([new Uint8Array(32)], "fake.mp4");
  assert.equal(await validateMediaOutput(mp4, "video", "mp4"), true);
  assert.equal(await validateMediaOutput(wav, "audio", "wav"), true);
  await assert.rejects(() => validateMediaOutput(bad, "video", "mp4"), /do not match/i);
  await assert.rejects(() => validateMediaOutput(new File([new Uint8Array(8)], "short.mp4"), "video", "mp4"), /empty or truncated/i);
});

test("Ogg video containers are identified separately from Ogg audio", async () => {
  const { sniffMediaFormat } = await import("../js/studios/converter/converter-engine.js");
  const bytes = new Uint8Array([0x4f,0x67,0x67,0x53,...new Array(28).fill(0)]);
  const make = (name) => new File([bytes], name, { type: "application/ogg" });
  assert.deepEqual(await sniffMediaFormat(make("sample.ogv")), { kind: "video", format: "ogv" });
  assert.deepEqual(await sniffMediaFormat(make("sample.ogg")), { kind: "audio", format: "ogg" });
});
