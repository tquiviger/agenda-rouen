/**
 * Agenda Rouen — Service Worker
 *
 * Strategies:
 *  - Static assets (_next/static, fonts, images) → cache-first
 *  - Navigation requests                         → network-first, fallback to cache
 */

const CACHE = "agenda-rouen-v5";

// Shell resources to precache on install
const PRECACHE = ["/", "/manifest.json", "/icon", "/apple-icon"];

// ── Install ──────────────────────────────────────────────────────────────────

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE))
  );
  self.skipWaiting();
});

// ── Activate ─────────────────────────────────────────────────────────────────

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
  );
  self.clients.claim();
});

// ── Fetch ─────────────────────────────────────────────────────────────────────

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  // Event images change daily: leave them to the HTTP cache instead of piling up in this one.
  if (url.pathname.startsWith("/img/")) {
    return;
  }

  // Category calendars are read by calendar apps, not the site: never serve a stale copy or "/" in their place.
  if (url.pathname.startsWith("/calendriers/") && url.pathname.endsWith(".ics")) {
    return;
  }

  // Same for the RSS feed, read by feed readers.
  if (url.pathname === "/rss.xml") {
    return;
  }

  // Vercel Web Analytics (insights script and collection endpoint): never cached, never answered offline.
  if (url.pathname.startsWith("/_vercel/")) {
    return;
  }

  // Next.js static assets (_next/static) → cache-first
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Static files (icons, fonts, images) → cache-first
  if (
    request.destination === "font" ||
    request.destination === "image" ||
    url.pathname.startsWith("/icon") ||
    url.pathname.startsWith("/apple-icon")
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Navigation → network-first, serve cached page if offline
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }
});

// ── Cache strategies ──────────────────────────────────────────────────────────

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

// Filters live in the query string (?tab=…) but the HTML is the same: one cache entry per path, not per filter.
async function networkFirst(request) {
  const url = new URL(request.url);
  const key = url.origin + url.pathname;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      cache.put(key, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(key);
    return cached ?? caches.match("/");
  }
}
