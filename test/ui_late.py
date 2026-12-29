# Late swimmer careers: finds real states by playing the logic fast in the page, then looks at the screens
import sys
from uilib import *
size = sys.argv[1] if len(sys.argv) > 1 else '740'
FIND = '''() => { const K = LC.Career, keep = {}, put = (k, S) => { if (!keep[k]) keep[k] = JSON.stringify(S); };
 for (let seed = 1; seed < 7 && Object.keys(keep).length < 8; seed++) { const S = K.newCareer({ first: 'Noor', last: 'Waterhouse', sex: 'F', skin: 3, hair: 1, main: 'free', build: 'allround', difficulty: 'easy', seed }); S.ui = { tips: { enter: 1 } };
  for (let i = 0; i < 9000 && S.phase !== 'over'; i++) {
   if (S.phase === 'week') { for (const m of S.inbox) if (!m.done) K.answer(S, m.id, 0); if (!S.trained) K.train(S, S.energy < 45 ? 'rest' : ['stroke', 'sprint', 'distance', 'walls'][i % 4]); const m = K.currentMeet(S); if (m) { if (S.stage >= 5 && m.big) put('bigmeet', S); K.startMeet(S, K.suggestEntries(S)); } else K.advanceWeek(S); }
   else if (S.phase === 'meet') { const r = K.nextRace(S); if (r) { if (r.relay) put('relay', S); if (r.round === 'Final') put('final', S); if (S.stage === 7) put('games', S); K.quickRace(S); } else { const f = K.finishMeet(S); if (f.unlocked && S.stage > 4) put('unlock', S); } }
   else if (S.phase === 'offseason') { K.endSeason(S); if (S.stage > 4) put('season', S); }
   else { const o = K.offers(S); if (o.length > 2) put('offers', S); if (K.canRetire(S) || S.me.age > 30) { put('canretire', S); K.retire(S); put('over', S); break; } K.takeOffer(S, o.length ? 0 : null); } } }
 return keep; }'''
with sync_playwright() as pw:
    p = Phone(pw, size); st = p.js(FIND); print({k: len(v) for k, v in st.items()})
    def load(k):
        p.js("([s]) => localStorage.setItem('lane4.slots.v2', JSON.stringify({savedAt: 1, slots: [{mode: 'swim', name: 'Noor Waterhouse', difficulty: 'easy', savedAt: 1, S: JSON.parse(s)}, null, null, null, null], settings: {}}))", [st[k]]); p.p.reload(); p.p.wait_for_timeout(300); p.tap('slots'); p.tap('slot', v=0); p.p.wait_for_timeout(500)
    for k in st:
        load(k); p.shot('late-' + k)
        if k == 'season': p.js("LC.UI.open('season')"); p.shot('late-season2')
        if k in ('relay', 'final'): p.tap('quick'); p.shot('late-raced-' + k)
        if k == 'canretire':
            for x in ['trophies', 'me', 'rivals']: p.js(f"LC.UI.open('{x}')"); p.shot('late-' + x)
            p.js("LC.UI.open('trophies',{t:'numbers'})"); p.shot('late-numbers'); p.js("LC.UI.open('trophies',{t:'history'})"); p.shot('late-history')
        if k == 'bigmeet': p.tap('open', id='enter'); p.shot('late-enter')
    sheet(p.shots, f'{OUT}/late-{size}.png'); p.close()
