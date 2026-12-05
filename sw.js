const scope = self.registration.scope;
const prefix = 'good-signal:' + scope + ':';
const cacheName = prefix + 'shell-v74';
const files = ['./', './index.html', './analytics.js', './analytics.css', './guide-catalog.json', './style.css?palette=48',
  './app.js?layout=43', './icon.svg?brand=2', './apple-touch-icon.png',
  './icon-192.png?brand=2', './icon-512.png?brand=2', './manifest.webmanifest?icons=3']
  .map(file => new URL(file, scope).href);
const catalog = new URL('./guide-catalog.json', scope).href;
const index = new URL('./index.html', scope).href;

async function prepareShell(allowDownload) {
  const cache = await caches.open(cacheName);
  if ((await Promise.all(files.map(file => cache.match(file)))).every(Boolean)) return;
  if (!allowDownload) throw new Error('Offline cache is incomplete.');
  await cache.addAll(files.map(file => new Request(file, {cache: 'reload'})));
}

self.addEventListener('install', event => event.waitUntil(prepareShell(true)));
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data?.type === 'PREPARE_OFFLINE' && event.ports[0]) {
    const port = event.ports[0];
    event.waitUntil(prepareShell(event.data.allowDownload).then(
      () => port.postMessage(true), () => port.postMessage(false)
    ));
  }
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  await prepareShell(false);
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(prefix + 'shell-') && key !== cacheName)
    .map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  if (request.url !== catalog && request.mode !== 'navigate' && !files.includes(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (request.url === catalog) {
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone()).catch(() => {});
          return response;
        }
        return (await cache.match(request)) || response;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    }
    return (await cache.match(request.mode === 'navigate' ? index : request)) || fetch(request);
  })());
});
