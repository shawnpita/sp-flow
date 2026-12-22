// js/tool-showcase.js — Headless tool showcase page generator, presets & schema normalizer.

import { isProjectRequiredRoute } from "./studios/core/session-state.js";

export const PREVIEW_PRESETS = [
  { id: "flow-assistant", label: "Flow AI Conversation & Research Workspace", heroStripType: "nodes", summary: "Connected conversation, AI modes, research and code workspaces" },
  { id: "media-converter", label: "Local-First Media Conversion Pipeline", heroStripType: "spectrum", summary: "Browser-based image, audio and video conversion on the device" },
  { id: "bench-press", label: "Bench Press · Media Enhancement & Playback", heroStripType: "spectrum", summary: "Real-ESRGAN photo upscaling, HandBrake-style quality profiles, broad local conversion, drag-and-drop playback and original recovery" },
  { id: "audio-daw", label: "Multitrack Waveform DAW", heroStripType: "waveform", summary: "Animated multi-track audio lanes with sweeping playhead" },
  { id: "synth-keys", label: "Synth Keyboard & Step Grid", heroStripType: "waveform", summary: "Illuminated synth keys, harmonic scope, and live step pads" },
  { id: "spatial-3d", label: "3D Viewport & Mesh Gizmo", heroStripType: "mesh", summary: "Rotating 3D wireframe lattice, material orbs, and pass timeline" },
  { id: "physics-sim", label: "Physics & Particle Simulation", heroStripType: "telemetry", summary: "Harmonic wave trajectories, orbital particles, and vector readout" },
  { id: "visual-layers", label: "VFX & Image Layer Stack", heroStripType: "spectrum", summary: "Compositor layer stack with animated blend sweep and timeline" },
  { id: "glass-design", label: "Liquid Glass UI Canvas", heroStripType: "spectrum", summary: "Floating depth glass cards with refraction and token inspector" },
  { id: "cloud-pipeline", label: "Cloud Node Pipeline", heroStripType: "nodes", summary: "Connected cloud nodes with flowing packet telemetry" },
  { id: "code-workbench", label: "Code Editor & Live Runner", heroStripType: "telemetry", summary: "Syntax-highlighted module split view with animated build output" },
];

export const LAYOUT_VARIANTS = [
  { id: "standard", label: "Standard (Features → Visual → Workflow)" },
  { id: "visual-first", label: "Visual First (Visual → Features → Workflow)" },
  { id: "focused", label: "Focused (Visual → Workflow)" },
];

export const FEATURE_ICON_KEYS = [
  "layers", "sliders", "waves", "sparkles", "cube", "bolt",
  "palette", "atom", "terminal", "cloud", "export", "clock",
];

const CATEGORY_ACCENTS = {
  AUD: { accent: "#8b5cf6", secondary: "#22d3ee" },
  VFX: { accent: "#a855f7", secondary: "#f472b6" },
  IMG: { accent: "#0ea5e9", secondary: "#38bdf8" },
  "3D": { accent: "#f59e0b", secondary: "#fb7185" },
  VID: { accent: "#ef4444", secondary: "#f59e0b" },
  DEV: { accent: "#10b981", secondary: "#38bdf8" },
  DSN: { accent: "#ec4899", secondary: "#8b5cf6" },
  CLD: { accent: "#6366f1", secondary: "#22d3ee" },
};

