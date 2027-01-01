// Bump on every release, together with every ?v= in app.html, js/worker-bridge.js,
// js/breadboard.js, wasm/mantiq-worker.js and wasm/breadweaver-worker.js. A file is only served to a page that asks for its own
// version, so files of two releases never run together.
const VERSION = '2.8.1';
const CACHE_NAME = `mantiq-cache-v${VERSION}`;

const urlsToCache = [
  './app.html',
  './manifest.json',
  './icons/icon-16.png',
  './icons/icon-32.png',
  './icons/icon-48.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-256.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg',
  `./wasm/mantiq-worker.js?v=${VERSION}`,
  `./wasm/index.js?v=${VERSION}`,
  `./wasm/index.wasm?v=${VERSION}`,
  `./wasm/breadweaver-worker.js?v=${VERSION}`,
  `./wasm/breadweaver.js?v=${VERSION}`,
  `./wasm/breadweaver.wasm?v=${VERSION}`,
  // App CSS
  `./css/fonts.css?v=${VERSION}`,
  `./css/vars.css?v=${VERSION}`,
  `./css/layout.css?v=${VERSION}`,
  `./css/topbar.css?v=${VERSION}`,
  `./css/panels.css?v=${VERSION}`,
  `./css/solution.css?v=${VERSION}`,
  `./css/views.css?v=${VERSION}`,
  `./css/kmap.css?v=${VERSION}`,
  `./css/breadboard.css?v=${VERSION}`,
  `./css/about.css?v=${VERSION}`,
  `./css/responsive.css?v=${VERSION}`,
  `./css/integrity.css?v=${VERSION}`,
  // App JS
  `./js/integrity-gate.js?v=${VERSION}`,
  `./js/three.min.js?v=${VERSION}`,
  `./js/svg-icons.js?v=${VERSION}`,
  `./js/worker-bridge.js?v=${VERSION}`,
  `./js/zoom-pan.js?v=${VERSION}`,
  `./js/xor-detector.js?v=${VERSION}`,
  `./js/circuit-recognizer.js?v=${VERSION}`,
  `./js/ui-core.js?v=${VERSION}`,
  `./js/proof-view.js?v=${VERSION}`,
  `./js/solution-renderer.js?v=${VERSION}`,
  `./js/app-core.js?v=${VERSION}`,
  `./js/rule-modal.js?v=${VERSION}`,
  `./js/modals-events.js?v=${VERSION}`,
  `./js/truth-table.js?v=${VERSION}`,
  `./js/circuit.js?v=${VERSION}`,
  `./js/simulation.js?v=${VERSION}`,
  `./js/kmap.js?v=${VERSION}`,
  `./js/breadboard.js?v=${VERSION}`,
  `./js/learn-content.js?v=${VERSION}`,
  `./js/tutorial.js?v=${VERSION}`,
  `./js/html2canvas.min.js?v=${VERSION}`,
];

// Fetches past the HTTP cache, which may still hold the previous release.
async function store(cache, url) {
  const response = await fetch(new Request(url, { cache: 'reload' }));
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  // A redirected response can't answer a page load, so keep a plain copy.
  await cache.put(url, response.redirected ? new Response(await response.blob(), { headers: response.headers }) : response);
}

// 1. Install event - all files or none. If one fails, the previous version stays.
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.all(urlsToCache.map(url => store(cache, url))))
      .catch(err => caches.delete(CACHE_NAME).then(() => { throw err; }))
  );
});

// 2. Activate event - Clean up old caches
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(name => name.startsWith('mantiq-cache-') && name !== CACHE_NAME);
    await Promise.all(old.map(name => caches.delete(name)));
    await self.clients.claim();
    // Up to 2.5.0 an open page could hold files of two releases. Reload it once,
    // with a query because a URL that differs only after the # would not reload.
    if (old.some(name => /-v2\.([0-4]\.\d+|5\.0)$/.test(name))) {
      const pages = await self.clients.matchAll({ type: 'window' });
      for (const page of pages) {
        if (!/\/app(\.html)?\/?$/.test(new URL(page.url).pathname)) continue;
        // Not awaited: the reload itself waits for this event to end.
        page.navigate(page.url.replace(/[?#]|$/, m => m === '?' ? '?updated&' : '?updated' + m)).catch(() => {});
      }
    }
  })());
});

// 3. Fetch event - Cache First with Network Fallback
// The marketing page (index.html) is intentionally not cached: it's a normal webpage,
// not part of the PWA shell.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith((async () => {
    const cached = await caches.match(event.request);
    if (cached) return cached;
    try {
      return await fetch(event.request);
    } catch (_) {
      if (event.request.mode === 'navigate') return (await caches.match('./app.html')) || Response.error();
      return (await caches.match(event.request, { ignoreSearch: true })) || new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
