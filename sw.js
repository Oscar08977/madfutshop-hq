/* HQ app shell v11: opens instantly from the saved copy, then quietly updates it in the background.
   The page itself still tries the network first (max 2.5 s) so new versions arrive straight away. */
const C = 'hq-v11';
const SHELL = ['dashboard.html','dashboard.js?v=11','site.js?v=11','pwa.js?v=11','fc.html','fc-core.js?v=10','fc-model.js?v=10','fc.js?v=10','manifest.webmanifest','icon-180.png','icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(()=>{})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  const save = r => { if (r && r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(req, copy)); } return r; };
  if (u.pathname.endsWith('.json')) { e.respondWith(fetch(req, {cache:'no-cache'}).then(save).catch(() => caches.match(req))); return; }   // data files: always fresh
  if (req.mode === 'navigate') {
    const net = fetch(req, {cache:'no-cache'}).then(save);
    e.respondWith(Promise.race([net, new Promise(res => setTimeout(res, 2500))])
      .then(r => r || caches.match(req, {ignoreSearch:true}).then(c => c || net))
      .catch(() => caches.match(req, {ignoreSearch:true})));
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req, {cache:'no-cache'}).then(save).catch(() => hit);
    return hit || net;
  }));
});
