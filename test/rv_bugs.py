# Regression checks for the race screen: python3 test/rv_bugs.py
import os;exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rv.py')).read());N=[]
def s_(g,n): shot(g,n);N.append(n)
HOLD="e=>e.dispatchEvent(new PointerEvent('pointerdown',{pointerId:7,bubbles:true,cancelable:true}))"; UP="()=>window.dispatchEvent(new PointerEvent('pointerup',{pointerId:7}))"
with sync_playwright() as p:
    # 1 false start, pause, skip
    b,g=page(p,'ev=M100free');g.wait_for_function('V.sim.phase=="marks"');g.locator('.sw-pad.sw-l').tap();g.wait_for_timeout(200);g.locator('.rv-pause').tap();g.wait_for_timeout(100);print('1 menu while false start (0):',g.locator('.rv-menu').count());g.wait_for_timeout(2500);print('  restarted:',g.locator('.sw-false').count()==0,g.locator('.rv-pause').count());b.close()
    # 2 pause under water
    b,g=page(p,'ev=M100free');g.evaluate("()=>{window.q=[];const S=V.sim}");g.wait_for_function('V.sim.phase=="racing"');g.eval_on_selector('.sw-pad.sw-l',HOLD);g.wait_for_function('V.sim.player.state=="under"&&V.sim.player.dist>5');g.locator('.rv-pause').tap();g.wait_for_timeout(300);g.evaluate(UP);g.locator('.rv-menu button').first.tap();g.wait_for_timeout(1500);g.eval_on_selector('.sw-pad.sw-l',HOLD);g.wait_for_timeout(900);print('2 after pause:',g.evaluate('[V.sim.player.state,V.sim.player.dist]'));b.close()
    # 3 take over from auto under water, keep holding
    b,g=page(p,'ev=M100free&auto=1');g.wait_for_function('V.sim.player.state=="under"&&V.sim.player.dist>4');g.eval_on_selector('.sw-pad.sw-l',HOLD);g.wait_for_timeout(1500);print('3 holding from auto:',g.evaluate('[V.sim.player.state,V.sim.player.dist,V.sim.auto]'));g.evaluate(UP);g.wait_for_timeout(200);print('  pads down:',g.locator('.sw-pad.sw-down').count())
    # 4 auto on through the turn, by hand after
    g.evaluate('V.sim.auto=true');g.wait_for_function('V.sim.player.state=="turn"',timeout=60000);g.locator('.sw-pad.sw-r').tap();g.wait_for_timeout(300);g.locator('.rv-auto').tap();g.locator('[data-s="16"]').tap();g.wait_for_selector('.rv-board',timeout=60000);print('4 undefined in results:','undefined' in g.locator('.rv-board').inner_text());b.close()
    # 6 seconds from your touch to the board in a 400
    b,g=page(p,'ev=M400free&auto=1');g.locator('[data-s="16"]').tap();import time;g.wait_for_function('V.sim.player.finish!=null',timeout=90000);t0=time.time();g.wait_for_selector('.rv-board',timeout=60000);print('6 wait after finish: %.1f s'%(time.time()-t0));b.close()

