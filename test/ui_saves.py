# Saves: five slots, reload mid-meet, delete, backup code round trip, old save import, cloud sync, damaged storage
from uilib import *
def new(p, i, mode, diff='normal', tut=''): 
    p.tap('slot', v=i); p.tap('mode', v=mode); p.tap('diff', v=diff); p.tap('tuto'); p.tap('start', v=tut); p.p.wait_for_timeout(100)
SWIM = '!!LC.Career && typeof LC.Career.newCareer === "function"'
with sync_playwright() as pw:
    p = Phone(pw, '844'); p.tap('slots'); two = p.js(SWIM); M = ['swim' if two and i % 2 == 0 else 'coach' for i in range(5)]
    for i in range(5):
        new(p, i, M[i], ['easy', 'normal', 'hard'][i % 3]); p.tap('open', id='menu'); p.tap('quit')
    p.shot('slots5'); p.p.reload(); p.p.wait_for_timeout(400); p.tap('slots') if p.has('slots') else 0; a = p.js('JSON.stringify(LC.UI.db.slots)'); p.p.reload(); p.p.wait_for_timeout(400); assert a == p.js('JSON.stringify(LC.UI.db.slots)')
    p.tap('slots'); p.tap('slot', v=1); p.tap('open', id='setup'); p.tap('startmeet'); p.tap('quick'); p.tap('quick'); i = p.js('LC.UI.state.meetRun.i'); p.p.reload(); p.p.wait_for_timeout(300); p.tap('slots'); p.tap('slot', v=1)
    assert p.js('LC.UI.route.name') == 'race' and p.js('LC.UI.state.meetRun.i') == i == 2; p.tap('open', id='menu')
    p.tap('open', id='backup'); p.shot('backup'); p.tap('makecode'); p.p.wait_for_timeout(400); p.shot('code'); code = p.js("document.getElementById('code').value"); keep = p.js('JSON.stringify(LC.UI.db.slots)'); p.tap('close'); p.tap('back'); p.tap('quit')
    p.tap('delmode'); p.shot('delete'); p.tap('slot', v=0); p.shot('delask'); p.tap('yes'); assert p.js('LC.UI.db.slots[0]') is None; p.tap('delmode')
    p.p.reload(); p.p.wait_for_timeout(300); assert p.js('LC.UI.db.slots[0]') is None and p.js('!!LC.UI.db.slots[1]')
    p.tap('slots'); p.tap('slot', v=1); p.tap('open', id='menu'); p.tap('open', id='backup'); p.tap('pastecode'); p.p.fill('#code', 'rubbish'); p.tap('usecode'); p.p.wait_for_timeout(200); assert p.has('usecode')
    p.p.fill('#code', code[:50] + '\n' + code[50:]); p.shot('paste'); p.tap('usecode'); p.p.wait_for_timeout(400)
    import re; strip = lambda s: re.sub(r'"savedAt":\d+', '', s); assert strip(keep) == strip(p.js('JSON.stringify(LC.UI.db.slots)')); print('slots, reload, delete, backup ok', len(code)); one = p.js('JSON.stringify(LC.UI.db.slots[1].S)'); sheet(p.shots, f'{OUT}/saves.png'); p.close()
    # old coach-only save
    old = json.dumps({'json': one, 'savedAt': 1700000000000}); p = Phone(pw, '740', init=f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('lane4.save.v1',{json.dumps(old)})}}")
    assert p.js('LC.UI.db.slots[0].mode') == 'coach'; p.tap('slots'); p.tap('slot', v=0); assert p.js('LC.UI.route.name') == 'race'; p.tap('open', id='menu'); p.tap('quit'); p.tap('delmode'); p.tap('slot', v=0); p.tap('yes'); p.p.reload(); p.p.wait_for_timeout(300); assert p.js('LC.UI.db.slots[0]') is None; print('old save ok'); p.close()
    # cloud: newer copy wins on the title screen, writes only after the read, conflict while playing asks
    cloud = lambda at, delay: "window.__w=[];window.claude={use:async k=>k==='user'?{id:async()=>'u1'}:{doc:p=>({get:async()=>{await new Promise(r=>setTimeout(r,%d));window.__read=1;return p.endsWith('/slots')?{exists:true,data:()=>({json:%s,savedAt:%s})}:{exists:false}},set:async o=>{window.__w.push([p,window.__read,o.savedAt])}})}};" % (delay, json.dumps(json.dumps({'slots': [None, None, {'mode': 'coach', 'name': 'Cloud', 'difficulty': 'easy', 'savedAt': 5, 'S': json.loads(one)}, None, None], 'settings': {'sound': False}})), at)
    p = Phone(pw, '740', init=cloud('Date.now()', 50)); assert p.js('LC.UI.db.slots[2].name') == 'Cloud'; p.tap('slots'); new(p, 0, 'coach'); p.p.wait_for_timeout(3400); w = p.js('__w'); assert w and all(x[1] for x in w) and w[0][0] == 'data/users/u1/slots', w; p.close()
    p = Phone(pw, '740', init=cloud('Date.now()+1e9', 1500)); p.tap('slots'); new(p, 0, 'coach'); p.p.wait_for_timeout(1500); assert not p.js('__w'); p.shot('newer'); p.tap('usecloud'); assert p.js('LC.UI.db.slots[2].name') == 'Cloud' and p.js('LC.UI.db.slots[0]') is None; print('cloud ok'); p.close()
    p = Phone(pw, '740', init="Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})"); p.tap('slots'); new(p, 0, 'coach'); assert p.js('LC.UI.route.name') == 'home'; p.close()
    p = Phone(pw, '740', init="localStorage.setItem('lane4.slots.v2','{\"slots\":[{\"mode\":\"coach\",\"S\":{}},3,null],\"settings\":4}')"); p.tap('slots'); print('damaged slot shows', p.js("document.querySelectorAll('.slot').length")); p.tap('slot', v=0); p.close()
