/**
 * Agenda Rouen — Service Worker
 *
 * Strategies:
 *  - Static assets (_next/static, fonts, images) → cache-first
 *  - Navigation requests                         → network-first, fallback to cache
 */

// Bumping the version deletes every older cache on activate.
const VERSION = "agenda-rouen-v6";
// "/" and the icons: the offline fallback, never trimmed.
const SHELL = `${VERSION}-shell`;
// Event pages visited and assets of every deployment seen pile up: each cache keeps its newest entries only.
const PAGES = `${VERSION}-pages`;
const STATIC = `${VERSION}-static`;
const MAX_PAGES = 30;
// A deployment loads a few dozen chunks: room for the current one and the previous ones still open in a tab.
const MAX_STATIC = 150;
const CACHES = [SHELL, PAGES, STATIC];

const PRECACHE = ["/", "/manifest.json", "/icon", "/apple-icon"];

// ── Install ──────────────────────────────────────────────────────────────────

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) => cache.addAll(PRECACHE))
  );
  self.skipWaiting();
});

// ── Activate ─────────────────────────────────────────────────────────────────

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !CACHES.includes(k)).map((k) => caches.delete(k)))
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
    const cache = await caches.open(STATIC);
    await cache.put(request, response.clone());
    trim(cache, MAX_STATIC);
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
      const isShell = url.pathname === "/";
      const cache = await caches.open(isShell ? SHELL : PAGES);
      await cache.put(key, response.clone());
      if (!isShell) trim(cache, MAX_PAGES);
    }
    return response;
  } catch {
    const cached = await caches.match(key);
    return cached ?? caches.match("/");
  }
}

// Keys come back oldest first; a page visited again is put again, so it moves to the end.
async function trim(cache, max) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}
