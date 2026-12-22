import { execFileSync } from "node:child_process";
import fs from "node:fs";

const run = (code) => execFileSync("playwright-cli", ["run-code", code], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });

execFileSync("playwright-cli", ["open", "http://localhost:3000/html/frontend/index.html"], { stdio: "inherit" });
try {
  const raw = run(`async (page) => {
    let step = "init";
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => {
        localStorage.setItem("sp_profile", JSON.stringify({ name: "Alex Studio", email: "alex@spflow.app", handle: "alex" }));
        localStorage.setItem("sp_appearance_v1", "dark");
        localStorage.setItem("sp_appearance", "dark");
        localStorage.setItem("sp_flow_conversations_v1", JSON.stringify({ activeChatId: "", conversations: [] }));
        localStorage.setItem("sp_projects_meta", JSON.stringify([
          {
            id: "proj-verify-cs",
            name: "Studio Session Pro",
            description: "Studio verification project",
            toolIds: [],
            updatedAt: Date.now()
          }
        ]));
      });

      // 1. Flow AI desktop empty state + scrollbars + frosted back button
      step = "flow-desktop";
      await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(".flow-empty-wordmark", { timeout: 15000 });
      await page.waitForTimeout(700);
      await page.evaluate(() => {
        document.documentElement.classList.add("hmpg-dark-mode");
        document.body.classList.add("hmpg-dark-mode");
      });
      await page.waitForTimeout(300);

      const cdp = await page.context().newCDPSession(page);
      const shotDesktop = (await cdp.send("Page.captureScreenshot", { format: "png" })).data;

      const flowCheck = await page.evaluate(() => {
        const wm = document.querySelector(".flow-empty-wordmark");
        const chatSection = document.querySelector(".flow-chat-section");
        const chatLog = document.querySelector(".flow-chat-log");
        const backBtn = document.querySelector(".pg-back-btn");
        const rect = wm ? wm.getBoundingClientRect() : null;
        return {
          text: wm ? wm.textContent.trim() : null,
          hasMisty: wm ? wm.classList.contains("is-misty") : null,
          hasMistyBackdrop: !!document.querySelector(".flow-misty-backdrop"),
          wordmarkBox: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right) } : null,
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
          flowScrollbarSection: chatSection ? getComputedStyle(chatSection).scrollbarWidth : null,
          flowScrollbarLog: chatLog ? getComputedStyle(chatLog).scrollbarWidth : null,
          rootScrollbar: getComputedStyle(document.documentElement).scrollbarWidth,
          hasBackBtn: !!backBtn,
          backBtnBackdrop: backBtn ? (getComputedStyle(backBtn).backdropFilter || getComputedStyle(backBtn).webkitBackdropFilter) : null
        };
      });

      // 2. Flow AI mobile 390x844 empty state check
      step = "flow-mobile";
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(600);
      const shotMobile = (await cdp.send("Page.captureScreenshot", { format: "png" })).data;
      const mobileCheck = await page.evaluate(() => {
        const wm = document.querySelector(".flow-empty-wordmark");
        const rect = wm ? wm.getBoundingClientRect() : null;
        return {
          text: wm ? wm.textContent.trim() : null,
          hasMisty: wm ? wm.classList.contains("is-misty") : null,
          wordmarkBox: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right) } : null,
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 1
        };
      });

      // 3. Profile page desktop scrollbars hidden
      step = "profile-desktop";
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => { location.hash = "#profile"; });
      await page.waitForSelector(".pg-profile", { timeout: 15000 });
      await page.waitForTimeout(450);
      const profileCheck = await page.evaluate(() => {
        const pageEl = document.querySelector(".pg-page");
        const prof = document.querySelector(".pg-profile");
        const side = document.querySelector(".pg-profile-side");
        return {
          htmlSb: getComputedStyle(document.documentElement).scrollbarWidth,
          pageSb: pageEl ? getComputedStyle(pageEl).scrollbarWidth : null,
          profileSb: prof ? getComputedStyle(prof).scrollbarWidth : null,
          sideSb: side ? getComputedStyle(side).scrollbarWidth : null
        };
      });

      // 4. Creative Suite normal vs fullscreen scrollbars
      step = "cs-nav";
      await page.evaluate(() => { location.hash = "#room/workspace?project=proj-verify-cs"; });
      step = "cs-wait-select";
      await page.waitForFunction(() => {
        const sel = document.querySelector("#pg-ws-attach-select");
        return (sel && sel.offsetParent !== null && Array.from(sel.options).some((o) => /creative suite/i.test(o.textContent || "")))
          || !!document.querySelector(".cs-editor");
      }, null, { timeout: 15000 });
      step = "cs-attach";
      const csOpt = await page.evaluate(() => {
        const hasEditor = !!document.querySelector(".cs-editor");
        const sel = document.querySelector("#pg-ws-attach-select");
        if (!sel) return { val: null, hasEditor };
        const opt = Array.from(sel.options).find((o) => /creative suite/i.test(o.textContent || ""));
        return { val: opt ? opt.value : null, hasEditor };
      });
      if (csOpt.val && !csOpt.hasEditor) {
        await page.selectOption("#pg-ws-attach-select", csOpt.val);
        await page.click("#pg-ws-attach-btn");
      }
      step = "cs-wait-editor";
      await page.waitForFunction(() => {
        const ed = document.querySelector(".cs-editor");
        return ed && ed.getBoundingClientRect().height > 100;
      }, null, { timeout: 15000 });
      await page.waitForTimeout(400);
      step = "cs-open-inspector";
      await page.evaluate(() => {
        const ws = document.querySelector(".cs-inspector-workspace");
        if (ws && ws.classList.contains("is-empty")) {
          const pill = document.querySelector(".cs-inspector-launchers .cs-action");
          if (pill) pill.click();
        }
      });
      await page.waitForFunction(() => !!document.querySelector(".cs-floating-body"), null, { timeout: 15000 });
      await page.waitForTimeout(500);
      const csNormalSb = await page.evaluate(() => {
        const el = document.querySelector(".cs-floating-body");
        return el ? getComputedStyle(el).scrollbarWidth : null;
      });
      step = "cs-fullscreen";
      const fsBtn = await page.$("[data-cs-fullscreen]");
      let csFsCheck = null;
      if (fsBtn) {
        await fsBtn.click();
        await page.waitForTimeout(350);
        csFsCheck = await page.evaluate(() => {
          const el = document.querySelector(".cs-floating-body");
          const ed = document.querySelector(".cs-editor");
          return {
            isFullscreen: ed ? ed.classList.contains("is-fullscreen") : false,
            sb: el ? getComputedStyle(el).scrollbarWidth : null
          };
        });
      }

      return "JSON_START" + JSON.stringify({ flowCheck, mobileCheck, profileCheck, csNormalSb, csFsCheck, shotDesktop, shotMobile }) + "JSON_END";
    } catch (err) {
      throw new Error("FAILED_AT_" + step + ": " + err.message);
    }
  }`);

  const m = raw.match(/JSON_START([\s\S]*?)JSON_END/);
  if (!m) throw new Error("Missing JSON marker in output: " + raw.slice(0, 500));
  let parsed;
  try {
    parsed = JSON.parse(m[1]);
  } catch {
    parsed = JSON.parse(JSON.parse('"' + m[1] + '"'));
  }
  fs.writeFileSync(".playwright-cli/turn8-flow-desktop.png", Buffer.from(parsed.shotDesktop, "base64"));
  fs.writeFileSync(".playwright-cli/turn8-flow-mobile.png", Buffer.from(parsed.shotMobile, "base64"));
  delete parsed.shotDesktop;
  delete parsed.shotMobile;
  console.log("VERIFICATION_RESULT:", JSON.stringify(parsed, null, 2));
} finally {
  try {
    console.log("CONSOLE_RESULT:", execFileSync("playwright-cli", ["console"], { encoding: "utf8" }));
  } catch {}
  execFileSync("playwright-cli", ["close"], { stdio: "inherit" });
}
