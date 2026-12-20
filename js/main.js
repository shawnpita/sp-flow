// js/main.js — Main Home Controller: Slideshow, Categories, Multi-Row Blurred Tools Deck,
// Continue/First-Project CTA, Omni-Search, & Profile Avatar Sync.
import { defaultData, normalizeAppData, toolMatchesCategory, getToolsForInterest, interestMatchesQuery, renderFontAwesomeIconHTML, resolveAsset, DEFAULT_FALLBACK_IMAGE } from "./data.js";
import { db, loadData, readCache, session, signIn, onAuthStateChange } from "./db.js";
import { getProfile, updateProfile, normalizeUsername, getProjects, getLastProject, getUserProjectFiles, isAdminProfile, setAdminLocal, setSupabaseAdminActive, formatRelativeTime, isItemSaved, toggleSavedItem, getSavedTotalCount, hydrateWorkspaceStateFromCloud, syncWorkspaceStateToCloud } from "./store.js";
import { esc, renderToolCardHTML, showToast } from "./pages.js";
import { initShawnAssistant } from "./shawn-assistant.js";
import { normalizeThemePreference, resolveThemeIsDark } from "./theme.js";
import { normalizeTreeLinks, filterTreeLinks } from "./tree-link-data.js";

const cachedAppData = readCache();
let appData = cachedAppData || normalizeAppData(defaultData);
let hasRenderedInitialData = false, slideshowStarted = false;
let activeCategoryId = "__all__", slideIndex = 1, slideshowTimer = null, isSlideshowHovered = false;
let driftRaf = null, userInteractingUntil = 0, driftBaseScroll = 0, driftStartTime = 0, isProgrammaticDrift = false;
const SLIDE_INTERVAL_MS = 5500, prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function setupImageLoadingSkeletons() {
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* Persistent storage is optional. */ }
  const mark = (img, state) => {
    if (!(img instanceof HTMLImageElement)) return;
    img.classList.remove("hmpg-img-loading", "hmpg-img-ready", "hmpg-img-failed");
    img.classList.add(state);
  };
  const track = (img) => {
    if (!(img instanceof HTMLImageElement)) return;
    if (!img.dataset.hmpgImageTracked) img.dataset.hmpgImageTracked = "1";
    if (img.complete) mark(img, img.naturalWidth > 0 ? "hmpg-img-ready" : "hmpg-img-failed");
    else {
      img.classList.remove("hmpg-img-ready", "hmpg-img-failed");
      img.classList.add("hmpg-img-loading");
    }
  };
  const scan = (node) => {
    if (!node || node.nodeType !== 1) return;
    if (node instanceof HTMLImageElement) track(node);
    node.querySelectorAll?.("img").forEach(track);
  };
  document.addEventListener("load", (event) => {
    if (event.target instanceof HTMLImageElement) mark(event.target, "hmpg-img-ready");
  }, true);
  document.addEventListener("error", (event) => {
    if (event.target instanceof HTMLImageElement) mark(event.target, "hmpg-img-failed");
  }, true);
  document.querySelectorAll("img").forEach(track);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof HTMLImageElement) track(record.target);
      record.addedNodes?.forEach(scan);
    }
  });
  observer.observe(document.documentElement, { childList:true, subtree:true, attributes:true, attributeFilter:["src"] });
}

document.addEventListener("DOMContentLoaded", async () => {
  setupImageLoadingSkeletons();
  initializeTheme();
  setupHeaderActions();
  setupMenuInteractions();
  setupFooterGlassNavigation();
  setupSlideshowHover();
  setupOmniSearch();
  setupDashboardAuthModal();
  syncProfileEverywhere();
  initShawnAssistant();
  // Render the last saved configuration immediately when available. On a first visit,
  // wait for the remote configuration so starter slides are never downloaded first.
  if (cachedAppData) applyAppData(cachedAppData);

  const syncAuthSession = async (activeSession) => {
    if (!activeSession?.access_token) {
      setSupabaseAdminActive(false);
      return;
    }
    try {
      const cloudState = await hydrateWorkspaceStateFromCloud();
      if (!cloudState.hydrated) await syncWorkspaceStateToCloud();
    } catch (cloudError) {
      console.warn("[SP-Flow] Account workspace sync is temporarily unavailable:", cloudError?.message || cloudError);
    }

    const userMeta = activeSession?.user?.user_metadata || {};
    const current = getProfile();
    const profilePatch = {};
    if (!String(current.name || "").trim()) {
      const oauthName = String(userMeta.full_name || userMeta.name || "").trim().slice(0, 60);
      if (oauthName) profilePatch.name = oauthName;
    }
    if (!String(current.avatarDataUrl || "").trim()) {
      const oauthAvatar = String(userMeta.avatar_url || userMeta.picture || "").trim();
      if (/^https:\/\//i.test(oauthAvatar)) profilePatch.avatarDataUrl = oauthAvatar;
    }
    if (Object.keys(profilePatch).length) {
      updateProfile(profilePatch);
    }
    try {
      const client = await db();
      const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
      const isCloudAdmin = !error && (data?.isAdmin === true || String(activeSession?.user?.app_metadata?.role || "").toLowerCase() === "admin");
      setSupabaseAdminActive(isCloudAdmin);
      if (isCloudAdmin) setAdminLocal(true);
    } catch {
      const roleAdmin = String(activeSession?.user?.app_metadata?.role || "").toLowerCase() === "admin";
      setSupabaseAdminActive(roleAdmin);
    }
  };

  try {
    const returnHash = sessionStorage.getItem("sp_oauth_return_hash");
    if (returnHash) {
      sessionStorage.removeItem("sp_oauth_return_hash");
      if (!window.location.hash && /^#[a-z0-9/_?=&-]+$/i.test(returnHash)) {
        window.location.hash = returnHash;
      }
    }
  } catch { /* sessionStorage may be unavailable. */ }

  session().then(syncAuthSession).catch(() => setSupabaseAdminActive(false));
  onAuthStateChange((event, nextSession) => {
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
      void syncAuthSession(nextSession).finally(() => {
        window.dispatchEvent(new CustomEvent("sp:profile-changed"));
      });
    } else if (event === "SIGNED_OUT") {
      setSupabaseAdminActive(false);
      setAdminLocal(false);
      window.dispatchEvent(new CustomEvent("sp:profile-changed"));
    }
  }).catch(() => {});
  try {
    const fresh = await loadData();
    if (!hasRenderedInitialData || JSON.stringify(fresh) !== JSON.stringify(appData)) applyAppData(fresh);
  } catch {
    if (!hasRenderedInitialData) applyAppData(readCache() || defaultData);
  }
});

