// Talks to Firebase. The settings in config.js are public by design: what a person can read or do
// is decided by firebase/firestore.rules on Google's side, not by this file.
BD.live = cfg => {
  if (!cfg.firebase.projectId) { document.getElementById('app').innerHTML = BD.html`<div class="gate"><div><h1>Folk Fintech</h1><p>This app is being set up. Please come back soon.</p></div></div>`; throw new Error('config.js has no Firebase settings yet'); }
  firebase.initializeApp(cfg.firebase);
  const auth = firebase.auth(), db = firebase.firestore(), { FieldValue, Blob: Bytes } = firebase.firestore;
  if (cfg.emulator) { auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); db.useEmulator('127.0.0.1', 8080); }
  const ref = (c, id) => db.collection(c).doc(id), stamp = () => FieldValue.serverTimestamp(), now = () => new Date().toISOString();
  const none = v => v == null || v === '' ? null : v, cents = v => v == null ? null : Math.round(+v * 100) / 100;
  const stop = m => { throw new Error(m); };
  const plain = v => { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = x && x.toDate ? x.toDate().toISOString() : x; return o; };
  function said(e) { // turns a Firebase error into something a person can act on
    if (e.code === 'permission-denied') return new Error("That isn't allowed right now. Someone may have changed it. Reopen the app and look again.");
    if (e.code === 'resource-exhausted') return new Error("Today's free limit is used up. It resets tomorrow.");
    if (['unavailable', 'deadline-exceeded', 'failed-precondition', 'aborted', 'auth/network-request-failed'].includes(e.code)) return new Error("Can't reach the database. Check your internet and try again.");
    return e;
  }

  // ---------- reading: one live listener per collection, so a screen redraw costs nothing ----------
  let live = {}, watching = () => {};
  function listen(name, query) {
    if (live[name]) return live[name].ready;
    const box = live[name] = { rows: new Map() };
    return box.ready = new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error('offline')), 15000); let synced = false;
      box.off = query.onSnapshot({ includeMetadataChanges: true }, s => {
        if (!synced && s.metadata.fromCache) return; // offline: an empty answer here would look like "no bills"
        const list = synced ? s.docChanges() : s.docs.map(doc => ({ type: 'added', doc }));
        for (const c of list) c.type === 'removed' ? box.rows.delete(c.doc.id) : box.rows.set(c.doc.id, { id: c.doc.id, ...plain(c.doc.data({ serverTimestamps: 'estimate' })) });
        if (!synced) { synced = true; clearTimeout(late); ok(); } else if (list.length) watching();
      }, e => { clearTimeout(late); if (live[name] === box) delete live[name]; no(said(e)); });
    });
  }
  const rows = name => [...live[name].rows.values()], newest = (a, b) => String(b.created_at).localeCompare(String(a.created_at)) || a.id.localeCompare(b.id);

  // ---------- writing: every step is one transaction, checked again by the rules ----------
  async function commit(fn) {
    const who = () => ({ who: auth.currentUser.displayName || auth.currentUser.email, uid: auth.currentUser.uid });
    let ops, out;
    try {
      out = await db.runTransaction(async tx => {
        ops = [];
        return fn({
          get: async (c, id) => { const s = await tx.get(ref(c, id)); return s.exists ? { id, ...s.data() } : null; },
          set: (c, id, d) => { tx.set(ref(c, id), d); ops.push([c, id, d, true]); },
          update: (c, id, d) => { tx.update(ref(c, id), d); ops.push([c, id, d]); },
          remove: (c, id) => { tx.delete(ref(c, id)); ops.push([c, id, null]); },
          log: (ids, what) => tx.set(db.collection('history').doc(), { bill_ids: ids, what, at: stamp(), ...who() }),
        });
      });
    } catch (e) { throw said(e); }
    for (const [c, id, d, whole] of ops) { // show the result at once; the listener confirms it a moment later
      const m = live[c]?.rows; if (!m) continue; if (!d) { m.delete(id); continue; }
      const next = { ...(whole ? { id } : m.get(id)) }; for (const [k, v] of Object.entries(d)) next[k] = v instanceof FieldValue ? now() : v; m.set(id, next);
    }
    return out;
  }
  const spent = p => { const t = p.p_category === 'travel'; return { category: p.p_category, travel_kind: t ? none(p.p_kind) : null, travel_from: t ? none(p.p_from) : null, travel_to: t ? none(p.p_to) : null, round_trip: !!(t && p.p_round), bill_date: p.p_date, amount: cents(p.p_amount), purpose: none(p.p_purpose) }; };
  const fresh = { status: 'new', bill_via: null, bill_got_on: null, approved_amount: null, filed: false, give_by: null, shop: null, bill_no: null, photo_path: null, message: null, paid_on: null, paid_method: null, paid_ref: null };
  const future = d => d > BD.today() && stop('The date is in the future.');
  const voucherId = no => encodeURIComponent(no.toLowerCase()).replace(/\./g, '%2E');
  const need = (x, m = 'This one is no longer there.') => x || stop(m);

  const steps = {
    async save_profile(p) {
      const u = auth.currentUser, d = { full_name: p.p_name, phone: p.p_phone, upi_id: none(p.p_upi) };
      await commit(async t => await t.get('members', u.uid) ? t.update('members', u.uid, d) : t.set('members', u.uid, { ...d, email: u.email, status: 'pending', created_at: stamp() }));
    },
    send_report(p) {
      if (!p.p_purpose) stop('Write what the money was spent on.');
      if (p.p_category === 'travel' && !(p.p_from && p.p_to)) stop('Write where the trip started and where it went.');
      future(p.p_date); const u = auth.currentUser;
      return commit(async t => {
        const old = await t.get('bills', p.p_id), me = old || need(await t.get('members', u.uid));
        if (old && old.status !== 'fix' && (old.status !== 'new' || old.bill_via)) stop("Finance already has the bill for this, so it can't be changed.");
        old ? t.update('bills', p.p_id, { ...spent(p), give_by: p.p_give_by, status: 'new' })
          : t.set('bills', p.p_id, { ...spent(p), ...fresh, give_by: p.p_give_by, member_id: u.uid, person_name: me.full_name, created_at: stamp() });
      });
    },
    withdraw_report: p => commit(async t => { const b = need(await t.get('bills', p.p_id)); if (b.bill_via || !['new', 'fix'].includes(b.status)) stop("Finance already has the bill for this, so it can't be withdrawn."); t.remove('bills', p.p_id); }),

    fin_save_bill(p) {
      if (p.p_via === 'whatsapp' && !p.p_photo) stop('Attach the photo that came on WhatsApp.'); future(p.p_date);
      return commit(async t => {
        const old = await t.get('bills', p.p_id), note = await t.get('notes', p.p_id);
        if (old?.filed) stop('This bill is already on a voucher. Cancel the voucher first.');
        if (old && ['verified', 'paid'].includes(old.status) && (old.amount !== cents(p.p_amount) || !p.p_via)) stop('Move the bill back a step before changing its amount or removing the bill.');
        const d = { ...spent(p), member_id: p.p_member, person_name: p.p_person, shop: none(p.p_shop), bill_no: none(p.p_bill_no), photo_path: p.p_photo, bill_via: p.p_via, bill_got_on: p.p_via ? old?.bill_got_on || BD.today() : null };
        old ? t.update('bills', p.p_id, d) : t.set('bills', p.p_id, { ...fresh, ...d, created_at: stamp() });
        if (old?.photo_path && old.photo_path !== p.p_photo) { t.remove('photos', old.photo_path); t.remove('thumbs', old.photo_path); }
        if (none(p.p_note)) t.set('notes', p.p_id, { note: p.p_note }); else if (note) t.remove('notes', p.p_id);
        t.log([p.p_id], old ? 'Details changed' : 'Added by finance');
      });
    },
    fin_got_bill(p) {
      if (p.p_via === 'whatsapp' && !p.p_photo) stop('Attach the photo that came on WhatsApp.');
      return commit(async t => {
        const b = need(await t.get('bills', p.p_id)); if (!['new', 'fix'].includes(b.status)) stop('This one is already checked.');
        t.update('bills', b.id, { bill_via: p.p_via, bill_got_on: BD.today(), photo_path: p.p_photo || b.photo_path || null, shop: none(p.p_shop) || b.shop || null, bill_no: none(p.p_bill_no) || b.bill_no || null, status: 'new' });
        t.log([b.id], p.p_via === 'hand' ? 'Bill received by hand' : 'Bill received on WhatsApp');
      });
    },
    fin_check(p) {
      const to = p.p_to, amount = cents(p.p_amount); if (to !== 'verified' && !p.p_message) stop('Write a reason for the member.');
      return commit(async t => {
        const b = need(await t.get('bills', p.p_id)); if (!['new', 'fix'].includes(b.status)) stop('This bill has already been checked.');
        if (to === 'verified' && !b.bill_via) stop('Collect the bill before approving it.');
        if (to === 'verified' && !(amount > 0 && amount <= b.amount)) stop('The approved amount must be more than zero and not above what was reported.');
        t.update('bills', b.id, { status: to, approved_amount: to === 'verified' ? amount : null, message: none(p.p_message) });
        t.log([b.id], { verified: 'Approved for ' + BD.money(amount), fix: 'Sent back to fix', rejected: 'Rejected' }[to]);
      });
    },
    fin_pay: p => commit(async t => {
      const list = await Promise.all(p.p_ids.map(id => t.get('bills', id)));
      if (!list.length || list.some(b => b?.status !== 'verified')) stop('One of these bills is not approved, or is already paid. Nothing was changed.');
      for (const b of list) t.update('bills', b.id, { status: 'paid', paid_method: p.p_method, paid_on: p.p_date, paid_ref: none(p.p_ref) });
      t.log(p.p_ids, 'Paid back by ' + BD.METHODS[p.p_method]);
    }),
    fin_step_back: p => commit(async t => {
      const b = need(await t.get('bills', p.p_id)); if (b.filed) stop('This bill is on a voucher. Cancel the voucher first.');
      if (b.status === 'new') stop('This bill is already at the first step.');
      t.update('bills', b.id, b.status === 'paid' ? { status: 'verified', paid_on: null, paid_method: null, paid_ref: null } : { status: 'new', approved_amount: null, message: null });
      t.log([b.id], 'Moved back a step');
    }),
    fin_make_voucher(p) {
      const id = voucherId(p.p_no);
      return commit(async t => {
        if (await t.get('vouchers', id)) stop('Voucher number ' + p.p_no + ' is already used.');
        const list = await Promise.all(p.p_ids.map(x => t.get('bills', x)));
        if (!list.length || list.some(b => !b || b.status !== 'paid' || b.filed || b.category !== p.p_category)) stop('Every bill must be paid, of the same type, and not already on a voucher.');
        t.set('vouchers', id, { voucher_no: p.p_no, category: p.p_category, voucher_date: p.p_date, total: BD.sum(list, b => b.approved_amount), status: 'made', bill_ids: p.p_ids, created_at: stamp() });
        for (const b of list) t.update('bills', b.id, { filed: true });
        t.log(p.p_ids, 'Put on voucher ' + p.p_no); return id;
      });
    },
    fin_voucher_step: p => commit(async t => {
      const v = need(await t.get('vouchers', p.p_id)), go = v.status + '>' + p.p_to, amount = cents(p.p_amount);
      if (go === 'claimed>received' && !(amount > 0 && amount <= v.total)) stop("The amount received can't be above the voucher total.");
      t.update('vouchers', v.id, { 'made>claimed': { status: 'claimed', claimed_on: p.p_date }, 'claimed>received': { status: 'received', received_on: p.p_date, received_amount: amount, received_ref: none(p.p_ref) },
        'received>claimed': { status: 'claimed', received_on: null, received_amount: null, received_ref: null }, 'claimed>made': { status: 'made', claimed_on: null } }[go] || stop("That step isn't allowed from here."));
      t.log(v.bill_ids, 'Voucher ' + v.voucher_no + ': ' + { made: 'claim undone', claimed: v.status === 'made' ? 'claimed' : 'payment undone', received: 'money received' }[p.p_to]);
    }),
    fin_cancel_voucher: p => commit(async t => {
      const v = need(await t.get('vouchers', p.p_id)); if (v.status !== 'made') stop("Only a voucher that isn't claimed yet can be cancelled.");
      t.remove('vouchers', v.id); for (const id of v.bill_ids) t.update('bills', id, { filed: false }); t.log(v.bill_ids, 'Voucher ' + v.voucher_no + ' cancelled');
    }),
    fin_member: p => commit(async t => { t.update('members', p.p_id, { status: p.p_status }); t.log([], 'Member ' + (live.members?.rows.get(p.p_id)?.full_name || p.p_id) + ' set to ' + p.p_status); }),
    fin_save_income(p) {
      if (p.p_source !== 'gifts' && !p.p_label) stop('Write which ' + p.p_source + ' this was for.'); future(p.p_date);
      return commit(async t => {
        const old = await t.get('income', p.p_id), d = { source: p.p_source, amount: cents(p.p_amount), received_on: p.p_date, method: p.p_method, label: none(p.p_label), giver: none(p.p_giver), ref: none(p.p_ref) };
        old ? t.update('income', p.p_id, d) : t.set('income', p.p_id, { ...d, added_by: auth.currentUser.displayName || auth.currentUser.email, created_at: stamp() });
        t.log([], old ? 'Money collected changed: ' + BD.money(old.amount) + ' to ' + BD.money(d.amount) + ', ' + BD.FROM[d.source] : 'Money collected: ' + BD.money(d.amount) + ', ' + BD.FROM[d.source]);
      });
    },
    fin_remove_income: p => commit(async t => { const x = need(await t.get('income', p.p_id)); t.remove('income', x.id); t.log([], 'Money collected removed: ' + BD.money(x.amount) + ', ' + BD.FROM[x.source] + ', ' + x.received_on); }),
  };

  // ---------- photos: small enough to live in the database, so no paid storage is needed ----------
  const seen = new Map();
  const picture = (c, path) => { const k = c + '/' + path; if (!seen.has(k)) seen.set(k, ref(c, path).get().then(s => s.exists ? URL.createObjectURL(new Blob([s.data().bytes.toUint8Array()], { type: s.data().type || 'image/jpeg' })) : null).catch(() => { seen.delete(k); return null; })); return seen.get(k); };
  const bytes = async b => Bytes.fromUint8Array(new Uint8Array(await b.arrayBuffer()));

  const known = new Promise(ok => { const off = auth.onAuthStateChanged(u => { off(); ok(u); }); });
  return {
    org: cfg.org,
    // Offered in a phone browser only, not inside the installed app
    apk: /Android/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches && !document.referrer.startsWith('android-app://') ? cfg.apk : '',
    async session() {
      await known; const u = auth.currentUser; if (!u) return null; const here = { source: 'server' };
      const [staff, p] = await Promise.all([db.doc('meta/finance').get(here).then(() => true, e => { if (e.code === 'permission-denied') return false; throw said(e); }), ref('members', u.uid).get(here)]);
      return { id: u.uid, email: u.email, name: u.displayName || '', staff, staff_name: u.displayName || u.email, profile: p.exists ? { id: u.uid, ...plain(p.data()) } : null };
    },
    async signIn() {
      const google = new firebase.auth.GoogleAuthProvider(); google.setCustomParameters({ prompt: 'select_account' });
      try { await auth.signInWithPopup(google); } catch (e) {
        if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(e.code)) stop('Sign-in was closed before it finished. Try again.');
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) return auth.signInWithRedirect(google);
        throw said(e);
      }
    },
    async signOut() { for (const b of Object.values(live)) b.off?.(); live = {}; for (const u of seen.values()) u.then(x => x && URL.revokeObjectURL(x)); seen.clear(); await auth.signOut(); },
    watch: fn => { watching = fn; },
    rpc: (name, args) => Promise.resolve().then(() => steps[name](args)),
    async myBills(uid) { await listen('bills', db.collection('bills').where('member_id', '==', uid)); return rows('bills').sort(newest); },
    async everything() {
      await Promise.all(['bills', 'vouchers', 'members', 'income', 'notes'].map(c => listen(c, db.collection(c))));
      const on = {}; for (const v of rows('vouchers')) for (const id of v.bill_ids) on[id] = v.id; const notes = live.notes.rows;
      return { bills: rows('bills').sort(newest).map(b => ({ ...b, private: { note: notes.get(b.id)?.note || null, voucher_id: on[b.id] || null } })), vouchers: rows('vouchers').sort(newest), members: rows('members').sort(newest), income: rows('income').sort((a, b) => b.received_on.localeCompare(a.received_on)) };
    },
    async history(id) {
      const s = await db.collection('history').where('bill_ids', 'array-contains', id).get(), b = live.bills?.rows.get(id);
      const list = s.docs.map(d => plain(d.data())).sort((x, y) => x.at.localeCompare(y.at));
      return b?.member_id && list[0]?.what !== 'Added by finance' ? [{ at: b.created_at, what: 'Reported in the app', who: b.person_name }, ...list] : list;
    },
    async upload(billId, blob) {
      const pdf = blob.type === 'application/pdf', name = billId + '_' + Math.random().toString(36).slice(2, 10) + (pdf ? '.pdf' : '.jpg'), set = db.batch();
      set.set(ref('photos', name), { bytes: await bytes(blob), type: pdf ? 'application/pdf' : 'image/jpeg', at: stamp() });
      if (!pdf) set.set(ref('thumbs', name), { bytes: await bytes(await BD.shrink(blob, 120)) });
      try { await set.commit(); } catch (e) { throw said(e); } return name;
    },
    photo: p => picture('photos', p), thumb: p => picture('thumbs', p),
    photos: async ps => Object.fromEntries(await Promise.all(ps.map(async p => [p, await picture('photos', p)]))),
  };
};
