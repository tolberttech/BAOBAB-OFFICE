/* The app itself is kept on the device; documents are kept by the app in IndexedDB. Requests to /api always go to the network. */
const FILES = __FILES__;
/** Large parts that only some people need. They stay on the device from one version of Baobab to the next, as long as their address is the same. */
const PARTS = __PARTS__, KEPT = 'parts';
const CACHE = 'baobab-__VERSION__';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: f.startsWith('/assets/') ? 'default' : 'reload' })))));
});
self.addEventListener('activate', (event) => {
  // Open pages are taken over at once. Clearing old files can take long on a slow device, and nobody should wait for it.
  event.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('baobab-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => caches.open(KEPT)).then((c) => c.keys().then((all) => Promise.all(all.filter((r) => !PARTS.some((p) => new URL(r.url).pathname.startsWith(p))).map((r) => c.delete(r))))).catch(() => { /* Old files that cannot be cleared away now go next time. The app works without a connection either way. */ })]));
});
self.addEventListener('message', (event) => { if (event.data === 'update') self.skipWaiting(); if (event.data === 'claim') event.waitUntil(self.clients.claim()); });
/* Things that another app shares with Baobab come as a form. They wait here until the page has asked what to do with them. */
async function arrive(request) {
  try {
    const form = await request.formData(); await caches.delete('shared'); const box = await caches.open('shared'), files = form.getAll('files').filter((f) => typeof f !== 'string' && (f.size || f.name)).slice(0, 50);
    await Promise.all(files.map((f, i) => box.put(`/shared/${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) } }))));
    await box.put('/shared/text', new Response(JSON.stringify({ title: form.get('title'), text: form.get('text'), url: form.get('url') })));
  } catch { /* the page says that nothing arrived */ }
  return Response.redirect('/share', 303);
}
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.origin === location.origin && url.pathname === '/share') { event.respondWith(arrive(event.request)); return; }
  if (event.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|e)\//.test(url.pathname)) return;
  if (PARTS.some((p) => url.pathname.startsWith(p))) { event.respondWith(caches.open(KEPT).then((cache) => cache.match(event.request, { ignoreVary: true }).then((hit) => hit ?? fetch(event.request).then((answer) => { if (answer.ok) { const copy = answer.clone(); event.waitUntil(cache.put(event.request, copy)); } return answer; })))); return; }
  const key = event.request.mode === 'navigate' ? '/' : event.request;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(key)).then((hit) => hit ?? fetch(event.request)));
});
// A notice from the server, sealed for this browser. While somebody looks at Baobab the page itself tells.
self.addEventListener('push', (event) => {
  let n; try { n = event.data.json(); } catch { n = { title: 'Baobab Office', body: '', path: '/' }; }
  const time = n.at ? new Date(n.at).toLocaleString([], n.day ? { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' }) : '';
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((all) => (all.some((c) => c.visibilityState === 'visible' && c.focused) ? undefined
    : self.registration.showNotification(n.title, { body: [n.body, time].filter(Boolean).join(n.day ? '\n' : ', '), tag: n.tag, icon: '/icon-192.png', badge: '/badge.png', requireInteraction: !!n.call, ...(n.call ? { vibrate: [400, 200, 400, 200, 400] } : {}), data: { path: n.path } }))));
});
// Touching a notice opens what it is about.
self.addEventListener('notificationclick', (event) => {
  event.notification.close(); const path = event.notification.data?.path ?? '/teams';
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((all) => { const page = all[0]; if (page) { page.postMessage({ go: path }); return page.focus(); } return self.clients.openWindow(path); }));
});
