// js/router.js — Scalable Hierarchical Glass SPA Router with Project Gating, LRU Page Caching, & Safe Transitions.
import { registerBuiltInRoutes } from "./pages.js";
import { getProject } from "./store.js";
import { buildRouteCacheKey, createRoutePageCache, resolveProjectGate } from "./studios/core/session-state.js";

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const DUR = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 560;
const FULL = "inset(0px 0px 0px 0px round 0px)";

const links = [...document.querySelectorAll(".ftrr-footer-link")];
const linkOf = (name) => links.find((l) => l.dataset.page === name);
const stack = document.querySelector(".pg-stack") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "pg-stack" }));
const cacheHost = document.querySelector(".pg-cache") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "pg-cache", hidden: true }));
cacheHost.setAttribute("aria-hidden", "true");
cacheHost.inert = true;

const routeRegistry = new Map();
const historyStack = [];
const entryOrderMap = new Map();
const scrollMemoryMap = new Map();

const pageCache = createRoutePageCache({
  maxEntries: 10,
  isPinned: (key) => key.startsWith("room/workspace?") || key.startsWith("audio-studio?"),
});

let entryCounter = 1;
let orderCounter = 0;
let currentEntryId = 1;
let currentRoute = "home";
let currentParams = {};
let busy = false;
let popping = false;
let pendingNavigation = null;
let homeScrollY = 0;

entryOrderMap.set(currentEntryId, 0);

export function registerRoute(name, def) {
  routeRegistry.set(name, {
    name,
    parentTab: def.parentTab || name.split("/")[0],
    keepHeader: Boolean(def.keepHeader),
    cacheable: def.cacheable !== false,
    render: def.render,
    mount: def.mount,
  });
}
export const getRegisteredRoutes = () => Array.from(routeRegistry.values());
export const getRoute = () => ({ name: currentRoute, params: { ...currentParams } });
const shouldKeepHeader = (name) => Boolean(routeRegistry.get(name)?.keepHeader || name === "explore" || name.startsWith("explore/"));

function parseHash(raw = location.hash) {
  const cleaned = String(raw || "").replace(/^#/, "");
  if (!cleaned) return { name: "home", params: {} };
  const [path, query = ""] = cleaned.split("?");
  return {
    name: routeRegistry.has(path) ? path : "home",
    params: Object.fromEntries(new URLSearchParams(query).entries()),
  };
}

function buildHash(name, params = {}) {
  if (!name || name === "home") return location.pathname + location.search;
  const entries = Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && String(v) !== "");
  const qs = new URLSearchParams(entries).toString();
  return `#${name}${qs ? `?${qs}` : ""}`;
}

const clipOf = (r) => `inset(${Math.max(0, r.top)}px ${Math.max(0, stack.clientWidth - r.right)}px ${Math.max(0, stack.clientHeight - r.bottom)}px ${Math.max(0, r.left)}px round ${Math.max(12, Math.min(r.width, r.height) / 2)}px)`;
const centre = (r, dy = 0) => `${r.left + r.width / 2}px ${r.top + r.height / 2 + dy}px`;

function syncNavUI(parentTab) {
  const targetBtn = linkOf(parentTab) || linkOf("home");
  links.forEach((l) => {
    const a = l === targetBtn;
    l.classList.toggle("ftrr-selected", a);
    l.setAttribute("aria-current", a ? "page" : "false");
  });
  window.dispatchEvent(new CustomEvent("sp:nav-sync", { detail: { tab: parentTab, button: targetBtn } }));
}

function clearAnimations(el) {
  if (!el) return;
  el.getAnimations?.().forEach((anim) => {
    try { anim.cancel(); } catch { /* ignore */ }
  });
  el.firstElementChild?.getAnimations?.().forEach((anim) => {
    try { anim.cancel(); } catch { /* ignore */ }
  });
}

