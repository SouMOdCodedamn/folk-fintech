// Sample data for the preview. Follows the same steps as web/assets/live.js, in memory only.
BD.demoStore = saved => {
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const receipt = (shop, no, date, lines, total) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" font-family="sans-serif" fill="#222"><rect width="420" height="560" fill="#fdfdf8"/><text x="210" y="62" font-size="28" font-weight="700" text-anchor="middle">${shop}</text><text x="30" y="112" font-size="18">Bill no. ${no}</text><text x="390" y="112" font-size="18" text-anchor="end">${date}</text><path d="M30 132H390M30 440H390" stroke="#222" stroke-dasharray="5 5"/>${lines.map(([a, b], i) => `<text x="30" y="${172 + i * 38}" font-size="20">${a}</text><text x="390" y="${172 + i * 38}" font-size="20" text-anchor="end">${b}</text>`).join('')}<text x="30" y="485" font-size="27" font-weight="700">Total</text><text x="390" y="485" font-size="27" font-weight="700" text-anchor="end">Rs ${total}</text></svg>`);
  if (saved?.income) return saved;
  const s = { members: [], bills: [], vouchers: [], income: [], history: [], photos: {}, me: 'm1' };
  s.members = [['m1', 'Meera Shah', '90000 55501', 'meera@samplebank', 'approved'], ['m2', 'Ravi Patel', '90000 55502', 'ravi@samplebank', 'approved'], ['m3', 'Arjun Das', '90000 55503', null, 'approved'], ['m4', 'Nikhil Joshi', '90000 55504', 'nikhil@samplebank', 'pending']]
    .map(([id, full_name, phone, upi_id, status]) => ({ id, full_name, phone, upi_id, status, email: full_name.split(' ')[0].toLowerCase() + '@example.com' }));
  const add = (id, m, category, travel_kind, purpose, shop, bill_no, days, amount, bill_via, more = {}, priv = {}) => {
    const p = 'demo/' + id, who = s.members.find(x => x.id === m); if (bill_via === 'whatsapp') s.photos[p] = receipt(shop, bill_no, BD.day(ago(days)), [[purpose, amount]], amount);
    s.bills.unshift({ id, member_id: who ? m : null, person_name: who?.full_name || m, category, travel_kind, ...(k => ({ travel_from: k?.[0] || null, travel_to: k?.[1] || null, round_trip: !!k?.[2] }))({ petrol: ['Centre', 'Wholesale market', true], bus: ['City', 'Centre'], vehicle: ['Railway station', 'Centre'] }[travel_kind]), shop: bill_via ? shop : null, bill_no: bill_via ? bill_no : null, bill_date: ago(days), amount, purpose, give_by: bill_via || 'whatsapp', bill_via: bill_via || null, bill_got_on: bill_via ? ago(Math.max(0, days - 1)) : null, photo_path: bill_via === 'whatsapp' ? p : null, status: 'new', message: null, approved_amount: null, paid_on: null, paid_method: null, paid_ref: null, ...more, private: { note: null, voucher_id: null, ...priv } });
    s.history.push({ bill_id: id, who: who?.full_name || 'You', what: 'Reported in the app', at: new Date(Date.now() - days * 864e5).toISOString() });
  };
  const paid = (a, d, ref) => ({ status: 'paid', approved_amount: a, paid_on: ago(d), paid_method: ref ? 'upi' : 'cash', paid_ref: ref || null });
  // eight months of settled bills, so the reports have something to show
  const kinds = [['grocery', null, 'Rice and dal', 'Patel Kirana'], ['travel', 'petrol', 'Petrol for pickup', 'Highway Fuels'], ['grocery', null, 'Vegetables', 'City Vegetables'], ['maintenance', null, 'Tap repair', 'Shree Electricals'], ['travel', 'bus', 'Bus tickets', 'State Bus'], ['grocery', null, 'Milk and curd', 'Fresh Dairy'], ['travel', 'vehicle', 'Tempo hire', 'Om Transport'], ['maintenance', null, 'Paint and brush', 'Ganesh Hardware']];
  const who = ['m1', 'm2', 'm3', 'Kitchen team'];
  for (let d = 246, i = 0; d >= 36; d -= 6, i++) {
    const [c, k, what, shop] = kinds[(i * 5) % 8], a = 180 + (i * 377 % 173) * 10, slot = Math.floor((d - 36) / 30), vid = 'h' + slot + c;
    add('o' + i, who[(i * 3) % 4], c, k, what, shop, String(500 + i * 7), d, a, i % 3 ? 'whatsapp' : 'hand', paid(a, d - 2, i % 4 ? 'UPI 55' + (50000 + i * 91) : ''), { voucher_id: vid });
    const v = s.vouchers.find(x => x.id === vid), made = 36 + slot * 30 - 4;
    if (v) v.total += a; else s.vouchers.unshift({ id: vid, category: c, voucher_date: ago(made), total: a, status: 'received', claimed_on: ago(made - 1), received_on: ago(made - 5) });
  }
  s.vouchers.sort((x, y) => x.voucher_date.localeCompare(y.voucher_date)); const done = [];
  for (const v of s.vouchers) { v.voucher_no = BD.nextNo(done, v.voucher_date); v.received_amount = v.total; done.push(v); } s.vouchers.reverse();
  [[238, 'gifts', 1450, 'Books and beads'], [205, 'gifts', 980, 'Books'], [190, 'trip', 4200, 'Weekend trip'], [172, 'gifts', 1120, 'Kurtas'], [141, 'event', 3600, 'Annual festival'], [139, 'event', 1500, 'Annual festival', 'A family'], [118, 'gifts', 760, 'Beads'], [96, 'trip', 5100, 'Hill trip'], [74, 'gifts', 1340, 'Books'], [52, 'event', 2100, 'Music evening'], [33, 'gifts', 890, 'Calendars'],
   [21, 'trip', 3800, 'Winter trip'], [12, 'gifts', 1260, 'Books and calendars'], [6, 'event', 2500, 'Youth evening', 'A well-wisher'], [2, 'gifts', 540, 'Beads']]
    .forEach(([d, source, amount, label, giver], i) => s.income.unshift({ id: 'g' + i, source, amount, label, giver: giver || null, received_on: ago(d), method: i % 2 ? 'cash' : 'upi', ref: i % 2 ? null : 'UPI 66' + (40000 + i * 73), added_by: 'You' }));
  // this month, at every step
  add('b1', 'm1', 'grocery', null, 'Rice, dal and oil', 'Patel Kirana', '418', 25, 1840, 'whatsapp', paid(1840, 24, 'UPI 5550181'), { voucher_id: 'v1' });
  add('b2', 'Kitchen team', 'grocery', null, 'Vegetables', 'City Vegetables', '77', 24, 640, 'hand', paid(640, 23), { voucher_id: 'v1' });
  add('b3', 'm2', 'maintenance', null, 'Switch board and wire', 'Shree Electricals', 'E-209', 14, 1250, 'hand', paid(1250, 12, 'UPI 5550244'), { voucher_id: 'v2' });
  add('b4', 'm2', 'travel', 'petrol', 'Petrol for pickup', 'Highway Fuels', '9931', 8, 500, 'whatsapp', paid(500, 6, 'UPI 5550302'));
  add('b5', 'm3', 'travel', 'bus', '2 bus tickets', 'State Bus', 'T-5521', 7, 210, 'hand', paid(210, 6));
  add('b6', 'm1', 'grocery', null, 'Milk and curd', 'Fresh Dairy', '1102', 5, 560, 'whatsapp', { status: 'verified', approved_amount: 560 });
  add('b7', 'm1', 'travel', 'vehicle', 'Auto from station', '', '', 4, 180, null, { status: 'fix', message: 'Which day was this? Please correct the date.' });
  add('b8', 'm3', 'maintenance', null, 'Paint and brush', 'Ganesh Hardware', '3340', 3, 975, 'whatsapp');
  add('b9', 'm2', 'grocery', null, 'Atta, sugar and ghee', 'Patel Kirana', '463', 2, 1320, null, { give_by: 'hand' });
  add('b10', 'm3', 'grocery', null, 'Atta, sugar, ghee', 'Patel Kirana', '463', 2, 1320, null);
  s.vouchers.unshift({ id: 'v1', voucher_no: BD.nextNo(s.vouchers, ago(22)), category: 'grocery', voucher_date: ago(22), total: 2480, status: 'claimed', claimed_on: ago(20) });
  s.vouchers.unshift({ id: 'v2', voucher_no: BD.nextNo(s.vouchers, ago(11)), category: 'maintenance', voucher_date: ago(11), total: 1250, status: 'made' });
  return s;
};
BD.demo = (s, side) => {
  const bill = id => s.bills.find(b => b.id === id), clone = x => JSON.parse(JSON.stringify(x)), stop = m => { throw new Error(m); };
  const log = (id, what) => s.history.push({ bill_id: id, who: side === 'finance' ? 'You' : s.members.find(m => m.id === s.me).full_name, what, at: new Date().toISOString() });
  const base = p => ({ category: p.p_category, travel_kind: p.p_kind || null, bill_date: p.p_date, amount: p.p_amount, purpose: p.p_purpose, travel_from: p.p_from || null, travel_to: p.p_to || null, round_trip: !!p.p_round });
  const blank = { status: 'new', message: null, approved_amount: null, paid_on: null, paid_method: null, paid_ref: null, shop: null, bill_no: null, photo_path: null, bill_via: null, bill_got_on: null, give_by: null };
  const fn = {
    save_profile: p => Object.assign(s.members.find(m => m.id === s.me), { full_name: p.p_name, phone: p.p_phone, upi_id: p.p_upi || null }),
    send_report(p) { const b = bill(p.p_id); if (b) Object.assign(b, base(p), { give_by: p.p_give_by, status: 'new' }); else s.bills.unshift({ id: p.p_id, member_id: s.me, person_name: s.members.find(m => m.id === s.me).full_name, ...blank, ...base(p), give_by: p.p_give_by, private: { note: null, voucher_id: null } }); log(p.p_id, b ? 'Changed and sent again' : 'Reported in the app'); },
    withdraw_report(p) { s.bills = s.bills.filter(b => b.id !== p.p_id); },
    fin_save_bill(p) { const b = bill(p.p_id), all = { ...base(p), member_id: p.p_member, person_name: p.p_person, shop: p.p_shop || null, bill_no: p.p_bill_no || null, photo_path: p.p_photo, bill_via: p.p_via, bill_got_on: p.p_via ? b?.bill_got_on || BD.today() : null }; if (b) { if (['verified', 'paid'].includes(b.status) && (b.amount !== p.p_amount || !p.p_via)) stop('Move the bill back a step before changing its amount or removing the bill.'); Object.assign(b, all); b.private.note = p.p_note; } else s.bills.unshift({ id: p.p_id, ...blank, ...all, private: { note: p.p_note, voucher_id: null } }); log(p.p_id, b ? 'Details changed' : 'Added by finance'); },
    fin_got_bill(p) { const b = bill(p.p_id); Object.assign(b, { bill_via: p.p_via, bill_got_on: BD.today(), photo_path: p.p_photo || b.photo_path, shop: p.p_shop || b.shop, bill_no: p.p_bill_no || b.bill_no, status: 'new' }); log(b.id, p.p_via === 'hand' ? 'Bill received by hand' : 'Bill received on WhatsApp'); },
    fin_check(p) { const b = bill(p.p_id); if (p.p_to !== 'verified' && !p.p_message) stop('Write a reason for the member.'); if (p.p_to === 'verified' && !b.bill_via) stop('Collect the bill before approving it.'); Object.assign(b, { status: p.p_to, approved_amount: p.p_to === 'verified' ? p.p_amount : null, message: p.p_message || null }); log(b.id, { verified: 'Verified', fix: 'Sent back to fix', rejected: 'Rejected' }[p.p_to]); },
    fin_pay(p) { for (const id of p.p_ids) { Object.assign(bill(id), { status: 'paid', paid_method: p.p_method, paid_on: p.p_date, paid_ref: p.p_ref || null }); log(id, 'Paid back'); } },
    fin_step_back(p) { const b = bill(p.p_id); Object.assign(b, b.status === 'paid' ? { status: 'verified', paid_on: null, paid_method: null, paid_ref: null } : { status: 'new', approved_amount: null, message: null }); log(b.id, 'Moved back a step'); },
    fin_make_voucher(p) { if (s.vouchers.some(v => v.voucher_no === p.p_no)) stop('Voucher number ' + p.p_no + ' is already used.'); const id = crypto.randomUUID(); s.vouchers.unshift({ id, voucher_no: p.p_no, category: p.p_category, voucher_date: p.p_date, total: BD.sum(p.p_ids, i => bill(i).approved_amount), status: 'made' }); for (const i of p.p_ids) { bill(i).private.voucher_id = id; log(i, 'Put on voucher ' + p.p_no); } return id; },
    fin_voucher_step(p) { const v = s.vouchers.find(x => x.id === p.p_id); if (p.p_to === 'received') Object.assign(v, { status: 'received', received_on: p.p_date, received_amount: p.p_amount, received_ref: p.p_ref }); else if (p.p_to === 'claimed') Object.assign(v, { status: 'claimed', claimed_on: p.p_date || v.claimed_on, received_on: null, received_amount: null, received_ref: null }); else Object.assign(v, { status: 'made', claimed_on: null }); },
    fin_cancel_voucher(p) { s.vouchers = s.vouchers.filter(v => v.id !== p.p_id); s.bills.forEach(b => { if (b.private.voucher_id === p.p_id) b.private.voucher_id = null; }); },
    fin_save_income(p) { const x = s.income.find(y => y.id === p.p_id), v = { source: p.p_source, amount: p.p_amount, received_on: p.p_date, method: p.p_method, label: p.p_label || null, giver: p.p_giver || null, ref: p.p_ref || null }; x ? Object.assign(x, v) : s.income.unshift({ id: p.p_id, ...v, added_by: 'You' }); },
    fin_remove_income(p) { s.income = s.income.filter(x => x.id !== p.p_id); },
    fin_member(p) { s.members.find(m => m.id === p.p_id).status = p.p_status; },
  };
  const photos = async ps => Object.fromEntries(ps.map(p => [p, s.photos[p]]));
  return {
    demo: true, org: '', photos, photo: async p => s.photos[p],
    session: async () => side === 'finance' ? { id: 'f', email: 'you@example.com', name: 'You (finance)', staff: true, staff_name: 'You' } : { id: s.me, email: 'meera@example.com', name: '', staff: false, profile: clone(s.members.find(m => m.id === s.me)) },
    signIn: async () => {}, signOut: async () => stop('Sign-in is switched off in this preview.'),
    rpc: async (n, a) => clone(fn[n](a) ?? null),
    myBills: async () => clone(s.bills.filter(b => b.member_id === s.me).map(({ private: _, ...b }) => b)),
    everything: async () => clone({ bills: s.bills, vouchers: s.vouchers, members: s.members, income: s.income }),
    history: async id => clone(s.history.filter(h => h.bill_id === id)),
    upload: async (f, blob) => { const p = f + '/' + crypto.randomUUID() + (blob.type === 'application/pdf' ? '.pdf' : '.jpg'); s.photos[p] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }); return p; },
  };
};
