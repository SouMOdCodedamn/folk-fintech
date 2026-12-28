"""Joins the real app files with sample data into one page for trying it out."""
import pathlib
r = pathlib.Path(__file__).resolve().parent.parent; a = lambda n: (r / 'web/assets' / n).read_text()
top = '''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Folk Fintech preview</title>
<meta name="claude:search" content="A try-out of a bill repayment app for a community, with sample data. One side is for members, who report what they spent and see when it is paid back. The other is for finance, who collect bills, pay, note paper vouchers, claim, add money collected from gifts, trips and events, and read weekly, monthly and yearly reports. Red and white, like an Indian account book. Also known as an expense claim or reimbursement tracker.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@400..800&display=swap">
<style>
''' + a('style.css') + '''
.try{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;padding:8px 16px;background:var(--bg)}.try p{font-size:14px;color:var(--soft)}
.try div{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}.try button{border:0;background:none;min-height:44px;padding:0 16px;font-weight:600;cursor:pointer}.try [aria-pressed=true]{background:var(--ink);color:var(--bg)}
</style></head><body>
<div class="try"><div role="group" aria-label="Side"><button id="t-finance" aria-pressed="true">Finance side</button><button id="t-member" aria-pressed="false">Member side</button></div><p>Preview with sample people and bills. Nothing is saved.</p></div>
<div id="finance"></div><div id="member" hidden></div>
'''
end = '''<script>{
const hot = window.claude?.hot, $ = i => document.getElementById(i);
const go = async d => {
  const s = BD.demoStore(d?.s); let side = d?.side || 'finance';
  const f = await BD.finance($('finance'), BD.demo(s, 'finance')), m = await BD.member($('member'), BD.demo(s, 'member'));
  const show = k => { side = k; for (const x of ['finance', 'member']) { $(x).hidden = x !== k; $('t-' + x).setAttribute('aria-pressed', x === k); } (k === 'member' ? m : f).refresh(); scrollTo(0, 0); };
  $('t-finance').onclick = () => show('finance'); $('t-member').onclick = () => show('member'); show(side);
  hot?.snapshot?.(() => ({ s, side }));
};
hot?.ready ? hot.ready(go) : go(hot?.data);
}</script></body></html>'''
out = r / 'preview' / 'index.html'
out.write_text(top + ''.join('<script>\n' + a(n) + '\n</script>\n' for n in ('core.js', 'figures.js', 'demo.js', 'member.js', 'finance.js')) + end)
print(out, out.stat().st_size)
