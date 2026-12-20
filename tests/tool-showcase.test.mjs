import test from "node:test";
import assert from "node:assert/strict";
import {
  PREVIEW_PRESETS,
  LAYOUT_VARIANTS,
  DEFAULT_TOOL_SHOWCASE_BY_ID,
  suggestToolPageConfig,
  normalizeToolPageConfig,
  resolveToolLaunchTarget,
} from "../js/tool-showcase.js";
import {
  defaultData,
  normalizeAppData,
  resolveAsset,
} from "../js/data.js";

test("suggestToolPageConfig generates tailored showcase content for brand-new tools", () => {
  const synthTool = {
    id: "modular-synth-lab",
    name: "Modular Synth Lab",
    categories: ["AUD"],
    acceptedFiles: ".wav,.mid",
  };
  const cfg = suggestToolPageConfig(synthTool, defaultData.taxonomy);

  assert.equal(cfg.headline, "Modular Synth Lab");
  assert.equal(cfg.previewPreset, "synth-keys");
  assert.equal(cfg.heroStripType, "waveform");
  assert.equal(cfg.layout, "standard");
  assert.ok(cfg.features.length >= 4);
  assert.equal(cfg.workflow.length, 4);
  assert.equal(cfg.stats.length, 4);
  assert.ok(cfg.lede.includes("Modular Synth Lab"));

  const vfxTool = {
    id: "chroma-grade-vfx",
    name: "Chroma Grade VFX",
    categories: ["VFX"],
    acceptedFiles: ".mp4,.exr",
  };
  const vfxCfg = suggestToolPageConfig(vfxTool, defaultData.taxonomy);
  assert.equal(vfxCfg.previewPreset, "visual-layers");
  assert.equal(vfxCfg.heroStripType, "spectrum");

  const particleTool = {
    id: "shader-particle-fx",
    name: "Shader Particle FX",
    categories: ["VFX"],
    acceptedFiles: ".mp4,.exr",
  };
  const pCfg = suggestToolPageConfig(particleTool, defaultData.taxonomy);
  assert.equal(pCfg.previewPreset, "physics-sim");
  assert.equal(pCfg.heroStripType, "telemetry");

  const cloudTool = {
    id: "edge-cloud-runner",
    name: "Edge Cloud Runner",
    categories: ["CLD"],
  };
  const cldCfg = suggestToolPageConfig(cloudTool, defaultData.taxonomy);
  assert.equal(cldCfg.previewPreset, "cloud-pipeline");
  assert.equal(cldCfg.heroStripType, "nodes");
});

test("normalizeToolPageConfig preserves admin customizations and sanitizes invalid values", () => {
  const tool = {
    id: "custom-3d-rig",
    name: "Custom 3D Rig",
    categories: ["3D"],
    pageConfig: {
      layout: "visual-first",
      previewPreset: "spatial-3d",
      accentColor: "#ff5500",
      sections: { stats: false, finalCta: true },
      features: [{ icon: "cube", title: "Rig Solver", desc: "IK kinematics.", badge: "3D" }],
      workflow: [
        { title: "Import mesh", desc: "Upload GLB or FBX." },
        { title: "Place bones", desc: "Auto-bind skeleton." },
        { title: "Preview motion", desc: "Test cycles live." },
        { title: "Export rig", desc: "Save GLTF bundle." },
      ],
      stats: [{ value: "120fps", label: "Viewport rate" }],
    },
  };

  const norm = normalizeToolPageConfig(tool, defaultData.taxonomy);
  assert.equal(norm.layout, "visual-first");
  assert.equal(norm.previewPreset, "spatial-3d");
  assert.equal(norm.heroStripType, "mesh");
  assert.equal(norm.accentColor, "#ff5500");
  assert.equal(norm.sections.stats, false);
  assert.equal(norm.sections.finalCta, true);
  assert.equal(norm.features.length, 1);
  assert.equal(norm.features[0].title, "Rig Solver");
  assert.equal(norm.workflow.length, 4);
  assert.equal(norm.stats.length, 1);
  assert.equal(norm.stats[0].value, "120fps");

  const fallback = normalizeToolPageConfig({
    id: "bad-preset",
    name: "Fallback Tool",
    categories: ["DEV"],
    pageConfig: { layout: "bogus", previewPreset: "non-existent" },
  }, defaultData.taxonomy);
  assert.ok(LAYOUT_VARIANTS.some((v) => v.id === fallback.layout));
  assert.ok(PREVIEW_PRESETS.some((p) => p.id === fallback.previewPreset));
});