window.addEventListener("sp:data-changed", (e) => applyAppData(e.detail || readCache() || defaultData));
window.addEventListener("sp:projects-changed", () => renderProjectCtaSection());
window.addEventListener("sp:profile-changed", () => {
  syncProfileEverywhere();
  scheduleWorkspaceCloudSync();
});
window.addEventListener("sp:projects-changed", scheduleWorkspaceCloudSync);
window.addEventListener("sp:pouches-changed", scheduleWorkspaceCloudSync);
window.addEventListener("sp:saved-changed", scheduleWorkspaceCloudSync);
window.addEventListener("sp:workspace-session-changed", scheduleWorkspaceCloudSync);
window.addEventListener("sp:active-project-changed", scheduleWorkspaceCloudSync);
window.addEventListener("sp:flow-chat-changed", scheduleWorkspaceCloudSync);

let workspaceSyncTimer = 0;
function scheduleWorkspaceCloudSync() {
  window.clearTimeout(workspaceSyncTimer);
  workspaceSyncTimer = window.setTimeout(() => {
    syncWorkspaceStateToCloud().catch((error) => {
      console.warn("[SP-Flow] Workspace cloud sync failed:", error?.message || error);
    });
  }, 900);
}

function applyAppData(data) {
  appData = normalizeAppData(data || readCache() || defaultData);
  renderAll(appData);
  hasRenderedInitialData = true;
  if (!slideshowStarted) {
    slideshowStarted = true;
    startSlideshow();
  }
}

function renderAll(data) {
  syncPinnedImage(data.pinnedImage);
  loadSlideshow(data.slideshow);
  loadCategories(data.categories);
  loadToolsDeck(data.tools);
  renderProjectCtaSection();
  updateSlides();
}

function syncPinnedImage(src) {
  const img = document.getElementById("hmpg-pinned-img");
  if (img && src) {
    img.src = resolveAsset(src);
    img.onerror = () => { img.onerror = null; img.src = DEFAULT_FALLBACK_IMAGE; };
  }
}

function loadSlideshow(slidesData) {
  const container = document.getElementById("slideshow-container"), dots = document.getElementById("dot-container");
  if (!container || !dots) return;
  container.innerHTML = ""; dots.innerHTML = "";
  slidesData.forEach((slide, idx) => {
    const d = document.createElement("div");
    d.className = `hmpg-slides${idx === 0 ? " hmpg-active" : ""}`;
    const safeSrc = esc(resolveAsset(slide.src));
    const fallbackSrc = esc(DEFAULT_FALLBACK_IMAGE);
    d.innerHTML = `<div class="hmpg-slide-media"><img data-src="${safeSrc}" alt="${esc(slide.alt || `Slide ${idx + 1}`)}" decoding="async" onerror="if(this.src!=='${fallbackSrc}'){this.onerror=null;this.src='${fallbackSrc}';}" /></div><div class="hmpg-slide-content">${(slide.cards || []).map((c) => `<div class="hmpg-content-card"><h3 class="hmpg-card-heading">${esc(c.heading)}</h3><p class="hmpg-card-text">${esc(c.text)}</p></div>`).join("")}</div>`;
    container.appendChild(d);
    const dot = Object.assign(document.createElement("button"), { type: "button", className: `hmpg-dot${idx === 0 ? " hmpg-active-dot" : ""}` });
    dot.setAttribute("aria-label", `Go to slide ${idx + 1}`);
    dot.addEventListener("click", () => { if (dots.dataset.swiping === "1") return; slideIndex = idx + 1; updateSlides(true); if (!isSlideshowHovered) scheduleNextSlide(); });
    dots.appendChild(dot);
  });
  container.appendChild(Object.assign(document.createElement("div"), { className: "hmpg-slide-status", innerHTML: '<i class="fa-solid fa-pause"></i> Paused' }));
  setupDotSwipe(dots);
}

function setupDotSwipe(dots) {
  if (!dots || dots._swipeBound) return;
  dots._swipeBound = true;
  let dragging = false, startX = 0, lastIdx = -1, moved = false;

  const pickIndexAtX = (clientX) => {
    const dotEls = [...dots.querySelectorAll(".hmpg-dot")];
    if (!dotEls.length) return -1;
    const first = dotEls[0].getBoundingClientRect();
    const last = dotEls[dotEls.length - 1].getBoundingClientRect();
    const span = Math.max(1, last.right - first.left);
    const ratio = Math.min(1, Math.max(0, (clientX - first.left) / span));
    return Math.min(dotEls.length, Math.max(1, Math.round(ratio * (dotEls.length - 1)) + 1));
  };

  dots.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    lastIdx = slideIndex;
    dots.dataset.swiping = "0";
    dots.setPointerCapture?.(e.pointerId);
    clearTimeout(slideshowTimer);
  });

  dots.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    if (!moved && Math.abs(e.clientX - startX) > 6) {
      moved = true;
      dots.dataset.swiping = "1";
    }
    if (!moved) return;
    const nextIdx = pickIndexAtX(e.clientX);
    if (nextIdx > 0 && nextIdx !== lastIdx) {
      lastIdx = nextIdx;
      slideIndex = nextIdx;
      updateSlides(true);
    }
  });

  const endSwipe = (e) => {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      const nextIdx = pickIndexAtX(e.clientX);
      if (nextIdx > 0 && nextIdx !== slideIndex) {
        slideIndex = nextIdx;
        updateSlides(true);
      }
      setTimeout(() => { dots.dataset.swiping = "0"; }, 80);
    }
    if (!isSlideshowHovered) scheduleNextSlide();
  };

  dots.addEventListener("pointerup", endSwipe);
  dots.addEventListener("pointercancel", endSwipe);
}

function setupSlideshowHover() {
  const shell = document.querySelector(".hmpg-lagoon-shell"), container = document.getElementById("slideshow-container"), target = shell || container;
  if (!target) return;
  const pause = () => { isSlideshowHovered = true; shell?.classList.add("hmpg-is-hovered"); container?.classList.add("hmpg-is-hovered"); clearTimeout(slideshowTimer); };
  const resume = () => { isSlideshowHovered = false; shell?.classList.remove("hmpg-is-hovered"); container?.classList.remove("hmpg-is-hovered"); scheduleNextSlide(); };
  target.addEventListener("mouseenter", pause); target.addEventListener("mouseleave", resume);
  target.addEventListener("focusin", pause); target.addEventListener("focusout", resume);
}

