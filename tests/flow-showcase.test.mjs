import test from "node:test";
import assert from "node:assert/strict";
import { flowShowcaseRoute, renderFlowShowcaseHTML } from "../js/flow-showcase.js";

test("Flow showcase explains the real assistant capabilities and working modes", () => {
  const html = renderFlowShowcaseHTML();
  for (const phrase of [
    "Research and verify",
    "Plan, write and build",
    "Understand your SP-Flow space",
    "Bring your context",
    "Web",
    "Work with in-app",
    "DeepThink",
    "Flow State",
    "Innovate",
    "Profile → Full Flow AI access",
    "HOW TO USE IT"
  ]) assert.ok(html.includes(phrase), `Expected Flow showcase to include: ${phrase}`);
});

test("Flow showcase uses Have a chat actions instead of pretending to run a demo", () => {
  const html = renderFlowShowcaseHTML();
  assert.equal((html.match(/data-flow-showcase-chat/g) || []).length, 2);
  assert.match(html, /Illustrative preview/);
  assert.match(html, /data-flow-showcase-scroll/);
});

test("Flow showcase chat actions route to the existing Flow assistant", () => {
  const handlers = [];
  const buttons = [0, 1].map(() => ({
    addEventListener(type, handler) {
      if (type === "click") handlers.push(handler);
    }
  }));
  let destination = "";
  const page = {
    querySelector(selector) {
      if (selector === "[data-flow-showcase-back]") return null;
      if (selector === "[data-flow-showcase-scroll]") return null;
      return null;
    },
    querySelectorAll(selector) {
      return selector === "[data-flow-showcase-chat]" ? buttons : [];
    }
  };
  flowShowcaseRoute.mount(page, {
    back() {},
    navigate(route) { destination = route; }
  });
  handlers[0]();
  assert.equal(destination, "dev/shawn-chat");
});