test("resolveToolLaunchTarget enforces project gating when projectId is missing and launches audio-studio when projectId is provided", () => {
  assert.deepEqual(
    resolveToolLaunchTarget({ id: "tool-aud-remix", registryId: "sp-audio-remix", pageLink: "#audio-studio" }),
    { mode: "route", route: "room/create", params: { tool: "tool-aud-remix", redirect: "audio-studio", reason: "project-required" } }
  );
  assert.deepEqual(
    resolveToolLaunchTarget({ id: "tool-aud-remix", registryId: "sp-audio-remix", pageLink: "#audio-studio" }, { projectId: "proj_123" }),
    { mode: "route", route: "audio-studio", params: { project: "proj_123" } }
  );
  assert.deepEqual(
    resolveToolLaunchTarget({ id: "blender-3d-studio", pageLink: "#room/create?tool=blender-3d-studio" }),
    { mode: "route", route: "room/create", params: { tool: "blender-3d-studio" } }
  );
  assert.deepEqual(
    resolveToolLaunchTarget({ id: "blender-3d-studio", pageLink: "#room/create?tool=blender-3d-studio" }, { projectId: "proj_123" }),
    { mode: "route", route: "room/workspace", params: { project: "proj_123" } }
  );
  assert.deepEqual(
    resolveToolLaunchTarget({ id: "custom-tool" }, { projectId: "proj_123" }),
    { mode: "route", route: "room/workspace", params: { project: "proj_123" } }
  );
  assert.deepEqual(
    resolveToolLaunchTarget({ id: "ext-tool", pageLink: "https://example.com/studio" }),
    { mode: "external", url: "https://example.com/studio" }
  );
});

test("normalizeAppData populates distinct tailored pageConfig across built-in and newly added tools", () => {
  const norm = normalizeAppData({
    ...defaultData,
    tools: [
      ...defaultData.tools,
      { id: "new-physics-sandbox", name: "Orbit Physics Lab", src: "/images/icon.jpeg", categories: ["3D", "DEV"] },
    ],
  });

  const remix = norm.tools.find((t) => t.id === "sp-audio-remix");
  const blender = norm.tools.find((t) => t.id === "blender-3d-studio");
  const synth = norm.tools.find((t) => t.id === "synth-keys-deck");
  const added = norm.tools.find((t) => t.id === "new-physics-sandbox");

  assert.equal(remix.pageConfig.previewPreset, "audio-daw");
  assert.equal(blender.pageConfig.previewPreset, "spatial-3d");
  assert.equal(synth.pageConfig.previewPreset, "synth-keys");
  assert.notEqual(remix.pageConfig.headline, blender.pageConfig.headline);
  assert.ok(added.pageConfig);
  assert.equal(added.pageConfig.headline, "Orbit Physics Lab");
  assert.equal(added.pageConfig.workflow.length, 4);
});

test("resolveAsset repairs stale origin/subpath /images/ URLs while preserving Supabase Storage URLs", () => {
  const fixedGithubRoot = resolveAsset("https://shawnpita.github.io/images/Screenshot%20(12).png");
  assert.equal(fixedGithubRoot, "https://shawnpita.github.io/sp-flow/images/Screenshot%20(12).png");

  const fixedLocalhost = resolveAsset("http://localhost:3000/images/Piano%20Black%20Buttons%C2%A0_%20Figma.jpg");
  assert.equal(fixedLocalhost, "https://shawnpita.github.io/sp-flow/images/Piano%20Black%20Buttons%C2%A0_%20Figma.jpg");

  const fixedRunApp = resolveAsset("https://ais-dev-k76qvjly6zhvyzgvy7xr3j-596146476071.europe-west2.run.app/images/1_487118_FS_ALT5.jpeg");
  assert.equal(fixedRunApp, "https://shawnpita.github.io/sp-flow/images/1_487118_FS_ALT5.jpeg");

  const supabaseStorage = "https://xyzcompany.supabase.co/storage/v1/object/public/images/custom-cover.jpg";
  assert.equal(resolveAsset(supabaseStorage), supabaseStorage);

  const fixedRelativeUpTwo = resolveAsset("../../images/icon.jpeg");
  assert.equal(fixedRelativeUpTwo, "https://shawnpita.github.io/sp-flow/images/icon.jpeg");

  const fixedRelativeUpOne = resolveAsset("../images/icon.png");
  assert.equal(fixedRelativeUpOne, "https://shawnpita.github.io/sp-flow/images/icon.png");

  const fixedBareRelative = resolveAsset("images/th.png");
  assert.equal(fixedBareRelative, "https://shawnpita.github.io/sp-flow/images/th.png");
});

test("Bench Press gets a dedicated media enhancement, playback and restoration showcase", () => {
  const benchTool = {
    id: "code-workbench",
    registryId: "sp-converter",
    name: "Bench Press",
    categories: ["IMG", "VID", "AUD"],
    acceptedFiles: ".png,.jpg,.webp,.wav,.mp3,.mp4,.mov",
    description: "Bench Press supports local media upscaling, compression, playback and original restoration.",
  };
  const cfg = suggestToolPageConfig(benchTool, defaultData.taxonomy);

  assert.ok(PREVIEW_PRESETS.some((preset) => preset.id === "bench-press"));
  assert.equal(cfg.previewPreset, "bench-press");
  assert.equal(cfg.heroStripType, "spectrum");
  assert.equal(cfg.ctaLabel, "Create Project");
  assert.equal(cfg.workflow.length, 4);
  assert.equal(cfg.stats.length, 4);
  assert.ok(cfg.features.some((feature) => /Photo Upscaling/.test(feature.title)));
  assert.ok(cfg.features.some((feature) => /Video Enhancement/.test(feature.title)));
  assert.ok(cfg.features.some((feature) => /Media Desk/.test(feature.title)));
  assert.ok(cfg.features.some((feature) => /Originals Stay Recoverable/.test(feature.title)));
});

