// js/router.js — Scalable Hierarchical Glass SPA Router.
import { registerBuiltInRoutes } from "./pages.js";

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const DUR = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 560;
const FULL = "inset(0px 0px 0px 0px round 0px)";

const links = [...document.querySelectorAll(".ftrr-footer-link")];
const linkOf = (name) => links.find((l) => l.dataset.page === name);
const stack = document.querySelector(".pg-stack") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "pg-stack" }));

const routeRegistry = new Map();
const historyStack = [];
let currentRoute = "home", currentParams = {}, busy = false, popping = false;

export function registerRoute(name, def) {
  routeRegistry.set(name, { name, parentTab: def.parentTab || name.split("/")[0], keepHeader: Boolean(def.keepHeader), render: def.render, mount: def.mount });
}
export const getRegisteredRoutes = () => Array.from(routeRegistry.values());
export const getRoute = () => ({ name: currentRoute, params: { ...currentParams } });
const shouldKeepHeader = (name) => Boolean(routeRegistry.get(name)?.keepHeader || name === "explore" || name.startsWith("explore/"));

function parseHash(raw = location.hash) {
  const cleaned = String(raw || "").replace(/^#/, "");
  if (!cleaned) return { name: "home", params: {} };
  const [path, query = ""] = cleaned.split("?");
  return { name: routeRegistry.has(path) ? path : "home", params: Object.fromEntries(new URLSearchParams(query).entries()) };
}

function buildHash(name, params = {}) {
  if (!name || name === "home") return location.pathname + location.search;
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString();
  return `#${name}${qs ? `?${qs}` : ""}`;
}

const clipOf = (r) => `inset(${Math.max(0, r.top)}px ${Math.max(0, stack.clientWidth - r.right)}px ${Math.max(0, stack.clientHeight - r.bottom)}px ${Math.max(0, r.left)}px round ${Math.max(12, Math.min(r.width, r.height) / 2)}px)`;
const centre = (r, dy = 0) => `${r.left + r.width / 2}px ${r.top + r.height / 2 + dy}px`;

function syncNavUI(parentTab) {
  const targetBtn = linkOf(parentTab) || linkOf("home");
  links.forEach((l) => { const a = l === targetBtn; l.classList.toggle("ftrr-selected", a); l.setAttribute("aria-current", a ? "page" : "false"); });
  window.dispatchEvent(new CustomEvent("sp:nav-sync", { detail: { tab: parentTab, button: targetBtn } }));
}

function createPageEl(name, params) {
  const def = routeRegistry.get(name);
  if (!def) return null;
  const page = document.createElement("section");
  page.className = `pg-page${shouldKeepHeader(name) ? " pg-page-with-header" : ""}`; page.dataset.page = name;
  const inner = document.createElement("div");
  inner.className = "pg-inner";
  inner.innerHTML = def.render({ params, route: name, navigate, back });
  page.appendChild(inner);
  def.mount?.(page, { params, route: name, navigate, back, rerender: () => rerenderCurrentPage() });
  return page;
}

async function transitionToPage(name, params, { triggerEl = null, direction = "forward" } = {}) {
  const def = routeRegistry.get(name);
  if (!def) return;
  const prev = stack.lastElementChild, page = stack.appendChild(createPageEl(name, params)), inner = page.firstElementChild;
  document.body.classList.add("pg-open");
  document.body.classList.toggle("pg-keep-header", shouldKeepHeader(name));
  document.documentElement.classList.add("pg-open-lock");
  syncNavUI(def.parentTab);
  const btn = triggerEl || linkOf(def.parentTab);
  const isNested = name.includes("/") && prev && prev.dataset.page?.startsWith(def.parentTab);
  const o = { duration: DUR, easing: EASE }, runs = [];

  if (isNested && direction === "forward") {
    runs.push(
      page.animate([{ transform: "translate3d(100%, 0, 0)" }, { transform: "translate3d(0, 0, 0)" }], o),
      prev.animate([{ transform: "translate3d(0,0,0) scale(1)", opacity: 1 }, { transform: "translate3d(-16%,0,0) scale(0.95)", opacity: 0.45 }], { ...o, fill: "forwards" })
    );
  } else if (isNested && direction === "back" && prev) {
    stack.insertBefore(page, prev);
    runs.push(
      prev.animate([{ transform: "translate3d(0, 0, 0)" }, { transform: "translate3d(100%, 0, 0)" }], { ...o, fill: "forwards" }),
      page.animate([{ transform: "translate3d(-16%,0,0) scale(0.95)", opacity: 0.5 }, { transform: "translate3d(0,0,0) scale(1)", opacity: 1 }], o)
    );
  } else if (btn?.getBoundingClientRect) {
    const r = btn.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      inner.style.transformOrigin = centre(r);
      runs.push(page.animate({ clipPath: [clipOf(r), FULL] }, o), inner.animate([{ transform: "scale(0.62)", opacity: 0 }, { transform: "none", opacity: 1 }], { ...o, fill: "backwards" }));
    } else {
      runs.push(page.animate([{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }], o));
    }
    if (prev) runs.push(prev.animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.94)", opacity: 0.25 }], { ...o, fill: "forwards" }));
  }
  await Promise.all(runs.map((a) => a.finished));
  prev?.remove();
}

