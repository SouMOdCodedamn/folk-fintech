// Opens the finance side, with any bill photo that was shared to the app from WhatsApp.
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {});
  let sharedFile = null, sharedTaken = () => {};
  try {
    const key = new URL('../shared-bill', location.href).href, box = await caches.open('shared'), hit = await box.match(key);
    if (hit) { const b = await hit.blob(); sharedFile = new File([b], 'bill', { type: b.type }); sharedTaken = () => box.delete(key); } // kept until someone is signed in, so signing in cannot lose it
  } catch {}
  BD.finance(document.getElementById('app'), BD.live(BD.config), { sharedFile, sharedTaken, toMember: () => location.assign('../?me') });
})();
