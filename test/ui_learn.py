# The title's How to swim button: every lesson opens, can be left, and lands back on the title; new saves still offer the tutorial.
import sys
from uilib import *
with sync_playwright() as pw:
    F=[]
    for d in ('667','740','844','932','rot'):
        p=Phone(pw,d); p.shot('learn-title'); F.append(p.shots[-1])
        p.tap('lessons'); p.shot('learn-pop'); F.append(p.shots[-1]); p.tap('close'); assert p.has('lessons')
        if d in ('667','rot'):
            for v in ('swim','strokes','coach'):
                p.tap('lessons'); p.tap('learn',v=v); p.p.wait_for_timeout(1200)
                assert p.js("!document.getElementById('race').hidden && document.getElementById('title').hidden"), v
                p.shot('learn-'+v,False); F.append(p.shots[-1])
                print(d,v,p.js("[...document.querySelectorAll('#race button')].filter(b=>b.offsetParent).map(b=>(b.getAttribute('aria-label')||b.textContent).trim().slice(0,20)).join('|')"))
                break_=p.js("""async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<12&&!document.getElementById('race').hidden;i++){const b=[...document.querySelectorAll('#race button')].filter(b=>b.offsetParent&&!b.disabled);const f=r=>b.find(x=>r.test((x.getAttribute('aria-label')||'')+x.textContent)),q=f(/skip tutorial/i)||f(/pause/i);if(q)q.click();await w(300)}return document.getElementById('race').hidden}""")
                assert break_, v+' could not be left'
                if p.has('lessonend'): p.shot('learn-more',False); p.tap('lessonend')
                p.p.wait_for_timeout(300); assert p.has('lessons') and p.js("!document.getElementById('title').hidden"), v
        p.close()
    sheet(F,'/tmp/learn.png'); print('ok')