async function closeToHome(triggerEl = null) {
  const page = stack.lastElementChild;
  document.body.classList.remove("pg-open", "pg-keep-header");
  document.documentElement.classList.remove("pg-open-lock");
  syncNavUI("home");
  if (!page) return;
  const btn = triggerEl || linkOf("home"), inner = page.firstElementChild, r = btn?.getBoundingClientRect?.(), o = { duration: DUR * 0.85, easing: EASE, fill: "forwards" };
  if (r && r.width > 0 && r.height > 0) {
    inner.style.transformOrigin = centre(r, page.scrollTop);
    await Promise.all([page.animate({ clipPath: [FULL, clipOf(r)] }, o).finished, inner.animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.55)", opacity: 0 }], o).finished]);
  } else {
    await page.animate([{ opacity: 1 }, { opacity: 0 }], o).finished;
  }
  stack.replaceChildren();
}

export async function navigate(name, params = {}, opts = {}) {
  const target = routeRegistry.has(name) || name === "home" ? name : "home";
  const same = target === currentRoute && JSON.stringify(params || {}) === JSON.stringify(currentParams || {});
  if (busy || same) return;
  busy = true;
  if (!popping && opts.pushHistory !== false) { historyStack.push({ name: currentRoute, params: currentParams }); history.pushState(null, "", buildHash(target, params)); }
  currentRoute = target; currentParams = { ...params };
  try {
    await (target === "home" ? closeToHome(opts.triggerEl) : transitionToPage(target, currentParams, opts));
    window.dispatchEvent(new CustomEvent("sp:route-changed", { detail: { name: target, params: currentParams } }));
  } finally { busy = false; }
}

export function back() {
  if (historyStack.length > 0) {
    const prev = historyStack.pop(); popping = true;
    history.replaceState(null, "", buildHash(prev.name, prev.params));
    navigate(prev.name, prev.params, { direction: "back", pushHistory: false }).finally(() => { popping = false; });
    return;
  }
  navigate(currentRoute.includes("/") ? currentRoute.split("/")[0] : "home", {}, { direction: "back" });
}

export function rerenderCurrentPage() {
  if (currentRoute === "home") return;
  const existing = stack.lastElementChild, top = existing ? existing.scrollTop : 0, fresh = createPageEl(currentRoute, currentParams);
  if (fresh) { stack.replaceChildren(fresh); fresh.scrollTop = top; }
}

registerBuiltInRoutes(registerRoute);

links.forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  const tab = a.dataset.page || "home";
  navigate(tab, {}, { triggerEl: a, direction: currentRoute.startsWith(`${tab}/`) ? "back" : "forward" });
}));

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-go]");
  if (!t) return;
  e.preventDefault();
  if (document.getElementById("hmpg-menu")?.classList.contains("hmpg-menu-open")) window.toggleMenu?.();
  const [name, qs = ""] = t.dataset.go.split("?");
  navigate(name, Object.fromEntries(new URLSearchParams(qs).entries()), { triggerEl: t });
});

addEventListener("popstate", () => {
  const parsed = parseHash(location.hash); popping = true;
  navigate(parsed.name, parsed.params, { direction: "back", pushHistory: false }).finally(() => { popping = false; });
});

const initial = parseHash(location.hash);
if (initial.name !== "home") {
  currentRoute = initial.name; currentParams = initial.params;
  const def = routeRegistry.get(initial.name);
  if (def) { syncNavUI(def.parentTab); const el = createPageEl(initial.name, initial.params); if (el) stack.appendChild(el); document.body.classList.add("pg-open"); document.body.classList.toggle("pg-keep-header", shouldKeepHeader(initial.name)); document.documentElement.classList.add("pg-open-lock"); }
}

["sp:data-changed", "sp:projects-changed", "sp:profile-changed", "sp:pouches-changed", "sp:saved-changed"].forEach((evt) => {
  window.addEventListener(evt, (e) => {
    if (currentRoute === "home") return;
    if (evt === "sp:projects-changed" && (currentRoute === "audio-studio" || e?.detail?.silent)) return;
    if (evt === "sp:saved-changed" && currentRoute !== "explore/saved") return;
    const tag = document.activeElement?.tagName;
    if (evt === "sp:data-changed" && currentRoute === "profile/admin-home") return;
    if ((tag === "INPUT" || tag === "TEXTAREA") && currentRoute === "profile/pouch") return;
    rerenderCurrentPage();
  });
});

new MutationObserver(() => {
  const t = document.getElementById("pg-theme");
  if (t) t.checked = document.documentElement.classList.contains("hmpg-dark-mode");
}).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

window.spRouter = { navigate, back, registerRoute, getRegisteredRoutes, getRoute, rerenderCurrentPage };