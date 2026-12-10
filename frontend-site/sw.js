const ORBIT_CACHE = 'orbit-pwa-v1';

const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/pwa/orbit-192.png',
  '/assets/pwa/orbit-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(ORBIT_CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith('orbit-pwa-') && key !== ORBIT_CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // External content (including Bunny) remains untouched.
  if (url.origin !== self.location.origin) return;

  // API must ALWAYS remain live.
  if (url.pathname.startsWith('/api/')) return;

  // HTML/navigation: always prefer the server.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .catch(() =>
          caches.match(request)
            .then(hit => hit || caches.match('/index.html'))
        )
    );
    return;
  }

  // Static local resources only.
  if (
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'image' ||
    request.destination === 'font'
  ) {
    event.respondWith(
      caches.match(request).then(cached => {
        const fresh = fetch(request)
          .then(response => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(ORBIT_CACHE)
                .then(cache => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);

        return cached || fresh;
      })
    );
  }
});
