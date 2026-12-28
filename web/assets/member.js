// Member side: report what you spent, hand the bill to finance, see when it is paid back.
BD.member = async (root, api, opt = {}) => {
  const { html, money, sum, day, catName, trip, plural, sheet, run, val, toast, VIA } = BD;
  const stage = b => b.status === 'new' && !b.bill_via ? 'wait' : b.status;
  const SAY = { wait: 'Give the bill to finance', new: 'Bill received, being checked', fix: 'Needs a fix', rejected: 'Not accepted', verified: 'Approved, payment next', paid: 'Paid back' };
  let me, bills = [];

  const gate = (title, text, extra) => { root.innerHTML = html`<div class="gate"><div><h1>${title}</h1><p>${text}</p>${extra}<p class="err"></p></div></div>`; };
  const profileForm = p => html`<form id="profile" class="card">
    <label class="f"><span>Your name</span><input name="name" id="p-name" required minlength="2" maxlength="80" autocomplete="name" value="${p.full_name ?? me.name}"></label>
    <label class="f"><span>Phone number</span><input name="phone" id="p-phone" type="tel" required pattern="[0-9+ ]{10,16}" autocomplete="tel" value="${p.phone ?? ''}"></label>
    <label class="f"><span>UPI ID</span><input name="upi" id="p-upi" autocapitalize="none" pattern="[A-Za-z0-9._\\-]{2,}@[A-Za-z0-9.\\-]{2,}" value="${p.upi_id ?? ''}"><small>Your money comes back here. Leave it empty if you take cash.</small></label>
    <p class="err"></p><button class="btn go">Save</button></form>`;
  const saveProfile = f => api.rpc('save_profile', { p_name: f.name, p_phone: f.phone, p_upi: f.upi });

  // Every screen that stops someone says which account is in use and gives a way on
  const who = () => html`${me.staff && opt.toFinance ? html`<button class="btn go" data-fin>Go to the finance side</button>` : ''}<p>Signed in as ${me.email}</p><button class="btn plain" data-out>Use another account</button>`;
  // After signing out or in, finance people land on the finance side again, not on their own spending
  const front = () => { if (opt.own) { opt.own = false; history.replaceState(null, '', location.pathname); } };

  async function start() {
    me = await api.session();
    if (!me) return gate('Folk Fintech', 'Report what you spent and see when the money comes back to you.', html`<button class="btn go" data-in>Sign in with Google</button>${api.apk ? html`<a class="btn plain" href="${api.apk}">Get the Android app</a>` : ''}`);
    if (me.staff && !opt.own && opt.toFinance) return opt.toFinance();
    if (!me.profile) return gate('Tell us who you are', me.staff ? 'This is for reporting your own spending, like any member.' : 'The finance team will check this once before you can report spending.', html`${profileForm({})}${who()}`);
    if (me.staff && me.profile.status === 'pending') { await api.rpc('fin_member', { p_id: me.id, p_status: 'approved' }); me.profile.status = 'approved'; } // finance has no one to wait for
    if (me.profile.status === 'pending') return gate('Almost there', 'The finance team has your details. You can start once they approve you.', html`<button class="btn go" data-again>Check again</button>${who()}`);
    if (me.profile.status === 'blocked') return gate('Account closed', 'This account can no longer report spending. Speak to the finance team if that looks wrong.', who());
    await load();
  }
  async function load() { bills = await api.myBills(me.id); draw(); }

  function draw() {
    const open = bills.filter(b => ['new', 'fix', 'verified'].includes(b.status)), fix = bills.filter(b => b.status === 'fix'), wait = bills.filter(b => stage(b) === 'wait');
    const due = sum(open, b => b.approved_amount ?? b.amount), paid = sum(bills.filter(b => b.status === 'paid'), b => b.approved_amount);
    root.innerHTML = html`<header class="cover"><div class="wrap"><div class="top"><b>Folk Fintech</b><span class="right"></span>${me.staff && opt.toFinance ? html`<button class="btn small ghost" data-fin>Finance</button>` : ''}<button class="btn small ghost" data-me>${me.profile.full_name.split(' ')[0]}</button></div>
      <h1 class="num">${money(due)}</h1><p>${open.length ? 'still to come back to you' : 'Nothing pending. Everything you reported is settled.'}${paid ? html`<br>${money(paid)} paid back so far` : ''}</p><div class="thread"></div><div class="pad"></div></div></header>
      <main class="wrap">${fix.length ? html`<p class="note hot" style="margin-top:16px"><b>${plural(fix.length, 'report')} ${fix.length === 1 ? 'needs' : 'need'} a fix from you.</b> Open it to see what finance asked for.</p>` : ''}
      ${wait.length ? html`<p class="note" style="margin-top:16px"><b>${plural(wait.length, 'bill')} to hand over.</b> Send it to finance on WhatsApp or give it by hand. You are paid back after that.</p>` : ''}
      <div class="head"><h2>What you spent</h2></div>
      ${bills.length ? html`<ul class="list">${[...fix, ...bills.filter(b => b.status !== 'fix')].map(b => html`<li class="item"><button class="open" data-bill="${b.id}">
        <span class="t"><b>${b.purpose || b.shop || catName(b)}</b><span>${catName(b)}, ${day(b.bill_date)}</span>${trip(b) ? html`<span>${trip(b)}</span>` : ''}<span class="tag ${stage(b)}" style="margin-top:4px">${SAY[stage(b)]}</span></span><span class="amt">${money(b.approved_amount ?? b.amount)}</span></button></li>`)}</ul>`
        : html`<p class="empty"><b>Nothing reported yet</b>Spent something for the community? Report it here, then give the bill to finance.</p>`}
      </main><button class="btn go fab" data-add>Report spending</button>`;
  }

  function edit(b) {
    const id = b?.id || crypto.randomUUID();
    sheet(b ? 'Change this report' : 'Report spending', html`<form>${BD.spentFields(b)}<fieldset><legend>How will you give the bill?</legend>${BD.pick('give', VIA, b?.give_by || 'whatsapp', true)}</fieldset><p class="err"></p><button class="btn go wide">${b ? 'Send again' : 'Send report'}</button></form>`, d => {
      const f = d.querySelector('form'); BD.wireSpent(f);
      f.addEventListener('submit', e => { e.preventDefault(); const v = val(f); run(d, async () => {
        await api.rpc('send_report', { p_id: id, p_category: v.category, p_kind: v.kind || '', p_date: v.date, p_amount: +v.amount, p_purpose: v.purpose, p_give_by: v.give, p_from: v.category === 'travel' ? v.from : null, p_to: v.category === 'travel' ? v.to : null, p_round: v.category === 'travel' && v.round === 'both' });
        d.close(); await load(); toast(b?.bill_via ? 'Sent again' : v.give === 'hand' ? 'Reported. Now hand the bill to finance' : 'Reported. Now send the bill to finance on WhatsApp');
      }); });
    });
  }
  function view(b) {
    const s = stage(b), step = { wait: 1, new: 2, fix: b.bill_via ? 2 : 1, verified: 3, paid: 4 }[s], can = b.status === 'fix' || s === 'wait';
    sheet(money(b.amount), html`
      ${b.message ? html`<p class="note hot"><b>From finance:</b> ${b.message}</p>` : ''}
      ${s === 'rejected' ? html`<p><span class="tag rejected">Not accepted</span></p>` : html`<ul class="track four">${['Reported', 'Bill received', 'Approved', 'Paid back'].map((t, i) => html`<li class="${i < step ? 'done' : ''}">${t}</li>`)}</ul>`}
      <dl class="facts"><dt>For</dt><dd>${b.purpose || 'Not given'}</dd><dt>Type</dt><dd>${catName(b)}</dd>${trip(b) ? html`<dt>Trip</dt><dd>${trip(b)}</dd>` : ''}<dt>Spent on</dt><dd>${day(b.bill_date)}</dd>
      <dt>Bill</dt><dd>${b.bill_via ? 'Received ' + (b.bill_via === 'hand' ? 'by hand' : 'on WhatsApp') + ', ' + day(b.bill_got_on) : 'Finance is waiting for it'}</dd>
      ${b.approved_amount != null && +b.approved_amount !== +b.amount ? html`<dt>Approved</dt><dd><b>${money(b.approved_amount)}</b></dd>` : ''}
      ${b.status === 'paid' ? html`<dt>Paid back</dt><dd>${day(b.paid_on)} by ${BD.METHODS[b.paid_method]}${b.paid_ref ? ', ref ' + b.paid_ref : ''}</dd>` : ''}</dl>
      ${b.photo_path ? html`<div class="photo"></div>` : ''}
      <p class="err"></p>${can ? html`<div class="row"><button class="btn go" data-edit>Change it</button>${b.bill_via ? '' : html`<button class="btn bad" data-drop>Withdraw</button>`}</div>` : ''}`, d => {
      if (b.photo_path) BD.showPhoto(d.querySelector('.photo'), api, b.photo_path);
      d.querySelector('[data-edit]')?.addEventListener('click', () => { d.close(); edit(b); });
      d.querySelector('[data-drop]')?.addEventListener('click', e => {
        if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to withdraw'; return; }
        run(d, async () => { await api.rpc('withdraw_report', { p_id: b.id }); d.close(); await load(); toast('Report withdrawn'); });
      });
    });
  }

  root.addEventListener('submit', e => { if (e.target.id === 'profile') { e.preventDefault(); const v = val(e.target); run(e.target, async () => { await saveProfile(v); await start(); }); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if ('in' in t.dataset) run(root, async () => { await api.signIn(); front(); await start(); });
    else if ('again' in t.dataset) run(root, start);
    else if ('out' in t.dataset) run(root, async () => { await api.signOut(); front(); await start(); });
    else if ('fin' in t.dataset) opt.toFinance();
    else if ('add' in t.dataset) edit();
    else if (t.dataset.bill) view(bills.find(b => b.id === t.dataset.bill));
    else if ('me' in t.dataset) sheet('Your details', html`${profileForm(me.profile)}${api.apk ? html`<a class="btn" href="${api.apk}">Get the Android app</a>` : ''}<button class="btn" data-bye>Sign out</button>`, d => {
      d.querySelector('form').addEventListener('submit', ev => { ev.preventDefault(); const v = val(ev.target); run(d, async () => { await saveProfile(v); me = await api.session(); d.close(); draw(); toast('Saved'); }); });
      d.querySelector('[data-bye]').addEventListener('click', () => run(d, async () => { await api.signOut(); d.close(); front(); await start(); }));
    });
  });
  const refresh = () => { if (!document.hidden && me?.profile?.status === 'approved' && !document.querySelector('dialog[open]') && root.isConnected) load().catch(() => {}); };
  document.addEventListener('visibilitychange', refresh); api.watch?.(refresh);
  try { await start(); } catch { gate('Folk Fintech', "The app can't be reached right now. Check your internet and try again.", html`<button class="btn go" data-again>Try again</button>`); }
  return { refresh };
};
