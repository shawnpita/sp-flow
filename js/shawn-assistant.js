// js/shawn-assistant.js — Shawn the AI Guide Assistant with 3D Realistic Asset Avatar, Left-Side Speech Guidance, and Dev Chat Page

// Resolve the avatar relative to this file, not to the domain root. A root-relative
// "/assets/..." path breaks on GitHub Pages (the app lives under /sp-flow/) and the
// image itself sits in public/assets/. This works on Pages, localhost and any base path.
const SHAWN_AVATAR = new URL(
  "../public/assets/aistudio/673618b0-5545-43ab-b7c3-752a735a1f7a_removalai_preview_a17b1336.png",
  import.meta.url
).href;

export function initShawnAssistant() {
  if (document.getElementById("shawn-assistant-root")) return;

  const root = document.createElement("div");
  root.id = "shawn-assistant-root";
  root.innerHTML = `
    <div id="shawn-widget" class="shawn-widget" aria-label="Shawn AI Assistant" role="button" tabindex="0">
      <div id="shawn-head" class="shawn-head-3d">
        <img src="${SHAWN_AVATAR}" alt="Shawn 3D Avatar" class="shawn-avatar-3d-img" />
      </div>
      <div id="shawn-speech-bubble" class="shawn-speech-bubble-left" style="display:none;" aria-live="polite"></div>
    </div>

    <div id="shawn-chat-panel" class="shawn-chat-panel" aria-hidden="true" inert>
      <div class="shawn-chat-header">
        <div class="shawn-chat-title-wrap">
          <div class="shawn-avatar-mini-3d">
            <img src="${SHAWN_AVATAR}" alt="Shawn" />
          </div>
          <div>
            <h3>Shawn AI Guide</h3>
            <span class="shawn-chat-subtitle">Step-by-step guidance & click-to-destination</span>
          </div>
        </div>
        <button type="button" id="shawn-chat-close" class="shawn-chat-close" aria-label="Close chat"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div id="shawn-chat-messages" class="shawn-chat-messages" role="log" aria-live="polite">
        <div class="shawn-msg assistant">
          <div class="shawn-msg-text">Hey there! I'm Shawn. I'll guide you step-by-step across SP Flow. Click any prompt below or ask me what to do next, and I'll highlight the destination for you!</div>
        </div>
      </div>
      <div class="shawn-chat-suggestions">
        <button type="button" class="shawn-chip" data-shawn-ask="Create a new project">1. Create Project</button>
        <button type="button" class="shawn-chip" data-shawn-ask="Open Audio Remix Studio">2. Audio Studio</button>
        <button type="button" class="shawn-chip" data-shawn-ask="Explore Saved Tools">3. Explore Saved</button>
        <button type="button" class="shawn-chip" data-shawn-ask="Open Studio Room">4. Studio Room</button>
      </div>
      <div class="shawn-chat-input-bar">
        <button type="button" id="shawn-mic-btn" class="shawn-mic-btn" title="Enable Microphone & Talk" aria-label="Enable Microphone"><i class="fa-solid fa-microphone"></i></button>
        <input type="text" id="shawn-chat-input" placeholder="Ask Shawn where to go next..." autocomplete="off" />
        <button type="button" id="shawn-send-btn" class="shawn-send-btn" aria-label="Send message"><i class="fa-solid fa-paper-plane"></i></button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  injectShawnStyles();
  setupShawnInteractions();
}

function injectShawnStyles() {
  if (document.getElementById("shawn-assistant-styles")) return;
  const style = document.createElement("style");
  style.id = "shawn-assistant-styles";
  style.textContent = `
    #shawn-assistant-root {
      position: fixed;
      z-index: 2500;
      pointer-events: none;
    }
    .shawn-widget {
      position: fixed;
      bottom: 24px;
      right: 24px;
      width: 72px;
      height: 72px;
      pointer-events: auto;
      cursor: pointer;
      z-index: 2501;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.3s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .shawn-widget:hover {
      transform: scale(1.12) translateY(-4px);
    }
    .shawn-head-3d {
      position: relative;
      width: 66px;
      height: 66px;
      border-radius: 50%;
      background: linear-gradient(135deg, rgba(255,255,255,0.9), rgba(240,245,255,0.7));
      border: 2.5px solid rgba(255, 255, 255, 0.95);
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.32), inset 0 2px 6px rgba(255,255,255,0.8);
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      transform-origin: center center;
      transition: transform 0.12s ease-out;
    }
    .shawn-avatar-3d-img {
      width: 110%;
      height: 110%;
      object-fit: cover;
      transform: scale(1.08) translateY(3px);
      filter: drop-shadow(0 4px 8px rgba(0,0,0,0.25));
    }
    /* SPEECH BUBBLE ON THE LEFT SIDE OF SHAWN'S HEAD */
    .shawn-speech-bubble-left {
      position: absolute;
      top: 50%;
      right: calc(100% + 16px);
      transform: translateY(-50%);
      width: max-content;
      max-width: 260px;
      padding: 10px 14px;
      background: rgba(15, 23, 42, 0.94);
      backdrop-filter: blur(20px);
      color: #fff;
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.4;
      border-radius: 14px;
      box-shadow: 0 12px 30px rgba(0,0,0,0.3);
      border: 1px solid rgba(255,255,255,0.22);
      z-index: 2502;
      animation: shawnPopLeft 0.22s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .shawn-speech-bubble-left::after {
      content: "";
      position: absolute;
      top: 50%;
      left: 100%;
      transform: translateY(-50%);
      border-width: 7px;
      border-style: solid;
      border-color: transparent transparent transparent rgba(15, 23, 42, 0.94);
    }
    @keyframes shawnPopLeft {
      from { opacity: 0; transform: translateY(-50%) translateX(8px) scale(0.95); }
      to { opacity: 1; transform: translateY(-50%) translateX(0) scale(1); }
    }

    /* CHAT PANEL */
    .shawn-chat-panel {
      position: fixed;
      top: 12px;
      left: 12px;
      bottom: 12px;
      width: min(92vw, 410px);
      background: var(--glass-surface, rgba(255,255,255,0.9));
      backdrop-filter: blur(36px) saturate(190%);
      -webkit-backdrop-filter: blur(36px) saturate(190%);
      border: 1px solid var(--glass-border, rgba(255,255,255,0.72));
      box-shadow: var(--glass-shadow, 0 20px 50px rgba(15,23,42,0.25));
      border-radius: 28px;
      z-index: 2600;
      display: flex;
      flex-direction: column;
      pointer-events: auto;
      transform: translate3d(-110%, 0, 0);
      opacity: 0;
      visibility: hidden;
      transition: transform 0.45s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.35s ease, visibility 0.35s ease;
    }
    .shawn-chat-panel.shawn-chat-open {
      transform: translate3d(0, 0, 0);
      opacity: 1;
      visibility: visible;
    }
    .shawn-chat-header {
      padding: 18px 20px;
      border-bottom: 1px solid rgba(148,163,184,0.2);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .shawn-chat-title-wrap {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .shawn-avatar-mini-3d {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      background: linear-gradient(135deg, #fc7a00, #ffb347);
      overflow: hidden;
      border: 2px solid #fff;
      box-shadow: 0 4px 12px rgba(252,122,0,0.35);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .shawn-avatar-mini-3d img {
      width: 120%;
      height: 120%;
      object-fit: cover;
      transform: translateY(2px);
    }
    .shawn-chat-title-wrap h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: -0.2px;
    }
    .shawn-chat-subtitle {
      font-size: 11.5px;
      color: var(--ink-secondary, #64748b);
    }
    .shawn-chat-close {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 1px solid rgba(148,163,184,0.25);
      background: rgba(148,163,184,0.12);
      color: inherit;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.25s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .shawn-chat-close:hover {
      transform: rotate(90deg) scale(1.05);
    }
    .shawn-chat-messages {
      flex: 1;
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scrollbar-width: thin;
    }
    .shawn-msg {
      display: flex;
      max-width: 86%;
    }
    .shawn-msg.assistant { align-self: flex-start; }
    .shawn-msg.user { align-self: flex-end; }
    .shawn-msg-text {
      padding: 12px 14px;
      border-radius: 18px;
      font-size: 13.5px;
      line-height: 1.45;
    }
    .shawn-msg.assistant .shawn-msg-text {
      background: rgba(148,163,184,0.14);
      color: var(--ink-primary, #0f172a);
      border-top-left-radius: 4px;
    }
    .hmpg-dark-mode .shawn-msg.assistant .shawn-msg-text {
      background: rgba(255,255,255,0.08);
      color: #f8fafc;
    }
    .shawn-msg.user .shawn-msg-text {
      background: #fc7a00;
      color: #fff;
      border-top-right-radius: 4px;
      box-shadow: 0 4px 12px rgba(252,122,0,0.25);
    }
    .shawn-chat-suggestions {
      padding: 8px 16px;
      display: flex;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .shawn-chat-suggestions::-webkit-scrollbar { display: none; }
    .shawn-chip {
      background: rgba(59,130,246,0.12);
      border: 1px solid rgba(59,130,246,0.25);
      color: var(--ink-primary, #0f172a);
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.2s ease, transform 0.2s ease;
    }
    .hmpg-dark-mode .shawn-chip {
      color: #f8fafc;
      background: rgba(56,189,248,0.12);
      border-color: rgba(56,189,248,0.28);
    }
    .shawn-chip:hover {
      background: rgba(59,130,246,0.22);
      transform: translateY(-1px);
    }
    .shawn-chat-input-bar {
      padding: 14px 16px;
      border-top: 1px solid rgba(148,163,184,0.2);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .shawn-mic-btn {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: 1px solid rgba(148,163,184,0.3);
      background: rgba(148,163,184,0.1);
      color: inherit;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
      flex-shrink: 0;
    }
    .shawn-mic-btn.is-active {
      background: #ef4444;
      color: #fff;
      border-color: #ef4444;
      animation: shawnMicPulse 1.5s infinite;
    }
    @keyframes shawnMicPulse {
      0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.4); }
      70% { box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
      100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
    }
    .shawn-chat-input-bar input {
      flex: 1;
      padding: 10px 14px;
      border-radius: 999px;
      border: 1px solid rgba(148,163,184,0.3);
      background: rgba(255,255,255,0.6);
      color: inherit;
      font-size: 13.5px;
      outline: none;
    }
    .hmpg-dark-mode .shawn-chat-input-bar input { background: rgba(255,255,255,0.08); }
    .shawn-send-btn {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: none;
      background: #fc7a00;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(252,122,0,0.3);
      flex-shrink: 0;
      transition: transform 0.2s ease;
    }
    .shawn-send-btn:hover { transform: scale(1.06); }

    /* HIGHLIGHT NEEDED NEXT MOVE ANIMATION */
    .shawn-highlight-move {
      position: relative;
      animation: shawnHighlightPulse 1.8s ease-in-out infinite !important;
      z-index: 100 !important;
    }
    @keyframes shawnHighlightPulse {
      0% { box-shadow: 0 0 0 0 rgba(252, 122, 0, 0.8), 0 0 0 0 rgba(59, 130, 246, 0.8); }
      70% { box-shadow: 0 0 0 16px rgba(252, 122, 0, 0), 0 0 0 28px rgba(59, 130, 246, 0); }
      100% { box-shadow: 0 0 0 0 rgba(252, 122, 0, 0), 0 0 0 0 rgba(59, 130, 246, 0); }
    }

    @media screen and (max-width: 767px) {
      .shawn-widget {
        bottom: 72px;
        right: 16px;
        width: 62px;
        height: 62px;
      }
      .shawn-head-3d {
        width: 56px;
        height: 56px;
      }
      .shawn-chat-panel {
        top: auto;
        bottom: 0;
        left: 0;
        right: 0;
        width: 100%;
        height: 78vh;
        border-bottom-left-radius: 0;
        border-bottom-right-radius: 0;
        transform: translate3d(0, 110%, 0);
      }
      .shawn-chat-panel.shawn-chat-open {
        transform: translate3d(0, 0, 0);
      }
    }
  `;
  document.head.appendChild(style);
}

function setupShawnInteractions() {
  const widget = document.getElementById("shawn-widget");
  const head = document.getElementById("shawn-head");
  const speechBubble = document.getElementById("shawn-speech-bubble");
  const chatPanel = document.getElementById("shawn-chat-panel");
  const chatClose = document.getElementById("shawn-chat-close");
  const chatInput = document.getElementById("shawn-chat-input");
  const sendBtn = document.getElementById("shawn-send-btn");
  const micBtn = document.getElementById("shawn-mic-btn");
  const messagesEl = document.getElementById("shawn-chat-messages");

  if (!widget || !head) return;

  // 3D Tilt & Physics tracking on pointer move
  window.addEventListener("pointermove", (e) => {
    const rect = head.getBoundingClientRect();
    const hx = rect.left + rect.width / 2;
    const hy = rect.top + rect.height / 2;
    const dx = e.clientX - hx;
    const dy = e.clientY - hy;
    const rx = (dy / window.innerHeight) * -18;
    const ry = (dx / window.innerWidth) * 18;

    head.style.transform = `translate3d(${dx * 0.02}px, ${dy * 0.02}px, 0) rotateX(${rx}deg) rotateY(${ry}deg)`;
  });

  // Hover guidance with speech bubble on the left of Shawn
  const interactiveSelector = "button, a, [data-go], .hmpg-tool-card, .hmpg-category-item";
  document.addEventListener("pointerenter", (e) => {
    if (window.matchMedia("(max-width: 767px)").matches) return;
    const target = e.target.closest(interactiveSelector);
    if (!target || target.closest("#shawn-assistant-root")) return;

    const useText = getButtonUseDescription(target);
    if (useText && speechBubble) {
      speechBubble.textContent = `Shawn: Click here to ${useText}`;
      speechBubble.style.display = "block";
    }
  }, true);

  document.addEventListener("pointerleave", (e) => {
    if (window.matchMedia("(max-width: 767px)").matches) return;
    const target = e.target.closest(interactiveSelector);
    if (target && speechBubble) {
      speechBubble.style.display = "none";
    }
  }, true);

  widget.addEventListener("click", async () => {
    await requestMicrophoneAndOpenChat();
  });

  chatClose?.addEventListener("click", () => {
    chatPanel.classList.remove("shawn-chat-open");
    chatPanel.inert = true;
    chatPanel.setAttribute("aria-hidden", "true");
  });

  const handleSend = () => {
    const text = chatInput?.value?.trim();
    if (!text) return;
    appendMessage(text, "user");
    chatInput.value = "";
    processShawnAIResponse(text);
  };

  sendBtn?.addEventListener("click", handleSend);
  chatInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSend();
  });

  document.querySelectorAll("[data-shawn-ask]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const q = btn.getAttribute("data-shawn-ask");
      if (q) {
        appendMessage(q, "user");
        processShawnAIResponse(q);
      }
    });
  });

  micBtn?.addEventListener("click", async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micBtn.classList.add("is-active");
      appendMessage("Microphone active! I'm listening to your guidance needs.", "assistant");
      setTimeout(() => stream.getTracks().forEach((t) => t.stop()), 2000);
    } catch {
      appendMessage("Microphone unavailable, but you can type or click destinations below!", "assistant");
    }
  });

  async function requestMicrophoneAndOpenChat() {
    chatPanel.inert = false;
    chatPanel.removeAttribute("aria-hidden");
    chatPanel.classList.add("shawn-chat-open");
    setTimeout(() => chatInput?.focus(), 100);

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micBtn?.classList.add("is-active");
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch {
      // ignore
    }
  }

  function appendMessage(text, sender) {
    if (!messagesEl) return;
    const div = document.createElement("div");
    div.className = `shawn-msg ${sender}`;
    div.innerHTML = `<div class="shawn-msg-text">${escapeHtml(text)}</div>`;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function processShawnAIResponse(query) {
    const q = query.toLowerCase();
    let reply = "I'm routing you to your destination...";
    let selector = null;

    if (q.includes("project") || q.includes("new") || q.includes("create")) {
      reply = "Step 1: Click the highlighted 'New Project' button to start your project!";
      selector = '[data-go="room/create"], .hmpg-hd-bag, [data-page="room/create"]';
    } else if (q.includes("audio") || q.includes("music") || q.includes("remix")) {
      reply = "Step 2: Click the highlighted Audio Remix Studio tool card to enter the audio suite.";
      selector = '[data-tool-id="audio-studio"], [data-go*="audio-studio"]';
    } else if (q.includes("explore") || q.includes("saved")) {
      reply = "Explore Hub & Saved: Click the highlighted Explore button to view saved tools.";
      selector = '[data-action="explore"], [data-page="explore"]';
    } else if (q.includes("room")) {
      reply = "Studio Room: Click to open your multi-tool workspace.";
      selector = '[data-action="heavyduty"], [data-page="room"]';
    } else {
      reply = "Check out the Dev Lab / Den section for a dedicated Shawn Chat page, or search tools above!";
      selector = '#hmpg-search-input';
    }

    setTimeout(() => {
      appendMessage(reply, "assistant");
      if (selector) highlightTargetElement(selector);
    }, 450);
  }

  function highlightTargetElement(selector) {
    document.querySelectorAll(".shawn-highlight-move").forEach((el) => el.classList.remove("shawn-highlight-move"));
    const el = document.querySelector(selector);
    if (el) {
      el.classList.add("shawn-highlight-move");
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function getButtonUseDescription(el) {
    if (el.dataset.go) return `go to ${el.dataset.go}`;
    if (el.dataset.action === "explore") return "explore categories & saved items";
    if (el.dataset.action === "heavyduty") return "open Studio Room workspace";
    if (el.dataset.action === "bag") return "create a new project";
    if (el.classList.contains("hmpg-tool-card")) return "launch this tool";
    return "click to proceed";
  }

  function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
}

// Dedicated Dev Section Shawn Chat Page Route
export const devShawnChatRoute = {
  parentTab: "dev",
  render: () => `
    <header class="pg-header">
      <button type="button" class="pg-back-btn" data-go="dev" aria-label="Back to Dev"><i class="fa-solid fa-arrow-left"></i></button>
      <div><h1 class="pg-title">Shawn AI Den Chat</h1><p class="pg-sub">Dedicated dev-room chat & step-by-step navigation guidance</p></div>
    </header>
    <section class="pg-section" style="max-width:760px; margin:0 auto; padding:20px;">
      <div class="pg-card" style="padding:24px; display:flex; flex-direction:column; gap:16px;">
        <div style="display:flex; align-items:center; gap:16px;">
          <div style="width:64px; height:64px; border-radius:50%; background:linear-gradient(135deg,#fc7a00,#ffb347); overflow:hidden; border:2px solid #fff; box-shadow:0 8px 20px rgba(252,122,0,0.3);">
            <img src="${SHAWN_AVATAR}" alt="Shawn" style="width:120%; height:120%; object-fit:cover; transform:translateY(3px);" />
          </div>
          <div>
            <h2 style="margin:0 0 4px; font-size:20px;">Shawn AI Den Assistant</h2>
            <p style="margin:0; color:var(--ink-secondary); font-size:13.5px;">Ask questions, inspect app routes, or trigger step-by-step UI highlights.</p>
          </div>
        </div>
        <hr class="pg-divider" />
        <div id="dev-shawn-log" style="height:320px; overflow-y:auto; background:rgba(0,0,0,0.04); border-radius:16px; padding:16px; display:flex; flex-direction:column; gap:12px;">
          <div class="shawn-msg assistant"><div class="shawn-msg-text">Welcome to the Den! I am Shawn. Use this dedicated space to plan your next app build steps, test voice/text queries, and jump straight to any studio tool.</div></div>
        </div>
        <div style="display:flex; gap:10px;">
          <input type="text" id="dev-shawn-input" placeholder="Ask Shawn a guidance question..." style="flex:1; padding:12px 16px; border-radius:999px; border:1px solid rgba(148,163,184,0.3); background:rgba(255,255,255,0.6); font-size:14px; outline:none;" />
          <button type="button" id="dev-shawn-send" style="padding:0 20px; border-radius:999px; border:none; background:#fc7a00; color:#fff; font-weight:600; cursor:pointer;"><i class="fa-solid fa-paper-plane"></i> Send</button>
        </div>
      </div>
    </section>
  `,
  mount: (page) => {
    const input = page.querySelector("#dev-shawn-input");
    const send = page.querySelector("#dev-shawn-send");
    const log = page.querySelector("#dev-shawn-log");

    const submit = () => {
      const val = input?.value?.trim();
      if (!val || !log) return;
      const uMsg = document.createElement("div");
      uMsg.className = "shawn-msg user";
      uMsg.innerHTML = `<div class="shawn-msg-text">${val}</div>`;
      log.appendChild(uMsg);
      input.value = "";
      log.scrollTop = log.scrollHeight;

      setTimeout(() => {
        const aMsg = document.createElement("div");
        aMsg.className = "shawn-msg assistant";
        aMsg.innerHTML = `<div class="shawn-msg-text">Den Guidance: I've noted "${val}". To proceed, use the top navigation or explore categories to click your destination!</div>`;
        log.appendChild(aMsg);
        log.scrollTop = log.scrollHeight;
      }, 500);
    };

    send?.addEventListener("click", submit);
    input?.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  }
};
