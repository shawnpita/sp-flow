import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_TREE_LINKS,
  TREE_LINK_CATEGORIES,
  buildNeuralTreeLayout,
  filterTreeLinks,
  formatTreeLinkPouchNote,
  getTreeLinkTaxonomy,
  normalizeTreeLink,
  normalizeTreeLinks,
  projectTreePoint,
  removeTreeLink,
  upsertTreeLink,
} from "../js/tree-link-data.js";

test("Tree Link default catalog includes requested categories and Entertainment subcategories", () => {
  const tax = getTreeLinkTaxonomy(DEFAULT_TREE_LINKS);
  const ids = tax.map((c) => c.id);
  assert.deepEqual(ids, ["ai", "dev-tools", "editing", "games", "entertainment"]);

  const ent = tax.find((c) => c.id === "entertainment");
  assert.ok(ent, "Entertainment category exists");
  const subLabels = ent.subcategories.map((s) => s.label);
  assert.ok(subLabels.includes("Movies"), "Entertainment has Movies subcategory");
  assert.ok(subLabels.includes("Music"), "Entertainment has Music subcategory");

  for (const link of DEFAULT_TREE_LINKS) {
    const norm = normalizeTreeLink(link);
    assert.match(norm.url, /^https?:\/\//i, `${norm.title} has valid URL`);
    assert.ok(norm.title.length > 0);
    assert.ok(norm.shortDesc.length > 0);
    assert.ok(norm.description.length > 0);
    assert.ok(norm.icon.startsWith("fa-"));
  }
});

test("filterTreeLinks filters by category, subcategory, and search query", () => {
  const norm = normalizeTreeLinks(DEFAULT_TREE_LINKS);
  const movies = filterTreeLinks(norm, { categoryId: "entertainment", subcategory: "Movies" });
  assert.ok(movies.length >= 2);
  assert.ok(movies.every((m) => m.category === "entertainment" && m.subcategory === "Movies"));

  const searchPhotopea = filterTreeLinks(norm, { query: "photopea" });
  assert.ok(searchPhotopea.length >= 1);
  assert.ok(searchPhotopea.some((l) => l.title === "Photopea"));
});

test("Admin Tree Link CRUD upsertTreeLink and removeTreeLink maintain clean normalized links", () => {
  const start = normalizeTreeLinks(DEFAULT_TREE_LINKS);

  assert.throws(() => upsertTreeLink(start, { title: "", url: "https://example.com" }));
  assert.throws(() => upsertTreeLink(start, { title: "Bad", url: "javascript:alert(1)" }));

  const created = upsertTreeLink(start, {
    title: "Krita Web Guide",
    url: "krita.org",
    category: "editing",
    subcategory: "Photo & Design",
    icon: "fa-solid fa-paintbrush",
    freeNote: "Open Source",
    shortDesc: "Free open-source painting suite.",
    description: "Free digital painting software with brush engines and animation.",
  });
  assert.equal(created.mode, "created");
  assert.equal(created.item.url, "https://krita.org/");
  assert.equal(created.links.length, start.length + 1);

  const updated = upsertTreeLink(created.links, {
    id: created.item.id,
    title: "Krita Studio",
    url: "https://krita.org",
    category: "editing",
    subcategory: "Photo & Design",
    freeNote: "GPL Free",
  });
  assert.equal(updated.mode, "updated");
  assert.equal(updated.item.title, "Krita Studio");
  assert.equal(updated.links.length, created.links.length);

  const afterRemove = removeTreeLink(updated.links, created.item.id);
  assert.equal(afterRemove.length, start.length);
  assert.ok(!afterRemove.some((l) => l.id === created.item.id));
});

test("buildNeuralTreeLayout builds deterministic 3D neural hierarchy and projectTreePoint projects coordinates", () => {
  const links = normalizeTreeLinks(DEFAULT_TREE_LINKS);
  const layoutA = buildNeuralTreeLayout(links);
  const layoutB = buildNeuralTreeLayout(links);

  assert.equal(layoutA.nodes.length, layoutB.nodes.length);
  assert.equal(layoutA.edges.length, layoutB.edges.length);
  assert.ok(layoutA.nodes.some((n) => n.kind === "core"));
  assert.equal(layoutA.nodes.filter((n) => n.kind === "category").length, TREE_LINK_CATEGORIES.length);
  assert.equal(layoutA.nodes.filter((n) => n.kind === "link").length, links.length);
  assert.ok(layoutA.tendrils.length > links.length);

  const pFront = projectTreePoint({ x: 0, y: 0, z: -80 }, { centerX: 200, centerY: 200, fov: 500, zoom: 1 });
  const pBack = projectTreePoint({ x: 0, y: 0, z: 80 }, { centerX: 200, centerY: 200, fov: 500, zoom: 1 });
  assert.ok(pFront.scale > pBack.scale, "Closer 3D points project with larger perspective scale");
});

test("formatTreeLinkPouchNote formats link URL, category metadata, and description for Pouch storage", () => {
  const note = formatTreeLinkPouchNote({
    title: "Tubi",
    url: "https://tubitv.com",
    category: "entertainment",
    subcategory: "Movies",
    freeNote: "100% Free",
    description: "Watch free movies online.",
  });
  assert.equal(note.title, "Tubi (Entertainment)");
  assert.ok(note.content.includes("https://tubitv.com/"));
  assert.ok(note.content.includes("Entertainment / Movies"));
  assert.ok(note.content.includes("Watch free movies online."));
});

test("saveLinkToPouch saves into Tree Links pouch and skips duplicate URLs", async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  globalThis.window = {
    dispatchEvent: () => {},
  };
  if (typeof globalThis.CustomEvent !== "function") {
    globalThis.CustomEvent = class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    };
  }

  const { saveLinkToPouch, getPouches } = await import("../js/store.js");
  const sample = DEFAULT_TREE_LINKS[0];
  const first = saveLinkToPouch(sample);
  assert.equal(first.status, "added");
  assert.equal(first.pouch.name, "Tree Links");
  assert.equal(getPouches().length, 1);

  const dup = saveLinkToPouch(sample, first.pouch.id);
  assert.equal(dup.status, "exists");
  assert.equal(getPouches()[0].items.length, 1);
});
