// service-worker.js — SP-Flow Offline-first Service Worker.

const CACHE_NAME = "sp-flow-v54";
const MEDIA_CACHE_NAME = "sp-flow-media-v1";

// Derive the GitHub Pages project root from this file's own URL.
const BASE = new URL("./", self.location.href).href;
const OFFLINE_URL = new URL("html/frontend/offline.html", BASE).href;
const INDEX_URL = new URL("html/frontend/index.html", BASE).href;

const PRECACHE_URLS = [
  BASE,
  new URL("index.html", BASE).href,
  INDEX_URL,
  new URL("html/frontend/tools/audio-remix.html", BASE).href,
  OFFLINE_URL,
  new URL("html/frontend/css/style.css", BASE).href,
  new URL("html/frontend/css/pages.css", BASE).href,
  new URL("html/frontend/css/flow-showcase.css", BASE).href,
  new URL("js/data.js", BASE).href,
  new URL("js/db.js", BASE).href,
  new URL("js/store.js", BASE).href,
  new URL("js/main.js", BASE).href,
  new URL("js/shawn-assistant.js", BASE).href,
  new URL("js/flow-showcase.js", BASE).href,
  new URL("js/notifications.js", BASE).href,
  new URL("js/push-utils.js", BASE).href,
  new URL("js/router.js", BASE).href,
  new URL("js/pages.js", BASE).href,
  new URL("js/tool-showcase.js", BASE).href,
  new URL("js/tool-page-ui.js", BASE).href,
  new URL("js/studios/core/tool-manifest.js", BASE).href,
  new URL("js/studios/core/adapter-registry.js", BASE).href,
  new URL("js/studios/core/tool-registry.js", BASE).href,
  new URL("js/studios/core/task-graph.js", BASE).href,
  new URL("js/studios/core/task-scheduler.js", BASE).href,
  new URL("js/studios/core/session-state.js", BASE).href,
  new URL("js/studios/core/workspace-tool-stack.js", BASE).href,
  new URL("js/studios/core/workspace-tool-stack.js?v=20261222-bench-press-media", BASE).href,
  new URL("js/studios/core/workspace-fullscreen.js", BASE).href,
  new URL("js/studios/core/device-operation-notifications.js", BASE).href,
  new URL("js/studios/converter/converter-engine.js", BASE).href,
  new URL("js/studios/converter/ffmpeg-runtime.js", BASE).href,
  new URL("js/studios/converter/ffmpeg.worker.js", BASE).href,
  new URL("js/studios/converter/image-convert.worker.js", BASE).href,
  new URL("js/studios/converter/image-wasm.worker.js", BASE).href,
  new URL("js/studios/converter/wav-encode.worker.js", BASE).href,
  new URL("js/studios/creative/creative-suite-ui.js", BASE).href,
  new URL("js/studios/creative/creative-studio-resources.js", BASE).href,
  new URL("js/studios/creative/creative-suite-ui.js?v=20261219-resource-install-v2", BASE).href,
  new URL("js/studios/creative/creative-studio-resources.js?v=20261219-resource-install-v2", BASE).href,
  new URL("js/studios/creative/creative-suite.worker.js", BASE).href,
  new URL("js/studios/core/flow-artifacts.js", BASE).href,
  new URL("js/studios/core/flow-website-engine.js", BASE).href,
  new URL("js/studios/core/ai-capability-registry.js", BASE).href,
  new URL("js/studios/core/project-ai-copilot.js", BASE).href,
  new URL("js/studios/audio/audio-stretch.js", BASE).href,
  new URL("js/studios/audio/audio-pitch.js", BASE).href,
  new URL("js/studios/audio/audio-project.js", BASE).href,
  new URL("js/studios/audio/audio-stems.js", BASE).href,
  new URL("js/studios/audio/audio-ai-blender.js", BASE).href,
  new URL("js/studios/audio/audio-renderer.js", BASE).href,
  new URL("js/studios/audio/audio-export.js", BASE).href,
  new URL("js/studios/audio/audio-engine.js", BASE).href,
  new URL("js/studios/audio/audio-studio-ui.js", BASE).href,
  new URL("js/studios/audio/audio-waveform.js", BASE).href,
  new URL("js/studios/audio/audio-history.js", BASE).href,
  new URL("manifest.json", BASE).href,
  new URL("apple-touch-icon.png", BASE).href,
  new URL("images/apple-touch-icon-180.png", BASE).href,
  new URL("images/icon-192.png", BASE).href,
  new URL("images/icon-512.png", BASE).href,
  new URL("images/icon-maskable-512.png", BASE).href,
  new URL("images/icon.jpeg", BASE).href,
  new URL("images/icon.png", BASE).href,
  new URL("images/icon2.png", BASE).href,
  new URL("images/shawn-avatar.png", BASE).href,
  new URL("images/flow-alien-avatar.webp", BASE).href,
  new URL("images/flow-ai-showcase-screen.webp", BASE).href,
  new URL("public/assets/aistudio/image__1__1393383a.png", BASE).href,
  new URL("public/assets/aistudio/image__2__b8c7a167.png", BASE).href,
  new URL("images/icon-from-jpeg.svg", BASE).href,
  new URL("images/icon-from-jpeg-192.svg", BASE).href,
  new URL("images/icon-from-jpeg-512.svg", BASE).href
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // A missing optional image should not prevent the app from installing offline.
    await Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith("sp-flow-") && key !== CACHE_NAME && key !== MEDIA_CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});



