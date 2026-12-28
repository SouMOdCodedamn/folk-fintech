// Updates arrive through the app itself. The published site carries a version number; when a newer one
// appears while the app is open, a bar offers it. Opening the app always loads the newest version anyway.
(() => {
  const file = new URL('../version.json', document.currentScript.src).href; let mine, bar;
  const ask = async () => { try { const r = await fetch(file, { cache: 'no-store' }); return r.ok ? String((await r.json()).v) : ''; } catch { return ''; } };
  async function check() {
    const v = await ask(); if (!v) return; mine ||= v; if (v === mine || bar) return;
    bar = document.createElement('div'); bar.className = 'update'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>A new version is ready</span><button class="btn go small" id="update-now">Update</button>';
    bar.querySelector('button').onclick = () => location.reload(); document.body.append(bar);
  }
  check(); setInterval(() => document.hidden || check(), 10 * 60e3);
  document.addEventListener('visibilitychange', () => document.hidden || check());
})();
