# Walks the coach screens (python3 test/ui_shots.py 740) and leaves pictures and contact sheets in /tmp/ui
import sys
from uilib import *
size = sys.argv[1] if len(sys.argv) > 1 else '740'
with sync_playwright() as pw:
    p = Phone(pw, size); p.p.wait_for_timeout(500); p.shot('title', False)
    p.tap('open', id='practice'); p.shot('practice'); p.tap('back'); p.tap('slots'); p.shot('slots')
    p.tap('slot', v=0); p.shot('new1'); p.tap('mode', v='swim'); p.shot('new2s'); p.tap('diff', v='normal'); p.shot('new3s'); p.tap('name'); p.shot('name'); p.tap('nameok'); p.tap('tuto'); p.shot('new4')
    for _ in range(3): p.tap('back')
    p.tap('mode', v='coach'); p.shot('new2c'); p.tap('diff', v='normal'); p.shot('new3c'); p.tap('tuto'); p.tap('start', v=''); p.shot('chome')
    sheet(p.shots, f'{OUT}/sheet1-{size}.png'); p.shots = []
    for x in ['team', 'recruit', 'build', 'inbox', 'trophies', 'menu']: p.tap('open', id=x); p.shot('c' + x); p.tap('back')
    p.tap('open', id='team'); p.tap('open', id='swimmer'); p.shot('cswimmer'); p.tap('back'); p.tap('back')
    p.js("LC.UI.open('train')"); p.shot('ctrain'); p.tap('effort', v=3); p.tap('train'); p.shot('ctrained'); p.tap('open', id='setup'); p.shot('csetup'); p.tap('event'); p.shot('cevent'); p.tap('back')
    p.tap('startmeet'); p.shot('crace'); p.tap('tipok'); p.shot('cplan'); p.tap('tab', v='lanes'); p.shot('clanes'); p.tap('quick'); p.tap('tab', v='last'); p.shot('clast'); p.tap('tab', v='score'); p.shot('cscore')
    for _ in range(40):
        r = p.js("(()=>{const r=LC.Core.nextRace(LC.UI.state);return r&&LC.EVENTS[r.event].relay})()")
        if r: break
        p.tap('quick') if p.has('quick') else p.tap('skipto'); p.p.wait_for_timeout(400)
    p.shot('crelay'); p.tap('simrest'); p.tap('yes'); p.p.wait_for_timeout(3000); p.shot('cresults')
    sheet(p.shots, f'{OUT}/sheet2-{size}.png'); p.close()
