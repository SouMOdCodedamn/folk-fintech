# Asks the page on the virtual phone what address it is on and whether the shared photo arrived, then removes the photo so the next try is honest.
import json, subprocess, urllib.request, websocket
subprocess.run(['adb', 'forward', 'tcp:9222', 'localabstract:chrome_devtools_remote'], check=True)
tabs = [t for t in json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/list')) if t['type'] == 'page']
JS = """(async () => { const c = await caches.open('shared'), key = new URL('/folk-fintech/shared-bill', location.href).href, r = await c.match(key);
  const b = r && await r.blob(); if (r) await c.delete(key); return JSON.stringify({ at: location.href, heading: document.querySelector('h1')?.textContent, photo: b ? b.type + ' ' + b.size + ' bytes' : 'none', fullscreen: matchMedia('(display-mode: standalone)').matches }) })()"""
for t in tabs:
    if 'folk-fintech' not in t['url']: print('other tab', t['url']); continue
    ws = websocket.create_connection(t['webSocketDebuggerUrl'], suppress_origin=True, timeout=20)
    ws.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': JS, 'awaitPromise': True, 'returnByValue': True}}))
    while (m := json.loads(ws.recv())).get('id') != 1: pass
    print(m['result']['result'].get('value', m))
