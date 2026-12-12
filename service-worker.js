// service-worker.js — SP-Flow Offline-first Service Worker.

const CACHE_NAME = "sp-flow-v7";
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
  `${BASE}js/home-polish.js`,
  `${BASE}js/pages.js`,
  `${BASE}manifest.json`,
  `${BASE}images/icon.png`,
  `${BASE}images/icon2.png`
];

// INSTALL
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) => cache.add(url))
      )
    )
  );

  self.skipWaiting();
});

// ACTIVATE
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) =>
            key.startsWith("sp-flow-") && key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
      )
    )
  );

  self.clients.claim();
});

// FETCH
self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Do not cache Supabase requests.
  if (url.hostname.includes("supabase.co")) return;

  // NETWORK-FIRST NAVIGATION
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
            });
          }

          return response;
        })
        .catch(async () => {
          return (
            await caches.match(request) ||
            await caches.match(`${BASE}html/frontend/index.html`) ||
            await caches.match(OFFLINE_URL)
          );
        })
    );

    return;
  }

  // CACHE-FIRST STATIC ASSETS
  if (url.origin === location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fresh = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();

              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, copy);
              });
            }

            return response;
          })
          .catch(() => cached);

        return cached || fresh;
      })
    );
  }
});
