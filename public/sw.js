/* Sandouq Takaful service worker — caches static assets only.
 * Never caches Supabase REST/Auth/Edge Functions or financial responses.
 * Automatically invalidates cache on version bump via cache name change.
 */
const VERSION = "v3";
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
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return caches.keys().then((names) => {
        return Promise.all(
          names.map((name) => {
            if (name !== CACHE) {
              return caches.delete(name);
            }
          });
        );
      });
    })
  );
});

self.addEventListener("fetch", (event) => {
  // Skip non-GET requests
  if (event.request.method !== "GET") {
    return;
  }

  // Skip calls to the Supabase backend
  if (event.request.url.includes("supabase")) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((fetchResponse) => {
        // Don't cache certain types of responses
        if (!fetchResponse || fetchResponse.status !== 200 || fetchResponse.type !== "basic") {
          return fetchResponse;
        }
        const responseToCache = fetchResponse.clone();
        caches.open(CACHE).then((cache) => {
          cache.put(event.request, responseToCache);
        });
        return fetchResponse;
      });
    }),
  );
});