function showSlides() {
  if (isSlideshowHovered) return;
  const slides = document.getElementsByClassName("hmpg-slides");
  if (!slides.length) return;
  slideIndex = slideIndex >= slides.length ? 1 : slideIndex + 1;
  updateSlides(true); scheduleNextSlide();
}

function loadSlideImage(slide) {
  const image = slide?.querySelector(".hmpg-slide-media img[data-src]");
  if (!image) return;
  image.fetchPriority = slide.classList.contains("hmpg-active") ? "high" : "low";
  image.loading = "eager";
  image.src = image.dataset.src;
  image.removeAttribute("data-src");
}

function updateSlides(triggerFlow = false) {
  const slides = document.getElementsByClassName("hmpg-slides"), dots = document.getElementsByClassName("hmpg-dot");
  if (!slides.length) return;
  if (slideIndex < 1) slideIndex = slides.length; if (slideIndex > slides.length) slideIndex = 1;
  for (let i = 0; i < slides.length; i++) slides[i].classList.remove("hmpg-active");
  for (let i = 0; i < dots.length; i++) dots[i].classList.remove("hmpg-active-dot");
  slides[slideIndex - 1].classList.add("hmpg-active");
  dots[slideIndex - 1]?.classList.add("hmpg-active-dot");
  // Fetch only the visible slide and its successor; load later slides as they approach.
  loadSlideImage(slides[slideIndex - 1]);
  if (slides.length > 1) loadSlideImage(slides[slideIndex % slides.length]);
  if (triggerFlow) {
    const pinned = document.getElementById("hmpg-pinned-photo");
    if (pinned) {
      pinned.classList.remove("is-flowing");
      void pinned.offsetWidth;
      pinned.classList.add("is-flowing");
    }
  }
}

function scheduleNextSlide() { clearTimeout(slideshowTimer); if (!isSlideshowHovered) slideshowTimer = setTimeout(showSlides, SLIDE_INTERVAL_MS); }
function startSlideshow() { updateSlides(false); scheduleNextSlide(); }

function updateCategoriesOverflow() {
  const vp = document.getElementById("categories-viewport");
  const track = document.getElementById("categories-container");
  if (!vp || !track) return;
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  vp.dataset.overflow = maxScroll > 8 ? "true" : "false";
}

function loadCategories(categoriesData) {
  const container = document.getElementById("categories-container");
  if (!container) return;
  container.innerHTML = "";
  const items = [{ id: "__all__", code: "ALL", label: "All Tools", isAll: true }, ...categoriesData];
  if (activeCategoryId !== "__all__" && !items.some((c) => c.id === activeCategoryId)) activeCategoryId = "__all__";
  items.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `hmpg-category-item${cat.id === activeCategoryId ? " is-active" : ""}`;
    btn.dataset.catId = cat.id;
    const catSrc = esc(resolveAsset(cat.src));
    const fallbackSrc = esc(DEFAULT_FALLBACK_IMAGE);
    const bgSrc = cat.isAll ? esc(resolveAsset(DEFAULT_FALLBACK_IMAGE)) : catSrc;
    btn.innerHTML = `
      <div class="hmpg-cat-bg-layer" aria-hidden="true">
        <img class="hmpg-cat-bg-img" src="${bgSrc}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'" />
        <div class="hmpg-cat-bg-overlay"></div>
      </div>
      <div class="hmpg-cat-content">
        ${cat.isAll
          ? `<span class="hmpg-cat-icon-badge"><i class="fa-solid fa-layer-group"></i></span><span class="hmpg-category-label">All Tools</span>`
          : `<img class="hmpg-category-image" src="${catSrc}" alt="${esc(cat.label)}" onerror="if(this.src!=='${fallbackSrc}'){this.onerror=null;this.src='${fallbackSrc}';}else{this.style.display='none';}"  loading="lazy" decoding="async" /><span class="hmpg-category-label">${esc(cat.label)}</span><span class="hmpg-cat-code-tag">${esc(cat.code || "")}</span>`
        }
      </div>`;
    btn.addEventListener("click", () => {
      if (container.dataset.dragging === "1") return;
      activeCategoryId = activeCategoryId === cat.id && cat.id !== "__all__" ? "__all__" : cat.id;
      container.querySelectorAll(".hmpg-category-item").forEach((el) => el.classList.toggle("is-active", el.dataset.catId === activeCategoryId));
      loadToolsDeck(appData.tools);
    });
    container.appendChild(btn);
  });
  enableHorizontalDrag(container);
  container.addEventListener("scroll", updateCategoriesOverflow, { passive: true });
  requestAnimationFrame(updateCategoriesOverflow);
}

function loadToolsDeck(toolsData) {
  const viewport = document.getElementById("tools-viewport"), track = document.getElementById("tools-track"), countEl = document.getElementById("tools-filter-pill");
  if (!viewport || !track) return;
  if (driftRaf) { cancelAnimationFrame(driftRaf); driftRaf = null; }

  const activeCategory = activeCategoryId === "__all__" ? null : appData.categories.find((c) => c.id === activeCategoryId) || null;
  const filtered = activeCategory ? toolsData.filter((t) => toolMatchesCategory(t, activeCategory)) : toolsData;
  if (countEl) countEl.textContent = activeCategory ? `${activeCategory.label} • ${filtered.length}` : `${filtered.length} tools`;

  if (!filtered.length) {
    viewport.dataset.overflow = "false";
    track.innerHTML = `<div class="hmpg-tools-empty"><i class="fa-solid fa-sliders"></i><span>No tools in <b>${esc(activeCategory?.label || "this category")}</b> yet.</span><button type="button" class="pg-pill-btn" id="hmpg-reset-cat-btn">Show All Tools</button></div>`;
    track.querySelector("#hmpg-reset-cat-btn")?.addEventListener("click", () => { activeCategoryId = "__all__"; loadCategories(appData.categories); loadToolsDeck(appData.tools); });
    return;
  }

  track.innerHTML = filtered.map((t) => renderToolCardHTML(t, appData.taxonomy)).join("");
  track.querySelectorAll(".hmpg-tool-card").forEach((card) => {
    const open = (e) => {
      if (e?.target?.closest?.("[data-save-tool]")) return;
      if (track.dataset.dragging === "1") return;
      window.spRouter?.navigate("tool", { id: card.dataset.toolId }, { triggerEl: card });
    };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });

  enableHorizontalDrag(track);
  bindToolsScrollAndDrift(viewport, track);
}

