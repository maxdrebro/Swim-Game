# Saves made by the released version (../swim-game) must open and play on: python3 test/ui_migrate.py
import subprocess,json,sys;sys.argv=["x","swim","normal","1"]
from uilib import *
JS='''for(const f of['data','sim','player','core','career'])require('/home/claude/swim-game/js/'+f+'.js');const K=LC.Career,C=LC.Core,out=[];
function go(X,S,stop){let g=0;while(g++<3000){if(stop(S))break;if(S.phase==='week'){if(!S.trained)X===K?K.train(S,S.energy<45?'rest':['stroke','sprint','walls'][g%3]):C.train(S,'technique',2);const m=X.currentMeet(S);if(m)X===K?K.startMeet(S,K.suggestEntries(S)):C.startMeet(S);else X.advanceWeek(S)}else if(S.phase==='meet'){if(X.nextRace(S))X.quickRace(S);else X.finishMeet(S)}else if(S.phase==='offseason')X.endSeason(S);else X.takeOffer(S,X.offers(S).length?0:null)}S.ui=S.ui||{};return S}
const T=[S=>S.season>=1&&S.phase==='meet'&&S.meetRun.i===1,S=>S.season===2&&S.week===4,S=>S.season===3&&S.phase==='offers',S=>S.season===6&&S.phase==='offseason',S=>S.season===9&&S.phase==='meet'&&S.meetRun.i===2];
for(const t of T)out.push({mode:'swim',S:go(K,K.newCareer({seed:out.length+4,sex:'M',main:'free',difficulty:'normal'}),t)});for(const t of T)out.push({mode:'coach',S:go(C,C.newCareer({coach:'Max',seed:out.length+4,teamIndex:0,difficulty:'normal'}),t)});console.log(JSON.stringify(out))'''
L=json.loads(subprocess.run(['node','-e',JS],capture_output=True,text=True,check=True).stdout)
import ui_play as U
with sync_playwright() as pw:
    for part in (L[:5],L[5:]):
        db=json.dumps({'savedAt':1700000000000,'slots':[{'mode':x['mode'],'name':'Old','difficulty':'normal','savedAt':1700000000000,'S':x['S']} for x in part],'settings':{'sound':True,'autoSlow':True}})
        p=Phone(pw,'740',init=f"if(!localStorage.getItem('x')){{localStorage.setItem('x','1');localStorage.setItem('lane4.slots.v2',{json.dumps(db)})}}")
        for i,x in enumerate(part):
            p.tap('slots');p.tap('slot',v=i);p.shot(f'mig{i}');s0=x['S'];pb=s0.get('me',{}).get('pb');now=p.js('LC.UI.state.me?LC.UI.state.me.pb:null')
            if pb: assert all(now[k]<=v+1e-9 for k,v in pb.items()),'best times lost'
            seen=set();n=0
            while n<130:
                n+=1;s=U.step(p,seen,n)
                if s is None or s[0]>=s0['season']+2: break
                p.p.wait_for_timeout(15)
                if p.js("!!document.getElementById('podium')"): p.p.wait_for_timeout(920);p.js("document.querySelector('#podium .btn').click()")
            print(x['mode'],'season',s0['season'],s0['phase'],'->',s,'steps',n);p.js("LC.UI.open('menu')");p.tap('quit');p.p.wait_for_timeout(60)
            if p.has('back'): p.tap('back')
        p.close()
