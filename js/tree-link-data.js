// js/tree-link-data.js — Pure taxonomy, curated free-resource catalog, CRUD helpers, and 3D neural layout math.

export const TREE_LINK_CATEGORIES = [
  {
    id: "ai",
    label: "AI",
    color: "#00f0ff",
    secondary: "#6366f1",
    icon: "fa-solid fa-microchip",
    tagline: "Free chat models, image studios, voice synthesis & coding copilots",
    defaultSubcategories: ["Chat & Reasoning", "Image & Creative", "Audio & Voice", "Coding & Agents"],
  },
  {
    id: "dev-tools",
    label: "Dev Tools",
    color: "#00ff9d",
    secondary: "#06b6d4",
    icon: "fa-solid fa-code",
    tagline: "Instant sandboxes, CSS generators, API testers & developer docs",
    defaultSubcategories: ["Playgrounds", "CSS & UI Kits", "APIs & Testing", "Docs & Utilities"],
  },
  {
    id: "editing",
    label: "Editing",
    color: "#c084fc",
    secondary: "#f43f5e",
    icon: "fa-solid fa-wand-magic-sparkles",
    tagline: "Browser photo editors, vector UI suites, video cutters & 3D assets",
    defaultSubcategories: ["Photo & Design", "Video & Motion", "Audio & Stems", "3D & Textures"],
  },
  {
    id: "games",
    label: "Games",
    color: "#ff3366",
    secondary: "#fb923c",
    icon: "fa-solid fa-gamepad",
    tagline: "Instant zero-install web arcades, strategy, multiplayer & indie gems",
    defaultSubcategories: ["Browser Arcade", "Strategy & Puzzle", "Party & Multiplayer", "Indie & Retro"],
  },
  {
    id: "entertainment",
    label: "Entertainment",
    color: "#fbbf24",
    secondary: "#a855f7",
    icon: "fa-solid fa-clapperboard",
    tagline: "Legal free movies, curated music archives, global radio & documentaries",
    defaultSubcategories: ["Movies", "Music", "Live Radio & Audio", "Documentaries & Shorts"],
  },
];

export const TREE_LINK_ICON_PRESETS = [
  { label: "Link", icon: "fa-solid fa-link" },
  { label: "AI Brain", icon: "fa-solid fa-microchip" },
  { label: "Sparkles", icon: "fa-solid fa-wand-magic-sparkles" },
  { label: "Code", icon: "fa-solid fa-code" },
  { label: "Terminal", icon: "fa-solid fa-terminal" },
  { label: "Palette", icon: "fa-solid fa-palette" },
  { label: "Layers", icon: "fa-solid fa-layer-group" },
  { label: "Cube / 3D", icon: "fa-solid fa-cube" },
  { label: "Gamepad", icon: "fa-solid fa-gamepad" },
  { label: "Chess", icon: "fa-solid fa-chess-knight" },
  { label: "Movies / CineJoy", icon: "fa-solid fa-film" },
  { label: "Music", icon: "fa-solid fa-music" },
  { label: "Radio", icon: "fa-solid fa-tower-broadcast" },
  { label: "Book / Docs", icon: "fa-solid fa-book-open" },
];

