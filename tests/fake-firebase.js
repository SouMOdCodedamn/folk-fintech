// A tiny stand-in for the Firebase library, for quick local runs of tests/live.py without the emulators.
// It keeps the data in the test process and knows no security rules: rules are tested by tests/rules.test.mjs.
window.firebase = (() => {
  class Stamp {} class Bytes { constructor(u) { this.u = u; } toUint8Array() { return this.u; } static fromUint8Array(u) { return new Bytes(u); } }
  const deny = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
  const pack = v => v instanceof Stamp ? { $t: new Date().toISOString() } : v instanceof Bytes ? { $b: btoa(String.fromCharCode(...v.u)) } : v;
  const open = v => v?.$t ? { toDate: () => new Date(v.$t) } : v?.$b ? new Bytes(Uint8Array.from(atob(v.$b), c => c.charCodeAt(0))) : v;
  const map = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
  const user = () => JSON.parse(localStorage.getItem('fakeuser') || 'null'), all = () => window.fakeDb('read');
  const snap = (c, id, d) => ({ id, exists: !!d, data: () => d && map(d, open) });
  const doc = (c, id) => ({ c, id, async get() { if (c === 'meta' && !user()?.staff) throw deny(); return snap(c, id, (await all()).docs[c + '/' + id]); } });
  const query = (c, test = () => true) => {
    const list = s => Object.entries(s.docs).filter(([k, d]) => k.startsWith(c + '/') && test(d)).map(([k, d]) => snap(c, k.slice(c.length + 1), d));
    return {
      doc: id => doc(c, id || crypto.randomUUID()), where: (f, op, v) => query(c, d => op === '==' ? d[f] === v : (d[f] || []).includes(v)),
      get: async () => ({ docs: list(await all()) }),
      onSnapshot(opt, fn) {
        let seen = -1, had = {}; const tick = async () => { const s = await all(); if (s.v === seen) return; seen = s.v; const docs = list(s), now = Object.fromEntries(docs.map(d => [d.id, JSON.stringify(d.data())]));
          const ch = [...docs.filter(d => had[d.id] !== now[d.id]).map(doc => ({ type: had[doc.id] ? 'modified' : 'added', doc })), ...Object.keys(had).filter(id => !(id in now)).map(id => ({ type: 'removed', doc: { id } }))]; had = now;
          fn({ metadata: { fromCache: false }, docs, docChanges: () => ch }); };
        tick(); const t = setInterval(tick, 150); return () => clearInterval(t);
      } };
  };
  const writer = ops => ({ set: (r, d) => ops.push([r.c + '/' + r.id, map(d, pack), true]), update: (r, d) => ops.push([r.c + '/' + r.id, map(d, pack), false]), delete: r => ops.push([r.c + '/' + r.id, null]) });
  const store = { collection: c => query(c), doc: p => doc(...p.split('/')), useEmulator() {},
    async runTransaction(fn) { const ops = [], w = writer(ops), out = await fn({ ...w, get: r => r.get() }); await window.fakeDb('write', ops); return out; },
    batch() { const ops = []; return { ...writer(ops), commit: () => window.fakeDb('write', ops) }; } };
  const auth = { get currentUser() { return user(); }, onAuthStateChanged(f) { setTimeout(() => f(user())); return () => {}; }, async signOut() { localStorage.removeItem('fakeuser'); }, useEmulator() {}, async signInWithPopup() { localStorage.setItem('fakeuser', JSON.stringify(window.__next)); } };
  const firestore = Object.assign(() => store, { FieldValue: { serverTimestamp: () => new Stamp() }, Blob: Bytes }); Object.defineProperty(firestore.FieldValue, Symbol.hasInstance, { value: x => x instanceof Stamp });
  return { initializeApp() {}, auth: Object.assign(() => auth, { GoogleAuthProvider: class { setCustomParameters() {} } }), firestore };
})();
