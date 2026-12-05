// Bump this version whenever a precached asset changes. Do not force activation:
// an existing page must not mix its modules with a different release's assets.
const PREFIX = `cube-pwa-solver:${self.registration.scope}:`;
const CACHE = `${PREFIX}2.0.0`;
const ASSETS = [
  './index.html', './manifest.json', './css/styles.css',
  './js/app.js', './js/state.js', './js/notation.js', './js/validator.js',
  './js/solver-engine.js', './js/solver-worker.js', './js/solver-client.js',
  './js/scanner.js', './js/scanner-colors.js',
  './js/cube3d.js', './js/guide-3d.js', './lib/three/three.module.min.js', './lib/three/three.core.min.js',
  './js/guide.js', './js/guide-session.js', './js/share-card.js', './lib/cubejs/cube.js', './lib/cubejs/solve.js',
  './i18n/ru.json', './i18n/en.json',
  './icons/cube.svg', './icons/icon-192.png', './icons/icon-512.png',
];
const assetURLs = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  // A new app cache must not be populated from still-fresh older HTTP responses.
  const requests = ASSETS.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  const rootURL = self.registration.scope;
  const indexURL = new URL('./index.html', rootURL).href;
  const isPage = event.request.mode === 'navigate' && (url.href === rootURL || url.href === indexURL);
  if (!isPage && !assetURLs.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(isPage ? indexURL : url.href);
    return cached ?? fetch(event.request);
  })());
});
