// Every total in the app comes from here. Nothing is stored twice: a week, month or
// year is always added up from the dated entries, so a late correction shows everywhere.
//  "spent"  = what members reported, by the day they spent it (rejected ones left out)
//  "collected", "paid out" and "claims received" = the money with finance, by the day it moved
//  with finance now = collected + claims received - paid out
BD.figures = (() => {
  const { sum, CATS, KINDS, FROM } = BD, p2 = n => String(n).padStart(2, '0');
  const at = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const say = (d, o) => d.toLocaleDateString('en-IN', o);
  const amt = b => +(b.approved_amount ?? b.amount);
  const live = b => b.status !== 'rejected';

  // The week (Monday to Sunday), month, or financial year (April to March) that is n steps from a date
  function period(kind, date, n = 0) {
    const d = at(date); let a, b, label, short;
    if (kind === 'week') {
      a = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7 + 7 * n); b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
      label = say(a, a.getMonth() === b.getMonth() ? { day: 'numeric' } : { day: 'numeric', month: 'short' }) + ' to ' + say(b, { day: 'numeric', month: 'short', year: 'numeric' });
      short = say(a, { day: 'numeric', month: 'short' });
    } else if (kind === 'month') {
      a = new Date(d.getFullYear(), d.getMonth() + n, 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 0);
      label = say(a, { month: 'long', year: 'numeric' }); short = say(a, { month: 'short' });
    } else {
      const y = d.getFullYear() - (d.getMonth() < 3 ? 1 : 0) + n; a = new Date(y, 3, 1); b = new Date(y + 1, 2, 31);
      label = 'April ' + y + ' to March ' + (y + 1); short = y + '-' + p2((y + 1) % 100);
    }
    return { from: iso(a), to: iso(b), label, short };
  }
  const inside = (d, p) => !!d && d >= p.from && d <= p.to;
  const split = r => ({ n: r.length, spent: sum(r, amt), paid: sum(r.filter(b => b.status === 'paid'), amt), left: sum(r.filter(b => b.status !== 'paid'), amt) });

  // Where all the money stands today
  function now(bills, vouchers, income) {
    const f = s => bills.filter(b => s.includes(b.status)), pay = sum(f(['verified']), amt), waiting = sum(f(['new', 'fix']), amt), out = sum(f(['paid']), amt), back = sum(vouchers, v => v.received_amount), got = sum(income, x => x.amount);
    return { got, have: sum([got, back, -out], x => x), pay, waiting, keep: sum([pay, waiting], x => x), out, back, due: sum([out, -back], x => x) };
  }

  // One entry per person: app members by account, everyone else by name
  const key = b => b.member_id || 'n:' + b.person_name.trim().toLowerCase();
  function people(bills, members = []) {
    const m = new Map(members.map(x => [x.id, { key: x.id, name: x.full_name, member: x, bills: [] }]));
    for (const b of bills.filter(live)) { const k = key(b); if (!m.has(k)) m.set(k, { key: k, name: b.person_name, member: null, bills: [] }); m.get(k).bills.push(b); }
    return [...m.values()].map(x => ({ ...x, ...split(x.bills), pay: sum(x.bills.filter(b => b.status === 'verified'), amt) }));
  }

  // Money that moved on days passing the test
  const flow = (bills, vouchers, income, ok) => { const got = sum(income.filter(x => ok(x.received_on)), x => x.amount), back = sum(vouchers.filter(v => v.received_on && ok(v.received_on)), v => v.received_amount), out = sum(bills.filter(b => b.status === 'paid' && ok(b.paid_on)), amt);
    return { got, back, out, net: sum([got, back, -out], x => x) }; };
  function sources(rows) {
    return Object.keys(FROM).map(k => { const r = rows.filter(x => x.source === k), by = new Map(); if (k !== 'gifts') for (const x of r) { const n = (x.label || '').trim(), i = n.toLowerCase(); by.set(i, { name: by.get(i)?.name || n, total: sum([by.get(i)?.total || 0, x.amount], y => y) }); }
      return { key: k, name: FROM[k], n: r.length, total: sum(r, x => x.amount), parts: [...by.values()].sort((a, b) => b.total - a.total) }; });
  }

  function report(bills, vouchers, members, income, p) {
    const rows = bills.filter(b => live(b) && inside(b.bill_date, p)).sort((a, b) => a.bill_date.localeCompare(b.bill_date));
    return {
      ...p, rows, ...split(rows),
      types: Object.keys(CATS).map(c => { const r = rows.filter(b => b.category === c); return { key: c, name: CATS[c], ...split(r), kinds: c === 'travel' ? Object.keys(KINDS).map(k => ({ name: KINDS[k], ...split(r.filter(b => b.travel_kind === k)) })).filter(k => k.n) : [] }; }),
      people: people(rows, members).filter(x => x.n).sort((a, b) => b.spent - a.spent),
      ...flow(bills, vouchers, income, d => inside(d, p)), start: flow(bills, vouchers, income, d => d < p.from).net, end: flow(bills, vouchers, income, d => d <= p.to).net,
      income: income.filter(x => inside(x.received_on, p)).sort((a, b) => a.received_on.localeCompare(b.received_on)), sources: sources(income.filter(x => inside(x.received_on, p))),
    };
  }
  const spentIn = (bills, p) => sum(bills.filter(b => live(b) && inside(b.bill_date, p)), amt);

  return { period, now, people, report, sources, spentIn, key, amt, live, days: s => Math.round((at(BD.today()) - at(s)) / 864e5) };
})();
