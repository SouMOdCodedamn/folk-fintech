// Finance side: collect the bill, approve, pay back, voucher, claim, receive. Plus people and reports.
BD.finance = async (root, api, opt = {}) => {
  const { html, money, sum, day, today, catName, trip, plural, sheet, run, val, toast, CATS, KINDS, METHODS, VIA, FROM, figures: F } = BD, amt = F.amt;
  const STEPS = [['collect', 'Collect'], ['pay', 'Pay'], ['voucher', 'Voucher'], ['claim', 'Claim'], ['receive', 'Receive']];
  const TABS = [['work', 'To do'], ['income', 'Money in'], ['reports', 'Reports'], ['bills', 'Bills'], ['people', 'People']];
  const STATUS = { wait: 'Waiting for bill', new: 'To check', fix: 'With member', rejected: 'Rejected', verified: 'To pay', paid: 'Paid' };
  const VSTATUS = { made: 'Not claimed yet', claimed: 'Claimed', received: 'Money received' };
  const SPAN = { week: ['Week', 8, 'Last week'], month: ['Month', 12, 'Last month'], year: ['Year', 5, 'Last year'] };
  const st = { tab: 'work', step: 'collect', cat: '', q: '', show: 60, off: new Set(), shut: new Set(), from: '', kind: 'month', back: 0 };
  let me, bills = [], vouchers = [], members = [], income = [];

  const stage = b => b.status === 'new' && !b.bill_via ? 'wait' : b.status;
  const via = b => b.bill_via === 'hand' ? 'by hand' : 'on WhatsApp';
  const lane = {
    collect: () => bills.filter(b => b.status === 'new'), pay: () => bills.filter(b => b.status === 'verified'),
    voucher: () => bills.filter(b => b.status === 'paid' && !b.private.voucher_id),
    claim: () => vouchers.filter(v => v.status === 'made'), receive: () => vouchers.filter(v => v.status === 'claimed'),
  };
  const on = v => bills.filter(b => b.private.voucher_id === v.id).sort((a, b) => a.bill_date.localeCompare(b.bill_date));
  const get = id => bills.find(b => b.id === id);
  const gate = (title, text, extra) => { root.innerHTML = html`<div class="gate"><div><h1>${title}</h1><p>${text}</p>${extra}<p class="err"></p></div></div>`; };

  async function start() {
    me = await api.session();
    if (!me) return gate('Folk Fintech', 'Finance side, for the finance team only.', html`<button class="btn go" data-in>Sign in with Google</button>`);
    if (!me.staff) return gate('Not a finance account', 'You are signed in as ' + me.email + ', which is not on the finance team.', html`${opt.toMember ? html`<button class="btn go" data-mine>Go to the member side</button>` : ''}<button class="btn plain" data-out>Use another account</button>`);
    await load();
    if (opt.sharedFile) { const f = opt.sharedFile; opt.sharedFile = null; opt.sharedTaken?.(); arrived(f); }
  }
  async function load() { ({ bills, vouchers, members, income } = await api.everything()); draw(); }

  // ---------- frame ----------
  function draw() {
    const m = F.now(bills, vouchers, income), waiting = members.filter(x => x.status === 'pending').length, home = st.tab === 'work';
    root.innerHTML = html`<header class="cover"><div class="wrap"><div class="top"><b>Folk Fintech</b><span class="right"></span>${opt.toMember ? html`<button class="btn small ghost" data-mine>My spending</button>` : ''}<button class="btn small ghost" data-out>Sign out</button></div>
      ${home ? html`<h1 class="num">${money(Math.abs(m.have))}</h1><p>${m.have < 0 ? 'of your own money is in use right now.' : 'should be with you now.'} Members need ${money(m.keep)}: ${money(m.pay)} to pay now, ${money(m.waiting)} reported and not approved yet.</p>
        <dl class="sum3"><div><dt>Collected</dt><dd class="num">${money(m.got)}</dd></div><div><dt>Claims received</dt><dd class="num">${money(m.back)}</dd></div><div><dt>Paid to members</dt><dd class="num">${money(m.out)}</dd></div><div><dt>Claims to come</dt><dd class="num">${money(m.due)}</dd></div></dl>` : ''}<div class="thread"></div><div class="pad"></div></div></header>
      <nav class="tabs" aria-label="Sections"><div class="wrap">${TABS.map(([k, t]) =>
        html`<button data-tab="${k}" ${st.tab === k || (k === 'bills' && st.tab === 'vouchers') ? 'aria-current=page' : ''}>${t}${k === 'people' && waiting ? html`<span class="dot">${waiting}</span>` : ''}</button>`)}</div></nav>
      <main class="wrap">${{ work, income: moneyIn, reports, bills: allBills, vouchers: allVouchers, people }[st.tab]()}</main>
      ${['work', 'bills'].includes(st.tab) ? html`<div class="fabs"><button class="btn fab" data-ownbill>Add my bill</button><button class="btn go fab" data-add>A bill came in</button></div>` : st.tab === 'income' ? html`<button class="btn go fab" data-gain>Add money</button>` : ''}`;
    BD.fillThumbs(root, api);
  }
  const cats = () => html`<div class="chips" role="group" aria-label="Type">${[['', 'All'], ...Object.entries(CATS)].map(([k, t]) => html`<button data-cat="${k}" aria-pressed="${st.cat === k}">${t}</button>`)}</div>`;
  const empty = (t, s) => html`<p class="empty"><b>${t}</b>${s}</p>`;
  const ago = b => { const n = F.days(b.bill_date); return n < 1 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; };

  const billRow = (b, side) => {
    const wait = stage(b) === 'wait', dup = ['new', 'fix', 'verified'].includes(b.status) && BD.twins(b, bills).length;
    return html`<li class="item">${side || ''}<button class="open" data-bill="${b.id}">${wait ? '' : BD.thumb(b.photo_path)}<span class="t"><b>${b.person_name}</b><span>${b.purpose || b.shop || 'No details'}</span><span>${catName(b)}, ${wait ? 'spent ' + ago(b) : day(b.bill_date)}</span>${trip(b) ? html`<span>${trip(b)}</span>` : ''}
      ${wait && b.give_by ? html`<span>${b.give_by === 'hand' ? 'Will give the bill by hand' : 'Will send the bill on WhatsApp'}</span>` : ''}${dup ? html`<span class="flag">Looks like a repeat</span>` : ''}</span><span class="amt">${money(amt(b))}</span></button></li>`;
  };
  const vRow = v => html`<li class="item"><button class="open" data-voucher="${v.id}"><span class="t"><b>${v.voucher_no}</b><span>${CATS[v.category]}, ${plural(on(v).length, 'bill')}, ${day(v.voucher_date)}</span><span class="tag ${v.status}" style="margin-top:4px">${VSTATUS[v.status]}</span></span><span class="amt">${money(v.total)}</span></button></li>`;

  // ---------- to do ----------
  function work() {
    const rows = lane[st.step]().filter(x => !st.cat || x.category === st.cat), total = sum(rows, x => x.total ?? amt(x));
    const title = { collect: 'Reported by members', pay: 'Members to pay back', voucher: 'Paid bills with no voucher', claim: 'Vouchers to hand in', receive: 'Waiting for the money' }[st.step];
    let list;
    if (st.step === 'collect') {
      const got = rows.filter(b => b.bill_via).reverse(), wait = rows.filter(b => !b.bill_via).sort((a, b) => a.bill_date.localeCompare(b.bill_date)), back = bills.filter(b => b.status === 'fix' && (!st.cat || b.category === st.cat));
      const part = (t, r) => r.length ? html`<div class="head"><h3>${t}</h3><span class="right num">${money(sum(r, amt))}</span></div><ul class="list">${r.map(b => billRow(b))}</ul>` : '';
      list = got.length || wait.length || back.length ? html`${part('Bill received, check it', got)}${part('Waiting for the bill', wait)}${part('Sent back to the member', back)}` : empty('Nothing waiting', 'When a member reports spending, it lands here.');
    } else if (st.step === 'pay') {
      const by = F.people(rows, members).filter(p => p.n);
      list = by.length ? by.map(p => { const upi = p.member?.upi_id; return html`<section class="group"><div class="row"><div><h3>${p.name}</h3><p class="soft">${upi || 'No UPI ID, pay by cash'}</p></div><b class="amt right">${money(p.pay)}</b></div>
        <ul class="list">${p.bills.map(b => billRow(b))}</ul><div class="row wraps" style="padding-block:12px"><button class="btn go" data-pay="${p.bills.map(b => b.id).join(' ')}">Mark as paid</button>
        ${upi ? html`<button class="btn" data-copy="${upi}">Copy UPI ID</button>${api.demo ? '' : html`<a class="btn" href="upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(p.name)}&am=${p.pay.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill repayment')}">Open UPI app</a>`}` : ''}</div></section>`; }) : empty('Nobody to pay', 'Bills you approve wait here until you pay the member back.');
    } else if (st.step === 'voucher') {
      const any = Object.keys(CATS).map(c => [c, rows.filter(b => b.category === c)]).filter(([, r]) => r.length);
      list = any.length ? any.map(([c, r]) => { const sel = r.filter(b => !st.off.has(b.id)); return html`<section class="group"><div class="row"><h3>${CATS[c]}</h3><b class="amt right">${money(sum(sel, amt))}</b></div>
        <ul class="list">${r.map(b => billRow(b, html`<input type="checkbox" data-tick="${b.id}" aria-label="Put this bill on the voucher" ${st.off.has(b.id) ? '' : 'checked'}>`))}</ul>
        <div style="padding-block:12px"><button class="btn go" data-make="${c}" ${sel.length ? '' : 'disabled'}>Write ${CATS[c].toLowerCase()} voucher for ${plural(sel.length, 'bill')}</button></div></section>`; }) : empty('Every paid bill has a voucher', 'When you pay a member, the bill comes here next.');
    } else list = rows.length ? html`<ul class="list">${rows.map(vRow)}</ul>` : empty(st.step === 'claim' ? 'No vouchers to hand in' : 'No claims waiting', st.step === 'claim' ? 'Vouchers you save wait here until you claim them.' : 'Claimed vouchers wait here until the money reaches you.');
    return html`<div class="steps" role="group" aria-label="Steps">${STEPS.map(([k, t]) => { const n = lane[k]().length; return html`<button data-step="${k}" aria-pressed="${st.step === k}" class="${n ? '' : 'none'}"><b>${n}</b><span>${t}</span></button>`; })}</div>
      <div class="head"><h2>${title}</h2><b class="amt right">${rows.length ? money(total) : ''}</b></div>${cats()}${list}`;
  }

  // ---------- money collected ----------
  const gainName = x => x.label || FROM[x.source];
  const gainRow = x => html`<li class="item"><button class="open" data-gain="${x.id}"><span class="t"><b>${gainName(x)}</b><span>${x.label ? FROM[x.source] + ', ' : ''}${day(x.received_on)}, ${METHODS[x.method]}</span>${x.giver ? html`<span>From ${x.giver}</span>` : ''}</span><span class="amt">${money(x.amount)}</span></button></li>`;
  function moneyIn() {
    const r = income.filter(x => (!st.from || x.source === st.from) && hit(x.label, x.giver, x.amount, x.ref, FROM[x.source])).sort((a, b) => b.received_on.localeCompare(a.received_on));
    const months = Object.entries(r.slice(0, st.show).reduce((g, x) => { (g[x.received_on.slice(0, 7)] ||= []).push(x); return g; }, {}));
    return html`${search('Trip, event, name or amount')}<div class="chips" role="group" aria-label="Source">${[['', 'All'], ...Object.entries(FROM)].map(([k, t]) => html`<button data-from="${k}" aria-pressed="${st.from === k}">${t}</button>`)}</div>
      <div class="head"><h2>Money collected</h2><b class="amt right">${money(sum(r, x => x.amount))}</b></div>
      ${months.length ? months.map(([m, x]) => html`<h3 class="sub"><span>${F.period('month', m + '-01').label}</span><span class="num">${money(sum(r.filter(y => y.received_on.startsWith(m)), y => y.amount))}</span></h3><ul class="list" style="margin-top:6px">${x.map(gainRow)}</ul>`) : empty(st.q || st.from ? 'Nothing found' : 'Nothing collected yet', 'Add money from Matchless Gifts, trip donations and event donations here.')}${r.length > st.show ? more : ''}`;
  }
  function gain(x) {
    const id = x?.id || crypto.randomUUID(), names = k => [...new Set(income.filter(y => y.source === k && y.label).map(y => y.label))];
    sheet(x ? 'Money collected' : 'Add money collected', html`<form><fieldset><legend>Where from?</legend>${BD.pick('source', FROM, x?.source, true)}</fieldset>
      <label class="f"><span data-ask>Details</span><input name="label" id="mi-label" list="mi-names" maxlength="120" autocomplete="off" value="${x?.label ?? ''}"><datalist id="mi-names"></datalist></label>
      <div class="two"><label class="f"><span>Amount (₹)</span><input name="amount" id="mi-amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="9999999" required value="${x?.amount ?? ''}"></label><label class="f"><span>Received on</span><input name="date" id="mi-date" type="date" required max="${today()}" value="${x?.received_on ?? today()}"></label></div>
      <fieldset><legend>How it came</legend>${BD.pick('method', METHODS, x?.method || 'cash', true)}</fieldset>
      <div class="two"><label class="f"><span>Given by</span><input name="giver" id="mi-giver" maxlength="80" value="${x?.giver ?? ''}"></label><label class="f"><span>UPI or bank ref</span><input name="ref" id="mi-ref" maxlength="60" value="${x?.ref ?? ''}"></label></div>
      ${x ? html`<p class="soft">Added by ${x.added_by}</p>` : ''}<p class="err"></p><button class="btn go wide">${x ? 'Save changes' : 'Add money'}</button>${x ? html`<button class="btn bad" type="button" data-remove>Remove this entry</button>` : ''}</form>`, d => {
      const f = d.querySelector('form'), ask = () => { const k = f.source.value; d.querySelector('[data-ask]').textContent = { trip: 'Which trip?', event: 'Which event?', gifts: 'What was sold?' }[k] || 'Details'; f.label.required = k === 'trip' || k === 'event'; d.querySelector('#mi-names').innerHTML = html`${names(k).map(n => html`<option value="${n}"></option>`)}`; };
      ask(); f.addEventListener('change', e => e.target.name === 'source' && ask());
      f.addEventListener('submit', e => { e.preventDefault(); const v = val(f); act(d, 'fin_save_income', { p_id: id, p_source: v.source, p_amount: +v.amount, p_date: v.date, p_method: v.method, p_label: v.label, p_giver: v.giver, p_ref: v.ref }, x ? 'Saved' : money(v.amount) + ' added'); });
      d.querySelector('[data-remove]')?.addEventListener('click', e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to remove it'; return; } act(d, 'fin_remove_income', { p_id: x.id }, 'Entry removed'); });
    });
  }

  // ---------- reports ----------
  const current = () => F.report(bills, vouchers, members, income, F.period(st.kind, today(), -st.back));
  function reports() {
    const r = current(), [, n, lastName] = SPAN[st.kind], end = Math.max(0, st.back - n + 1);
    const cols = Array.from({ length: n }, (_, i) => { const back = end + n - 1 - i, p = F.period(st.kind, today(), -back); return { back, p, v: F.spentIn(bills, p) }; }), top = Math.max(1, ...cols.map(c => c.v));
    const prev = F.spentIn(bills, F.period(st.kind, today(), -st.back - 1)), bar = Math.max(1, ...r.types.map(t => t.spent));
    return html`<div class="seg" role="group" aria-label="Report length">${Object.entries(SPAN).map(([k, [t]]) => html`<button data-kind="${k}" aria-pressed="${st.kind === k}">${t}</button>`)}</div>
      <div class="when"><button class="btn small" data-go="1" aria-label="Earlier">&lsaquo;</button><h2>${r.label}</h2><button class="btn small" data-go="-1" aria-label="Later" ${st.back ? '' : 'disabled'}>&rsaquo;</button></div>
      <div class="big"><b class="num">${money(r.spent)}</b><p>spent by members${st.back ? '' : ' so far'}, ${plural(r.n, 'entry').replace('entrys', 'entries')}. ${st.back ? 'The ' + st.kind + ' before' : lastName}: ${money(prev)}</p></div>
      <div class="cols" role="group" aria-label="Spending over time. Tap a bar to open it">${cols.map(c => html`<button data-back="${c.back}" aria-pressed="${c.back === st.back}" title="${c.p.label}: ${money(c.v)}" aria-label="${c.p.label}, ${money(c.v)}"><span class="v num">${c.back === st.back ? money(Math.round(c.v)) : ''}</span><i style="height:${c.v ? Math.max(3, c.v / top * 110).toFixed(1) : 1}px"></i><span>${c.p.short}</span></button>`)}</div>
      <dl class="figs"><div><dt>Paid back</dt><dd class="num">${money(r.paid)}</dd></div><div><dt>Not paid yet</dt><dd class="num">${money(r.left)}</dd></div></dl>
      <div class="head"><h2>By type</h2></div><div class="bars">${r.types.map(t => html`<div><p><b>${t.name}</b><b class="num">${money(t.spent)}</b></p><i style="width:${(t.spent / bar * 100).toFixed(1)}%"></i>${t.kinds.length ? html`<p class="soft">${t.kinds.map(k => k.name + ' ' + money(k.spent)).join(', ')}</p>` : ''}</div>`)}</div>
      <div class="head"><h2>By person</h2></div>${r.people.length ? html`<table class="ppl"><thead><tr><th>Name</th><th>Spent</th><th>Paid</th><th>Left</th></tr></thead><tbody>${r.people.map(p => html`<tr><td><button data-person="${p.key}">${p.name}</button></td><td>${money(p.spent)}</td><td>${money(p.paid)}</td><td>${p.left ? html`<b>${money(p.left)}</b>` : '₹0'}</td></tr>`)}</tbody></table>` : html`<p class="soft">Nobody reported spending in this ${st.kind}.</p>`}
      <div class="head"><h2>Money collected</h2><b class="amt right">${money(r.got)}</b></div><div class="bars">${r.sources.map(s => html`<div><p><b>${s.name}</b><b class="num">${money(s.total)}</b></p><i style="width:${(s.total / Math.max(1, ...r.sources.map(x => x.total)) * 100).toFixed(1)}%"></i>${s.parts.length ? html`<p class="soft">${s.parts.map(k => k.name + ' ' + money(k.total)).join(', ')}</p>` : ''}</div>`)}</div>
      <div class="head"><h2>Money with you</h2></div><dl class="cash"><div><dt>At the start</dt><dd>${money(r.start)}</dd></div><div><dt>Collected</dt><dd>+ ${money(r.got)}</dd></div><div><dt>Claims received</dt><dd>+ ${money(r.back)}</dd></div><div><dt>Paid to members</dt><dd>&minus; ${money(r.out)}</dd></div><div><dt>${st.back ? 'At the end' : 'Now'}</dt><dd>${money(r.end)}</dd></div></dl>
      <p class="soft" style="margin-top:8px">Counted on the day the money moved, so payments can be for spending from an earlier ${st.kind}.</p>
      <div class="row wraps" style="margin-top:20px"><button class="btn go" data-share>Copy for WhatsApp</button><button class="btn" data-xl>Copy for Excel</button>${api.demo ? '' : html`<button class="btn" data-print>Print or save as PDF</button>`}</div>`;
  }
  const reportText = r => [r.label + ' report', '', 'Spent by members: ' + money(r.spent), ...r.types.filter(t => t.n).map(t => '- ' + t.name + ': ' + money(t.spent) + (t.kinds.length ? ' (' + t.kinds.map(k => k.name + ' ' + money(k.spent)).join(', ') + ')' : '')), '', 'Paid back: ' + money(r.paid), 'Not paid yet: ' + money(r.left), '', ...r.people.map(p => p.name + ': spent ' + money(p.spent) + (p.left ? ', left ' + money(p.left) : ', all paid')), '', 'Money collected: ' + money(r.got), ...r.sources.filter(s => s.n).map(s => '- ' + s.name + ': ' + money(s.total) + (s.parts.length ? ' (' + s.parts.map(k => k.name + ' ' + money(k.total)).join(', ') + ')' : '')), '', 'Money with finance', 'At the start: ' + money(r.start), 'Collected: +' + money(r.got), 'Claims received: +' + money(r.back), 'Paid to members: -' + money(r.out), (st.back ? 'At the end: ' : 'Now: ') + money(r.end)].join('\n');
  const reportPaper = r => html`<div class="paper">${api.org ? html`<div class="org">${api.org}</div>` : ''}<div class="kind">Spending report, ${r.label}</div><p>Spent <b>${money(r.spent)}</b>, paid back <b>${money(r.paid)}</b>, not paid yet <b>${money(r.left)}</b></p>
    <table><thead><tr><th>Type</th><th>Entries</th><th>Spent</th></tr></thead><tbody>${r.types.map(t => html`<tr><td>${t.name}${t.kinds.length ? ' (' + t.kinds.map(k => k.name + ' ' + money(k.spent)).join(', ') + ')' : ''}</td><td>${t.n}</td><td>${money(t.spent)}</td></tr>`)}</tbody></table>
    <table><thead><tr><th>Person</th><th>Spent</th><th>Paid</th><th>Left</th></tr></thead><tbody>${r.people.map(p => html`<tr><td>${p.name}</td><td>${money(p.spent)}</td><td>${money(p.paid)}</td><td>${money(p.left)}</td></tr>`)}</tbody></table>
    <table><thead><tr><th>Money with finance</th><th>Amount</th></tr></thead><tbody>${[['At the start', r.start], ...r.sources.map(s => [s.name, s.total]), ['Claims received', r.back], ['Paid to members', -r.out], [st.back ? 'At the end' : 'Now', r.end]].map(([a, b]) => html`<tr><td>${a}</td><td>${money(b)}</td></tr>`)}</tbody></table>
    <table><thead><tr><th>Date</th><th>Person</th><th>Details</th><th>Amount</th></tr></thead><tbody>${r.rows.map(b => html`<tr><td>${day(b.bill_date)}</td><td>${b.person_name}</td><td>${[catName(b), trip(b), b.purpose].filter(Boolean).join(', ')}</td><td>${money(amt(b))}</td></tr>`)}</tbody></table></div>`;

  // ---------- all bills, vouchers, people ----------
  const hit = (...f) => { const q = st.q.toLowerCase(); return !q || f.some(x => String(x ?? '').toLowerCase().includes(q)); };
  const search = ph => html`<div style="margin-top:16px"><input type="search" id="q" aria-label="Search" placeholder="${ph}" value="${st.q}"></div>`;
  const more = html`<p style="margin-top:14px"><button class="btn wide" data-more>Show more</button></p>`;
  const found = () => bills.filter(b => hit(b.person_name, b.shop, b.bill_no, b.amount, b.purpose, catName(b), trip(b)));
  // Travel, Maintenance, Grocery, each newest first; Travel is split again into petrol, vehicle and bus
  const grouped = r => Object.keys(CATS).map(c => { const all = r.filter(b => b.category === c).sort((x, y) => y.bill_date.localeCompare(x.bill_date));
    return { key: c, name: CATS[c], all, parts: c === 'travel' ? Object.keys(KINDS).map(k => ({ name: KINDS[k], all: all.filter(b => b.travel_kind === k) })).filter(p => p.all.length) : [{ all }] }; });
  const worth = r => sum(r.filter(F.live), amt);
  const tag = b => { const v = vouchers.find(x => x.id === b.private.voucher_id); return html`<span class="tag ${v ? v.status : stage(b)}" style="margin-top:4px">${v ? v.voucher_no + ': ' + VSTATUS[v.status].toLowerCase() : STATUS[stage(b)]}</span>`; };
  const doneRow = (b, who = true) => html`<li class="item"><button class="open" data-bill="${b.id}">${who ? BD.thumb(b.photo_path) : ''}<span class="t"><b>${who ? b.person_name : b.purpose || catName(b)}</b><span>${who && b.purpose ? b.purpose + ', ' : who ? '' : catName(b) + ', '}${day(b.bill_date)}</span>${tag(b)}</span><span class="amt">${money(amt(b))}</span></button></li>`;
  const filed = () => html`<div class="seg two2" role="group" aria-label="Show">${[['bills', 'Bills'], ['vouchers', 'Vouchers']].map(([k, t]) => html`<button data-tab="${k}" aria-pressed="${st.tab === k}">${t}</button>`)}</div>`;
  function allBills() {
    const r = found();
    return html`${filed()}${search('Name, purpose, shop or amount')}<div class="head"><h2>${plural(r.length, 'bill')}</h2><button class="btn small right" data-csv ${r.length ? '' : 'disabled'}>Copy for Excel</button></div>
      ${r.some(b => b.status === 'rejected') ? html`<p class="soft">Rejected bills are listed but not counted in the totals.</p>` : ''}
      ${st.q && !r.length ? empty('No bills found', 'Try another name, shop or amount.') : grouped(r).map(g => { const shut = st.shut.has(g.key);
        return html`<section class="cat"><button class="cathead" data-fold="${g.key}" aria-expanded="${!shut}"><span><b>${g.name}</b><span>${plural(g.all.length, 'bill')}</span></span><b class="amt">${money(worth(g.all))}</b></button>
          ${shut ? '' : g.all.length ? g.parts.map(p => html`${p.name ? html`<h3 class="sub"><span>${p.name}</span><span class="num">${money(worth(p.all))}</span></h3>` : ''}<ul class="list">${p.all.slice(0, st.show).map(b => doneRow(b))}</ul>${p.all.length > st.show ? more : ''}`) : html`<p class="soft" style="padding-block:14px">No ${g.name.toLowerCase()} bills${st.q ? ' match' : ' yet'}.</p>`}</section>`; })}`;
  }
  function allVouchers() {
    const r = vouchers.filter(v => (!st.cat || v.category === st.cat) && hit(v.voucher_no, v.total, ...on(v).map(b => b.person_name)));
    return html`${filed()}${search('Voucher number, name or amount')}${cats()}<div class="head"><h2>${plural(r.length, 'voucher')}</h2><b class="amt right">${money(sum(r, v => v.total))}</b></div>${r.length ? html`<ul class="list">${r.slice(0, st.show).map(vRow)}</ul>${r.length > st.show ? more : ''}` : empty('No vouchers found', 'Vouchers you save are kept here.')}`;
  }
  function people() {
    const all = F.people(bills, members), ask = all.filter(p => p.member?.status === 'pending'), rest = all.filter(p => p.member?.status !== 'pending' && hit(p.name, p.member?.phone)).sort((a, b) => b.pay - a.pay || b.left - a.left || a.name.localeCompare(b.name));
    return html`${ask.length ? html`<div class="head"><h2>Asking to join</h2></div><ul class="list">${ask.map(p => html`<li class="item"><span class="t"><b>${p.name}</b><span>${p.member.phone}</span><span>${p.member.email}</span></span><button class="btn go small" data-member="${p.key}" data-to="approved">Approve</button><button class="btn small bad" data-member="${p.key}" data-to="blocked">Refuse</button></li>`)}</ul>` : ''}
      ${search('Name or phone')}<div class="head"><h2>Who to pay, who is paid</h2></div>${rest.length ? html`<ul class="list">${rest.map(p => html`<li class="item"><button class="open" data-person="${p.key}"><span class="t"><b>${p.name}${p.member?.status === 'blocked' ? ' (blocked)' : ''}</b><span>Paid ${money(p.paid)} so far</span>${p.left - p.pay > 0.004 ? html`<span>${money(p.left - p.pay)} not approved yet</span>` : ''}</span><span class="right"><b class="amt">${p.pay ? money(p.pay) : ''}</b><br><span class="${p.pay ? '' : 'soft'}">${p.pay ? 'to pay now' : p.left ? 'waiting' : p.n ? 'all paid' : 'no bills'}</span></span></button></li>`)}</ul>` : empty('Nobody here yet', 'Share the member link. People who sign in wait here for your approval.')}`;
  }
  function person(k) {
    const p = F.people(bills, members).find(x => x.key === k), m = p.member, r = [...p.bills].sort((a, b) => b.bill_date.localeCompare(a.bill_date)), due = r.filter(b => b.status === 'verified');
    sheet(p.name, html`<dl class="figs three"><div><dt>To pay now</dt><dd class="num">${money(p.pay)}</dd></div><div><dt>Not approved</dt><dd class="num">${money(p.left - p.pay)}</dd></div><div><dt>Paid</dt><dd class="num">${money(p.paid)}</dd></div></dl>
      ${m ? html`<dl class="facts"><dt>Phone</dt><dd>${m.phone}</dd><dt>Email</dt><dd>${m.email}</dd><dt>UPI ID</dt><dd>${m.upi_id || 'Not given'}</dd></dl>` : html`<p class="soft">Not using the app. You add their bills yourself.</p>`}<p class="err"></p>
      <div class="row wraps">${due.length ? html`<button class="btn go" data-paydue>Mark ${money(p.pay)} as paid</button>` : ''}<button class="btn" data-state>Copy statement</button>${m ? html`<button class="btn ${m.status === 'approved' ? 'bad' : ''}" data-block>${m.status === 'approved' ? 'Block' : 'Allow'}</button>` : ''}</div>
      <div><h3>${r.length ? 'All spending' : 'No spending yet'}</h3><ul class="list">${r.map(b => doneRow(b, false))}</ul></div>`, d => {
      d.querySelector('[data-paydue]')?.addEventListener('click', () => { d.close(); pay(due.map(b => b.id)); });
      d.querySelector('[data-state]').addEventListener('click', () => copy([p.name + ', ' + day(today()), 'Paid: ' + money(p.paid), 'To pay now: ' + money(p.pay), 'Not approved yet: ' + money(p.left - p.pay), '', ...r.map(b => day(b.bill_date) + ' ' + (b.purpose || catName(b)) + (trip(b) ? ', ' + trip(b) : '') + ' ' + money(amt(b)) + ': ' + STATUS[stage(b)].toLowerCase())].join('\n'), 'Statement copied'));
      d.querySelector('[data-block]')?.addEventListener('click', () => act(d, 'fin_member', { p_id: m.id, p_status: m.status === 'approved' ? 'blocked' : 'approved' }, 'Saved'));
      d.addEventListener('click', e => { const t = e.target.closest('[data-bill]'); if (t) { d.close(); view(get(t.dataset.bill)); } });
    });
  }

  // ---------- a bill arrives ----------
  async function act(d, name, args, said) { return run(d, async () => { await api.rpc(name, args); d.close(); await load(); toast(said); }); }

  // Match the bill in hand (or the photo shared from WhatsApp) to what a member reported
  function arrived(file) {
    const r = bills.filter(b => ['new', 'fix'].includes(b.status) && !b.bill_via).sort((a, b) => (file ? (b.give_by === 'whatsapp') - (a.give_by === 'whatsapp') : 0) || a.person_name.localeCompare(b.person_name) || a.bill_date.localeCompare(b.bill_date));
    sheet('Whose bill is this?', html`${file ? html`<div class="photo" style="min-height:0"><p style="padding:10px">Photo from WhatsApp is ready to attach</p></div>` : ''}
      ${r.length > 6 ? html`<input type="search" id="find" aria-label="Find a report" placeholder="Name, purpose or amount">` : ''}
      ${r.length ? html`<ul class="list" style="margin:0">${r.map(b => html`<li class="item" data-text="${(b.person_name + ' ' + b.purpose + ' ' + b.amount).toLowerCase()}"><button class="open" data-pick="${b.id}"><span class="t"><b>${b.person_name}</b><span>${b.purpose || catName(b)}</span>${trip(b) ? html`<span>${trip(b)}</span>` : ''}<span>${catName(b)}, ${day(b.bill_date)}</span></span><span class="amt">${money(b.amount)}</span></button></li>`)}</ul>` : html`<p class="soft">No report is waiting for a bill.</p>`}
      <div class="row wraps"><button class="btn" data-new>Not reported in the app, add it</button><button class="btn" data-self>It is my own bill</button></div>`, d => {
      d.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.pick) { d.close(); view(get(t.dataset.pick), file); } else if ('new' in t.dataset || 'self' in t.dataset) { d.close(); edit(null, file, 'self' in t.dataset); } });
      d.querySelector('#find')?.addEventListener('input', e => { const q = e.target.value.toLowerCase(); d.querySelectorAll('[data-text]').forEach(li => li.hidden = !li.dataset.text.includes(q)); });
    });
  }

  function view(b, file) {
    const v = vouchers.find(x => x.id === b.private.voucher_id), m = members.find(x => x.id === b.member_id), dup = BD.twins(b, bills), open = ['new', 'fix'].includes(b.status), wait = open && !b.bill_via, tel = (m?.phone || '').replace(/\D/g, '');
    const what = (b.purpose || catName(b)) + ' (' + money(b.amount) + ')';
    const wa = m && m.id !== me.id && tel && !api.demo ? wait && b.status === 'new' ? 'Please send the bill for ' + what + '.' : { fix: 'Your report for ' + what + ' needs a fix: ' + b.message, rejected: 'Your report for ' + what + ' was not accepted: ' + b.message, paid: money(amt(b)) + ' for ' + (b.purpose || catName(b)) + ' has been paid back to you.' }[b.status] : '';
    const reply = html`<label class="f"><span>Message to the member</span><textarea name="message" id="ck-msg" maxlength="500"></textarea><small>Needed only if you send it back or reject it.</small></label>`;
    const no = html`<div class="two"><button class="btn" value="fix">Send back to fix</button><button class="btn bad" value="rejected">Reject</button></div>`;
    sheet(b.person_name + ', ' + money(b.amount), html`
      ${dup.length ? html`<div class="note hot"><b>This looks like a repeat.</b>${dup.map(o => html`<p>${o.person_name}, ${o.purpose || catName(o)}, ${day(o.bill_date)}, ${money(o.amount)} (${STATUS[stage(o)].toLowerCase()})</p>`)}</div>` : ''}
      ${wait ? '' : html`<div class="photo"></div>`}
      <dl class="facts"><dt>For</dt><dd>${b.purpose || 'Not given'}</dd><dt>Type</dt><dd>${catName(b)}</dd>${trip(b) ? html`<dt>Trip</dt><dd>${trip(b)}</dd>` : ''}<dt>Spent on</dt><dd>${day(b.bill_date)}</dd><dt>Status</dt><dd>${v ? 'On voucher ' + v.voucher_no : STATUS[stage(b)]}</dd>${b.bill_via ? html`<dt>Bill</dt><dd>Received ${via(b)}, ${day(b.bill_got_on)}</dd>` : ''}${b.shop ? html`<dt>Shop</dt><dd>${b.shop}</dd>` : ''}${b.bill_no ? html`<dt>Bill no.</dt><dd>${b.bill_no}</dd>` : ''}
      ${b.approved_amount != null ? html`<dt>Approved</dt><dd>${money(b.approved_amount)}</dd>` : ''}${b.message ? html`<dt>Told member</dt><dd>${b.message}</dd>` : ''}${b.status === 'paid' ? html`<dt>Paid</dt><dd>${day(b.paid_on)} by ${METHODS[b.paid_method]}${b.paid_ref ? ', ref ' + b.paid_ref : ''}</dd>` : ''}${b.private.note ? html`<dt>Your note</dt><dd>${b.private.note}</dd>` : ''}</dl>
      ${wait ? html`<form class="note" data-form="got"><h3>Got the bill?</h3><fieldset><legend>How it came</legend>${BD.pick('via', VIA, file ? 'whatsapp' : b.give_by || 'whatsapp', true)}</fieldset>${BD.photoField(!!file)}
          <div class="two"><label class="f"><span>Shop</span><input name="shop" id="gb-shop" maxlength="120" value="${b.shop ?? ''}"></label><label class="f"><span>Bill number</span><input name="bill_no" id="gb-no" maxlength="60" value="${b.bill_no ?? ''}"></label></div><p class="err"></p><button class="btn go wide">Bill received</button></form>
        <details><summary>Send back or reject without a bill</summary><form data-form="check" style="margin-top:12px">${reply}${no}</form></details>`
        : open ? html`<form class="note" data-form="check"><label class="f"><span>Amount to pay back (₹)</span><input name="amount" id="ck-amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="${b.amount}" required value="${b.amount}"><small>Match it with the bill. ${b.person_name} reported ${money(b.amount)}.</small></label>${reply}<p class="err"></p><button class="btn go wide" value="verified">Approve</button>${no}</form>` : html`<p class="err"></p>`}
      <div class="row wraps">${b.status === 'verified' ? html`<button class="btn go" data-paythis>Mark as paid</button>` : ''}${v ? html`<button class="btn" data-openv>Open voucher</button>` : html`<button class="btn" data-edit>Edit details</button>${b.status === 'new' ? '' : html`<button class="btn" data-back>Move back a step</button>`}`}
      ${wa ? html`<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${tel.length === 10 ? '91' + tel : tel}?text=${encodeURIComponent(wa)}">${wait ? 'Ask for the bill on WhatsApp' : 'Tell them on WhatsApp'}</a>` : ''}</div>
      <details><summary>What happened so far</summary><div data-history class="soft">Loading</div></details>`, d => {
      if (!wait) BD.showPhoto(d.querySelector('.photo'), api, b.photo_path);
      api.history(b.id).then(h => { d.querySelector('[data-history]').innerHTML = html`${h.map(x => html`<p>${BD.when(x.at)}: ${x.what} (${x.who})</p>`)}`; }).catch(() => { d.querySelector('[data-history]').textContent = "The history can't be loaded."; });
      const got = d.querySelector('[data-form=got]'); if (got) BD.wirePhoto(got, api, null, file);
      d.addEventListener('submit', e => { e.preventDefault(); const f = val(e.target);
        if (e.target === got) run(d, async () => {
          if (f.via === 'whatsapp' && !got._file) throw new Error('Attach the photo that came on WhatsApp.');
          const path = got._file ? await api.upload(b.id, await BD.shrink(got._file)) : null;
          await api.rpc('fin_got_bill', { p_id: b.id, p_via: f.via, p_photo: path, p_shop: f.shop, p_bill_no: f.bill_no });
          d.close(); await load(); toast('Bill received. Now check the amount'); view(get(b.id));
        });
        else { const to = e.submitter?.value || 'verified'; act(d, 'fin_check', { p_id: b.id, p_to: to, p_amount: to === 'verified' ? +f.amount : null, p_message: f.message }, { verified: 'Approved. Next: pay ' + b.person_name, fix: 'Sent back to the member', rejected: 'Rejected' }[to]); } });
      d.querySelector('[data-paythis]')?.addEventListener('click', () => { d.close(); pay([b.id]); });
      d.querySelector('[data-openv]')?.addEventListener('click', () => { d.close(); voucher(v); });
      d.querySelector('[data-edit]')?.addEventListener('click', () => { d.close(); edit(b); });
      d.querySelector('[data-back]')?.addEventListener('click', () => act(d, 'fin_step_back', { p_id: b.id }, 'Moved back a step'));
    });
  }

  // own: a finance person adds what they spent themselves. It then goes through the same steps as anyone's bill
  function edit(b, file, own) {
    const self = own && (members.find(m => m.id === me.id)?.full_name || me.name || me.email).slice(0, 80);
    const id = b?.id || crypto.randomUUID(), known = members.filter(m => m.status === 'approved'), was = b ? b.bill_via || 'none' : file ? 'whatsapp' : 'hand';
    sheet(b ? 'Edit details' : own ? 'Add my bill' : 'Add spending', html`<form>${own ? html`<p class="soft">Added as ${self}. It goes through the same steps as every other bill.</p>` : html`<label class="f"><span>Who spent it?</span><input name="person" id="ed-person" list="ed-known" required minlength="2" maxlength="80" autocomplete="off" value="${b?.person_name ?? ''}"><datalist id="ed-known">${known.map(m => html`<option value="${m.full_name}"></option>`)}</datalist><small>Pick a member so they see it in their app, or type any name.</small></label>`}
      ${BD.spentFields(b, !!own)}${own ? '' : html`<fieldset><legend>The bill</legend>${BD.pick('via', { ...VIA, none: 'Not yet' }, was, true)}</fieldset>`}${BD.photoField(b?.photo_path || file)}
      <div class="two"><label class="f"><span>Shop</span><input name="shop" id="ed-shop" maxlength="120" value="${b?.shop ?? ''}"></label><label class="f"><span>Bill number</span><input name="bill_no" id="ed-no" maxlength="60" value="${b?.bill_no ?? ''}"></label></div>
      <label class="f"><span>Note for finance only</span><input name="note" id="ed-note" maxlength="300" value="${b?.private.note ?? ''}"></label><p class="err"></p><button class="btn go wide">${b ? 'Save changes' : 'Add it'}</button></form>`, d => {
      const f = d.querySelector('form'); BD.wireSpent(f); BD.wirePhoto(f, api, b?.photo_path, file);
      f.addEventListener('submit', e => { e.preventDefault(); const v = val(f); if (own) Object.assign(v, { person: self, via: 'hand' }); run(d, async () => {
        const same = known.filter(m => m.full_name.toLowerCase() === v.person.toLowerCase()), who = own ? me.id : b && b.person_name === v.person ? b.member_id : same.length === 1 ? same[0].id : null;
        if (v.via === 'whatsapp' && !f._file && !b?.photo_path) throw new Error('Attach the photo that came on WhatsApp.');
        const path = f._file ? await api.upload(id, await BD.shrink(f._file)) : b?.photo_path || null;
        await api.rpc('fin_save_bill', { p_id: id, p_member: who, p_person: v.person, p_category: v.category, p_kind: v.kind || '', p_date: v.date, p_amount: +v.amount, p_shop: v.shop, p_bill_no: v.bill_no, p_purpose: v.purpose, p_photo: path, p_via: v.via === 'none' ? null : v.via, p_note: v.note, p_from: v.category === 'travel' ? v.from : null, p_to: v.category === 'travel' ? v.to : null, p_round: v.category === 'travel' && v.round === 'both' });
        d.close(); if (!b) { st.tab = 'work'; st.step = 'collect'; st.cat = ''; } await load(); toast(b ? 'Saved' : own ? 'Added. Now check it and approve' : 'Added'); if (own) view(get(id));
      }); });
    });
  }

  function pay(ids) {
    const r = bills.filter(b => ids.includes(b.id)), m = members.find(x => x.id === r[0].member_id);
    sheet('Paid ' + r[0].person_name + ' ' + money(sum(r, amt)), html`<p class="soft">Pay first, then record it here. This moves ${plural(r.length, 'bill')} on to vouchers.</p><form><fieldset><legend>Paid by</legend>${BD.pick('method', METHODS, m?.upi_id ? 'upi' : 'cash', true)}</fieldset>
      <div class="two"><label class="f"><span>Paid on</span><input type="date" name="date" id="pay-date" required max="${today()}" value="${today()}"></label><label class="f"><span>UPI or bank ref</span><input name="ref" id="pay-ref" maxlength="60"></label></div><p class="err"></p><button class="btn go wide">Save payment</button></form>`, d =>
      d.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = val(e.target); act(d, 'fin_pay', { p_ids: ids, p_method: v.method, p_date: v.date, p_ref: v.ref }, 'Payment saved. Next: write the voucher'); }));
  }

  // ---------- vouchers ----------
  // Vouchers are written by hand. This is what to copy onto the paper one.
  const slip = (cat, r, v) => html`<div class="paper"><div class="meta"><span>Type <b>${CATS[cat]}</b></span>${v ? html`<span>No. <b>${v.voucher_no}</b></span><span>Date <b>${day(v.voucher_date)}</b></span>` : ''}</div>
    <table><thead><tr><th>Date</th><th>Details</th><th>Amount</th></tr></thead><tbody>${r.map(b => html`<tr><td>${day(b.bill_date)}</td><td>${[b.travel_kind && KINDS[b.travel_kind], trip(b), b.purpose, b.shop, b.bill_no && 'bill ' + b.bill_no, b.person_name].filter(Boolean).join(', ')}</td><td>${money(amt(b))}</td></tr>`)}<tr><td colspan="2"><b>Total</b></td><td><b>${money(sum(r, amt))}</b></td></tr></tbody></table>
    <p style="margin-top:10px">${BD.words(sum(r, amt))}</p></div>`;
  function make(cat) {
    const r = lane.voucher().filter(b => b.category === cat && !st.off.has(b.id)).sort((a, b) => a.bill_date.localeCompare(b.bill_date));
    sheet(CATS[cat] + ' voucher', html`<p>Write this on your paper voucher, then save its number here.</p>${slip(cat, r)}
      <form><div class="two"><label class="f"><span>Voucher number</span><input name="no" id="v-no" maxlength="40" autocomplete="off"></label><label class="f"><span>Voucher date</span><input type="date" name="date" id="v-date" required value="${today()}"></label></div>
      <p class="soft">No number on your voucher? Leave it empty and the app gives you one to write on it.</p><p class="err"></p><button class="btn go wide">Save voucher</button></form>`, d =>
      d.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = val(e.target), no = v.no || BD.nextNo(vouchers, v.date); run(d, async () => {
        const id = await api.rpc('fin_make_voucher', { p_no: no, p_category: cat, p_date: v.date, p_ids: r.map(b => b.id) });
        d.close(); await load(); toast(v.no ? 'Voucher saved' : 'Saved. Write ' + no + ' on your voucher'); voucher(vouchers.find(x => x.id === id));
      }); }));
  }

  async function print(body, r = []) {
    const box = document.getElementById('print') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print' }));
    r = r.filter(b => b.photo_path && !b.photo_path.endsWith('.pdf')); const urls = await api.photos(r.map(b => b.photo_path));
    box.innerHTML = html`${body}${r.length ? html`<div class="proofs">${r.map(b => html`<figure><img alt="" src="${urls[b.photo_path]}"><figcaption>${b.person_name}, ${day(b.bill_date)}, ${money(amt(b))}</figcaption></figure>`)}</div>` : ''}`;
    await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    window.print();
  }

  function voucher(v) {
    const r = on(v);
    sheet('Voucher ' + v.voucher_no, html`${slip(v.category, r, v)}
      <dl class="facts"><dt>Status</dt><dd>${VSTATUS[v.status]}</dd>${v.claimed_on ? html`<dt>Claimed on</dt><dd>${day(v.claimed_on)}</dd>` : ''}${v.received_on ? html`<dt>Received</dt><dd>${money(v.received_amount)} on ${day(v.received_on)}${v.received_ref ? ', ref ' + v.received_ref : ''}</dd>` : ''}${+v.received_amount && +v.received_amount < +v.total ? html`<dt>Short by</dt><dd><b>${money(v.total - v.received_amount)}</b></dd>` : ''}</dl>
      ${v.status === 'made' ? html`<form class="note" data-to="claimed"><label class="f"><span>Handed in on</span><input type="date" name="date" id="vc-date" required value="${today()}"></label><p class="err"></p><button class="btn go wide">Mark as claimed</button></form>` : ''}
      ${v.status === 'claimed' ? html`<form class="note" data-to="received"><div class="two"><label class="f"><span>Amount received (₹)</span><input type="number" inputmode="decimal" step="0.01" min="0.01" max="${v.total}" name="amount" id="vr-amount" required value="${v.total}"></label><label class="f"><span>Received on</span><input type="date" name="date" id="vr-date" required max="${today()}" value="${today()}"></label></div><label class="f"><span>Reference</span><input name="ref" id="vr-ref" maxlength="60"></label><p class="err"></p><button class="btn go wide">Money received</button></form>` : ''}${v.status === 'received' ? html`<p class="err"></p>` : ''}
      <div class="row wraps">${api.demo ? '' : r.some(b => b.photo_path) ? html`<button class="btn" data-print>Print the bill photos</button>` : ''}${v.status === 'made' ? html`<button class="btn bad" data-cancel>Cancel voucher</button>` : html`<button class="btn" data-undo>Move back a step</button>`}</div>
      <div><h3>Bills on this voucher</h3><ul class="list">${r.map(b => billRow(b))}</ul></div>`, d => {
      BD.fillThumbs(d, api);
      d.querySelector('form')?.addEventListener('submit', e => { e.preventDefault(); const f = val(e.target), to = e.target.dataset.to; act(d, 'fin_voucher_step', { p_id: v.id, p_to: to, p_date: f.date, p_amount: f.amount ? +f.amount : null, p_ref: f.ref || '' }, to === 'claimed' ? 'Claimed. Next: wait for the money' : 'Money received. Voucher closed'); });
      d.querySelector('[data-print]')?.addEventListener('click', () => run(d, () => print(html`<h2>Bills for voucher ${v.voucher_no}</h2>`, r)));
      d.querySelector('[data-undo]')?.addEventListener('click', () => act(d, 'fin_voucher_step', { p_id: v.id, p_to: v.status === 'received' ? 'claimed' : 'made', p_date: v.claimed_on, p_amount: null, p_ref: '' }, 'Moved back a step'));
      d.querySelector('[data-cancel]')?.addEventListener('click', e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to cancel it'; return; } act(d, 'fin_cancel_voucher', { p_id: v.id }, 'Voucher cancelled. Its bills are free again'); });
      d.addEventListener('click', e => { const t = e.target.closest('[data-bill]'); if (t) { d.close(); view(get(t.dataset.bill)); } });
    });
  }

  // ---------- copying ----------
  function sheetText(rows) {
    const head = ['Spent on', 'Name', 'Type', 'From', 'To', 'Trip', 'For', 'Shop', 'Bill no', 'Reported', 'Approved', 'Bill came', 'Status', 'Paid on', 'Paid by', 'Payment ref', 'Voucher', 'Voucher status'];
    return [head, ...rows.map(b => { const v = vouchers.find(x => x.id === b.private.voucher_id); return [b.bill_date, b.person_name, catName(b), b.travel_from, b.travel_to, b.category === 'travel' ? b.round_trip ? 'Round trip' : 'One way' : '', b.purpose, b.shop, b.bill_no, b.amount, b.approved_amount, VIA[b.bill_via], STATUS[stage(b)], b.paid_on, METHODS[b.paid_method], b.paid_ref, v?.voucher_no, v && VSTATUS[v.status]]; })].map(r => r.map(cellText).join('\t')).join('\n');
  }
  const cellText = x => { const s = String(x ?? '').replace(/[\t\r\n]+/g, ' '); return /^[=+\-@]/.test(s) ? "'" + s : s; };
  const gainText = r => r.length ? '\n\n' + [['Money collected on', 'Source', 'Trip, event or item', 'Given by', 'Amount', 'How it came', 'Reference'], ...r.map(x => [x.received_on, FROM[x.source], x.label, x.giver, x.amount, METHODS[x.method], x.ref])].map(l => l.map(cellText).join('\t')).join('\n') : '';
  const copy = (text, said) => navigator.clipboard.writeText(text).then(() => toast(said), () => sheet('Copy this', html`<p class="soft">Your phone didn't allow copying. Press and hold the text to copy it.</p><textarea readonly rows="12">${text}</textarea>`));

  // ---------- taps ----------
  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return; const s = t.dataset;
    if ('in' in s) run(root, async () => { await api.signIn(); await start(); });
    else if ('out' in s) run(root, async () => { await api.signOut(); await start(); });
    else if ('again' in s) run(root, start);
    else if ('mine' in s) opt.toMember();
    else if (s.tab) { st.tab = s.tab; st.q = ''; st.cat = ''; st.from = ''; st.show = 60; draw(); scrollTo(0, 0); }
    else if (s.step) { st.step = s.step; draw(); }
    else if ('cat' in s) { st.cat = s.cat; draw(); }
    else if (s.kind) { st.kind = s.kind; st.back = 0; draw(); }
    else if (s.go) { st.back = Math.max(0, st.back + +s.go); draw(); }
    else if (s.back) { st.back = +s.back; draw(); }
    else if ('from' in s) { st.from = s.from; draw(); }
    else if ('gain' in s) gain(income.find(x => x.id === s.gain));
    else if ('add' in s) arrived();
    else if ('ownbill' in s) edit(null, null, true);
    else if (s.fold) { st.shut.has(s.fold) ? st.shut.delete(s.fold) : st.shut.add(s.fold); draw(); }
    else if ('more' in s) { st.show += 60; draw(); }
    else if (s.bill) view(get(s.bill));
    else if (s.voucher) voucher(vouchers.find(v => v.id === s.voucher));
    else if (s.person) person(s.person);
    else if (s.pay) pay(s.pay.split(' '));
    else if (s.make) make(s.make);
    else if (s.copy) copy(s.copy, 'UPI ID copied');
    else if ('csv' in s) copy(sheetText(grouped(found()).flatMap(g => g.parts.flatMap(p => p.all))), 'Copied. Paste it into Excel or Google Sheets');
    else if ('share' in s) copy(reportText(current()), 'Report copied. Paste it into WhatsApp');
    else if ('xl' in s) copy(sheetText(current().rows) + gainText(current().income), 'Copied. Paste it into Excel or Google Sheets');
    else if ('print' in s) run(root, () => print(reportPaper(current())));
    else if (s.member) run(root, async () => { await api.rpc('fin_member', { p_id: s.member, p_status: s.to }); await load(); toast(s.to === 'approved' ? 'Approved' : 'Refused'); });
  });
  root.addEventListener('change', e => { const id = e.target.dataset?.tick; if (id) { e.target.checked ? st.off.delete(id) : st.off.add(id); draw(); } });
  let wait; root.addEventListener('input', e => { if (e.target.id !== 'q') return; st.q = e.target.value; clearTimeout(wait); wait = setTimeout(() => { const p = root.querySelector('#q')?.selectionStart; draw(); const q = root.querySelector('#q'); q?.focus(); try { q?.setSelectionRange(p, p); } catch {} }, 200); });
  const refresh = () => { if (!document.hidden && me?.staff && !document.querySelector('dialog[open]') && root.isConnected && document.activeElement?.id !== 'q') load().catch(() => {}); };
  document.addEventListener('visibilitychange', refresh); api.watch?.(refresh);
  try { await start(); } catch { gate('Folk Fintech', "The finance side can't be reached right now. Check your internet and try again.", html`<button class="btn go" data-again>Try again</button>`); }
  return { refresh };
};
