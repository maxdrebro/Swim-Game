// Newest version when there is a signal, the saved copy when there is not.
const NAME = 'lane4', FILES = ['./', 'index.html', 'manifest.webmanifest', 'fonts/jersey15.woff2', 'fonts/pressstart2p.woff2', 'icons/icon-180.png', ...['data', 'sim', 'field', 'player', 'core', 'career', 'art', 'raceview', 'ui'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(Promise.race([
    fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(NAME).then(c => c.put(e.request, copy)); } return r; }),
    new Promise((_, no) => setTimeout(no, 4000)),
  ]).catch(async () => (await saved()) || fetch(e.request)));
});
