// Bump release whenever any shell resource changes.
const release = '2';
const scopeRoot = self.registration.scope;
const prefix = 'jiaankang:' + scopeRoot + ':shell:';
const current = prefix + release;
const assets = ['index.html','pwa.js','manifest.webmanifest','apple-touch-icon.png','icon-192.png','icon-512.png']
  .map(path => new URL(path, scopeRoot).href);

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(current);
  await cache.addAll(assets.map(url => new Request(url, {
    cache:'reload', credentials:'omit', redirect:'error', mode:'same-origin'
  })));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== current);
  await Promise.all(old.map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  if(event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method !== 'GET') return;
  const url = request.url === scopeRoot ? assets[0] : request.url;
  if(!assets.includes(url)) return;
  event.respondWith(caches.open(current).then(cache => cache.match(url, {ignoreVary:true}))
    .then(hit => hit || fetch(request)));
});