export const DEFAULT_TREE_LINKS = [
  // AI — Chat & Reasoning
  {
    id: "tl-huggingchat",
    title: "HuggingChat",
    url: "https://huggingface.co/chat/",
    category: "ai",
    subcategory: "Chat & Reasoning",
    icon: "fa-solid fa-comments",
    freeNote: "100% Free",
    shortDesc: "Open-weights AI chat with web search & model switching.",
    description: "Run leading open-weights models like Llama, Qwen, and Mistral directly in your browser with optional web search and zero subscription required.",
  },
  {
    id: "tl-duck-ai",
    title: "Duck.ai",
    url: "https://duck.ai",
    category: "ai",
    subcategory: "Chat & Reasoning",
    icon: "fa-solid fa-shield-halved",
    freeNote: "Free & Private",
    shortDesc: "Anonymous multi-model AI chat without an account.",
    description: "DuckDuckGo's privacy-first portal for testing multiple AI assistants anonymously right in the browser with no sign-up barrier.",
  },
  {
    id: "tl-google-aistudio",
    title: "Google AI Studio",
    url: "https://aistudio.google.com",
    category: "ai",
    subcategory: "Chat & Reasoning",
    icon: "fa-solid fa-microchip",
    freeNote: "Free Tier",
    shortDesc: "Prompt, test & prototype multimodal Gemini workflows.",
    description: "Full interactive workbench for long-context prompting, multimodal file understanding, structured outputs, and rapid API prototyping.",
  },
  // AI — Image & Creative
  {
    id: "tl-ideogram",
    title: "Ideogram",
    url: "https://ideogram.ai",
    category: "ai",
    subcategory: "Image & Creative",
    icon: "fa-solid fa-image",
    freeNote: "Free Daily Credits",
    shortDesc: "AI artwork & typography generation with sharp lettering.",
    description: "Create posters, graphic art, and clean embedded typography concepts in the browser using generous weekly free generation credits.",
  },
  {
    id: "tl-playground-ai",
    title: "Playground",
    url: "https://playground.com",
    category: "ai",
    subcategory: "Image & Creative",
    icon: "fa-solid fa-palette",
    freeNote: "Free Tier",
    shortDesc: "Graphic templates, stickers, logos & social visuals.",
    description: "Design-guided image generation platform built for remixable graphics, apparel concepts, logos, and quick marketing assets.",
  },
  // AI — Audio & Voice
  {
    id: "tl-suno",
    title: "Suno",
    url: "https://suno.com",
    category: "ai",
    subcategory: "Audio & Voice",
    icon: "fa-solid fa-music",
    freeNote: "Free Daily Credits",
    shortDesc: "Generate full songs, instrumentals & vocal demos.",
    description: "Turn lyrics or mood prompts into full-length musical arrangements and stems directly in the web player with daily free credits.",
  },
  {
    id: "tl-elevenlabs",
    title: "ElevenLabs",
    url: "https://elevenlabs.io",
    category: "ai",
    subcategory: "Audio & Voice",
    icon: "fa-solid fa-microphone-lines",
    freeNote: "Free Monthly Quota",
    shortDesc: "Natural voice synthesis, sound effects & dubbing.",
    description: "Studio-grade text-to-speech, custom voiceovers, and sound effects generator with a free monthly character allowance.",
  },
  // AI — Coding & Agents
  {
    id: "tl-bolt-new",
    title: "Bolt.new",
    url: "https://bolt.new",
    category: "ai",
    subcategory: "Coding & Agents",
    icon: "fa-solid fa-bolt",
    freeNote: "Free Starter Tokens",
    shortDesc: "Prompt-to-full-stack web apps inside WebContainers.",
    description: "Boot Node.js environments in-browser to scaffold, run, edit, and preview React, Vite, and Express apps live.",
  },
  {
    id: "tl-v0",
    title: "v0 by Vercel",
    url: "https://v0.dev",
    category: "ai",
    subcategory: "Coding & Agents",
    icon: "fa-solid fa-wand-magic-sparkles",
    freeNote: "Free Tier",
    shortDesc: "Generate & preview interactive UI components live.",
    description: "Describe layouts or upload UI references to iterate on responsive React and Tailwind components with instant live rendering.",
  },
  {
    id: "tl-krea-ai",
    title: "Krea AI",
    url: "https://www.krea.ai",
    category: "ai",
    subcategory: "Image & Creative",
    icon: "fa-solid fa-paintbrush",
    freeNote: "Free Daily Generations",
    shortDesc: "Real-time AI canvas, generation, upscale & video.",
    description: "Paint shapes on a live canvas to watch photorealistic scenes render in real time with high-res enhancement and prompt blending.",
  },
  {
    id: "tl-phind",
    title: "Phind",
    url: "https://www.phind.com",
    category: "ai",
    subcategory: "Chat & Reasoning",
    icon: "fa-solid fa-code-compare",
    freeNote: "Free Web Search",
    shortDesc: "AI search engine optimized for developers & technical debugging.",
    description: "Fast answer engine grounded in live technical documentation, GitHub issues, and code snippets with zero paywall on instant search.",
  },
  {
    id: "tl-perplexity",
    title: "Perplexity Free",
    url: "https://www.perplexity.ai",
    category: "ai",
    subcategory: "Chat & Reasoning",
    icon: "fa-solid fa-magnifying-glass-chart",
    freeNote: "Free Tier",
    shortDesc: "Source-grounded research assistant with direct citations.",
    description: "Ask open questions and receive synthesis summaries with clickable numbered sources, follow-up threads, and web exploration.",
  },
  {
    id: "tl-glif",
    title: "Glif",
    url: "https://glif.app",
    category: "ai",
    subcategory: "Coding & Agents",
    icon: "fa-solid fa-cubes-stacked",
    freeNote: "100% Free Community",
    shortDesc: "Visual node workflows, generative micro-apps & AI tools.",
    description: "Chain multimodal models, text transforms, and image generators into shareable one-click browser apps built by the community.",
  },
  {
    id: "tl-replicate",
    title: "Replicate Demos",
    url: "https://replicate.com/explore",
    category: "ai",
    subcategory: "Image & Creative",
    icon: "fa-solid fa-flask",
    freeNote: "Free Web Demos",
    shortDesc: "Run open-source machine learning models in your browser.",
    description: "Interactive playground to test cutting-edge diffusion, background removal, voice synthesis, and vision models with zero setup.",
  },

  // DEV TOOLS — Playgrounds
  {
    id: "tl-codepen",
    title: "CodePen",
    url: "https://codepen.io",
    category: "dev-tools",
    subcategory: "Playgrounds",
    icon: "fa-brands fa-codepen",
    freeNote: "Free Forever",
    shortDesc: "Front-end HTML, CSS & JS sandbox with millions of demos.",
    description: "The classic social coding playground for prototyping CSS animations, canvas shaders, SVG effects, and interactive front-end experiments.",
  },
  {
    id: "tl-stackblitz",
    title: "StackBlitz",
    url: "https://stackblitz.com",
    category: "dev-tools",
    subcategory: "Playgrounds",
    icon: "fa-solid fa-terminal",
    freeNote: "Free Unlimited Public",
    shortDesc: "Instant browser IDE powered by WebContainers.",
    description: "Spin up Vite, Next.js, Node, or TypeScript repositories in milliseconds without installing dependencies locally.",
  },
  // DEV TOOLS — CSS & UI Kits
  {
    id: "tl-lucide",
    title: "Lucide Icons",
    url: "https://lucide.dev",
    category: "dev-tools",
    subcategory: "CSS & UI Kits",
    icon: "fa-solid fa-icons",
    freeNote: "Open Source MIT",
    shortDesc: "1,500+ crisp vector SVG icons with live stroke control.",
    description: "Open-source icon library offering pixel-sharp SVG copy, React/Vue packages, and customizable stroke width and sizing.",
  },
  {
    id: "tl-cssgradient",
    title: "CSS Gradient",
    url: "https://cssgradient.io",
    category: "dev-tools",
    subcategory: "CSS & UI Kits",
    icon: "fa-solid fa-droplet",
    freeNote: "100% Free",
    shortDesc: "Visual linear & radial CSS gradient builder.",
    description: "Interactive gradient stop editor that exports clean cross-browser CSS snippets and curated palette inspiration.",
  },
  {
    id: "tl-animista",
    title: "Animista",
    url: "https://animista.net",
    category: "dev-tools",
    subcategory: "CSS & UI Kits",
    icon: "fa-solid fa-sparkles",
    freeNote: "100% Free",
    shortDesc: "On-demand CSS keyframe animation studio.",
    description: "Preview and customize ready-to-copy CSS entrances, hovers, text reveals, and looping motion presets.",
  },
  // DEV TOOLS — APIs & Testing
  {
    id: "tl-hoppscotch",
    title: "Hoppscotch",
    url: "https://hoppscotch.io",
    category: "dev-tools",
    subcategory: "APIs & Testing",
    icon: "fa-solid fa-paper-plane",
    freeNote: "Open Source Free",
    shortDesc: "Lightweight REST, GraphQL & WebSocket API client.",
    description: "Fast browser-first API development workspace supporting REST, GraphQL, WebSockets, SSE, and environment variables.",
  },
  {
    id: "tl-regex101",
    title: "Regex101",
    url: "https://regex101.com",
    category: "dev-tools",
    subcategory: "APIs & Testing",
    icon: "fa-solid fa-brackets-curly",
    freeNote: "100% Free",
    shortDesc: "Live regular expression debugger & code generator.",
    description: "Real-time regex pattern highlighting, step-by-step match explanations, performance metrics, and multi-language code export.",
  },
  {
    id: "tl-transform-tools",
    title: "Transform Tools",
    url: "https://transform.tools",
    category: "dev-tools",
    subcategory: "APIs & Testing",
    icon: "fa-solid fa-arrows-rotate",
    freeNote: "Open Source Free",
    shortDesc: "Polyglot converter for JSON, TS, SVG, CSS & schemas.",
    description: "Instant client-side converter turning JSON into TypeScript interfaces, SVG into JSX, HTML into JSX, CSS into Tailwind, and more.",
  },
  // DEV TOOLS — Docs & Utilities
  {
    id: "tl-devdocs",
    title: "DevDocs",
    url: "https://devdocs.io",
    category: "dev-tools",
    subcategory: "Docs & Utilities",
    icon: "fa-solid fa-book-open",
    freeNote: "Open Source Offline",
    shortDesc: "Unified instant search across 100+ API docs.",
    description: "Combines JavaScript, CSS, DOM, React, Python, Node, and browser API manuals into one keyboard-driven offline-capable interface.",
  },
  {
    id: "tl-excalidraw",
    title: "Excalidraw",
    url: "https://excalidraw.com",
    category: "dev-tools",
    subcategory: "Docs & Utilities",
    icon: "fa-solid fa-diagram-project",
    freeNote: "Open Source Free",
    shortDesc: "Hand-drawn architecture & wireframe whiteboard.",
    description: "Sketch system architectures, UI wireframes, and collaborative diagrams right in the browser with SVG/PNG export.",
  },
  {
    id: "tl-uiverse",
    title: "UIverse",
    url: "https://uiverse.io",
    category: "dev-tools",
    subcategory: "CSS & UI Kits",
    icon: "fa-solid fa-shapes",
    freeNote: "Open Source Free",
    shortDesc: "3,000+ community CSS & Tailwind animated UI elements.",
    description: "Copy-paste buttons, switches, loaders, tooltips, cards, and animated inputs created with pure HTML, CSS, and Tailwind.",
  },
  {
    id: "tl-bundlephobia",
    title: "Bundlephobia",
    url: "https://bundlephobia.com",
    category: "dev-tools",
    subcategory: "Docs & Utilities",
    icon: "fa-solid fa-weight-hanging",
    freeNote: "100% Free",
    shortDesc: "Find the size, gzip impact & download time of npm packages.",
    description: "Instant bundle performance analyzer checking minified and gzipped sizes, tree-shakeability, and dependency graphs before you npm install.",
  },
  {
    id: "tl-rayso",
    title: "Ray.so",
    url: "https://ray.so",
    category: "dev-tools",
    subcategory: "CSS & UI Kits",
    icon: "fa-solid fa-camera-retro",
    freeNote: "Free Web Tool",
    shortDesc: "Generate beautiful syntax-highlighted code screenshots.",
    description: "Export crisp, gradient-framed code snippets in dark/light themes with custom padding and language highlighting for docs and social posts.",
  },
  {
    id: "tl-jsoncrack",
    title: "JSON Crack",
    url: "https://jsoncrack.com/editor",
    category: "dev-tools",
    subcategory: "APIs & Testing",
    icon: "fa-solid fa-network-wired",
    freeNote: "Free Web Visualizer",
    shortDesc: "Visualize complex JSON data into interactive node graphs.",
    description: "Paste JSON, YAML, XML, or CSV to instantly generate an interactive 2D graph tree with node search, export, and debugging.",
  },
  {
    id: "tl-haikei",
    title: "Haikei",
    url: "https://haikei.app",
    category: "dev-tools",
    subcategory: "CSS & UI Kits",
    icon: "fa-solid fa-bezier-curve",
    freeNote: "Free SVG Generator",
    shortDesc: "Generate custom SVG waves, blobs, polygons & gradients.",
    description: "Tweak visual parameters to generate unique vector SVG backgrounds, wave dividers, stacked curves, and low-poly meshes.",
  },

  // EDITING — Photo & Design
  {
    id: "tl-photopea",
    title: "Photopea",
    url: "https://www.photopea.com",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-layer-group",
    freeNote: "Free Web App",
    shortDesc: "Full layered PSD, XCF, Sketch & RAW image editor.",
    description: "Professional browser-based raster and vector editor supporting layers, masks, smart objects, PSD files, and brushes with zero install.",
  },
  {
    id: "tl-penpot",
    title: "Penpot",
    url: "https://penpot.app",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-pen-ruler",
    freeNote: "Open Source Free",
    shortDesc: "Open-source UI design & prototyping built on SVG + CSS.",
    description: "Collaborative vector design and interactive prototyping platform built directly on open web standards like CSS Grid and SVG.",
  },
  {
    id: "tl-squoosh",
    title: "Squoosh",
    url: "https://squoosh.app",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-compress",
    freeNote: "100% Free Local",
    shortDesc: "Side-by-side image compression in WebAssembly.",
    description: "Compress and convert images to WebP, AVIF, MozJPEG, and OxiPNG entirely client-side with an interactive split comparator.",
  },
  // EDITING — Video & Motion
  {
    id: "tl-clipchamp",
    title: "Clipchamp",
    url: "https://clipchamp.com",
    category: "editing",
    subcategory: "Video & Motion",
    icon: "fa-solid fa-film",
    freeNote: "Free 1080p Export",
    shortDesc: "Browser timeline video editor with 1080p export.",
    description: "Multi-track timeline video editor with trimming, transitions, captions, screen recording, and watermark-free HD export.",
  },
  {
    id: "tl-jitter",
    title: "Jitter",
    url: "https://jitter.video",
    category: "editing",
    subcategory: "Video & Motion",
    icon: "fa-solid fa-wand-magic-sparkles",
    freeNote: "Free Tier",
    shortDesc: "Fast UI motion graphics & Figma animation builder.",
    description: "Craft kinetic typography, product showcase loops, and animated UI mockups in the browser.",
  },
  // EDITING — Audio & Stems
  {
    id: "tl-audiomass",
    title: "AudioMass",
    url: "https://audiomass.co",
    category: "editing",
    subcategory: "Audio & Stems",
    icon: "fa-solid fa-waveform-lines",
    freeNote: "Open Source Free",
    shortDesc: "Instant browser waveform editor, EQ & compressor.",
    description: "Open-source audio editor running purely in your browser with fade curves, spectrogram, reverb, EQ, and lossless trim.",
  },
  {
    id: "tl-bandlab",
    title: "BandLab",
    url: "https://www.bandlab.com",
    category: "editing",
    subcategory: "Audio & Stems",
    icon: "fa-solid fa-sliders",
    freeNote: "100% Free DAW",
    shortDesc: "Unlimited multi-track cloud DAW & free mastering.",
    description: "Full browser music studio with virtual instruments, drum machine, voice presets, loops, and automated mastering.",
  },
  // EDITING — 3D & Textures
  {
    id: "tl-polyhaven",
    title: "Poly Haven",
    url: "https://polyhaven.com",
    category: "editing",
    subcategory: "3D & Textures",
    icon: "fa-solid fa-cube",
    freeNote: "CC0 Public Domain",
    shortDesc: "Free CC0 HDRIs, PBR textures & 3D models.",
    description: "Download production-ready 8K HDRIs, seamless PBR materials, and Blender/GLTF 3D assets completely free without attribution.",
  },
  {
    id: "tl-spline",
    title: "Spline",
    url: "https://spline.design",
    category: "editing",
    subcategory: "3D & Textures",
    icon: "fa-solid fa-cubes",
    freeNote: "Free Plan",
    shortDesc: "Interactive 3D web design tool with browser embeds.",
    description: "Model, shade, animate, and add mouse physics to real-time 3D web scenes right from your browser.",
  },
  {
    id: "tl-vectr",
    title: "Vectr",
    url: "https://vectr.com",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-pen-nib",
    freeNote: "100% Free",
    shortDesc: "Intuitive online vector graphics editor with SVG export.",
    description: "Create logos, vector mockups, and scalable graphics with clean pen tools, pathfinders, and real-time project sharing.",
  },
  {
    id: "tl-svgrepo",
    title: "SVG Repo",
    url: "https://www.svgrepo.com",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-icons",
    freeNote: "Commercial Free CC0",
    shortDesc: "500,000+ open-licensed SVG vectors and mono icon sets.",
    description: "Search, recolor, and download crisp vector SVGs and UI glyphs optimized for web and mobile interfaces with zero royalties.",
  },
  {
    id: "tl-kenney",
    title: "Kenney Assets",
    url: "https://kenney.nl/assets",
    category: "editing",
    subcategory: "3D & Textures",
    icon: "fa-solid fa-cubes",
    freeNote: "Public Domain CC0",
    shortDesc: "Thousands of game sprites, 3D models & sound effects.",
    description: "Game developer assets including low-poly 3D models, modular dungeon tiles, interface kits, and audio effects completely free to use.",
  },
  {
    id: "tl-mixkit",
    title: "Mixkit",
    url: "https://mixkit.co",
    category: "editing",
    subcategory: "Video & Motion",
    icon: "fa-solid fa-video",
    freeNote: "Free Commercial Use",
    shortDesc: "Free stock video footage, sound effects & Premiere templates.",
    description: "Library of curated cinematic b-roll video clips, transition sound effects, and motion graphic title cards available without watermark.",
  },
  {
    id: "tl-vectorpea",
    title: "Vectorpea",
    url: "https://www.vectorpea.com",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-vector-square",
    freeNote: "Free Web Tool",
    shortDesc: "Open AI, SVG & PDF files directly in your web browser.",
    description: "Lightweight browser vector editor by the creator of Photopea for inspecting, tweaking, and exporting Illustrator and SVG vectors.",
  },

  // GAMES — Browser Arcade
  {
    id: "tl-slowroads",
    title: "Slow Roads",
    url: "https://slowroads.io",
    category: "games",
    subcategory: "Browser Arcade",
    icon: "fa-solid fa-car-side",
    freeNote: "Free No-Login",
    shortDesc: "Endless procedural scenic 3D driving zen game.",
    description: "Hypnotic 3D WebGL endless driving generator where you cruise across shifting seasons, planets, and weather straight in your tab.",
  },
  {
    id: "tl-nealfun",
    title: "Neal.fun",
    url: "https://neal.fun",
    category: "games",
    subcategory: "Browser Arcade",
    icon: "fa-solid fa-rocket",
    freeNote: "100% Free",
    shortDesc: "Playful interactive web toys & Infinite Craft.",
    description: "Collection of viral creative browser mini-games including Infinite Craft, The Password Game, Space Elevator, and Deep Sea.",
  },
  // GAMES — Strategy & Puzzle
  {
    id: "tl-lichess",
    title: "Lichess",
    url: "https://lichess.org",
    category: "games",
    subcategory: "Strategy & Puzzle",
    icon: "fa-solid fa-chess-knight",
    freeNote: "Free & Ad-Free",
    shortDesc: "Pure open-source chess, puzzles & engine analysis.",
    description: "Fast, ad-free global chess server offering instant matchmaking, tactical puzzle storms, opening explorers, and Stockfish analysis.",
  },
  {
    id: "tl-tetrio",
    title: "TETR.IO",
    url: "https://tetr.io",
    category: "games",
    subcategory: "Strategy & Puzzle",
    icon: "fa-solid fa-shapes",
    freeNote: "Free Browser Game",
    shortDesc: "High-speed competitive stacker with slick audio FX.",
    description: "Responsive arcade puzzle stacker supporting solo blitz, 40-line speedruns, and ranked online multiplayer lobbies.",
  },
  // GAMES — Party & Multiplayer
  {
    id: "tl-garticphone",
    title: "Gartic Phone",
    url: "https://garticphone.com",
    category: "games",
    subcategory: "Party & Multiplayer",
    icon: "fa-solid fa-pencil",
    freeNote: "Free Lobby",
    shortDesc: "Hilarious telephone-meets-drawing party game.",
    description: "Create a private room link in seconds for up to 30 friends to alternate between prompts and chaotic drawings.",
  },
  {
    id: "tl-codenames",
    title: "Codenames Online",
    url: "https://codenames.game",
    category: "games",
    subcategory: "Party & Multiplayer",
    icon: "fa-solid fa-users",
    freeNote: "Official Free Web",
    shortDesc: "Official multiplayer word-association party board game.",
    description: "Free official web edition of the acclaimed two-team spymaster word game with instant room URL sharing.",
  },
  // GAMES — Indie & Retro
  {
    id: "tl-itch-web",
    title: "itch.io Web Free",
    url: "https://itch.io/games/free/platform-web",
    category: "games",
    subcategory: "Indie & Retro",
    icon: "fa-solid fa-gamepad",
    freeNote: "Thousands Free",
    shortDesc: "Curated feed of free playable browser indie games.",
    description: "Explore thousands of inventive experimental, horror, platformer, and jam games playable directly inside your browser.",
  },
  {
    id: "tl-krunker",
    title: "Krunker.io",
    url: "https://krunker.io",
    category: "games",
    subcategory: "Party & Multiplayer",
    icon: "fa-solid fa-crosshairs",
    freeNote: "Free 3D Browser FPS",
    shortDesc: "Fast-paced pixelated 3D multiplayer shooter in your tab.",
    description: "Competitive multiplayer FPS running in pure WebGL with slide hopping, custom map editors, and global lobbies requiring zero download.",
  },
  {
    id: "tl-smashkarts",
    title: "Smash Karts",
    url: "https://smashkarts.io",
    category: "games",
    subcategory: "Party & Multiplayer",
    icon: "fa-solid fa-car-burst",
    freeNote: "Free 3D Kart Battles",
    shortDesc: "3D multiplayer kart battle arena with power-ups.",
    description: "Battle friends in frantic 3D kart arenas with rockets, invincibility stars, and spikes right inside your browser window.",
  },
  {
    id: "tl-jstris",
    title: "Jstris",
    url: "https://jstris.jezevec10.com",
    category: "games",
    subcategory: "Strategy & Puzzle",
    icon: "fa-solid fa-cube",
    freeNote: "100% Free Game",
    shortDesc: "Minimalist ultra-fast online block falling speed game.",
    description: "Lightweight multiplayer block stacker engineered for competitive sprints, cheese race modes, and low latency matchmaking.",
  },
  {
    id: "tl-geofs",
    title: "GeoFS",
    url: "https://www.geo-fs.com",
    category: "games",
    subcategory: "Browser Arcade",
    icon: "fa-solid fa-plane-departure",
    freeNote: "Free Global Flight Sim",
    shortDesc: "Free online flight simulator using real satellite imagery.",
    description: "Fly commercial airliners and gliders anywhere on Earth using Cesium 3D terrain and real-time multiplayer flight traffic.",
  },
  {
    id: "tl-chesscom",
    title: "Chess.com Tactics",
    url: "https://www.chess.com/puzzles/rated",
    category: "games",
    subcategory: "Strategy & Puzzle",
    icon: "fa-solid fa-chess",
    freeNote: "Free Daily Puzzles",
    shortDesc: "Sharpen calculation skills with rated tactical puzzles.",
    description: "Solve adaptive chess puzzles, puzzle rush rushes, and analyze tactical blunders in the web client without paying.",
  },

  // ENTERTAINMENT — Movies
  {
    id: "tl-cinejoy",
    title: "CineJoy",
    url: "https://cinejoy.net",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-clapperboard",
    freeNote: "100% Free Streaming",
    shortDesc: "Free HD movies, trending cinema & series catalog.",
    description: "Stream a wide variety of free movies, trending releases, cinema classics, and television series in high definition with fast playback and no subscription.",
  },
  {
    id: "tl-tubi",
    title: "Tubi",
    url: "https://tubitv.com",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-film",
    freeNote: "100% Free Ad-Supported",
    shortDesc: "Huge legal catalog of free movies & cult classics.",
    description: "Stream tens of thousands of studio films, indie features, anime, and classic series legally for free without a subscription.",
  },
  {
    id: "tl-plutotv",
    title: "Pluto TV",
    url: "https://pluto.tv",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-tv",
    freeNote: "Free Live & On-Demand",
    shortDesc: "Live themed movie channels + on-demand streaming.",
    description: "Drop straight into hundreds of curated live cinema, sci-fi, comedy, and music channels alongside free on-demand films.",
  },
  {
    id: "tl-freevee",
    title: "Amazon Freevee",
    url: "https://www.amazon.com/freevee",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-video",
    freeNote: "Free with Ads",
    shortDesc: "Premium studio films, Originals & hit shows.",
    description: "Watch hit movies, shows, and premium live streaming channels completely free with ad support.",
  },
  {
    id: "tl-kanopy",
    title: "Kanopy",
    url: "https://www.kanopy.com",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-graduation-cap",
    freeNote: "Free with Library Card",
    shortDesc: "Ad-free indie films, Criterion classics & festival docs.",
    description: "Stream thousands of acclaimed movies, indie cinema, and Criterion documentaries for free with a public library card or student account.",
  },
  {
    id: "tl-crackle",
    title: "Crackle",
    url: "https://www.crackle.com",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-play",
    freeNote: "Free On-Demand",
    shortDesc: "Classic studio films, comedy & Crackle originals.",
    description: "Free movies, television series, and retro action films available on-demand with zero subscription barrier.",
  },
  {
    id: "tl-archive-movies",
    title: "Internet Archive Cinema",
    url: "https://archive.org/details/movies",
    category: "entertainment",
    subcategory: "Movies",
    icon: "fa-solid fa-landmark",
    freeNote: "Public Domain Free",
    shortDesc: "Classic noir, sci-fi, silent films & cultural archives.",
    description: "Stream and download thousands of public-domain feature films, vintage animation, and historical footage ad-free.",
  },
  // ENTERTAINMENT — Music
  {
    id: "tl-fma",
    title: "Free Music Archive",
    url: "https://freemusicarchive.org",
    category: "entertainment",
    subcategory: "Music",
    icon: "fa-solid fa-music",
    freeNote: "Free Creative Commons",
    shortDesc: "Curated independent tracks, beats & CC stems.",
    description: "Discover and stream high-quality original music across electronic, ambient, hip-hop, jazz, and experimental genres.",
  },
  {
    id: "tl-jamendo",
    title: "Jamendo Music",
    url: "https://www.jamendo.com",
    category: "entertainment",
    subcategory: "Music",
    icon: "fa-solid fa-headphones",
    freeNote: "Free Streaming",
    shortDesc: "500,000+ independent tracks free to stream.",
    description: "Browse curated playlists and independent artist releases around the globe with instant web playback.",
  },
  {
    id: "tl-poolsuite",
    title: "Poolsuite FM",
    url: "https://poolsuite.net",
    category: "entertainment",
    subcategory: "Music",
    icon: "fa-solid fa-sun",
    freeNote: "100% Free Web Radio",
    shortDesc: "Retro 80s summer synth & disco radio player.",
    description: "Iconic retro Macintosh-styled music player streaming curated poolside funk, city pop, and uplifting disco beats.",
  },
  {
    id: "tl-nts",
    title: "NTS Radio",
    url: "https://www.nts.live",
    category: "entertainment",
    subcategory: "Music",
    icon: "fa-solid fa-compact-disc",
    freeNote: "Free Global Radio",
    shortDesc: "Underground live radio, DJ sets & curated archives.",
    description: "Broadcasting uncompromised underground music live from London, LA, and Tokyo with thousands of archive sessions.",
  },
  // ENTERTAINMENT — Live Radio & Audio
  {
    id: "tl-radio-garden",
    title: "Radio Garden",
    url: "https://radio.garden",
    category: "entertainment",
    subcategory: "Live Radio & Audio",
    icon: "fa-solid fa-globe",
    freeNote: "Free Live Globe",
    shortDesc: "Spin a 3D Earth to tune live radio stations worldwide.",
    description: "Interactive 3D globe letting you listen live to thousands of local AM/FM and independent web radio broadcasts across every continent.",
  },
  {
    id: "tl-somafm",
    title: "SomaFM",
    url: "https://somafm.com",
    category: "entertainment",
    subcategory: "Live Radio & Audio",
    icon: "fa-solid fa-tower-broadcast",
    freeNote: "Ad-Free Listener Radio",
    shortDesc: "Commercial-free ambient, chill, synth & indie streams.",
    description: "Over 30 hand-programmed commercial-free radio channels ideal for deep focus, late-night coding, and visual studios.",
  },
  {
    id: "tl-mynoise",
    title: "myNoise",
    url: "https://mynoise.net",
    category: "entertainment",
    subcategory: "Live Radio & Audio",
    icon: "fa-solid fa-sliders",
    freeNote: "Free Sound Generator",
    shortDesc: "Customizable acoustic atmospheres, rain & soundscapes.",
    description: "Bespoke ambient noise generator with 10-band sliders for rain, cosmic drones, cafe babble, and binaural beats.",
  },
  // ENTERTAINMENT — Documentaries & Shorts
  {
    id: "tl-openculture",
    title: "Open Culture Films",
    url: "https://www.openculture.com/freemoviesonline",
    category: "entertainment",
    subcategory: "Documentaries & Shorts",
    icon: "fa-solid fa-clapperboard",
    freeNote: "Curated Free Cinema",
    shortDesc: "4,000+ free classic films, shorts & documentaries.",
    description: "Hand-curated index of acclaimed documentaries, animation shorts, and restored cinema free to watch online.",
  },
  {
    id: "tl-vimeo-picks",
    title: "Vimeo Staff Picks",
    url: "https://vimeo.com/channels/staffpicks",
    category: "entertainment",
    subcategory: "Documentaries & Shorts",
    icon: "fa-solid fa-video",
    freeNote: "Free HD Shorts",
    shortDesc: "Award-winning short films, animation & visual essays.",
    description: "Handpicked showcase of indie filmmaking, motion design reels, and festival shorts updated daily in high bitrate.",
  },
  {
    id: "tl-docplus",
    title: "Documentary+",
    url: "https://www.docplus.com",
    category: "entertainment",
    subcategory: "Documentaries & Shorts",
    icon: "fa-solid fa-earth-americas",
    freeNote: "100% Free Streaming",
    shortDesc: "Award-winning feature documentaries and docuseries.",
    description: "Free streaming platform dedicated exclusively to real-world stories, nature, culture, technology, and festival-winning documentaries.",
  },
];

