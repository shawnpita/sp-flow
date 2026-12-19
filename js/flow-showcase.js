// Dedicated Flow AI showcase page — obsidian editorial hero, borderless Flow core GIF,
// and interactive halftone + wireframe blueprint illustrations.

export const FLOW_SHOWCASE_ORB_GIF = new URL("../public/assets/aistudio/CONCEPTKICKS_3aefcaee.gif", import.meta.url).href;

export const FLOW_SHOWCASE_NODES = [
  {
    id: "web",
    label: "Web",
    code: "NODE.01 // LIVE WEB",
    accent: "#38bdf8",
    description: "Use live web sources for current facts, research and comparisons.",
    prompt: "Compare the fastest local inference options released this quarter with verified benchmarks.",
    answerTitle: "Live source synthesis ready.",
    answerBody: "Cross-checks live documentation, pricing and benchmark notes with clickable citations attached.",
    pinX: 118,
    pinY: 116,
  },
  {
    id: "app",
    label: "Work with in-app",
    code: "NODE.02 // WORKSPACE",
    accent: "#818cf8",
    description: "Give Flow context from your current SP-Flow page, projects, tools and relevant file details.",
    prompt: "Review my current SP-Flow project brief and suggest the best studio tools to finish it.",
    answerTitle: "Mapped to your workspace.",
    answerBody: "Reads active route context, linked tools and project files so next steps open straight into Room.",
    pinX: 238,
    pinY: 88,
  },
  {
    id: "deepthink",
    label: "DeepThink",
    code: "NODE.03 // REASONING",
    accent: "#e2e8f0",
    description: "Use more deliberate analysis for complex reasoning, coding and planning.",
    prompt: "I have an idea for an app. Help me figure out where to start.",
    answerTitle: "Let's give the idea a shape.",
    answerBody: "We can define the goal, explore useful references, choose a practical approach and turn the work into clear steps.",
    pinX: 204,
    pinY: 184,
  },
  {
    id: "flowstate",
    label: "Flow State",
    code: "NODE.04 // CONSTRAINTS",
    accent: "#fb923c",
    description: "Keep your stated priorities, constraints and available resources in focus.",
    prompt: "Plan a 48-hour prototype sprint using only browser APIs and my existing assets.",
    answerTitle: "Locked to your constraints.",
    answerBody: "Filters out heavy dependencies and prioritizes shippable milestones aligned to your deadline.",
    pinX: 314,
    pinY: 146,
  },
  {
    id: "innovate",
    label: "Innovate",
    code: "NODE.05 // DIVERGE",
    accent: "#34d399",
    description: "Explore fresh directions, unconventional options and practical new ideas.",
    prompt: "Give me three unexpected interaction metaphors for navigating an audio remix canvas.",
    answerTitle: "Fresh angles surfaced.",
    answerBody: "Pairs tactile spatial mechanics with practical build specs you can prototype immediately.",
    pinX: 266,
    pinY: 256,
  },
];

export const FLOW_SHOWCASE_LAYERS = [
  { id: "mesh", label: "Mesh + Halftone" },
  { id: "wireframe", label: "Wireframe" },
  { id: "trace", label: "Signal Trace" },
];

export function resolveFlowShowcaseNode(id) {
  return FLOW_SHOWCASE_NODES.find((node) => node.id === id) || FLOW_SHOWCASE_NODES[2];
}

export function computeShowcasePointerTilt(clientX, clientY, rect) {
  const width = Math.max(1, Number(rect?.width) || 1);
  const height = Math.max(1, Number(rect?.height) || 1);
  const left = Number(rect?.left) || 0;
  const top = Number(rect?.top) || 0;
  const nx = Math.max(-1, Math.min(1, ((clientX - left) / width - 0.5) * 2));
  const ny = Math.max(-1, Math.min(1, ((clientY - top) / height - 0.5) * 2));
  return {
    nx: Number(nx.toFixed(3)),
    ny: Number(ny.toFixed(3)),
    pctX: Number((((nx + 1) * 0.5) * 100).toFixed(1)),
    pctY: Number((((ny + 1) * 0.5) * 100).toFixed(1)),
  };
}

