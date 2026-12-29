# Full coach and swimmer careers through the buttons, with reloads: python3 test/ui_play.py coach|swim [difficulty] [seasons]
import sys
from uilib import *
MODE, DIFF, N = sys.argv[1], (sys.argv[2:] or ['normal'])[0], int((sys.argv[3:] or ['1'])[0])
def step(p, seen, n):
    r = p.js('LC.UI.route.name'); s = p.js('(()=>{const S=LC.UI.state;return S&&[S.season,S.week,S.phase]})()')
    if not p.js("document.getElementById('pop').hidden"):
        for a in ['nameok', 'close', 'week', 'open', 'lessonend', 'yes']:
            if p.has(a): shot(p, seen, 'pop-' + r); p.tap(a); return s
        p.p.wait_for_timeout(150); return s
    if not p.js("document.getElementById('race').hidden"): # skip through the pause menu
        p.p.wait_for_timeout(200); p.js('''() => { const b = [...document.querySelectorAll('#race button')], f = t => b.find(x => x.textContent.trim().startsWith(t)); (f('Skip to result') || document.querySelector('.rv-cont') || document.querySelector('.rv-pause'))?.click(); }'''); p.p.wait_for_timeout(700); return s
    shot(p, seen, r)
    main = p.js("document.querySelector('#foot .btn.go:not([disabled])')?.dataset.a")
    if r == 'home' and p.js("LC.UI.state.inbox.some(m=>!m.done)") and n % 3 == 0: p.tap('open', id='inbox'); shot(p, seen, 'inbox'); p.tap('answer') if p.has('answer') else p.tap('home'); return s
    if r == 'inbox' and p.has('answer'): p.tap('answer'); return s
    if r == 'race' and n % 11: p.tap('quick') if p.has('quick') else p.js("document.querySelector('#foot .btn.go').click()"); return s
    if r == 'train' and p.has('dotrain'): p.tap('dotrain', id=['sprint', 'stroke', 'rest', 'walls'][n % 4]) if p.has('dotrain', id='sprint') else p.tap('dotrain'); return s
    if r == 'offers' and p.has('offer', v=0): p.tap('offer', v=0)
    if r == 'career': return None
    p.js("document.querySelector('#foot .btn.go:not([disabled])').click()"); return s
def shot(p, seen, r):
    if r not in seen: seen.add(r); p.shot('play-' + r)
if __name__ == '__main__':
    with sync_playwright() as pw:
        p = Phone(pw, '740', init='window.__t=1'); p.tap('slots'); p.tap('slot', v=2); p.tap('mode', v=MODE); p.tap('diff', v=DIFF); p.tap('tuto'); p.tap('start', v='')
        seen = set(); n = 0; reloads = 0; s = None
        while n < 420 * N:
            n += 1; s = step(p, seen, n)
            if s is None or s and s[0] > N: break
            if s and s[2] == 'meet' and n % 40 == 7 or n % 90 == 0:
                a = p.js("JSON.stringify([LC.UI.state.season,LC.UI.state.week,LC.UI.state.phase,LC.UI.state.meetRun&&LC.UI.state.meetRun.i])"); p.p.reload(); p.p.wait_for_timeout(300); p.tap('slots'); p.tap('slot', v=2)
                b = p.js("JSON.stringify([LC.UI.state.season,LC.UI.state.week,LC.UI.state.phase,LC.UI.state.meetRun&&LC.UI.state.meetRun.i])"); assert a == b, (a, b); reloads += 1
            p.p.wait_for_timeout(40)
        print(MODE, DIFF, 'steps', n, 'reloads', reloads, 'at', s, 'size', p.js("localStorage.getItem('lane4.slots.v2').length"))
        sheet(p.shots, f'{OUT}/play-{MODE}.png'); p.close()
