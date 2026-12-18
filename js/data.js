
// js/data.js — Schema, taxonomy, normalization, and built-in offline defaults.
import { normalizeToolPageConfig } from "./tool-showcase.js";

export const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_FALLBACK_IMAGE = "/images/DESIGN _.jpg";

/* =========================================================
   ASSET PATH RESOLUTION
   GitHub Pages project: /sp-flow/
   ========================================================= */

const APP_ROOT = (() => {
  try {
    const loc = typeof window !== "undefined" ? window.location.href : "https://shawnpita.github.io/sp-flow/html/frontend/index.html";
    // If running under /html/frontend/, root is two levels up. Otherwise ./
    const u = new URL(loc);
    if (u.pathname.includes("/html/frontend")) {
      return new URL("../../", u.href);
    }
    return new URL("./", u.href);
  } catch (e) {
    return new URL("https://shawnpita.github.io/sp-flow/");
  }
})();

export function resolveAsset(src) {
  if (!src || typeof src !== "string") {
    return new URL("images/icon.jpeg", APP_ROOT).href;
  }

  const value = src.trim();

  // Preserve data/blob URLs directly.
  if (/^(data:|blob:)/i.test(value)) {
    return value;
  }

  // Handle full URLs: remap own-host / localhost / preview cloud / GitHub Pages /images/ paths onto APP_ROOT
  // so stale cloud-cached origin URLs never break or trigger CORS errors across hosts.
  if (/^(https?:|\/\/)/i.test(value)) {
    try {
      const parsed = new URL(value, APP_ROOT.href);
      const isAppOrigin =
        parsed.hostname === APP_ROOT.hostname ||
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname.endsWith(".github.io") ||
        parsed.hostname.endsWith(".run.app") ||
        parsed.hostname.endsWith(".web.app");
      const imgMatch = parsed.pathname.match(/(?:^|\/)(images\/.+)$/i);
      if (isAppOrigin && imgMatch && !parsed.pathname.includes("/storage/v1/")) {
        let rel = imgMatch[1];
        try { rel = decodeURIComponent(rel); } catch { /* keep raw */ }
        return new URL(rel + parsed.search + parsed.hash, APP_ROOT).href;
      }
    } catch {
      // Fallback to returning original external value below
    }
    return value;
  }

  // Remove query/hash temporarily so the actual file path is resolved.
  const hashIndex = value.indexOf("#");
  const queryIndex = value.indexOf("?");

  let suffixIndex = -1;

  if (hashIndex !== -1 && queryIndex !== -1) {
    suffixIndex = Math.min(hashIndex, queryIndex);
  } else {
    suffixIndex = Math.max(hashIndex, queryIndex);
  }

  const pathname = suffixIndex === -1
    ? value
    : value.slice(0, suffixIndex);

  const suffix = suffixIndex === -1
    ? ""
    : value.slice(suffixIndex);

  // If path contains images/ anywhere (e.g. "../../images/...", "/images/...", "sp-flow/images/..."),
  // strip all traversal/leading directories and anchor cleanly onto images/ under APP_ROOT.
  const imgIdx = pathname.toLowerCase().indexOf("images/");
  let clean;
  if (imgIdx !== -1) {
    clean = pathname.slice(imgIdx);
  } else {
    clean = pathname.replace(/^\/+/, "");
    const rootPath = APP_ROOT.pathname.replace(/^\/+/, "");
    if (rootPath && clean.startsWith(rootPath)) {
      clean = clean.slice(rootPath.length);
    }
    if (clean.startsWith("sp-flow/")) {
      clean = clean.slice("sp-flow/".length);
    }
  }

  try {
    clean = decodeURIComponent(clean);
  } catch {
    /* keep raw */
  }

  // Resolve everything from the repository root.
  return new URL(clean + suffix, APP_ROOT).href;
}

/* =========================================================
   TAXONOMY
   ========================================================= */

export const DEFAULT_TAXONOMY = [
  {
    code: "AUD",
    label: "Sound",
    color: "#fb7185",
    bg: "rgba(251,113,133,0.16)",
    border: "rgba(251,113,133,0.42)",
    accepts: ".wav,.mp3,.flac,.ogg,.aac,.mid,.als,.flp",
    hint: "Audio stems, beats, MIDI & DAW sessions (.wav, .mp3, .flac, .mid)",
    aliases: ["audio", "sound", "music", "beat", "daw", "synth"]
  },
  {
    code: "VFX",
    label: "VFX",
    color: "#a855f7",
    bg: "rgba(168,85,247,0.16)",
    border: "rgba(168,85,247,0.42)",
    accepts: ".mp4,.mov,.webm,.aep,.json,.exr",
    hint: "Motion clips, compositing layers & shaders (.mp4, .mov, .aep, .json)",
    aliases: ["graphics", "grafix", "vfx", "fx", "motion", "shader"]
  },
  {
    code: "IMG",
    label: "Image",
    color: "#38bdf8",
    bg: "rgba(56,189,248,0.16)",
    border: "rgba(56,189,248,0.42)",
    accepts: ".png,.jpg,.jpeg,.webp,.svg,.psd",
    hint: "Raster & vector artwork (.png, .jpg, .webp, .svg, .psd)",
    aliases: ["image", "photo", "picture", "img", "retouch"]
  },
  {
    code: "3D",
    label: "3D",
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.16)",
    border: "rgba(245,158,11,0.42)",
    accepts: ".glb,.gltf,.obj,.fbx,.blend,.stl",
    hint: "3D meshes, scenes & textures (.glb, .gltf, .obj, .fbx)",
    aliases: ["3d", "blender", "mesh", "model", "spatial"]
  },
  {
    code: "VID",
    label: "Video",
    color: "#ef4444",
    bg: "rgba(239,68,68,0.16)",
    border: "rgba(239,68,68,0.42)",
    accepts: ".mp4,.mov,.mkv,.webm,.prproj",
    hint: "Video footage & timelines (.mp4, .mov, .webm, .prproj)",
    aliases: ["video", "film", "clip", "premiere", "cut"]
  },
  {
    code: "DEV",
    label: "Code",
    color: "#10b981",
    bg: "rgba(16,185,129,0.16)",
    border: "rgba(16,185,129,0.42)",
    accepts: ".js,.ts,.html,.css,.json,.py,.zip",
    hint: "Source scripts, configs & bundles (.js, .html, .css, .json, .zip)",
    aliases: ["code", "coding", "dev", "script", "web", "app"]
  },
  {
    code: "DSN",
    label: "Design",
    color: "#ec4899",
    bg: "rgba(236,72,153,0.16)",
    border: "rgba(236,72,153,0.42)",
    accepts: ".fig,.svg,.png,.pdf,.sketch",
    hint: "UI frames, mockups & vector specs (.fig, .svg, .png, .pdf)",
    aliases: ["design", "ui", "ux", "figma", "layout", "brand"]
  },
  {
    code: "CLD",
    label: "Cloud",
    color: "#6366f1",
    bg: "rgba(99,102,241,0.16)",
    border: "rgba(99,102,241,0.42)",
    accepts: ".json,.yaml,.yml,.env,.zip,.tar",
    hint: "Deploy bundles & cloud manifests (.json, .yaml, .zip)",
    aliases: ["cloud", "aws", "deploy", "server", "host"]
  }
];

const POSSIBLE_ADJACENCY = {
  AUD: ["VFX", "VID", "DEV"],
  VFX: ["VID", "3D", "IMG"],
  IMG: ["DSN", "VFX", "3D"],
  "3D": ["VFX", "IMG", "DEV"],
  VID: ["VFX", "AUD", "IMG"],
  DEV: ["CLD", "DSN", "3D"],
  DSN: ["IMG", "DEV", "VFX"],
  CLD: ["DEV", "AUD", "VFX"]
};

export const slugify = (s = "") =>
  String(s)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";

