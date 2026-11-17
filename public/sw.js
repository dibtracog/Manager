// Manager service worker: makes the app open offline and load instantly.
//
// • Page loads (navigations): network first, cached copy when offline,
//   so a new deploy is picked up as soon as you're online.
// • /assets/* (Vite output, content-hashed): cache first; names change on every build.
// • Other same-origin files (icons, manifest): stale-while-revalidate.
// • Cross-origin requests (Supabase, Google Drive, YouTube): never touched.
//
// Your tasks and media live in IndexedDB, not in this cache.

const VERSION = 'v1';
const SHELL_CACHE = `manager-shell-${VERSION}`;
const ASSET_CACHE = `manager-assets-${VERSION}`;
const SHELL_FILES = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/favicon.svg'];
const MAX_ASSET_ENTRIES = 60;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
    for (const key of await caches.keys()) {
      if (!keep.has(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function trimCache(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // App navigations: network first, fall back to the cached shell offline
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(SHELL_CACHE);
        cache.put('/', response.clone());
        return response;
      } catch {
        return (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // Hashed build assets: cache first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(ASSET_CACHE);
        await cache.put(request, response.clone());
        trimCache(ASSET_CACHE, MAX_ASSET_ENTRIES);
      }
      return response;
    })());
    return;
  }

  // Everything else on our origin: stale-while-revalidate
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request);
    const network = fetch(request).then(response => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    }).catch(() => cached);
    return cached || network;
  })());
});
