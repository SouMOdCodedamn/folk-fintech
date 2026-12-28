// Shared helpers for both sides of Folk Fintech.
window.BD = (() => {
  const CATS = { travel: 'Travel', maintenance: 'Maintenance', grocery: 'Grocery' };
  const KINDS = { petrol: 'Petrol', vehicle: 'Vehicle', bus: 'Bus' };
  const METHODS = { upi: 'UPI', cash: 'Cash', bank: 'Bank transfer' };
  const FROM = { gifts: 'Matchless Gifts', trip: 'Trip donation', event: 'Event donation' };
  const VIA = { whatsapp: 'WhatsApp', hand: 'By hand' };

  // --- text and markup: everything put into html`` is escaped unless it is html`` itself
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
  const flat = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(flat).join('') : v == null || v === false ? '' : esc(v);
  const html = (parts, ...vals) => new Safe(parts.reduce((a, s, i) => a + flat(vals[i - 1]) + s));

  const money = n => { const x = Math.round((+n || 0) * 100) / 100; return (x < 0 ? '-' : '') + '₹' + Math.abs(x).toLocaleString('en-IN', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  const sum = (a, f) => Math.round(a.reduce((t, x) => t + (+f(x) || 0), 0) * 100) / 100;
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => iso(new Date());
  const day = s => { if (!s) return ''; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const when = s => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const catName = b => CATS[b.category] + (b.travel_kind ? ', ' + KINDS[b.travel_kind] : '');
  const trip = b => b.travel_from || b.travel_to ? (b.travel_from || '?') + ' to ' + (b.travel_to || '?') + (b.round_trip ? ' and back' : '') : '';
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function words(n) {
    const one = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const ten = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = x => x < 20 ? one[x] : ten[Math.floor(x / 10)] + (x % 10 ? ' ' + one[x % 10] : '');
    const say = x => {
      const out = [];
      for (const [size, name] of [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand'], [100, 'Hundred']]) {
        const q = Math.floor(x / size); if (q) { out.push((q > 99 ? say(q) : two(q)) + ' ' + name); x %= size; }
      }
      if (x) out.push(two(x));
      return out.join(' ');
    };
    const paise = Math.round(n * 100), r = Math.floor(paise / 100), p = paise % 100;
    return 'Rupees ' + (say(r) || 'Zero') + (p ? ' and ' + two(p) + ' Paise' : '') + ' only';
  }

  // Financial year runs April to March: 2026-27/007
  const fy = d => { const [y, m] = d.split('-').map(Number), s = m > 3 ? y : y - 1; return s + '-' + pad((s + 1) % 100); };
  function nextNo(vouchers, date) {
    const p = fy(date) + '/';
    const top = Math.max(0, ...vouchers.filter(v => v.voucher_no.startsWith(p)).map(v => parseInt(v.voucher_no.slice(p.length), 10) || 0));
    return p + String(top + 1).padStart(3, '0');
  }

  // Bills that look like the same bill sent twice: same amount and date, or same bill number and amount
  function twins(b, all) {
    const no = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return all.filter(o => o.id !== b.id && o.status !== 'rejected' && +o.amount === +b.amount && trip(o).toLowerCase() === trip(b).toLowerCase() &&
      (o.bill_date === b.bill_date || (no(b.bill_no) && no(o.bill_no) === no(b.bill_no))));
  }

  // Shrink a phone photo so it opens fast and fits in the database (1 MB a record)
  async function shrink(file, side) {
    if (file.type === 'application/pdf') { if (file.size > 9e5) throw new Error('This PDF is too big to keep. Take a screenshot of it and add that instead.'); return file; }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url;
      try { await img.decode(); } catch { throw new Error("This photo can't be opened. Try a screenshot of it."); }
      const c = document.createElement('canvas'), g = c.getContext('2d'); let out;
      for (const [max, q] of side ? [[side, 0.6]] : [[1600, 0.78], [1400, 0.7], [1200, 0.6], [1000, 0.5]]) {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        out = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("This photo can't be saved.")), 'image/jpeg', q)); if (out.size < 6e5) break;
      }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }

  // --- small interface pieces
  function toast(msg) {
    document.querySelector('.toast')?.remove();
    const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    (document.querySelector('dialog[open]') || document.body).append(t); setTimeout(() => t.remove(), 3500);
  }
  function sheet(title, body, setup) {
    const d = document.createElement('dialog'); d.className = 'sheet'; d.setAttribute('aria-label', title);
    d.innerHTML = html`<header><h2>${title}</h2><button class="btn small right" data-close type="button">Close</button></header><div class="body">${body}</div>`;
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal(); setup?.(d); return d;
  }
  // Runs an action once, shows its error beside the form, keeps what was typed
  async function run(scope, fn) {
    const all = [...scope.querySelectorAll('button')].filter(b => !b.disabled), box = scope.querySelector('.err');
    all.forEach(b => b.disabled = true); if (box) box.textContent = '';
    try { await fn(); return true; }
    catch (e) { const m = e?.message || 'That did not work. Check your internet and try again.'; box ? box.textContent = m : toast(m); return false; }
    finally { all.forEach(b => b.disabled = false); }
  }
  const val = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));

  // --- form pieces shared by both sides
  const pick = (name, opts, on, req) => html`<div class="pick" style="grid-template-columns:repeat(${Object.keys(opts).length},minmax(0,1fr))">${Object.entries(opts).map(([k, v]) => html`<label><input type="radio" name="${name}" value="${k}" ${req ? 'required' : ''} ${on === k ? 'checked' : ''}>${v}</label>`)}</div>`;
  const spentFields = (entry, must = true, b = entry || {}) => html`
    <fieldset><legend>Type</legend>${pick('category', CATS, b.category, true)}</fieldset>
    <fieldset data-kinds ${b.category === 'travel' ? '' : 'hidden'}><legend>Which travel bill?</legend>${pick('kind', KINDS, b.travel_kind)}</fieldset>
    <div data-trip class="stackf" ${b.category === 'travel' ? '' : 'hidden'}><div class="two"><label class="f"><span>From</span><input name="from" id="bf-from" maxlength="80" ${must ? 'data-must' : ''} value="${b.travel_from ?? ''}"></label><label class="f"><span>To</span><input name="to" id="bf-to" maxlength="80" ${must ? 'data-must' : ''} value="${b.travel_to ?? ''}"></label></div>
    <fieldset><legend>Trip</legend>${pick('round', { one: 'One way', both: 'Round trip' }, b.round_trip ? 'both' : 'one')}</fieldset></div>
    <label class="f"><span data-why>What was it for?</span><input name="purpose" id="bf-purpose" required maxlength="300" value="${b.purpose ?? ''}"></label>
    <div class="two"><label class="f"><span>Amount (₹)</span><input name="amount" id="bf-amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="999999" required value="${b.amount ?? ''}"></label>
    <label class="f"><span>Spent on</span><input name="date" id="bf-date" type="date" required max="${today()}" value="${b.bill_date ?? ''}"></label></div>`;
  function wireSpent(form) {
    const kinds = form.querySelector('[data-kinds]'), set = () => { const t = form.querySelector('[name=category]:checked')?.value === 'travel'; kinds.hidden = !t; form.querySelector('[data-trip]').hidden = !t; form.querySelector('[data-why]').textContent = t ? 'Reason for the trip' : 'What was it for?'; form.querySelectorAll('[data-must]').forEach(i => i.required = t); form.querySelectorAll('[name=kind]').forEach(r => { r.required = t; if (!t) r.checked = false; }); };
    form.addEventListener('change', e => e.target.name === 'category' && set()); set();
  }
  const photoField = has => html`<label class="f"><span>Photo of the bill</span><input type="file" name="photo" id="bf-photo" accept="image/*,application/pdf"></label><div class="photo" data-preview ${has ? '' : 'hidden'}></div>`;
  function wirePhoto(form, api, path, file) {
    const box = form.querySelector('[data-preview]');
    const show = (url, pdf) => { box.hidden = false; box.innerHTML = pdf ? html`<p>PDF bill attached</p>` : html`<img alt="Bill photo" src="${url}">`; };
    const take = f => { form._file = f; show(URL.createObjectURL(f), f.type === 'application/pdf'); };
    if (file) take(file); else if (path) api.photo(path).then(u => u && !form._file && show(u, path.endsWith('.pdf')));
    form.photo.addEventListener('change', () => form.photo.files[0] && take(form.photo.files[0]));
  }

  async function showPhoto(el, api, path) {
    if (!path) { el.innerHTML = html`<p class="soft">No photo</p>`; return; }
    const u = await api.photo(path);
    if (!u) el.innerHTML = html`<p class="soft">The photo can't be loaded</p>`;
    else if (path.endsWith('.pdf')) el.innerHTML = html`<a class="btn" href="${u}" target="_blank" rel="noopener">Open the PDF bill</a>`;
    else el.innerHTML = html`<img alt="Bill photo" src="${u}">`;
  }
  // Small pictures load only for the rows on screen
  let eye;
  function fillThumbs(root, api) {
    const load = async e => { const u = await (api.thumb || api.photo)(e.dataset.thumb); if (u && e.isConnected) { const i = new Image(); i.className = 'thumb'; i.alt = ''; i.src = u; e.replaceWith(i); } };
    eye ||= new IntersectionObserver(list => { for (const x of list) if (x.isIntersecting) { eye.unobserve(x.target); x.target._load(); } }, { rootMargin: '200px' });
    root.querySelectorAll('[data-thumb]').forEach(e => { e._load = () => load(e); eye.observe(e); });
  }
  const thumb = p => p && !p.endsWith('.pdf') ? html`<span class="thumb" data-thumb="${p}"></span>` : html`<span class="thumb">${p ? 'PDF' : 'No photo'}</span>`;

  return { CATS, KINDS, METHODS, VIA, FROM, html, money, sum, today, day, when, catName, trip, plural, words, fy, nextNo, twins, shrink, toast, sheet, run, val, pick, spentFields, wireSpent, photoField, wirePhoto, showPhoto, fillThumbs, thumb };
})();
