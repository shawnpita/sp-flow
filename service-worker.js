// service-worker.js — SP-Flow Offline-first Service Worker.

const CACHE_NAME = "sp-flow-v8";
// Dynamically resolve base URL from the service worker's own location so it works
// on GitHub Pages (e.g. /sp-flow/), localhost, or custom domains without hardcoded paths.
const BASE = new URL("./", self.location.href).href;

const OFFLINE_URL = new URL("html/frontend/offline.html", BASE).href;
const INDEX_URL = new URL("html/frontend/index.html", BASE).href;

const PRECACHE_URLS = [
  BASE,
  new URL("index.html", BASE).href,
  INDEX_URL,
  OFFLINE_URL,
  new URL("html/frontend/css/style.css", BASE).href,
  new URL("html/frontend/css/pages.css", BASE).href,
  new URL("js/data.js", BASE).href,
  new URL("js/db.js", BASE).href,
  new URL("js/store.js", BASE).href,
  new URL("js/main.js", BASE).href,
  new URL("js/router.js", BASE).href,
  new URL("js/pages.js", BASE).href,
  new URL("manifest.json", BASE).href,
  new URL("images/icon.jpeg", BASE).href,
  new URL("images/icon.png", BASE).href,
  new URL("images/icon2.png", BASE).href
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
            await caches.match(INDEX_URL) ||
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