function updateDeckVisualState(viewport, track) {
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth), overflow = maxScroll > 8;
  viewport.dataset.overflow = overflow ? "true" : "false";
  const cards = track.querySelectorAll(".hmpg-tool-card");
  if (!overflow) { cards.forEach((c) => { c.style.setProperty("--edge-blur", "0px"); c.style.setProperty("--edge-opacity", "1"); }); return; }
  const vpRect = track.getBoundingClientRect(), vpCenter = vpRect.left + vpRect.width / 2, safeRadius = vpRect.width * 0.34;
  cards.forEach((card) => {
    const r = card.getBoundingClientRect(), dist = Math.abs(r.left + r.width / 2 - vpCenter);
    if (dist <= safeRadius) { card.style.setProperty("--edge-blur", "0px"); card.style.setProperty("--edge-opacity", "1"); }
    else {
      const ratio = Math.min(1, (dist - safeRadius) / (vpRect.width * 0.25));
      card.style.setProperty("--edge-blur", `${(ratio * 3.2).toFixed(2)}px`);
      card.style.setProperty("--edge-opacity", `${(1 - ratio * 0.38).toFixed(2)}`);
    }
  });
}

function bindToolsScrollAndDrift(viewport, track) {
  const isMobile = () => window.matchMedia("(max-width: 767px)").matches;
  let driftDir = 1; // 1 = toward right, -1 = calm return toward left
  let edgeHoldUntil = 0;
  let lastTick = 0;
  let lastProgrammaticAt = 0;
  let isTouching = false;

  const initTrackPos = () => {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    if (isMobile()) {
      // Start near left so first 4 cards + peek of next cards show clearly, then glide right
      track.scrollLeft = 0;
      driftBaseScroll = 0;
      driftDir = 1;
      edgeHoldUntil = performance.now() + 1100;
    } else {
      track.scrollLeft = maxScroll > 8 ? maxScroll / 2 : 0;
      driftBaseScroll = track.scrollLeft;
    }
    updateDeckVisualState(viewport, track);
  };

  requestAnimationFrame(() => { initTrackPos(); setTimeout(initTrackPos, 80); });
  track._toolsCleanup?.();

  let scrollRaf = null;
  const pauseAndSync = (delay = 1800) => {
    userInteractingUntil = performance.now() + delay;
    driftBaseScroll = track.scrollLeft;
  };

  const onUserStart = () => {
    isTouching = true;
    pauseAndSync(2200);
  };
  const onUserEnd = () => {
    isTouching = false;
    pauseAndSync(1800);
  };
  const onWheel = () => pauseAndSync(2000);

  const onScroll = () => {
    const now = performance.now();
    const recentProgrammatic = isProgrammaticDrift || (now - lastProgrammaticAt < 80);
    if (!recentProgrammatic || isTouching) {
      pauseAndSync(1800);
    }
    if (!scrollRaf) {
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = null;
        updateDeckVisualState(viewport, track);
      });
    }
  };

  const onResize = () => {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    if (!isMobile()) {
      track.scrollLeft = maxScroll > 8 ? maxScroll / 2 : 0;
      driftBaseScroll = track.scrollLeft;
    } else {
      driftBaseScroll = Math.max(0, Math.min(maxScroll, track.scrollLeft));
    }
    updateDeckVisualState(viewport, track);
  };

  track.addEventListener("scroll", onScroll, { passive: true });
  track.addEventListener("touchstart", onUserStart, { passive: true });
  track.addEventListener("touchend", onUserEnd, { passive: true });
  track.addEventListener("touchcancel", onUserEnd, { passive: true });
  viewport.addEventListener("pointerdown", onUserStart, { passive: true });
  window.addEventListener("pointerup", onUserEnd, { passive: true });
  viewport.addEventListener("wheel", onWheel, { passive: true });
  window.addEventListener("resize", onResize);

  track._toolsCleanup = () => {
    track.removeEventListener("scroll", onScroll);
    track.removeEventListener("touchstart", onUserStart);
    track.removeEventListener("touchend", onUserEnd);
    track.removeEventListener("touchcancel", onUserEnd);
    viewport.removeEventListener("pointerdown", onUserStart);
    window.removeEventListener("pointerup", onUserEnd);
    viewport.removeEventListener("wheel", onWheel);
    window.removeEventListener("resize", onResize);
  };

  if (prefersReducedMotion) return;
  driftStartTime = performance.now() + 900;
  lastTick = performance.now();

  const tick = (now) => {
    driftRaf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;

    if (!isMobile() || isTouching || now < driftStartTime || now < userInteractingUntil || document.body.classList.contains("pg-open")) {
      return;
    }

    const maxScroll = track.scrollWidth - track.clientWidth;
    if (maxScroll <= 12) return;

    if (now < edgeHoldUntil) return;

    // Gentle speed: rightward 28 px/s, calmer return leftward 20 px/s, easing smoothly near edges
    const distToEdge = driftDir > 0 ? Math.max(0, maxScroll - driftBaseScroll) : Math.max(0, driftBaseScroll);
    const edgeEase = 0.35 + 0.65 * Math.min(1, distToEdge / 52);
    const baseSpeed = driftDir > 0 ? 28 : 20;
    driftBaseScroll += driftDir * baseSpeed * edgeEase * dt;

    if (driftDir > 0 && driftBaseScroll >= maxScroll - 0.5) {
      driftBaseScroll = maxScroll;
      driftDir = -1;
      edgeHoldUntil = now + 1500;
    } else if (driftDir < 0 && driftBaseScroll <= 0.5) {
      driftBaseScroll = 0;
      driftDir = 1;
      edgeHoldUntil = now + 1500;
    }

    isProgrammaticDrift = true;
    lastProgrammaticAt = now;
    track.scrollLeft = driftBaseScroll;
    updateDeckVisualState(viewport, track);
    isProgrammaticDrift = false;
  };

  driftRaf = requestAnimationFrame(tick);
}

function enableHorizontalDrag(el) {
  if (el._dragBound) return; el._dragBound = true;
  let down = false, sx = 0, ss = 0, moved = 0;
  el.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") { down = true; moved = 0; sx = e.clientX; ss = el.scrollLeft; el.dataset.dragging = "0"; } });
  window.addEventListener("pointermove", (e) => { if (!down) return; const dx = e.clientX - sx; moved = Math.max(moved, Math.abs(dx)); if (moved > 6) { el.dataset.dragging = "1"; el.scrollLeft = ss - dx; } });
  window.addEventListener("pointerup", () => { if (!down) return; down = false; setTimeout(() => { el.dataset.dragging = "0"; }, 60); });
}

