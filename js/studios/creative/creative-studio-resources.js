const clone = (value) => JSON.parse(JSON.stringify(value));

export const FILM_GRADE_PRESETS = [
  {
    id: "clean-rec709",
    name: "Clean Rec.709",
    description: "Neutral, accurate colour with a restrained contrast lift.",
    adjustments: { brightness: 100, contrast: 103, saturation: 104, warmth: 0, hue: 0 },
    wheels: { lift: { x: 0, y: 0, master: 0 }, gamma: { x: 0, y: 0, master: 0 }, gain: { x: 0, y: 0, master: 0 }, offset: { x: 0, y: 0, master: 0 } }
  },
  {
    id: "film-print-warm",
    name: "Film Print",
    description: "Soft film-print contrast, warm highlights and gently lifted shadows.",
    adjustments: { brightness: 101, contrast: 108, saturation: 92, warmth: 7, hue: -2 },
    wheels: { lift: { x: -.08, y: -.18, master: 9 }, gamma: { x: .11, y: .04, master: 2 }, gain: { x: .19, y: -.08, master: 5 }, offset: { x: .04, y: -.02, master: 0 } }
  },
  {
    id: "teal-orange",
    name: "Teal & Orange",
    description: "Cool cyan shadows against warm midtones and highlights; keep skin warmth subtle.",
    adjustments: { brightness: 100, contrast: 112, saturation: 108, warmth: 3, hue: 0 },
    wheels: { lift: { x: -.34, y: -.14, master: -5 }, gamma: { x: .16, y: -.03, master: 1 }, gain: { x: .27, y: .07, master: 4 }, offset: { x: .02, y: 0, master: 0 } }
  },
  {
    id: "bleach-bypass",
    name: "Bleach Bypass",
    description: "High contrast, restrained colour and cool, gritty shadows.",
    adjustments: { brightness: 98, contrast: 126, saturation: 57, warmth: -4, hue: 0 },
    wheels: { lift: { x: -.14, y: -.17, master: -8 }, gamma: { x: -.02, y: 0, master: 0 }, gain: { x: .08, y: .04, master: 4 }, offset: { x: 0, y: 0, master: 0 } }
  },
  {
    id: "moody-indie",
    name: "Moody Indie",
    description: "Muted colour, cool shadows and warm midtones for atmospheric portraits and music visuals.",
    adjustments: { brightness: 102, contrast: 108, saturation: 82, warmth: -1, hue: -3 },
    wheels: { lift: { x: -.19, y: -.09, master: 8 }, gamma: { x: .08, y: -.02, master: 1 }, gain: { x: .12, y: .02, master: -2 }, offset: { x: -.02, y: 0, master: 0 } }
  },
  {
    id: "golden-hour",
    name: "Golden Hour",
    description: "Warm highlight roll-off and gentle amber midtones for sunlight and lifestyle footage.",
    adjustments: { brightness: 103, contrast: 104, saturation: 110, warmth: 11, hue: -2 },
    wheels: { lift: { x: .03, y: -.12, master: 2 }, gamma: { x: .16, y: .02, master: 2 }, gain: { x: .28, y: -.12, master: 7 }, offset: { x: .06, y: -.03, master: 0 } }
  },
  {
    id: "social-pop",
    name: "Social Pop",
    description: "Bright, crisp colour with natural midtones for creator and product content.",
    adjustments: { brightness: 105, contrast: 110, saturation: 118, warmth: 1, hue: 0 },
    wheels: { lift: { x: -.03, y: -.02, master: 1 }, gamma: { x: .03, y: 0, master: 4 }, gain: { x: .04, y: 0, master: 5 }, offset: { x: 0, y: 0, master: 0 } }
  },
  {
    id: "night-cyan",
    name: "Night Cyan",
    description: "Cool blue-cyan shadow separation with restrained highlights for night scenes.",
    adjustments: { brightness: 97, contrast: 114, saturation: 94, warmth: -9, hue: 2 },
    wheels: { lift: { x: -.27, y: -.21, master: -7 }, gamma: { x: -.08, y: -.05, master: 0 }, gain: { x: -.02, y: .03, master: 4 }, offset: { x: -.04, y: 0, master: 0 } }
  }
];

export const SKIN_TONE_SWATCHES = [
  { name: "Porcelain", color: "#f2cbb7" },
  { name: "Light", color: "#e8b79a" },
  { name: "Warm beige", color: "#d99d78" },
  { name: "Honey", color: "#bd8055" },
  { name: "Caramel", color: "#a9653f" },
  { name: "Chestnut", color: "#854b32" },
  { name: "Deep brown", color: "#613a2e" },
  { name: "Espresso", color: "#402820" }
];