export const DEFAULT_TOOL_SHOWCASE_BY_ID = {
  "sp-flow-ai": {
    layout: "visual-first",
    previewPreset: "flow-assistant",
    heroStripType: "nodes",
    accentColor: "#38bdf8",
    secondaryColor: "#fc7a00",
    eyebrow: "Meet your AI workspace",
    headline: "Flow AI",
    lede: "A conversational AI workspace built into SP-Flow. Think through ideas, research current topics, write and inspect code, work with your project context, and turn supported app tasks into reviewable action plans.",
    ctaLabel: "Have a chat",
    metaBadges: ["AI inside SP-Flow", "Web research · Code · Planning", "Files + up to 5 connected chats"],
    featuresHeading: "More than a prompt box.",
    featuresSub: "Flow brings conversation, research, project context and practical creative work into one connected workspace.",
    features: [
      { icon: "sparkles", title: "Choose how Flow works", desc: "Use Web for current information, DeepThink for complex reasoning, Flow State to keep constraints in focus, and Innovate to explore fresh directions.", badge: "5 MODES" },
      { icon: "layers", title: "Work with in-app context", desc: "Let Flow use your current SP-Flow page, projects and tool catalogue to give relevant guidance and prepare supported app actions.", badge: "IN-APP" },
      { icon: "cloud", title: "Research with sources", desc: "Use the Web mode for live research and review source-aware findings in the dedicated research workspace.", badge: "RESEARCH" },
      { icon: "terminal", title: "Build and inspect code", desc: "Ask for code and technical help, then review generated code in Flow's separate code viewport.", badge: "CODE" },
      { icon: "export", title: "Bring your own context", desc: "Attach supported images, audio, documents and source files, or connect up to five previous conversations.", badge: "CONTEXT" },
      { icon: "bolt", title: "Keep actions in your hands", desc: "Review Flow's proposed steps first. Supported in-app actions only run after you approve the plan.", badge: "APPROVAL" }
    ],
    previewEyebrow: "Inside Flow",
    previewTitle: "A conversation connected to useful workspaces.",
    previewSubtitle: "Illustrative interface preview: the live Flow page includes response modes, connected chats, file attachments, a research workspace and a code viewport.",
    previewSessionTitle: "flow — active conversation",
    previewItems: ["Web research · sources", "Project context · connected", "Code viewport · ready", "Action plan · awaiting approval"],
    workflowHeading: "Start with a prompt. Guide Flow toward the outcome.",
    workflow: [
      { title: "Open Flow and connect", desc: "Save a name or handle in Profile to enter as a Member. Sign in to a member account to unlock the full cloud AI, live research and file-aware answers." },
      { title: "Describe what you need", desc: "Ask a question, explain a coding task, outline a creative idea, or describe the result you want. Attach supported files or connect up to five earlier chats when context matters." },
      { title: "Choose the right modes", desc: "Turn on Web for current research, Work with in-app for SP-Flow context, DeepThink for complex tasks, Flow State for constraints, or Innovate for new directions." },
      { title: "Push, review and continue", desc: "Read the response, inspect research or code in its workspace, and approve a proposed action plan before Flow runs supported in-app operations." }
    ],
    stats: [
      { value: "5", label: "Ways to guide a response" },
      { value: "5", label: "Previous chats can be connected" },
      { value: "Web", label: "Dedicated research workspace" },
      { value: "Code", label: "Separate code viewport" }
    ],
    finalTitle: "Have a chat with Flow.",
    finalSubtitle: "Bring a question, a half-formed idea or a real project task. Flow gives you one place to think, research and build."
  },
  "sp-audio-remix": {
    previewPreset: "audio-daw",
    heroStripType: "waveform",
    accentColor: "#8b5cf6",
    secondaryColor: "#22d3ee",
    headline: "Audio Remix Studio",
    lede: "Layer multiple songs, shape each track's volume, pan, tempo, pitch and start time, then arrange, preview and export your mix — all inside one browser-based studio.",
    ctaLabel: "Launch Studio",
    metaBadges: ["Ready in your browser", "No install required", "Audio import · WAV mix export"],
    eyebrow: "What's inside",
    featuresHeading: "Built for people who actually remix.",
    featuresSub: "Every feature below runs natively in your workspace — no plugins, no jumping between apps.",
    features: [
      { icon: "layers", title: "Multitrack Mixing", desc: "Import multiple songs into separate tracks, then combine them into one rendered mix.", badge: "AUD" },
      { icon: "waves", title: "Independent Track Controls", desc: "Adjust each track's volume, stereo pan, playback tempo, pitch and start offset independently.", badge: "AUD" },
      { icon: "clock", title: "Sequence & Crossfade", desc: "Choose layered playback or play songs one after another, with an adjustable crossfade between tracks.", badge: "AUD" },
      { icon: "sliders", title: "Waveform Previews", desc: "View a live waveform for each imported song so you can recognize and arrange tracks effortlessly.", badge: "AUD" },
      { icon: "bolt", title: "Undo & Redo", desc: "Step backward and forward through track edits while shaping your arrangement.", badge: "MIX" },
      { icon: "export", title: "WAV Mix Export", desc: "Render the current arrangement and download the finished master mix as a WAV file.", badge: "WAV" },
    ],
    previewEyebrow: "The room",
    previewTitle: "This is what you'll see the second you launch.",
    previewSubtitle: "A visual preview of the multitrack layout. Importing audio creates editable track rows with waveform previews and per-track controls.",
    previewSessionTitle: "audio-remix-studio — session_01",
    previewItems: ["Track 01 — Lead", "Track 02 — Rhythm", "Track 03 — Bass", "Track 04 — Texture"],
    workflowHeading: "From raw file to finished remix in four moves.",
    workflow: [
      { title: "Add audio tracks", desc: "Choose audio files such as WAV, MP3 or M4A. Each imported song becomes its own track in the session." },
      { title: "Adjust each track", desc: "Set volume, stereo pan, tempo, pitch and start offset separately for every imported song." },
      { title: "Arrange the mix", desc: "Layer songs together or switch to sequential playback and tune the crossfade duration." },
      { title: "Preview & export", desc: "Preview the rendered arrangement, then download the finished mix as a lossless WAV file." },
    ],
    stats: [
      { value: "Multi", label: "Audio tracks in one mix" },
      { value: "5", label: "Independent controls per track" },
      { value: "2", label: "Arrangement modes" },
      { value: "WAV", label: "Downloadable mix export" },
    ],
    finalTitle: "Ready to remix?",
    finalSubtitle: "Open the studio, add your tracks, shape the mix and export your first WAV.",
  },
  "fl-sound-engine": {
    previewPreset: "audio-daw",
    heroStripType: "waveform",
    accentColor: "#fb7185",
    secondaryColor: "#f59e0b",
    headline: "FL Sound Engine",
    lede: "Assemble drum patterns, basslines, MIDI loops, and beat stems inside a dedicated Room container built for fast beatmaking and stem prep.",
    ctaLabel: "Open in Room",
    metaBadges: ["Stems & MIDI ready", "Local browser storage", ".wav · .mp3 · .flp · .mid"],
    featuresHeading: "Engineered for rhythm, stems, and beat production.",
    featuresSub: "Keep patterns, drum kits, and bounced stems organized inside your project room without losing takes.",
    features: [
      { icon: "waves", title: "Pattern & Stem Docks", desc: "Group .flp projects, MIDI clips, and isolated instrument stems cleanly per project.", badge: "AUD" },
      { icon: "sliders", title: "Bus Balance & Gain Staging", desc: "Inspect stem waveforms and prepare clean headroom before exporting or remixing.", badge: "MIX" },
      { icon: "clock", title: "Tempo-Locked Arrangement", desc: "Match beat sections and BPM markers across all files staged in the workspace.", badge: "BPM" },
      { icon: "export", title: "Bundle & Export", desc: "Package project stems and .flp notes together into downloadable ZIP folders.", badge: "ZIP" },
    ],
    previewTitle: "Drum bus, melody stems, and FX sends in one view.",
    previewSubtitle: "Preview how drum loops, 808 basslines, and MIDI textures lock together inside your sound workspace.",
    previewSessionTitle: "fl-sound-engine — beat_pack_04",
    previewItems: ["Channel 01 — 808 Sub", "Channel 02 — Crisp Hats", "Channel 03 — Chord Arp", "Channel 04 — Vocal Chop"],
    workflowHeading: "From loop sketch to arranged beat in four steps.",
    workflow: [
      { title: "Stage beats & MIDI", desc: "Drop .wav stems, .mp3 demos, .mid sequences, or .flp archives into a new Room project." },
      { title: "Tag instrument lanes", desc: "Organize percussion, bass, and melodic loops so every take stays searchable." },
      { title: "Audition & refine", desc: "Preview stems inline and pair with Audio Remix Studio whenever you want live crossfades." },
      { title: "Ship your beat bundle", desc: "Save directly to local storage or download the complete stem folder cleanly." },
    ],
    stats: [
      { value: "24-bit", label: "Stem fidelity support" },
      { value: "MIDI", label: "Pattern & chord storage" },
      { value: "ZIP", label: "Folder bundle export" },
      { value: "0 ms", label: "Local preview lookup" },
    ],
    finalTitle: "Drop your next beat session.",
    finalSubtitle: "Create a Room workspace for your stems, MIDI files, and synth presets in seconds.",
  },
  "synth-keys-deck": {
    previewPreset: "synth-keys",
    heroStripType: "waveform",
    accentColor: "#ec4899",
    secondaryColor: "#38bdf8",
    headline: "Synth Keys Deck",
    lede: "Capture harmonic chord progressions, analog synth patches, and synchronized audio-video performance takes in a tactile sound deck.",
    ctaLabel: "Open in Room",
    metaBadges: ["MIDI + Video sync", "Polyphonic patch notes", ".wav · .mid · .ogg"],
    featuresHeading: "Keys, harmonics, and live take sketches.",
    featuresSub: "Designed for synth programmers, pianists, and score composers storing chord motifs alongside video cues.",
    features: [
      { icon: "waves", title: "Harmonic Wave Scope", desc: "Visualize oscillator warmth, filter sweep curves, and ADSR envelope profiles.", badge: "SYN" },
      { icon: "bolt", title: "16-Step Motif Sequencer", desc: "Sketch polyrhythmic arpeggios and lock bass pulses to tempo.", badge: "MIDI" },
      { icon: "layers", title: "Audio + Video Cue Pairing", desc: "Bind live synth recordings directly beside scoring video clips in Room.", badge: "VID" },
      { icon: "export", title: "Offline Cue Library", desc: "Keep patches, chord sheets, and audio renders cached locally for instant recall.", badge: "OFFLINE" },
    ],
    previewTitle: "Interactive keys, live envelope scope & step pads.",
    previewSubtitle: "A visual snapshot of oscillator voicing, ADSR response, and step timing inside your deck.",
    previewSessionTitle: "synth-keys-deck — analog_patch_07",
    previewItems: ["OSC A — Saw Detune", "OSC B — Sub Sine", "Filter — 24dB Ladder", "FX — Tape Chorus"],
    workflowHeading: "Compose, voice, and archive synth sessions in four moves.",
    workflow: [
      { title: "Import key stems & MIDI", desc: "Attach .mid progressions alongside dry and wet .wav synth captures." },
      { title: "Shape oscillator notes", desc: "Document patch parameters, cutoff curves, and tempo inside your project brief." },
      { title: "Sync with visual cues", desc: "Pair audio takes with scoring cuts inside the same Room container." },
      { title: "Export score pack", desc: "Download organized stems and MIDI files into a single structured project folder." },
    ],
    stats: [
      { value: "16-Step", label: "Sequencer motif grid" },
      { value: "Dual", label: "Audio & video cue flow" },
      { value: "ADSR", label: "Envelope patch recall" },
      { value: "Local", label: "IndexedDB asset vault" },
    ],
    finalTitle: "Lock in your next synth motif.",
    finalSubtitle: "Open Synth Keys Deck in Room to gather MIDI parts, patches, and stems.",
  },
  "blender-3d-studio": {
    previewPreset: "spatial-3d",
    heroStripType: "mesh",
    accentColor: "#f59e0b",
    secondaryColor: "#fb7185",
    headline: "Blender 3D",
    lede: "Stage 3D meshes, PBR material maps, camera rigs, and compositor VFX passes in a clean spatial asset container ready for iteration.",
    ctaLabel: "Open in Room",
    metaBadges: ["GLB · GLTF · OBJ · BLEND", "PBR texture staging", "VFX pass organization"],
    featuresHeading: "Built for spatial geometry, shaders, and renders.",
    featuresSub: "Keep complex .blend scenes, exported .glb meshes, and compositing plates synchronized cleanly.",
    features: [
      { icon: "cube", title: "Mesh & Scene Containers", desc: "Store .blend source scenes alongside lightweight .glb, .gltf, .obj, and .fbx deliverables.", badge: "3D" },
      { icon: "palette", title: "Material & Shader Maps", desc: "Organize albedo, roughness, normal, and HDRI maps without breaking relative paths.", badge: "PBR" },
      { icon: "sparkles", title: "Compositor & VFX Layers", desc: "Collect render passes and motion plates cleanly beside the 3D source files.", badge: "VFX" },
      { icon: "export", title: "Portable Scene Folders", desc: "Export the entire asset tree to disk or ZIP while preserving directory layout.", badge: "EXPORT" },
    ],
    previewTitle: "Viewport geometry, gizmo axes & material shaders.",
    previewSubtitle: "Inspect scene orientation, shader passes, and frame outputs structured right inside your 3D room.",
    previewSessionTitle: "blender-3d — viewport_render_v3.blend",
    previewItems: ["Mesh — Hero Geometry", "Shader — Principled PBR", "Light — Rim Studio HDRI", "Pass — Cryptomatte VFX"],
    workflowHeading: "Stage, texture, and package 3D scenes in four moves.",
    workflow: [
      { title: "Add 3D scenes & meshes", desc: "Upload .blend, .glb, .obj, or .fbx assets directly into your spatial Room project." },
      { title: "Attach texture maps", desc: "Drop diffuse, metallic, and roughness maps into the same container." },
      { title: "Log render passes", desc: "Track camera focal lengths, lighting rigs, and Compositor tweaks in project notes." },
      { title: "Package scene folder", desc: "Export cleanly as a structured directory or ZIP bundle ready for sharing." },
    ],
    stats: [
      { value: "GLB", label: "Real-time mesh format" },
      { value: "PBR", label: "Full material map support" },
      { value: "3-Axis", label: "Spatial scene orientation" },
      { value: "VFX", label: "Render pass integration" },
    ],
    finalTitle: "Launch your 3D workspace.",
    finalSubtitle: "Gather models, materials, and render plates inside a dedicated Blender 3D project.",
  },
  "science-sim-lab": {
    previewPreset: "physics-sim",
    heroStripType: "telemetry",
    accentColor: "#10b981",
    secondaryColor: "#38bdf8",
    headline: "Sim Physics Lab",
    lede: "Store force parameters, harmonic oscillator scripts, spatial colliders, and CSV experiment runs inside one reproducible lab bench.",
    ctaLabel: "Open in Room",
    metaBadges: ["Simulation telemetry", "Data CSV + JS scripts", "3D collider ready"],
    featuresHeading: "Precision tracking for simulations and models.",
    featuresSub: "Pair simulation scripts, JSON boundary conditions, and 3D collider geometry cleanly inside one experiment room.",
    features: [
      { icon: "atom", title: "Kinematics & Harmonic Data", desc: "Collect time-series .csv and .json solver dumps alongside visual verification notes.", badge: "SIM" },
      { icon: "terminal", title: "Scripted Solver Modules", desc: "Keep .js solver hooks, physics constants, and integrator configs versioned per run.", badge: "DEV" },
      { icon: "cube", title: "3D Collision Meshes", desc: "Attach .glb or .obj rigid-body hulls directly to the simulation dataset.", badge: "3D" },
      { icon: "export", title: "Reproducible Run Bundles", desc: "Download experiment datasets, scripts, and boundary configs together in one click.", badge: "ZIP" },
    ],
    previewTitle: "Live harmonic trajectory, gravity vectors & particles.",
    previewSubtitle: "A kinetic view of orbital paths, damping ratios, and real-time vector forces inside the lab.",
    previewSessionTitle: "sim-physics-lab — pendulum_solver_02",
    previewItems: ["Gravity — 9.81 m/s²", "Damping — 0.042 ζ", "Step — 60 Hz RK4", "Mesh — Rigid Bounds"],
    workflowHeading: "Configure, run, and archive experiments in four steps.",
    workflow: [
      { title: "Upload scripts & constants", desc: "Stage .js solver modules, .json parameter sets, and collider meshes in Room." },
      { title: "Record telemetry outputs", desc: "Attach CSV frames and chart logs generated from each simulation trial." },
      { title: "Compare parameter sweeps", desc: "Annotate damping, velocity, and collision deltas in the project scratchpad." },
      { title: "Archive experiment folder", desc: "Export reproducible bundles cleanly to local folders or ZIP archives." },
    ],
    stats: [
      { value: "RK4", label: "Fixed-step solver prep" },
      { value: "CSV", label: "Experiment telemetry logs" },
      { value: "3D", label: "Collider & mesh bindings" },
      { value: "100%", label: "Offline dataset safety" },
    ],
    finalTitle: "Start your next simulation run.",
    finalSubtitle: "Create a structured lab project with solver scripts, constants, and 3D hulls.",
  },
  "creative-suite": {
    layout: "visual-first",
    previewPreset: "visual-layers",
    heroStripType: "spectrum",
    accentColor: "#a855f7",
    secondaryColor: "#38bdf8",
    headline: "Creative Suite",
    lede: "A Photoshop-style image editor inside SP-Flow. Open project photos, work on a large canvas, make precise selections and masks, remove backgrounds or unwanted objects, replace text in-place, grade colour, and export the finished image.",
    ctaLabel: "Open in Room",
    metaBadges: ["Photoshop-style editing workspace", "Local background + object tools", "PNG · JPEG · WebP export"],
    featuresHeading: "A proper image-editing workspace.",
    featuresSub: "Move from a raw image to a polished edit with a focused canvas, practical retouch tools and editable overlays — without sending your media to a processing server.",
    features: [
      { icon: "layers", title: "Brush, Lasso & Precision Masks", desc: "Paint a mask, drag a rectangular selection or trace a freehand lasso around the exact region you want to change. Invert, refine or clear the mask.", badge: "SELECT" },
      { icon: "sparkles", title: "Background & Object Removal", desc: "Use a locally run MODNet portrait-matting model for person/background separation, or select and remove other objects with OpenCV inpainting.", badge: "LOCAL AI" },
      { icon: "terminal", title: "Replace Text in the Image", desc: "Select an existing text region, fill the old pixels and place a new editable text layer over the same area. Adjust font, weight, size, colour, alignment and position.", badge: "TYPE" },
      { icon: "palette", title: "Color Grading Controls", desc: "Tune brightness, contrast, saturation, warmth and hue while previewing the changes on the main canvas.", badge: "GRADE" },
      { icon: "sliders", title: "Undo, Crop & Layer Controls", desc: "Step back through edits, crop to a selection, manage editable text overlays and keep the source image unchanged in project storage.", badge: "EDIT" },
      { icon: "export", title: "Project-Ready Exports", desc: "Save a flattened PNG, JPEG or WebP result into the current project, then pass that image to the next compatible SP-Flow tool.", badge: "EXPORT" },
    ],
    previewTitle: "A large canvas with tools, layers and image controls.",
    previewSubtitle: "The live editor uses a left tool rail, central image viewport and right-side properties panel for selections, text, AI tools and grading.",
    previewSessionTitle: "creative-suite — photo_edit_01",
    previewItems: ["Brush · Lasso · Rectangle masks", "MODNet · Background matting", "OpenCV · Object inpainting", "Color grade · Text overlays"],
    workflowHeading: "From a source photo to a finished edit in four steps.",
    workflow: [
      { title: "Open a project image", desc: "Choose an existing project photo or import a new image. The source is stored in this browser's local project files." },
      { title: "Select the area to edit", desc: "Use the brush, rectangle or lasso to mark a person, object or text region. Refine the mask with the brush and eraser." },
      { title: "Remove, replace or grade", desc: "Run background matting or object inpainting, replace selected text with a positioned editable layer, and tune colour controls." },
      { title: "Save and continue", desc: "Export PNG for transparency or JPEG/WebP for compact delivery. The result is saved in the project and available to the next tool." },
    ],
    stats: [
      { value: "3", label: "Selection & masking tools" },
      { value: "5", label: "Color grading adjustments" },
      { value: "Local", label: "On-device image processing" },
      { value: "3", label: "Export formats" },
    ],
    finalTitle: "Make the edit without leaving SP-Flow.",
    finalSubtitle: "Open Creative Suite in a project room, bring in a photo and work directly on the image with masks, retouching and colour controls.",
  },
  "glass-ui-forge": {
    previewPreset: "glass-design",
    heroStripType: "spectrum",
    accentColor: "#ec4899",
    secondaryColor: "#22d3ee",
    headline: "Glass UI Forge",
    lede: "Design translucent liquid-glass interfaces, layered blur elevations, responsive UI kits, and Figma-to-CSS component tokens.",
    ctaLabel: "Open in Room",
    metaBadges: ["Figma · SVG · CSS tokens", "Light & Dark glass modes", "Adaptive spacing specs"],
    featuresHeading: "Craft depth, refraction, and liquid glass clarity.",
    featuresSub: "Keep component libraries, CSS backdrop variables, and high-DPI UI exports neatly paired together.",
    features: [
      { icon: "palette", title: "Specular Glass Tokens", desc: "Manage backdrop blur strength, border highlights, and adaptive Light/Dark surface tints.", badge: "DSN" },
      { icon: "layers", title: "SVG & Figma Export Kit", desc: "Collect .fig, .svg, .webp, and .css stylesheet snapshots inside one clean hub.", badge: "FIG" },
      { icon: "bolt", title: "Responsive Frame Checks", desc: "Track mobile, tablet, and desktop breakpoints side-by-side inside notes.", badge: "UI" },
      { icon: "export", title: "Clean Handoff Bundles", desc: "Export icon sets, design tokens, and production CSS snippets together.", badge: "CSS" },
    ],
    previewTitle: "Layered glass elevation, refraction & live tokens.",
    previewSubtitle: "Preview stacked translucent surfaces shifting gently across depth planes in Light and Dark themes.",
    previewSessionTitle: "glass-ui-forge — liquid_kit_v2.fig",
    previewItems: ["Surface — blur(28px)", "Highlight — 1px specular", "Border — 14% frosted", "Shadow — layered depth"],
    workflowHeading: "Design, tokenize, and hand off glass UI in four steps.",
    workflow: [
      { title: "Collect frames & icons", desc: "Drop .fig snapshots, .svg icons, and .css sheets into your UI project." },
      { title: "Define glass elevation", desc: "Pair light/dark surface tokens, radius scales, and gradient stops in project notes." },
      { title: "Verify visual assets", desc: "Preview exported UI frames and SVG sprites inline at native crispness." },
      { title: "Export dev-ready kit", desc: "Generate a tidy asset folder ready for drop-in frontend integration." },
    ],
    stats: [
      { value: "Dual", label: "Light & Dark glass modes" },
      { value: "SVG", label: "Vector & icon crispness" },
      { value: "CSS", label: "Ready token sheets" },
      { value: "60fps", label: "GPU transform layering" },
    ],
    finalTitle: "Shape translucent interfaces.",
    finalSubtitle: "Open Glass UI Forge to organize your Figma tokens, glass surfaces, and SVG kits.",
  },
  "aws-cloud-studio": {
    previewPreset: "cloud-pipeline",
    heroStripType: "nodes",
    accentColor: "#6366f1",
    secondaryColor: "#22d3ee",
    headline: "Cloud Deploy",
    lede: "Organize infrastructure manifests, YAML/JSON workflows, edge cache configs, and release artifacts for Supabase & GitHub Pages deploys.",
    ctaLabel: "Open in Room",
    metaBadges: ["JSON · YAML · ENV · ZIP", "Edge & storage ready", "Release artifact vault"],
    featuresHeading: "Reliable staging for manifests and deployments.",
    featuresSub: "Inspect deployment configs, storage buckets, and service-worker routes cleanly before pushing to production.",
    features: [
      { icon: "cloud", title: "Manifest & Config Staging", desc: "Keep .yaml, .json, and environment templates structured alongside release builds.", badge: "CLD" },
      { icon: "bolt", title: "Edge & Cache Blueprints", desc: "Track CDN rules, offline precache lists, and storage CORS policies in one room.", badge: "EDGE" },
      { icon: "terminal", title: "Build Script Notes", desc: "Document CLI commands, deploy targets, and rollback plans right inside the brief.", badge: "DEV" },
      { icon: "export", title: "Portable Release Drops", desc: "Download verified config + artifact bundles cleanly anytime.", badge: "ZIP" },
    ],
    previewTitle: "Build pipeline, edge storage & live endpoint topology.",
    previewSubtitle: "Watch requests travel from repository build through CDN cache, object storage, and cloud endpoints.",
    previewSessionTitle: "cloud-deploy — prod_manifest.yml",
    previewItems: ["Node 01 — GitHub Build", "Node 02 — SW Edge Cache", "Node 03 — Supabase Bucket", "Node 04 — Live Endpoint"],
    workflowHeading: "Stage, verify, and publish builds in four clear steps.",
    workflow: [
      { title: "Gather deploy manifests", desc: "Import .json, .yaml, and config templates into a dedicated Cloud Room." },
      { title: "Audit route & asset paths", desc: "Verify relative base paths and offline precache manifests before publishing." },
      { title: "Stage environment checklists", desc: "Keep public URLs, bucket names, and verification steps in project notes." },
      { title: "Export release bundle", desc: "Save verified configs offline or package the deployment folder to disk." },
    ],
    stats: [
      { value: "Edge", label: "Offline + CDN cache prep" },
      { value: "YAML", label: "Structured infra specs" },
      { value: "Auth", label: "Supabase bucket sync" },
      { value: "99.9%", label: "Static asset portability" },
    ],
    finalTitle: "Prepare your next cloud release.",
    finalSubtitle: "Launch Cloud Deploy in Room to organize manifests, storage setups, and build notes.",
  },
  "code-workbench": {
    previewPreset: "bench-press",
    heroStripType: "spectrum",
    accentColor: "#38bdf8",
    secondaryColor: "#a78bfa",
    headline: "Bench Press",
    lede: "A local-first media workbench for Real-ESRGAN AI photo upscaling, video resampling, HandBrake-style quality-based compression, image/audio/video conversion and drag-and-drop playback. Every imported original stays untouched beside its outputs.",
    ctaLabel: "Create Project",
    metaBadges: ["Real-ESRGAN AI · WebAssembly", "FFmpeg · quality presets · codecs", "Originals preserved"],
    featuresHeading: "One media bench for playback, enhancement and export.",
    featuresSub: "Drop media straight onto the player, choose a codec your local engine reports, and compare the verified output against the untouched source.",
    features: [
      { icon: "image", title: "AI Photo Upscaling", desc: "Optional Real-ESRGAN ONNX inference runs on WebGPU when available and falls back to WebAssembly. It reconstructs plausible details; source pixels remain preserved in the project.", badge: "AI IMAGE" },
      { icon: "film", title: "Video Enhancement", desc: "Scale video with Lanczos and controlled sharpening, or reduce its resolution. This browser build does not claim AI frame reconstruction for video.", badge: "VIDEO" },
      { icon: "sliders", title: "Quality-Based Compression", desc: "Re-encode to the same or another supported container with constant-quality H.264 profiles: balanced, compact/slower, or fast/larger.", badge: "ENCODE" },
      { icon: "play", title: "Drag-and-Drop Media Player", desc: "Drop image, audio or video files onto the player. If the browser cannot decode a codec, create a local compatibility copy when FFmpeg supports it.", badge: "PLAYER" },
      { icon: "rotate-ccw", title: "Original Recovery", desc: "Imported originals are kept byte-for-byte as separate project files. Lossy compression is not reversible; use the untouched source for recovery.", badge: "RESTORE" },
      { icon: "layers", title: "Batch Queue & Verified Export", desc: "Process files sequentially, cancel supported jobs, validate output container signatures and save outputs beside their source assets.", badge: "LOCAL" }
    ],
    previewTitle: "A drop-ready media player with compression and AI controls.",
    previewSubtitle: "Illustrative Bench Press showcase; actual codecs and GPU acceleration depend on the active browser and FFmpeg build.",
    previewSessionTitle: "bench-press — media_desk",
    previewItems: ["Photo · Real-ESRGAN 2× / 4×", "Video · Lanczos + sharpen", "Encode · balanced / compact / fast", "Player · drag, drop + codec fallback"],
    workflowHeading: "From dropped source file to a verified, recoverable export.",
    workflow: [
      { title: "Drop media into the player", desc: "Drag a photo, video or audio file onto the player or import it from the device. The untouched original is saved separately in the project." },
      { title: "Preview and choose a treatment", desc: "Choose AI or conventional photo upscaling, video resampling, output container, compression quality and encoding speed profile." },
      { title: "Process locally and validate", desc: "Run WebAssembly image codecs or load FFmpeg on demand for supported audio and video codecs. Export is checked against its output container signature." },
      { title: "Compare, download or restore", desc: "Review output dimensions and file-size changes, save the export to the project, or download the exact original source." }
    ],
    stats: [
      { value: "2× / 4×", label: "AI photo upscaling" },
      { value: "3", label: "Video encode profiles" },
      { value: "Local", label: "On-device processing" },
      { value: "Original", label: "Source retained unchanged" }
    ],
    finalTitle: "Put your media through Bench Press.",
    finalSubtitle: "Create a project to preview, enhance, compress and export media while keeping the original source available."
  },
};