function buildHeroHalftoneHandSVG(side = "left") {
  const isLeft = side === "left";
  const dots = [];
  const rows = [
    { y: 24, xStart: 4, xEnd: 92, step: 8, rBase: 2.2 },
    { y: 36, xStart: 0, xEnd: 112, step: 8, rBase: 2.5 },
    { y: 48, xStart: 0, xEnd: 138, step: 8, rBase: 2.8 },
    { y: 60, xStart: 6, xEnd: 168, step: 8, rBase: 2.9 },
    { y: 72, xStart: 10, xEnd: 192, step: 8, rBase: 2.8 },
    { y: 84, xStart: 14, xEnd: 156, step: 8, rBase: 2.6 },
    { y: 96, xStart: 18, xEnd: 142, step: 8, rBase: 2.5 },
    { y: 108, xStart: 22, xEnd: 150, step: 8, rBase: 2.4 },
    { y: 120, xStart: 28, xEnd: 136, step: 8, rBase: 2.2 },
    { y: 132, xStart: 36, xEnd: 118, step: 8, rBase: 1.9 },
  ];

  rows.forEach((row, rIdx) => {
    for (let x = row.xStart; x <= row.xEnd; x += row.step) {
      // Sculpt natural finger silhouette gaps around extended index + curled fingers
      if (row.y <= 54 && x > 118 && row.y < 42) continue;
      if (row.y >= 88 && row.y <= 104 && x > 132 && x < 146) continue;
      const distRatio = x / 200;
      const radius = Math.max(0.9, row.rBase * (0.65 + (1 - Math.abs(rIdx - 4) * 0.12) * 0.48) * (x < 36 ? 0.55 + x / 70 : 1));
      const opacity = Math.max(0.18, Math.min(0.95, 0.25 + distRatio * 0.72));
      const fill = isLeft
        ? (distRatio > 0.72 ? "#e2e8f0" : "#94a3b8")
        : (distRatio > 0.75 ? "#fdba74" : distRatio > 0.48 ? "#a5b4fc" : "#64748b");
      const cx = isLeft ? x : 204 - x;
      dots.push(`<circle cx="${cx}" cy="${row.y}" r="${radius.toFixed(2)}" fill="${fill}" fill-opacity="${opacity.toFixed(2)}"/>`);
    }
  });

  const fingerTipX = isLeft ? 190 : 14;
  const wristX = isLeft ? 16 : 188;
  const tracePath = isLeft
    ? "M 12 88 C 68 72, 128 66, 190 70"
    : "M 192 88 C 136 72, 76 66, 14 70";

  return `
    <svg class="fs-hero-hand-svg fs-hero-hand-${side}" viewBox="0 0 204 150" aria-hidden="true">
      <path d="${tracePath}" fill="none" stroke="${isLeft ? "rgba(186,230,253,0.28)" : "rgba(251,146,60,0.28)"}" stroke-width="1" stroke-dasharray="3 5"/>
      ${dots.join("")}
      <circle class="fs-hand-spark" cx="${fingerTipX}" cy="70" r="3.4" fill="${isLeft ? "#bae6fd" : "#fdba74"}"/>
      <circle cx="${wristX}" cy="88" r="2.2" fill="rgba(255,255,255,0.35)"/>
    </svg>`;
}

