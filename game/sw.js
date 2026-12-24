// Offline support for the home-screen app.
// Code is fetched from the network first (so an update is never missed) and falls back to the cache;
// everything else (map tiles, data, pictures) is served from the cache and refreshed in the background.
const CACHE = 'bus-tycoon-v6';
const CODE = /\.(html|js|css|webmanifest)$|\/$/;
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'sim.js', 'town.js', 'extra.js', 'mini.js', 'ui.js', 'more.js', 'theme.css', 'fonts/Jua.woff2', 'manifest.webmanifest'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const put = r => { if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; };
  if (CODE.test(u.pathname)) e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request, { ignoreSearch: true })));
  else e.respondWith(caches.match(e.request).then(hit => { const net = fetch(e.request).then(put).catch(() => hit); return hit || net; }));
});
