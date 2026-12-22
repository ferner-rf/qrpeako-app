// Service worker of the QRPeako app: keeps the app files in a cache so the installed app starts without
// a network (portable use). One cache per published version; host/publish.sh writes the source commit
// into VERSION, so every publish installs a new worker. The new worker waits until the page asks it to
// take over (the "Update" button), never in the middle of a transmission. Other origins (wspr.live)
// are not touched.
const VERSION = 'a30e3a2';
const CACHE = 'qrpeako-' + VERSION;
const FILES = ['./', 'index.html', 'impressum.html', 'ft8.js', 'ft4.js', 'ft8worker.js', 'wspr.js', 'wsprworker.js', 'cw.js',
  'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' skips the HTTP cache, so a new version never stores stale files
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('qrpeako-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

// cache first; the published page names its scripts with ?v=<commit>, ignoreSearch maps them (and ?demo)
// onto the cached files of the same version
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (new URL(req.url).pathname.includes('/next/')) return;      // the next app always comes from the network (not installable yet)
  // page loads map onto index.html (any ?query), except the legal page, which is its own document
  const key = req.mode === 'navigate' && !new URL(req.url).pathname.endsWith('/impressum.html') ? 'index.html' : req;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(key, { ignoreSearch: true }))
    .then(r => r || fetch(req)));
});