function buildBlueprintCanvasSVG() {
  // Procedural interlocking halftone + 3D wireframe hands inspired by download (25)
  const halftoneDots = [];
  for (let y = 84; y <= 276; y += 9) {
    const wave = Math.sin((y - 84) * 0.032) * 26;
    const startX = Math.max(38, Math.round(52 + (y - 160) * 0.28));
    const endX = Math.min(278, Math.round(238 + wave - Math.abs(y - 178) * 0.34));
    for (let x = startX; x <= endX; x += 9) {
      const dist = Math.hypot(x - 170, y - 175);
      if (dist > 118) continue;
      // Finger notches along top/bottom edge of palm silhouette
      if (y > 224 && x > 186 && ((x - 186) % 24 < 7)) continue;
      const r = Math.max(0.95, 2.35 - dist * 0.011);
      const op = Math.max(0.24, Math.min(0.92, 0.88 - dist * 0.0045));
      halftoneDots.push(`<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}" fill="#cbd5e1" fill-opacity="${op.toFixed(2)}"/>`);
    }
  }

  // Wireframe mesh lines (right hand clasping left halftone hand)
  const wireSplines = [
    "M 164 134 C 204 102, 266 96, 376 76",
    "M 172 154 C 216 124, 274 118, 382 102",
    "M 180 176 C 228 150, 286 144, 386 128",
    "M 186 198 C 234 176, 294 170, 386 156",
    "M 182 220 C 232 204, 296 198, 382 184",
    "M 166 244 C 222 232, 288 224, 374 212",
    // Cross-ribs across wrist & palm
    "M 186 124 Q 194 182 178 248",
    "M 222 108 Q 232 176 218 240",
    "M 258 98 Q 270 166 256 232",
    "M 294 90 Q 308 156 294 224",
    "M 332 82 Q 344 148 332 216",
    // Clasp finger loops over halftone palm
    "M 124 142 C 142 122, 168 122, 178 142 C 184 156, 164 172, 134 166 Z",
    "M 104 206 C 118 192, 146 194, 154 214 C 158 228, 138 240, 114 232 Z",
    "M 134 222 C 150 208, 176 212, 184 232 C 186 246, 164 256, 142 246 Z",
    "M 162 234 C 178 222, 204 226, 210 244 C 212 256, 190 264, 170 256 Z",
  ];

  const pinsMarkup = FLOW_SHOWCASE_NODES.map((node, index) => `
    <g class="fs-bp-pin ${node.id === "deepthink" ? "is-active" : ""}" data-fs-pin="${node.id}" style="--pin-accent:${node.accent}">
      <circle class="fs-bp-pin-pulse" cx="${node.pinX}" cy="${node.pinY}" r="15" />
      <circle class="fs-bp-pin-ring" cx="${node.pinX}" cy="${node.pinY}" r="9" />
      <circle class="fs-bp-pin-core" cx="${node.pinX}" cy="${node.pinY}" r="4.2" />
      <text class="fs-bp-pin-label" x="${node.pinX + 14}" y="${node.pinY + 3}">0${index + 1} ${node.label.toUpperCase()}</text>
    </g>
  `).join("");

  return `
    <svg class="fs-bp-svg" viewBox="0 0 400 320" role="img" aria-label="Interactive halftone and 3D wireframe Flow architecture blueprint">
      <defs>
        <radialGradient id="fs-bp-aura" cx="52%" cy="52%" r="52%">
          <stop offset="0%" stop-color="var(--bp-accent, #818cf8)" stop-opacity="0.22" />
          <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.06" />
          <stop offset="100%" stop-color="#020306" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="400" height="320" fill="url(#fs-bp-aura)" />
      <!-- Architectural Hairlines -->
      <g class="fs-bp-grid" stroke="rgba(255,255,255,0.11)" stroke-width="0.8" fill="none">
        <line x1="18" y1="34" x2="382" y2="34" />
        <line x1="18" y1="286" x2="382" y2="286" />
        <line x1="146" y1="34" x2="146" y2="286" />
        <line x1="348" y1="34" x2="348" y2="286" />
        <rect x="146" y="48" width="202" height="178" stroke="rgba(255,255,255,0.16)" />
        <line x1="22" y1="54" x2="146" y2="124" stroke="rgba(255,255,255,0.24)" />
        <line x1="18" y1="304" x2="152" y2="250" stroke="rgba(251,146,60,0.42)" />
      </g>
      <!-- Concentric Orbital Rings -->
      <g class="fs-bp-rings" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="0.9">
        <circle cx="192" cy="238" r="144" />
        <circle cx="192" cy="238" r="110" />
        <circle cx="236" cy="222" r="126" stroke-dasharray="4 6" />
        <circle class="fs-bp-target-ring" cx="204" cy="184" r="46" stroke="var(--bp-accent, #818cf8)" stroke-opacity="0.72" />
      </g>
      <!-- Halftone Dot Matrix Construct -->
      <g class="fs-bp-halftone">${halftoneDots.join("")}</g>
      <!-- Wireframe 3D Mesh Construct -->
      <g class="fs-bp-wireframe" fill="none" stroke="rgba(248,250,252,0.78)" stroke-width="1.15" stroke-linecap="round">
        ${wireSplines.map((d) => `<path d="${d}" />`).join("")}
      </g>
      <!-- Signal Conduit Arcs -->
      <g class="fs-bp-signals" fill="none" stroke="var(--bp-accent, #38bdf8)" stroke-width="1.4" stroke-linecap="round">
        <path class="fs-bp-signal-line" d="M 118 116 Q 170 132 204 184 T 314 146" />
        <path class="fs-bp-signal-line fs-bp-signal-alt" d="M 238 88 Q 222 142 204 184 T 266 256" />
      </g>
      <!-- Interactive Pointer Reticle -->
      <g class="fs-bp-reticle" stroke="rgba(255,255,255,0.34)" stroke-width="0.8" fill="none">
        <line x1="204" y1="22" x2="204" y2="298" stroke-dasharray="2 5" />
        <line x1="18" y1="184" x2="382" y2="184" stroke-dasharray="2 5" />
      </g>
      <!-- Technical Typography Callouts -->
      <g class="fs-bp-labels" fill="rgba(203,213,225,0.68)" font-family="ui-monospace, monospace" font-size="8.5">
        <text x="26" y="24">flow.mesh*</text>
        <text x="150" y="24">sync001</text>
        <text x="304" y="24">neural.link</text>
        <text x="206" y="299" fill="rgba(251,146,60,0.85)">core.active</text>
      </g>
      ${pinsMarkup}
    </svg>`;
}

