// The distribution builder prepends the cache name and a list of public build files.
const files = new Map(assets.map(([path, integrity]) => [new URL(path, self.registration.scope).href, integrity]));

self.addEventListener('install', event => {
  // One batch commits only after every response matches the build, including source.zip.
  // Let a replacement wait until the previous editor windows close.
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      await cache.addAll(Array.from(files, ([url, integrity]) => new Request(url, {
        cache: 'reload', integrity, redirect: 'error',
      })));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('melani-shell-') && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    url.pathname = '/index.html';
    url.search = '';
    url.hash = '';
  }
  if (!files.has(url.href)) return;
  event.respondWith((async () => {
    const cached = await caches.match(url.href, { cacheName });
    return cached ?? fetch(request);
  })());
});
