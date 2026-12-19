// js/tree-link.js — Interactive 3D Neural Blueprint UI for Free Web Resources (#dev/tree-link).
import { defaultData, normalizeAppData } from "./data.js";
import { readCache } from "./db.js";
import { getPouches, isAdminProfile, saveLinkToPouch } from "./store.js";
import {
  TREE_LINK_CATEGORIES,
  buildNeuralTreeLayout,
  filterTreeLinks,
  getTreeLinkTaxonomy,
  normalizeTreeLinks,
  projectTreePoint,
  resolveCategoryMeta,
} from "./tree-link-data.js";

const esc = (s = "") =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function toast(message, type = "info") {
  window.dispatchEvent(new CustomEvent("sp:toast", { detail: { message, type } }));
}

function loadTreeLinks() {
  const cached = readCache();
  const data = cached || normalizeAppData(defaultData);
  return normalizeTreeLinks(data.treeLinks);
}

function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function hexAlpha(hex = "#38bdf8", alpha = 1) {
  const clean = String(hex || "").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return `rgba(56,189,248,${alpha})`;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export const treeLinkRoute = {
  parentTab: "dev",
  cacheable: false,
  render: () => {
    const links = loadTreeLinks();
    const taxonomy = getTreeLinkTaxonomy(links).filter((c) => c.links.length > 0);
    const admin = isAdminProfile();
    const spectrumCols = taxonomy.length
      ? taxonomy
      : TREE_LINK_CATEGORIES;

    return `
      <div class="tl-page-wrap tl-fullscreen-wrap">
        <section class="tl-shell" id="tl-shell" aria-label="SP-Flow Tree Link 3D neural resource map">
          <header class="tl-topbar">
            <div class="tl-head-left">
              <button type="button" class="tl-back-btn" data-action="back" aria-label="Back to Dev">
                <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
              </button>
              <div class="tl-brand-block">
                <div class="tl-brand-row">
                  <span class="tl-brand-prefix">sp-flow<span class="tl-brand-dot">.</span></span>
                  <h1 class="tl-brand-title">Tree Link</h1>
                  <span class="tl-brand-sub" id="tl-summary-count">${links.length} free web resources</span>
                </div>
                <div class="tl-spectrum-bar" id="tl-spectrum-bar" role="group" aria-label="Quick category spectrum">
                  ${spectrumCols.map((c) => `
                    <button
                      type="button"
                      class="tl-spectrum-seg"
                      data-tl-cat="${esc(c.id)}"
                      style="background:${esc(c.color)}"
                      title="${esc(c.label)}"
                      aria-label="Filter ${esc(c.label)}"
                    ></button>
                  `).join("")}
                </div>
              </div>
            </div>

            <div class="tl-controls-right">
              <label class="tl-search-wrap" aria-label="Search free tools, movies, and media">
                <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <input id="tl-search" class="tl-search-input" type="search" placeholder="Search free tools, movies, AI..." autocomplete="off" />
              </label>
              ${admin ? `<button type="button" class="tl-admin-edit-btn" data-tl-admin-manage><i class="fa-solid fa-pen-to-square"></i> Manage</button>` : ""}
            </div>
          </header>

          <nav class="tl-tax-strip" aria-label="Tree Link categories">
            <div class="tl-cat-row" id="tl-cat-row"></div>
            <div class="tl-sub-row" id="tl-sub-row"></div>
          </nav>

          <div class="tl-stage-wrap">
            <div class="tl-canvas-zone" id="tl-canvas-zone">
              <canvas id="tl-canvas" class="tl-canvas" aria-label="Interactive 3D neural tree blueprint"></canvas>

              <div class="tl-orbit-controls" role="group" aria-label="3D view controls">
                <button type="button" class="tl-orbit-btn" id="tl-zoom-in" title="Zoom in" aria-label="Zoom in"><i class="fa-solid fa-plus"></i></button>
                <button type="button" class="tl-orbit-btn" id="tl-zoom-out" title="Zoom out" aria-label="Zoom out"><i class="fa-solid fa-minus"></i></button>
                <button type="button" class="tl-orbit-btn" id="tl-reset-cam" title="Reset 3D view" aria-label="Reset 3D view"><i class="fa-solid fa-crosshairs"></i></button>
              </div>

              <div class="tl-index-block" aria-live="polite">
                <span class="tl-index-num" id="tl-idx-cur">01</span>
                <span class="tl-index-total" id="tl-idx-tot">${String(Math.max(1, links.length)).padStart(2, "0")}</span>
                <span class="tl-index-cap" id="tl-idx-cap">Drag to orbit · Tap any node</span>
              </div>

              <div class="tl-edge-meta" aria-hidden="true">SP-FLOW · 3D NEURAL BLUEPRINT</div>
            </div>

            <article class="tl-link-card tl-link-card-fixed" id="tl-link-card" aria-live="polite"></article>
          </div>
        </section>
      </div>
    `;
  },
  mount: (page, { back, navigate, params = {} }) => {
    page.querySelector("[data-action='back']")?.addEventListener("click", () => back());
    page.querySelector("[data-tl-admin-manage]")?.addEventListener("click", () => {
      navigate("profile/admin-home", { tab: "treeLinks" });
    });

    const shell = page.querySelector("#tl-shell");
    const canvasZone = page.querySelector("#tl-canvas-zone");
    const canvas = page.querySelector("#tl-canvas");
    const ctx = canvas?.getContext("2d");
    const catRow = page.querySelector("#tl-cat-row");
    const subRow = page.querySelector("#tl-sub-row");
    const cardEl = page.querySelector("#tl-link-card");
    const searchInput = page.querySelector("#tl-search");
    const idxCurEl = page.querySelector("#tl-idx-cur");
    const idxTotEl = page.querySelector("#tl-idx-tot");
    const idxCapEl = page.querySelector("#tl-idx-cap");
    const summaryCountEl = page.querySelector("#tl-summary-count");

    let allLinks = loadTreeLinks();
    let layout = buildNeuralTreeLayout(allLinks);
    let activeCategory = "all";
    let activeSubcategory = "all";
    let searchQuery = "";
    let filteredLinks = filterTreeLinks(allLinks, { categoryId: activeCategory, subcategory: activeSubcategory, query: searchQuery });
    let activeLinkId = filteredLinks[0]?.id || allLinks[0]?.id || "";
    let hoveredNodeId = "";
    let selectedPouchId = "";
    let linkCardDismissTimer = 0;
    let linkCardFadeTimer = 0;
    let linkCardPinned = false;

    const showLinkCard = ({ autoHide = true } = {}) => {
      if (!cardEl) return;
      window.clearTimeout(linkCardDismissTimer);
      window.clearTimeout(linkCardFadeTimer);
      cardEl.classList.remove("is-fading");
      cardEl.classList.add("is-visible");
      linkCardPinned = false;
      if (autoHide) {
        linkCardDismissTimer = window.setTimeout(() => {
          if (linkCardPinned) return;
          cardEl.classList.add("is-fading");
          linkCardFadeTimer = window.setTimeout(() => {
            cardEl.classList.remove("is-visible", "is-fading");
          }, 260);
        }, 2000);
      }
    };
    const pinLinkCard = () => {
      if (!cardEl) return;
      linkCardPinned = true;
      window.clearTimeout(linkCardDismissTimer);
      window.clearTimeout(linkCardFadeTimer);
      cardEl.classList.remove("is-fading");
      cardEl.classList.add("is-visible");
    };
    const dismissLinkCard = () => {
      linkCardPinned = false;
      window.clearTimeout(linkCardDismissTimer);
      window.clearTimeout(linkCardFadeTimer);
      if (!cardEl) return;
      cardEl.classList.add("is-fading");
      linkCardFadeTimer = window.setTimeout(() => {
        cardEl.classList.remove("is-visible", "is-fading");
      }, 260);
    };

    const routeQuery = String(params.q || params.query || "").trim();
    const routeLinkId = String(params.link || params.linkId || "").trim();
    if (routeQuery) {
      searchQuery = routeQuery;
      if (searchInput) searchInput.value = routeQuery;
      const routeMatches = filterTreeLinks(allLinks, { query: routeQuery });
      activeLinkId = routeMatches.find((item) => item.id === routeLinkId)?.id || routeMatches[0]?.id || activeLinkId;
      if (routeMatches.length) {
        activeCategory = routeMatches.find((item) => item.id === activeLinkId)?.category || "all";
        activeSubcategory = routeMatches.find((item) => item.id === activeLinkId)?.subcategory || "all";
      }
    }

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const camera = {
      yaw: -0.18,
      pitch: 0.14,
      zoom: 1.05,
      focusX: 0,
      focusY: 6,
      focusZ: 0,
      targetYaw: -0.18,
      targetPitch: 0.14,
      targetZoom: 1.05,
      targetFocusX: 0,
      targetFocusY: 6,
      targetFocusZ: 0,
      fov: 560,
      centerX: 240,
      centerY: 220,
    };

    let autoSpinAngle = 0;
    let userInteracting = false;
    let destroyed = false;
    let rafId = 0;
    let startTime = performance.now();
    let hitNodes = [];

    function focusCameraOnTarget({ categoryId = activeCategory, subcategory = activeSubcategory, linkId = activeLinkId } = {}) {
      const targetNode =
        (linkId && layout.nodes.find((n) => n.kind === "link" && n.linkId === linkId)) ||
        (subcategory !== "all" && layout.nodes.find((n) => n.kind === "subcategory" && n.categoryId === categoryId && n.subcategory === subcategory)) ||
        (categoryId !== "all" && layout.nodes.find((n) => n.kind === "category" && n.categoryId === categoryId)) ||
        layout.nodes[0];

      if (!targetNode || categoryId === "all") {
        camera.targetFocusX = 0;
        camera.targetFocusY = 6;
        camera.targetFocusZ = 0;
        camera.targetZoom = canvasZone && canvasZone.clientWidth < 640 ? 0.88 : 1.04;
        return;
      }

      // Frame slightly between branch hub and active leaf so the user always sees surrounding neural architecture
      const catNode = layout.nodes.find((n) => n.kind === "category" && n.categoryId === targetNode.categoryId);
      const bx = catNode ? catNode.x * 0.45 + targetNode.x * 0.55 : targetNode.x * 0.7;
      const by = catNode ? catNode.y * 0.45 + targetNode.y * 0.55 : targetNode.y * 0.7;
      const bz = catNode ? catNode.z * 0.45 + targetNode.z * 0.55 : targetNode.z * 0.7;
      camera.targetFocusX = bx * 0.65;
      camera.targetFocusY = by * 0.65;
      camera.targetFocusZ = bz * 0.55;
      camera.targetZoom = canvasZone && canvasZone.clientWidth < 640 ? 1.05 : 1.24;
    }

    function syncSpectrumBar() {
      page.querySelectorAll(".tl-spectrum-seg").forEach((seg) => {
        const isAct = activeCategory !== "all" && seg.dataset.tlCat === activeCategory;
        seg.classList.toggle("is-active", isAct);
      });
    }

    function renderTaxonomyBars() {
      const tax = getTreeLinkTaxonomy(allLinks).filter((c) => c.links.length > 0);
      if (catRow) {
        catRow.innerHTML = `
          <button type="button" class="tl-cat-tab ${activeCategory === "all" ? "is-active" : ""}" data-tl-cat="all" style="--tl-cat-color:#e2e8f0">
            <span class="tl-cat-dot" style="background:linear-gradient(135deg,#38bdf8,#f472b6,#fde047)"></span>
            <span>All</span>
            <small>${allLinks.length}</small>
          </button>
          ${tax.map((cat) => `
            <button type="button" class="tl-cat-tab ${activeCategory === cat.id ? "is-active" : ""}" data-tl-cat="${esc(cat.id)}" style="--tl-cat-color:${esc(cat.color)}">
              <span class="tl-cat-dot"></span>
              <span>${esc(cat.label)}</span>
              <small>${cat.count}</small>
            </button>
          `).join("")}
        `;
      }

      const activeCatObj = tax.find((c) => c.id === activeCategory);
      if (subRow) {
        if (!activeCatObj) {
          subRow.innerHTML = `<span style="font-size:11.5px;color:#64748b;padding:4px 2px">Pick a branch (AI · Dev Tools · Editing · Games · Entertainment) to zoom subcategories</span>`;
        } else {
          subRow.innerHTML = `
            <button type="button" class="tl-sub-tab ${activeSubcategory === "all" ? "is-active" : ""}" data-tl-sub="all" style="--tl-sub-accent:${esc(activeCatObj.color)}">All ${esc(activeCatObj.label)}</button>
            ${activeCatObj.subcategories.map((sub) => `
              <button type="button" class="tl-sub-tab ${activeSubcategory === sub.label ? "is-active" : ""}" data-tl-sub="${esc(sub.label)}" style="--tl-sub-accent:${esc(activeCatObj.color)}">${esc(sub.label)} (${sub.count})</button>
            `).join("")}
          `;
        }
      }

      page.querySelectorAll("[data-tl-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeCategory = btn.dataset.tlCat || "all";
          activeSubcategory = "all";
          refreshSelection({ refocus: true });
        });
      });

      subRow?.querySelectorAll("[data-tl-sub]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeSubcategory = btn.dataset.tlSub || "all";
          refreshSelection({ refocus: true });
        });
      });

      syncSpectrumBar();
    }

    function isUrlAlreadyInAnyPouch(url, pouches) {
      return pouches.some((p) =>
        (p.items || []).some((it) => it.kind === "note" && String(it.content || "").includes(url))
      );
    }

    function renderLinkCard() {
      if (!cardEl) return;
      const pouches = getPouches();
      const total = filteredLinks.length;
      const activeIdx = Math.max(0, filteredLinks.findIndex((l) => l.id === activeLinkId));
      const link = filteredLinks[activeIdx] || null;

      if (summaryCountEl) {
        summaryCountEl.textContent = `${total} ${total === 1 ? "resource" : "resources"} shown`;
      }
      if (idxCurEl) {
        idxCurEl.textContent = String(total ? activeIdx + 1 : 0).padStart(2, "0");
      }
      if (idxTotEl) {
        idxTotEl.textContent = String(total).padStart(2, "0");
      }

      if (!link) {
        cardEl.innerHTML = `<div class="tl-empty-note">No free resources match your current filter. Clear search or switch branch.</div>`;
        if (idxCapEl) idxCapEl.textContent = "No matching nodes";
        return;
      }

      const catMeta = resolveCategoryMeta(link.category);
      const savedInPouch = isUrlAlreadyInAnyPouch(link.url, pouches);
      cardEl.style.setProperty("--tl-accent", catMeta.color);
      if (idxCapEl) {
        idxCapEl.textContent = `${link.categoryLabel} · ${link.subcategory}`;
      }

      cardEl.innerHTML = `
        <div class="tl-card-top">
          <div class="tl-source-badge">
            <span class="tl-source-icon" aria-hidden="true"><i class="${esc(link.icon)}"></i></span>
            <div class="tl-source-titles">
              <h3 class="tl-card-title">${esc(link.title)}</h3>
              <div class="tl-card-meta">
                <b>${esc(link.categoryLabel)}</b>
                <span aria-hidden="true">·</span>
                <span>${esc(link.subcategory)}</span>
              </div>
            </div>
          </div>
          <div class="tl-stepper">
            <button type="button" class="tl-step-btn" data-tl-step="-1" aria-label="Previous resource" title="Previous"><i class="fa-solid fa-chevron-left"></i></button>
            <button type="button" class="tl-step-btn" data-tl-step="1" aria-label="Next resource" title="Next"><i class="fa-solid fa-chevron-right"></i></button>
          </div>
        </div>

        <div class="tl-card-domain-row">
          <span class="tl-card-domain"><i class="fa-solid fa-link" aria-hidden="true"></i> ${esc(link.domain)}</span>
          <span class="tl-card-free">${esc(link.freeNote)}</span>
        </div>

        <p class="tl-card-desc-desktop">${esc(link.description)}</p>
        <p class="tl-card-desc-mobile">${esc(link.shortDesc)}</p>
        <details class="tl-card-details-mobile">
          <summary>Full resource guide</summary>
          <p>${esc(link.description)}</p>
        </details>

        <div class="tl-card-actions">
          <a class="tl-visit-btn" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">
            <span>Open Free Site</span>
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
          </a>
          <button type="button" class="tl-card-icon-btn" id="tl-copy-url" title="Copy URL">
            <i class="fa-regular fa-copy" aria-hidden="true"></i>
            <span>Copy</span>
          </button>
          <button type="button" class="tl-card-icon-btn ${savedInPouch ? "is-pouched" : ""}" id="tl-add-pouch" title="Add to Pouch">
            <i class="fa-solid ${savedInPouch ? "fa-check" : "fa-vault"}" aria-hidden="true"></i>
            <span>${savedInPouch ? "In Pouch" : "Add to Pouch"}</span>
          </button>
        </div>

        ${pouches.length ? `
          <div class="tl-pouch-picker">
            <label for="tl-pouch-target" style="font-size:11.5px;color:#94a3b8;white-space:nowrap">Target Pouch:</label>
            <select id="tl-pouch-target" class="tl-pouch-select">
              ${pouches.map((p) => `<option value="${esc(p.id)}" ${(selectedPouchId ? p.id === selectedPouchId : p.name.toLowerCase() === "tree links") ? "selected" : ""}>${esc(p.name)} (${p.items?.length || 0})</option>`).join("")}
            </select>
          </div>
        ` : ""}
      `;

      cardEl.querySelector("[data-tl-card-close]")?.addEventListener("click", (event) => {
        event.stopPropagation();
        dismissLinkCard();
      });
      cardEl.querySelectorAll("[data-tl-step]").forEach((btn) => {
        btn.addEventListener("click", () => {
          pinLinkCard();
          if (!filteredLinks.length) return;
          const dir = Number(btn.dataset.tlStep) || 1;
          const nextIdx = (activeIdx + dir + filteredLinks.length) % filteredLinks.length;
          activeLinkId = filteredLinks[nextIdx].id;
          focusCameraOnTarget({ categoryId: activeCategory, subcategory: activeSubcategory, linkId: activeLinkId });
          renderLinkCard();
        });
      });

      cardEl.querySelector("#tl-copy-url")?.addEventListener("click", async () => {
        try {
          await navigator.clipboard?.writeText(link.url);
          toast(`Copied ${link.domain}`);
        } catch {
          toast("Clipboard unavailable", "error");
        }
      });

      const pouchSel = cardEl.querySelector("#tl-pouch-target");
      pouchSel?.addEventListener("change", () => {
        selectedPouchId = pouchSel.value;
      });

      cardEl.querySelector("#tl-add-pouch")?.addEventListener("click", () => {
        const chosenId = pouchSel?.value || selectedPouchId || "";
        const res = saveLinkToPouch(link, chosenId);
        if (res.status === "exists") {
          toast(`Already inside "${res.pouch.name}"`);
        } else {
          toast(`Saved "${link.title}" to Pouch "${res.pouch.name}"`);
        }
        renderLinkCard();
      });
    }

    function refreshSelection({ refocus = false, showDetails = false } = {}) {
      filteredLinks = filterTreeLinks(allLinks, {
        categoryId: activeCategory,
        subcategory: activeSubcategory,
        query: searchQuery,
      });
      if (!filteredLinks.some((l) => l.id === activeLinkId)) {
        activeLinkId = filteredLinks[0]?.id || "";
      }
      if (refocus) focusCameraOnTarget();
      renderTaxonomyBars();
      renderLinkCard();
      if (showDetails && filteredLinks.length) showLinkCard({ autoHide: true });
      if (reducedMotion) drawFrame(performance.now());
    }

    searchInput?.addEventListener("input", () => {
      searchQuery = searchInput.value;
      const matches = filterTreeLinks(allLinks, { query: searchQuery });
      activeLinkId = matches[0]?.id || "";
      refreshSelection({ refocus: false, showDetails: Boolean(searchQuery.trim() && matches.length) });
    });

    cardEl?.addEventListener("pointerdown", pinLinkCard);
    cardEl?.addEventListener("focusin", pinLinkCard);

    page.querySelector("#tl-zoom-in")?.addEventListener("click", () => {
      camera.targetZoom = Math.min(2.3, camera.targetZoom + 0.22);
      if (reducedMotion) drawFrame(performance.now());
    });
    page.querySelector("#tl-zoom-out")?.addEventListener("click", () => {
      camera.targetZoom = Math.max(0.55, camera.targetZoom - 0.22);
      if (reducedMotion) drawFrame(performance.now());
    });
    page.querySelector("#tl-reset-cam")?.addEventListener("click", () => {
      camera.targetYaw = -0.18;
      camera.targetPitch = 0.14;
      focusCameraOnTarget({ categoryId: "all", subcategory: "all", linkId: "" });
      if (reducedMotion) drawFrame(performance.now());
    });

    // ResizeObserver for crisp HiDPI canvas sizing
    function resizeCanvas() {
      if (!canvas || !canvasZone) return;
      const rect = canvasZone.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(260, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      camera.centerX = w < 860 ? w * 0.5 : w * 0.42;
      camera.centerY = h * 0.48;
      camera.fov = Math.max(420, Math.min(680, Math.min(w, h) * 1.15));
      if (reducedMotion) drawFrame(performance.now());
    }

    const resizeObserver = new ResizeObserver(resizeCanvas);
    if (canvasZone) resizeObserver.observe(canvasZone);
    resizeCanvas();

    // Pointer Drag Orbit + Click Hit-Testing
    let pointerDown = false;
    let dragStart = { x: 0, y: 0, yaw: 0, pitch: 0 };
    let pointerTravel = 0;

    canvas?.addEventListener("pointerdown", (e) => {
      pointerDown = true;
      userInteracting = true;
      pointerTravel = 0;
      dragStart = { x: e.clientX, y: e.clientY, yaw: camera.targetYaw, pitch: camera.targetPitch };
      canvas.setPointerCapture?.(e.pointerId);
    });

    canvas?.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (pointerDown) {
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        pointerTravel = Math.hypot(dx, dy);
        camera.targetYaw = dragStart.yaw + dx * 0.0065;
        camera.targetPitch = Math.max(-1.1, Math.min(1.1, dragStart.pitch + dy * 0.0065));
        if (reducedMotion) drawFrame(performance.now());
        return;
      }

      // Hover hit-test
      let best = "";
      let bestDist = 18;
      for (let i = hitNodes.length - 1; i >= 0; i--) {
        const hn = hitNodes[i];
        if (hn.node.kind === "core") continue;
        const d = Math.hypot(hn.x - mx, hn.y - my);
        if (d < bestDist) {
          bestDist = d;
          best = hn.node.id;
        }
      }
      hoveredNodeId = best;
      canvas.style.cursor = hoveredNodeId ? "pointer" : "grab";
    });

    canvas?.addEventListener("pointerup", (e) => {
      const wasClick = pointerDown && pointerTravel < 7;
      pointerDown = false;
      setTimeout(() => { userInteracting = false; }, 1200);
      if (!wasClick) return;

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let hit = null;
      let minDist = 22;
      for (let i = hitNodes.length - 1; i >= 0; i--) {
        const hn = hitNodes[i];
        const d = Math.hypot(hn.x - mx, hn.y - my);
        if (d < minDist) {
          minDist = d;
          hit = hn.node;
        }
      }
      if (!hit) return;

      if (hit.kind === "core") {
        activeCategory = "all";
        activeSubcategory = "all";
        refreshSelection({ refocus: true });
      } else if (hit.kind === "category") {
        activeCategory = hit.categoryId;
        activeSubcategory = "all";
        refreshSelection({ refocus: true });
      } else if (hit.kind === "subcategory") {
        activeCategory = hit.categoryId;
        activeSubcategory = hit.subcategory;
        refreshSelection({ refocus: true });
      } else if (hit.kind === "link") {
        activeCategory = hit.categoryId;
        activeSubcategory = hit.subcategory;
        activeLinkId = hit.linkId;
        refreshSelection({ refocus: true, showDetails: true });
      }
    });

    canvas?.addEventListener("pointercancel", () => {
      pointerDown = false;
      userInteracting = false;
    });

    canvas?.addEventListener("wheel", (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.09 : 0.09;
      camera.targetZoom = Math.max(0.55, Math.min(2.35, camera.targetZoom + delta));
      if (reducedMotion) drawFrame(performance.now());
    }, { passive: false });

    function drawFrame(now) {
      if (!ctx || !canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const sec = (now - startTime) * 0.001;
      const motion = reducedMotion ? 0 : 1;

      // Smooth damped camera interpolation + gentle idle drift
      if (!userInteracting && !reducedMotion && activeCategory === "all") {
        autoSpinAngle += 0.0016;
      }
      const effectiveTargetYaw = camera.targetYaw + (activeCategory === "all" ? Math.sin(autoSpinAngle) * 0.14 : 0);
      camera.yaw += (effectiveTargetYaw - camera.yaw) * 0.09;
      camera.pitch += (camera.targetPitch - camera.pitch) * 0.09;
      camera.zoom += (camera.targetZoom - camera.zoom) * 0.09;
      camera.focusX += (camera.targetFocusX - camera.focusX) * 0.085;
      camera.focusY += (camera.targetFocusY - camera.focusY) * 0.085;
      camera.focusZ += (camera.targetFocusZ - camera.focusZ) * 0.085;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const visibleSet = new Set(filteredLinks.map((l) => l.id));
      const activeLink = filteredLinks.find((l) => l.id === activeLinkId) || null;
      const projMap = new Map();

      // Project nodes with harmonic breathing sway
      layout.nodes.forEach((node) => {
        const swayAmp = node.kind === "link" ? 4.2 : node.kind === "subcategory" ? 2.2 : 0.8;
        const dx = motion * Math.sin(sec * 0.95 + node.phase) * swayAmp;
        const dy = motion * Math.cos(sec * 0.82 + node.phase * 1.3) * swayAmp;
        const dz = motion * Math.sin(sec * 0.7 + node.phase * 0.7) * (swayAmp * 0.7);
        const p = projectTreePoint({ x: node.x + dx, y: node.y + dy, z: node.z + dz }, camera);
        projMap.set(node.id, { ...p, node });
      });

      // Draw ornamental neural micro-tendrils first (background filigree)
      layout.tendrils.forEach((t, idx) => {
        const activeBranch = activeCategory === "all" || t.categoryId === activeCategory;
        const alpha = activeBranch ? 0.24 : 0.05;
        const sw = motion * Math.sin(sec * 1.2 + idx * 0.6) * 2.5;
        const p1 = projectTreePoint({ x: t.x1, y: t.y1, z: t.z1 }, camera);
        const pc = projectTreePoint({ x: t.cx + sw, y: t.cy - sw, z: t.cz }, camera);
        const p2 = projectTreePoint({ x: t.x2 + sw * 1.6, y: t.y2 + sw, z: t.cz }, camera);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.quadraticCurveTo(pc.x, pc.y, p2.x, p2.y);
        ctx.strokeStyle = hexAlpha(t.color, alpha);
        ctx.lineWidth = Math.max(0.45, 0.75 * p2.scale);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p2.x, p2.y, Math.max(1.1, 1.8 * p2.scale), 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(t.color, alpha * 1.55);
        ctx.fill();
      });

      // Draw primary dendritic axon curves + synaptic pulses
      const sortedEdges = layout.edges
        .map((edge) => {
          const fromP = projMap.get(edge.fromId);
          const toP = projMap.get(edge.toId);
          return { edge, fromP, toP, avgZ: ((fromP?.z || 0) + (toP?.z || 0)) * 0.5 };
        })
        .filter((item) => item.fromP && item.toP)
        .sort((a, b) => b.avgZ - a.avgZ);

      sortedEdges.forEach(({ edge, fromP, toP }, eIdx) => {
        const c1 = projectTreePoint(edge.ctrl1, camera);
        const c2 = projectTreePoint(edge.ctrl2, camera);

        const isSelectedPath =
          activeLink &&
          (edge.toId === `cat:${activeLink.category}` ||
            (edge.categoryId === activeLink.category && edge.subcategory === activeLink.subcategory && !edge.linkId) ||
            edge.linkId === activeLink.id);

        const inScope =
          activeCategory === "all" ||
          (edge.categoryId === activeCategory &&
            (activeSubcategory === "all" || !edge.subcategory || edge.subcategory === activeSubcategory));

        const matchesSearch = !edge.linkId || visibleSet.has(edge.linkId);
        const baseAlpha = isSelectedPath ? 0.92 : inScope && matchesSearch ? 0.44 : 0.08;

        const grad = ctx.createLinearGradient(fromP.x, fromP.y, toP.x, toP.y);
        grad.addColorStop(0, hexAlpha(edge.secondary || "#4f46e5", baseAlpha * 0.85));
        grad.addColorStop(1, hexAlpha(edge.color, baseAlpha));

        ctx.beginPath();
        ctx.moveTo(fromP.x, fromP.y);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, toP.x, toP.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(0.6, edge.width * (isSelectedPath ? 1.85 : 1) * ((fromP.scale + toP.scale) * 0.5));
        ctx.stroke();

        // Living synaptic comet pulse traveling out along the axon
        if (!reducedMotion && (isSelectedPath || (inScope && eIdx % 3 === 0))) {
          const speed = isSelectedPath ? 0.58 : 0.34;
          const phase = (sec * speed + eIdx * 0.19) % 1;
          const pt = evalCubicBezier(fromP, c1, c2, toP, phase);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelectedPath ? 2.6 : 1.7, 0, Math.PI * 2);
          ctx.fillStyle = isSelectedPath ? "#ffffff" : hexAlpha(edge.color, 0.92);
          ctx.fill();
        }
      });

      // Draw luminous terminal/hub nodes depth-sorted back-to-front
      const sortedNodes = Array.from(projMap.values()).sort((a, b) => b.z - a.z);
      hitNodes = [];

      sortedNodes.forEach((entry) => {
        const { node, x, y, scale } = entry;
        const isSelected = node.kind === "link" && node.linkId === activeLinkId;
        const isHovered = node.id === hoveredNodeId;
        const inCat = activeCategory === "all" || node.categoryId === activeCategory || node.kind === "core";
        const inSub = activeSubcategory === "all" || !node.subcategory || node.subcategory === activeSubcategory;
        const inFilter = node.kind !== "link" || visibleSet.has(node.linkId);
        const lit = inCat && inSub && inFilter;
        const alpha = isSelected || isHovered ? 1 : lit ? 0.92 : 0.18;

        const r = Math.max(2.2, node.radius * scale * (isSelected ? 1.55 : isHovered ? 1.35 : 1));
        hitNodes.push({ node, x, y, r });

        // Soft glowing aura behind core, category, or selected nodes
        if (isSelected || isHovered || node.kind === "core" || (node.kind === "category" && lit)) {
          const haloR = r * (isSelected ? 4.4 : 2.9);
          const halo = ctx.createRadialGradient(x, y, 0, x, y, haloR);
          halo.addColorStop(0, hexAlpha(node.color, isSelected ? 0.55 : 0.28));
          halo.addColorStop(1, hexAlpha(node.color, 0));
          ctx.beginPath();
          ctx.arc(x, y, haloR, 0, Math.PI * 2);
          ctx.fillStyle = halo;
          ctx.fill();
        }

        // Expanding target ring on selected link node
        if (isSelected) {
          const ringPulse = reducedMotion ? 1.7 : 1.5 + ((Math.sin(sec * 3.4) + 1) * 0.5) * 1.1;
          ctx.beginPath();
          ctx.arc(x, y, r * ringPulse, 0, Math.PI * 2);
          ctx.strokeStyle = hexAlpha("#ffffff", 0.72);
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }

        // Node Sphere Dot
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = node.kind === "core" ? "#ffffff" : hexAlpha(node.color, alpha);
        ctx.fill();

        if (isSelected || node.kind === "category") {
          ctx.beginPath();
          ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.34, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.75)";
          ctx.fill();
        }

        // Crisp readable labels for Category hubs, hovered nodes, and the Selected Link node
        if (node.kind === "category" || isSelected || isHovered) {
          const label = node.label || "";
          ctx.font = isSelected
            ? "700 12px Inter, system-ui, sans-serif"
            : node.kind === "category"
              ? "700 11.5px Inter, system-ui, sans-serif"
              : "600 11px Inter, system-ui, sans-serif";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isSelected ? "#ffffff" : hexAlpha("#f8fafc", lit ? 0.88 : 0.32);
          ctx.fillText(label, x + r + 7, y);
        }
      });

      ctx.restore();
    }

    function tick(now) {
      if (destroyed) return;
      if (!document.hidden) {
        drawFrame(now);
      }
      if (!reducedMotion) {
        rafId = requestAnimationFrame(tick);
      }
    }

    const onVisibility = () => {
      if (!document.hidden && !destroyed && !reducedMotion && !rafId) {
        rafId = requestAnimationFrame(tick);
      } else if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onDataChanged = () => {
      allLinks = loadTreeLinks();
      layout = buildNeuralTreeLayout(allLinks);
      refreshSelection({ refocus: Boolean(routeQuery), showDetails: Boolean(routeQuery && filteredLinks.length) });
    };
    const onPouchesChanged = () => {
      renderLinkCard();
    };
    window.addEventListener("sp:data-changed", onDataChanged);
    window.addEventListener("sp:pouches-changed", onPouchesChanged);

    refreshSelection({ refocus: false });
    if (reducedMotion) {
      drawFrame(performance.now());
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return {
      onResume: () => {
        onDataChanged();
        if (!rafId && !reducedMotion && !destroyed) rafId = requestAnimationFrame(tick);
      },
      destroy: () => {
        destroyed = true;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        window.clearTimeout(linkCardDismissTimer);
        window.clearTimeout(linkCardFadeTimer);
        resizeObserver.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("sp:data-changed", onDataChanged);
        window.removeEventListener("sp:pouches-changed", onPouchesChanged);
      },
    };
  },
};