const BRUSH_PRESETS = [
  { id: "round", label: "Round", description: "Smooth, even strokes", size: 34, opacity: 88, hardness: 100 },
  { id: "hard", label: "Hard edge", description: "Crisp mask boundaries", size: 24, opacity: 100, hardness: 100 },
  { id: "soft", label: "Soft airbrush", description: "Feathered transitions", size: 72, opacity: 38, hardness: 22 },
  { id: "marker", label: "Marker", description: "Wide translucent strokes", size: 58, opacity: 62, hardness: 66 },
  { id: "square", label: "Square", description: "Pixel-style hard corners", size: 28, opacity: 100, hardness: 100 },
  { id: "pencil", label: "Pencil", description: "Fine, low-opacity detail", size: 4, opacity: 78, hardness: 100 },
  { id: "calligraphy", label: "Calligraphy", description: "Broad tapered-style strokes", size: 42, opacity: 85, hardness: 100 }
];

const TEXT_TEMPLATES = [
  { id: "cinema-title", name: "Cinematic title", font: "Georgia, serif", weight: "700", sizeScale: 0.14, align: "center", case: "upper", color: "#f5f0e6", tracking: 2 },
  { id: "clean-caption", name: "Clean social caption", font: "Arial, sans-serif", weight: "700", sizeScale: 0.075, align: "center", case: "none", color: "#ffffff", tracking: 0 },
  { id: "editorial-serif", name: "Editorial serif", font: "Georgia, serif", weight: "400", sizeScale: 0.105, align: "left", case: "none", color: "#f4eee4", tracking: 0 },
  { id: "bold-poster", name: "Bold poster", font: "Arial, sans-serif", weight: "900", sizeScale: 0.16, align: "center", case: "upper", color: "#ffffff", tracking: -1 },
  { id: "mono-label", name: "Mono label", font: "Courier New, monospace", weight: "700", sizeScale: 0.055, align: "left", case: "upper", color: "#f3e9d2", tracking: 1 }
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));

function wheelTint(wheel = {}) {
  const x = clamp(wheel.x, -1, 1);
  const y = clamp(wheel.y, -1, 1);
  return [
    (x + y * .12) * .16,
    (-y * .56 + x * .025) * .16,
    (-x + y * .12) * .16
  ];
}

const vertexShader = `#version 300 es
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_image;
uniform vec3 u_lift;
uniform vec3 u_gamma;
uniform vec3 u_gain;
uniform vec3 u_offset;
uniform vec4 u_masters;
uniform vec4 u_primary;
out vec4 outColor;
void main() {
  vec4 sampleColor = texture(u_image, v_uv);
  vec3 rgb = sampleColor.rgb;
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float pivot = clamp(u_primary.z, 0.20, 0.80);
  float shadows = 1.0 - smoothstep(max(0.0, pivot - 0.355), min(1.0, pivot + 0.145), luma);
  float highlights = smoothstep(max(0.0, pivot - 0.015), min(1.0, pivot + 0.505), luma);
  float midtones = max(0.0, 1.0 - shadows * 0.78 - highlights * 0.78);
  vec3 wheelTintValue = u_lift * shadows + u_gamma * midtones + u_gain * highlights + u_offset;
  rgb += wheelTintValue;
  float master = u_masters.x * shadows + u_masters.y * midtones + u_masters.z * highlights + u_masters.w;
  rgb += vec3(master * 0.085);
  float temperature = u_primary.x;
  float tint = u_primary.y;
  rgb += vec3(temperature * 0.105 + tint * 0.035, -tint * 0.09, -temperature * 0.105 + tint * 0.035);
  rgb += (rgb - vec3(luma)) * (u_primary.w * 0.18 * midtones);
  outColor = vec4(clamp(rgb, 0.0, 1.0), sampleColor.a);
}`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not allocate a colour-grade shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Shader compilation failed.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

