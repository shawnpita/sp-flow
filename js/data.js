
// js/data.js — Schema, taxonomy, normalization, and built-in offline defaults.

export const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/* =========================================================
   ASSET PATH RESOLUTION
   GitHub Pages project: /sp-flow/
   ========================================================= */

const APP_ROOT = new URL("../", import.meta.url);

export function resolveAsset(src) {
  if (!src || typeof src !== "string") {
    return new URL("images/icon.jpeg", APP_ROOT).href;
  }

  const value = src.trim();

  // Preserve external URLs, embedded images and special resources.
  if (/^(https?:|data:|blob:|\/\/)/i.test(value)) {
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

  // Remove leading slashes.
  let clean = pathname.replace(/^\/+/, "");

  // Prevent duplicated GitHub repository prefixes.
  const rootPath = APP_ROOT.pathname.replace(/^\/+/, "");

  if (clean.startsWith(rootPath)) {
    clean = clean.slice(rootPath.length);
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

/* =========================================================
   BUILT-IN DEFAULT DATA
   ========================================================= */

export const defaultData = {
  slideshow: [
    {
      src: "/sp-flow/images/pexels-mizunokozuki-13929967.jpg",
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
      src: "/sp-flow/images/Screenshot (11).png",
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
      src: "/sp-flow/images/Screenshot (12).png",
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
      src: "/sp-flow/images/Jersey idea.jpeg",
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
      src: "/sp-flow/images/NZMU 97 Athletic Jersey PREORDER.jpeg",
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
      src: "/sp-flow/images/y.jpg",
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
      src: "/sp-flow/images/th.png",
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
      src: "/sp-flow/images/Big Kids' Air Jordan 11 Retro Low Shoes.jpeg",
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
      src: "/sp-flow/images/Celtic-Cross-Pendant-600x600.jpeg",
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
      src: "/sp-flow/images/db006e8776b9eed4ca5ef87b115f8bca.jpg",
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
      src: "/sp-flow/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      aliases: ["audio", "sound", "music"]
    },
    {
      id: "cat-vfx",
      code: "VFX",
      label: "VFX",
      src: "/sp-flow/images/Adobe_Premiere_Pro_CC_icon.svg.png",
      aliases: ["vfx", "graphics", "motion"]
    },
    {
      id: "cat-img",
      code: "IMG",
      label: "Image",
      src: "/sp-flow/images/Adobe software icon _ Premium Vector.jpg",
      aliases: ["image", "photo"]
    },
    {
      id: "cat-3d",
      code: "3D",
      label: "3D",
      src: "/sp-flow/images/Blender 3d Logo - Blender Sticker.jpg",
      aliases: ["3d", "blender", "spatial"]
    },
    {
      id: "cat-vid",
      code: "VID",
      label: "Video",
      src: "/sp-flow/images/Adobe_Premiere_Pro_CC_icon.svg.png",
      aliases: ["video", "film"]
    },
    {
      id: "cat-dev",
      code: "DEV",
      label: "Code",
      src: "/sp-flow/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      aliases: ["code", "dev", "script"]
    },
    {
      id: "cat-dsn",
      code: "DSN",
      label: "Design",
      src: "/sp-flow/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      aliases: ["design", "ui", "figma"]
    },
    {
      id: "cat-cld",
      code: "CLD",
      label: "Cloud",
      src: "/sp-flow/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg",
      aliases: ["cloud", "aws", "deploy"]
    }
  ],

  tools: [
    {
      id: "science-sim-lab",
      name: "Sim Physics Lab",
      src: "/sp-flow/images/Recursos de Física y Química _ FisiQuímicamente.jpg",
      categories: ["DEV", "3D"],
      pageLink: "#room/create?tool=science-sim-lab",
      acceptedFiles: ".json,.js,.glb,.obj,.csv",
      createdAt: Date.now() - 45 * 86400000,
      hideNewBadge: false
    },
    {
      id: "creative-suite",
      name: "Creative Suite",
      src: "/sp-flow/images/Adobe software icon _ Premium Vector.jpg",
      categories: ["IMG", "VFX", "DSN"],
      pageLink: "#room/create?tool=creative-suite",
      acceptedFiles: ".png,.jpg,.psd,.svg,.mp4,.aep",
      createdAt: Date.now() - 40 * 86400000,
      hideNewBadge: false
    },
    {
      id: "glass-ui-forge",
      name: "Glass UI Forge",
      src: "/sp-flow/images/Glassmorphism icon - Glass Chat _ Messages icon.jpg",
      categories: ["DSN", "IMG"],
      pageLink: "#room/create?tool=glass-ui-forge",
      acceptedFiles: ".fig,.svg,.png,.webp,.css",
      createdAt: Date.now() - 3 * 86400000,
      hideNewBadge: false
    },
    {
      id: "fl-sound-engine",
      name: "FL Sound Engine",
      src: "/sp-flow/images/FL Studio Keyboard - Slimline Wired_Wireless.jpg",
      categories: ["AUD"],
      pageLink: "#room/create?tool=fl-sound-engine",
      acceptedFiles: ".wav,.mp3,.flac,.mid,.flp",
      createdAt: Date.now() - 35 * 86400000,
      hideNewBadge: false
    },
    {
      id: "blender-3d-studio",
      name: "Blender 3D",
      src: "/sp-flow/images/Blender 3d Logo - Blender Sticker.jpg",
      categories: ["3D", "VFX"],
      pageLink: "#room/create?tool=blender-3d-studio",
      acceptedFiles: ".blend,.glb,.gltf,.obj,.fbx",
      createdAt: Date.now() - 33 * 86400000,
      hideNewBadge: false
    },
    {
      id: "synth-keys-deck",
      name: "Synth Keys Deck",
      src: "/sp-flow/images/Piano Black Buttons _ Figma.jpg",
      categories: ["AUD", "VID"],
      pageLink: "#room/create?tool=synth-keys-deck",
      acceptedFiles: ".wav,.mid,.ogg,.mp3",
      createdAt: Date.now() - 38 * 86400000,
      hideNewBadge: false
    },
    {
      id: "aws-cloud-studio",
      name: "Cloud Deploy",
      src: "/sp-flow/images/AWS Cloud Practitioner Cheat Sheets_ Cloud Concepts_ _ AWSBoy.jpg",
      categories: ["CLD", "DEV"],
      pageLink: "#room/create?tool=aws-cloud-studio",
      acceptedFiles: ".json,.yaml,.yml,.zip,.env",
      createdAt: Date.now() - 50 * 86400000,
      hideNewBadge: false
    },
    {
      id: "code-workbench",
      name: "Code Bench",
      src: "/sp-flow/images/Coding Icon Wallpaper for Android and iPhone.jpg",
      categories: ["DEV"],
      pageLink: "#room/create?tool=code-workbench",
      acceptedFiles: ".js,.ts,.html,.css,.json,.zip",
      createdAt: Date.now() - 1 * 86400000,
      hideNewBadge: false
    }
  ]
};

/* =========================================================
   TOOL NORMALIZATION
   ========================================================= */

function inferTool(prod, idx) {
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

  return {
    id,
    name,
    src,
    categories: categories.slice(0, 3).map(
      c => String(c).toUpperCase()
    ),
    pageLink: prod?.pageLink || `#room/create?tool=${id}`,
    acceptedFiles: prod?.acceptedFiles || "",
    createdAt: prod?.createdAt ?? null,
    hideNewBadge: Boolean(prod?.hideNewBadge)
  };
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

  const tools = srcTools.map((t, idx) => inferTool(t, idx));

  return {
    ...base,
    slideshow,
    taxonomy,
    categories,
    tools,
    products: tools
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
