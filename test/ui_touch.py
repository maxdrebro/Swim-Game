# Real finger taps on an upright phone (turned game), typing a name upright, swipe scrolling
from uilib import *
with sync_playwright() as pw:
    p = Phone(pw, 'rot')
    def t(sel): r = p.p.locator(sel).first.bounding_box(); p.p.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); p.p.wait_for_timeout(250)
    t('.all'); t('[data-a=slot][data-v="1"]'); t('[data-v=swim]'); t('[data-v=easy]'); t('[data-a=name]'); print('upright while typing', not p.js("document.documentElement.classList.contains('rot')")); p.shot('typing')
    p.p.fill('#n1', 'Ola'); p.p.keyboard.press('Enter'); p.p.wait_for_timeout(300); assert p.js("LC.UI.route.args.first") == 'Ola' and p.js("document.documentElement.classList.contains('rot')")
    t('[data-a=tuto]'); t('[data-a=start][data-v=""]'); assert p.js('LC.UI.route.name') == 'home'
    t('[data-id=trophies]'); p.js("LC.UI.state.trophies=Array.from({length:30},(_,i)=>({season:i,meet:'Cup '+i,event:'F100free',place:1}));LC.UI.draw()")
    c = p.ctx.new_cdp_session(p.p); T = lambda k, x: c.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x, 'y': 400}]})
    T('touchStart', 120)
    for x in range(140, 300, 20): T('touchMove', x)
    T('touchEnd', 0); p.p.wait_for_timeout(300); print('scrolled', p.js("document.getElementById('body').scrollTop")); p.close()