export function createCreativeGradeRenderer(canvas) {
  if (!canvas || typeof canvas.getContext !== "function") return null;
  let gl;
  let program;
  let texture;
  let buffer;
  let disposed = false;
  try {
    gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) return null;
    const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShader);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShader);
    program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Could not link the colour-grade renderer.");
    texture = gl.createTexture();
    buffer = gl.createBuffer();
    if (!texture || !buffer) throw new Error("Could not allocate colour-grade resources.");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.useProgram(program);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, "u_image"), 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  } catch (error) {
    try { gl?.getExtension("WEBGL_lose_context")?.loseContext(); } catch {}
    return null;
  }

  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
  const uniforms = {
    lift: gl.getUniformLocation(program, "u_lift"),
    gamma: gl.getUniformLocation(program, "u_gamma"),
    gain: gl.getUniformLocation(program, "u_gain"),
    offset: gl.getUniformLocation(program, "u_offset"),
    masters: gl.getUniformLocation(program, "u_masters"),
    primary: gl.getUniformLocation(program, "u_primary")
  };

  return {
    canvas,
    render(sourceCanvas, wheels, adjustments = {}) {
      if (disposed || !sourceCanvas || sourceCanvas.width > maxTextureSize || sourceCanvas.height > maxTextureSize) return false;
      const width = sourceCanvas.width;
      const height = sourceCanvas.height;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const lift = wheelTint(wheels?.lift);
      const gamma = wheelTint(wheels?.gamma);
      const gain = wheelTint(wheels?.gain);
      const offset = wheelTint(wheels?.offset);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.uniform3fv(uniforms.lift, lift);
      gl.uniform3fv(uniforms.gamma, gamma);
      gl.uniform3fv(uniforms.gain, gain);
      gl.uniform3fv(uniforms.offset, offset);
      gl.uniform4f(
        uniforms.masters,
        clamp(wheels?.lift?.master, -50, 50) / 100,
        clamp(wheels?.gamma?.master, -50, 50) / 100,
        clamp(wheels?.gain?.master, -50, 50) / 100,
        clamp(wheels?.offset?.master, -50, 50) / 100
      );
      gl.uniform4f(
        uniforms.primary,
        clamp(adjustments.temperature, -100, 100) / 100,
        clamp(adjustments.tint, -100, 100) / 100,
        clamp(adjustments.pivot ?? 43.5, 20, 80) / 100,
        clamp(adjustments.midDetail, -100, 100) / 100
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return gl.getError() === gl.NO_ERROR;
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      try {
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      } catch {}
    }
  };
}

function presetTransform(red, green, blue, preset) {
  const wheels = preset.wheels || {};
  const lum = red * .2126 + green * .7152 + blue * .0722;
  const shadows = 1 - clamp((lum - .08) / .5, 0, 1);
  const highlights = clamp((lum - .42) / .52, 0, 1);
  const mids = Math.max(0, 1 - shadows * .78 - highlights * .78);
  const values = [red, green, blue];
  const weights = [shadows, mids, highlights, 1];
  const names = ["lift", "gamma", "gain", "offset"];
  names.forEach((name, index) => {
    const tint = wheelTint(wheels[name]);
    for (let channel = 0; channel < 3; channel++) values[channel] += tint[channel] * weights[index];
    values[0] += (Number(wheels[name]?.master) || 0) / 100 * .085 * weights[index];
    values[1] += (Number(wheels[name]?.master) || 0) / 100 * .085 * weights[index];
    values[2] += (Number(wheels[name]?.master) || 0) / 100 * .085 * weights[index];
  });
  const adjustments = preset.adjustments || {};
  const contrast = (Number(adjustments.contrast) || 100) / 100;
  const brightness = (Number(adjustments.brightness) || 100) / 100;
  const saturation = (Number(adjustments.saturation) || 100) / 100;
  for (let channel = 0; channel < 3; channel++) values[channel] = clamp((values[channel] - .5) * contrast + .5 + brightness - 1, 0, 1);
  const nextLum = values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
  for (let channel = 0; channel < 3; channel++) values[channel] = clamp(nextLum + (values[channel] - nextLum) * saturation, 0, 1);
  return values;
}

function createCube(preset) {
  const size = 17;
  const rows = [
    `TITLE "SP-Flow · ${preset.name}"`,
    `# Original SP-Flow creative starter look · Rec.709 / sRGB display-referred input`,
    `LUT_3D_SIZE ${size}`,
    "DOMAIN_MIN 0.0 0.0 0.0",
    "DOMAIN_MAX 1.0 1.0 1.0",
    ""
  ];
  for (let blue = 0; blue < size; blue++) {
    for (let green = 0; green < size; green++) {
      for (let red = 0; red < size; red++) {
        const rgb = presetTransform(red / (size - 1), green / (size - 1), blue / (size - 1), preset);
        rows.push(rgb.map((value) => value.toFixed(6)).join(" "));
      }
    }
  }
  return rows.join("\n") + "\n";
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  const write16 = (view, offset, value) => view.setUint16(offset, value, true);
  const write32 = (view, offset, value) => view.setUint32(offset, value >>> 0, true);

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const localView = new DataView(local.buffer);
    write32(localView, 0, 0x04034b50);
    write16(localView, 4, 20);
    write16(localView, 6, 0x0800);
    write16(localView, 8, 0);
    write16(localView, 10, 0);
    write16(localView, 12, 0);
    write32(localView, 14, crc);
    write32(localView, 18, data.length);
    write32(localView, 22, data.length);
    write16(localView, 26, name.length);
    write16(localView, 28, 0);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    localParts.push(local);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    write32(centralView, 0, 0x02014b50);
    write16(centralView, 4, 20);
    write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800);
    write16(centralView, 10, 0);
    write16(centralView, 12, 0);
    write16(centralView, 14, 0);
    write32(centralView, 16, crc);
    write32(centralView, 20, data.length);
    write32(centralView, 24, data.length);
    write16(centralView, 28, name.length);
    write16(centralView, 30, 0);
    write16(centralView, 32, 0);
    write16(centralView, 34, 0);
    write16(centralView, 36, 0);
    write32(centralView, 38, 0);
    write32(centralView, 42, localOffset);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50);
  write16(endView, 4, 0);
  write16(endView, 6, 0);
  write16(endView, 8, entries.length);
  write16(endView, 10, entries.length);
  write32(endView, 12, centralSize);
  write32(endView, 16, localOffset);
  write16(endView, 20, 0);
  return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
}

