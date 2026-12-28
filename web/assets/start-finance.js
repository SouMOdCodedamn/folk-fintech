// Opens the finance side, with any bill photo that was shared to the app from WhatsApp.
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {});
  let sharedFile = null;
  try {
    const key = new URL('../shared-bill', location.href).href, box = await caches.open('shared'), hit = await box.match(key);
    if (hit) { const b = await hit.blob(); sharedFile = new File([b], 'bill', { type: b.type }); await box.delete(key); }
  } catch {}
  BD.finance(document.getElementById('app'), BD.live(BD.config), { sharedFile, toMember: () => location.assign('../?me') });
})();
