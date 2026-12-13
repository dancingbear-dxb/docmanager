// Service worker: keeps the app working offline and updates it.
// To publish an update: change the code, bump VERSION here and in js/version.js, push.
// Chrome checks this file when the app opens; a changed file installs the new version.

const VERSION = '1.1.0';
const CACHE = `docmanager-${VERSION}`;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/base.css',
  './css/themes.css',
  './css/editor.css',
  './js/app.js',
  './js/version.js',
  './js/crypto.js',
  './js/store.js',
  './js/model.js',
  './js/dates.js',
  './js/phone.js',
  './js/list.js',
  './js/detail.js',
  './js/editor.js',
  './js/alerts.js',
  './js/history.js',
  './js/backup.js',
  './js/settings.js',
  './js/ui.js',
  './js/templates.js',
  './js/parse-patient.js',
  './js/reformat.js',
  './js/drive.js',
  './js/drive-ui.js',
  './js/tools.js',
  './js/shortcuts.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('docmanager-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// App files come from the cache (fast, works offline). Anything else goes to the network.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      return fetch(req);
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'version') event.source?.postMessage({ type: 'version', version: VERSION });
});