self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { body: event.data ? event.data.text() : "" }; }
  const title = String(payload.title || "SP-Flow").slice(0, 80);
  const options = {
    body: String(payload.body || "You have a new SP-Flow update.").slice(0, 240),
    icon: payload.icon || new URL("images/icon-192.png", BASE).href,
    badge: payload.badge || new URL("images/icon-192.png", BASE).href,
    tag: String(payload.id || "sp-flow-update"),
    renotify: false,
    timestamp: Date.now(),
    data: { id: String(payload.id || ""), url: String(payload.url || "#notifications") }
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    clients.forEach((client) => client.postMessage({ type: "SP_FLOW_PUSH_RECEIVED", id: options.data.id }));
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const hash = String(event.notification.data?.url || "#notifications");
  const target = new URL("html/frontend/index.html", BASE);
  target.hash = hash.startsWith("#") ? hash.slice(1) : "notifications";
  event.waitUntil((async () => {
    const appPath = new URL(BASE).pathname;
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) {
      const current = new URL(client.url);
      if (current.origin !== target.origin || !current.pathname.startsWith(appPath)) continue;
      if (typeof client.navigate === "function") await client.navigate(target.href);
      return await client.focus();
    }
    return await self.clients.openWindow(target.href);
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Cache public image objects from our images bucket only. Database, Auth and
  // Edge Function requests remain network-only. This cache survives app-shell updates.
  const isPublicMediaImage =
    url.hostname === "wburofbjvlexogtyleto.supabase.co" &&
    url.pathname.startsWith("/storage/v1/object/public/images/") &&
    /\.(?:avif|gif|jpe?g|png|webp|svg)$/i.test(url.pathname);

  if (isPublicMediaImage) {
    let mediaCachePromise = caches.open(MEDIA_CACHE_NAME).catch(() => null);
    let mediaCacheWrite = Promise.resolve();
    const mediaResponse = (async () => {
      const cache = await mediaCachePromise;
      if (cache) {
        try {
          const cached = await cache.match(request);
          if (cached) return cached;
        } catch { /* Continue to the network if cache lookup fails. */ }
      }
      const response = await fetch(request);
      if (cache && response && (response.ok || response.type === "opaque")) {
        // Clone before returning the response; the cache write runs in the background.
        mediaCacheWrite = cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })();
    event.respondWith(mediaResponse);
    // Register the cache write while the fetch event is still active, without delaying paint.
    event.waitUntil(mediaResponse.then(() => mediaCacheWrite).catch(() => {}));
    return;
  }

  // Never cache Supabase API calls or authentication responses.
  if (url.hostname.includes("supabase.co")) return;

  // Fetch app-code assets from the network first so deployed fixes are not
  // hidden behind an old cache-first response. Keep cached copies for offline use.
  const isAppCodeAsset =
    url.origin === self.location.origin &&
    /\.(?:js|mjs|css)$/i.test(url.pathname);
  if (isAppCodeAsset) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response?.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response?.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        return (await caches.match(request))
          || (await caches.match(INDEX_URL))
          || (await caches.match(OFFLINE_URL));
      }
    })());
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) {
        fetch(request).then(async (response) => {
          if (response?.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
        }).catch(() => {});
        return cached;
      }

      try {
        const response = await fetch(request);
        if (response?.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        return cached || Response.error();
      }
    })());
  }
});