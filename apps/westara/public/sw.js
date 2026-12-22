/* Captain's Portfolio — lightweight PWA service worker */

// Bump with WESTARA_PWA_ICON_VERSION (suffix) so installed clients drop stale tiles.
const CACHE_VERSION = "captain-pwa-v20-crane12";
/** First-install workers claim; updates leave other tabs on the old controller. */
let shouldClaimOnActivate = false;
const PRECACHE_URLS = [
  "/offline",
  "/manifest.webmanifest",
  "/brand/pwa-1024.png?v=crane12",
  "/brand/pwa-512.png?v=crane12",
  "/brand/pwa-192.png?v=crane12",
  "/brand/pwa-maskable-512.png?v=crane12",
  "/brand/apple-touch-icon.png?v=crane12",
];

/** Per-URL precache — one 404 must not abort the whole install (unlike cache.addAll). */
function precacheUrls(cache, urls) {
  return Promise.all(
    urls.map((url) =>
      cache.add(url).catch(() => {
        /* optional asset — keep install going */
      }),
    ),
  );
}

self.addEventListener("install", (event) => {
  const isFirstInstall = !self.registration.active;
  if (isFirstInstall) shouldClaimOnActivate = true;
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => precacheUrls(cache, PRECACHE_URLS))
      .then(() => {
        // First visit: no active worker yet — take control. Updates wait for
        // SKIP_WAITING from the page so mid-flow JS is not mixed.
        if (isFirstInstall) {
          return self.skipWaiting();
        }
      }),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => {
        if (shouldClaimOnActivate) {
          return self.clients.claim();
        }
      }),
  );
});

function isNavigation(request) {
  return (
    request.mode === "navigate" ||
    (request.method === "GET" &&
      request.headers.get("accept")?.includes("text/html"))
  );
}

function isBrandIconPath(pathname) {
  return (
    pathname.startsWith("/brand/") ||
    pathname.startsWith("/pwa-icon/") ||
    pathname === "/apple-icon" ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/apple-touch-icon-precomposed.png" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/icon" ||
    pathname === "/icon.png" ||
    pathname === "/favicon.ico" ||
    pathname === "/favicon.png" ||
    pathname === "/brand/favicon.svg"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  if (isNavigation(request)) {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match("/offline");
        if (cached) return cached;
        return new Response("Offline", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        });
      }),
    );
    return;
  }

  // Never cache Next.js build chunks — hashes rotate on deploy and in Turbopack dev.
  if (url.pathname.startsWith("/_next/static/")) {
    return;
  }

  if (isBrandIconPath(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches
                .open(CACHE_VERSION)
                .then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
