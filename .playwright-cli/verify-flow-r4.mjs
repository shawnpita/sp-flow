import { execFileSync } from "node:child_process";

const run = (code) => execFileSync("playwright-cli", ["run-code", code], { encoding: "utf8" });

const payload = {
  activeChatId: "c-code-demo",
  conversations: [
    {
      id: "c-code-demo",
      title: "Flask API & JSON config",
      linkedChatIds: ["c-link-1"],
      updatedAt: Date.now(),
      messages: [
        { role: "user", content: "Show JSON config" },
        {
          role: "assistant",
          content: "Here is your config.\n\n```json:user.json\n{\n  \"user_id\": 1234,\n  \"name\": \"John\",\n  \"studio\": \"SP-Flow\"\n}\n```"
        }
      ]
    },
    { id: "c-link-1", title: "Audio Remix Stem Plan", messages: [{ role: "user", content: "Plan" }, { role: "assistant", content: "Ok" }], linkedChatIds: [], updatedAt: Date.now() - 60000 }
  ]
};

execFileSync("playwright-cli", ["open", "http://localhost:3000/html/frontend/index.html"], { stdio: "inherit" });
try {
  console.log(run(`async (page) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      localStorage.setItem("sp_profile", JSON.stringify({ name: "Alex Studio", email: "alex@spflow.app", handle: "alex" }));
      localStorage.setItem("sp_appearance_v1", "light");
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify({ activeChatId: "", conversations: [] }));
    });
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-ai-den-page", { timeout: 10000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.remove("hmpg-dark-mode");
      document.body.classList.remove("hmpg-dark-mode");
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: ".playwright-cli/flow-r4-desktop-empty-light.png", animations: "disabled" });

    // Mobile code filename verification
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate((data) => {
      localStorage.setItem("sp_appearance_v1", "dark");
      localStorage.setItem("sp_flow_conversations_v1", JSON.stringify(data));
    }, ${JSON.stringify(payload)});
    await page.goto("http://localhost:3000/html/frontend/index.html#dev/shawn-chat", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".flow-code-file-bar", { timeout: 10000 });
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const m = document.querySelector(".hmpg-main");
      if (m) m.style.display = "none";
      document.documentElement.classList.add("hmpg-dark-mode");
      document.body.classList.add("hmpg-dark-mode");
      document.querySelector("#flow-code-viewport")?.scrollIntoView({ behavior: "instant", block: "center" });
    });
    await page.waitForTimeout(300);
    const mobileMeta = await page.evaluate(() => {
      const name = document.querySelector(".flow-code-file-name");
      const actions = document.querySelector(".flow-code-actions");
      return {
        text: name?.textContent,
        nameWidth: Math.round(name?.getBoundingClientRect().width || 0),
        nameScrollWidth: name?.scrollWidth || 0,
        actionsWidth: Math.round(actions?.getBoundingClientRect().width || 0)
      };
    });
    await page.screenshot({ path: ".playwright-cli/flow-r4-mobile-code.png", animations: "disabled" });
    return mobileMeta;
  }`));
} finally {
  execFileSync("playwright-cli", ["close"], { stdio: "inherit" });
}
