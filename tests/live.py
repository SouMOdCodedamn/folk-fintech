"""The real pages (not the preview) against a stand-in for the database: who lands where, sharing, printing, offline."""
import asyncio, base64, json, pathlib, shutil, subprocess, tempfile, time
from playwright.async_api import async_playwright
R = pathlib.Path(__file__).resolve().parent.parent; B = 'http://localhost:8123/folk-fintech/'; res = []
def ok(name, c): res.append(bool(c)); print('ok  ' if c else 'FAIL', name)
def session(uid, email):
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('='); exp = int(time.time()) + 3600
    return json.dumps({'access_token': f"{enc({'alg': 'HS256'})}.{enc({'sub': uid, 'exp': exp})}.x", 'refresh_token': 'r', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'user': {'id': uid, 'email': email, 'user_metadata': {'full_name': 'Test'}}})
async def printed(pg, n):
    for _ in range(50):
        if await pg.evaluate('window._p') == n: return
        await pg.wait_for_timeout(100)
    raise AssertionError('print was not called')
async def main():
    t = pathlib.Path(tempfile.mkdtemp()); shutil.copytree(R / 'web', t / 'folk-fintech')
    (t / 'folk-fintech/version.json').write_text('{"v":"1"}')
    (t / 'folk-fintech/config.js').write_text("BD.config={url:'https://stub.supabase.co',key:'k',org:'Folk Fintech',apk:'https://example.com/a.apk'};")
    srv = subprocess.Popen(['python3', '-m', 'http.server', '8123', '-d', str(t)], stdout=-3, stderr=-3); await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(); [await pg.add_script_tag(path=str(R / f'web/assets/{x}.js')) for x in ('core', 'figures', 'demo')]; db = await pg.evaluate('BD.demoStore()'); await pg.close()
        me = lambda staff, status='approved': {'staff': staff, 'staff_name': 'Fin' if staff else None, 'profile': {'id': 'm1', 'full_name': 'Meera Shah', 'phone': '9000055501', 'upi_id': None, 'status': status, 'email': 'm@x.test'}}
        async def ctx(who=None, agent=None):
            c = await b.new_context(viewport={'width': 390, 'height': 800}, **({'user_agent': agent} if agent else {})); c.errs = []; c.calls = []
            async def api(route):
                q = route.request; u = q.url; c.calls.append((q.method, u)); h = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Expose-Headers': '*'}
                if q.method == 'OPTIONS': return await route.fulfill(status=204, headers=h)
                if '/rpc/whoami' in u: body = who
                elif '/rest/v1/bills' in u: body = [x for x in db['bills'] if 'member_id=eq.' not in u or x['member_id'] == 'm1']
                elif '/rest/v1/' in u: body = {'vouchers': db['vouchers'], 'profiles': db['members'], 'income': db['income'], 'history': []}.get(u.split('/rest/v1/')[1].split('?')[0], [])
                elif '/object/sign/' in u: body = [{'path': x, 'signedURL': '/object/sign/bills/' + x + '?token=t', 'error': None} for x in json.loads(q.post_data)['paths']] if q.method == 'POST' else None
                else: body = {}
                if body is None: return await route.fulfill(status=200, content_type='image/png', headers=h, body=(R / 'web/assets/icons/icon-192.png').read_bytes())
                await route.fulfill(status=200, content_type='application/json', headers=h, body=json.dumps(body))
            await c.route('https://stub.supabase.co/**', api); await c.route('**/*googleapis.com/**', lambda r: r.fulfill(content_type='text/css', body='')); await c.route('**/*gstatic.com/**', lambda r: r.abort())
            if who: await c.add_init_script("localStorage.setItem('sb-stub-auth-token'," + json.dumps(session('m1', 'm@x.test')) + ")")
            pg = await c.new_page(); pg.on('pageerror', lambda e: c.errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and c.errs.append(m.text)); return c, pg
        errs = []
        c, pg = await ctx(agent='Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile'); await pg.goto(B); await pg.get_by_role('button', name='Sign in with Google').wait_for(); ok('signed out: sign-in only, app offered on Android', await pg.get_by_role('link', name='Get the Android app').count() == 1 and not any('/rest/' in u for _, u in c.calls))
        await pg.goto(B + 'finance/'); await pg.get_by_role('button', name='Sign in with Google').wait_for(); ok('finance page signed out: sign-in only', await pg.locator('main').count() == 0); errs += c.errs
        await pg.goto(B); await pg.evaluate('navigator.serviceWorker.ready'); await pg.wait_for_timeout(500); await pg.reload(); await pg.wait_for_timeout(500); srv.kill(); await asyncio.sleep(.3)
        await pg.reload(); ok('opens with no connection', await pg.get_by_role('button', name='Sign in with Google').count() == 1); srv = subprocess.Popen(['python3', '-m', 'http.server', '8123', '-d', str(t)], stdout=-3, stderr=-3); await asyncio.sleep(1)
        c, pg = await ctx(me(False)); await pg.goto(B); await pg.evaluate('navigator.serviceWorker.ready'); await pg.wait_for_timeout(300); await pg.reload(); await pg.get_by_text('What you spent').wait_for(); await pg.wait_for_timeout(300); ok('no update bar when current', await pg.locator('.update').count() == 0)
        core = t / 'folk-fintech/assets/member.js'; core.write_text(core.read_text().replace('What you spent', 'New screen title')); (t / 'folk-fintech/version.json').write_text('{"v":"2"}'); await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.locator('.update').wait_for()
        await pg.get_by_role('button', name='Update').click(); await pg.get_by_text('New screen title').wait_for(); ok('update button brings the new version, no download', await pg.locator('.update').count() == 0); core.write_text(core.read_text().replace('New screen title', 'What you spent')); errs += c.errs
        c, pg = await ctx(me(False)); await pg.goto(B); await pg.get_by_text('What you spent').wait_for(); ok('member lands on the member side, no finance button', await pg.get_by_role('button', name='Finance').count() == 0); ok('member page asks only for own rows', all('member_id=eq.m1' in u for _, u in c.calls if '/rest/v1/bills' in u) and not any(x in u for _, u in c.calls for x in ('vouchers', 'income', 'profiles')))
        await pg.goto(B + 'finance/'); await pg.get_by_text('Not a finance account').wait_for(); ok('member is turned away from finance', await pg.locator('main').count() == 0); await pg.get_by_role('button', name='Go to the member side').click(); await pg.get_by_text('What you spent').wait_for(); errs += c.errs
        c, pg = await ctx(me(False, 'pending')); await pg.goto(B); await pg.get_by_text('Almost there').wait_for(); ok('new member waits for approval', not any('/rest/v1/bills' in u for _, u in c.calls)); errs += c.errs
        c, pg = await ctx(me(True)); await pg.goto(B); await pg.locator('.steps').wait_for(); ok('finance person is taken to finance', pg.url.endswith('/finance/'))
        ok('all data loads through the real connection', await pg.eval_on_selector_all('.steps b', 'e=>e.map(x=>+x.textContent)') == [3, 1, 2, 1, 1]); await pg.locator('img.thumb').first.wait_for(); ok('private photos load', True)
        await pg.get_by_role('button', name='My spending').click(); await pg.get_by_text('What you spent').wait_for(); await pg.get_by_role('button', name='Finance').click(); await pg.locator('.steps').wait_for(); ok('finance can switch to own spending and back', True)
        await pg.evaluate('navigator.serviceWorker.ready'); await pg.wait_for_timeout(300); shared = await pg.evaluate("async()=>{const f=new FormData();f.append('photo',new File([await (await fetch('../assets/icons/icon-192.png')).blob()],'b.png',{type:'image/png'}));return (await fetch('share',{method:'POST',body:f})).url}")
        await pg.goto(B + 'finance/'); await pg.get_by_text('Whose bill is this?').wait_for(); ok('photo shared from WhatsApp asks whose bill it is', 'ready to attach' in await pg.locator('dialog').inner_text() and shared.endswith('/finance/')); await pg.locator('dialog [data-pick]').first.click(); ok('and is already attached', await pg.locator('dialog [data-preview] img').count() == 1); await pg.get_by_role('button', name='Close').click()
        await pg.evaluate('()=>{window.print=()=>{window._p=(window._p||0)+1}}'); await pg.locator('[data-tab=reports]').click(); await pg.get_by_role('button', name='Print or save as PDF').click(); await printed(pg, 1); await pg.pdf(path='/tmp/report.pdf', format='A4', prefer_css_page_size=False); ok('report prints', 'Money with finance' in await pg.locator('#print').inner_text() or 'Money with finance' in await pg.locator('#print').text_content())
        await pg.locator('[data-tab=bills]').click(); await pg.locator('[data-tab=vouchers]').click(); await pg.locator('[data-voucher]').nth(1).click(); await pg.get_by_role('button', name='Print the bill photos').click(); await printed(pg, 2); await pg.pdf(path='/tmp/photos.pdf', format='A4'); ok('bill photos print', await pg.locator('#print img').count() == 1); errs += c.errs
        await b.close()
    srv.kill(); shutil.rmtree(t); errs = [e for e in errs if 'gstatic' not in e and 'ERR_FAILED' not in e]; ok('no errors, nothing blocked by the security policy ' + str(errs[:3]), not errs); print(sum(res), 'of', len(res), 'passed'); assert all(res)
try: asyncio.run(main())
finally: subprocess.run(['pkill', '-f', 'http.server 8123'])
