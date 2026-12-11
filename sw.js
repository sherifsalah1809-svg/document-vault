// Document Vault service worker — enables "Install app" / Add to Home Screen
// and basic offline support for the app shell. Everything (your documents)
// lives in IndexedDB on-device; this only caches the static app files.

const CACHE_NAME = 'document-vault-v3';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // never intercept POST/PUT (Drive uploads, etc.)

  const url = new URL(req.url);

  // Only manage requests to our own origin/scope. Everything else (Google
  // Identity Services, Drive REST API, the pdf.js CDN) goes straight to the
  // network untouched, so Drive sync and PDF rendering keep working exactly
  // as online.
  if (url.origin !== self.location.origin) return;

  // The page itself (navigations, and index.html directly): always try the
  // network first so a deploy is visible on the very next load, not one
  // reload behind. Only fall back to the cached copy when offline.
  const isPage = req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/');
  if (isPage) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Everything else (icons, manifest): cache-first for instant loads,
  // refreshed in the background — these rarely change.
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