export function renderFlowShowcaseHTML() {
  const initial = resolveFlowShowcaseNode("deepthink");
  return `
    <div class="flow-showcase-page" data-fs-active-node="${initial.id}" style="--bp-accent:${initial.accent}">
      <div class="flow-showcase-grid-bg" aria-hidden="true"></div>
      <div class="flow-showcase-shell">
        <header class="flow-showcase-top">
          <div class="flow-showcase-top-left">
            <button type="button" class="flow-showcase-back" data-flow-showcase-back>
              <i class="fa-solid fa-arrow-left" aria-hidden="true"></i><span>Back</span>
            </button>
            <div class="flow-showcase-brand" aria-label="Flow AI by SP-Flow">
              <img class="flow-showcase-brand-orb" src="${FLOW_SHOWCASE_ORB_GIF}" alt="" aria-hidden="true" />
              <span>flow<span class="flow-showcase-brand-ai"> AI</span></span>
            </div>
          </div>

          <nav class="flow-showcase-pill-nav" aria-label="Showcase sections">
            <button type="button" data-flow-showcase-jump="#flow-showcase-capabilities">Capabilities</button>
            <button type="button" data-flow-showcase-jump="#flow-showcase-blueprint">Blueprint</button>
            <button type="button" data-flow-showcase-jump="#flow-showcase-how">How it works</button>
            <button type="button" data-flow-showcase-jump="#flow-showcase-access">Access</button>
          </nav>

          <button type="button" class="flow-showcase-top-cta" data-flow-showcase-scroll>
            <span>Explore Flow</span><i class="fa-solid fa-arrow-down" aria-hidden="true"></i>
          </button>
        </header>

        <main>
          <section class="flow-showcase-hero">
            <div class="flow-showcase-hero-copy">
              <p class="flow-showcase-kicker"><span class="fs-kicker-dot"></span> SP-FLOW INTELLIGENCE</p>
              <h1><span class="fs-h1-bright">Think it through.</span><br><em>Then make it real.</em></h1>
              <p class="flow-showcase-intro">Flow is SP-Flow's conversational AI for research, reasoning, writing, coding and working with your creative workspace. Start with a question, a rough idea or a task you're stuck on. Flow helps you find clarity and move toward a useful next step.</p>
              <div class="flow-showcase-actions">
                <button type="button" class="flow-showcase-primary" data-flow-showcase-chat>
                  <span>Have a chat</span><i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
                </button>
                <button type="button" class="flow-showcase-secondary" data-flow-showcase-jump="#flow-showcase-blueprint">
                  <span>Interactive blueprint</span><i class="fa-solid fa-crosshairs" aria-hidden="true"></i>
                </button>
              </div>
            </div>

            <div class="flow-hero-stage" id="flow-hero-stage" aria-label="Interactive Flow centerpiece illustration">
              <div class="fs-hero-crosshairs" aria-hidden="true">
                <span class="fs-crosshair-h"></span>
                <span class="fs-crosshair-v"></span>
              </div>

              <div class="fs-hero-hand-wrap fs-hero-hand-left-wrap" aria-hidden="true">
                ${buildHeroHalftoneHandSVG("left")}
              </div>

              <button type="button" class="fs-hero-orb-trigger" id="fs-hero-orb-trigger" aria-label="Pulse the Flow core orb">
                <span class="fs-hero-orb-glow" aria-hidden="true"></span>
                <span class="fs-hero-orb-ring fs-hero-orb-ring-a" aria-hidden="true"></span>
                <span class="fs-hero-orb-ring fs-hero-orb-ring-b" aria-hidden="true"></span>
                <span class="fs-hero-orb-ripple" aria-hidden="true"></span>
                <img class="fs-hero-orb-gif" src="${FLOW_SHOWCASE_ORB_GIF}" alt="Flow interactive AI sphere" />
              </button>

              <div class="fs-hero-hand-wrap fs-hero-hand-right-wrap" aria-hidden="true">
                ${buildHeroHalftoneHandSVG("right")}
              </div>

              <div class="fs-hero-stage-footer" role="list" aria-label="Flow pipeline stages">
                <button type="button" class="fs-stage-glyph is-active" data-fs-stage-select="web" role="listitem">
                  <i class="fa-solid fa-globe" aria-hidden="true"></i><span>Live web</span>
                </button>
                <button type="button" class="fs-stage-glyph" data-fs-stage-select="app" role="listitem">
                  <i class="fa-solid fa-layer-group" aria-hidden="true"></i><span>Workspace</span>
                </button>
                <button type="button" class="fs-stage-glyph" data-fs-stage-select="deepthink" role="listitem">
                  <i class="fa-solid fa-brain" aria-hidden="true"></i><span>DeepThink</span>
                </button>
                <button type="button" class="fs-stage-glyph" data-fs-stage-select="flowstate" role="listitem">
                  <i class="fa-solid fa-sliders" aria-hidden="true"></i><span>Flow State</span>
                </button>
                <button type="button" class="fs-stage-glyph" data-fs-stage-select="innovate" role="listitem">
                  <i class="fa-solid fa-lightbulb" aria-hidden="true"></i><span>Innovate</span>
                </button>
              </div>
            </div>
          </section>

          <section class="flow-showcase-section flow-showcase-blueprint-section" id="flow-showcase-blueprint">
            <div class="flow-showcase-section-head-row">
              <div class="flow-showcase-section-heading">
                <p class="flow-showcase-kicker"><span class="fs-kicker-dot"></span> INTERACTIVE ARCHITECTURE &amp; MODES</p>
                <h2><span class="fs-h1-bright">Give Flow the right</span> <em>kind of focus.</em></h2>
                <p>Select any glowing blueprint pin or working mode below to inspect how Flow connects reasoning layers, web evidence and workspace context.</p>
              </div>
              <div class="fs-layer-switch" role="group" aria-label="Blueprint illustration layer">
                ${FLOW_SHOWCASE_LAYERS.map((layer, idx) => `
                  <button type="button" class="fs-layer-btn ${idx === 0 ? "is-active" : ""}" data-fs-layer-btn="${layer.id}" aria-pressed="${idx === 0 ? "true" : "false"}">${layer.label}</button>
                `).join("")}
              </div>
            </div>

            <div class="fs-blueprint-grid" data-fs-layer="mesh">
              <div class="fs-blueprint-canvas" id="fs-blueprint-canvas">
                <div class="fs-bp-hud-top">
                  <span class="fs-bp-readout-code" id="fs-bp-code">${initial.code}</span>
                  <span class="fs-bp-coords" id="fs-bp-coords">X: 50.0% · Y: 50.0%</span>
                </div>
                ${buildBlueprintCanvasSVG()}
                <div class="fs-bp-mobile-pills" role="tablist" aria-label="Select working mode">
                  ${FLOW_SHOWCASE_NODES.map((node) => `
                    <button type="button" class="fs-bp-pill ${node.id === initial.id ? "is-active" : ""}" data-fs-mode-select="${node.id}" role="tab" aria-selected="${node.id === initial.id ? "true" : "false"}">${node.label}</button>
                  `).join("")}
                </div>
              </div>

              <div class="fs-blueprint-inspector">
                <div class="flow-showcase-chat-preview">
                  <div class="flow-showcase-preview-head">
                    <img class="flow-showcase-preview-orb" src="${FLOW_SHOWCASE_ORB_GIF}" alt="" aria-hidden="true" />
                    <div><strong>Flow</strong><small id="fs-preview-mode-label">${initial.label} · ${initial.code}</small></div>
                    <span class="flow-showcase-live-dot">READY</span>
                  </div>
                  <div class="flow-showcase-preview-body">
                    <span class="flow-showcase-preview-label">YOUR PROMPT</span>
                    <div class="flow-showcase-prompt" id="fs-preview-prompt">${initial.prompt}</div>
                    <div class="flow-showcase-response-mark"><span></span><span></span><span></span></div>
                    <span class="flow-showcase-preview-label">A USEFUL NEXT STEP</span>
                    <div class="flow-showcase-answer">
                      <strong id="fs-preview-answer-title">${initial.answerTitle}</strong>
                      <p id="fs-preview-answer-body">${initial.answerBody}</p>
                    </div>
                  </div>
                  <div class="flow-showcase-preview-footer">
                    <span><i class="fa-solid fa-sparkles" aria-hidden="true"></i> Think · Research · Build</span>
                    <span>Illustrative preview</span>
                  </div>
                </div>

                <div class="flow-showcase-mode-list" aria-label="Working modes">
                  ${FLOW_SHOWCASE_NODES.map((node) => `
                    <button type="button" class="fs-mode-card ${node.id === initial.id ? "is-active" : ""}" data-fs-mode-select="${node.id}" aria-pressed="${node.id === initial.id ? "true" : "false"}">
                      <span class="fs-mode-dot" style="background:${node.accent}"></span>
                      <div><b>${node.label}</b><p>${node.description}</p></div>
                    </button>
                  `).join("")}
                </div>
              </div>
            </div>
          </section>

          <section class="flow-showcase-section flow-showcase-capabilities" id="flow-showcase-capabilities">
            <div class="flow-showcase-section-heading">
              <p class="flow-showcase-kicker"><span class="fs-kicker-dot"></span> WHAT FLOW CAN HELP WITH</p>
              <h2><span class="fs-h1-bright">One assistant.</span><br><em>Different ways to work.</em></h2>
              <p>Bring the task. Choose the context. Flow adapts its approach to what you are trying to get done.</p>
            </div>
            <div class="flow-showcase-capability-grid">
              <article class="flow-showcase-capability">
                <span class="fs-corner-plus" aria-hidden="true">+</span>
                <span class="flow-showcase-icon"><i class="fa-solid fa-globe" aria-hidden="true"></i></span>
                <h3>Research and verify</h3>
                <p>Use Web mode to look up current information, explore a subject, compare options and ground research answers in sources.</p>
                <small>WEB RESEARCH</small>
              </article>
              <article class="flow-showcase-capability">
                <span class="fs-corner-plus" aria-hidden="true">+</span>
                <span class="flow-showcase-icon"><i class="fa-solid fa-code" aria-hidden="true"></i></span>
                <h3>Plan, write and build</h3>
                <p>Shape rough ideas into clear plans, explain difficult concepts, draft content, write code and work through debugging problems.</p>
                <small>IDEAS TO IMPLEMENTATION</small>
              </article>
              <article class="flow-showcase-capability">
                <span class="fs-corner-plus" aria-hidden="true">+</span>
                <span class="flow-showcase-icon"><i class="fa-solid fa-layer-group" aria-hidden="true"></i></span>
                <h3>Understand your SP-Flow space</h3>
                <p>With Work with in-app enabled, Flow can use your current page, available tools, project details and relevant file information as context.</p>
                <small>APP-AWARE HELP</small>
              </article>
              <article class="flow-showcase-capability">
                <span class="fs-corner-plus" aria-hidden="true">+</span>
                <span class="flow-showcase-icon"><i class="fa-solid fa-paperclip" aria-hidden="true"></i></span>
                <h3>Bring your context</h3>
                <p>Use supported file attachments and connect up to three previous conversations when you want Flow to build on material you already have.</p>
                <small>FILES AND CHAT HISTORY</small>
              </article>
            </div>
          </section>

          <section class="flow-showcase-section flow-showcase-how" id="flow-showcase-how">
            <div class="flow-showcase-section-heading">
              <p class="flow-showcase-kicker"><span class="fs-kicker-dot"></span> HOW TO USE IT</p>
              <h2><span class="fs-h1-bright">Start naturally.</span><br><em>Refine as you go.</em></h2>
              <p>You do not need special commands. Explain what you want in your own words, then guide the conversation toward the result.</p>
            </div>
            <div class="flow-showcase-steps">
              <article class="flow-showcase-step">
                <span>01</span><div><h3>Describe the outcome</h3><p>Tell Flow what you want to understand, create or solve. Include your goal and any limits that matter.</p></div>
              </article>
              <article class="flow-showcase-step">
                <span>02</span><div><h3>Choose the right modes</h3><p>Turn on Web, Work with in-app, DeepThink, Flow State or Innovate when they fit the task. You can combine modes.</p></div>
              </article>
              <article class="flow-showcase-step">
                <span>03</span><div><h3>Add useful context</h3><p>Attach a supported file, connect an earlier chat or enable app context so the answer is based on the material that matters.</p></div>
              </article>
              <article class="flow-showcase-step">
                <span>04</span><div><h3>Keep the conversation moving</h3><p>Ask follow-up questions, request alternatives, check sources or refine the result. Confirm any in-app action before it is carried out.</p></div>
              </article>
            </div>
          </section>

          <section class="flow-showcase-access" id="flow-showcase-access">
            <div class="flow-showcase-access-icon"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i></div>
            <div>
              <p class="flow-showcase-kicker"><span class="fs-kicker-dot"></span> FULL FLOW ACCESS</p>
              <h2>More context. More capability.</h2>
              <p>Sign in or create a member account through <strong>Profile → Full Flow AI access</strong> to unlock the full cloud model, live research and file-aware analysis. The local profile remains available, but its guidance is not the full cloud AI experience.</p>
            </div>
          </section>

          <section class="flow-showcase-final">
            <img class="fs-final-orb-bg" src="${FLOW_SHOWCASE_ORB_GIF}" alt="" aria-hidden="true" />
            <p class="flow-showcase-kicker"><span class="fs-kicker-dot"></span> YOUR NEXT IDEA STARTS HERE</p>
            <h2>What are you thinking about?</h2>
            <p>Bring a question, a challenge or something you want to make. Start a conversation with Flow.</p>
            <button type="button" class="flow-showcase-primary flow-showcase-final-button" data-flow-showcase-chat>
              <span>Have a chat</span><i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
            </button>
          </section>
        </main>

        <footer class="flow-showcase-footer"><span>SP-FLOW</span><span>Flow AI · A space to think, research and create.</span></footer>
      </div>
    </div>`;
}

