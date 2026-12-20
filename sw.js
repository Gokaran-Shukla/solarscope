/* SolarScope service worker: offline-first app shell, refreshed in the background */
const CACHE = 'solarscope-v2';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'vendor/d3.min.js', 'vendor/topojson-client.min.js', 'data/world.js',
  'js/astro.js', 'js/cities.js', 'js/core.js', 'js/earthviews.js', 'js/orrery.js', 'js/planets.js', 'js/main.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || cache.match('index.html');
  }));
});
