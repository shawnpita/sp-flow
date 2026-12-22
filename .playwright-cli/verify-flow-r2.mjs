import { execFileSync } from "node:child_process";

const run = (code) => execFileSync("playwright-cli", ["run-code", code], { encoding: "utf8" });

const payload = {
  activeChatId: "c-code-demo",
  conversations: [
    {
      id: "c-code-demo",
      title: "Flask API & JSON config",
      linkedChatIds: ["c-link-1", "c-link-2"],
      updatedAt: Date.now(),
      messages: [
        { role: "user", content: "Create a Flask user endpoint with diff changes and show a summary." },
        {
          role: "assistant",
          content: [
            "I updated the Flask route to return structured JSON user data instead of plain text.",
            "",
            "```python:main.py",
            "from flask import Flask, jsonify",
            "app = Flask(__name__)",
            "",
            "@app.route('/api/user')",
            "- def hello_world():",
            "-     return 'Hello, World'",
            "+ def get_user():",
            "+     return jsonify({'user_id': 1234, 'name': 'John'})",
            "",
            "if __name__ == '__main__':",
            "    app.run(debug=False)",
            "```",
            "",
            "```json:user.json",
            JSON.stringify({
              user_id: 1234,
              name: "John",
              role: "producer",
              active: true,
              projects: ["Midnight EP", "Vocal Suite"],
              studio: "SP-Flow",
              tier: "pro",
              region: "NL",
              updated: "2026-12-21",
              quota: 500,
              used: 42,
              alerts: false,
              theme: "dark",
              units: "C",
              verified: true,
              version: "2.1.0"
            }, null, 2),
            "```",
            "",
            "```bash:terminal.sh",
            "curl https://api.spflow.app/v1/users/1234",
            "```",
            "",
            "### Summary",
            "The new endpoint serves JSON payloads cleanly, with diffs highlighted and config stored in user.json.",
            "",
            "### Next Steps",
            "Open main.py or user.json in the Code Viewport on the right, or download them directly."
          ].join("\n")
        }
      ]
    },
    { id: "c-link-1", title: "Audio Remix Stem Plan", messages: [{ role: "user", content: "Plan stems" }, { role: "assistant", content: "Ready" }], linkedChatIds: [], updatedAt: Date.now() - 60000 },
    { id: "c-link-2", title: "Studio Mastering Checklist", messages: [{ role: "user", content: "Master tracks" }, { role: "assistant", content: "Ready" }], linkedChatIds: [], updatedAt: Date.now() - 120000 }
  ]
};

const emptyPayload = { activeChatId: "", conversations: [] };

