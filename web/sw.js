// 1. Receives a photo shared from WhatsApp ("Share" -> Folk Fintech) and hands it to the finance page.
// 2. Keeps a copy of the app's own files so it still opens on a bad connection. Always asks the network
//    first, and never stores anyone's data: requests to the database do not pass through here.
const FILES = 'app-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== FILES && k !== 'shared') await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url); if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/finance/share')) {
    e.respondWith((async () => {
      const file = (await e.request.formData()).get('photo');
      if (file && file.size) await (await caches.open('shared')).put(self.registration.scope + 'shared-bill', new Response(file, { headers: { 'Content-Type': file.type || 'image/jpeg' } }));
      return Response.redirect(self.registration.scope + 'finance/', 303);
    })());
  } else if (e.request.method === 'GET') {
    const key = url.origin + url.pathname; // sign-in codes in the address are never stored
    if (key.endsWith('/version.json') || key.endsWith('.apk')) return;
    e.respondWith(fetch(new Request(e.request, { cache: 'no-cache' })).then(r => { if (r.ok && r.type === 'basic') { const c = r.clone(); e.waitUntil(caches.open(FILES).then(b => b.put(key, c))); } return r; })
      .catch(async () => (await caches.match(key, { cacheName: FILES })) || Response.error()));
  }
});