function renderProjectCtaSection() {
  const container = document.getElementById("project-cta-section");
  if (!container) return;
  const last = getLastProject();
  if (last) {
    const used = (last.toolIds || []).map((id) => appData.tools.find((t) => t.id === id)).filter(Boolean), fc = getUserProjectFiles(last.files).length;
    container.innerHTML = `
      <div class="hmpg-continue-card" id="hmpg-continue-btn" tabindex="0" role="button">
        <div><div class="hmpg-continue-eyebrow"><span class="hmpg-live-dot"></span><span>Continue where you left off</span></div>
          <h3 class="hmpg-continue-title">Continue with “${esc(last.name)}”</h3>
          <div class="hmpg-continue-meta"><span><i class="fa-regular fa-folder"></i> ${fc} file${fc === 1 ? "" : "s"}</span><span>• ${formatRelativeTime(last.updatedAt)}</span></div></div>
        <div class="hmpg-continue-right"><div class="hmpg-continue-tools">${used.slice(0, 3).map((t) => `<img src="${esc(t.src)}" alt="" onerror="this.style.display='none'" loading="lazy" decoding="async" />`).join("")}</div><span class="hmpg-continue-go"><i class="fa-solid fa-arrow-right"></i></span></div>
      </div>`;
    const card = container.querySelector("#hmpg-continue-btn");
    const open = () => window.spRouter?.navigate("room/workspace", { project: last.id }, { triggerEl: card });
    card.addEventListener("click", open); card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    return;
  }

  container.innerHTML = `
    <div class="hmpg-first-proj-card" id="hmpg-start-first-btn" tabindex="0" role="button">
      <svg class="hmpg-obj3d hmpg-obj-guitar" viewBox="0 0 90 90" aria-hidden="true">
        <defs><linearGradient id="gtrBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff6b4a"/><stop offset="55%" stop-color="#e11d48"/><stop offset="100%" stop-color="#7f1d1d"/></linearGradient><linearGradient id="gtrNeck" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="100%" stop-color="#b45309"/></linearGradient></defs>
        <g transform="rotate(-32 45 45)"><rect x="41" y="6" width="8" height="38" rx="2.5" fill="url(#gtrNeck)"/><rect x="39" y="4" width="12" height="9" rx="3" fill="#1e293b"/><path d="M 32 39 C 22 42 24 54 27 60 C 20 69 24 82 45 82 C 66 82 70 69 63 60 C 66 54 68 42 58 39 C 53 38 51 44 45 44 C 39 44 37 38 32 39 Z" fill="url(#gtrBody)"/><ellipse cx="45" cy="61" rx="9" ry="12" fill="rgba(255,255,255,0.2)"/><rect x="38" y="54" width="14" height="5" rx="1.5" fill="#e2e8f0"/><rect x="39" y="67" width="12" height="4" rx="1.5" fill="#94a3b8"/></g>
      </svg>
      <svg class="hmpg-obj3d hmpg-obj-cable" viewBox="0 0 90 90" aria-hidden="true">
        <defs><linearGradient id="cblCord" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fb923c"/><stop offset="100%" stop-color="#c2410c"/></linearGradient></defs>
        <path d="M 16 66 C 14 40 36 46 34 30 C 32 16 56 18 54 36 C 52 50 70 46 66 64" fill="none" stroke="url(#cblCord)" stroke-width="6.5" stroke-linecap="round"/>
        <path d="M 16 66 C 14 40 36 46 34 30 C 32 16 56 18 54 36 C 52 50 70 46 66 64" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.6" stroke-linecap="round"/>
        <rect x="61" y="61" width="10" height="14" rx="2.5" fill="#1e293b"/><rect x="64" y="75" width="4" height="10" rx="1.5" fill="#cbd5e1"/><circle cx="66" cy="86" r="2.2" fill="#e2e8f0"/>
      </svg>
      <svg class="hmpg-obj3d hmpg-obj-knob" viewBox="0 0 80 80" aria-hidden="true">
        <defs><radialGradient id="knbFace" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#64748b"/><stop offset="60%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></radialGradient></defs>
        <path d="M 18 56 A 26 26 0 1 1 62 56" fill="none" stroke="rgba(56,189,248,0.3)" stroke-width="4" stroke-linecap="round"/><path d="M 18 56 A 26 26 0 0 1 56 20" fill="none" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
        <circle cx="40" cy="40" r="18" fill="url(#knbFace)" stroke="rgba(255,255,255,0.28)" stroke-width="1"/><line x1="40" y1="40" x2="51" y2="28" stroke="#fb923c" stroke-width="3" stroke-linecap="round"/>
      </svg>
      <svg class="hmpg-obj3d hmpg-obj-cube" viewBox="0 0 80 80" aria-hidden="true">
        <defs><linearGradient id="cTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="100%" stop-color="#60a5fa"/></linearGradient><linearGradient id="cL" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#818cf8"/><stop offset="100%" stop-color="#4f46e5"/></linearGradient><linearGradient id="cR" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c084fc"/><stop offset="100%" stop-color="#7e22ce"/></linearGradient></defs>
        <polygon points="40,12 66,26 40,40 14,26" fill="url(#cTop)"/><polygon points="14,26 40,40 40,68 14,54" fill="url(#cL)"/><polygon points="40,40 66,26 66,54 40,68" fill="url(#cR)"/>
      </svg>
      <div class="hmpg-first-proj-content">
        <span class="hmpg-first-kicker">Studio Room</span>
        <h3 class="hmpg-first-title">Start your first project</h3>
        <p class="hmpg-first-sub">Plug in a sound, 3D or visual tool, upload your files locally, and bring ideas to life.</p>
        <span class="hmpg-first-btn sp-iri-btn">Create Project <i class="fa-solid fa-arrow-right"></i></span>
      </div>
    </div>`;
  const card = container.querySelector("#hmpg-start-first-btn");
  const open = () => window.spRouter?.navigate("room/create", {}, { triggerEl: card });
  card.addEventListener("click", open); card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
}

