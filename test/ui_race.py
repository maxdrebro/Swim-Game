# Real races through the menus: tutorial yes (and the strokes lesson), swim, watch on auto, leave race, reload mid-meet, practice again, coach race
import sys
from uilib import *
size = sys.argv[1] if len(sys.argv) > 1 else '740'
CLICK = '''t => { const b = [...document.querySelectorAll('#race button')].find(x => x.textContent.trim().startsWith(t) && x.offsetParent !== null); if (!b) return false; b.click(); return true; }'''
INFO = "[...document.querySelectorAll('#race button')].map(b=>b.textContent.trim()).join('|')"
def menu(p, t):
    for _ in range(4):
        p.js("document.querySelector('.rv-pause')?.click()"); p.p.wait_for_timeout(200); ok = p.js(CLICK, t)
        if ok: break
    assert ok, (t, p.js(INFO)); p.p.wait_for_timeout(300)
def cont(p, t):
    for _ in range(30):
        p.p.wait_for_timeout(300)
        if p.js(CLICK, t): p.p.wait_for_timeout(200); return
    raise Exception('no ' + t + ' in ' + p.js(INFO))
racing = lambda p: not p.js("document.getElementById('race').hidden")
with sync_playwright() as pw:
    p = Phone(pw, size); p.tap('slots'); p.tap('slot', v=0); p.tap('mode', v='swim'); p.tap('diff', v='easy'); p.tap('tuto'); p.tap('start', v='1'); p.p.wait_for_timeout(1200); assert racing(p); p.shot('r-tutor', False)
    menu(p, 'Skip tutorial'); assert not racing(p); p.shot('r-offer'); p.tap('lessonmore'); p.p.wait_for_timeout(800); p.shot('r-strokes', False); menu(p, 'Skip tutorial'); assert p.js('LC.UI.route.name') == 'home'
    for _ in range(9):
        if p.has('close'): p.tap('close')
        if p.has('open', id='enter') and not p.has('week'): break
        if p.has('week'): p.tap('week')
        elif p.has('open', id='train'): p.tap('open', id='train'); p.tap('dotrain')
        p.p.wait_for_timeout(60)
    p.tap('open', id='enter'); p.tap('swimstart'); p.tap('run'); p.p.wait_for_timeout(1500); assert racing(p); p.shot('r-swim', False); menu(p, 'Leave race'); assert not racing(p) and p.js('LC.UI.route.name') == 'race'
    p.p.reload(); p.p.wait_for_timeout(300); p.tap('slots'); p.tap('slot', v=0); p.tap('autoswim'); p.p.wait_for_timeout(1500); p.shot('r-auto', False); menu(p, 'Skip to result'); p.p.wait_for_timeout(600); p.shot('r-board', False); cont(p, 'Continue'); assert p.js('LC.UI.route.name') == 'raced'; p.shot('r-raced')
    p.tap('nextrace') if p.has('nextrace') else p.tap('meetdone'); p.tap('open', id='menu'); p.tap('quit'); p.tap('back')
    p.tap('open', id='practice'); p.tap('pr', v='st:back'); p.tap('practice'); p.p.wait_for_timeout(500); menu(p, 'Skip to result'); cont(p, 'Race again'); assert racing(p); p.p.wait_for_timeout(300); menu(p, 'Skip to result'); cont(p, 'Menu'); assert not racing(p) and p.js('LC.UI.route.name') == 'practice'; p.tap('practice'); p.p.wait_for_timeout(300); menu(p, 'Back to menu'); assert not racing(p); p.tap('back')
    p.tap('slots'); p.tap('slot', v=1); p.tap('mode', v='coach'); p.tap('diff', v='hard'); p.tap('tuto'); p.tap('start', v='1'); p.p.wait_for_timeout(800); p.shot('r-coachtut', False); menu(p, 'Skip tutorial'); p.tap('open', id='setup'); p.tap('startmeet'); p.p.wait_for_timeout(200); p.shot('r-hardplan'); p.tap('run'); p.p.wait_for_timeout(1500); p.shot('r-coach', False); menu(p, 'Skip to result'); cont(p, 'Continue'); assert p.js('LC.UI.state.meetRun.i') == 1
    print(size, 'races ok'); sheet(p.shots, f'{OUT}/race-{size}.png'); p.close()
