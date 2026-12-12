// service-worker.js — Offline-first shell + Network-first navigation with Glass Offline fallback.
const CACHE_NAME = "sp-flow-v5";
const BASE = "/sp-flow/";

const OFFLINE_URL = `${BASE}html/frontend/offline.html`;

const PRECACHE_URLS = [
  `${BASE}`,
  `${BASE}html/frontend/index.html`,
  `${BASE}html/frontend/offline.html`,
  `${BASE}html/frontend/css/style.css`,
  `${BASE}html/frontend/css/pages.css`,
  `${BASE}js/data.js`,
  `${BASE}js/db.js`,
  `${BASE}js/store.js`,
  `${BASE}js/main.js`,
  `${BASE}js/router.js`,
  `${BASE}js/pages.js`,
  `${BASE}manifest.json`
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => Promise.allSettled(PRECACHE_URLS.map((u) => c.add(u)))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname.includes("supabase.co")) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => { const c = res.clone(); caches.open(CACHE_NAME).then((ca) => ca.put(req, c)); return res; })
        .catch(async () => (await caches.match(req)) || (await caches.match("caches.match(`${BASE}html/frontend/index.html`)")) || (await caches.match(OFFLINE_URL)))
    );
    return;
  }

  if (url.origin === location.origin) {
    e.respondWith(
      caches.match(req).then((cached) => {
        const fetched = fetch(req).then((res) => {
          if (res && res.status === 200) { const c = res.clone(); caches.open(CACHE_NAME).then((ca) => ca.put(req, c)); }
          return res;
        }).catch(() => cached);
        return cached || fetched;
      })
    );
  }
});
