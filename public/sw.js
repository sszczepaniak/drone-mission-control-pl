/* Drone Mission Control // PL — Field-Ready Service Worker */

const SHELL_CACHE = 'dmc-shell-v1';
const DATA_CACHE = 'dmc-data-v1';
const TELEMETRY_CACHE = 'dmc-telemetry-v1';
const TILES_CACHE = 'dmc-tiles-v1';
const ALLOWED_CACHES = new Set([
  SHELL_CACHE,
  DATA_CACHE,
  TELEMETRY_CACHE,
  TILES_CACHE,
]);

const MAX_TELEMETRY_ENTRIES = 40;
const MAX_TILE_ENTRIES = 250;

function scopedUrl(relPath) {
  return new URL(relPath, self.registration.scope).toString();
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const toDelete = keys.slice(0, keys.length - maxEntries);
  await Promise.all(toDelete.map((req) => cache.delete(req)));
}

self.addEventListener('install', (event) => {
  const precacheUrls = [
    scopedUrl('./'),
    scopedUrl('./manifest.webmanifest'),
    scopedUrl('./icons/icon-192.png'),
    scopedUrl('./icons/icon-512.png'),
    scopedUrl('./data/gpsjam-poland.json'),
  ];

  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      await Promise.allSettled(
        precacheUrls.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'no-cache' });
            if (res.ok) {
              if (url.includes('/data/')) {
                const dataCache = await caches.open(DATA_CACHE);
                await dataCache.put(url, res);
              } else {
                await shell.put(url, res);
              }
            }
          } catch {
            // Skip failed precache entry so installation still completes
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => !ALLOWED_CACHES.has(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirst(request, cacheName, { fallbackUrl, maxEntries } = {}) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      await cache.put(request, response.clone());
      if (maxEntries) trimCache(cacheName, maxEntries).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw new Error('Offline and no cached response');
  }
}

async function cacheFirst(request, cacheName, { maxEntries } = {}) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && (response.ok || response.type === 'opaque')) {
    await cache.put(request, response.clone());
    if (maxEntries) trimCache(cacheName, maxEntries).catch(() => {});
  }
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);
  return cached || networkPromise;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // 1. HTML navigations — Network-First with cached app shell fallback
  if (request.mode === 'navigate' && isSameOrigin) {
    event.respondWith(
      networkFirst(request, SHELL_CACHE, {
        fallbackUrl: scopedUrl('./'),
      })
    );
    return;
  }

  // 2. Static PAŻP & GPSJam datasets — Stale-While-Revalidate (instant offline startup)
  if (
    isSameOrigin &&
    (url.pathname.includes('/data/pansa-zones.json') ||
      url.pathname.includes('/data/gpsjam-poland.json'))
  ) {
    event.respondWith(staleWhileRevalidate(request, DATA_CACHE));
    return;
  }

  // 3. Immutable Next.js chunks & PWA icons — Cache-First
  if (
    isSameOrigin &&
    (url.pathname.includes('/_next/static/') ||
      url.pathname.includes('/icons/') ||
      url.pathname.endsWith('/manifest.webmanifest'))
  ) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
    return;
  }

  // 4. Live Weather & Kp APIs — Network-First with capped telemetry cache fallback
  if (
    url.hostname === 'api.open-meteo.com' ||
    url.hostname === 'services.swpc.noaa.gov'
  ) {
    event.respondWith(
      networkFirst(request, TELEMETRY_CACHE, {
        maxEntries: MAX_TELEMETRY_ENTRIES,
      })
    );
    return;
  }

  // 5. Map tiles (OSM & Esri Satellite) — Cache-First capped at 250 tiles
  if (
    url.hostname.endsWith('tile.openstreetmap.org') ||
    url.hostname === 'server.arcgisonline.com'
  ) {
    event.respondWith(
      cacheFirst(request, TILES_CACHE, { maxEntries: MAX_TILE_ENTRIES })
    );
  }
});