const CATEGORY_MAP = new Map(TREE_LINK_CATEGORIES.map((c) => [c.id, c]));

export function slugifyTreeKey(value = "") {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "general";
}

export function resolveCategoryMeta(rawCategory = "") {
  const clean = String(rawCategory || "").trim();
  const slug = slugifyTreeKey(clean);
  if (CATEGORY_MAP.has(slug)) return CATEGORY_MAP.get(slug);
  const byLabel = TREE_LINK_CATEGORIES.find(
    (c) => c.label.toLowerCase() === clean.toLowerCase() || slugifyTreeKey(c.label) === slug
  );
  if (byLabel) return byLabel;
  // Support custom category labels gracefully with deterministic spectrum fallback
  const palette = ["#38bdf8", "#34d399", "#f472b6", "#fb923c", "#fde047", "#a78bfa"];
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  const color = palette[hash % palette.length];
  return {
    id: slug,
    label: clean || "Resources",
    color,
    secondary: "#818cf8",
    icon: "fa-solid fa-link",
    tagline: "Custom curated web resources",
    defaultSubcategories: ["General"],
  };
}

export function normalizeTreeUrl(rawUrl = "") {
  const raw = String(rawUrl || "").trim();
  if (!raw) return "";
  const candidate = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.href;
  } catch {
    return "";
  }
}

