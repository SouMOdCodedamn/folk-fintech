"""The real pages, start to finish, with a new member and the finance team in separate browsers.
   python3 tests/live.py             quick run, tests/fake-firebase.js in place of Firebase
   EMULATOR=1 python3 tests/live.py  against the official Firebase emulators, with the real security rules"""
import asyncio, json, os, pathlib, re, shutil, subprocess, tempfile
from playwright.async_api import async_playwright
R = pathlib.Path(__file__).resolve().parent.parent; B = 'http://localhost:8123/folk-fintech/'; EMU = bool(os.environ.get('EMULATOR')); res = []
def ok(name, c): res.append(bool(c)); print('ok  ' if c else 'FAIL', name, flush=True)
db = {'v': 0, 'docs': {}}
def fake(src, kind, ops=None):
    for path, d, *whole in ops or []:
        if d is None: db['docs'].pop(path, None)
        else: db['docs'][path] = d if whole[0] else {**db['docs'][path], **d}
    db['v'] += bool(ops); return db
def serve(t): return subprocess.Popen(['python3', '-m', 'http.server', '8123', '-d', str(t)], stdout=-3, stderr=-3)
async def main():
    t = pathlib.Path(tempfile.mkdtemp()); S = t / 'folk-fintech'; shutil.copytree(R / 'web', S); (S / 'version.json').write_text('{"v":"1","apk":3}')
    (S / 'config.js').write_text("BD.config={firebase:{apiKey:'demo',authDomain:'demo-folk.firebaseapp.com',projectId:'demo-folk',appId:'1'},emulator:true,org:'Folk Fintech',apk:'https://example.com/a.apk'};")
    for f in (S / 'index.html', S / 'finance/index.html'): f.write_text(f.read_text().replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080").replace("frame-src", "frame-src http://127.0.0.1:9099"))
    if not EMU: shutil.copy(R / 'tests/fake-firebase.js', S / 'assets/vendor/firebase.js')
    srv = serve(t); await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); errs = []
        async def ctx(agent=None):
            c = await b.new_context(viewport={'width': 390, 'height': 800}, **({'user_agent': agent} if agent else {}))
            if not EMU: await c.expose_binding('fakeDb', fake)
            await c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(content_type='text/css', body='')); await c.route('https://fonts.gstatic.com/**', lambda r: r.abort())
            pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text)); return pg
        async def login(pg, uid, email, name, staff=False):
            u = {'uid': uid, 'email': email, 'displayName': name, 'staff': staff}
            if EMU: await pg.evaluate("c=>{firebase.auth().signInWithPopup=()=>firebase.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(c))}", json.dumps({'sub': uid, 'email': email, 'email_verified': True, 'name': name}))
            else: await pg.evaluate('u=>{window.__next=u}', u)
            await pg.get_by_role('button', name='Sign in with Google').click()
        async def raw(pg, code): return await pg.evaluate("async()=>{try{await (" + code + ");return 'allowed'}catch(e){return e.code||String(e)}}")

        # nobody signed in
        pg = await ctx('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile'); await pg.goto(B); await pg.get_by_role('button', name='Sign in with Google').wait_for(); ok('signed out: sign-in only, app offered on Android', await pg.get_by_role('link', name='Get the Android app').count() == 1 and await pg.locator('main').count() == 0)
        await pg.goto(B + 'finance/'); await pg.get_by_role('button', name='Sign in with Google').wait_for(); ok('finance page signed out: sign-in only', await pg.locator('main').count() == 0)
        # a bill shared while signed out must still be there after signing in, even if the page reloads on the way
        s = await ctx(); await s.goto(B + 'finance/'); await s.evaluate('navigator.serviceWorker.ready'); await s.wait_for_timeout(500); await s.evaluate("async()=>{const x=new FormData();x.append('photo',new File([await (await fetch('../assets/icons/icon-512.png')).blob()],'b.png',{type:'image/png'}));await fetch('share',{method:'POST',body:x})}")
        kept = "async()=>!!(await (await caches.open('shared')).match(new URL('../shared-bill',location.href).href))"
        await s.goto(B + 'finance/'); await s.reload(); await s.get_by_role('button', name='Sign in with Google').wait_for(); ok('shared photo waits through sign-in', await s.evaluate(kept)); await s.context.close()
        await pg.goto(B); await pg.evaluate('navigator.serviceWorker.ready'); await pg.wait_for_timeout(500); await pg.reload(); await pg.wait_for_timeout(600); srv.kill(); await asyncio.sleep(.3); before = len(errs)
        await pg.reload(); await pg.wait_for_timeout(500); ok('opens with no connection', await pg.get_by_role('button', name='Sign in with Google').count() == 1); del errs[before:]; srv = serve(t); await asyncio.sleep(1)

        await pg.goto(B + '?app=2'); await pg.get_by_text('A new Android app is ready').wait_for(); ok('older Android app is offered the new file', await pg.get_by_role('link', name='Install').get_attribute('href') == 'https://example.com/a.apk')
        await pg.get_by_role('button', name='Later').click(); await pg.reload(); await pg.wait_for_timeout(600); ok('"Later" is respected', await pg.locator('.update').count() == 0); await pg.goto(B + '?app=3'); await pg.wait_for_timeout(600); ok('newest Android app is left alone', await pg.locator('.update').count() == 0)

        # a new member asks to join
        m = await ctx(); await m.goto(B); await m.get_by_role('button', name='Sign in with Google').wait_for(); await login(m, 'asha', 'asha@example.com', 'Asha Rao'); await m.locator('#p-phone').wait_for(); ok('name comes from Google', await m.locator('#p-name').input_value() == 'Asha Rao')
        await m.locator('#p-phone').fill('9000055501'); await m.locator('#p-upi').fill('asha@upi'); await m.get_by_role('button', name='Save').click(); await m.get_by_text('Almost there').wait_for(); ok('new member waits for approval', True)
        f = await ctx(); await f.goto(B); await f.get_by_role('button', name='Sign in with Google').wait_for(); await login(f, 'fin', 'finance@example.com', 'Finance One', True); await f.locator('.steps').wait_for(); ok('finance person is taken to finance', f.url.endswith('/finance/'))

        # finance opens their own spending: they must always find the way back, and never wait for themselves
        await f.get_by_role('button', name='My spending').click(); await f.locator('#p-phone').wait_for(); os.environ.get('SHOT') and await f.screenshot(path=os.environ['SHOT'], full_page=True); ok('own spending asks for details, names the account and offers the way back', await f.get_by_text('Signed in as finance@example.com').count() == 1 and await f.get_by_role('button', name='Go to the finance side').count() == 1)
        await f.locator('#p-phone').fill('9000055502'); await f.get_by_role('button', name='Save').click(); await f.get_by_role('button', name='Report spending').wait_for(); ok('finance does not wait for its own approval', '?me' in f.url)
        await f.locator('[data-me]').click(); await f.get_by_role('button', name='Sign out').click(); await f.get_by_role('button', name='Sign in with Google').wait_for(); await login(f, 'fin', 'finance@example.com', 'Finance One', True); await f.locator('.steps').wait_for(); ok('signing in again leads to finance, not to own spending', f.url.endswith('/finance/'))

        # the same finance person on a slow phone, many times: always the finance side
        s = await ctx('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile'); net = await s.context.new_cdp_session(s); await net.send('Network.enable'); await net.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 300, 'downloadThroughput': 200000, 'uploadThroughput': 100000}); right = 0
        for _ in range(8 if EMU else 2):
            await s.goto(B + '?app=7'); await s.get_by_role('button', name='Sign in with Google').wait_for(); await login(s, 'fin', 'finance@example.com', 'Finance One', True)
            await s.locator('.steps, #p-phone, .err:not(:empty)').first.wait_for(); right += s.url.endswith('/finance/'); await s.get_by_role('button', name='Sign out').click(); await s.get_by_role('button', name='Sign in with Google').wait_for()
        ok(f'slow phone lands on finance every time ({right})', right == (8 if EMU else 2)); await s.context.close()

        await f.locator('[data-tab=people]').click(); await f.get_by_role('button', name='Approve', exact=True).click(); await f.get_by_text('Asking to join').wait_for(state='detached'); ok('finance approves the member', True); await f.locator('[data-tab=work]').click()

        # member reports two things; finance sees them arrive without touching anything
        await m.get_by_role('button', name='Check again').click(); await m.get_by_role('button', name='Report spending').wait_for(); D = m.locator('dialog')
        async def report(kind, what, amount, trip=None):
            await m.get_by_role('button', name='Report spending').click(); await D.get_by_text(kind, exact=True).click()
            if trip: await D.get_by_text(trip[0], exact=True).click(); await D.locator('[name=from]').fill(trip[1]); await D.locator('[name=to]').fill(trip[2])
            await D.locator('[name=purpose]').fill(what); await D.locator('[name=amount]').fill(amount); await D.locator('[name=date]').fill(await m.evaluate('BD.today()')); await D.get_by_role('button', name='Send report').click(); await D.wait_for(state='detached')
        await report('Travel', 'Fuel for pickup', '500', ('Petrol', 'Centre', 'Market')); await report('Grocery', 'Rice', '320.50')
        for _ in range(40):
            if await f.locator('.steps b').first.inner_text() == '2': break
            await f.wait_for_timeout(100)
        ok('reports reach finance live', await f.locator('.steps b').first.inner_text() == '2')
        await m.goto(B + 'finance/'); await m.get_by_text('Not a finance account').wait_for(); ok('member is turned away from finance', await m.locator('main').count() == 0); await m.get_by_role('button', name='Go to the member side').click(); await m.get_by_text('What you spent').wait_for()

        # the bill photo is shared from WhatsApp
        await f.evaluate('navigator.serviceWorker.ready'); await f.wait_for_timeout(300); await f.evaluate("async()=>{const x=new FormData();x.append('photo',new File([await (await fetch('../assets/icons/icon-512.png')).blob()],'b.png',{type:'image/png'}));await fetch('share',{method:'POST',body:x})}")
        await f.goto(B + 'finance/'); E = f.locator('dialog'); await f.get_by_text('Whose bill is this?').wait_for(); await E.locator('.item', has_text='Fuel').locator('button').click(); ok('shared photo is attached to the chosen report', await E.locator('[data-preview] img').count() == 1); ok('and is not offered twice', not await f.evaluate(kept))
        await E.get_by_role('button', name='Bill received').click(); await E.get_by_role('button', name='Approve').wait_for(); await E.locator('.photo img').wait_for(); ok('photo saved and shown', True); await E.locator('[name=amount]').fill('480'); await E.get_by_role('button', name='Approve').click(); await E.wait_for(state='detached')
        await f.locator('[data-step=pay]').click(); await f.get_by_role('button', name='Mark as paid').click(); await E.locator('[name=ref]').fill('UTR9'); await E.get_by_role('button', name='Save payment').click(); await E.wait_for(state='detached')
        await f.locator('[data-step=voucher]').click(); await f.locator('img.thumb').first.wait_for(); ok('small picture shows in the list', True); await f.get_by_role('button', name='Write travel voucher').click(); await E.locator('[name=no]').fill('BK/41'); await E.get_by_role('button', name='Save voucher').click(); await E.get_by_role('button', name='Mark as claimed').click(); await E.wait_for(state='detached')
        await f.locator('[data-step=receive]').click(); await f.locator('[data-voucher]').click(); await E.get_by_role('button', name='Money received').click(); await E.wait_for(state='detached')
        await f.locator('[data-tab=income]').click(); await f.get_by_role('button', name='Add money', exact=True).click(); await E.get_by_text('Matchless Gifts', exact=True).click(); await E.locator('[name=amount]').fill('750'); await E.get_by_role('button', name='Add money').click(); await E.wait_for(state='detached')
        await f.reload(); await f.locator('.steps').wait_for(); got = await f.locator('.cover h1, .sum3 dd').all_inner_texts(); ok('after a reload the money adds up ' + str(got), got == ['₹750', '₹750', '₹480', '₹480', '₹0'])
        ok('one report still waits for its bill', await f.locator('.steps b').all_inner_texts() == ['1', '0', '0', '0', '0'])
        await f.locator('[data-tab=bills]').click(); await f.locator('[data-bill]', has_text='Fuel').click(); await E.locator('summary').click(); await E.get_by_text('Reported in the app').wait_for(); h = await E.locator('[data-history]').inner_text(); ok('history is complete', all(x in h for x in ('Bill received on WhatsApp', 'Approved for ₹480', 'Paid back by UPI', 'Put on voucher BK/41', 'money received'))); await E.get_by_role('button', name='Close').click()

        # member sees the result, and nothing of finance
        await m.locator('.item', has_text='Fuel').get_by_text('Paid back').wait_for(); ok('member sees "Paid back" live', True); await m.locator('.item', has_text='Fuel').locator('button').click(); tx = await D.inner_text(); ok('with the reference, not the voucher', 'UTR9' in tx and 'BK/41' not in tx); await D.locator('.photo img').wait_for(); ok('and the photo of the bill', True); await D.get_by_role('button', name='Close').click()
        if EMU:
            for c in ('vouchers', 'income', 'notes', 'history', 'members', 'bills'): ok(f'member cannot read {c}', await raw(m, f"firebase.firestore().collection('{c}').get()") == 'permission-denied')
            bid = await m.locator('.item', has_text='Rice').locator('button').get_attribute('data-bill'); ok('member cannot approve own report', await raw(m, f"firebase.firestore().doc('bills/{bid}').update({{status:'verified',bill_via:'hand',approved_amount:320}})") == 'permission-denied')
        o = await ctx(); await o.goto(B); await o.get_by_role('button', name='Sign in with Google').wait_for(); await login(o, 'ravi', 'ravi@example.com', 'Ravi Patel'); await o.locator('#p-phone').wait_for(); await o.locator('#p-phone').fill('9000055502'); await o.get_by_role('button', name='Save').click(); await o.get_by_text('Almost there').wait_for()
        if EMU: bid = await f.locator('[data-bill]', has_text='Fuel').first.get_attribute('data-bill'); ok('another member cannot open her bill', await raw(o, f"firebase.firestore().doc('bills/{bid}').get()") == 'permission-denied')

        # finance adds their own bill, with its photo, and takes it through the usual steps
        await f.locator('[data-tab=work]').click(); await f.get_by_role('button', name='Add my bill').click(); await E.get_by_text('Added as Finance One').wait_for(); await E.get_by_text('Travel', exact=True).click(); await E.get_by_text('Bus', exact=True).click(); await E.locator('[name=from]').fill('Centre'); await E.locator('[name=to]').fill('Bank'); await E.locator('[name=purpose]').fill('Deposit cash'); await E.locator('[name=amount]').fill('60'); await E.locator('[name=date]').fill(await f.evaluate('BD.today()'))
        await E.locator('[name=photo]').set_input_files(str(R / 'web/assets/icons/icon-512.png')); await E.get_by_role('button', name='Add it').click(); await E.get_by_role('button', name='Approve').wait_for(); await E.locator('.photo img').wait_for(); ok('own bill is added with its photo and opens for approval', await f.get_by_role('dialog', name='Finance One, ₹60').count() == 1); await f.locator('dialog[aria-label="Add my bill"]').wait_for(state='detached')
        await E.get_by_role('button', name='Approve').click(); await E.wait_for(state='detached'); await f.locator('[data-step=pay]').click(); ok('own bill waits to be paid back', await f.locator('.group', has_text='Finance One').get_by_text('Deposit cash').count() == 1)

        # switching sides, printing, updating
        await f.get_by_role('button', name='My spending').click(); await f.get_by_role('button', name='Report spending').wait_for(); ok('own bill is listed under My spending', await f.locator('.item', has_text='Deposit cash').count() == 1); await f.locator('[data-fin]').click(); await f.locator('.steps').wait_for(); ok('finance can open the member side and come back', True)
        await f.evaluate('()=>{window.print=()=>{window._p=(window._p||0)+1}}'); await f.locator('[data-tab=reports]').click(); await f.get_by_role('button', name='Print or save as PDF').click(); await f.wait_for_timeout(700); await f.pdf(path='/tmp/report.pdf', format='A4'); ok('report prints', 'Money with finance' in await f.locator('#print').text_content() and await f.evaluate('window._p') == 1)
        await f.locator('[data-tab=bills]').click(); await f.locator('[data-tab=vouchers]').click(); await f.locator('[data-voucher]').click(); await f.get_by_role('button', name='Print the bill photos').click(); await f.wait_for_timeout(700); await f.pdf(path='/tmp/photos.pdf', format='A4'); ok('bill photos print', await f.locator('#print img').count() == 1 and await f.evaluate('window._p') == 2)
        await m.goto(B); await m.get_by_text('What you spent').wait_for(); await m.wait_for_timeout(400); ok('no update bar when current', await m.locator('.update').count() == 0); src = S / 'assets/member.js'; src.write_text(src.read_text().replace('What you spent', 'New screen title')); (S / 'version.json').write_text('{"v":"2","apk":3}'); await m.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await m.locator('.update').wait_for()
        await m.get_by_role('button', name='Update').click(); await m.get_by_text('New screen title').wait_for(); ok('update button brings the new version, no download', await m.locator('.update').count() == 0)
        await m.locator('[data-me]').click(); await m.get_by_role('button', name='Sign out').click(); await m.get_by_role('button', name='Sign in with Google').wait_for(); ok('sign out', True); await b.close()
    srv.kill(); shutil.rmtree(t); bad = [e for e in errs if 'gstatic' not in e and 'ERR_FAILED' not in e and not (EMU and re.search('403|400', e))]; ok('no errors, nothing blocked by the security policy ' + str(bad[:3]), not bad); print(sum(res), 'of', len(res), 'passed'); assert all(res)
try: asyncio.run(main())
finally: subprocess.run(['pkill', '-f', 'http.server 8123'])