execFileSync("playwright-cli", ["open", "http://localhost:3000/html/frontend/index.html"], { stdio: "inherit" });
try {
  // Batch 1: Empty state dark, light, mobile (wordmark & placement)
  console.log("EMPTY_STATES:", run(`async (page) => {
    const consoleErrors = [];
    page.on("pageerror", (e) => consoleErrors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate((data) => {
      localStorage.setItem("sp_profile", JSON.stringify({ name: "Alex Studio", email: "alex@spflow.app", handle: "alex" }));
      localStorage.setItem("sp_appearance_v1", "dark");
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify(data));
    }, ${JSON.stringify(emptyPayload)});
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-ai-den-page", { timeout: 10000 });
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
    });
    await page.waitForTimeout(350);
    const desktopDarkWordmark = await page.evaluate(() => {
      const el = document.querySelector(".flow-liquid-wordmark, .flow-empty-hero, .flow-liquid-svg");
      return el ? el.getBoundingClientRect().toJSON() : null;
    });
    await page.screenshot({ path: ".playwright-cli/flow-r2-desktop-empty-dark.png", animations: "disabled" });

    // Light mode
    await page.evaluate(() => {
      localStorage.setItem("sp_appearance_v1", "light");
      document.documentElement.classList.remove("hmpg-dark-mode");
      document.body.classList.remove("hmpg-dark-mode");
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: ".playwright-cli/flow-r2-desktop-empty-light.png", animations: "disabled" });

    // Mobile empty dark
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      localStorage.setItem("sp_appearance_v1", "dark");
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
    });
    await page.waitForTimeout(350);
    const mobileDarkWordmark = await page.evaluate(() => {
      const el = document.querySelector(".flow-liquid-wordmark, .flow-empty-hero, .flow-liquid-svg");
      return el ? el.getBoundingClientRect().toJSON() : null;
    });
    await page.screenshot({ path: ".playwright-cli/flow-r2-mobile-empty-dark.png", animations: "disabled" });

    return { desktopDarkWordmark, mobileDarkWordmark, consoleErrors };
  }`));

  // Batch 2: Code viewport + attached left rail + JSON + mobile
  console.log("CODE_AND_ATTACHED:", run(`async (page) => {
    const consoleErrors = [];
    page.on("pageerror", (e) => consoleErrors.push(e.message));
    await page.setViewportSize({ width: 1600, height: 920 });
    await page.evaluate((data) => {
      localStorage.setItem("sp_profile", JSON.stringify({ name: "Alex Studio", email: "alex@spflow.app", handle: "alex" }));
      localStorage.setItem("sp_appearance_v1", "dark");
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify(data));
    }, ${JSON.stringify(payload)});
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-ai-den-page", { timeout: 10000 });
    await page.waitForTimeout(900);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
    });
    await page.waitForTimeout(500);
    const state = await page.evaluate(() => {
      const previewBtn = document.querySelector('[data-flow-code-preview]');
      const previewFrame = document.querySelector('.flow-code-preview');
      const layout = document.querySelector('.flow-chat-layout');
      return {
        layoutClasses: layout?.className,
        layoutScrollWidth: layout?.scrollWidth,
        layoutClientWidth: layout?.clientWidth,
        docScrollWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        codeHidden: document.querySelector("#flow-code-viewport")?.hidden,
        codeTabs: document.querySelectorAll(".flow-code-tab").length,
        chips: document.querySelectorAll(".flow-code-chip").length,
        hasSummary: Boolean(document.querySelector(".flow-turn-summary")),
        diffLines: document.querySelectorAll(".flow-code-line.is-diff-add, .flow-code-line.is-diff-del").length,
        previewBtnDisplay: previewBtn ? getComputedStyle(previewBtn).display : null,
        previewBtnHidden: previewBtn?.hidden,
        previewFrameDisplay: previewFrame ? getComputedStyle(previewFrame).display : null,
        previewFrameHidden: previewFrame?.hidden,
        codeRect: document.querySelector("#flow-code-viewport")?.getBoundingClientRect().toJSON(),
        cardRect: document.querySelector("#flow-ai-card")?.getBoundingClientRect().toJSON(),
        railRect: document.querySelector(".flow-linked-rail")?.getBoundingClientRect().toJSON(),
        railHidden: document.querySelector(".flow-linked-rail")?.hidden,
        linkedChipsCount: document.querySelectorAll(".flow-linked-chip, .flow-linked-item, .flow-linked-card").length,
        cablePaths: document.querySelectorAll("#flow-code-cable-paths path").length,
        attachedCablePaths: document.querySelectorAll("#flow-cable-paths path").length,
        msgActions: document.querySelectorAll(".shawn-msg-actions").length
      };
    });
    await page.screenshot({ path: ".playwright-cli/flow-r2-desktop-code-attached.png", animations: "disabled" });

    // Switch to user.json tab
    await page.click('.flow-code-tab[data-flow-code-tab="user.json"]');
    await page.waitForTimeout(300);
    state.jsonExpandHidden = await page.evaluate(() => document.querySelector(".flow-code-expand-btn")?.hidden);
    state.jsonExpandText = await page.evaluate(() => document.querySelector(".flow-code-expand-btn")?.textContent?.trim());
    state.jsonPreviewBtnDisplay = await page.evaluate(() => {
      const b = document.querySelector('[data-flow-code-preview]');
      return b ? getComputedStyle(b).display : null;
    });
    state.jsonPreviewFrameDisplay = await page.evaluate(() => {
      const f = document.querySelector('.flow-code-preview');
      return f ? getComputedStyle(f).display : null;
    });
    await page.screenshot({ path: ".playwright-cli/flow-r2-desktop-code-json.png", animations: "disabled" });

    // Mobile code viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(350);
    await page.evaluate(() => document.querySelector("#flow-code-viewport")?.scrollIntoView({ behavior: "instant", block: "center" }));
    await page.waitForTimeout(250);
    state.mobileFileBarOverflow = await page.evaluate(() => {
      const bar = document.querySelector(".flow-code-file-bar");
      return bar ? { scrollWidth: bar.scrollWidth, clientWidth: bar.clientWidth } : null;
    });
    await page.screenshot({ path: ".playwright-cli/flow-r2-mobile-code.png", animations: "disabled" });
    state.consoleErrors = consoleErrors;
    return state;
  }`));
} finally {
  execFileSync("playwright-cli", ["close"], { stdio: "inherit" });
}