export function extractTreeDomain(rawUrl = "") {
  try {
    const host = new URL(normalizeTreeUrl(rawUrl)).hostname;
    return host.replace(/^www\./i, "");
  } catch {
    return "web";
  }
}

export function sanitizeFaIconClass(rawIcon = "", fallback = "fa-solid fa-link") {
  const clean = String(rawIcon || "")
    .replace(/[^a-zA-Z0-9_\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return fallback;
  if (!/\b(fa-solid|fa-regular|fa-brands|fa-light|fa-thin|fa-duotone|fa-sharp|fas|far|fab)\b/i.test(clean)) {
    return `fa-solid ${clean}`;
  }
  return clean;
}

export function normalizeTreeLink(raw = {}, idx = 0) {
  const url = normalizeTreeUrl(raw?.url || raw?.href || "");
  const catMeta = resolveCategoryMeta(raw?.category || "ai");
  const title = String(raw?.title || raw?.name || "").trim() || extractTreeDomain(url) || `Resource ${idx + 1}`;
  const subcategory = String(raw?.subcategory || "").trim() || catMeta.defaultSubcategories?.[0] || "General";
  const shortDesc = String(raw?.shortDesc || raw?.note || "").trim() || `${catMeta.label} resource on ${extractTreeDomain(url)}.`;
  const description = String(raw?.description || "").trim() || shortDesc;
  const freeNote = String(raw?.freeNote || "Free").trim().slice(0, 32) || "Free";
  const id = String(raw?.id || "").trim() || `tl-${slugifyTreeKey(title)}-${idx + 1}`;
  return {
    id,
    title: title.slice(0, 72),
    url: url || "https://example.com",
    domain: extractTreeDomain(url || "https://example.com"),
    category: catMeta.id,
    categoryLabel: catMeta.label,
    subcategory: subcategory.slice(0, 48),
    icon: sanitizeFaIconClass(raw?.icon, catMeta.icon || "fa-solid fa-link"),
    freeNote,
    shortDesc: shortDesc.slice(0, 140),
    description: description.slice(0, 480),
  };
}

export function normalizeTreeLinks(rawList) {
  if (rawList === undefined || rawList === null) {
    return DEFAULT_TREE_LINKS.map((item, idx) => normalizeTreeLink(item, idx));
  }
  if (!Array.isArray(rawList)) {
    return DEFAULT_TREE_LINKS.map((item, idx) => normalizeTreeLink(item, idx));
  }
  const seen = new Set();
  const out = [];
  rawList.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const norm = normalizeTreeLink(item, idx);
    if (!normalizeTreeUrl(norm.url)) return;
    let uniqueId = norm.id;
    while (seen.has(uniqueId)) uniqueId = `${norm.id}-${out.length + 1}`;
    seen.add(uniqueId);
    out.push({ ...norm, id: uniqueId });
  });
  return out;
}