function setupOmniSearch() {
  const input = document.getElementById("hmpg-search-input"), panel = document.getElementById("hmpg-search-results"), clearBtn = document.getElementById("hmpg-search-clear");
  if (!input || !panel) return;
  let activeIdx = -1;
  const clearAutofill = () => {
    if (input.hasAttribute("readonly")) {
      input.value = "";
      if (clearBtn) clearBtn.style.display = "none";
    }
  };
  clearAutofill();
  setTimeout(clearAutofill, 120);
  window.addEventListener("pageshow", clearAutofill);
  const unlock = () => { if (input.hasAttribute("readonly")) input.removeAttribute("readonly"); };
  input.addEventListener("pointerdown", unlock);
  input.addEventListener("touchstart", unlock, { passive: true });
  input.addEventListener("focus", unlock);
  const close = () => { panel.classList.remove("is-open"); panel.innerHTML = ""; activeIdx = -1; };
  const run = (raw) => {
    const q = raw.trim().toLowerCase();
    if (clearBtn) clearBtn.style.display = q ? "inline-flex" : "none";
    if (!q) return close();
    const interests = (appData.interests || []).filter((item) => interestMatchesQuery(item, q, appData.tools));
    const directTools = appData.tools.filter((t) => t.name.toLowerCase().includes(q) || (t.categories || []).some((c) => c.toLowerCase().includes(q)));
    const toolMap = new Map(directTools.map((t) => [t.id, t]));
    interests.forEach((item) => getToolsForInterest(item, appData.tools).forEach((t) => { if (!toolMap.has(t.id)) toolMap.set(t.id, t); }));
    const tools = Array.from(toolMap.values());
    const cats = appData.categories.filter((c) => c.label.toLowerCase().includes(q) || (c.code || "").toLowerCase().includes(q) || (c.aliases || []).some((a) => a.toLowerCase().includes(q)));
    const treeLinks = filterTreeLinks(normalizeTreeLinks(appData.treeLinks || []), { query: q }).slice(0, 5);
    const projs = [];
    getProjects().forEach((p) => {
      const userFiles = getUserProjectFiles(p.files);
      const files = userFiles.filter((f) => f.name.toLowerCase().includes(q));
      if (p.name.toLowerCase().includes(q) || (p.notes || "").toLowerCase().includes(q) || files.length) projs.push({ p, files, count: userFiles.length });
    });

    const parts = [];
    if (interests.length) parts.push(`<div class="hmpg-sr-group"><div class="hmpg-sr-label">Interests</div>${interests.slice(0, 4).map((item) => `<button type="button" class="hmpg-sr-item" data-sr="interest::${esc(item.id)}"><span class="hmpg-sr-ico" style="color:${esc(item.accent || "#2563eb")};background:${esc(item.glow || "rgba(59,130,246,0.16)")}">${renderFontAwesomeIconHTML(item.icon)}</span><span class="hmpg-sr-main"><b>${esc(item.label)}</b><small>${esc(item.tagline || item.badge || "Explore interest")}</small></span><span class="hmpg-sr-tag">Explore</span></button>`).join("")}</div>`);
    if (tools.length) parts.push(`<div class="hmpg-sr-group"><div class="hmpg-sr-label">Tools</div>${tools.slice(0, 6).map((t) => `<button type="button" class="hmpg-sr-item" data-sr="tool::${esc(t.id)}"><img src="${esc(t.src)}" alt="" onerror="this.style.display='none'" loading="lazy" decoding="async" /><span class="hmpg-sr-main"><b>${esc(t.name)}</b><small>${esc((t.categories || []).join(" • "))}</small></span><span class="hmpg-sr-tag">Launch</span></button>`).join("")}</div>`);
    if (projs.length) parts.push(`<div class="hmpg-sr-group"><div class="hmpg-sr-label">Projects &amp; Files</div>${projs.slice(0, 5).map(({ p, files, count }) => `<button type="button" class="hmpg-sr-item" data-sr="project::${esc(p.id)}"><span class="hmpg-sr-ico"><i class="fa-solid fa-folder-open"></i></span><span class="hmpg-sr-main"><b>${esc(p.name)}</b><small>${esc(files.length ? `File: ${files.map((f) => f.name).slice(0, 2).join(", ")}` : `${count} file(s)`)}</small></span><span class="hmpg-sr-tag">Room</span></button>`).join("")}</div>`);
    if (cats.length) parts.push(`<div class="hmpg-sr-group"><div class="hmpg-sr-label">Categories</div>${cats.slice(0, 4).map((c) => `<button type="button" class="hmpg-sr-item" data-sr="cat::${esc(c.id)}"><img src="${esc(c.src)}" alt="" class="is-round" onerror="this.style.display='none'" loading="lazy" decoding="async" /><span class="hmpg-sr-main"><b>${esc(c.label)}</b><small>Filter tools (${esc(c.code)})</small></span><span class="hmpg-sr-tag">Filter</span></button>`).join("")}</div>`);
    if (treeLinks.length) parts.push(`<div class="hmpg-sr-group"><div class="hmpg-sr-label">Tree Link Resources</div>${treeLinks.map((link) => `<button type="button" class="hmpg-sr-item" data-sr="tree::${esc(link.id)}"><span class="hmpg-sr-ico"><i class="${esc(link.icon)}"></i></span><span class="hmpg-sr-main"><b>${esc(link.title)}</b><small>${esc(link.categoryLabel)} · ${esc(link.subcategory)} · ${esc(link.domain)}</small></span><span class="hmpg-sr-tag">Open</span></button>`).join("")}</div>`);
    panel.innerHTML = parts.length ? parts.join("") : `<div class="hmpg-sr-empty"><i class="fa-solid fa-magnifying-glass"></i> No matches for “${esc(raw)}”</div>`;
    panel.classList.add("is-open"); activeIdx = -1;
    panel.querySelectorAll("[data-sr]").forEach((btn) => btn.addEventListener("click", () => {
      const [type, id] = btn.dataset.sr.split("::"); close();
      if (type === "interest") window.spRouter?.navigate("explore/interest", { id }, { triggerEl: btn });
      else if (type === "tool") {
        window.spRouter?.navigate("tool", { id }, { triggerEl: btn });
      }
      else if (type === "project") window.spRouter?.navigate("room/workspace", { project: id }, { triggerEl: btn });
      else if (type === "tree") {
        const item = normalizeTreeLinks(appData.treeLinks || []).find((entry) => entry.id === id);
        if (item) window.spRouter?.navigate("dev/tree-link", { q: item.title, link: item.id }, { triggerEl: btn });
      }
      else { if (window.spRouter?.getRoute?.()?.name !== "home") window.spRouter?.navigate("home"); activeCategoryId = id; loadCategories(appData.categories); loadToolsDeck(appData.tools); setTimeout(() => document.getElementById("tools-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }
    }));
  };

  input.addEventListener("input", () => run(input.value));
  input.addEventListener("focus", () => { if (input.value.trim()) run(input.value); });
  clearBtn?.addEventListener("click", () => { input.value = ""; close(); input.focus(); });
  input.addEventListener("keydown", (e) => {
    const items = [...panel.querySelectorAll(".hmpg-sr-item")];
    if (!items.length) { if (e.key === "Escape") close(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); activeIdx = (activeIdx + 1) % items.length; }
    else if (e.key === "ArrowUp") { e.preventDefault(); activeIdx = (activeIdx - 1 + items.length) % items.length; }
    else if (e.key === "Enter" && activeIdx >= 0) { e.preventDefault(); items[activeIdx]?.click(); return; }
    else if (e.key === "Escape") { close(); return; } else return;
    items.forEach((el, idx) => el.classList.toggle("is-highlighted", idx === activeIdx));
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".hmpg-search-container")) close(); });
}

function syncProfileEverywhere() {
  const profile = getProfile();
  const dAv = document.querySelector(".hmpg-profile-avatar"), dName = document.querySelector(".hmpg-profile-name"), dMail = document.querySelector(".hmpg-profile-email"), dBtn = document.querySelector(".hmpg-profile-btn");
  const username = normalizeUsername(profile.username || "");
  const bioSnippet = String(profile.bio || "").trim();
  if (dName) dName.textContent = profile.name || "Waiting for user";
  if (dMail) dMail.textContent = username ? `@${username}` : (bioSnippet ? bioSnippet.slice(0, 64) : "Tap Open Profile to customize");
  if (dBtn) { dBtn.textContent = isAdminProfile() ? "Admin Profile" : "Open Profile"; dBtn.setAttribute("data-go", "profile"); }
  if (dAv) {
    if (profile.avatarDataUrl) {
      dAv.src = profile.avatarDataUrl; dAv.style.display = "block";
      if (dAv.nextElementSibling?.classList.contains("hmpg-avatar-placeholder")) dAv.nextElementSibling.remove();
    } else {
      dAv.style.display = "none";
      if (!dAv.nextElementSibling?.classList.contains("hmpg-avatar-placeholder")) dAv.insertAdjacentHTML("afterend", '<div class="hmpg-profile-avatar hmpg-avatar-placeholder"><i class="fa-solid fa-user"></i></div>');
    }
  }
  const slot = document.getElementById("ftrr-profile-icon-slot");
  if (slot) {
    slot.innerHTML = profile.avatarDataUrl
      ? `<img src="${esc(profile.avatarDataUrl)}" alt="Profile" class="ftrr-profile-thumb"  loading="lazy" decoding="async" />`
      : `<span class="ftrr-profile-placeholder"><i class="fa-regular fa-user"></i></span>`;
  }
}

function toggleMenu() {
  const menu = document.getElementById("hmpg-menu"), trigger = document.querySelector(".hmpg-hd-menu");
  if (!menu) return;

  const open = !menu.classList.contains("hmpg-menu-open");

  if (open) {
    // Make the dialog available before moving keyboard focus into it.
    menu.inert = false;
    menu.removeAttribute("inert");
    menu.setAttribute("aria-hidden", "false");
    menu.classList.add("hmpg-menu-open");
    trigger?.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => menu.querySelector(".hmpg-menu-close-btn")?.focus());
    return;
  }

  // Return focus before hiding the dialog from assistive technology.
  if (menu.contains(document.activeElement)) trigger?.focus();
  menu.classList.remove("hmpg-menu-open");
  menu.setAttribute("aria-hidden", "true");
  menu.inert = true;
  menu.setAttribute("inert", "");
  trigger?.setAttribute("aria-expanded", "false");
  document.body.style.overflow = "";
}
function setupMenuInteractions() {
  const menu = document.getElementById("hmpg-menu");
  menu?.addEventListener("click", (e) => { if (e.target === menu && menu.classList.contains("hmpg-menu-open")) toggleMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu?.classList.contains("hmpg-menu-open")) toggleMenu(); });
}
function syncExploreHeaderBtn(routeName = window.spRouter?.getRoute?.()?.name || "home") {
  const btn = document.querySelector('[data-action="explore"]');
  if (!btn) return;
  const onExplore = routeName === "explore" || routeName === "explore/interest";
  const onSaved = routeName === "explore/saved";
  const count = getSavedTotalCount();
  btn.classList.toggle("is-saved-mode", onExplore);
  btn.classList.toggle("is-explore-back", onSaved);
  if (onExplore) {
    btn.title = "Open Saved Tools & Resources";
    btn.setAttribute("aria-label", "Open Saved Tools & Resources");
    btn.innerHTML = `<span class="hmpg-hd-label">Saved</span>${count ? `<span class="hmpg-hd-saved-count">${count}</span>` : ""}`;
  } else {
    btn.title = onSaved ? "Back to Explore" : "Explore Studio";
    btn.setAttribute("aria-label", onSaved ? "Back to Explore" : "Explore Studio");
    btn.innerHTML = `<span class="hmpg-hd-label">Explore</span>`;
  }
}

