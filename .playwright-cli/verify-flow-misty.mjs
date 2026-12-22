import { execFileSync } from "node:child_process";

const run = (code) => execFileSync("playwright-cli", ["run-code", code], { encoding: "utf8" });

execFileSync("playwright-cli", ["open", "http://localhost:3000/html/frontend/index.html"], { stdio: "inherit" });
try {
  console.log(run(`async (page) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      localStorage.setItem("sp_profile", JSON.stringify({ name: "Alex Studio", email: "alex@spflow.app", handle: "alex" }));
      localStorage.setItem("sp_appearance_v1", "dark");
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify({ activeChatId: "", conversations: [] }));
    });
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-empty-wordmark.is-misty", { timeout: 10000 });
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
    });
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => {
      const word = document.querySelector(".flow-empty-wordmark.is-misty")?.getBoundingClientRect().toJSON();
      const back = document.querySelector(".flow-ai-den-page .pg-back-btn");
      const backStyle = back ? getComputedStyle(back) : null;
      return {
        word,
        backRect: back?.getBoundingClientRect().toJSON(),
        backBackdrop: backStyle?.backdropFilter,
        backRadius: backStyle?.borderRadius,
        hasMistyLayers: document.querySelectorAll(".flow-misty-layer").length
      };
    });
    info.errors = errors;
    await page.screenshot({ path: ".playwright-cli/flow-misty-desktop-dark.png" });

    // Light mode
    await page.evaluate(() => {
      localStorage.setItem("sp_appearance_v1", "light");
      document.documentElement.classList.remove("hmpg-dark-mode");
      document.body.classList.remove("hmpg-dark-mode");
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: ".playwright-cli/flow-misty-desktop-light.png" });

    // Mobile dark mode
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      localStorage.setItem("sp_appearance_v1", "dark");
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: ".playwright-cli/flow-misty-mobile-dark.png" });

    return info;
  }`));
} finally {
  execFileSync("playwright-cli", ["close"], { stdio: "inherit" });
}