export function getTreeLinkTaxonomy(links = []) {
  const map = new Map();
  TREE_LINK_CATEGORIES.forEach((cat) => {
    map.set(cat.id, {
      ...cat,
      subcategories: new Map(cat.defaultSubcategories.map((s) => [s, []])),
      links: [],
    });
  });

  (Array.isArray(links) ? links : []).forEach((raw, idx) => {
    const link = normalizeTreeLink(raw, idx);
    const meta = resolveCategoryMeta(link.category);
    if (!map.has(meta.id)) {
      map.set(meta.id, {
        ...meta,
        subcategories: new Map(),
        links: [],
      });
    }
    const bucket = map.get(meta.id);
    bucket.links.push(link);
    if (!bucket.subcategories.has(link.subcategory)) {
      bucket.subcategories.set(link.subcategory, []);
    }
    bucket.subcategories.get(link.subcategory).push(link);
  });

  return Array.from(map.values()).map((cat) => ({
    id: cat.id,
    label: cat.label,
    color: cat.color,
    secondary: cat.secondary,
    icon: cat.icon,
    tagline: cat.tagline,
    count: cat.links.length,
    subcategories: Array.from(cat.subcategories.entries())
      .filter(([, list]) => list.length > 0)
      .map(([name, list]) => ({
        id: `${cat.id}::${slugifyTreeKey(name)}`,
        label: name,
        count: list.length,
        links: list,
      })),
    links: cat.links,
  }));
}

