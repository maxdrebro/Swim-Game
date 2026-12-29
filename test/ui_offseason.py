# Close and reopen the game at every end-of-season screen
import sys;sys.argv=['x','swim','hard','1']
import ui_play as U
from uilib import *
with sync_playwright() as pw:
  for mode in('swim','coach'):
    p=Phone(pw,'740');p.tap('slots');p.tap('slot',v=2);p.tap('mode',v=mode);p.tap('diff',v='hard');p.tap('tuto');p.tap('start',v='');seen=set(['home','race','enter','setup','raced']);n=0;done=set()
    while n<900:
        n+=1
        if p.js("LC.UI.state.phase=='offseason'&&LC.UI.route.name=='results'") and 'res' not in done:
            done.add('res');p.p.reload();p.p.wait_for_timeout(300);p.tap('slots');p.tap('slot',v=2);print(mode,'reload at last results ->',p.js('LC.UI.route.name'),repr(p.js("document.getElementById('foot').innerText")));p.shot('se-'+mode,False)
        s=U.step(p,seen,n)
        if s is None or s[0]>1: break
        r=p.js('LC.UI.route.name')
        if s[2]=='offseason' and r not in done:
            done.add(r);p.p.reload();p.p.wait_for_timeout(300);p.tap('slots');p.tap('slot',v=2);print(mode,'reload at',r,'->',p.js('LC.UI.route.name'),repr(p.js("document.getElementById('foot').innerText")),p.js("document.getElementById('pop').hidden"))
    print(mode,n,s,p.errors);p.shot('st-'+mode,False);p.close()
