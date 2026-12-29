/* The app itself is kept on the device; documents are kept by the app in IndexedDB. Requests to /api always go to the network. */
const FILES = __FILES__;
const CACHE = 'baobab-__VERSION__';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: f.startsWith('/assets/') ? 'default' : 'reload' })))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('baobab-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => { if (event.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = event.request.mode === 'navigate' ? '/' : event.request;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(key)).then((hit) => hit ?? fetch(event.request).then((answer) => {
    // Fonts for PDF files stay here once one needed them.
    if (url.pathname.startsWith('/pdf/') && answer.ok) { const copy = answer.clone(); event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy))); }
    return answer;
  })));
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