export function filterTreeLinks(links = [], { categoryId = "all", subcategory = "all", query = "" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const catSlug = categoryId && categoryId !== "all" ? slugifyTreeKey(categoryId) : "all";
  const subLower = subcategory && subcategory !== "all" ? String(subcategory).trim().toLowerCase() : "all";
  return (Array.isArray(links) ? links : []).filter((link) => {
    if (catSlug !== "all" && slugifyTreeKey(link.category) !== catSlug) return false;
    if (subLower !== "all" && String(link.subcategory || "").trim().toLowerCase() !== subLower) return false;
    if (!q) return true;
    const hay = `${link.title} ${link.domain} ${link.categoryLabel || link.category} ${link.subcategory} ${link.shortDesc} ${link.description} ${link.freeNote}`.toLowerCase();
    return hay.includes(q);
  });
}

export function upsertTreeLink(links = [], input = {}) {
  const list = Array.isArray(links) ? links.map((item, idx) => normalizeTreeLink(item, idx)) : [];
  const validUrl = normalizeTreeUrl(input?.url || input?.href || "");
  if (!validUrl) {
    throw new Error("A valid http(s) URL is required for a Tree Link.");
  }
  const cleanTitle = String(input?.title || "").trim();
  if (!cleanTitle) {
    throw new Error("A title is required for a Tree Link.");
  }
  const desiredId = String(input?.id || "").trim();
  const existingIdx = desiredId ? list.findIndex((item) => item.id === desiredId) : -1;
  const generatedId = desiredId || `tl-${slugifyTreeKey(cleanTitle)}-${Date.now().toString(36).slice(-4)}`;
  const normalized = normalizeTreeLink({ ...input, id: generatedId, url: validUrl }, existingIdx >= 0 ? existingIdx : list.length);
  if (existingIdx >= 0) {
    list[existingIdx] = normalized;
  } else {
    list.unshift(normalized);
  }
  return { links: list, item: normalized, mode: existingIdx >= 0 ? "updated" : "created" };
}

export function removeTreeLink(links = [], linkId = "") {
  const id = String(linkId || "").trim();
  const list = Array.isArray(links) ? [...links] : [];
  return list.filter((item) => item.id !== id);
}

export function formatTreeLinkPouchNote(link) {
  const item = normalizeTreeLink(link || {}, 0);
  return {
    title: `${item.title} (${item.categoryLabel})`,
    content: [
      item.url,
      `Category: ${item.categoryLabel} / ${item.subcategory}`,
      `Access: ${item.freeNote}`,
      "",
      item.description || item.shortDesc,
    ].join("\n"),
  };
}

/* =========================================================
   3D NEURAL TREE BLUEPRINT LAYOUT & PROJECTION
   ========================================================= */

function deterministicNoise(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function buildNeuralTreeLayout(links = []) {
  const taxonomy = getTreeLinkTaxonomy(links).filter((c) => c.links.length > 0);
  const nodes = [];
  const edges = [];
  const tendrils = [];

  // Core Synapse Origin
  const coreNode = {
    id: "core",
    kind: "core",
    label: "SP-Flow",
    color: "#00f0ff",
    x: -36,
    y: 6,
    z: 0,
    radius: 8.5,
    phase: 0,
  };
  nodes.push(coreNode);

  // Asymmetric Colorpong Neurones-inspired radial fan across 3D space
  const totalCats = Math.max(1, taxonomy.length);
  // Wide sweeping fan covering ~300 degrees with multi-tier spherical Z-depth
  const startAngle = -Math.PI * 0.82;
  const arcSpan = Math.PI * 1.64;

  taxonomy.forEach((cat, ci) => {
    const t = totalCats === 1 ? 0.5 : ci / (totalCats - 1);
    const baseAngle = startAngle + arcSpan * t + (deterministicNoise(ci + 1) - 0.5) * 0.18;
    const hubRadius = 124 + (ci % 2) * 26 + deterministicNoise(ci * 7) * 16;
    const hx = coreNode.x + Math.cos(baseAngle) * hubRadius;
    const hy = coreNode.y + Math.sin(baseAngle) * hubRadius * 0.88;
    const hz = Math.sin(baseAngle * 1.85 + ci) * 84 + (ci % 2 === 0 ? 36 : -36);

    const catNode = {
      id: `cat:${cat.id}`,
      kind: "category",
      categoryId: cat.id,
      label: cat.label,
      color: cat.color,
      secondary: cat.secondary || "#818cf8",
      x: hx,
      y: hy,
      z: hz,
      radius: 6.2,
      phase: ci * 1.17,
      count: cat.links.length,
    };
    nodes.push(catNode);

    const midCtrlX = (coreNode.x + hx) * 0.5 - Math.sin(baseAngle) * 26;
    const midCtrlY = (coreNode.y + hy) * 0.5 + Math.cos(baseAngle) * 26;
    const midCtrlZ = hz * 0.42;

    edges.push({
      id: `edge:core->${cat.id}`,
      fromId: coreNode.id,
      toId: catNode.id,
      categoryId: cat.id,
      subcategory: null,
      color: cat.color,
      secondary: "#4f46e5",
      width: 1.45,
      ctrl1: { x: coreNode.x + (midCtrlX - coreNode.x) * 0.55, y: coreNode.y + (midCtrlY - coreNode.y) * 0.55, z: midCtrlZ * 0.5 },
      ctrl2: { x: hx - (hx - midCtrlX) * 0.35, y: hy - (hy - midCtrlY) * 0.35, z: hz * 0.82 },
    });

    const subs = cat.subcategories || [];
    const subCount = Math.max(1, subs.length);
    const subSpread = Math.min(1.18, 0.42 + subCount * 0.22);

    subs.forEach((sub, si) => {
      const st = subCount === 1 ? 0 : (si / (subCount - 1)) - 0.5;
      const subAngle = baseAngle + st * subSpread + (deterministicNoise(ci * 17 + si) - 0.5) * 0.14;
      const subDist = 76 + (si % 2) * 20;
      const sx = hx + Math.cos(subAngle) * subDist;
      const sy = hy + Math.sin(subAngle) * subDist * 0.92;
      const sz = hz + Math.cos(subAngle * 2.1 + si) * 52;

      const subNode = {
        id: `sub:${sub.id}`,
        kind: "subcategory",
        categoryId: cat.id,
        subcategory: sub.label,
        label: sub.label,
        color: cat.color,
        secondary: cat.secondary || cat.color,
        x: sx,
        y: sy,
        z: sz,
        radius: 4.5,
        phase: ci * 1.3 + si * 0.83,
        count: sub.links.length,
      };
      nodes.push(subNode);

      const sCurveSign = si % 2 === 0 ? 1 : -1;
      edges.push({
        id: `edge:${cat.id}->${sub.id}`,
        fromId: catNode.id,
        toId: subNode.id,
        categoryId: cat.id,
        subcategory: sub.label,
        color: cat.color,
        secondary: cat.secondary || cat.color,
        width: 1.05,
        ctrl1: {
          x: hx + (sx - hx) * 0.34 - Math.sin(subAngle) * 16 * sCurveSign,
          y: hy + (sy - hy) * 0.34 + Math.cos(subAngle) * 16 * sCurveSign,
          z: hz + (sz - hz) * 0.25,
        },
        ctrl2: {
          x: hx + (sx - hx) * 0.72 + Math.sin(subAngle) * 11 * sCurveSign,
          y: hy + (sy - hy) * 0.72 - Math.cos(subAngle) * 11 * sCurveSign,
          z: hz + (sz - hz) * 0.78,
        },
      });

      const subLinks = sub.links || [];
      const linkCount = Math.max(1, subLinks.length);
      const leafSpread = Math.min(1.08, 0.32 + linkCount * 0.22);

      subLinks.forEach((link, li) => {
        const lt = linkCount === 1 ? 0 : (li / (linkCount - 1)) - 0.5;
        const leafAngle = subAngle + lt * leafSpread + (deterministicNoise(ci * 31 + si * 7 + li) - 0.5) * 0.12;
        const leafDist = 66 + (li % 3) * 18 + deterministicNoise(li + si * 5) * 14;
        const lx = sx + Math.cos(leafAngle) * leafDist;
        const ly = sy + Math.sin(leafAngle) * leafDist * 0.94;
        const lz = sz + (deterministicNoise(ci * 13 + si * 11 + li * 3) - 0.5) * 74;

        const leafNode = {
          id: `link:${link.id}`,
          kind: "link",
          linkId: link.id,
          categoryId: cat.id,
          subcategory: sub.label,
          label: link.title,
          domain: link.domain,
          color: cat.color,
          secondary: cat.secondary || cat.color,
          x: lx,
          y: ly,
          z: lz,
          radius: 4.1,
          phase: ci * 0.9 + si * 1.4 + li * 0.7,
          link,
        };
        nodes.push(leafNode);

        const lCurveSign = li % 2 === 0 ? 1 : -1;
        edges.push({
          id: `edge:${sub.id}->${link.id}`,
          fromId: subNode.id,
          toId: leafNode.id,
          categoryId: cat.id,
          subcategory: sub.label,
          linkId: link.id,
          color: cat.color,
          secondary: cat.secondary || cat.color,
          width: 0.85,
          ctrl1: {
            x: sx + (lx - sx) * 0.35 - Math.sin(leafAngle) * 14 * lCurveSign,
            y: sy + (ly - sy) * 0.35 + Math.cos(leafAngle) * 14 * lCurveSign,
            z: sz + (lz - sz) * 0.3,
          },
          ctrl2: {
            x: sx + (lx - sx) * 0.74 + Math.sin(leafAngle) * 9 * lCurveSign,
            y: sy + (ly - sy) * 0.74 - Math.cos(leafAngle) * 9 * lCurveSign,
            z: sz + (lz - sz) * 0.82,
          },
        });

        // Add subtle organic micro-dendrite filaments around every resource node for that unmistakable Neurones density
        for (let k = 0; k < 2; k++) {
          const microAngle = leafAngle + (k === 0 ? -0.32 : 0.34) + (deterministicNoise(li * 9 + k) - 0.5) * 0.2;
          const microLen = 22 + deterministicNoise(ci * 19 + li + k) * 18;
          tendrils.push({
            fromId: leafNode.id,
            categoryId: cat.id,
            subcategory: sub.label,
            color: k === 0 ? cat.color : (cat.secondary || cat.color),
            x1: lx,
            y1: ly,
            z1: lz,
            cx: lx + Math.cos(microAngle - 0.22) * (microLen * 0.55),
            cy: ly + Math.sin(microAngle - 0.22) * (microLen * 0.55),
            cz: lz + (k === 0 ? 10 : -10),
            x2: lx + Math.cos(microAngle) * microLen,
            y2: ly + Math.sin(microAngle) * microLen,
            z2: lz + (k === 0 ? 18 : -16),
          });
        }
      });
    });
  });

  return { nodes, edges, tendrils, taxonomy };
}

export function projectTreePoint(point, camera = {}) {
  const yaw = Number(camera.yaw) || 0;
  const pitch = Number(camera.pitch) || 0;
  const focusX = Number(camera.focusX) || 0;
  const focusY = Number(camera.focusY) || 0;
  const focusZ = Number(camera.focusZ) || 0;
  const zoom = Math.max(0.45, Math.min(2.6, Number(camera.zoom) || 1));
  const fov = Number(camera.fov) || 560;
  const cx = Number(camera.centerX) || 0;
  const cy = Number(camera.centerY) || 0;

  const px = (Number(point?.x) || 0) - focusX;
  const py = (Number(point?.y) || 0) - focusY;
  const pz = (Number(point?.z) || 0) - focusZ;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const rx = px * cosY - pz * sinY;
  const rz1 = px * sinY + pz * cosY;

  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);
  const ry = py * cosX - rz1 * sinX;
  const rz = py * sinX + rz1 * cosX;

  const dist = fov / zoom;
  const denom = Math.max(120, dist + rz);
  const scale = fov / denom;
  return {
    x: cx + rx * scale,
    y: cy + ry * scale,
    z: rz,
    scale,
  };
}
