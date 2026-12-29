// node test/career.test.js [seeds per cell, default 5]
const { play, P } = require('./bots.js'); require('../js/career.js'); const C = LC.Career, N = +process.argv[2] || 5;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; if (bad < 20) console.log('FAIL', m); } };
const SK = { good: { f: 0.986, sd: 0.003, w: ['stroke', 'sprint', 'distance', 'walls', 'gym'], rest: 38 }, decent: { f: 1.001, sd: 0.005, w: ['stroke', 'sprint', 'walls', 'distance', 'gym'], rest: 35 }, lazy: { f: 1.03, sd: 0.01, w: ['walls', 'gym'], rest: 55, skip: 0.4 } };
function quick(o, k, r) { // stands in for a race swum by hand; the pads are easier or harder too
  const f = k.f + ({ easy: -0.004, hard: 0.013 }[o.difficulty] || 0) * (k === SK.good ? 0.4 : 1) + r.norm() * k.sd, lanes = o.lanes.map(l => l.player ? { ...l, player: false, target: l.target * f, ...(l.legs ? { legs: l.legs.map((g, i) => i === l.playerLeg ? { ...g, target: g.target * f } : g) } : {}) } : l); return LC.Sim.quick({ ...o, lanes });
}
const check = (S, tag) => { const j = JSON.stringify(S); ok(!/null,null,null,null|NaN/.test(j) && [S.energy, S.mood, S.fame, S.me.free, S.me.speed].every(isFinite), tag + ' bad number'); ok(j.length < 2e5, tag + ' too big ' + j.length); for (const k of ['energy', 'mood', 'fame']) ok(S[k] >= 0 && S[k] <= 100, tag + ' ' + k); return j.length; };
function career(o, k, { seasons = 17, real, reload } = {}) {
  let S = C.newCareer(o); const r = LC.rng(o.seed + 99), log = { over: [], size: 0, races: 0, keys: new Set() }; let races = 0;
  while (S.season <= seasons && S.phase !== 'over') {
    let guard = 0;
    while (S.phase === 'week' && guard++ < 40) {
      for (const i of S.inbox) if (!i.done && r() < 0.8) { log.keys.add(i.key); ok(C.answer(S, i.id, r.int(0, i.choices.length - 1)).text, 'answer ' + i.key); }
      const g = C.goals(S); ok(g.length && g.length <= 3 && g.every(x => x.text && x.progress >= 0 && x.progress <= 1), 'goals ' + JSON.stringify(g)); const cu = C.cuts(S); ok(cu.length && cu.every(x => x.cut > 15), 'cuts');
      if (!S.trained && !(r() < (k.skip || 0))) ok(C.train(S, S.energy < k.rest ? 'rest' : k.w[(S.week + S.season) % k.w.length]).ok, 'train');
      const c = C.currentMeet(S);
      if (c) {
        ok(!C.advanceWeek(S).ok, 'must swim first'); const ids = C.suggestEntries(S); ok(ids.length <= c.max && (ids.length || c.relays.length) && c.events.every(e => e.seed > 15 && e.rank >= 1), 'entries ' + c.name); const st = C.startMeet(S, ids); ok(st.ok, 'start ' + st.why);
        let x, i = 0; while ((x = C.nextRace(S)) && i++ < 20) {
          if (reload && i % 2) { const a = JSON.stringify(S); S = JSON.parse(a); ok(JSON.stringify(C.nextRace(S)) === JSON.stringify(x), 'reload changes the race'); }
          ok(x.simOpts.lanes.length === 8 && new Set(x.simOpts.lanes.map(l => l.lane)).size === 8 && x.simOpts.lanes.filter(l => l.player).length === 1 && x.simOpts.lanes.every(l => l.target > 15), 'lanes ' + x.event);
          const res = real ? real(x) : quick(x.simOpts, k, r), f = C.finishRace(S, res); races++; ok(f && f.rows.length === (x.round === 'Heat' ? 24 : 8) && (f.time == null || f.place >= 1) && f.notes.every(t => t.text && !/undefined|NaN/.test(t.text)), 'finish ' + JSON.stringify(f && f.notes));
        }
        const f = C.finishMeet(S); ok(f && f.text && !C.nextRace(S), 'finish meet');
        if (process.env.TELL) console.log(`s${f && S.season}w${c.week} ${c.name} [${c.level}] ${f.races.map(a => LC.EVENTS[a.event].short + ' ' + a.round[0] + a.place).join(', ')} ${f.unlocked ? '>> ' + f.unlocked.name : ''} en ${S.energy | 0} mood ${S.mood | 0} sch ${S.school | 0} fame ${S.fame | 0}`);
      }
      if (S.phase === 'week') ok(C.advanceWeek(S).ok, 'advance');
    }
    ok(S.phase === 'offseason', 'season ends ' + S.phase); const team = S.stage === 7 && S.gamesTeam; log.size = Math.max(log.size, check(S, 'season'));
    const e = C.endSeason(S); ok(e && e.summary && !/undefined|NaN/.test(JSON.stringify(e)), 'end season'); const h = S.history[S.history.length - 1]; log.over.push(C.overall(S.me));
    if (h.stage >= 5 && !log.nat) log.nat = h.season; if (h.stage >= 6 && !log.team) log.team = h.season; if (team && !log.games) log.games = h.season; if (S.record.gamesMedals && !log.medal) log.medal = h.season; if (S.record.gamesGold && !log.gold) log.gold = h.season;
    if (S.season === seasons) break; const of = C.offers(S); if (S.me.age === 18) ok(of.length >= 2, 'college offers'); ok(C.takeOffer(S, of.length ? r.int(0, of.length - 1) : null).ok && S.phase === 'week', 'next season');
  }
  log.S = S; log.races = races; return log;
}
if (require.main === module) {
  const t0 = Date.now(), keys = new Set(), mains = ['free', 'back', 'breast', 'fly', 'im'], builds = ['sprint', 'allround', 'distance'];
  for (const d of ['easy', 'normal', 'hard']) for (const [name, k] of Object.entries(SK)) {
    const L = []; for (let i = 0; i < N; i++) L.push(career({ sex: i % 2 ? 'M' : 'F', main: mains[i % 5], build: builds[i % 3], difficulty: d, seed: 1000 + i * 37 }, k, { reload: i === 0 }));
    for (const l of L) l.keys.forEach(x => keys.add(x)); const col = f => L.map(l => l[f] || '-').join(' ');
    console.log(`${d.padEnd(6)} ${name.padEnd(6)} nationals ${col('nat')} | team ${col('team')} | games ${col('games')} | medal ${col('medal')} | gold ${col('gold')} | overall ${[0, 3, 5, 7, 9, 13].map(s => Math.round(L.reduce((a, l) => a + (l.over[s] || 0), 0) / N)).join('/')} | races/season ${(L[0].races / 17).toFixed(0)} ${Math.round(Math.max(...L.map(l => l.size)) / 1024)}KB h2h ${L[0].S.rivals.map(v => v.w + '-' + v.l).join(' ')}`);
    if (name === 'decent' && d === 'normal') { const g = L.filter(l => l.games && l.games <= 10).length; ok(g >= L.length * 0.6, 'decent players at the Games by season 10: ' + g); }
    for (const l of L) { ok(C.retire(l.S).ok && l.S.career.title && l.S.phase === 'over', 'retire'); check(l.S, 'over'); }
  }
  // same seed, same career; old saves; bad input
  const a = C.newCareer({ seed: 5, sex: 'F', main: 'fly' }), b = C.newCareer({ seed: 5, sex: 'F', main: 'fly' }); ok(JSON.stringify(a) === JSON.stringify(b), 'seeded'); delete a.wr; delete a.record; delete a.seen; ok(C.migrate(a) && a.record.races === 0, 'migrate');
  ok(!C.startMeet(b, ['M50free']).ok && !C.answer(b, 'nope', 9).ok && !C.finishRace(b, []) && !C.retire(b).ok && !C.takeOffer(b, 3).ok && C.quickRace(b) === null, 'bad input');
  // quickRace and real races
  { const S = C.newCareer({ seed: 8, sex: 'M', main: 'im' }); C.train(S, 'gym'); C.advanceWeek(S); C.startMeet(S, C.suggestEntries(S)); ok(C.quickRace(S).time > 0, 'quick race'); C.finishMeet(S); ok(S.phase === 'week', 'rest of the meet is skipped'); }
  let worst = 0; const real = auto => x => { const o = play(x.simOpts, 3, P.decent, auto ? 0.25 : 1 / 60, auto ? s => { s.auto = true; } : null), me = x.simOpts.lanes.find(l => l.player), m = o.res.find(y => y.id === 'me'); if (auto) worst = Math.max(worst, Math.abs(m.time / me.target - 1)); return o.res; };
  const A = career({ seed: 77, sex: 'F', main: 'back', build: 'allround', difficulty: 'normal' }, SK.decent, { seasons: 8, real: real(true) }), B = career({ seed: 78, sex: 'M', main: 'free', build: 'sprint', difficulty: 'normal' }, SK.decent, { seasons: 3, real: real(false) }); ok(worst < 0.007, 'real auto lands on target ' + worst);
  console.log('real auto: stage', A.S.history.map(h => h.stage).join(' '), 'races', A.races, 'worst', (worst * 100).toFixed(2) + '%', '| real by hand: stage', B.S.history.map(h => h.stage).join(' '), '| inbox seen', keys.size);
  console.log(bad ? bad + ' FAILED of ' + n : 'all ' + n + ' passed', Date.now() - t0 + 'ms'); process.exitCode = bad ? 1 : 0;
}
module.exports = { career, SK };