async function waitForAnimations(animations = [], maxWaitMs = DUR + 140) {
  const active = animations.filter(Boolean);
  if (!active.length) return;
  let timer = 0;
  try {
    await Promise.race([
      Promise.allSettled(active.map((a) => a.finished)),
      new Promise((resolve) => {
        timer = setTimeout(resolve, maxWaitMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function capturePageScroll(page) {
  if (!page) return { pageScrollTop: 0, timelineScrollLeft: 0 };
  const tl = page.querySelector(".as-timeline-scroll");
  return {
    pageScrollTop: page.scrollTop || 0,
    timelineScrollLeft: tl ? tl.scrollLeft || 0 : 0,
  };
}

function applyPageScroll(page, scrollState) {
  if (!page || !scrollState) return;
  const apply = () => {
    page.scrollTop = Number(scrollState.pageScrollTop || 0);
    const tl = page.querySelector(".as-timeline-scroll");
    if (tl && Number.isFinite(Number(scrollState.timelineScrollLeft))) {
      tl.scrollLeft = Number(scrollState.timelineScrollLeft || 0);
    }
  };
  apply();
  requestAnimationFrame(apply);
}

function destroyPageEl(page) {
  if (!page) return;
  try { page._spLifecycle?.destroy?.(); } catch { /* ignore */ }
  page.remove();
}

function createPageEl(name, params) {
  const def = routeRegistry.get(name);
  if (!def) return null;
  const page = document.createElement("section");
  page.className = `pg-page${shouldKeepHeader(name) ? " pg-page-with-header" : ""}`;
  page.dataset.page = name;
  page.dataset.cacheKey = buildRouteCacheKey(name, params);
  const inner = document.createElement("div");
  inner.className = "pg-inner";
  inner.innerHTML = def.render({ params, route: name, navigate, back });
  page.appendChild(inner);
  const mountResult = def.mount?.(page, {
    params,
    route: name,
    navigate,
    back,
    rerender: () => rerenderCurrentPage(),
  });
  if (mountResult && typeof mountResult.then === "function") {
    page.setAttribute("aria-busy", "true");
    const skeleton = document.createElement("div");
    skeleton.className = "pg-page-skeleton";
    skeleton.setAttribute("aria-hidden", "true");
    skeleton.innerHTML = '<span class="pg-page-skeleton-heading"></span><span class="pg-page-skeleton-line"></span><span class="pg-page-skeleton-line short"></span><span class="pg-page-skeleton-card"></span><span class="pg-page-skeleton-card"></span>';
    page.appendChild(skeleton);
    Promise.resolve(mountResult)
      .catch((error) => console.warn("SP-Flow page mount failed:", name, error))
      .finally(() => {
        skeleton.remove();
        page.removeAttribute("aria-busy");
      });
  }
  return page;
}

function parkPageInCache(page, cacheKey, def, entryId) {
  if (!page) return;
  const scrollState = capturePageScroll(page);
  scrollMemoryMap.set(entryId, scrollState);
  try { page._spLifecycle?.flush?.(); } catch { /* ignore */ }

  if (!def?.cacheable || !cacheKey) {
    destroyPageEl(page);
    return;
  }

  try { page._spLifecycle?.suspend?.(); } catch { /* ignore */ }
  clearAnimations(page);
  page.classList.remove("is-leaving");
  page.classList.add("is-cached");
  page.style.pointerEvents = "";
  page.inert = true;
  page.setAttribute("aria-hidden", "true");
  cacheHost.appendChild(page);
  pageCache.set(cacheKey, {
    key: cacheKey,
    route: page.dataset.page,
    page,
    scroll: scrollState,
    dirtyProjects: false,
  }, (evicted) => {
    destroyPageEl(evicted?.page);
  });
}

function obtainPageEl(name, params, targetEntryId) {
  const def = routeRegistry.get(name);
  if (!def) return null;
  const key = buildRouteCacheKey(name, params);
  const cached = def.cacheable ? pageCache.get(key) : null;
  if (cached?.page) {
    const page = cached.page;
    page.classList.remove("is-cached", "is-leaving");
    page.inert = false;
    page.removeAttribute("aria-hidden");
    page.style.pointerEvents = "";
    clearAnimations(page);
    const savedScroll = scrollMemoryMap.get(targetEntryId) || cached.scroll || { pageScrollTop: 0, timelineScrollLeft: 0 };
    if (cached.dirtyProjects) {
      cached.dirtyProjects = false;
      try { page._spLifecycle?.onProjectsChanged?.({}); } catch { /* ignore */ }
    }
    try { page._spLifecycle?.resume?.(savedScroll); } catch { /* ignore */ }
    return { page, savedScroll, fromCache: true };
  }
  const fresh = createPageEl(name, params);
  const savedScroll = scrollMemoryMap.get(targetEntryId) || null;
  return fresh ? { page: fresh, savedScroll, fromCache: false } : null;
}

function sweepLeavingSiblings(activePage, prevRouteKey, prevDef, prevEntryId, { evictPrev = false } = {}) {
  const siblings = [...stack.children].filter((el) => el !== activePage);
  for (const sib of siblings) {
    sib.classList.remove("is-leaving");
    const sibKey = sib.dataset.cacheKey || "";
    const sibDef = routeRegistry.get(sib.dataset.page);
    if (!evictPrev && sibKey && sibKey === prevRouteKey) {
      parkPageInCache(sib, sibKey, prevDef || sibDef, prevEntryId);
    } else if (!evictPrev && sibKey && sibDef?.cacheable) {
      parkPageInCache(sib, sibKey, sibDef, prevEntryId);
    } else {
      if (sibKey) pageCache.delete(sibKey);
      destroyPageEl(sib);
    }
  }
}

async function transitionToPage(name, params, {
  triggerEl = null,
  direction = "forward",
  prevRouteKey = "",
  prevRouteDef = null,
  prevEntryId = 0,
  targetEntryId = 0,
  evictPrev = false,
} = {}) {
  const def = routeRegistry.get(name);
  if (!def) return;
  const prev = stack.lastElementChild;
  if (!prev) {
    homeScrollY = window.scrollY || document.documentElement.scrollTop || 0;
  }

  const obtained = obtainPageEl(name, params, targetEntryId);
  if (!obtained) return;
  const { page, savedScroll } = obtained;
  page.classList.remove("is-leaving", "is-cached");
  page.inert = false;
  page.removeAttribute("aria-hidden");

  if (prev) {
    prev.classList.add("is-leaving");
    prev.inert = true;
    prev.style.pointerEvents = "none";
  }

  const isNested = name.includes("/") && prev && prev.dataset.page?.startsWith(def.parentTab) && prev.dataset.page !== name;
  if (isNested && direction === "back" && prev) {
    stack.insertBefore(page, prev);
  } else {
    stack.appendChild(page);
  }

  document.body.classList.add("pg-open");
  document.body.classList.toggle("pg-keep-header", shouldKeepHeader(name));
  document.documentElement.classList.add("pg-open-lock");
  syncNavUI(def.parentTab);
  if (savedScroll) applyPageScroll(page, savedScroll);

  const btn = triggerEl || linkOf(def.parentTab);
  const o = { duration: DUR, easing: EASE };
  const runs = [];

  if (DUR > 1) {
    const inner = page.firstElementChild;
    if (isNested && direction === "forward") {
      runs.push(
        page.animate([{ transform: "translate3d(100%, 0, 0)" }, { transform: "translate3d(0, 0, 0)" }], o),
        prev?.animate([{ transform: "translate3d(0,0,0) scale(1)", opacity: 1 }, { transform: "translate3d(-16%,0,0) scale(0.95)", opacity: 0.45 }], { ...o, fill: "forwards" })
      );
    } else if (isNested && direction === "back" && prev) {
      runs.push(
        prev.animate([{ transform: "translate3d(0, 0, 0)" }, { transform: "translate3d(100%, 0, 0)" }], { ...o, fill: "forwards" }),
        page.animate([{ transform: "translate3d(-16%,0,0) scale(0.95)", opacity: 0.5 }, { transform: "translate3d(0,0,0) scale(1)", opacity: 1 }], o)
      );
    } else if (btn?.getBoundingClientRect) {
      const r = btn.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && inner) {
        inner.style.transformOrigin = centre(r);
        runs.push(
          page.animate({ clipPath: [clipOf(r), FULL] }, o),
          inner.animate([{ transform: "scale(0.62)", opacity: 0 }, { transform: "none", opacity: 1 }], { ...o, fill: "backwards" })
        );
      } else {
        runs.push(page.animate([{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }], o));
      }
      if (prev) runs.push(prev.animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.94)", opacity: 0.25 }], { ...o, fill: "forwards" }));
    }
  }

  await waitForAnimations(runs, DUR + 140);
  clearAnimations(page);
  sweepLeavingSiblings(page, prevRouteKey, prevRouteDef, prevEntryId, { evictPrev });
  if (savedScroll) applyPageScroll(page, savedScroll);
}

async function closeToHome(triggerEl = null, {
  prevRouteKey = "",
  prevRouteDef = null,
  prevEntryId = 0,
  evictPrev = false,
} = {}) {
  const page = stack.lastElementChild;
  document.body.classList.remove("pg-open", "pg-keep-header");
  document.documentElement.classList.remove("pg-open-lock");
  syncNavUI("home");

  if (homeScrollY > 0) {
    requestAnimationFrame(() => window.scrollTo(0, homeScrollY));
  }
  if (!page) return;

  page.classList.add("is-leaving");
  page.inert = true;
  page.style.pointerEvents = "none";

  if (DUR > 1) {
    const btn = triggerEl || linkOf("home");
    const inner = page.firstElementChild;
    const r = btn?.getBoundingClientRect?.();
    const o = { duration: Math.round(DUR * 0.85), easing: EASE, fill: "forwards" };
    const runs = [];
    if (r && r.width > 0 && r.height > 0 && inner) {
      inner.style.transformOrigin = centre(r, page.scrollTop);
      runs.push(
        page.animate({ clipPath: [FULL, clipOf(r)] }, o),
        inner.animate([{ transform: "none", opacity: 1 }, { transform: "scale(0.55)", opacity: 0 }], o)
      );
    } else {
      runs.push(page.animate([{ opacity: 1 }, { opacity: 0 }], o));
    }
    await waitForAnimations(runs, Math.round(DUR * 0.85) + 140);
  }

  sweepLeavingSiblings(null, prevRouteKey, prevRouteDef, prevEntryId, { evictPrev });
  stack.replaceChildren();
}

export async function navigate(name, params = {}, opts = {}) {
  const requested = routeRegistry.has(name) || name === "home" ? name : "home";
  const gated = resolveProjectGate(requested, params, (id) => Boolean(getProject(id)));
  const target = gated.route;
  const nextParams = gated.params;
  const targetKey = buildRouteCacheKey(target, nextParams);
  const currentKey = buildRouteCacheKey(currentRoute, currentParams);

  if (!opts.force && targetKey === currentKey && !busy) return;

  if (busy) {
    pendingNavigation = { name: target, params: nextParams, opts };
    return;
  }

  busy = true;
  const prevEntryId = currentEntryId;
  const prevRouteKey = currentKey;
  const prevRouteDef = routeRegistry.get(currentRoute) || null;
  const activeEl = stack.lastElementChild;
  if (activeEl && currentRoute !== "home") {
    scrollMemoryMap.set(prevEntryId, capturePageScroll(activeEl));
    try { activeEl._spLifecycle?.flush?.(); } catch { /* ignore */ }
  }

  let nextEntryId = currentEntryId;
  if (opts.entryId) {
    nextEntryId = opts.entryId;
    if (!gated.allowed || opts.replaceState) {
      history.replaceState({ spEntryId: nextEntryId, route: target, params: nextParams }, "", buildHash(target, nextParams));
    }
  } else if (!popping && opts.pushHistory !== false) {
    historyStack.push({ entryId: prevEntryId, name: currentRoute, params: currentParams });
    nextEntryId = ++entryCounter;
    entryOrderMap.set(nextEntryId, ++orderCounter);
    const statePayload = { spEntryId: nextEntryId, route: target, params: nextParams };
    if (opts.replaceHistory) {
      history.replaceState(statePayload, "", buildHash(target, nextParams));
    } else {
      history.pushState(statePayload, "", buildHash(target, nextParams));
    }
  } else if (!gated.allowed || opts.replaceState) {
    nextEntryId = currentEntryId;
    history.replaceState({ spEntryId: nextEntryId, route: target, params: nextParams }, "", buildHash(target, nextParams));
  }

  currentEntryId = nextEntryId;
  currentRoute = target;
  currentParams = { ...nextParams };

  try {
    if (target === "home") {
      await closeToHome(opts.triggerEl, {
        prevRouteKey,
        prevRouteDef,
        prevEntryId,
        evictPrev: Boolean(opts.evictPrev),
      });
    } else {
      await transitionToPage(target, currentParams, {
        ...opts,
        prevRouteKey,
        prevRouteDef,
        prevEntryId,
        targetEntryId: nextEntryId,
        evictPrev: Boolean(opts.evictPrev),
      });
    }
    window.dispatchEvent(new CustomEvent("sp:route-changed", { detail: { name: target, params: currentParams } }));
  } finally {
    busy = false;
    if (pendingNavigation) {
      const next = pendingNavigation;
      pendingNavigation = null;
      navigate(next.name, next.params, next.opts);
    }
  }
}

export function back() {
  if (historyStack.length > 0) {
    const prev = historyStack.pop();
    popping = true;
    history.replaceState({ spEntryId: prev.entryId, route: prev.name, params: prev.params }, "", buildHash(prev.name, prev.params));
    navigate(prev.name, prev.params, { direction: "back", pushHistory: false, entryId: prev.entryId }).finally(() => {
      popping = false;
    });
    return;
  }
  navigate(currentRoute.includes("/") ? currentRoute.split("/")[0] : "home", {}, { direction: "back" });
}

export function rerenderCurrentPage() {
  if (currentRoute === "home") return;
  const existing = stack.lastElementChild;
  const scroll = capturePageScroll(existing);
  const key = buildRouteCacheKey(currentRoute, currentParams);
  pageCache.delete(key);
  try { existing?._spLifecycle?.destroy?.(); } catch { /* ignore */ }
  const fresh = createPageEl(currentRoute, currentParams);
  if (fresh) {
    stack.replaceChildren(fresh);
    applyPageScroll(fresh, scroll);
  }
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

addEventListener("popstate", (e) => {
  const parsed = parseHash(location.hash);
  let targetEntryId = Number(e.state?.spEntryId || 0);
  let direction = "back";

  if (!targetEntryId) {
    targetEntryId = ++entryCounter;
    entryOrderMap.set(targetEntryId, ++orderCounter);
    direction = "forward";
    const gated = resolveProjectGate(parsed.name, parsed.params, (id) => Boolean(getProject(id)));
    history.replaceState({ spEntryId: targetEntryId, route: gated.route, params: gated.params }, "", buildHash(gated.route, gated.params));
  } else {
    const prevOrd = entryOrderMap.get(currentEntryId) ?? 0;
    const nextOrd = entryOrderMap.has(targetEntryId) ? entryOrderMap.get(targetEntryId) : prevOrd - 1;
    if (!entryOrderMap.has(targetEntryId)) entryOrderMap.set(targetEntryId, nextOrd);
    direction = nextOrd < prevOrd ? "back" : "forward";
  }

  popping = true;
  navigate(parsed.name, parsed.params, {
    direction,
    pushHistory: false,
    entryId: targetEntryId,
    force: true,
  }).finally(() => {
    popping = false;
  });
});

addEventListener("hashchange", () => {
  if (popping || busy) return;
  const parsed = parseHash(location.hash);
  const currentKey = buildRouteCacheKey(currentRoute, currentParams);
  const targetKey = buildRouteCacheKey(parsed.name, parsed.params);
  if (currentKey === targetKey) return;
  navigate(parsed.name, parsed.params, { force: true, pushHistory: false });
});

// Initial hash boot with strict project gating
const rawInitial = parseHash(location.hash);
const initialGate = resolveProjectGate(rawInitial.name, rawInitial.params, (id) => Boolean(getProject(id)));
if (!initialGate.allowed) {
  history.replaceState({ spEntryId: currentEntryId, route: initialGate.route, params: initialGate.params }, "", buildHash(initialGate.route, initialGate.params));
} else if (!history.state?.spEntryId) {
  history.replaceState({ spEntryId: currentEntryId, route: initialGate.route, params: initialGate.params }, "", location.href);
}

if (initialGate.route !== "home") {
  currentRoute = initialGate.route;
  currentParams = initialGate.params;
  const def = routeRegistry.get(initialGate.route);
  if (def) {
    syncNavUI(def.parentTab);
    const el = createPageEl(initialGate.route, initialGate.params);
    if (el) stack.appendChild(el);
    document.body.classList.add("pg-open");
    document.body.classList.toggle("pg-keep-header", shouldKeepHeader(initialGate.route));
    document.documentElement.classList.add("pg-open-lock");
  }
}

["sp:data-changed", "sp:projects-changed", "sp:profile-changed", "sp:pouches-changed", "sp:saved-changed"].forEach((evt) => {
  window.addEventListener(evt, (e) => {
    if (evt === "sp:projects-changed") {
      // Prune cached pages whose project was deleted
      pageCache.deleteWhere((key) => {
        if (!key.startsWith("room/workspace?") && !key.startsWith("audio-studio?")) return false;
        const qs = key.split("?")[1] || "";
        const pid = new URLSearchParams(qs).get("project") || "";
        if (pid && !getProject(pid)) return true;
        const entry = pageCache.peek(key);
        if (entry) entry.dirtyProjects = true;
        return false;
      }, (evicted) => destroyPageEl(evicted?.page));

      if (e?.detail?.silent) return;
      const activePage = stack.lastElementChild;
      if (activePage?._spLifecycle?.onProjectsChanged) {
        activePage._spLifecycle.onProjectsChanged(e.detail);
        return;
      }
      if (currentRoute === "audio-studio") return;
    }

    if (currentRoute === "home") return;
    if (evt === "sp:saved-changed" && currentRoute !== "explore/saved") return;
    const tag = document.activeElement?.tagName;
    if (evt === "sp:data-changed" && currentRoute === "profile/admin-home") return;
    if ((tag === "INPUT" || tag === "TEXTAREA") && currentRoute === "profile/pouch") return;
    rerenderCurrentPage();
  });
});

// Flush active workspace/studio state before tab suspension or page unload
const flushActiveLifecycle = () => {
  const activePage = stack.lastElementChild;
  try { activePage?._spLifecycle?.flush?.(); } catch { /* ignore */ }
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushActiveLifecycle();
});
window.addEventListener("pagehide", flushActiveLifecycle);

new MutationObserver(() => {
  const t = document.getElementById("pg-theme");
  if (t) t.checked = document.documentElement.classList.contains("hmpg-dark-mode");
}).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

window.spRouter = { navigate, back, registerRoute, getRegisteredRoutes, getRoute, rerenderCurrentPage };