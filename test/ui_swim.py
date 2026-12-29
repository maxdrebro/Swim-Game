# Walks the swimmer screens: python3 test/ui_swim.py 740
import sys
from uilib import *
size = sys.argv[1] if len(sys.argv) > 1 else '740'
with sync_playwright() as pw:
    p = Phone(pw, size); p.tap('slots'); p.tap('slot', v=3); p.tap('mode', v='swim'); p.tap('diff', v='normal'); p.tap('tuto'); p.tap('start', v=''); p.shot('shome')
    for x in ['me', 'rivals', 'inbox', 'trophies', 'menu']: p.tap('open', id=x); p.shot('s' + x); p.tap('back')
    p.tap('open', id='me'); p.tap('open', id='times'); p.shot('stimes'); p.tap('back'); p.tap('back')
    p.tap('open', id='train'); p.shot('strain'); p.tap('dotrain'); p.shot('strained')
    for _ in range(9):
        if p.has('close'): p.tap('close')
        if p.has('open', id='enter'): break
        if p.has('week'): p.tap('week')
        elif p.has('close'): p.tap('close')
        elif p.has('open', id='train'): p.tap('open', id='train'); p.tap('dotrain')
        p.p.wait_for_timeout(60)
    p.tap('open', id='enter'); p.shot('senter'); p.tap('swimstart'); p.shot('srace'); p.tap('quick'); p.shot('sraced')
    for _ in range(9):
        if p.has('meetdone'): break
        p.tap('nextrace') if p.has('nextrace') else p.tap('quick')
    p.tap('meetdone'); p.shot('sresults'); sheet(p.shots, f'{OUT}/swim-{size}.png'); p.close()
