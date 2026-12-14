/* ============================================================================
 * MarketSim Quant — Service Worker PWA (iOS Safari + Android + Desktop)
 * Stratégie :
 *  - App Shell précaché (offline.html, icônes, manifest)
 *  - Navigations HTML : Network-First avec repli propre sur cache puis /offline.html
 *  - Assets statiques hashés (/assets/*) : Cache-First avec nettoyage des anciens caches
 *  - Exclusion stricte de /api/, /ws, Render, Binance, Google OAuth, GitHub API
 *  - Mise à jour contrôlée : attend le message { type: 'SKIP_WAITING' } de l'utilisateur
 * ========================================================================== */

const CACHE_VERSION = 'marketsim-pwa-v1';
const APP_SHELL_ASSETS = [
  '/',
  '/offline.html',
  '/site.webmanifest',
  '/favicon.svg',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypassCache(url) {
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  if (
    p.startsWith('/api/') ||
    p.startsWith('/ws') ||
    p === '/sw.js' ||
    p === '/mobile-google-auth'
  ) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassCache(url)) return;

  // 1. Requêtes de navigation SPA : Network-First puis cache SPA puis offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cachedExact = await caches.match(request);
          if (cachedExact) return cachedExact;
          const cachedRoot = await caches.match('/');
          if (cachedRoot) return cachedRoot;
          const offlinePage = await caches.match('/offline.html');
          return (
            offlinePage ||
            new Response('Hors-ligne — vérifiez votre connexion Internet.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // 2. Assets statiques hashés (/assets/*) et icônes : Cache-First avec remplissage réseau
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.jpg')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
  }
});
