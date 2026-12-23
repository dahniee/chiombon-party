/* Keeps the site opening even when the venue internet drops. */
const NAME = 'chiombon-14';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'cards.js', 'qr.js', 'config.js', 'background.jpg', 'welcome.jpg',
  'great-vibes-latin-400-normal.woff2', 'yeseva-one-latin-400-normal.woff2', 'figtree-latin-wght-normal.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(NAME).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