function syncToolSaveButtons() {
  document.querySelectorAll("[data-save-tool]").forEach((btn) => {
    const saved = isItemSaved("tools", btn.dataset.saveTool);
    btn.classList.toggle("is-saved", saved);
    btn.title = saved ? "Saved" : "Save";
    btn.setAttribute("aria-label", saved ? "Remove from Saved" : "Save tool");
    const ico = btn.querySelector("i");
    if (ico) ico.className = `${saved ? "fa-solid" : "fa-regular"} fa-bookmark`;
  });
  document.querySelectorAll("[data-save-interest]").forEach((btn) => {
    const saved = isItemSaved("interests", btn.dataset.saveInterest);
    btn.classList.toggle("is-saved", saved);
    btn.title = saved ? "Saved" : "Save";
    btn.setAttribute("aria-label", saved ? "Remove from Saved" : "Save interest");
    const ico = btn.querySelector("i");
    if (ico) ico.className = `${saved ? "fa-solid" : "fa-regular"} fa-bookmark`;
    const lbl = btn.querySelector("span");
    if (lbl) lbl.textContent = saved ? "Saved" : "Save";
  });
}

function setupHeaderActions() {
  const exploreBtn = document.querySelector('[data-action="explore"]');
  exploreBtn?.addEventListener("click", () => {
    const current = window.spRouter?.getRoute?.()?.name || "home";
    if (current === "explore" || current === "explore/interest") {
      window.spRouter?.navigate("explore/saved", {}, { triggerEl: exploreBtn });
    } else if (current === "explore/saved") {
      window.spRouter?.navigate("explore", {}, { triggerEl: exploreBtn, direction: "back" });
    } else {
      window.spRouter?.navigate("explore", {}, { triggerEl: exploreBtn });
    }
  });
  document.querySelector('[data-action="heavyduty"]')?.addEventListener("click", () => window.spRouter?.navigate("room"));
  document.querySelector('[data-action="bag"]')?.addEventListener("click", () => window.spRouter?.navigate("room/create"));
  document.addEventListener("click", (e) => {
    const saveToolBtn = e.target.closest("[data-save-tool]");
    if (saveToolBtn) {
      e.preventDefault();
      e.stopPropagation();
      const saved = toggleSavedItem("tools", saveToolBtn.dataset.saveTool);
      showToast(saved ? "Saved to Explore → Saved" : "Removed from Saved");
      return;
    }
    const saveIntBtn = e.target.closest("[data-save-interest]");
    if (saveIntBtn) {
      e.preventDefault();
      e.stopPropagation();
      const saved = toggleSavedItem("interests", saveIntBtn.dataset.saveInterest);
      showToast(saved ? "Saved to Explore → Saved" : "Removed from Saved");
    }
  });
  syncExploreHeaderBtn();
  window.addEventListener("sp:route-changed", (e) => syncExploreHeaderBtn(e.detail?.name));
  window.addEventListener("sp:saved-changed", () => {
    syncExploreHeaderBtn();
    syncToolSaveButtons();
  });
}

