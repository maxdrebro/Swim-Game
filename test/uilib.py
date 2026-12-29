# Helpers for the UI tests: serves the game, opens phones of the spec's sizes, checks layout, builds contact sheets.
import http.server, threading, functools, os, json
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/index.html'
OUT = '/tmp/ui'; os.makedirs(OUT, exist_ok=True)
SIZES = {'667': (667, 331), '740': (740, 360), '844': (844, 390), '932': (932, 430), 'rot': (390, 844), 'pc': (1280, 800)}
CHECK = '''() => { const bad = [], vis = e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed';
 const B = document.getElementById('body'), P = document.getElementById('pop'), pop = !P.hidden, root = pop ? P : document.getElementById('app'), W = document.body.clientWidth, H = document.body.clientHeight;
 const s = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gs')) || 1, rot = document.documentElement.classList.contains('rot');
 const box = e => { const r = e.getBoundingClientRect(); return rot ? { l: r.top / s, r: r.bottom / s, t: (innerWidth - r.right) / s, b: (innerWidth - r.left) / s } : { l: r.left / s, r: r.right / s, t: r.top / s, b: r.bottom / s }; };
 for (const e of root.querySelectorAll('*')) { if (!vis(e)) continue; const n = (e.className || e.tagName) + ':' + (e.textContent || '').trim().slice(0, 30);
  if (e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).display !== 'inline') bad.push('clip ' + n);
  const q = box(e); if (q.l < -1 || q.r > W + 1) bad.push('out ' + n);
  if (e.tagName === 'BUTTON' && !e.closest('.plan') && !e.closest('.tip') && !e.closest('#head .seg') && (e.offsetHeight < 43 || e.offsetWidth < 43)) bad.push('small ' + n);
  if (e.matches('.tile,.btn,.seg button') && e.scrollHeight > e.clientHeight + 2) bad.push('tall ' + n); }
 const junk = root.textContent.match(/undefined|NaN|\[object|null/); if (junk) bad.push('JUNK ' + root.textContent.slice(Math.max(0, junk.index - 30), junk.index + 20));
 const v = B.scrollHeight - B.clientHeight; if (!pop && v > 2) bad.push('SCROLL ' + v); if (pop && P.scrollHeight > P.clientHeight + 2) bad.push('POPSCROLL'); 
 for (const e of root.querySelectorAll('.split,.split>*,.g2,.g3,.g4')) { if (e.scrollHeight > e.clientHeight + 3 && e.clientHeight) bad.push('over ' + (e.scrollHeight - e.clientHeight) + ' ' + e.textContent.trim().slice(0, 25)); }
 return [...new Set(bad)].slice(0, 8); }'''
class Phone:
    def __init__(s, pw, size='740', init=None, dsf=None):
        w, h = SIZES[size]; s.size = size; s.pc = size == 'pc'; s.errors = []; s.shots = []
        s.b = pw.chromium.launch(); s.ctx = s.b.new_context(viewport={'width': w, 'height': h}, has_touch=not s.pc, is_mobile=not s.pc, device_scale_factor=dsf or (1 if s.pc else 2))
        if init: s.ctx.add_init_script(init)
        s.p = s.ctx.new_page(); s.p.on('console', lambda m: s.errors.append(m.text[:300]) if m.type == 'error' and 'icon-180' not in str(m.location) else None); s.p.on('pageerror', lambda e: s.errors.append('PAGE ' + str(e)[:400] + str(getattr(e, 'stack', ''))[:300]))
        s.p.goto(URL); s.p.wait_for_timeout(500)
    def js(s, c, *a): return s.p.evaluate(c, *a)
    def tap(s, a, **d): # click the button through the DOM, like a finger would
        sel = f'[data-a="{a}"]' + ''.join(f'[data-{k}="{v}"]' for k, v in d.items())
        ok = s.js('''sel => { const L = [...document.querySelectorAll(sel)].filter(e => !e.disabled && e.offsetParent !== null), pop = document.getElementById('pop'); const e = pop.hidden ? L[0] : L.find(x => pop.contains(x)); if (!e) return false; e.click(); return true; }''', sel)
        if not ok: raise Exception(f'no button {sel} on {s.js("LC.UI.route.name")}')
    def has(s, a, **d): return s.js('sel => [...document.querySelectorAll(sel)].some(e => !e.disabled && e.offsetParent !== null)', f'[data-a="{a}"]' + ''.join(f'[data-{k}="{v}"]' for k, v in d.items()))
    def shot(s, name, check=True):
        s.p.wait_for_timeout(420); f = f'{OUT}/{s.size}-{name}.png'; s.p.screenshot(path=f); s.shots.append(f)
        if check:
            b = s.js(CHECK)
            if b: print(s.size, name, b)
    def close(s):
        if s.errors: print(s.size, 'ERRORS', s.errors[:6])
        s.b.close()
def sheet(files, out, cols=3, w=620):
    ims = []
    for f in files:
        i = Image.open(f).convert('RGB')
        if i.height > i.width: i = i.rotate(90, expand=True)
        ims.append(i.resize((w, round(i.height * w / i.width)), Image.LANCZOS))
    h = max(i.height for i in ims); rows = -(-len(ims) // cols); S = Image.new('RGB', (cols * (w + 8), rows * (h + 8)), '#888')
    for k, i in enumerate(ims): S.paste(i, (k % cols * (w + 8), k // cols * (h + 8)))
    S.save(out)
