import { execFileSync } from "node:child_process";

const run = (code) => execFileSync("playwright-cli", ["run-code", code], { encoding: "utf8" });

execFileSync("playwright-cli", ["open", "http://localhost:3000/html/frontend/index.html"], { stdio: "inherit" });
try {
  console.log(run(`async (page) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      localStorage.setItem("sp_profile", JSON.stringify({ name: "Alex Studio", email: "alex@spflow.app", handle: "alex" }));
      localStorage.setItem("sp_appearance_v1", "dark");
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify({ activeChatId: "", conversations: [] }));
    });
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-empty-wordmark.is-misty", { timeout: 10000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: ".playwright-cli/flow-misty-r2-desktop-dark.png" });

    // Mobile dark with fresh reload so no theme flash
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: ".playwright-cli/flow-misty-r2-mobile-dark.png" });

    // Light desktop fresh reload
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.setItem("sp_appearance_v1", "light"));
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-empty-wordmark.is-misty", { timeout: 10000 });
    await page.waitForTimeout(900);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.remove("hmpg-dark-mode");
      document.body.classList.remove("hmpg-dark-mode");
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: ".playwright-cli/flow-misty-r2-desktop-light.png" });
    return { ok: true };
  }`));
} finally {
  execFileSync("playwright-cli", ["close"], { stdio: "inherit" });
}