const PRESET_TO_STRIP = {
  "audio-daw": "waveform",
  "synth-keys": "waveform",
  "spatial-3d": "mesh",
  "physics-sim": "telemetry",
  "visual-layers": "spectrum",
  "glass-design": "spectrum",
  "cloud-pipeline": "nodes",
  "code-workbench": "telemetry",
  "bench-press": "spectrum",
  "flow-assistant": "nodes",
  "media-converter": "spectrum",
};

function detectPresetForTool(tool = {}) {
  const name = String(tool.name || "").toLowerCase();
  const id = String(tool.id || tool.registryId || "").toLowerCase();
  if (id === "sp-flow-ai" || /\bflow\s*ai\b/.test(name)) return "flow-assistant";
  if (id === "code-workbench" || id === "sp-converter" || /bench\s*press/.test(name) || /(converter|transcod|format)/.test(name)) return "bench-press";
  const cats = (Array.isArray(tool.categories) ? tool.categories : []).map((c) => String(c).toUpperCase());
  const acc = String(tool.acceptedFiles || "").toLowerCase();

  if (/(converter|transcod|format)/.test(name) || id === "sp-converter") return "media-converter";
  if (/(synth|piano|keys|midi|organ|pad)/.test(name)) return "synth-keys";
  if (/(audio|sound|remix|mix|beat|daw|fl|stem|vocal|track|podcast)/.test(name)) return "audio-daw";
  if (/(physics|sim|chem|science|lab|math|orbit|particle|calc)/.test(name)) return "physics-sim";
  if (/(blender|3d|mesh|sculpt|cad|voxel|gltf|glb|spatial)/.test(name)) return "spatial-3d";
  if (/(glass|ui|ux|figma|design|mockup|layout|typography|brand|icon)/.test(name)) return "glass-design";
  if (/(cloud|aws|deploy|server|host|docker|edge|pipeline|bucket|api)/.test(name)) return "cloud-pipeline";
  if (/(code|dev|script|bench|ide|terminal|compiler|lint|git|debug)/.test(name)) return "code-workbench";
  if (/(vfx|video|film|adobe|creative|photo|image|retouch|color|grade|shader|motion)/.test(name)) return "visual-layers";

  const primary = cats[0] || "";
  if (primary === "AUD" || /\.(wav|mp3|flac|mid)/.test(acc)) return "audio-daw";
  if (primary === "3D" || /\.(glb|gltf|obj|blend)/.test(acc)) return "spatial-3d";
  if (primary === "DSN" || /\.(fig|sketch)/.test(acc)) return "glass-design";
  if (primary === "CLD" || /\.(yaml|yml|env)/.test(acc)) return "cloud-pipeline";
  if (primary === "DEV" || /\.(js|ts|py|html)/.test(acc)) return "code-workbench";
  if (primary === "VFX" || primary === "VID" || primary === "IMG") return "visual-layers";
  return "code-workbench";
}