const brushSvg = (shape) => {
  const paths = {
    round: '<circle cx="50" cy="50" r="43" fill="#fff"/>',
    hard: '<circle cx="50" cy="50" r="43" fill="#fff"/>',
    soft: '<defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="48" fill="url(#g)"/>',
    marker: '<path d="M14 25h72v50H14z" rx="10" fill="#fff" opacity=".66"/>',
    square: '<path d="M10 10h80v80H10z" fill="#fff"/>',
    pencil: '<path d="M50 5 95 92H5z" fill="#fff"/>',
    calligraphy: '<path d="M17 78 74 15l10 9L27 88z" fill="#fff"/>'
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${paths[shape] || paths.round}</svg>`;
};

function createCreativeStudioResourceEntries() {
  const files = [
    {
      name: "README.md",
      data: `# SP-Flow Creative Suite — Studio Resource Files

This pack contains original SP-Flow starter assets generated locally by the Creative Suite:
- Film-inspired Rec.709 .cube LUTs for colour-grading starting points.
- Brush profiles and SVG brush-tip references.
- Editable text-layout templates for creator graphics.

## Applying LUTs
Balance exposure and white balance first. Import a .cube file into DaVinci Resolve as a LUT, then reduce node/key output strength to taste. These are creative starting points, not camera-specific transforms. They assume display-referred Rec.709/sRGB footage; log, RAW and HDR footage should be normalised before applying them.

## Included looks
Clean Rec.709, Film Print, Teal & Orange, Bleach Bypass, Moody Indie, Golden Hour, Social Pop and Night Cyan.

## Use
These are original starter assets for personal and commercial creative projects. They are not official Kodak, Fuji, ARRI, Blackmagic or film-stock emulation products, and are not copies of third-party LUT packs. Keep the source profile/colour-management pipeline consistent when comparing shots.
`
    },
    {
      name: "manifest.json",
      data: JSON.stringify({
        pack: "SP-Flow Creative Suite Studio Resources",
        version: 1,
        generated: "locally in the browser",
        files: { luts: FILM_GRADE_PRESETS.length, brushes: BRUSH_PRESETS.length, textTemplates: TEXT_TEMPLATES.length }
      }, null, 2)
    },
    { name: "color-grading/presets.json", data: JSON.stringify(FILM_GRADE_PRESETS, null, 2) },
    { name: "brushes/presets.json", data: JSON.stringify(BRUSH_PRESETS, null, 2) },
    { name: "typography/text-layout-templates.json", data: JSON.stringify(TEXT_TEMPLATES, null, 2) },
    ...BRUSH_PRESETS.map((brush) => ({ name: "brushes/svg/" + brush.id + ".svg", data: brushSvg(brush.id) })),
    ...FILM_GRADE_PRESETS.map((preset) => ({
      name: "color-grading/luts/SP-Flow-" + preset.id + ".cube",
      data: createCube(preset)
    }))
  ];
  return files;
}

export function createCreativeStudioResourceFiles() {
  if (typeof File === "undefined") throw new Error("File storage is not available in this browser.");
  return createCreativeStudioResourceEntries().map(({ name, data }) => {
    const fileName = name.split("/").pop() || name;
    const extension = fileName.split(".").pop().toLowerCase();
    const type = extension === "json" ? "application/json" : extension === "svg" ? "image/svg+xml" : extension === "md" ? "text/markdown" : "text/plain";
    return {
      name: fileName,
      folderPath: "Creative Suite Resources/" + name,
      role: "creative-suite-resource",
      file: new File([data], fileName, { type })
    };
  });
}

export async function downloadCreativeStudioResources() {
  const files = createCreativeStudioResourceEntries();
  const blob = zipStore(files);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "sp-flow-creative-studio-resources.zip";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { count: files.length, size: blob.size };
}