export const flowShowcaseRoute = {
  parentTab: "dev",
  cacheable: false,
  render: () => renderFlowShowcaseHTML(),
  mount: (page, { navigate, back }) => {
    page.querySelector("[data-flow-showcase-back]")?.addEventListener("click", () => back());
    page.querySelectorAll("[data-flow-showcase-chat]").forEach((button) => {
      button.addEventListener("click", () => navigate("dev/shawn-chat", {}, { triggerEl: button }));
    });
    page.querySelector("[data-flow-showcase-scroll]")?.addEventListener("click", () => {
      page.querySelector("#flow-showcase-how")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    page.querySelectorAll("[data-flow-showcase-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-flow-showcase-jump");
        if (target) page.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    const showcaseRoot = page.querySelector(".flow-showcase-page");
    const heroStage = page.querySelector("#flow-hero-stage");
    const orbTrigger = page.querySelector("#fs-hero-orb-trigger");
    const bpCanvas = page.querySelector("#fs-blueprint-canvas");
    const bpGrid = page.querySelector(".fs-blueprint-grid");
    const bpCode = page.querySelector("#fs-bp-code");
    const bpCoords = page.querySelector("#fs-bp-coords");
    const previewModeLabel = page.querySelector("#fs-preview-mode-label");
    const previewPrompt = page.querySelector("#fs-preview-prompt");
    const previewTitle = page.querySelector("#fs-preview-answer-title");
    const previewBody = page.querySelector("#fs-preview-answer-body");
    const targetRing = page.querySelector(".fs-bp-target-ring");

    const activateNode = (nodeId) => {
      const node = resolveFlowShowcaseNode(nodeId);
      if (!node || !showcaseRoot) return;
      showcaseRoot.setAttribute("data-fs-active-node", node.id);
      showcaseRoot.style.setProperty("--bp-accent", node.accent);
      if (bpCode) bpCode.textContent = node.code;
      if (previewModeLabel) previewModeLabel.textContent = `${node.label} · ${node.code}`;
      if (previewPrompt) previewPrompt.textContent = node.prompt;
      if (previewTitle) previewTitle.textContent = node.answerTitle;
      if (previewBody) previewBody.textContent = node.answerBody;
      if (targetRing) {
        targetRing.setAttribute("cx", String(node.pinX));
        targetRing.setAttribute("cy", String(node.pinY));
      }
      page.querySelectorAll("[data-fs-pin]").forEach((pin) => {
        pin.classList.toggle("is-active", pin.getAttribute("data-fs-pin") === node.id);
      });
      page.querySelectorAll("[data-fs-mode-select]").forEach((btn) => {
        const active = btn.getAttribute("data-fs-mode-select") === node.id;
        btn.classList.toggle("is-active", active);
        if (btn.hasAttribute("aria-pressed")) btn.setAttribute("aria-pressed", active ? "true" : "false");
        if (btn.hasAttribute("aria-selected")) btn.setAttribute("aria-selected", active ? "true" : "false");
      });
      page.querySelectorAll("[data-fs-stage-select]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.getAttribute("data-fs-stage-select") === node.id);
      });
    };

    page.querySelectorAll("[data-fs-mode-select], [data-fs-stage-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-fs-mode-select") || btn.getAttribute("data-fs-stage-select");
        activateNode(id);
      });
    });

    page.querySelectorAll("[data-fs-pin]").forEach((pin) => {
      pin.addEventListener("click", () => activateNode(pin.getAttribute("data-fs-pin")));
    });

    page.querySelectorAll("[data-fs-layer-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const layerId = btn.getAttribute("data-fs-layer-btn") || "mesh";
        if (bpGrid) bpGrid.setAttribute("data-fs-layer", layerId);
        page.querySelectorAll("[data-fs-layer-btn]").forEach((item) => {
          const active = item === btn;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });

    let pulseTimer = null;
    orbTrigger?.addEventListener("click", () => {
      orbTrigger.classList.remove("is-pulsing");
      void orbTrigger.offsetWidth;
      orbTrigger.classList.add("is-pulsing");
      if (pulseTimer) clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => orbTrigger.classList.remove("is-pulsing"), 950);
      const current = showcaseRoot?.getAttribute("data-fs-active-node") || "deepthink";
      const idx = FLOW_SHOWCASE_NODES.findIndex((n) => n.id === current);
      const next = FLOW_SHOWCASE_NODES[(idx + 1) % FLOW_SHOWCASE_NODES.length];
      activateNode(next.id);
    });

    const handlePointerParallax = (el, onMove) => {
      if (!el) return;
      el.addEventListener("pointermove", (e) => {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        onMove(computeShowcasePointerTilt(e.clientX, e.clientY, rect));
      });
      el.addEventListener("pointerleave", () => {
        onMove({ nx: 0, ny: 0, pctX: 50, pctY: 50 });
      });
    };

    handlePointerParallax(heroStage, ({ nx, ny }) => {
      heroStage?.style.setProperty("--fs-mx", String(nx));
      heroStage?.style.setProperty("--fs-my", String(ny));
    });

    handlePointerParallax(bpCanvas, ({ nx, ny, pctX, pctY }) => {
      bpCanvas?.style.setProperty("--bx", String(nx));
      bpCanvas?.style.setProperty("--by", String(ny));
      if (bpCoords) bpCoords.textContent = `X: ${pctX.toFixed(1)}% · Y: ${pctY.toFixed(1)}%`;
    });
  },
};
