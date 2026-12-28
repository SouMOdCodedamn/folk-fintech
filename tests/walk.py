"""Clicks through the whole bill journey on a phone-size screen, using the preview."""
import asyncio, datetime as dt, pathlib, re
from playwright.async_api import async_playwright
R = pathlib.Path(__file__).resolve().parent.parent; S = pathlib.Path('/tmp/shots'); S.mkdir(exist_ok=True)
FONT = next(pathlib.Path('/tmp/sbjs/font/package/files').glob('anek-latin-latin-wght-normal.woff2'), None)
errs, res = [], []
def ok(name, c): res.append(bool(c)); print('ok  ' if c else 'FAIL', name)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        async def page(w, dark=False):
            c = await b.new_context(viewport={'width': w, 'height': 800}, color_scheme='dark' if dark else 'light', device_scale_factor=1.5)
            async def fonts(route):
                u = route.request.url
                if 'googleapis' in u: await route.fulfill(content_type='text/css', body="@font-face{font-family:'Anek Latin';font-weight:400 800;src:url(https://fonts.gstatic.com/a.woff2)}")
                elif FONT: await route.fulfill(content_type='font/woff2', headers={'Access-Control-Allow-Origin': '*'}, body=FONT.read_bytes())
                else: await route.abort()
            await c.route(re.compile('fonts'), fonts)
            pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and 'ERR_FAILED' not in m.text and errs.append(m.text))
            await pg.goto((R / 'preview/index.html').as_uri()); await pg.wait_for_selector('.steps'); return pg
        pg = await page(390); shot = lambda n: pg.screenshot(path=str(S / f'{n}.png'))
        F, M, D = pg.locator('#finance'), pg.locator('#member'), pg.locator('dialog.sheet')
        counts = lambda: pg.eval_on_selector_all('#finance .steps b', 'e=>e.map(x=>+x.textContent)')
        n = lambda s: float(re.sub('[^0-9.]', '', s)); gone = lambda: D.wait_for(state='detached')
        cover = lambda: pg.eval_on_selector_all('#finance .cover h1, #finance .sum3 dd', 'e=>e.map(x=>+x.textContent.replace(/[^0-9.]/g,""))')
        db = await pg.evaluate('(({bills,vouchers,income})=>({bills,vouchers,income}))(BD.demoStore())'); amt = lambda b: b['approved_amount'] if b['approved_amount'] is not None else b['amount']
        ok('steps open at 3,1,2,1,1', await counts() == [3, 1, 2, 1, 1]); await shot('1-todo')
        out = sum(amt(b) for b in db['bills'] if b['status'] == 'paid'); back = sum(v.get('received_amount') or 0 for v in db['vouchers']); keep = sum(amt(b) for b in db['bills'] if b['status'] in ('new', 'fix', 'verified'))
        got = sum(x['amount'] for x in db['income']); have = got + back - out
        ok(f'cover: have {have} = collected {got} + claims {back} - paid {out}', await cover() == [have, got, back, out, out - back]); ok('money members need is shown', f'₹{keep:,.0f}' in await F.locator('.cover p').inner_text())

        # reports against totals worked out here, not by the app
        def span(kind, k):
            t = dt.date.today()
            if kind == 'week': x = t - dt.timedelta(t.weekday() + 7 * k); return x, x + dt.timedelta(6)
            if kind == 'month': y, m = divmod(t.year * 12 + t.month - 1 - k, 12); z = dt.date(y + (m == 11), (m + 1) % 12 + 1, 1); return dt.date(y, m + 1, 1), z - dt.timedelta(1)
            y = t.year - (t.month < 4) - k; return dt.date(y, 4, 1), dt.date(y + 1, 3, 31)
        await F.locator('[data-tab=reports]').click(); await shot('2-month'); bad = []
        for kind in ('week', 'month', 'year'):
            await F.locator(f'[data-kind={kind}]').click()
            for k in range(3 if kind == 'year' else 6):
                x, y = (d.isoformat() for d in span(kind, k)); r = [b for b in db['bills'] if x <= b['bill_date'] <= y and b['status'] != 'rejected']
                want = [sum(map(amt, r)), sum(amt(b) for b in r if b['status'] == 'paid'), sum(amt(b) for b in r if b['status'] != 'paid')] + [sum(amt(b) for b in r if b['category'] == c) for c in ('travel', 'maintenance', 'grocery')] 
                G = lambda f: sum(i['amount'] for i in db['income'] if f(i['received_on'])); B = lambda f: sum(v['received_amount'] for v in db['vouchers'] if v['status'] == 'received' and f(v['received_on'])); O = lambda f: sum(amt(b) for b in db['bills'] if b['status'] == 'paid' and f(b['paid_on'])); inn, pre, upto = (lambda d: x <= d <= y), (lambda d: d < x), (lambda d: d <= y)
                want += [sum(i['amount'] for i in db['income'] if inn(i['received_on']) and i['source'] == s) for s in ('gifts', 'trip', 'event')] + [G(pre) + B(pre) - O(pre), G(inn), B(inn), -O(inn), G(upto) + B(upto) - O(upto)]
                got = [(-1 if t.strip()[0] in '-−' else 1) * n(t) for t in await F.locator('.big b, .figs dd, .bars p:first-child b.num, .cash dd').all_inner_texts()]
                col = await F.locator('.ppl tbody tr').evaluate_all('e=>e.map(r=>[1,2,3].map(i=>+r.cells[i].textContent.replace(/[^0-9.]/g,"")))')
                if got != want or [sum(c) for c in zip(*col)] != (want[:3] if r else []): bad.append((kind, k, got, want, col))
                await F.locator('[data-go="1"]').click()
        ok('15 weekly, monthly and yearly reports add up ' + str(bad[:1]), not bad)
        await F.locator('[data-kind=week]').click(); await shot('3-week'); await F.locator('[data-kind=year]').click(); await shot('4-year'); await F.locator('[data-kind=month]').click()
        await F.locator('.cols button').nth(8).click(); ok('tapping a bar opens that month', (await F.locator('.when h2').inner_text()) == await pg.evaluate("BD.figures.period('month',BD.today(),-3).label"))
        await pg.evaluate("navigator.clipboard.writeText=async t=>{window._c=t}"); await F.locator('[data-kind=month]').click(); await F.get_by_role('button', name='Copy for WhatsApp').click(); print(await pg.evaluate('_c'))

        # money collected
        await F.locator('[data-tab=income]').click(); await shot('16-income'); c0 = await F.locator('.item').count()
        await F.get_by_role('button', name='Add money', exact=True).click(); await D.get_by_text('Trip donation', exact=True).click(); await D.locator('[name=amount]').fill('1500'); ok('trip donation asks which trip', await pg.evaluate("document.querySelector('#mi-label').required") and 'Which trip?' in await D.inner_text())
        await D.locator('[name=label]').fill('Winter trip'); await D.locator('[name=giver]').fill('Asha <i>R</i>'); await shot('17-gain'); await D.get_by_role('button', name='Add money').click(); await gone(); ok('entry listed, name stays text', await F.locator('.item').count() == c0 + 1 and await F.get_by_text('From Asha <i>R</i>').count() == 1)
        await F.locator('[data-tab=work]').click(); ok('money with you goes up by 1500', (await cover())[0] == have + 1500); await shot('18-cover')
        await F.locator('[data-tab=reports]').click(); ok('report joins both Winter trip entries', 'Winter trip ₹5,300' in await F.inner_text()); await pg.screenshot(path=str(S / '19-report.png'), full_page=True)
        await F.locator('[data-tab=income]').click(); await F.locator('.item', has_text='Asha').locator('button').click(); await D.locator('[name=amount]').fill('1600'); await D.get_by_role('button', name='Save changes').click(); await gone(); await F.locator('.item', has_text='Asha').locator('button').click(); ok('entry can be corrected', await D.locator('[name=amount]').input_value() == '1600'); await D.get_by_role('button', name='Remove').click(); await D.get_by_role('button', name='Tap again').click(); await gone()
        await F.locator('[data-tab=work]').click(); ok('removing it restores the balance', (await cover())[0] == have)

        # a member reports spending: no photo asked
        await pg.click('#t-member'); await pg.wait_for_timeout(100); await shot('5-member'); ok('member page has no finance words', not re.search('voucher|claim|internal|donation|matchless', (await M.inner_text()).lower()))
        await M.get_by_role('button', name='Report spending').click(); ok('member is not asked for a photo', await D.locator('[type=file]').count() == 0)
        await D.get_by_text('Travel', exact=True).click(); await D.get_by_text('Petrol', exact=True).click(); await D.locator('[name=purpose]').fill('Fuel <b>trip</b>'); ok('from and to are asked', await pg.evaluate("[...document.querySelectorAll('#bf-from,#bf-to')].every(i=>i.required&&i.offsetParent)")); await D.locator('[name=from]').fill('Centre'); await D.locator('[name=to]').fill('Anand'); await D.get_by_text('Round trip', exact=True).click(); await D.locator('[name=amount]').fill('450.50'); await D.locator('[name=date]').fill(await pg.evaluate('BD.today()')); await shot('6-report')
        await D.get_by_role('button', name='Send report').click(); await gone(); ok('markup typed by a member stays text', await M.get_by_text('Fuel <b>trip</b>').count() == 1); ok('member told to hand over the bill', await M.locator('.item', has_text='Fuel').get_by_text('Give the bill to finance').count() == 1)

        # bill arrives on WhatsApp, finance matches it to the report
        await pg.click('#t-finance'); await pg.wait_for_timeout(100); await F.locator('[data-tab=work]').click(); ok('report reaches finance', await counts() == [4, 1, 2, 1, 1]); ok('money members need goes up', '₹4,805.50' in await F.locator('.cover p').inner_text())
        await F.get_by_role('button', name='A bill came in').click(); await shot('7-match'); await D.locator('.item', has_text='Fuel').locator('button').click(); await pg.wait_for_timeout(100); await shot('8-got')
        ok('cannot approve before the bill', await D.get_by_role('button', name='Approve').count() == 0)
        await D.get_by_role('button', name='Bill received').click(); await pg.wait_for_timeout(80); ok('WhatsApp bill needs its photo', 'Attach the photo' in await D.locator('[data-form=got] .err').inner_text())
        await D.locator('[name=photo]').set_input_files(str(R / 'web/assets/icons/icon-512.png')); await D.get_by_role('button', name='Bill received').click(); await D.get_by_role('button', name='Approve').wait_for(); await pg.wait_for_timeout(100); await shot('9-check')
        await D.locator('[name=amount]').fill('450'); await D.get_by_role('button', name='Approve').click(); await gone(); ok('approved, waits for payment', await counts() == [3, 2, 2, 1, 1])
        await F.locator('[data-tab=people]').click(); await shot('10-people'); row = F.locator('.item', has_text='Meera Shah'); ok('person shows 560+450 to pay', '₹1,010' in await row.inner_text())
        await row.locator('button').click(); await shot('11-person'); await D.get_by_role('button', name='Copy statement').click(); await D.get_by_role('button', name='Mark ₹1,010 as paid').click(); await D.locator('[name=ref]').fill('UPI123'); await D.get_by_role('button', name='Save payment').click(); await gone()
        ok('person now paid', 'to pay now' not in await F.locator('.item', has_text='Meera Shah').inner_text()); await F.locator('[data-tab=work]').click(); ok('paid out goes up', (await cover())[3] == out + 1010 and (await cover())[0] == have - 1010)
        await F.locator('[data-step=voucher]').click(); await F.get_by_role('button', name='Write travel voucher').click(); await pg.wait_for_timeout(100); await shot('15-write'); ok('route goes on the voucher', 'Centre to Anand and back' in await D.locator('.paper').last.inner_text()); ok('shows what to write, 1,160 in words', 'One Thousand One Hundred Sixty only' in await D.inner_text()); await D.locator('[name=no]').fill('BK-41'); await D.get_by_role('button', name='Save voucher').click(); await D.get_by_role('button', name='Mark as claimed').wait_for(); ok('paper number kept', 'BK-41' in await D.locator('.paper').last.inner_text()); await D.get_by_role('button', name='Move').count(); await D.get_by_role('button', name='Cancel voucher').click(); await D.get_by_role('button', name='Tap again').click(); await gone(); ok('cancelling frees the bills ' + str(await counts()), await counts() == [3, 0, 4, 1, 1]); await F.get_by_role('button', name='Write travel voucher').click(); await D.get_by_role('button', name='Save voucher').click(); await D.get_by_role('button', name='Mark as claimed').wait_for(); ok('number given when the paper has none', re.search(r'2\d{3}-\d\d/\d{3}', await D.locator('.paper').last.inner_text()))
        await D.get_by_role('button', name='Mark as claimed').click(); await gone(); await F.locator('[data-step=receive]').click(); await F.locator('.item', has_text='Travel').locator('button').click(); await D.locator('[name=amount]').fill('1100'); await D.get_by_role('button', name='Money received').click(); await gone()
        c = await cover(); ok('claim money comes back', c[0] == have - 1010 + 1100 and c[2] == back + 1100 and c[4] == out + 1010 - back - 1100); ok('steps after', await counts() == [3, 0, 1, 1, 1])
        await F.locator('[data-tab=bills]').click(); ok('three groups in order', [t.split('\n')[0] for t in await F.locator('.cathead').all_inner_texts()] == ['Travel', 'Maintenance', 'Grocery']); await shot('12-bills')
        await F.locator('[data-tab=people]').click(); await F.get_by_role('button', name='Approve', exact=True).click(); await pg.wait_for_timeout(50); ok('member approved', await F.get_by_role('button', name='Approve', exact=True).count() == 0)
        await F.locator('[data-tab=work]').click(); await F.get_by_role('button', name='A bill came in').click(); await D.get_by_role('button', name='Not reported').click(); await D.locator('[name=person]').fill('Kitchen team'); await D.get_by_text('Grocery', exact=True).click(); ok('grocery does not ask for a trip', await D.locator('[name=from]').is_hidden()); await D.locator('[name=purpose]').fill('Salt'); await D.locator('[name=amount]').fill('40'); await D.locator('[name=date]').fill(await pg.evaluate('BD.today()')); await shot('13-add'); await D.get_by_role('button', name='Add it').click(); await gone(); ok('unreported bill added', await counts() == [4, 0, 1, 1, 1])
        await F.get_by_role('button', name='Add my bill').click(); await D.get_by_text('Maintenance', exact=True).click(); await D.locator('[name=purpose]').fill('Tap washer'); await D.locator('[name=amount]').fill('35'); await D.locator('[name=date]').fill(await pg.evaluate('BD.today()')); await shot('16-my-bill'); await D.get_by_role('button', name='Add it').click(); box = pg.get_by_role('dialog', name='You (finance), ₹35'); await box.get_by_role('button', name='Approve').wait_for(); ok('own bill is added without choosing a person', True); await pg.locator('dialog[aria-label="Add my bill"]').wait_for(state='detached'); await D.get_by_role('button', name='Close').click(); await gone(); ok('own bill joins the same steps', await counts() == [5, 0, 1, 1, 1]); await shot('17-work')
        await pg.click('#t-member'); await pg.wait_for_timeout(100); await M.locator('.item', has_text='Fuel').locator('button').click(); await pg.wait_for_timeout(80); tx = await D.inner_text(); ok('member sees it paid, not the voucher', 'UPI123' in tx and '₹450' in tx and 'oucher' not in tx); await shot('14-member-paid')
        fits = lambda: pg.evaluate('document.documentElement.scrollWidth<=innerWidth')
        for w in (360, 720, 1200):
            pg = await page(w, dark=w == 360); good = await fits()
            for k in ('people', 'income', 'bills', 'vouchers', 'work', 'reports'): await pg.click(f'[data-tab={k}]'); good &= await fits()
            await pg.screenshot(path=str(S / f'w{w}.png'), full_page=True); ok(f'fits at {w}px', good)
        pg = await b.new_page(); [await pg.add_script_tag(path=str(R / f'web/assets/{x}.js')) for x in ('core', 'figures')]
        w = await pg.evaluate("[0.5,100,1234567.25,100000].map(BD.words)"); ok('words', w[2] == 'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Twenty Five Paise only' and w[3] == 'Rupees One Lakh only')
        w = await pg.evaluate("[['week','2026-12-28',0],['week','2027-01-03',0],['week','2027-01-03',1],['month','2026-12-31',2],['month','2028-03-31',-1],['year','2027-03-31',0],['year','2027-04-01',0]].map(a=>{const p=BD.figures.period(...a);return p.from+'/'+p.to})"); ok('period edges ' + str(w), w == ['2026-12-28/2027-01-03', '2026-12-28/2027-01-03', '2027-01-04/2027-01-10', '2027-02-01/2027-02-28', '2028-02-01/2028-02-29', '2026-04-01/2027-03-31', '2027-04-01/2028-03-31'])
        await b.close()
    ok('no script errors ' + str(errs[:3]), not errs); print(sum(res), 'of', len(res), 'passed')
asyncio.run(main()); assert all(res)
