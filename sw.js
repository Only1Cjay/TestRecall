/* TestRecall service worker — caches the app shell and the pdf.js CDN files
   so the app works offline after the first visit. No build step. */
const CACHE_NAME = 'testrecall-v40';

const APP_SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/pdf-parser.js',
  'data/naming-classification-bacteria.json',
  'data/systematic-classification-bacteria.json',
  'manifest.json',
  'icons/icon.svg',
];

const PDFJS_CDN = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
];

/* Plus Jakarta Sans (the app/preview font): precache the Google Fonts
   stylesheet and the font files it references, so typography keeps
   working offline after the first load instead of falling back. */
const FONT_CSS_URL = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache each URL on its own so one failure (e.g. no network for the
      // CDN on first install) does not fail the whole install.
      const results = await Promise.allSettled(
        [...APP_SHELL, ...PDFJS_CDN].map(async (url) => {
          const res = await fetch(url);
          if (res.ok || res.type === 'opaque') await cache.put(url, res);
        })
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed) console.warn('[sw] failed to cache ' + failed + ' URL(s) on install');
      // Font files: fetch the stylesheet, cache it and every woff2 it
      // points at. Best-effort — a font failure must not fail install.
      try {
        const cssRes = await fetch(FONT_CSS_URL);
        if (cssRes.ok) {
          const cssText = await cssRes.clone().text();
          await cache.put(FONT_CSS_URL, cssRes);
          const fontUrls = [...cssText.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]);
          await Promise.allSettled(fontUrls.map(async (u) => {
            const r = await fetch(u);
            if (r.ok || r.type === 'opaque') await cache.put(u, r);
          }));
        }
      } catch (e) { console.warn('[sw] font precache failed', e); }
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin) {
    // App shell (navigation, index.html, css/js, data/*.json, manifest,
    // icon): network first, so a new push reaches the phone on the very
    // next load instead of serving the old cached shell. The cache is
    // only the fallback, so offline use still works.
    event.respondWith(
      fetch(event.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }
  // My Cloud Sets API: never intercept. Sync must always hit the
  // network — caching /sets served the empty list from first connect
  // forever, so Sync now kept showing 0 sets (v34 bug, fixed v35).
  if (url.hostname === 'testrecall-api.monaplayzsbackup.workers.dev') return;
  // Only the pdf.js CDN and Google Fonts are cache-first cross-origin:
  // large/static and rarely change. Every other cross-origin request
  // is network-only, so no API response can ever go stale in cache.
  const CACHE_FIRST_HOSTS = [
    'cdnjs.cloudflare.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com',
  ];
  if (!CACHE_FIRST_HOSTS.includes(url.hostname)) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (res.ok || res.type === 'opaque') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      });
    })
  );
});