export function hexToGlow(hex = "#3b82f6", alpha = 0.26) {
  const clean = String(hex || "").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return `rgba(59,130,246,${alpha})`;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function renderFontAwesomeIconHTML(rawIcon, fallback = "fa-solid fa-compass") {
  const raw = String(rawIcon || "").trim();
  if (!raw) return `<i class="${fallback}"></i>`;

  let cls = raw;
  let style = "";

  if (raw.includes("<")) {
    const classMatch = raw.match(/class\s*=\s*["']([^"']+)["']/i);
    const styleMatch = raw.match(/style\s*=\s*["']([^"']+)["']/i);
    cls = classMatch ? classMatch[1] : "";
    style = styleMatch ? styleMatch[1] : "";
  }

  cls = cls.replace(/[^a-zA-Z0-9_\-\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!cls) return `<i class="${fallback}"></i>`;
  if (!/\b(fa-solid|fa-regular|fa-brands|fa-light|fa-thin|fa-duotone|fa-sharp|fas|far|fab|fal|fad)\b/i.test(cls)) {
    cls = `fa-solid ${cls}`;
  }

  const safeStyle = style
    .replace(/[<>"`]/g, "")
    .replace(/url\s*\(|expression\s*\(|javascript:/gi, "")
    .trim();

  return `<i class="${cls}"${safeStyle ? ` style="${safeStyle}"` : ""}></i>`;
}

export const THEME_COLOR_PRESETS = {
  light: [
    { id: "berry-pop", name: "Berry Pop", accent: "#ec4899", title: "#f5f397", text: "#334155", badgeBg: "#be185d", badgeText: "#ffffff" },
    { id: "emerald-fresh", name: "Emerald Fresh", accent: "#10b981", title: "#f5f397", text: "#1e293b", badgeBg: "#047857", badgeText: "#ffffff" },
    { id: "amber-sun", name: "Solar Amber", accent: "#f59e0b", title: "#ffffff", text: "#334155", badgeBg: "#b45309", badgeText: "#ffffff" },
    { id: "ocean-sky", name: "Ocean Sky", accent: "#0ea5e9", title: "#f5f397", text: "#1e293b", badgeBg: "#0369a1", badgeText: "#ffffff" },
    { id: "royal-violet", name: "Royal Violet", accent: "#8b5cf6", title: "#f5f397", text: "#1e293b", badgeBg: "#6d28d9", badgeText: "#ffffff" },
    { id: "coral-beat", name: "Coral Beat", accent: "#fb7185", title: "#fffbeb", text: "#334155", badgeBg: "#be123c", badgeText: "#ffffff" },
    { id: "slate-ink", name: "Studio Slate", accent: "#475569", title: "#0f172a", text: "#334155", badgeBg: "#0f172a", badgeText: "#f8fafc" }
  ],
  dark: [
    { id: "neon-pink", name: "Neon Pink", accent: "#ec4899", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#fbcfe8" },
    { id: "cyber-mint", name: "Cyber Mint", accent: "#10b981", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#a7f3d0" },
    { id: "gold-pulse", name: "Gold Pulse", accent: "#f59e0b", title: "#fef08a", text: "#e2e8f0", badgeBg: "", badgeText: "#fde68a" },
    { id: "electric-cyan", name: "Electric Cyan", accent: "#38bdf8", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#bae6fd" },
    { id: "ultraviolet", name: "Ultraviolet", accent: "#a855f7", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#e9d5ff" },
    { id: "crimson-wave", name: "Crimson Wave", accent: "#fb7185", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#fecdd3" },
    { id: "midnight-blue", name: "Midnight Blue", accent: "#60a5fa", title: "#f8fafc", text: "#94a3b8", badgeBg: "", badgeText: "#bfdbfe" }
  ]
};

export const STUDIO_IMAGE_PRESETS = [
  { label: "Social Chat", src: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg" },
  { label: "Code Wall", src: "/images/Coding Icon Wallpaper for Android and iPhone.jpg" },
  { label: "Physics Lab", src: "/images/Recursos de Física y Química _ FisiQuímicamente.jpg" },
  { label: "FL Studio", src: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg" },
  { label: "Design Spec", src: "/images/DESIGN AVAILABLE FOR SALE.jpeg" },
  { label: "Blender 3D", src: "/images/Blender 3d Modelling and Animation.jpg" },
  { label: "Adobe Suite", src: "/images/Adobe software icon _ Premium Vector.jpg" },
  { label: "AWS Cloud", src: "/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg" },
  { label: "Design Poster", src: "/images/DESIGN FOR SALE.jpeg" },
  { label: "Studio Glow", src: "/images/ba9f7fe44dd953e899712911364ca16e (1).jpg" },
  { label: "Gradient Art", src: "/images/d1d25d201ed3dfbcc66dfb0420208442.jpg" },
  { label: "Studio Cover", src: "/images/DESIGN _.jpg" }
];

export const DEFAULT_EXPLORE_CONFIG = {
  heroTitle: "Explore",
  showCategories: true,
  categoriesTitle: "Categories",
  categoriesHint: "Filter Interests",
  showInterests: true,
  interestsTitle: "Interests",
  interestsHint: "Swipe or use arrows",
  sectionOrder: "categories-first",
  sectionsBelow: []
};

/* =========================================================
   BUILT-IN DEFAULT DATA
   ========================================================= */

export const defaultData = {
  pinnedImage: "/images/DESIGN _.jpg",
  exploreConfig: { ...DEFAULT_EXPLORE_CONFIG },
  slideshow: [
    {
      src: "/images/pexels-mizunokozuki-13929967.jpg",
      alt: "Creative Studio Hub",
      cards: [
        {
          heading: "Unified Studio",
          text: "Launch audio, 3D, VFX and code tools inside one workspace"
        },
        {
          heading: "Local First",
          text: "Projects and stems stay cached right inside the app"
        }
      ]
    },
    {
      src: "/images/Screenshot (11).png",
      alt: "Audio & Mixing",
      cards: [
        {
          heading: "Sound Engine",
          text: "Drop stems, MIDI and beats straight into your Room project"
        },
        {
          heading: "Zero Friction",
          text: "Resume your latest session with a single tap from Home"
        }
      ]
    },
    {
      src: "/images/Screenshot (12).png",
      alt: "Visual Pipeline",
      cards: [
        {
          heading: "VFX & Motion",
          text: "Layered shaders, compositing assets and visual presets"
        },
        {
          heading: "Instant Switch",
          text: "Jump between tools without losing attached project files"
        }
      ]
    },
    {
      src: "/images/Jersey idea.jpeg",
      alt: "Design Systems",
      cards: [
        {
          heading: "Brand & Mockups",
          text: "Craft crisp typography, layouts and high-res textures"
        },
        {
          heading: "Ready Export",
          text: "Organize vector specs and assets per project"
        }
      ]
    },
    {
      src: "/images/NZMU 97 Athletic Jersey PREORDER.jpeg",
      alt: "3D & Spatial",
      cards: [
        {
          heading: "3D Workflows",
          text: "Load GLB, OBJ and Blender scenes into Room containers"
        },
        {
          heading: "Clean Pipeline",
          text: "Built to grow with every custom tool module you add"
        }
      ]
    },
    {
      src: "/images/y.jpg",
      alt: "Image Retouching",
      cards: [
        {
          heading: "Pixel Lab",
          text: "Color grade and refine photography cleanly"
        },
        {
          heading: "PWA Offline",
          text: "Keep reviewing local project assets without signal"
        }
      ]
    },
    {
      src: "/images/th.png",
      alt: "Developer Bench",
      cards: [
        {
          heading: "Code & Scripts",
          text: "Attach source bundles and utility scripts to any project"
        },
        {
          heading: "Omni Search",
          text: "Find tools, categories, projects and files instantly"
        }
      ]
    },
    {
      src: "/images/Big Kids' Air Jordan 11 Retro Low Shoes.jpeg",
      alt: "Asset Vault",
      cards: [
        {
          heading: "Admin Pouch",
          text: "Private vault for admin notes, keys and raw files"
        },
        {
          heading: "Custom Profile",
          text: "Personalize your nav identity with your own avatar"
        }
      ]
    },
    {
      src: "/images/Celtic-Cross-Pendant-600x600.jpeg",
      alt: "Cloud Sync",
      cards: [
        {
          heading: "Supabase Sync",
          text: "Publish live Home layouts and tool cards globally"
        },
        {
          heading: "Modular Routes",
          text: "Plug in future studio pages and modules seamlessly"
        }
      ]
    },
    {
      src: "/images/db006e8776b9eed4ca5ef87b115f8bca.jpg",
      alt: "Next Gen Tools",
      cards: [
        {
          heading: "Always Fresh",
          text: "Newly deployed tools surface with a 30-day NEW marker"
        },
        {
          heading: "Smart Picks",
          text: "Room adapts tool suggestions to what you actually use"
        }
      ]
    }
  ],

  taxonomy: structuredClone(DEFAULT_TAXONOMY),

  categories: [
    {
      id: "cat-aud",
      code: "AUD",
      label: "Sound",
      src: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      aliases: ["audio", "sound", "music"]
    },
    {
      id: "cat-vfx",
      code: "VFX",
      label: "VFX",
      src: "/images/Adobe_Premiere_Pro_CC_icon.svg.png",
      aliases: ["vfx", "graphics", "motion"]
    },
    {
      id: "cat-img",
      code: "IMG",
      label: "Image",
      src: "/images/Adobe software icon _ Premium Vector.jpg",
      aliases: ["image", "photo"]
    },
    {
      id: "cat-3d",
      code: "3D",
      label: "3D",
      src: "/images/Blender 3d Logo - Blender Sticker.jpg",
      aliases: ["3d", "blender", "spatial"]
    },
    {
      id: "cat-vid",
      code: "VID",
      label: "Video",
      src: "/images/Adobe_Premiere_Pro_CC_icon.svg.png",
      aliases: ["video", "film"]
    },
    {
      id: "cat-dev",
      code: "DEV",
      label: "Code",
      src: "/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      aliases: ["code", "dev", "script"]
    },
    {
      id: "cat-dsn",
      code: "DSN",
      label: "Design",
      src: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      aliases: ["design", "ui", "figma"]
    },
    {
      id: "cat-cld",
      code: "CLD",
      label: "Cloud",
      src: "/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg",
      aliases: ["cloud", "aws", "deploy"]
    }
  ],

  tools: [
    {
      id: "science-sim-lab",
      name: "Sim Physics Lab",
      src: "/images/Recursos de Física y Química _ FisiQuímicamente.jpg",
      categories: ["DEV", "3D"],
      pageLink: "#room/create?tool=science-sim-lab",
      acceptedFiles: ".json,.js,.glb,.obj,.csv",
      createdAt: Date.now() - 45 * 86400000,
      hideNewBadge: false
    },
    {
      id: "creative-suite",
      name: "Creative Suite",
      src: "/images/Adobe software icon _ Premium Vector.jpg",
      categories: ["IMG", "VFX", "DSN"],
      pageLink: "#room/create?tool=creative-suite",
      acceptedFiles: ".png,.jpg,.psd,.svg,.mp4,.aep",
      createdAt: Date.now() - 40 * 86400000,
      hideNewBadge: false
    },
    {
      id: "glass-ui-forge",
      name: "Glass UI Forge",
      src: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      categories: ["DSN", "IMG"],
      pageLink: "#room/create?tool=glass-ui-forge",
      acceptedFiles: ".fig,.svg,.png,.webp,.css",
      createdAt: Date.now() - 3 * 86400000,
      hideNewBadge: false
    },
    {
      id: "fl-sound-engine",
      name: "FL Sound Engine",
      src: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      categories: ["AUD"],
      pageLink: "#room/create?tool=fl-sound-engine",
      acceptedFiles: ".wav,.mp3,.flac,.mid,.flp",
      createdAt: Date.now() - 35 * 86400000,
      hideNewBadge: false
    },
    {
      id: "blender-3d-studio",
      name: "Blender 3D",
      src: "/images/Blender 3d Logo - Blender Sticker.jpg",
      categories: ["3D", "VFX"],
      pageLink: "#room/create?tool=blender-3d-studio",
      acceptedFiles: ".blend,.glb,.gltf,.obj,.fbx",
      createdAt: Date.now() - 33 * 86400000,
      hideNewBadge: false
    },
    {
      id: "synth-keys-deck",
      name: "Synth Keys Deck",
      src: "/images/Piano Black Buttons _ Figma.jpg",
      categories: ["AUD", "VID"],
      pageLink: "#room/create?tool=synth-keys-deck",
      acceptedFiles: ".wav,.mid,.ogg,.mp3",
      createdAt: Date.now() - 38 * 86400000,
      hideNewBadge: false
    },
    {
      id: "aws-cloud-studio",
      name: "Cloud Deploy",
      src: "/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg",
      categories: ["CLD", "DEV"],
      pageLink: "#room/create?tool=aws-cloud-studio",
      acceptedFiles: ".json,.yaml,.yml,.zip,.env",
      createdAt: Date.now() - 50 * 86400000,
      hideNewBadge: false
    },
    {
      id: "code-workbench",
      name: "Code Bench",
      src: "/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      categories: ["DEV"],
      pageLink: "#room/create?tool=code-workbench",
      acceptedFiles: ".js,.ts,.html,.css,.json,.zip",
      createdAt: Date.now() - 1 * 86400000,
      hideNewBadge: false
    }
  ],

  interests: [
    {
      id: "social-media",
      label: "Social Media",
      badge: "Social",
      icon: "fa-solid fa-share-nodes",
      image: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      accent: "#ec4899",
      glow: "rgba(236,72,153,0.24)",
      tagline: "Reels, social cuts, thumbnails & creator campaigns",
      categories: ["VID", "IMG", "DSN"],
      toolIds: ["creative-suite", "glass-ui-forge"],
      keywords: ["social", "socialmedia", "reels", "tiktok", "instagram", "youtube", "post", "creator", "content", "media"]
    },
    {
      id: "dev",
      label: "Dev",
      badge: "Code",
      icon: "fa-solid fa-terminal",
      image: "/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      accent: "#10b981",
      glow: "rgba(16,185,129,0.24)",
      tagline: "Code benches, cloud pipelines, APIs & simulation",
      categories: ["DEV", "CLD"],
      toolIds: ["code-workbench", "aws-cloud-studio", "science-sim-lab"],
      keywords: ["dev", "developer", "code", "coding", "programming", "web", "app", "cloud", "api", "script"]
    },
    {
      id: "playground",
      label: "Playground",
      badge: "Sandbox",
      icon: "fa-solid fa-wand-magic-sparkles",
      image: "/images/Recursos de Física y Química _ FisiQuímicamente.jpg",
      accent: "#f59e0b",
      glow: "rgba(245,158,11,0.24)",
      tagline: "Interactive 3D experiments, physics labs & motion FX",
      categories: ["3D", "VFX", "DEV"],
      toolIds: ["science-sim-lab", "blender-3d-studio", "glass-ui-forge"],
      keywords: ["playground", "sandbox", "experiment", "physics", "3d", "vfx", "lab", "interactive", "test"]
    },
    {
      id: "music",
      label: "Music",
      badge: "Audio",
      icon: "fa-solid fa-music",
      image: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      accent: "#fb7185",
      glow: "rgba(251,113,133,0.24)",
      tagline: "Beats, stems, synths, keys & studio mixing",
      categories: ["AUD"],
      toolIds: ["fl-sound-engine", "synth-keys-deck"],
      keywords: ["music", "audio", "sound", "beat", "synth", "daw", "stems", "mix", "fl"]
    },
    {
      id: "design",
      label: "Design",
      badge: "Visual",
      icon: "fa-solid fa-pen-nib",
      image: "/images/DESIGN AVAILABLE FOR SALE.jpeg",
      accent: "#38bdf8",
      glow: "rgba(56,189,248,0.24)",
      tagline: "Glass UI systems, brand kits, mockups & vector specs",
      categories: ["DSN", "IMG"],
      toolIds: ["glass-ui-forge", "creative-suite"],
      keywords: ["design", "ui", "ux", "figma", "brand", "graphics", "mockup", "vector", "glass"]
    },
    {
      id: "film-3d",
      label: "Film & 3D",
      badge: "Studio",
      icon: "fa-solid fa-clapperboard",
      image: "/images/Blender 3d Modelling and Animation.jpg",
      accent: "#a855f7",
      glow: "rgba(168,85,247,0.24)",
      tagline: "3D worlds, VFX compositing, renders & video cuts",
      categories: ["VFX", "VID", "3D"],
      toolIds: ["blender-3d-studio", "creative-suite", "synth-keys-deck"],
      keywords: ["film", "video", "cinema", "3d", "blender", "render", "vfx", "motion", "cut"]
    }
  ]
};

/* =========================================================
   TOOL NORMALIZATION
   ========================================================= */

function inferTool(prod, idx, taxonomy = DEFAULT_TAXONOMY) {
  const src = resolveAsset(
    prod?.src || "/images/icon.jpeg"
  );

  const lower = src.toLowerCase();

  let name = prod?.name || prod?.title || "";
  let categories = Array.isArray(prod?.categories)
    ? prod.categories
    : [];

  if (!name) {
    if (lower.includes("fl studio")) name = "FL Sound Engine";
    else if (lower.includes("blender")) name = "Blender 3D";
    else if (lower.includes("adobe")) name = "Creative Suite";
    else if (lower.includes("glassmorphism")) name = "Glass UI Forge";
    else if (lower.includes("piano")) name = "Synth Keys Deck";
    else if (lower.includes("aws")) name = "Cloud Deploy";
    else if (lower.includes("coding")) name = "Code Bench";
    else if (lower.includes("física") || lower.includes("fisica")) name = "Sim Physics Lab";
    else {
      name = prod?.discounted &&
        !String(prod.discounted).startsWith("$")
        ? prod.discounted
        : `Studio Tool ${idx + 1}`;
    }
  }

  if (!categories.length) {
    if (lower.includes("fl studio") || lower.includes("piano")) {
      categories = ["AUD"];
    } else if (lower.includes("blender")) {
      categories = ["3D", "VFX"];
    } else if (lower.includes("adobe")) {
      categories = ["IMG", "VFX", "DSN"];
    } else if (lower.includes("glass")) {
      categories = ["DSN", "IMG"];
    } else if (lower.includes("aws")) {
      categories = ["CLD", "DEV"];
    } else if (lower.includes("coding")) {
      categories = ["DEV"];
    } else {
      categories = ["VFX", "DEV"];
    }
  }

  const id = prod?.id || `${slugify(name)}-${idx + 1}`;

  const toolObj = {
    id,
    name,
    src,
    categories: categories.slice(0, 3).map(
      c => String(c).toUpperCase()
    ),
    pageLink: prod?.pageLink || `#room/create?tool=${id}`,
    acceptedFiles: prod?.acceptedFiles || "",
    createdAt: prod?.createdAt ?? null,
    hideNewBadge: Boolean(prod?.hideNewBadge),
    ...(typeof prod?.registryId === "string" ? { registryId: prod.registryId.slice(0, 64) } : {}),
    ...(typeof prod?.description === "string" ? { description: prod.description.slice(0, 500) } : {}),
    ...(Array.isArray(prod?.capabilities) ? { capabilities: prod.capabilities.filter((c) => typeof c === "string").slice(0, 32) } : {}),
    ...(prod?.pageConfig && typeof prod.pageConfig === "object" ? { pageConfig: prod.pageConfig } : {})
  };

  toolObj.pageConfig = normalizeToolPageConfig(toolObj, taxonomy);
  return toolObj;
}

/* =========================================================
   APP DATA NORMALIZATION
   ========================================================= */

export function normalizeAppData(raw) {
  const base = raw && typeof raw === "object"
    ? raw
    : defaultData;

  const taxMap = new Map(
    DEFAULT_TAXONOMY.map(t => [
      t.code.toUpperCase(),
      { ...t }
    ])
  );

  (Array.isArray(base.taxonomy) ? base.taxonomy : []).forEach(t => {
    if (!t?.code) return;

    const code = String(t.code).toUpperCase().slice(0, 4);
    const ex = taxMap.get(code) || {};

    taxMap.set(code, {
      code,
      label: t.label || ex.label || code,
      color: t.color || ex.color || "#38bdf8",
      bg: t.bg || ex.bg || "rgba(56,189,248,0.16)",
      border: t.border || ex.border || "rgba(56,189,248,0.42)",
      accepts: t.accepts || ex.accepts || "*",
      hint: t.hint || ex.hint || `${t.label || code} project files`,
      aliases: Array.isArray(t.aliases)
        ? t.aliases
        : ex.aliases || [String(t.label || code).toLowerCase()]
    });
  });

  const taxonomy = Array.from(taxMap.values());

  // Normalize slideshow image paths.
  const slideshowSource =
    Array.isArray(base.slideshow) && base.slideshow.length
      ? base.slideshow
      : defaultData.slideshow;

  const slideshow = slideshowSource.map((s, i) => ({
    ...s,
    src: resolveAsset(s.src || "/images/icon.jpeg"),
    alt: s.alt || `Slide ${i + 1}`,
    cards: Array.isArray(s.cards) ? s.cards : []
  }));

  // Normalize category image paths.
  const categorySource =
    Array.isArray(base.categories) && base.categories.length
      ? base.categories
      : defaultData.categories;

  const categories = categorySource.map((c, idx) => {
    const label = c.label || `Category ${idx + 1}`;
    const lower = label.toLowerCase();

    let code = c.code
      ? String(c.code).toUpperCase().slice(0, 4)
      : "";

    if (!code) {
      const m = taxonomy.find(
        t =>
          t.label.toLowerCase() === lower ||
          t.aliases?.includes(lower)
      );

      code = m ? m.code : label.slice(0, 3).toUpperCase();
    }

    return {
      ...c,
      id: c.id || `cat-${slugify(label)}-${idx}`,
      code,
      label,
      src: resolveAsset(c.src || "/images/icon.jpeg"),
      aliases: Array.isArray(c.aliases)
        ? c.aliases
        : [lower, code.toLowerCase()]
    };
  });

  // Normalize tool image paths, including Supabase-saved paths.
  const srcTools =
    Array.isArray(base.tools) && base.tools.length
      ? base.tools
      : Array.isArray(base.products) && base.products.length
        ? base.products
        : defaultData.tools;

  const tools = srcTools.map((t, idx) => inferTool(t, idx, taxonomy));
  // Reuse the image already uploaded for the user's existing "flow ai" tool.
  // Keep this lookup separate from the built-in showcase entry so normalization
  // can refresh the image even when sp-flow-ai is already present in cached data.
  const existingFlowAiTool = srcTools.find((item) =>
    item?.id !== "sp-flow-ai" &&
    item?.registryId !== "sp-flow-ai" &&
    String(item?.name || "").trim().toLowerCase() === "flow ai" &&
    typeof item?.src === "string" &&
    item.src.trim()
  );
  const existingFlowAiImage = existingFlowAiTool?.src || "";
  const flowToolIndex = tools.findIndex((item) => item.id === "sp-flow-ai" || item.registryId === "sp-flow-ai");
  if (flowToolIndex === -1) {
    tools.unshift(inferTool({
      id: "sp-flow-ai",
      registryId: "sp-flow-ai",
      name: "Flow AI",
      src: existingFlowAiImage || "/images/flow-alien-avatar.webp",
      categories: ["DEV"],
      pageLink: "#dev/shawn-chat",
      description: "SP-Flow's integrated AI workspace for conversation, live web research, coding, creative planning, project context, file-aware help, and approved in-app actions.",
      capabilities: [
        "General AI conversation and problem solving",
        "Live web research with source-aware answers",
        "Code generation and a dedicated code viewport",
        "Current SP-Flow project and tool context",
        "File attachments and up to five connected previous chats",
        "Reviewable action plans for supported app operations"
      ]
    }, 0, taxonomy));
  } else if (existingFlowAiImage) {
    tools[flowToolIndex] = inferTool({
      ...tools[flowToolIndex],
      src: existingFlowAiImage
    }, flowToolIndex, taxonomy);
  }
  if (!tools.some((t) => t.registryId === "sp-audio-remix")) {
    tools.push(inferTool({
      id: "sp-audio-remix",
      registryId: "sp-audio-remix",
      name: "Audio Remix Studio",
      src: "/images/ba9f7fe44dd953e899712911364ca16e (1).jpg",
      categories: ["AUD"],
      pageLink: "#audio-studio",
      acceptedFiles: "audio/*",
      description: "Mix songs, set tempo and pitch independently, and export a WAV."
    }, tools.length, taxonomy));
  }
  // Keep one built-in Converter card in the client-side catalogue. Existing
  // admin-created cards named Converter are upgraded in place to avoid duplicates.
  // This only changes in-memory catalogue metadata; it does not contact the server.
  const converterIndex = tools.findIndex((t) =>
    t.id === "sp-converter" || t.registryId === "sp-converter" ||
    String(t.name || "").trim().toLowerCase() === "converter"
  );
  const existingConverter = converterIndex >= 0 ? tools[converterIndex] : null;
  const converterId = existingConverter?.id || "sp-converter";
  const converterConfig = {
    ...(existingConverter || {}),
    id: converterId,
    registryId: "sp-converter",
    name: "Converter",
    src: existingConverter?.src || "/images/icon.png",
    categories: ["IMG", "VID", "AUD"],
    pageLink: `#room/create?tool=${encodeURIComponent(converterId)}`,
    acceptedFiles: ".png,.jpg,.jpeg,.webp,.avif,.gif,.bmp,.tif,.tiff,.wav,.mp3,.m4a,.aac,.ogg,.flac,.mp4,.mov,.webm,.mkv",
    description: "A local-first image, audio and video converter planned for SP-Flow. Conversion is designed to run in the browser using Canvas, Web Audio and FFmpeg.wasm Workers, without uploading media to SP-Flow servers or third-party conversion APIs. Features will ship in three verified stages.",
    pageConfig: null,
  };
  const normalizedConverter = inferTool(converterConfig, converterIndex >= 0 ? converterIndex : tools.length, taxonomy);
  if (converterIndex >= 0) tools[converterIndex] = normalizedConverter;
  else tools.push(normalizedConverter);

  const pinnedImage = resolveAsset(lization, and built-in offline defaults.
import { normalizeToolPageConfig } from "./tool-showcase.js";

export const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_FALLBACK_IMAGE = "/images/DESIGN _.jpg";

/* =========================================================
   ASSET PATH RESOLUTION
   GitHub Pages project: /sp-flow/
   ========================================================= */

const APP_ROOT = (() => {
  try {
    const loc = typeof window !== "undefined" ? window.location.href : "https://shawnpita.github.io/sp-flow/html/frontend/index.html";
    // If running under /html/frontend/, root is two levels up. Otherwise ./
    const u = new URL(loc);
    if (u.pathname.includes("/html/frontend")) {
      return new URL("../../", u.href);
    }
    return new URL("./", u.href);
  } catch (e) {
    return new URL("https://shawnpita.github.io/sp-flow/");
  }
})();

export function resolveAsset(src) {
  if (!src || typeof src !== "string") {
    return new URL("images/icon.jpeg", APP_ROOT).href;
  }

  const value = src.trim();

  // Preserve data/blob URLs directly.
  if (/^(data:|blob:)/i.test(value)) {
    return value;
  }

  // Handle full URLs: remap own-host / localhost / preview cloud / GitHub Pages /images/ paths onto APP_ROOT
  // so stale cloud-cached origin URLs never break or trigger CORS errors across hosts.
  if (/^(https?:|\/\/)/i.test(value)) {
    try {
      const parsed = new URL(value, APP_ROOT.href);
      const isAppOrigin =
        parsed.hostname === APP_ROOT.hostname ||
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname.endsWith(".github.io") ||
        parsed.hostname.endsWith(".run.app") ||
        parsed.hostname.endsWith(".web.app");
      const imgMatch = parsed.pathname.match(/(?:^|\/)(images\/.+)$/i);
      if (isAppOrigin && imgMatch && !parsed.pathname.includes("/storage/v1/")) {
        let rel = imgMatch[1];
        try { rel = decodeURIComponent(rel); } catch { /* keep raw */ }
        return new URL(rel + parsed.search + parsed.hash, APP_ROOT).href;
      }
    } catch {
      // Fallback to returning original external value below
    }
    return value;
  }

  // Remove query/hash temporarily so the actual file path is resolved.
  const hashIndex = value.indexOf("#");
  const queryIndex = value.indexOf("?");

  let suffixIndex = -1;

  if (hashIndex !== -1 && queryIndex !== -1) {
    suffixIndex = Math.min(hashIndex, queryIndex);
  } else {
    suffixIndex = Math.max(hashIndex, queryIndex);
  }

  const pathname = suffixIndex === -1
    ? value
    : value.slice(0, suffixIndex);

  const suffix = suffixIndex === -1
    ? ""
    : value.slice(suffixIndex);

  // If path contains images/ anywhere (e.g. "../../images/...", "/images/...", "sp-flow/images/..."),
  // strip all traversal/leading directories and anchor cleanly onto images/ under APP_ROOT.
  const imgIdx = pathname.toLowerCase().indexOf("images/");
  let clean;
  if (imgIdx !== -1) {
    clean = pathname.slice(imgIdx);
  } else {
    clean = pathname.replace(/^\/+/, "");
    const rootPath = APP_ROOT.pathname.replace(/^\/+/, "");
    if (rootPath && clean.startsWith(rootPath)) {
      clean = clean.slice(rootPath.length);
    }
    if (clean.startsWith("sp-flow/")) {
      clean = clean.slice("sp-flow/".length);
    }
  }

  try {
    clean = decodeURIComponent(clean);
  } catch {
    /* keep raw */
  }

  // Resolve everything from the repository root.
  return new URL(clean + suffix, APP_ROOT).href;
}

/* =========================================================
   TAXONOMY
   ========================================================= */

export const DEFAULT_TAXONOMY = [
  {
    code: "AUD",
    label: "Sound",
    color: "#fb7185",
    bg: "rgba(251,113,133,0.16)",
    border: "rgba(251,113,133,0.42)",
    accepts: ".wav,.mp3,.flac,.ogg,.aac,.mid,.als,.flp",
    hint: "Audio stems, beats, MIDI & DAW sessions (.wav, .mp3, .flac, .mid)",
    aliases: ["audio", "sound", "music", "beat", "daw", "synth"]
  },
  {
    code: "VFX",
    label: "VFX",
    color: "#a855f7",
    bg: "rgba(168,85,247,0.16)",
    border: "rgba(168,85,247,0.42)",
    accepts: ".mp4,.mov,.webm,.aep,.json,.exr",
    hint: "Motion clips, compositing layers & shaders (.mp4, .mov, .aep, .json)",
    aliases: ["graphics", "grafix", "vfx", "fx", "motion", "shader"]
  },
  {
    code: "IMG",
    label: "Image",
    color: "#38bdf8",
    bg: "rgba(56,189,248,0.16)",
    border: "rgba(56,189,248,0.42)",
    accepts: ".png,.jpg,.jpeg,.webp,.svg,.psd",
    hint: "Raster & vector artwork (.png, .jpg, .webp, .svg, .psd)",
    aliases: ["image", "photo", "picture", "img", "retouch"]
  },
  {
    code: "3D",
    label: "3D",
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.16)",
    border: "rgba(245,158,11,0.42)",
    accepts: ".glb,.gltf,.obj,.fbx,.blend,.stl",
    hint: "3D meshes, scenes & textures (.glb, .gltf, .obj, .fbx)",
    aliases: ["3d", "blender", "mesh", "model", "spatial"]
  },
  {
    code: "VID",
    label: "Video",
    color: "#ef4444",
    bg: "rgba(239,68,68,0.16)",
    border: "rgba(239,68,68,0.42)",
    accepts: ".mp4,.mov,.mkv,.webm,.prproj",
    hint: "Video footage & timelines (.mp4, .mov, .webm, .prproj)",
    aliases: ["video", "film", "clip", "premiere", "cut"]
  },
  {
    code: "DEV",
    label: "Code",
    color: "#10b981",
    bg: "rgba(16,185,129,0.16)",
    border: "rgba(16,185,129,0.42)",
    accepts: ".js,.ts,.html,.css,.json,.py,.zip",
    hint: "Source scripts, configs & bundles (.js, .html, .css, .json, .zip)",
    aliases: ["code", "coding", "dev", "script", "web", "app"]
  },
  {
    code: "DSN",
    label: "Design",
    color: "#ec4899",
    bg: "rgba(236,72,153,0.16)",
    border: "rgba(236,72,153,0.42)",
    accepts: ".fig,.svg,.png,.pdf,.sketch",
    hint: "UI frames, mockups & vector specs (.fig, .svg, .png, .pdf)",
    aliases: ["design", "ui", "ux", "figma", "layout", "brand"]
  },
  {
    code: "CLD",
    label: "Cloud",
    color: "#6366f1",
    bg: "rgba(99,102,241,0.16)",
    border: "rgba(99,102,241,0.42)",
    accepts: ".json,.yaml,.yml,.env,.zip,.tar",
    hint: "Deploy bundles & cloud manifests (.json, .yaml, .zip)",
    aliases: ["cloud", "aws", "deploy", "server", "host"]
  }
];

const POSSIBLE_ADJACENCY = {
  AUD: ["VFX", "VID", "DEV"],
  VFX: ["VID", "3D", "IMG"],
  IMG: ["DSN", "VFX", "3D"],
  "3D": ["VFX", "IMG", "DEV"],
  VID: ["VFX", "AUD", "IMG"],
  DEV: ["CLD", "DSN", "3D"],
  DSN: ["IMG", "DEV", "VFX"],
  CLD: ["DEV", "AUD", "VFX"]
};

export const slugify = (s = "") =>
  String(s)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";

export function hexToGlow(hex = "#3b82f6", alpha = 0.26) {
  const clean = String(hex || "").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return `rgba(59,130,246,${alpha})`;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function renderFontAwesomeIconHTML(rawIcon, fallback = "fa-solid fa-compass") {
  const raw = String(rawIcon || "").trim();
  if (!raw) return `<i class="${fallback}"></i>`;

  let cls = raw;
  let style = "";

  if (raw.includes("<")) {
    const classMatch = raw.match(/class\s*=\s*["']([^"']+)["']/i);
    const styleMatch = raw.match(/style\s*=\s*["']([^"']+)["']/i);
    cls = classMatch ? classMatch[1] : "";
    style = styleMatch ? styleMatch[1] : "";
  }

  cls = cls.replace(/[^a-zA-Z0-9_\-\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!cls) return `<i class="${fallback}"></i>`;
  if (!/\b(fa-solid|fa-regular|fa-brands|fa-light|fa-thin|fa-duotone|fa-sharp|fas|far|fab|fal|fad)\b/i.test(cls)) {
    cls = `fa-solid ${cls}`;
  }

  const safeStyle = style
    .replace(/[<>"`]/g, "")
    .replace(/url\s*\(|expression\s*\(|javascript:/gi, "")
    .trim();

  return `<i class="${cls}"${safeStyle ? ` style="${safeStyle}"` : ""}></i>`;
}

export const THEME_COLOR_PRESETS = {
  light: [
    { id: "berry-pop", name: "Berry Pop", accent: "#ec4899", title: "#f5f397", text: "#334155", badgeBg: "#be185d", badgeText: "#ffffff" },
    { id: "emerald-fresh", name: "Emerald Fresh", accent: "#10b981", title: "#f5f397", text: "#1e293b", badgeBg: "#047857", badgeText: "#ffffff" },
    { id: "amber-sun", name: "Solar Amber", accent: "#f59e0b", title: "#ffffff", text: "#334155", badgeBg: "#b45309", badgeText: "#ffffff" },
    { id: "ocean-sky", name: "Ocean Sky", accent: "#0ea5e9", title: "#f5f397", text: "#1e293b", badgeBg: "#0369a1", badgeText: "#ffffff" },
    { id: "royal-violet", name: "Royal Violet", accent: "#8b5cf6", title: "#f5f397", text: "#1e293b", badgeBg: "#6d28d9", badgeText: "#ffffff" },
    { id: "coral-beat", name: "Coral Beat", accent: "#fb7185", title: "#fffbeb", text: "#334155", badgeBg: "#be123c", badgeText: "#ffffff" },
    { id: "slate-ink", name: "Studio Slate", accent: "#475569", title: "#0f172a", text: "#334155", badgeBg: "#0f172a", badgeText: "#f8fafc" }
  ],
  dark: [
    { id: "neon-pink", name: "Neon Pink", accent: "#ec4899", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#fbcfe8" },
    { id: "cyber-mint", name: "Cyber Mint", accent: "#10b981", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#a7f3d0" },
    { id: "gold-pulse", name: "Gold Pulse", accent: "#f59e0b", title: "#fef08a", text: "#e2e8f0", badgeBg: "", badgeText: "#fde68a" },
    { id: "electric-cyan", name: "Electric Cyan", accent: "#38bdf8", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#bae6fd" },
    { id: "ultraviolet", name: "Ultraviolet", accent: "#a855f7", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#e9d5ff" },
    { id: "crimson-wave", name: "Crimson Wave", accent: "#fb7185", title: "#f5f397", text: "#cbd5e1", badgeBg: "", badgeText: "#fecdd3" },
    { id: "midnight-blue", name: "Midnight Blue", accent: "#60a5fa", title: "#f8fafc", text: "#94a3b8", badgeBg: "", badgeText: "#bfdbfe" }
  ]
};

export const STUDIO_IMAGE_PRESETS = [
  { label: "Social Chat", src: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg" },
  { label: "Code Wall", src: "/images/Coding Icon Wallpaper for Android and iPhone.jpg" },
  { label: "Physics Lab", src: "/images/Recursos de Física y Química _ FisiQuímicamente.jpg" },
  { label: "FL Studio", src: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg" },
  { label: "Design Spec", src: "/images/DESIGN AVAILABLE FOR SALE.jpeg" },
  { label: "Blender 3D", src: "/images/Blender 3d Modelling and Animation.jpg" },
  { label: "Adobe Suite", src: "/images/Adobe software icon _ Premium Vector.jpg" },
  { label: "AWS Cloud", src: "/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg" },
  { label: "Design Poster", src: "/images/DESIGN FOR SALE.jpeg" },
  { label: "Studio Glow", src: "/images/ba9f7fe44dd953e899712911364ca16e (1).jpg" },
  { label: "Gradient Art", src: "/images/d1d25d201ed3dfbcc66dfb0420208442.jpg" },
  { label: "Studio Cover", src: "/images/DESIGN _.jpg" }
];

export const DEFAULT_EXPLORE_CONFIG = {
  heroTitle: "Explore",
  showCategories: true,
  categoriesTitle: "Categories",
  categoriesHint: "Filter Interests",
  showInterests: true,
  interestsTitle: "Interests",
  interestsHint: "Swipe or use arrows",
  sectionOrder: "categories-first",
  sectionsBelow: []
};

/* =========================================================
   BUILT-IN DEFAULT DATA
   ========================================================= */

export const defaultData = {
  pinnedImage: "/images/DESIGN _.jpg",
  exploreConfig: { ...DEFAULT_EXPLORE_CONFIG },
  slideshow: [
    {
      src: "/images/pexels-mizunokozuki-13929967.jpg",
      alt: "Creative Studio Hub",
      cards: [
        {
          heading: "Unified Studio",
          text: "Launch audio, 3D, VFX and code tools inside one workspace"
        },
        {
          heading: "Local First",
          text: "Projects and stems stay cached right inside the app"
        }
      ]
    },
    {
      src: "/images/Screenshot (11).png",
      alt: "Audio & Mixing",
      cards: [
        {
          heading: "Sound Engine",
          text: "Drop stems, MIDI and beats straight into your Room project"
        },
        {
          heading: "Zero Friction",
          text: "Resume your latest session with a single tap from Home"
        }
      ]
    },
    {
      src: "/images/Screenshot (12).png",
      alt: "Visual Pipeline",
      cards: [
        {
          heading: "VFX & Motion",
          text: "Layered shaders, compositing assets and visual presets"
        },
        {
          heading: "Instant Switch",
          text: "Jump between tools without losing attached project files"
        }
      ]
    },
    {
      src: "/images/Jersey idea.jpeg",
      alt: "Design Systems",
      cards: [
        {
          heading: "Brand & Mockups",
          text: "Craft crisp typography, layouts and high-res textures"
        },
        {
          heading: "Ready Export",
          text: "Organize vector specs and assets per project"
        }
      ]
    },
    {
      src: "/images/NZMU 97 Athletic Jersey PREORDER.jpeg",
      alt: "3D & Spatial",
      cards: [
        {
          heading: "3D Workflows",
          text: "Load GLB, OBJ and Blender scenes into Room containers"
        },
        {
          heading: "Clean Pipeline",
          text: "Built to grow with every custom tool module you add"
        }
      ]
    },
    {
      src: "/images/y.jpg",
      alt: "Image Retouching",
      cards: [
        {
          heading: "Pixel Lab",
          text: "Color grade and refine photography cleanly"
        },
        {
          heading: "PWA Offline",
          text: "Keep reviewing local project assets without signal"
        }
      ]
    },
    {
      src: "/images/th.png",
      alt: "Developer Bench",
      cards: [
        {
          heading: "Code & Scripts",
          text: "Attach source bundles and utility scripts to any project"
        },
        {
          heading: "Omni Search",
          text: "Find tools, categories, projects and files instantly"
        }
      ]
    },
    {
      src: "/images/Big Kids' Air Jordan 11 Retro Low Shoes.jpeg",
      alt: "Asset Vault",
      cards: [
        {
          heading: "Admin Pouch",
          text: "Private vault for admin notes, keys and raw files"
        },
        {
          heading: "Custom Profile",
          text: "Personalize your nav identity with your own avatar"
        }
      ]
    },
    {
      src: "/images/Celtic-Cross-Pendant-600x600.jpeg",
      alt: "Cloud Sync",
      cards: [
        {
          heading: "Supabase Sync",
          text: "Publish live Home layouts and tool cards globally"
        },
        {
          heading: "Modular Routes",
          text: "Plug in future studio pages and modules seamlessly"
        }
      ]
    },
    {
      src: "/images/db006e8776b9eed4ca5ef87b115f8bca.jpg",
      alt: "Next Gen Tools",
      cards: [
        {
          heading: "Always Fresh",
          text: "Newly deployed tools surface with a 30-day NEW marker"
        },
        {
          heading: "Smart Picks",
          text: "Room adapts tool suggestions to what you actually use"
        }
      ]
    }
  ],

  taxonomy: structuredClone(DEFAULT_TAXONOMY),

  categories: [
    {
      id: "cat-aud",
      code: "AUD",
      label: "Sound",
      src: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      aliases: ["audio", "sound", "music"]
    },
    {
      id: "cat-vfx",
      code: "VFX",
      label: "VFX",
      src: "/images/Adobe_Premiere_Pro_CC_icon.svg.png",
      aliases: ["vfx", "graphics", "motion"]
    },
    {
      id: "cat-img",
      code: "IMG",
      label: "Image",
      src: "/images/Adobe software icon _ Premium Vector.jpg",
      aliases: ["image", "photo"]
    },
    {
      id: "cat-3d",
      code: "3D",
      label: "3D",
      src: "/images/Blender 3d Logo - Blender Sticker.jpg",
      aliases: ["3d", "blender", "spatial"]
    },
    {
      id: "cat-vid",
      code: "VID",
      label: "Video",
      src: "/images/Adobe_Premiere_Pro_CC_icon.svg.png",
      aliases: ["video", "film"]
    },
    {
      id: "cat-dev",
      code: "DEV",
      label: "Code",
      src: "/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      aliases: ["code", "dev", "script"]
    },
    {
      id: "cat-dsn",
      code: "DSN",
      label: "Design",
      src: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      aliases: ["design", "ui", "figma"]
    },
    {
      id: "cat-cld",
      code: "CLD",
      label: "Cloud",
      src: "/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg",
      aliases: ["cloud", "aws", "deploy"]
    }
  ],

  tools: [
    {
      id: "science-sim-lab",
      name: "Sim Physics Lab",
      src: "/images/Recursos de Física y Química _ FisiQuímicamente.jpg",
      categories: ["DEV", "3D"],
      pageLink: "#room/create?tool=science-sim-lab",
      acceptedFiles: ".json,.js,.glb,.obj,.csv",
      createdAt: Date.now() - 45 * 86400000,
      hideNewBadge: false
    },
    {
      id: "creative-suite",
      name: "Creative Suite",
      src: "/images/Adobe software icon _ Premium Vector.jpg",
      categories: ["IMG", "VFX", "DSN"],
      pageLink: "#room/create?tool=creative-suite",
      acceptedFiles: ".png,.jpg,.psd,.svg,.mp4,.aep",
      createdAt: Date.now() - 40 * 86400000,
      hideNewBadge: false
    },
    {
      id: "glass-ui-forge",
      name: "Glass UI Forge",
      src: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      categories: ["DSN", "IMG"],
      pageLink: "#room/create?tool=glass-ui-forge",
      acceptedFiles: ".fig,.svg,.png,.webp,.css",
      createdAt: Date.now() - 3 * 86400000,
      hideNewBadge: false
    },
    {
      id: "fl-sound-engine",
      name: "FL Sound Engine",
      src: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      categories: ["AUD"],
      pageLink: "#room/create?tool=fl-sound-engine",
      acceptedFiles: ".wav,.mp3,.flac,.mid,.flp",
      createdAt: Date.now() - 35 * 86400000,
      hideNewBadge: false
    },
    {
      id: "blender-3d-studio",
      name: "Blender 3D",
      src: "/images/Blender 3d Logo - Blender Sticker.jpg",
      categories: ["3D", "VFX"],
      pageLink: "#room/create?tool=blender-3d-studio",
      acceptedFiles: ".blend,.glb,.gltf,.obj,.fbx",
      createdAt: Date.now() - 33 * 86400000,
      hideNewBadge: false
    },
    {
      id: "synth-keys-deck",
      name: "Synth Keys Deck",
      src: "/images/Piano Black Buttons _ Figma.jpg",
      categories: ["AUD", "VID"],
      pageLink: "#room/create?tool=synth-keys-deck",
      acceptedFiles: ".wav,.mid,.ogg,.mp3",
      createdAt: Date.now() - 38 * 86400000,
      hideNewBadge: false
    },
    {
      id: "aws-cloud-studio",
      name: "Cloud Deploy",
      src: "/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg",
      categories: ["CLD", "DEV"],
      pageLink: "#room/create?tool=aws-cloud-studio",
      acceptedFiles: ".json,.yaml,.yml,.zip,.env",
      createdAt: Date.now() - 50 * 86400000,
      hideNewBadge: false
    },
    {
      id: "code-workbench",
      name: "Code Bench",
      src: "/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      categories: ["DEV"],
      pageLink: "#room/create?tool=code-workbench",
      acceptedFiles: ".js,.ts,.html,.css,.json,.zip",
      createdAt: Date.now() - 1 * 86400000,
      hideNewBadge: false
    }
  ],

  interests: [
    {
      id: "social-media",
      label: "Social Media",
      badge: "Social",
      icon: "fa-solid fa-share-nodes",
      image: "/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      accent: "#ec4899",
      glow: "rgba(236,72,153,0.24)",
      tagline: "Reels, social cuts, thumbnails & creator campaigns",
      categories: ["VID", "IMG", "DSN"],
      toolIds: ["creative-suite", "glass-ui-forge"],
      keywords: ["social", "socialmedia", "reels", "tiktok", "instagram", "youtube", "post", "creator", "content", "media"]
    },
    {
      id: "dev",
      label: "Dev",
      badge: "Code",
      icon: "fa-solid fa-terminal",
      image: "/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      accent: "#10b981",
      glow: "rgba(16,185,129,0.24)",
      tagline: "Code benches, cloud pipelines, APIs & simulation",
      categories: ["DEV", "CLD"],
      toolIds: ["code-workbench", "aws-cloud-studio", "science-sim-lab"],
      keywords: ["dev", "developer", "code", "coding", "programming", "web", "app", "cloud", "api", "script"]
    },
    {
      id: "playground",
      label: "Playground",
      badge: "Sandbox",
      icon: "fa-solid fa-wand-magic-sparkles",
      image: "/images/Recursos de Física y Química _ FisiQuímicamente.jpg",
      accent: "#f59e0b",
      glow: "rgba(245,158,11,0.24)",
      tagline: "Interactive 3D experiments, physics labs & motion FX",
      categories: ["3D", "VFX", "DEV"],
      toolIds: ["science-sim-lab", "blender-3d-studio", "glass-ui-forge"],
      keywords: ["playground", "sandbox", "experiment", "physics", "3d", "vfx", "lab", "interactive", "test"]
    },
    {
      id: "music",
      label: "Music",
      badge: "Audio",
      icon: "fa-solid fa-music",
      image: "/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      accent: "#fb7185",
      glow: "rgba(251,113,133,0.24)",
      tagline: "Beats, stems, synths, keys & studio mixing",
      categories: ["AUD"],
      toolIds: ["fl-sound-engine", "synth-keys-deck"],
      keywords: ["music", "audio", "sound", "beat", "synth", "daw", "stems", "mix", "fl"]
    },
    {
      id: "design",
      label: "Design",
      badge: "Visual",
      icon: "fa-solid fa-pen-nib",
      image: "/images/DESIGN AVAILABLE FOR SALE.jpeg",
      accent: "#38bdf8",
      glow: "rgba(56,189,248,0.24)",
      tagline: "Glass UI systems, brand kits, mockups & vector specs",
      categories: ["DSN", "IMG"],
      toolIds: ["glass-ui-forge", "creative-suite"],
      keywords: ["design", "ui", "ux", "figma", "brand", "graphics", "mockup", "vector", "glass"]
    },
    {
      id: "film-3d",
      label: "Film & 3D",
      badge: "Studio",
      icon: "fa-solid fa-clapperboard",
      image: "/images/Blender 3d Modelling and Animation.jpg",
      accent: "#a855f7",
      glow: "rgba(168,85,247,0.24)",
      tagline: "3D worlds, VFX compositing, renders & video cuts",
      categories: ["VFX", "VID", "3D"],
      toolIds: ["blender-3d-studio", "creative-suite", "synth-keys-deck"],
      keywords: ["film", "video", "cinema", "3d", "blender", "render", "vfx", "motion", "cut"]
    }
  ]
};

/* =========================================================
   TOOL NORMALIZATION
   ========================================================= */

function inferTool(prod, idx, taxonomy = DEFAULT_TAXONOMY) {
  const src = resolveAsset(
    prod?.src || "/images/icon.jpeg"
  );

  const lower = src.toLowerCase();

  let name = prod?.name || prod?.title || "";
  let categories = Array.isArray(prod?.categories)
    ? prod.categories
    : [];

  if (!name) {
    if (lower.includes("fl studio")) name = "FL Sound Engine";
    else if (lower.includes("blender")) name = "Blender 3D";
    else if (lower.includes("adobe")) name = "Creative Suite";
    else if (lower.includes("glassmorphism")) name = "Glass UI Forge";
    else if (lower.includes("piano")) name = "Synth Keys Deck";
    else if (lower.includes("aws")) name = "Cloud Deploy";
    else if (lower.includes("coding")) name = "Code Bench";
    else if (lower.includes("física") || lower.includes("fisica")) name = "Sim Physics Lab";
    else {
      name = prod?.discounted &&
        !String(prod.discounted).startsWith("$")
        ? prod.discounted
        : `Studio Tool ${idx + 1}`;
    }
  }

  if (!categories.length) {
    if (lower.includes("fl studio") || lower.includes("piano")) {
      categories = ["AUD"];
    } else if (lower.includes("blender")) {
      categories = ["3D", "VFX"];
    } else if (lower.includes("adobe")) {
      categories = ["IMG", "VFX", "DSN"];
    } else if (lower.includes("glass")) {
      categories = ["DSN", "IMG"];
    } else if (lower.includes("aws")) {
      categories = ["CLD", "DEV"];
    } else if (lower.includes("coding")) {
      categories = ["DEV"];
    } else {
      categories = ["VFX", "DEV"];
    }
  }

  const id = prod?.id || `${slugify(name)}-${idx + 1}`;

  const toolObj = {
    id,
    name,
    src,
    categories: categories.slice(0, 3).map(
      c => String(c).toUpperCase()
    ),
    pageLink: prod?.pageLink || `#room/create?tool=${id}`,
    acceptedFiles: prod?.acceptedFiles || "",
    createdAt: prod?.createdAt ?? null,
    hideNewBadge: Boolean(prod?.hideNewBadge),
    ...(typeof prod?.registryId === "string" ? { registryId: prod.registryId.slice(0, 64) } : {}),
    ...(typeof prod?.description === "string" ? { description: prod.description.slice(0, 500) } : {}),
    ...(Array.isArray(prod?.capabilities) ? { capabilities: prod.capabilities.filter((c) => typeof c === "string").slice(0, 32) } : {}),
    ...(prod?.pageConfig && typeof prod.pageConfig === "object" ? { pageConfig: prod.pageConfig } : {})
  };

  toolObj.pageConfig = normalizeToolPageConfig(toolObj, taxonomy);
  return toolObj;
}

/* =========================================================
   APP DATA NORMALIZATION
   ========================================================= */

export function normalizeAppData(raw) {
  const base = raw && typeof raw === "object"
    ? raw
    : defaultData;

  const taxMap = new Map(
    DEFAULT_TAXONOMY.map(t => [
      t.code.toUpperCase(),
      { ...t }
    ])
  );

  (Array.isArray(base.taxonomy) ? base.taxonomy : []).forEach(t => {
    if (!t?.code) return;

    const code = String(t.code).toUpperCase().slice(0, 4);
    const ex = taxMap.get(code) || {};

    taxMap.set(code, {
      code,
      label: t.label || ex.label || code,
      color: t.color || ex.color || "#38bdf8",
      bg: t.bg || ex.bg || "rgba(56,189,248,0.16)",
      border: t.border || ex.border || "rgba(56,189,248,0.42)",
      accepts: t.accepts || ex.accepts || "*",
      hint: t.hint || ex.hint || `${t.label || code} project files`,
      aliases: Array.isArray(t.aliases)
        ? t.aliases
        : ex.aliases || [String(t.label || code).toLowerCase()]
    });
  });

  const taxonomy = Array.from(taxMap.values());

  // Normalize slideshow image paths.
  const slideshowSource =
    Array.isArray(base.slideshow) && base.slideshow.length
      ? base.slideshow
      : defaultData.slideshow;

  const slideshow = slideshowSource.map((s, i) => ({
    ...s,
    src: resolveAsset(s.src || "/images/icon.jpeg"),
    alt: s.alt || `Slide ${i + 1}`,
    cards: Array.isArray(s.cards) ? s.cards : []
  }));

  // Normalize category image paths.
  const categorySource =
    Array.isArray(base.categories) && base.categories.length
      ? base.categories
      : defaultData.categories;

  const categories = categorySource.map((c, idx) => {
    const label = c.label || `Category ${idx + 1}`;
    const lower = label.toLowerCase();

    let code = c.code
      ? String(c.code).toUpperCase().slice(0, 4)
      : "";

    if (!code) {
      const m = taxonomy.find(
        t =>
          t.label.toLowerCase() === lower ||
          t.aliases?.includes(lower)
      );

      code = m ? m.code : label.slice(0, 3).toUpperCase();
    }

    return {
      ...c,
      id: c.id || `cat-${slugify(label)}-${idx}`,
      code,
      label,
      src: resolveAsset(c.src || "/images/icon.jpeg"),
      aliases: Array.isArray(c.aliases)
        ? c.aliases
        : [lower, code.toLowerCase()]
    };
  });

  // Normalize tool image paths, including Supabase-saved paths.
  const srcTools =
    Array.isArray(base.tools) && base.tools.length
      ? base.tools
      : Array.isArray(base.products) && base.products.length
        ? base.products
        : defaultData.tools;

  const tools = srcTools.map((t, idx) => inferTool(t, idx, taxonomy));
  // Reuse the image already uploaded for the user's existing "flow ai" tool.
  // Keep this lookup separate from the built-in showcase entry so normalization
  // can refresh the image even when sp-flow-ai is already present in cached data.
  const existingFlowAiTool = srcTools.find((item) =>
    item?.id !== "sp-flow-ai" &&
    item?.registryId !== "sp-flow-ai" &&
    String(item?.name || "").trim().toLowerCase() === "flow ai" &&
    typeof item?.src === "string" &&
    item.src.trim()
  );
  const existingFlowAiImage = existingFlowAiTool?.src || "";
  const flowToolIndex = tools.findIndex((item) => item.id === "sp-flow-ai" || item.registryId === "sp-flow-ai");
  if (flowToolIndex === -1) {
    tools.unshift(inferTool({
      id: "sp-flow-ai",
      registryId: "sp-flow-ai",
      name: "Flow AI",
      src: existingFlowAiImage || "/images/flow-alien-avatar.webp",
      categories: ["DEV"],
      pageLink: "#dev/shawn-chat",
      description: "SP-Flow's integrated AI workspace for conversation, live web research, coding, creative planning, project context, file-aware help, and approved in-app actions.",
      capabilities: [
        "General AI conversation and problem solving",
        "Live web research with source-aware answers",
        "Code generation and a dedicated code viewport",
        "Current SP-Flow project and tool context",
        "File attachments and up to five connected previous chats",
        "Reviewable action plans for supported app operations"
      ]
    }, 0, taxonomy));
  } else if (existingFlowAiImage) {
    tools[flowToolIndex] = inferTool({
      ...tools[flowToolIndex],
      src: existingFlowAiImage
    }, flowToolIndex, taxonomy);
  }
  if (!tools.some((t) => t.registryId === "sp-audio-remix")) {
    tools.push(inferTool({
      id: "sp-audio-remix",
      registryId: "sp-audio-remix",
      name: "Audio Remix Studio",
      src: "/images/ba9f7fe44dd953e899712911364ca16e (1).jpg",
      categories: ["AUD"],
      pageLink: "#audio-studio",
      acceptedFiles: "audio/*",
      description: "Mix songs, set tempo and pitch independently, and export a WAV."
    }, tools.length, taxonomy));
  }
  // Built-in Converter card is added at runtime so it is present even when the
  // remotely stored catalogue omits it. This is client-side metadata only:
  // it does not upload media or create any server-side conversion jobs.
  if (!tools.some((t) => t.id === "sp-converter" || t.registryId === "sp-converter")) {
    tools.push(inferTool({
      id: "sp-converter",
      registryId: "sp-converter",
      name: "Converter",
      src: "/images/icon.png",
      categories: ["IMG", "VID", "AUD"],
      pageLink: "#room/create?tool=sp-converter",
      acceptedFiles: ".png,.jpg,.jpeg,.webp,.avif,.gif,.bmp,.tif,.tiff,.wav,.mp3,.m4a,.aac,.ogg,.flac,.mp4,.mov,.webm,.mkv",
      description: "A local-first image, audio and video converter planned for SP-Flow. Conversion is designed to run in the browser using Canvas, Web Audio and FFmpeg.wasm Workers, without uploading media to SP-Flow servers or third-party conversion APIs. Features will ship in three verified stages."
    }, tools.length, taxonomy));
  }

  const pinnedImage = resolveAsset(
    base.pinnedImage || defaultData.pinnedImage || "/images/DESIGN _.jpg"
  );

  const interestSource = Array.isArray(base.interests)
    ? base.interests
    : defaultData.interests;

  const defaultIntById = new Map(defaultData.interests.map(i => [i.id, i]));
  const interests = interestSource.map((item, idx) => {
    const label = item?.label || `Interest ${idx + 1}`;
    const id = item?.id || slugify(label);
    const def = defaultIntById.get(id);
    const baseAccent = item?.accent || def?.accent || "#3b82f6";
    const rawLight = item?.themeColors?.light || {};
    const rawDark = item?.themeColors?.dark || {};
    const lightAccent = rawLight.accent || baseAccent;
    const darkAccent = rawDark.accent || baseAccent;
    return {
      id,
      label,
      badge: item?.badge || "Explore",
      icon: item?.icon || "fa-solid fa-sparkles",
      image: resolveAsset(item?.image || def?.image || "/images/icon.jpeg"),
      accent: baseAccent,
      glow: item?.glow || hexToGlow(baseAccent, 0.24),
      tagline: item?.tagline || `${label} tools and workflows`,
      categories: Array.isArray(item?.categories)
        ? item.categories.map(c => String(c).toUpperCase())
        : [],
      toolIds: Array.isArray(item?.toolIds) ? item.toolIds : [],
      keywords: Array.isArray(item?.keywords)
        ? item.keywords.map(k => String(k).toLowerCase())
        : [label.toLowerCase()],
      themeColors: {
        light: {
          accent: lightAccent,
          glow: rawLight.glow || hexToGlow(lightAccent, 0.26),
          title: rawLight.title || "#f5f397",
          text: rawLight.text || "",
          badgeBg: rawLight.badgeBg || "",
          badgeText: rawLight.badgeText || ""
        },
        dark: {
          accent: darkAccent,
          glow: rawDark.glow || hexToGlow(darkAccent, 0.24),
          title: rawDark.title || "#f5f397",
          text: rawDark.text || "",
          badgeBg: rawDark.badgeBg || "",
          badgeText: rawDark.badgeText || ""
        }
      }
    };
  });

  const rawExp = base.exploreConfig && typeof base.exploreConfig === "object" ? base.exploreConfig : {};
  // Ignore legacy Cassette Archive entries after the feature has been removed.
  const rawBelow = Array.isArray(rawExp.sectionsBelow)
    ? rawExp.sectionsBelow.filter((sec) => sec?.type !== "cassette")
    : [];
  const exploreConfig = {
    heroTitle: String(rawExp.heroTitle || DEFAULT_EXPLORE_CONFIG.heroTitle),
    showCategories: rawExp.showCategories !== false,
    categoriesTitle: String(rawExp.categoriesTitle || DEFAULT_EXPLORE_CONFIG.categoriesTitle),
    categoriesHint: String(rawExp.categoriesHint ?? DEFAULT_EXPLORE_CONFIG.categoriesHint),
    showInterests: rawExp.showInterests !== false,
    interestsTitle: String(rawExp.interestsTitle || DEFAULT_EXPLORE_CONFIG.interestsTitle),
    interestsHint: String(rawExp.interestsHint ?? DEFAULT_EXPLORE_CONFIG.interestsHint),
    sectionOrder: rawExp.sectionOrder === "interests-first" ? "interests-first" : "categories-first",
    sectionsBelow: rawBelow.map((sec, idx) => {
      const type = ["tools", "spotlight", "resources", "saved"].includes(sec?.type) ? sec.type : "tools";
      const sLight = sec?.themeColors?.light || {};
      const sDark = sec?.themeColors?.dark || {};
      return {
        id: sec?.id || `sec-${type}-${idx + 1}`,
        type,
        visible: sec?.visible !== false,
        title: String(sec?.title || (type === "tools" ? "Featured Tools" : type === "spotlight" ? "Studio Spotlight" : type === "resources" ? "Quick Workflows" : "Saved Picks")),
        subtitle: String(sec?.subtitle || ""),
        categoryCode: String(sec?.categoryCode || "ALL").toUpperCase(),
        toolIds: Array.isArray(sec?.toolIds) ? sec.toolIds : [],
        layout: sec?.layout === "row" ? "row" : "grid",
        image: sec?.image ? resolveAsset(sec.image) : resolveAsset("/images/DESIGN _.jpg"),
        ctaLabel: String(sec?.ctaLabel || "Open Studio"),
        ctaLink: String(sec?.ctaLink || "#room/create"),
        items: Array.isArray(sec?.items) ? sec.items.map((it) => ({
          label: String(it?.label || "Resource"),
          desc: String(it?.desc || ""),
          icon: String(it?.icon || "fa-solid fa-bolt"),
          link: String(it?.link || "#room")
        })) : [],
        themeColors: {
          light: {
            accent: sLight.accent || "#2563eb",
            surface: sLight.surface || "",
            title: sLight.title || "",
            text: sLight.text || ""
          },
          dark: {
            accent: sDark.accent || "#60a5fa",
            surface: sDark.surface || "",
            title: sDark.title || "",
            text: sDark.text || ""
          }
        }
      };
    })
  };

  return {
    ...base,
    pinnedImage,
    exploreConfig,
    slideshow,
    taxonomy,
    categories,
    tools,
    products: tools,
    interests
  };
}

/* =========================================================
   TAXONOMY HELPERS
   ========================================================= */

export function getTaxonomyEntry(
  code,
  taxonomy = DEFAULT_TAXONOMY
) {
  const up = String(code || "").toUpperCase();

  return taxonomy.find(
    t => t.code.toUpperCase() === up
  ) || {
    code: up || "GEN",
    label: up || "General",
    color: "#64748b",
    bg: "rgba(100,116,139,0.16)",
    border: "rgba(100,116,139,0.36)",
    accepts: "*",
    hint: "Any project files",
    aliases: []
  };
}

export function getToolCategoriesDisplay(
  tool,
  taxonomy = DEFAULT_TAXONOMY
) {
  const active = [
    ...new Set(
      (tool?.categories || []).map(
        c => String(c).toUpperCase()
      )
    )
  ].slice(0, 3);

  const res = active.map(c => ({
    ...getTaxonomyEntry(c, taxonomy),
    active: true
  }));

  if (res.length < 3) {
    const cands = [];

    active.forEach(c => {
      (POSSIBLE_ADJACENCY[c] || []).forEach(a => cands.push(a));
    });

    taxonomy.forEach(t => cands.push(t.code));

    for (const c of cands) {
      const up = String(c).toUpperCase();

      if (!res.some(r => r.code === up)) {
        res.push({
          ...getTaxonomyEntry(up, taxonomy),
          active: false
        });

        if (res.length === 3) break;
      }
    }
  }

  return res.slice(0, 3);
}

export const isToolNew = tool =>
  Boolean(
    tool &&
    !tool.hideNewBadge &&
    tool.createdAt &&
    (Date.now() - Number(tool.createdAt)) >= 0 &&
    (Date.now() - Number(tool.createdAt)) < ONE_MONTH_MS
  );

export const getToolNewDaysLeft = tool =>
  !isToolNew(tool)
    ? 0
    : Math.ceil(
        (ONE_MONTH_MS - (Date.now() - Number(tool.createdAt))) /
        86400000
      );

/* =========================================================
   CATEGORY MATCHING
   ========================================================= */

export function toolMatchesCategory(tool, category) {
  if (!category || category.id === "__all__") return true;

  const code = String(category.code || "").toUpperCase();
  const label = String(category.label || "").toLowerCase();

  const aliases = (category.aliases || []).map(
    a => String(a).toLowerCase()
  );

  return (tool.categories || []).some(c => {
    const up = String(c).toUpperCase();
    const low = String(c).toLowerCase();

    return (
      up === code ||
      low === label ||
      aliases.includes(low)
    );
  });
}

/* =========================================================
   INTEREST <-> TOOLS & SEARCH HELPERS
   ========================================================= */

export function getToolsForInterest(interest, allTools = []) {
  if (!interest || !Array.isArray(allTools)) return [];
  const preferredIds = Array.isArray(interest.toolIds) ? interest.toolIds : [];
  const catSet = new Set((interest.categories || []).map(c => String(c).toUpperCase()));
  const matched = [];
  const seen = new Set();

  preferredIds.forEach(id => {
    const tool = allTools.find(t => t.id === id);
    if (tool && !seen.has(tool.id)) {
      seen.add(tool.id);
      matched.push(tool);
    }
  });

  allTools.forEach(tool => {
    if (seen.has(tool.id)) return;
    if ((tool.categories || []).some(c => catSet.has(String(c).toUpperCase()))) {
      seen.add(tool.id);
      matched.push(tool);
    }
  });

  return matched;
}

export function interestMatchesQuery(interest, rawQuery, allTools = []) {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q || !interest) return false;
  if (
    interest.label.toLowerCase().includes(q) ||
    (interest.badge || "").toLowerCase().includes(q) ||
    (interest.tagline || "").toLowerCase().includes(q) ||
    (interest.keywords || []).some(k => k.includes(q)) ||
    (interest.categories || []).some(c => c.toLowerCase().includes(q))
  ) {
    return true;
  }
  return getToolsForInterest(interest, allTools).some(t =>
    t.name.toLowerCase().includes(q)
  );
}

export function suggestToolsForInterest(interest, allTools = []) {
  if (!Array.isArray(allTools)) return { recommended: [], others: [] };
  const catSet = new Set((interest?.categories || []).map(c => String(c).toUpperCase()));
  const textTokens = [
    interest?.label || "",
    interest?.badge || "",
    interest?.tagline || "",
    ...(interest?.keywords || [])
  ]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 2);

  const scored = allTools.map(tool => {
    let score = 0;
    const reasons = [];
    const tCats = (tool.categories || []).map(c => String(c).toUpperCase());
    const matchedCats = tCats.filter(c => catSet.has(c));
    if (matchedCats.length) {
      score += matchedCats.length * 4;
      reasons.push(`Matches ${matchedCats.join(", ")}`);
    }
    const hay = `${tool.name} ${tCats.join(" ")}`.toLowerCase();
    const matchedWords = textTokens.filter(w => hay.includes(w));
    if (matchedWords.length) {
      score += Math.min(4, matchedWords.length * 2);
      if (!reasons.length) reasons.push(`Fits "${matchedWords[0]}"`);
    }
    return { tool, score, reason: reasons[0] || "Studio tool" };
  });

  scored.sort((a, b) => b.score - a.score);
  return {
    recommended: scored.filter(s => s.score > 0),
    others: scored.filter(s => s.score === 0)
  };
}

/* =========================================================
   ACCEPTED FILE HELPERS
   ========================================================= */

export function getAcceptedFilesInfo(
  tool,
  taxonomy = DEFAULT_TAXONOMY
) {
  const exts = new Set();
  const hints = [];

  if (tool?.acceptedFiles) {
    tool.acceptedFiles
      .split(",")
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(e => exts.add(e));
  }

  (tool?.categories || []).forEach(c => {
    const entry = getTaxonomyEntry(c, taxonomy);

    if (entry.hint) hints.push(entry.hint);

    if (
      !tool?.acceptedFiles &&
      entry.accepts &&
      entry.accepts !== "*"
    ) {
      entry.accepts.split(",").forEach(
        e => exts.add(e.trim())
      );
    }
  });

  const extensions = Array.from(exts);

  return {
    acceptAttr: extensions.length
      ? extensions.join(",")
      : "*",

    extensions,

    hintText: hints[0] || (
      extensions.length
        ? `Recommended files: ${extensions.join(", ")}`
        : "Upload any project assets, media, or documentation files."
    )
  };
}

/* =========================================================
   LOCAL DATA STORAGE
   ========================================================= */

export function loadData() {
  try {
    const d = localStorage.getItem("appData");

    return normalizeAppData(
      d ? JSON.parse(d) : defaultData
    );
  } catch (error) {
    console.error("Failed to load app data:", error);

    return normalizeAppData(defaultData);
  }
}

export function saveData(d) {
  localStorage.setItem(
    "appData",
    JSON.stringify(normalizeAppData(d))
  );
}