test("Bench Press replaces Code Bench while preserving the old project ID and remains available if remote tools omit it", () => {
  const normalizedDefault = normalizeAppData(defaultData);
  const bench = normalizedDefault.tools.find((tool) => tool.id === "code-workbench");

  assert.ok(bench, "The former Code Bench ID remains available for saved projects");
  assert.equal(bench.registryId, "sp-converter");
  assert.equal(bench.name, "Bench Press");
  assert.deepEqual(bench.categories, ["IMG", "VID", "AUD"]);
  assert.equal(bench.pageLink, "#room/create?tool=code-workbench");
  assert.equal(bench.pageConfig.previewPreset, "bench-press");
  assert.ok(bench.description.includes("upscaling"));

  const withoutOldCard = normalizeAppData({
    ...defaultData,
    tools: defaultData.tools.filter((tool) => tool.id !== "code-workbench" && tool.registryId !== "sp-converter"),
  });
  const injected = withoutOldCard.tools.find((tool) => tool.registryId === "sp-converter");
  assert.ok(injected, "Bench Press is injected even when the remote tool list omits the old card");
  assert.equal(injected.name, "Bench Press");
  assert.deepEqual(injected.categories, ["IMG", "VID", "AUD"]);
  assert.equal(injected.pageConfig.previewPreset, "bench-press");
  assert.deepEqual(resolveToolLaunchTarget(injected), {
    mode: "route",
    route: "room/create",
    params: { tool: "sp-converter" },
  });
});

test("Flow AI is always available as a first-class showcase tool and opens its dedicated chat route", () => {
  const normalized = normalizeAppData({
    ...defaultData,
    tools: defaultData.tools.filter((tool) => tool.id !== "sp-flow-ai"),
  });
  const flowTool = normalized.tools.find((tool) => tool.id === "sp-flow-ai");

  assert.ok(flowTool, "Flow AI is added even when the remote tool list omits it");
  assert.equal(flowTool.registryId, "sp-flow-ai");
  assert.equal(flowTool.pageLink, "#dev/shawn-chat");
  assert.ok(flowTool.description.includes("live web research"));

  const cfg = normalizeToolPageConfig(flowTool, normalized.taxonomy);
  assert.equal(cfg.previewPreset, "flow-assistant");
  assert.equal(cfg.layout, "visual-first");
  assert.equal(cfg.ctaLabel, "Have a chat");
  assert.match(cfg.lede, /conversational AI workspace/i);
  assert.ok(cfg.features.some((feature) => /research/i.test(feature.title)));
  assert.ok(cfg.workflow.some((step) => /approve/i.test(step.desc)));
  assert.deepEqual(DEFAULT_TOOL_SHOWCASE_BY_ID["sp-flow-ai"].metaBadges, [
    "AI inside SP-Flow",
    "Web research · Code · Planning",
    "Files + up to 5 connected chats",
  ]);

  const directLaunch = resolveToolLaunchTarget(flowTool);
  assert.deepEqual(directLaunch, {
    mode: "route",
    route: "dev/shawn-chat",
    params: {},
  });
  assert.deepEqual(
    resolveToolLaunchTarget(flowTool, { projectId: "proj_123" }),
    { mode: "route", route: "dev/shawn-chat", params: { project: "proj_123" } }
  );
  assert.ok(PREVIEW_PRESETS.some((preset) => preset.id === "flow-assistant"));
});

test("Flow AI showcase reuses the uploaded image from the existing flow ai catalogue tool", () => {
  const uploadedFlowImage = "https://wburofbjvlexogtyleto.supabase.co/storage/v1/object/public/images/1797472825283-wxh95v.jpg";
  const existingFlowTool = {
    id: "flow-ai-uploaded",
    name: "flow ai",
    src: uploadedFlowImage,
    categories: ["VFX", "IMG"],
    pageLink: "#room/create?tool=flow-ai-uploaded",
  };
  const normalized = normalizeAppData({
    ...defaultData,
    tools: [...defaultData.tools.filter((tool) => tool.id !== "sp-flow-ai"), existingFlowTool],
  });
  const flowTool = normalized.tools.find((tool) => tool.id === "sp-flow-ai");

  assert.ok(flowTool);
  assert.equal(flowTool.src, uploadedFlowImage);
  assert.equal(flowTool.pageLink, "#dev/shawn-chat");

  const cfg = normalizeToolPageConfig(flowTool, normalized.taxonomy);
  assert.equal(cfg.stats.find((stat) => stat.label === "Previous chats can be connected")?.value, "5");
  assert.ok(cfg.features.some((feature) => /up to five previous conversations/i.test(feature.desc)));
  assert.ok(cfg.workflow.some((step) => /up to five earlier chats/i.test(step.desc)));
});
