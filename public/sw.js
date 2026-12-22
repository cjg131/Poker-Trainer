// Offline support for the installed app.
// The build fills in VERSION and ASSETS (see scripts/sw-assets.ts). On the first
// visit the worker downloads every file the app needs, so it opens offline from
// then on. The page itself is always fetched fresh when there is signal, so a
// new deploy shows up the next time you open it.
//
// Why the version: each build gets its own cache, holding a page and the files
// that page asks for. When a new build arrives the old cache is deleted whole,
// so old files don't pile up and a page never pairs with the wrong files.
const VERSION = '__VERSION__';
const ASSETS = [/* __ASSETS__ */];
const CACHE = `poker-trainer-${VERSION}`;
const SHELL = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', ...ASSETS];

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's own cache, so a new version can't store an old page.
  const fresh = SHELL.map((u) => new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // The offline page is only ever the one saved at install. Pages seen later
    // are not stored, because they could be an error or a wifi login page.
    e.respondWith(
      fetch(req)
        .then((res) => (res.status >= 500 ? caches.match('./').then((hit) => hit || res) : res))
        .catch(() => caches.match('./')),
    );
    return;
  }

  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