function setupDashboardAuthModal() {
  const modal = document.getElementById("dashboard-modal");
  if (!modal) return;
  window.openDashboardModal = async () => {
    if (document.getElementById("hmpg-menu")?.classList.contains("hmpg-menu-open")) toggleMenu();
    if (isAdminProfile(await session())) { window.spRouter?.navigate("profile/admin"); return; }
    modal.style.display = "flex";
    setTimeout(() => document.getElementById("dashboard-password")?.focus(), 80);
  };
  window.closeDashboardModal = () => {
    modal.style.display = "none";
    document.getElementById("dashboard-password").value = "";
    document.getElementById("dashboard-error").textContent = "";
  };
  window.checkDashboardPassword = async () => {
    const email = document.getElementById("dashboard-email")?.value?.trim() || "", pass = document.getElementById("dashboard-password")?.value || "", err = document.getElementById("dashboard-error");
    if (!email || !pass) { if (err) err.textContent = "Enter your Supabase email and password to sign in as admin."; return; }
    try {
      await signIn(email, pass);
      const activeSession = await session();
      let isCloudAdmin = String(activeSession?.user?.app_metadata?.role || "").toLowerCase() === "admin";
      if (!isCloudAdmin) {
        try {
          const client = await db();
          const { data, error } = await client.functions.invoke("sp-flow-agent", { body: { action: "identity" } });
          if (!error && data?.isAdmin === true) isCloudAdmin = true;
        } catch {
          // Keep device-admin mode unlocked when the identity function is unreachable.
        }
      }
      setSupabaseAdminActive(isCloudAdmin);
      setAdminLocal(true);
      window.closeDashboardModal();
      showToast(isCloudAdmin
        ? "Signed in as Cloud Admin"
        : "Admin Studio unlocked on this device. Global cloud publish requires an allowlisted admin account.");
      window.spRouter?.navigate("profile/admin");
    } catch (e) {
      setSupabaseAdminActive(false);
      setAdminLocal(false);
      if (err) err.textContent = e.message || "Admin sign-in failed. Check your email and password.";
    }
  };
}

function updateThemeControls(mode, isDark) {
  const menuToggle = document.getElementById("hmpg-theme-toggle");
  if (menuToggle) menuToggle.checked = isDark;
  const profileToggle = document.getElementById("pg-theme");
  if (profileToggle) profileToggle.checked = isDark;

  document.querySelectorAll("[data-theme-mode]").forEach((button) => {
    const selected = button.dataset.themeMode === mode;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  });
}

function applyThemePreference(preference) {
  const mode = normalizeThemePreference(preference);
  const systemPrefersDark = themeMediaQuery
    ? themeMediaQuery.matches
    : window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = resolveThemeIsDark(mode, systemPrefersDark);
  document.documentElement.classList.toggle("hmpg-dark-mode", isDark);

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", isDark ? "#0b0e14" : "#eef1f6");
  updateThemeControls(mode, isDark);
}

function setThemePreference(preference) {
  const mode = normalizeThemePreference(preference);
  localStorage.setItem("theme", mode);
  applyThemePreference(mode);
}

function toggleTheme() {
  const isDark = document.documentElement.classList.contains("hmpg-dark-mode");
  setThemePreference(isDark ? "light" : "dark");
}

let themeMediaQuery = null;
function initializeTheme() {
  themeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const saved = localStorage.getItem("theme");
  const mode = normalizeThemePreference(saved || "system");
  if (saved !== mode) localStorage.setItem("theme", mode);
  applyThemePreference(mode);

  const handleSystemThemeChange = () => {
    if (normalizeThemePreference(localStorage.getItem("theme")) === "system") {
      applyThemePreference("system");
    }
  };
  if (typeof themeMediaQuery.addEventListener === "function") {
    themeMediaQuery.addEventListener("change", handleSystemThemeChange);
  } else {
    themeMediaQuery.addListener?.(handleSystemThemeChange);
  }

  window.addEventListener("storage", (event) => {
    if (event.key === "theme") applyThemePreference(event.newValue || "system");
  });
}

function setupFooterGlassNavigation() {
  const footer = document.querySelector(".ftrr-footer"), links = document.querySelectorAll(".ftrr-footer-link"), pointer = document.querySelector(".ftrr-anchored-pointer");
  if (!footer || !links.length || !pointer) return;
  let selectedLink = document.querySelector(".ftrr-footer-link.ftrr-selected") || links[0];
  const move = (target) => {
    if (!target) return;
    const f = footer.getBoundingClientRect(), t = target.getBoundingClientRect();
    pointer.style.width = `${t.width}px`; pointer.style.height = `${t.height}px`;
    pointer.style.transform = `translate3d(${t.left - f.left}px, ${t.top - f.top}px, 0)`; pointer.style.opacity = "1";
  };
  requestAnimationFrame(() => move(selectedLink));
  window.addEventListener("resize", () => requestAnimationFrame(() => move(selectedLink)));
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => requestAnimationFrame(() => move(selectedLink))).observe(footer);
  window.addEventListener("sp:nav-sync", (e) => { if (e.detail?.button) { selectedLink = e.detail.button; requestAnimationFrame(() => move(selectedLink)); } });
  links.forEach((l) => {
    l.addEventListener("click", (e) => { e.preventDefault(); selectedLink = l; move(selectedLink); });
    l.addEventListener("mouseenter", () => move(l)); l.addEventListener("focus", () => move(l));
    l.addEventListener("mouseleave", () => move(selectedLink)); l.addEventListener("blur", () => move(selectedLink));
  });
}

window.toggleMenu = toggleMenu;
window.toggleTheme = toggleTheme;
window.setThemePreference = setThemePreference;