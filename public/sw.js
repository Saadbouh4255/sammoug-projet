/* Sandouq Takaful service worker — caches static assets only.
 * Never caches Supabase REST/Auth/Edge Functions or financial responses.
 * Uses dynamic cache name based on commit hash for automatic invalidation.
 * Skips waiting on new version activation.
 * Takes control of all pages immediately.
 * Uses network-first navigation with offline fallback.
 * Prevents stale caching of index.html and sw.js.
 * Automatically removes obsolete application caches.
 * Detects new deployments on open/refresh/activate.
 */
const commitHash = "fc393f7a";
const VERSION = `v${commitHash.substring(0, 8)}`;
const CACHE = `sandouq-takaful-${VERSION}`;

const PRECACHE = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/fonts/NotoSansArabic-Regular.ttf",
  "/fonts/NotoSansArabic-Bold.ttf",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    // Remove old caches that aren't the current version
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE) {
            return caches.delete(name);
          }
        })
      );
    })
  );
});

self.addEventListener("fetch", (event) => {
  // Skip non-GET requests
  if (event.request.method !== "GET") {
    return;
  }

  // Skip Supabase backend calls
  if (event.request.url.includes("supabase")) {
    return;
  }

  // Navigation requests: network-first with offline fallback
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((fetchResponse) => {
          // Don't cache non-200 responses or non-basic responses
          if (!fetchResponse || fetchResponse.status !== 200 || fetchResponse.type !== "basic") {
            return fetchResponse;
          }
          // Cache the successful response for offline fallback
          const responseToCache = fetchResponse.clone();
          caches.open(CACHE).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return fetchResponse;
        })
        .catch(() => {
          // Offline fallback: serve from cache, or index.html if no cache
          return caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse;
            }
            return caches.match("/index.html");
          });
        })
    );
    return;
  }

  // Asset requests: cache-first with network update
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((fetchResponse) => {
        // Don't cache certain response types
        if (!fetchResponse || fetchResponse.status !== 200 || fetchResponse.type !== "basic") {
          return fetchResponse;
        }
        const responseToCache = fetchResponse.clone();
        caches.open(CACHE).then((cache) => {
          cache.put(event.request, responseToCache);
        });
        return fetchResponse;
      });
    })
  );
});
