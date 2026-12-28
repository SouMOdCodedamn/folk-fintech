// Updates arrive through the app itself. The published site carries two numbers in version.json:
//  v    changes with every change to the site. Opening the app always loads the newest one; if the app is already open, a bar offers it.
//  apk  is the newest Android file. It only matters for rare changes to the app's shell (icon, name), and is offered with one tap.
(() => {
  const file = new URL('../version.json', document.currentScript.src).href; let mine, bar;
  const keep = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} } };
  // Which Android file is this running in? The app says so when it opens the site; the first one (2) did not.
  const shell = new URLSearchParams(location.search).get('app') || (document.referrer.startsWith('android-app://io.github.soumodcodedamn.folkfintech') ? '2' : '');
  if (shell) keep.set('shell', shell);
  function offer(text, button) {
    bar?.remove(); bar = document.createElement('div'); bar.className = 'update'; bar.setAttribute('role', 'status');
    const say = document.createElement('span'); say.textContent = text; button.className = 'btn go small'; bar.append(say, button); document.body.append(bar); return bar;
  }
  async function check() {
    let now; try { const r = await fetch(file, { cache: 'no-store' }); if (!r.ok) return; now = await r.json(); } catch { return; }
    mine ||= String(now.v);
    if (String(now.v) !== mine) { const b = document.createElement('button'); b.textContent = 'Update'; b.onclick = () => location.reload(); offer('A new version is ready', b); return; }
    if (bar || !(+keep.get('shell') < +now.apk) || !+keep.get('shell') || keep.get('later') === String(now.apk)) return;
    const a = document.createElement('a'); a.textContent = 'Install'; a.href = BD.config.apk;
    const later = document.createElement('button'); later.textContent = 'Later'; later.className = 'btn small'; later.style.color = 'var(--ink)'; later.onclick = () => { keep.set('later', now.apk); bar.remove(); bar = null; };
    offer('A new Android app is ready', a).append(later);
  }
  check(); setInterval(() => document.hidden || check(), 10 * 60e3);
  document.addEventListener('visibilitychange', () => document.hidden || check());
})();