function getFileLabelText(tool, taxonomy = []) {
  const raw = String(tool?.acceptedFiles || "").trim();
  if (raw) {
    return raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4).join(" · ");
  }
  const cats = (tool?.categories || []).map((c) => String(c).toUpperCase());
  const found = (taxonomy || []).find((t) => cats.includes(String(t.code).toUpperCase()));
  if (found?.accepts && found.accepts !== "*") {
    return found.accepts.split(",").slice(0, 4).join(" · ");
  }
  return "Any project file";
}

export function suggestToolPageConfig(tool = {}, taxonomy = []) {
  const name = String(tool.name || "Studio Tool").trim() || "Studio Tool";
  const cats = (Array.isArray(tool.categories) ? tool.categories : []).map((c) => String(c).toUpperCase()).filter(Boolean);
  const primaryCat = cats[0] || "GEN";
  const preset = detectPresetForTool(tool);
  const palette = CATEGORY_ACCENTS[primaryCat] || { accent: "#3b82f6", secondary: "#22d3ee" };
  const fileFormats = getFileLabelText(tool, taxonomy);
  const slug = String(tool.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  const baseDesc = String(tool.description || "").trim();

  const domainMap = {
    "media-converter": {
      headline: name,
      lede: baseDesc || "Convert images, audio and video locally in SP-Flow. Stage 2 adds a lazily loaded single-thread FFmpeg.wasm Worker for video and broader audio formats; output availability is detected at runtime. Media is not uploaded to SP-Flow servers or external conversion APIs.",
      ctaLabel: "Create Project",
      featuresHeading: "A media conversion pipeline that stays on your device.",
      featuresSub: "Image conversion and the FFmpeg-backed audio/video pipeline now run in local browser workers, while the next stage focuses on larger files, additional verified formats and local history.",
      features: [
        { icon: "palette", title: "Stage 1 · Active Core Converter", desc: "Convert images with a background Canvas Worker and browser-supported audio to 16-bit PCM WAV. Queue files from the project or device, then save and download results locally.", badge: "ACTIVE" },
        { icon: "waves", title: "Stage 2 · Video & Codec Expansion", desc: "Use a lazily loaded single-thread FFmpeg.wasm Worker for video conversion and broader audio codecs, with detected output formats, quality and resolution controls, sequential batch jobs and cancellation.", badge: "ACTIVE" },
        { icon: "layers", title: "Stage 3 · Advanced Conversion", desc: "Tune dedicated browser workers for larger video jobs, extend verified format coverage and add local conversion history.", badge: "STAGE 3" },
        { icon: "cloud", title: "No Conversion-Service Uploads", desc: "Media is processed locally in the browser by default. No per-file conversion API calls, server-side media jobs or Supabase media uploads are part of this design.", badge: "LOCAL ONLY" },
        { icon: "sliders", title: "Honest Format & Quality Controls", desc: "Only show output formats supported by the active browser engine. Preserve quality and metadata where the selected format and encoder allow it.", badge: "VERIFIED" },
        { icon: "export", title: "Batch Queue & Export", desc: "Queue multiple files, track each job, cancel supported tasks and download verified outputs without sending conversion work to the backend.", badge: "BATCH" }
      ],
      previewTitle: "One queue for image, audio and video formats.",
      previewSubtitle: "Illustrative Converter interface preview; active conversion jobs run in the project workspace and process media locally.",
      previewSessionTitle: "converter — local_media_queue",
      previewItems: ["Image · Canvas engine", "Audio · Web Audio + FFmpeg", "Video · FFmpeg.wasm Worker", "Export · local download"],
      workflowHeading: "Three development stages, one local-first workflow.",
      workflow: [
        { title: "Stage 1 · Convert locally", desc: "Add images or audio from the device or existing project files. Convert images to an output format supported by the browser, or decode supported audio into WAV, then save the result to local project storage or download it." },
        { title: "Stage 2 · Add video conversion", desc: "Load FFmpeg.wasm on demand in a single-thread browser Worker, detect the installed encoders, then convert video and supported audio formats with quality settings, a sequential batch queue and cancellation." },
        { title: "Stage 3 · Advanced Conversion", desc: "Optimize larger video jobs with dedicated browser workers, extend tested format coverage and add conversion history without requiring a media-processing server." },
        { title: "Choose, convert and download", desc: "Select a source file, choose an output format that the active engine actually supports, process it locally, verify the result and download it." }
      ],
      stats: [
        { value: "1", label: "Remaining delivery stage" },
        { value: "0", label: "Conversion API uploads" },
        { value: "Local", label: "Browser-first processing" },
        { value: "Batch", label: "Sequential local queue" }
      ],
    },
    "flow-assistant": {
      headline: name,
      lede: baseDesc || "A conversational AI workspace inside SP-Flow for research, coding, creative planning and project-aware help.",
      ctaLabel: "Have a chat",
      featuresHeading: "One assistant. Several ways to make progress.",
      featuresSub: "Use the controls and workspaces that match the task, while keeping project context and approval in your hands.",
      features: [
        { icon: "sparkles", title: "Adaptive response modes", desc: "Web, DeepThink, Flow State and Innovate help direct research, reasoning, priorities and creative exploration.", badge: "MODES" },
        { icon: "layers", title: "SP-Flow context", desc: "Work with in-app can include the current page, your projects and the tool catalogue in the conversation.", badge: "IN-APP" },
        { icon: "cloud", title: "Live research", desc: "Use Web mode for research requests and review findings in the separate research workspace.", badge: "WEB" },
        { icon: "terminal", title: "Code workspace", desc: "Request technical help and review generated code in a dedicated viewport.", badge: "CODE" },
        { icon: "export", title: "File and chat context", desc: "Attach supported files or connect up to five previous conversations for more context.", badge: "FILES" },
        { icon: "bolt", title: "Approved actions", desc: "Review a proposed sequence before approving supported actions inside SP-Flow.", badge: "CONTROL" }
      ],
      previewTitle: "Conversation, context and workspaces in one view.",
      previewSubtitle: "An illustrative view of the dedicated Flow chat, attached conversations, research and code areas.",
      previewSessionTitle: "flow — current session",
      previewItems: ["Flow · assistant response", "Web · source review", "In-app · project context", "Code · generated output"],
      workflowHeading: "A simple loop from question to next step.",
      workflow: [
        { title: "Connect your account", desc: "A saved Profile name or handle opens Member access. A signed-in member account enables full cloud AI and the live research and file-aware features." },
        { title: "Write a clear prompt", desc: "State your goal, constraints and what a useful result should look like. Add relevant files or previous chats if needed." },
        { title: "Set the working modes", desc: "Choose Web, Work with in-app, DeepThink, Flow State or Innovate according to the task." },
        { title: "Review the result", desc: "Read the answer, check research or code, and approve any proposed supported in-app actions before execution." }
      ],
      stats: [
        { value: "5", label: "Response controls" },
        { value: "5", label: "Connected chats maximum" },
        { value: "Web", label: "Research view" },
        { value: "Code", label: "Code view" }
      ]
    },
    "audio-daw": {
      headline: name,
      lede: baseDesc || `Layer tracks, shape levels and timing, and organize audio sessions inside ${name} — synced with your browser Room workspace.`,
      ctaLabel: tool.registryId === "sp-audio-remix" ? "Launch Studio" : "Open in Room",
      featuresHeading: `Built for ${name} audio sessions.`,
      featuresSub: "Import stems, organize takes, and export mixes without switching out of your workspace.",
      features: [
        { icon: "waves", title: "Stem & Track Organization", desc: `Drop ${fileFormats} assets directly into dedicated session rows for ${name}.`, badge: primaryCat },
        { icon: "sliders", title: "Level, Pitch & Timing Prep", desc: "Keep gain, tempo, and arrangement notes attached to each audio take.", badge: primaryCat },
        { icon: "clock", title: "Arrangement Flow", desc: "Transition smoothly between layered takes and sequential song sections.", badge: cats[1] || "MIX" },
        { icon: "layers", title: "Take & Stem Versioning", desc: "Compare dry captures alongside wet bounced stems cleanly per project.", badge: "TAKES" },
        { icon: "bolt", title: "Instant Audio Preview", desc: "Audition tracks, trims, and master bounces right inside your browser.", badge: "FAST" },
        { icon: "export", title: "Portable Audio Export", desc: "Save sessions offline in IndexedDB or bundle assets cleanly into folders.", badge: "EXPORT" },
      ],
      previewTitle: `Live waveform flow inside ${name}.`,
      previewSubtitle: "Preview multi-track timing, playhead sweep, and channel grouping before opening your session.",
      previewSessionTitle: `${slug} — audio_session_01`,
      previewItems: [`${name} — Lead`, "Stem 02 — Rhythm", "Stem 03 — Sub Bass", "Stem 04 — Master FX"],
      workflowHeading: `From audio import to finished ${name} mix in four steps.`,
      workflow: [
        { title: "Import sound assets", desc: `Select ${fileFormats} files from your device or existing Studio Room library.` },
        { title: "Shape track controls", desc: "Balance track levels, pan placement, and section offsets inside the project." },
        { title: "Arrange & audition", desc: "Organize takes chronologically or layered together cleanly." },
        { title: "Save & export", desc: "Store locally offline or package your final stems into a downloadable bundle." },
      ],
      stats: [
        { value: "Multi", label: "Tracks per session" },
        { value: primaryCat, label: "Audio-tuned pipeline" },
        { value: "Offline", label: "Cached in browser" },
        { value: "Clean", label: "Lossless folder bundle" },
      ],
    },
    "synth-keys": {
      headline: name,
      lede: baseDesc || `Play harmonic patches, arrange step patterns, and capture expressive sessions inside ${name}.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Designed for keys, patches, and ${name} performers.`,
      featuresSub: "Pair MIDI progressions, synth patch specs, and recorded takes inside one organized room.",
      features: [
        { icon: "waves", title: "Harmonic Scope & Voicing", desc: "Keep oscillator patches, chord progressions, and wet stems aligned per project.", badge: primaryCat },
        { icon: "bolt", title: "Step Pattern Storage", desc: `Archive ${fileFormats} clips beside live tempo and key signature notes.`, badge: "MIDI" },
        { icon: "layers", title: "Multi-Take Layering", desc: "Store lead, pad, and bass patches cleanly inside one unified workspace.", badge: cats[1] || primaryCat },
        { icon: "sliders", title: "Envelope & Filter Notes", desc: "Document cutoff sweeps, resonance curves, and LFO sync rates inline.", badge: "SYNTH" },
        { icon: "clock", title: "Phrase & Riff Vault", desc: "Keep rhythmic motifs and chord sketches ready to drag into full tracks.", badge: "LOOP" },
        { icon: "export", title: "Instant Recall", desc: "Open any motif or patch pack immediately with zero installation.", badge: "FAST" },
      ],
      previewTitle: `Keys, envelope curve & step sequence for ${name}.`,
      previewSubtitle: "Visualize patch dynamics and step timing before jumping into your Room workspace.",
      previewSessionTitle: `${slug} — synth_session`,
      previewItems: ["Keys — Main Patch", "Harmonic — LFO Sweep", "Steps — 16 Beat Grid", "Bus — Stereo Width"],
      workflowHeading: `Four moves from sketch to saved ${name} session.`,
      workflow: [
        { title: "Drop MIDI & key stems", desc: `Attach ${fileFormats} recordings or pattern files into a new project.` },
        { title: "Tag patch settings", desc: "Note scale, BPM, cutoff curves, and instrument voicings in the brief." },
        { title: "Combine companion tools", desc: "Connect Audio Remix Studio or VFX tools whenever ready." },
        { title: "Export sound kit", desc: "Bundle MIDI and stems neatly for studio recall anywhere." },
      ],
      stats: [
        { value: "MIDI", label: "Sequence & chord sync" },
        { value: "16-Step", label: "Pattern grid rhythm" },
        { value: primaryCat, label: "Dedicated preset lane" },
        { value: "ZIP", label: "Portable patch archive" },
      ],
    },
    "spatial-3d": {
      headline: name,
      lede: baseDesc || `Stage 3D geometry, materials, and lighting passes inside ${name} with seamless Room container management.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Spatial precision inside ${name}.`,
      featuresSub: "Keep meshes, shader textures, and scene renders cleanly bound inside one project.",
      features: [
        { icon: "cube", title: "3D Scene Containers", desc: `Store ${fileFormats} models alongside camera angles and scale specs.`, badge: primaryCat },
        { icon: "palette", title: "Texture & Material Linking", desc: "Keep albedo, normal, roughness, and environment maps in one folder.", badge: "PBR" },
        { icon: "sparkles", title: "Lookdev & Render Passes", desc: "Track lighting setups, shader versions, and compositor frames.", badge: cats[1] || "VFX" },
        { icon: "layers", title: "LOD & Variant Trees", desc: "Organize hero meshes, collision hulls, and baked texture sets together.", badge: "MESH" },
        { icon: "bolt", title: "Inline Turntable Checks", desc: "Preview rendered stills and motion clips directly in the project inspector.", badge: "VIEW" },
        { icon: "export", title: "Folder-Safe Export", desc: "Download scenes with folder structures intact to disk or ZIP.", badge: "EXPORT" },
      ],
      previewTitle: `3D viewport lattice, axes & shader orbs in ${name}.`,
      previewSubtitle: "Preview spatial wireframe alignment, material spheres, and pass framing right here.",
      previewSessionTitle: `${slug} — scene_stage_01`,
      previewItems: ["Geometry — Active Mesh", "Shader — Surface PBR", "Gizmo — XYZ World", "Render — Final Pass"],
      workflowHeading: `Stage and ship 3D work in ${name} in four steps.`,
      workflow: [
        { title: "Import 3D meshes", desc: `Upload ${fileFormats} scene assets straight into your Room container.` },
        { title: "Bind texture maps", desc: "Attach PBR images and HDRI environments beside your mesh files." },
        { title: "Annotate scene notes", desc: "Save polycount targets, rig checks, and camera notes inline." },
        { title: "Package scene folder", desc: "Export cleanly as a structured project folder for your pipeline." },
      ],
      stats: [
        { value: "3D", label: "Spatial mesh containers" },
        { value: "PBR", label: "Texture map pairing" },
        { value: "XYZ", label: "Axis & scale framing" },
        { value: "Offline", label: "Local asset caching" },
      ],
    },
    "physics-sim": {
      headline: name,
      lede: baseDesc || `Model dynamic forces, run structured trials, and organize simulation datasets cleanly inside ${name}.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Interactive simulation workflows for ${name}.`,
      featuresSub: "Bring solver configs, telemetry logs, and spatial colliders together inside one clean room.",
      features: [
        { icon: "atom", title: "Parameter & Force Logs", desc: `Store ${fileFormats} datasets and initial conditions with zero friction.`, badge: primaryCat },
        { icon: "terminal", title: "Solver Config Tracking", desc: "Keep integration scripts, constants, and trial comparisons clearly labeled.", badge: "SIM" },
        { icon: "cube", title: "Collider Geometry", desc: "Attach 3D bounds or boundary specs right alongside numerical CSV runs.", badge: cats[1] || "3D" },
        { icon: "sliders", title: "Step & Seed Controls", desc: "Track fixed timesteps, damping ratios, and deterministic random seeds.", badge: "SEED" },
        { icon: "layers", title: "Multi-Run Benchmarks", desc: "Compare energy, velocity, and drift tables across simulation iterations.", badge: "DATA" },
        { icon: "export", title: "Archive Reproducible Runs", desc: "Save entire experiment trials offline or export to disk anytime.", badge: "ZIP" },
      ],
      previewTitle: `Kinetic trajectories & particle field for ${name}.`,
      previewSubtitle: "A visual illustration of orbital harmonics, velocity vectors, and real-time trial parameters.",
      previewSessionTitle: `${slug} — trial_run_01`,
      previewItems: ["Vector — Force Field", "Curve — Harmonic Wave", "Step — Solver Tick", "Log — CSV Output"],
      workflowHeading: `Run and record simulations with ${name} in four steps.`,
      workflow: [
        { title: "Load boundary files", desc: `Stage ${fileFormats} configs, solver scripts, and meshes in Room.` },
        { title: "Log parameter constants", desc: "Document step size, gravity, or initial seed values inside project notes." },
        { title: "Review dataset outputs", desc: "Inspect JSON, CSV, or code files directly with the built-in viewer." },
        { title: "Download trial bundle", desc: "Export scripts and outputs cleanly together as a project ZIP." },
      ],
      stats: [
        { value: "60 Hz", label: "Fixed-step telemetry" },
        { value: primaryCat, label: "Structured lab preset" },
        { value: "CSV/JSON", label: "Inline data preview" },
        { value: "ZIP", label: "Reproducible export" },
      ],
    },
    "visual-layers": {
      headline: name,
      lede: baseDesc || `Composite visual layers, color treatments, and motion renders cleanly inside ${name}.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Layered visual production in ${name}.`,
      featuresSub: "Keep plates, masks, retouched exports, and motion cuts aligned inside one unified room.",
      features: [
        { icon: "layers", title: "Unified Layer & Plate Hub", desc: `Organize ${fileFormats} deliverables together inside one visual project.`, badge: primaryCat },
        { icon: "sparkles", title: "Effects & Color Previews", desc: "Compare graded renders, masks, and adjustment specs cleanly side-by-side.", badge: cats[1] || "VFX" },
        { icon: "palette", title: "Asset-Safe Organization", desc: "Inline image and video previewing lets you check every asset in-browser.", badge: "PREVIEW" },
        { icon: "sliders", title: "LUT & Grade Notes", desc: "Track exposure shifts, film grain settings, and aspect crop specs.", badge: "COLOR" },
        { icon: "clock", title: "Shot & Cut Versioning", desc: "Keep work-in-progress comps paired with approved master frames.", badge: "VFX" },
        { icon: "export", title: "Instant Delivery Kits", desc: "Bundle high-resolution plates and source files directly to disk.", badge: "EXPORT" },
      ],
      previewTitle: `Compositor stack & timeline sweep for ${name}.`,
      previewSubtitle: "Preview blended layers, shader masks, and grade passes layered cleanly inside the room.",
      previewSessionTitle: `${slug} — composite_v1`,
      previewItems: ["Layer 01 — Color Pass", "Layer 02 — FX Glow", "Layer 03 — Alpha Matte", "Layer 04 — Final Cut"],
      workflowHeading: `Composite and ship visual assets with ${name} in four moves.`,
      workflow: [
        { title: "Import media & plates", desc: `Drop ${fileFormats} clips, stills, and project files into Room.` },
        { title: "Organize visual passes", desc: "Separate raw footage, masks, and final graded shots clearly." },
        { title: "Preview inline in browser", desc: "Inspect images, SVGs, and video clips instantly without external players." },
        { title: "Export visual pack", desc: "Save cleanly to a local folder or shareable archive." },
      ],
      stats: [
        { value: "Multi", label: "Visual & FX layer staging" },
        { value: primaryCat, label: "Color & motion workflow" },
        { value: "Inline", label: "Media & plate preview" },
        { value: "Ready", label: "Instant Room launch" },
      ],
    },
    "glass-design": {
      headline: name,
      lede: baseDesc || `Craft refined interfaces, vector icons, and adaptive Light/Dark visual systems inside ${name}.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Clean design systems powered by ${name}.`,
      featuresSub: "Gather UI frames, glass surface tokens, and crisp vector specs inside one workspace.",
      features: [
        { icon: "palette", title: "Light & Dark Design Tokens", desc: "Manage color harmonies, glass opacities, and typography pairings cleanly.", badge: primaryCat },
        { icon: "layers", title: "Component & Spec Vault", desc: `Keep ${fileFormats} screens and SVG icon kits ready for developer handoff.`, badge: "SPEC" },
        { icon: "sparkles", title: "Depth & Elevation Previews", desc: "Organize frosted glass surfaces, blur levels, and responsive card frames.", badge: "GLASS" },
        { icon: "sliders", title: "Breakpoint & Spacing Scales", desc: "Track mobile, tablet, and desktop layout rules in structured notes.", badge: "GRID" },
        { icon: "bolt", title: "SVG Sprite Inspection", desc: "Preview exported vector graphics and UI frames directly in-browser.", badge: "SVG" },
        { icon: "export", title: "Dev-Ready Asset Drops", desc: "Export clean folders of SVGs, PNGs, and CSS tokens together.", badge: "HANDOFF" },
      ],
      previewTitle: `Translucent canvas & elevation tokens for ${name}.`,
      previewSubtitle: "See how glass depth planes, borders, and theme tokens stack together smoothly.",
      previewSessionTitle: `${slug} — design_tokens.fig`,
      previewItems: ["Card 01 — Frost Surface", "Card 02 — Specular Border", "Token — Radius 24px", "Theme — Light & Dark"],
      workflowHeading: `Design and package UI kits in ${name} in four steps.`,
      workflow: [
        { title: "Upload UI screens & icons", desc: `Add ${fileFormats} design files and assets into your Room project.` },
        { title: "Document visual tokens", desc: "Record spacing rules, font scales, and light/dark accent colors in notes." },
        { title: "Inspect exported vectors", desc: "Preview crisp SVG icons and UI mockups directly inside the browser." },
        { title: "Export UI handoff bundle", desc: "Download a structured design package ready for frontend implementation." },
      ],
      stats: [
        { value: "Adaptive", label: "Light & Dark token prep" },
        { value: "Vector", label: "Crisp SVG asset checks" },
        { value: primaryCat, label: "UI system workflow" },
        { value: "100%", label: "Browser-local storage" },
      ],
    },
    "cloud-pipeline": {
      headline: name,
      lede: baseDesc || `Coordinate cloud configs, storage policies, and static/serverless release bundles inside ${name}.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Streamlined cloud operations for ${name}.`,
      featuresSub: "Keep manifests, bucket setups, and edge caching plans organized in one deploy hub.",
      features: [
        { icon: "cloud", title: "Infra & Manifest Staging", desc: `Store ${fileFormats} templates cleanly before rolling out updates.`, badge: primaryCat },
        { icon: "bolt", title: "Edge & Cache Alignment", desc: "Coordinate service-worker precaching, CDN headers, and subpath routing.", badge: "CACHE" },
        { icon: "terminal", title: "Structured Release Notes", desc: "Track environment keys, storage rules, and verification checks inline.", badge: cats[1] || "OPS" },
        { icon: "layers", title: "Bucket & Asset Policies", desc: "Keep CORS configs, storage paths, and public URL patterns organized.", badge: "STORE" },
        { icon: "clock", title: "Rollback & Audit History", desc: "Preserve baseline configs beside staged deployment manifests.", badge: "SAFE" },
        { icon: "export", title: "Portable Release Bundles", desc: "Export verified config packages directly to disk anytime.", badge: "ZIP" },
      ],
      previewTitle: `Pipeline stages & edge distribution for ${name}.`,
      previewSubtitle: "Visual telemetry showing build packaging, edge cache sync, and cloud storage readiness.",
      previewSessionTitle: `${slug} — deploy_pipeline.yml`,
      previewItems: ["Stage 01 — Build Check", "Stage 02 — Edge Cache", "Stage 03 — Cloud Storage", "Stage 04 — Production Live"],
      workflowHeading: `Prepare cloud rollouts with ${name} in four steps.`,
      workflow: [
        { title: "Stage manifests & scripts", desc: `Import ${fileFormats} deployment specs into your Cloud Room.` },
        { title: "Validate route paths", desc: "Check relative paths and environment checklists in the project notes." },
        { title: "Pair code or UI artifacts", desc: "Attach frontend builds or backend configs inside the same container." },
        { title: "Export deploy package", desc: "Save verified configs cleanly for push to GitHub or Supabase." },
      ],
      stats: [
        { value: "Cloud", label: "Manifest & bucket prep" },
        { value: "Edge", label: "Cache & route validation" },
        { value: primaryCat, label: "Deployment workflow" },
        { value: "Safe", label: "Local config backup" },
      ],
    },
    "code-workbench": {
      headline: name,
      lede: baseDesc || `Organize source modules, inspect code inline, and ship clean scripts inside ${name}.`,
      ctaLabel: "Open in Room",
      featuresHeading: `Developer speed built into ${name}.`,
      featuresSub: "Zero setup friction — drop source scripts, inspect formatting inline, and bundle modules cleanly.",
      features: [
        { icon: "terminal", title: "Inline Code Viewer", desc: `Preview ${fileFormats} files straight inside your workspace without extra tabs.`, badge: primaryCat },
        { icon: "layers", title: "Directory Tree Integrity", desc: "Preserve nested folder paths cleanly across local IndexedDB storage and ZIP export.", badge: "TREE" },
        { icon: "bolt", title: "Cross-Tool Integration", desc: "Pair code utilities directly alongside 3D, audio, or cloud deployment rooms.", badge: cats[1] || "MOD" },
        { icon: "sliders", title: "Config & Env Templates", desc: "Keep sample manifests, test scripts, and package specs cleanly paired.", badge: "CFG" },
        { icon: "clock", title: "Offline Snapshot Safety", desc: "Work through edits locally in IndexedDB with zero network dependency.", badge: "LOCAL" },
        { icon: "export", title: "Instant Module Packaging", desc: "Export clean code folders to disk or archive as .zip bundles.", badge: "ZIP" },
      ],
      previewTitle: `Module editor & automated verification inside ${name}.`,
      previewSubtitle: "An illustrative view of source structure, syntax clarity, and test status flow.",
      previewSessionTitle: `${slug} — workspace_main`,
      previewItems: ["module/index.js — active", "module/helpers.js — pure", "tests/unit.test.mjs — pass", "build/archive.zip — ready"],
      workflowHeading: `Build and bundle code in ${name} in four steps.`,
      workflow: [
        { title: "Attach code files", desc: `Drop ${fileFormats} source files or complete folders into a Room project.` },
        { title: "Inspect scripts inline", desc: "Open any source module directly in the built-in readable viewer." },
        { title: "Document setup & tests", desc: "Keep architecture notes and test commands stored alongside the files." },
        { title: "Save folder to disk", desc: "Write clean project folders locally or download as a ZIP archive." },
      ],
      stats: [
        { value: "Inline", label: "Instant source preview" },
        { value: primaryCat, label: "Modular script flow" },
        { value: "Tree", label: "Preserved folder paths" },
        { value: "Offline", label: "Zero latency access" },
      ],
    },
  };

  domainMap["bench-press"] = {
    ...domainMap["media-converter"],
    headline: name,
    lede: baseDesc || "Enhance and convert supported photos, video and audio locally in a project-based media desk.",
    featuresHeading: "A full media desk, from first preview to final export.",
    featuresSub: "Bench Press keeps originals safe, exposes detected encoders and offers quality-based re-encoding, AI photo restoration and drag-and-drop playback.",
    features: [
      { icon: "image", title: "AI Photo Upscaling", desc: "Run Real-ESRGAN ONNX locally for 2× or 4× output. AI estimates details and may alter texture; the source remains unchanged.", badge: "AI IMAGE" },
      { icon: "film", title: "Video Enhancement", desc: "Use Lanczos scaling and sharpening for video enlargement, or resize down for smaller exports. AI video frame synthesis is not included in this browser build.", badge: "VIDEO" },
      { icon: "sliders", title: "Compression Profiles", desc: "Re-encode in the same format or another detected output with balanced, compact and fast quality/speed trade-offs.", badge: "ENCODE" },
      { icon: "play", title: "Drag-and-Drop Media Desk", desc: "Drop images, audio and video files into the player. Unsupported browser codecs can be transcoded locally when FFmpeg supports the source.", badge: "PLAYER" },
      { icon: "rotate-ccw", title: "Originals Stay Recoverable", desc: "The source stays byte-for-byte untouched as a separate project file. Lossy compression itself cannot be reversed.", badge: "RESTORE" },
      { icon: "layers", title: "Queue & Verified Export", desc: "Process assets sequentially, follow progress, cancel supported tasks and verify the output container before saving it to the project.", badge: "LOCAL" }
    ],
    previewTitle: "A drop-ready player and processing queue in one workspace.",
    previewSubtitle: "The showcase is illustrative; actual output formats depend on the detected browser and FFmpeg codec support.",
    previewSessionTitle: "bench-press — media_desk",
    previewItems: ["Image · AI 2× / 4×", "Video · Lanczos + sharpen", "Compression · balanced / compact / fast", "Player · drag, drop + codec fallback"],
    workflowHeading: "Four steps from source to recoverable output.",
    workflow: [
      { title: "Drop or import source media", desc: "Drag a file onto the player, import from the device or select a project file. Originals remain separate." },
      { title: "Preview and configure", desc: "Choose photo AI or resampling, video scaling, compression profile, quality and target format." },
      { title: "Process and validate locally", desc: "Use the image WebAssembly codecs or load FFmpeg for detected audio/video encoders. Verify the result before saving." },
      { title: "Compare, export or restore", desc: "Review output size and dimensions, save the result, or download the untouched original." }
    ],
    stats: [
      { value: "2× / 4×", label: "AI photo upscaling" },
      { value: "3", label: "Encode speed profiles" },
      { value: "Local", label: "Media processing" },
      { value: "Original", label: "Source file retained" }
    ]
  };
  const chosen = domainMap[preset] || domainMap["code-workbench"];
  return {
    layout: preset === "flow-assistant" ? "visual-first" : "standard",
    previewPreset: preset,
    heroStripType: PRESET_TO_STRIP[preset] || "waveform",
    accentColor: palette.accent,
    secondaryColor: palette.secondary,
    eyebrow: preset === "flow-assistant" ? "Meet your AI workspace" : "What's inside",
    headline: chosen.headline,
    lede: chosen.lede,
    ctaLabel: chosen.ctaLabel,
    metaBadges: preset === "flow-assistant"
      ? ["AI inside SP-Flow", "Web research · Code · Planning", "Files + up to 5 connected chats"]
      : preset === "media-converter"
        ? ["Browser-first processing", "No conversion API uploads", "Three-stage rollout"]
        : preset === "bench-press"
          ? ["Photo · Video · Audio", "Local enhancement + playback", "Originals kept"]
      : [
          "Ready in your browser",
          `${cats.join(" · ") || "Studio"} workspace`,
          fileFormats,
        ],
    sections: {
      heroStrip: true,
      features: true,
      preview: true,
      workflow: true,
      stats: true,
      finalCta: true,
    },
    featuresHeading: chosen.featuresHeading,
    featuresSub: chosen.featuresSub,
    features: chosen.features,
    previewEyebrow: preset === "flow-assistant" ? "Inside Flow" : (preset === "media-converter" || preset === "bench-press") ? "Inside Bench Press" : "Inside the tool",
    previewTitle: chosen.previewTitle,
    previewSubtitle: chosen.previewSubtitle,
    previewSessionTitle: chosen.previewSessionTitle,
    previewItems: chosen.previewItems,
    workflowHeading: chosen.workflowHeading,
    workflow: chosen.workflow,
    stats: chosen.stats,
    finalTitle: preset === "flow-assistant" ? "Have a chat with Flow." : (preset === "media-converter" || preset === "bench-press") ? "Put your media through Bench Press." : `Ready to open ${name}?`,
    finalSubtitle: preset === "flow-assistant"
      ? "Bring a question, a half-formed idea or a real project task. Flow gives you one place to think, research and build."
      : (preset === "media-converter" || preset === "bench-press")
        ? "Create a project to preview, enhance, compress and export supported media locally while keeping the untouched original available."
        : `Launch ${name} inside your workspace, stage your files, and keep everything organized.`,
  };
}

export function normalizeToolPageConfig(tool = {}, taxonomy = []) {
  const builtin = DEFAULT_TOOL_SHOWCASE_BY_ID[tool.id];
  const base = builtin
    ? { ...suggestToolPageConfig(tool, taxonomy), ...builtin }
    : suggestToolPageConfig(tool, taxonomy);

  const raw = tool?.pageConfig && typeof tool.pageConfig === "object" ? tool.pageConfig : {};
  const validLayouts = new Set(LAYOUT_VARIANTS.map((l) => l.id));
  const validPresets = new Set(PREVIEW_PRESETS.map((p) => p.id));

  const previewPreset = validPresets.has(raw.previewPreset) ? raw.previewPreset : base.previewPreset;
  const heroStripType = ["waveform", "spectrum", "telemetry", "mesh", "nodes"].includes(raw.heroStripType)
    ? raw.heroStripType
    : (PRESET_TO_STRIP[previewPreset] || base.heroStripType);

  const rawSections = raw.sections && typeof raw.sections === "object" ? raw.sections : {};
  const sections = {
    heroStrip: rawSections.heroStrip ?? base.sections.heroStrip,
    features: rawSections.features ?? base.sections.features,
    preview: rawSections.preview ?? base.sections.preview,
    workflow: rawSections.workflow ?? base.sections.workflow,
    stats: rawSections.stats ?? base.sections.stats,
    finalCta: rawSections.finalCta ?? base.sections.finalCta,
  };

  const features = Array.isArray(raw.features) && raw.features.length
    ? raw.features.slice(0, 8).map((f, idx) => ({
        icon: FEATURE_ICON_KEYS.includes(f?.icon) ? f.icon : FEATURE_ICON_KEYS[idx % FEATURE_ICON_KEYS.length],
        title: String(f?.title || `Feature ${idx + 1}`).slice(0, 90),
        desc: String(f?.desc || "").slice(0, 260),
        badge: String(f?.badge || tool.categories?.[0] || "PRO").toUpperCase().slice(0, 8),
      }))
    : base.features.map((f) => ({ ...f }));

  const workflow = Array.isArray(raw.workflow) && raw.workflow.length
    ? raw.workflow.slice(0, 6).map((w, idx) => ({
        title: String(w?.title || `Step ${idx + 1}`).slice(0, 80),
        desc: String(w?.desc || "").slice(0, 240),
      }))
    : base.workflow.map((w) => ({ ...w }));

  const stats = Array.isArray(raw.stats) && raw.stats.length
    ? raw.stats.slice(0, 4).map((s, idx) => ({
        value: String(s?.value || `${idx + 1}`).slice(0, 20),
        label: String(s?.label || "Metric").slice(0, 60),
      }))
    : base.stats.map((s) => ({ ...s }));

  const previewItems = Array.isArray(raw.previewItems) && raw.previewItems.length
    ? raw.previewItems.slice(0, 4).map((x) => String(x).slice(0, 48))
    : [...base.previewItems];

  const metaBadges = Array.isArray(raw.metaBadges) && raw.metaBadges.length
    ? raw.metaBadges.slice(0, 4).map((x) => String(x).slice(0, 48))
    : [...base.metaBadges];

  return {
    layout: validLayouts.has(raw.layout) ? raw.layout : base.layout,
    previewPreset,
    heroStripType,
    accentColor: /^#[0-9a-f]{3,8}$/i.test(String(raw.accentColor || "")) ? raw.accentColor : base.accentColor,
    secondaryColor: /^#[0-9a-f]{3,8}$/i.test(String(raw.secondaryColor || "")) ? raw.secondaryColor : base.secondaryColor,
    eyebrow: String(raw.eyebrow || base.eyebrow).slice(0, 48),
    headline: String(raw.headline || tool.name || base.headline).slice(0, 90),
    lede: String(raw.lede || base.lede).slice(0, 360),
    ctaLabel: String(raw.ctaLabel || base.ctaLabel).slice(0, 40),
    metaBadges,
    sections,
    featuresHeading: String(raw.featuresHeading || base.featuresHeading).slice(0, 120),
    featuresSub: String(raw.featuresSub || base.featuresSub).slice(0, 240),
    features,
    previewEyebrow: String(raw.previewEyebrow || base.previewEyebrow).slice(0, 48),
    previewTitle: String(raw.previewTitle || base.previewTitle).slice(0, 120),
    previewSubtitle: String(raw.previewSubtitle || base.previewSubtitle).slice(0, 240),
    previewSessionTitle: String(raw.previewSessionTitle || base.previewSessionTitle).slice(0, 72),
    previewItems,
    workflowHeading: String(raw.workflowHeading || base.workflowHeading).slice(0, 120),
    workflow,
    stats,
    finalTitle: String(raw.finalTitle || base.finalTitle).slice(0, 100),
    finalSubtitle: String(raw.finalSubtitle || base.finalSubtitle).slice(0, 220),
  };
}

export function resolveToolLaunchTarget(tool = {}, { projectId = "" } = {}) {
  const link = String(tool?.pageLink || "").trim();
  const pid = String(projectId || "").trim();
  if (tool?.registryId === "sp-audio-remix") {
    if (pid) {
      return { mode: "route", route: "audio-studio", params: { project: pid } };
    }
    return {
      mode: "route",
      route: "room/create",
      params: { tool: tool.id || "sp-audio-remix", redirect: "audio-studio", reason: "project-required" },
    };
  }
  if (/^https?:\/\//i.test(link)) {
    return { mode: "external", url: link };
  }
  if (/^#[\w/-]+(?:\?.*)?$/.test(link)) {
    const clean = link.slice(1);
    const [route, qs = ""] = clean.split("?");
    if (route && route !== "tool") {
      const parsed = qs ? Object.fromEntries(new URLSearchParams(qs).entries()) : {};
      if (route === "room/create") {
        if (pid) {
          return { mode: "route", route: "room/workspace", params: { project: pid } };
        }
        return { mode: "route", route: "room/create", params: { ...parsed, ...(tool?.id && !parsed.tool ? { tool: tool.id } : {}) } };
      }
      if (isProjectRequiredRoute(route) && !parsed.project && !pid) {
        return {
          mode: "route",
          route: "room/create",
          params: { ...(tool?.id ? { tool: tool.id } : {}), redirect: route, reason: "project-required" },
        };
      }
      return {
        mode: "route",
        route,
        params: pid && !parsed.project ? { ...parsed, project: pid } : parsed,
      };
    }
  }
  if (pid) {
    return { mode: "route", route: "room/workspace", params: { project: pid } };
  }
  return { mode: "route", route: "room/create", params: tool?.id ? { tool: tool.id } : {} };
}
