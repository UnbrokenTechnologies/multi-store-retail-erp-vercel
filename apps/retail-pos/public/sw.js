// Safe Retail POS PWA Service Worker
// - Caches only static application shell assets (_next/static, manifest, icons)
// - NEVER caches /api/* responses, Supabase auth tokens, or payment endpoints
// - Does NOT force skipWaiting during active billing unless user triggers safe reload

const SHELL_CACHE = 'retail-pos-shell-v2';
const SHELL_URLS = ['/', '/manifest.json', '/unbroken-logo.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS).catch(() => undefined)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)),
      ),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (req.headers.has('authorization')) return;

  const isStaticAsset =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname === '/' ||
    url.pathname === '/manifest.json';
  if (!isStaticAsset) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SAFE_ACTIVATE_UPDATE') {
    self.skipWaiting();
  }
});
