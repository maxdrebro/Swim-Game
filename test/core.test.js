// node test/core.test.js [careers=32] [seasons=12] [--sim for LC.Sim.quick everywhere] [--show]
require('../js/data.js');
try { require('../js/sim.js'); } catch (e) { console.log('sim.js not usable yet:', e.message); }
require('../js/core.js');
const assert = require('assert'), LC = globalThis.LC, C = LC.Core;
const num = process.argv.slice(2).filter(x => /^\d+$/.test(x)).map(Number), N = num[0] || 32, SEASONS = num[1] || 12;
const allSim = process.argv.includes('--sim'), show = process.argv.includes('--show');
const real = LC.Sim && LC.Sim.quick;
function stub(opts) {
  const r = LC.rng(opts.seed ^ 0x55aa);
  const out = opts.lanes.map(l => { const k = 1 + r.norm() * 0.003, dq = r() < 0.002 ? 'False start' : null;
    return { lane: l.lane, id: l.id, time: dq ? null : l.target * k, dq, splits: [], reaction: 0.7, ...(l.legs ? { legs: l.legs.map(g => ({ id: g.id, time: g.target * k })) } : {}) }; });
  out.sort((a, b) => (a.dq ? 1 : 0) - (b.dq ? 1 : 0) || a.time - b.time).forEach((x, i) => { x.place = x.dq ? null : i + 1; });
  return out;
}
(LC.Sim = LC.Sim || {}).quick = LC.Sim.quick || stub;

function noBad(x, path = 'S') {
  if (typeof x === 'number') assert(Number.isFinite(x), 'not finite at ' + path);
  else if (x === undefined || typeof x === 'function') assert.fail('not JSON at ' + path);
  else if (x && typeof x === 'object') for (const k in x) noBad(x[k], path + '.' + k);
}
function invariants(S) {
  noBad(S); assert(S.credits >= 0 && Number.isInteger(S.credits), 'credits ' + S.credits);
  for (const sex of ['M', 'F']) { const l = S.roster.filter(s => s.sex === sex); assert(l.length >= 5, 'roster under 5 ' + sex); if (S.phase !== 'offers') assert(l.filter(s => !s.injured).length >= 5, 'healthy under 5 ' + sex); }
  assert(S.roster.length <= C.rosterCap(S), 'roster over cap'); assert(new Set(S.roster.map(s => s.id)).size === S.roster.length);
  for (const s of S.roster) { for (const k of ['fatigue', 'morale', 'taper', ...Object.keys(C.STATS)]) assert(s[k] >= 0 && s[k] <= 100, k + s[k]);
    if (S.team.tier <= 2) assert(s.age >= 15 && s.age <= 18, 'age ' + s.age); if (S.team.tier === 3 || S.team.tier === 4) assert(s.yr >= 0 && s.yr <= 3);
    for (const id in s.best) assert(S.teamRecords[id].time <= s.best[id], `${s.last} is faster than the team record in ${id}`); }
  assert(S.heat >= 0 && S.alumni.length <= 8 && S.hall.length <= 6);
}
function checkRace(S, n, kind) {
  const ev = LC.EVENTS[n.event], L = n.simOpts.lanes;
  assert(L.length <= 8 && L.length >= 1); assert(new Set(L.map(l => l.lane)).size === L.length); assert(new Set(L.map(l => l.id)).size === L.length, 'dup id');
  if (kind === 'champs') { assert.strictEqual(L.length, 8, n.event); assert(n.hasMine, 'own team missing in ' + n.event); }
  assert(L.filter(l => l.player).length === (n.hasMine ? 1 : 0));
  const seeds = LC.LANE_ORDER.map(x => L.find(l => l.lane === x)).filter(Boolean).map(l => l.seed); assert(seeds.every((s, i) => !i || s >= seeds[i - 1]), 'lane order');
  for (const l of L) {
    assert(l.target > ev.wr * 0.96 && l.target < ev.wr * 1.6, `${n.event} target ${l.target}`);
    if (ev.relay) { assert(l.legs.length === 4 && new Set(l.legs.map(x => x.id)).size === 4); l.legs.forEach((g, i) => { assert(g.sex === ev.legSex[i] && g.stroke === ev.legStrokes[i]); }); assert(Math.abs(l.legs.reduce((a, g) => a + g.target, 0) - l.target) < 0.02); }
    else assert(l.sex === ev.sex && l.legs === null);
  }
}
const stat = () => ({ first: [0, 0], w1: [0, 0], offerSeason: [], tier5: [], champ: {}, pb: [0, 0], cpb: [0, 0], wr: 0, rwr: 0, seasons: 0, size: 0, credits: [], fat: [], choices: {}, rosterRate: {}, rivalRate: {}, s5: [], titles5: [0, 0], goals: {} });

// medley relays first, free relays last, women and men in turns, and nobody asked for the same stroke twice running
function checkOrder(m) {
  const E = m.events.map(id => LC.EVENTS[id]), ind = E.filter(e => !e.relay), n = E.length; assert(E.some(e => e.relay)); assert.strictEqual(new Set(m.events).size, n);
  if (m.kind === 'champs') { assert(E[0].stroke === 'medley' && E[1].stroke === 'medley' && E[n - 1].stroke === 'free' && E[n - 1].relay && E[n - 2].relay); assert(E.slice(3, -3).every((e, i) => e.stroke !== 'medley' || e.sex === 'X')); }
  else E.forEach((e, i) => { if (e.relay) assert(e.stroke === 'medley' ? i === 0 : i === n - 1, m.events.join(' ')); });
  ind.forEach((e, i) => { if (i) assert(e.sex !== ind[i - 1].sex, 'women and men alternate'); if (i > 1 && m.kind === 'champs') assert(e.stroke !== ind[i - 2].stroke, 'rest between ' + e.id + ' and ' + ind[i - 2].id); });
}
function projects(S, r) {
  const P = C.projects(S); assert(P.length >= 7 && P.length <= 9, 'fits the menu');
  for (const p of P) {
    assert(p.id && p.name && p.text && Number.isInteger(p.cost) && p.cost > 0 && typeof p.owned === 'boolean' && (p.ok ? p.why === '' : p.why.length > 3));
    if (p.ok && p.id !== 'statue' && S.credits > p.cost + 80) { const c = S.credits, b = C.buyProject(S, p.id); assert(b.ok && b.text && S.credits === c - p.cost, p.id); }
    else if (!p.ok) { const c = S.credits, b = C.buyProject(S, p.id); assert(!b.ok && b.why && S.credits === c); }
  }
}
function bot(S, smart, r, A) {
  for (const it of S.inbox.slice()) if (!it.done && (smart || r() < 0.5)) {
    const free = it.choices.findIndex(c => !c.cost); assert(free >= 0, 'no free choice ' + it.key); assert(!/[{}]/.test(it.text + it.from + it.choices.map(c => c.label + c.hint)));
    let i = r.int(0, it.choices.length - 1), a = C.answer(S, it.id, i); if (!a.ok) a = C.answer(S, it.id, free); assert(a.ok && a.text && !/[{}]|undefined/.test(a.text)); invariants(S);
  }
  if (smart) {
    projects(S, r);
    const best = S.prospects.slice().sort((a, b) => b.star - a.star)[0];
    if (best && best.cost <= S.credits && best.star >= 3.5) {
      if (S.roster.length >= C.rosterCap(S)) { const worst = S.roster.filter(s => s.sex === best.sex).sort((a, b) => a.star - b.star)[0]; if (worst.star < best.star - 0.5) C.release(S, worst.id); }
      const c = S.credits, cost = best.cost, res = C.sign(S, best.id); if (res.ok) assert(S.credits === c - cost);
    }
    if (S.week === 1) for (const k of ['pool', 'recovery', 'gym', 'dorm']) if ((C.upgradeCost(S, k) || 1e9) < S.credits - 80) C.upgrade(S, k);
    if (S.week === 8) for (const s of S.roster.slice().sort((a, b) => b.fatigue - a.fatigue).slice(0, 3)) if (s.fatigue > 25) C.rest(S, s.id);
    const w = S.week, plan = w >= 6 ? ['recovery', 1] : [['technique', 'distance', 'sprint'][(w + S.season) % 3], w % 2 ? 3 : 2];
    const t = C.train(S, ...plan); assert(t.ok); assert(!C.train(S, ...plan).ok);
  } else C.train(S, 'technique', 2);
}
function meet(S, r, A, quick, roundTrip) {
  let m = C.currentMeet(S), lineup = C.autoLineup(S); assert.deepStrictEqual(C.validateLineup(S, lineup), []);
  const lim = C.entryLimit(S), cnt = {}; for (const id in lineup) if (!LC.EVENTS[id].relay) { assert(lineup[id].length <= lim.perEvent); lineup[id].forEach(x => { cnt[x] = (cnt[x] || 0) + 1; }); } assert(Object.values(cnt).every(x => x <= lim.individual));
  checkOrder(m);
  if (m.kind !== 'champs') assert(m.events.length >= 6 && m.events.length <= 8); else assert(m.events.length === LC.EVENT_LIST.length && new Set(m.events).size === m.events.length);
  assert(C.startMeet(S, lineup).ok);
  let n, k = 0, swims = 0;
  while ((n = C.nextRace(S))) {
    checkRace(S, n, m.kind); assert.deepStrictEqual(C.nextRace(S), n, 'nextRace is stable');
    if (n.mine.length > 1) { const id = n.mine[1].id; if (!LC.EVENTS[n.event].relay) { assert(C.setPlayer(S, id).ok); assert(C.nextRace(S).playerId === id); } }
    if (roundTrip && k === 3) { const T = JSON.parse(JSON.stringify(S)); assert.deepStrictEqual(T, S); assert.deepStrictEqual(C.nextRace(T), C.nextRace(S)); const a = C.finishRace(T, quick(C.nextRace(T).simOpts)), b = C.finishRace(JSON.parse(JSON.stringify(S)), quick(C.nextRace(S).simOpts)); assert.deepStrictEqual(a, b); S = C.migrate(T); m = S.schedule.find(x => x.week === S.week); k++; continue; }
    const f = C.finishRace(S, quick(C.nextRace(S).simOpts)); k++; swims += f.rows.filter(x => x.mine).length; noBad(f);
    assert(f.rows.length === n.simOpts.lanes.length); if (f.rows.some(x => x.tags.includes('WR'))) LC.EVENTS[n.event].relay ? A.rwr++ : A.wr++;
  }
  const res = C.finishMeet(S); noBad(res); assert(res.table.length === m.rivals.length + 1);
  const P = m.kind === 'champs' ? A.cpb : A.pb; P[0] += res.pbs; P[1] += swims;
  return [S, res];
}
function career(seed, smart, A, log, difficulty = 'normal') {
  const r = LC.rng(seed * 77 + 1), quick = allSim ? real || stub : stub;
  let S = C.newCareer({ coach: 'Test', seed, teamIndex: seed % 3, difficulty }), firstOffer = 0, five = 0;
  for (let y = 1; y <= SEASONS; y++) {
    let known = C.leaving(S); noBad(known); for (const x of known) assert(['Senior year', 'Last season'].includes(x.why));
    assert(S.season === y && S.week === 1 && S.phase === 'week'); if (S.team.tier === 5 && !five) five = y;
    const t = S.team.tier;
    for (let w = 1; w <= 8; w++) {
      invariants(S); bot(S, smart, r, A); invariants(S);
      if (C.currentMeet(S)) {
        assert(!C.advanceWeek(S).ok); let res; const kind = C.currentMeet(S).kind;
        [S, res] = meet(S, r, A, quick, w === 2 || w === 8);
        if (w === 1 && y === 1) { A.first[1]++; if (res.place === 1) A.first[0]++; }
        if (y === 1 && kind === 'dual') { A.w1[1]++; if (res.place === 1) A.w1[0]++; }
        if (kind === 'champs') { (A.champ[t] = A.champ[t] || []).push(res.place); }
        if (log) console.log(`  w${w} ${S.schedule.find(x => x.week === w).name}: ${res.place}/${res.table.length}, ${res.table.map(x => x.short + ' ' + x.pts).join(', ')}; +${res.credits} CC, rep ${res.rep}, ${res.pbs} PB; ${res.mvp.name} ${res.mvp.text}. ${res.text}`);
      }
      invariants(S); if (S.phase === 'week') { const a = C.advanceWeek(S); assert(a.ok && !/funding|\bCC\b/.test(a.messages.join(' '))); if (log) console.log('    ' + a.messages.join(' ')); }
    }
    assert(S.phase === 'offseason'); (A.rosterRate[t] = A.rosterRate[t] || []).push(S.roster.reduce((a, s) => a + C.rating(s), 0) / S.roster.length);
    { const v = S.league.flatMap(q => C._rivalRoster(S, q.short)).map(C.rating); (A.rivalRate[t] = A.rivalRate[t] || []).push(mean(v)); }
    const here = new Set(S.roster.map(s => s.id)), now = C.leaving(S).map(x => x.id), G = known.filter(x => here.has(x.id)).map(x => x.id);
    assert.deepStrictEqual(now.filter(id => G.includes(id)).sort(), G.slice().sort(), 'everyone announced in week 1 is still leaving'); for (const id of now) assert(G.includes(id) || S.roster.find(s => s.id === id).since === y, 'a surprise goodbye');
    const e = C.endSeason(S); noBad(e); const went = [...e.graduated, ...e.retired]; assert.deepStrictEqual(went.map(x => x.id).sort(), now.sort(), 'leaving was true');
    for (const x of went) assert(x.name && x.look.sex && x.look.skin >= 0 && x.look.hair >= 0 && x.seasons >= 1 && x.seasons <= 14 && x.line && x.text, JSON.stringify(x));
    if (t === 5) { A.titles5[1]++; if (e.summary.champPlace === 1) A.titles5[0]++; }
    const LG = C.longGoals(S); assert(LG.length >= 10 && LG.length <= 14); for (const q of LG) { assert(q.progress >= 0 && q.progress <= 1 && q.reward > 0 && (!q.done || q.progress === 1)); }
    assert.strictEqual(C.canRetire(S), y >= 5); if (y < 5) assert(!C.retire(S).ok);
    else if (y % 5 === 0) { const T = JSON.parse(JSON.stringify(S)), v = C.retire(T); assert(v.ok && T.phase === 'over' && T.career === v.career); noBad(T); const c = v.career; assert(c.title && c.text && c.seasons === y && c.wins + c.losses === y * 17 && c.best.length && c.best.every(b => b.name && b.line)); assert(!C.canRetire(T) && !C.takeOffer(T, null).ok && !C.advanceWeek(T).ok && !C.train(T, 'sprint', 2).ok && !C.projects(T).some(p => p.ok)); assert.deepStrictEqual(C.migrate(JSON.parse(JSON.stringify(T))), T); }
 assert.strictEqual(C.endSeason(S), e);
    if (log) console.log(JSON.stringify(e, null, 1).replace(/\n\s*/g, ' '), 'credits', S.credits, 'rep', S.coach.rep);
    const o = C.offers(S); noBad(o); const up = o.findIndex(x => x.tier > S.team.tier); if (up >= 0 && !firstOffer) firstOffer = y;
    assert(C.takeOffer(S, up >= 0 ? up : null).ok); invariants(S); A.seasons++; A.credits.push(S.credits);
    if (log && up >= 0) console.log('  -> ' + S.team.name);
  }
  for (const q of C.longGoals(S)) if (q.done) A.goals[q.id] = (A.goals[q.id] || 0) + 1;
  A.offerSeason.push(firstOffer || 99); A.tier5.push(five || 99); A.size = Math.max(A.size, JSON.stringify(S).length);
  return S;
}
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], pct = a => (100 * a[0] / a[1]).toFixed(0) + '%', mean = a => a.reduce((x, y) => x + y, 0) / a.length;
if (show) { career(num[2] || 4, true, stat(), true); process.exit(); }

// situations: every choice of every one is usable, and there is always a free one
{ for (const q of C._situations) for (let i = 5; i < q.length; i++) { const S = C.newCareer({ seed: i * 31 + q[0].length, teamIndex: 1 }); S.inbox = [{ id: 'z', key: q[0], ids: [S.roster[0].id, S.roster[7].id], nameA: 'Al', nameB: 'Bo', choices: [], done: false }]; S.credits = 500;
    for (const ch of [q[i]]) for (const o of typeof ch[2] === 'number' ? [ch[3], ch[4]] : [ch[2]]) for (const k in o[1]) assert(['m', 'f', 't', 'c', 'r', 'x', 'sm', 'sf', 'sx', 'si', 'bm', ...Object.keys(C.STATS)].includes(k), k);
    assert(C.answer(S, 'z', i - 5).ok); invariants(S); } assert(C.situationCount >= 35); }
// bad lineups are explained and cleaned, never fatal; empty lineup works; leaving a meet half way works
{ const S = C.newCareer({ seed: 9, teamIndex: 2, difficulty: 'hard' }), m = C.currentMeet(S), men = S.roster.filter(s => s.sex === 'M').map(s => s.id), L = {}; for (const e of m.events) L[e] = [...men, men[0], 'nobody'];
  assert(C.validateLineup(S, L).length > 2); assert(C.startMeet(S, L).ok); C.quickRace(S); assert(C.finishMeet(S).table.length === 2); assert(S.phase === 'week');
  C.advanceWeek(S); assert(C.startMeet(S, {}).ok); assert(C.nextRace(S).hasMine === false); C.finishMeet(S); invariants(S);
  S.credits = 0; for (let i = 0; i < 5; i++) { while (C.currentMeet(S)) { C.startMeet(S); C.finishMeet(S); } S.credits = 0; C.advanceWeek(S); invariants(S); } }
// wins are shared: over the first two duals and over the first six meets, on every difficulty
for (const difficulty of ['easy', 'normal', 'hard']) {
  const two = [], six = [], winners = [];
  for (let seed = 1; seed <= 45; seed++) { const S = C.newCareer({ seed, teamIndex: seed % 3, difficulty }), W = {};
    for (const s of S.roster) assert(C.knownFor(s).length === 2);
    for (let w = 1; w <= 6; w++) { C.startMeet(S); while (C.nextRace(S)) C.finishRace(S, stub(C.nextRace(S).simOpts)); for (const id in S.meetRun.swims) W[id] = (W[id] || 0) + S.meetRun.swims[id].wins; C.finishMeet(S);
      const a = Object.values(W).sort((x, y) => y - x), t = a.reduce((x, y) => x + y, 0); if (t >= 4 && (w === 2 || w === 6)) (w === 2 ? two : six).push((a[0] + a[1]) / t); if (w === 6) winners.push(a.filter(Boolean).length); C.advanceWeek(S); } }
  const p90 = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.9)];
  console.log(`share of wins by the top two (${difficulty}): first two duals ${mean(two).toFixed(2)} (worst tenth ${p90(two).toFixed(2)}), season 1 meets ${mean(six).toFixed(2)} (${p90(six).toFixed(2)}), ${mean(winners).toFixed(1)} different winners`);
  assert(mean(two) > 0.35 && mean(two) < 0.65 && mean(six) < 0.6 && p90(six) < 0.8);
}
// projects do what they say
{ const S = C.newCareer({ seed: 5, teamIndex: 0 }); S.credits = 9999; const by = id => C.projects(S).find(p => p.id === id), done = () => { if (C.currentMeet(S)) { C.startMeet(S); C.finishMeet(S); } C.advanceWeek(S); };
  assert(!by('suits').ok && !by('altitude')); const f = C.teamAverages(S).fatigue, tech = S.roster.map(s => s.tech); assert(C.buyProject(S, 'camp').ok && C.teamAverages(S).fatigue > f && S.roster.every((s, i) => s.tech >= tech[i]) && by('camp').owned && !by('camp').ok);
  const q = () => mean(S.prospects.map(C.rating)), was = []; for (let i = 0; i < 30; i++) { C.refreshProspects(S); was.push(q()); S.credits = 9999; } C.buyProject(S, 'scout'); assert(q() > mean(was) + 1, 'scouts find better swimmers'); assert(!by('scout').owned); C.buyProject(S, 'scout'); assert(by('scout').owned);
  S.alumni = [{ id: 's999', first: 'Zed', last: 'Zonk', sex: 'M', skin: 1, hair: 1, quirk: null, kind: ['fly', 'mid'], born: S.season - 16, team: 'Old Club', club0: true }]; S.credits = 9999; assert(/recruit list/.test(C.buyProject(S, 'alumni').text)); const z = S.prospects.find(p => p.id === 's999'); assert(z && z.first === 'Zed' && /Old Club/.test(z.blurb)); S.roster = S.roster.filter(x => x !== S.roster.find(o => o.sex === 'M')); assert(C.sign(S, 's999').ok && !S.alumni.length); invariants(S);
  for (let i = 0; i < 4; i++) { S.credits = 9999; assert(C.buyProject(S, 'stand').ok && by('stand').level === i + 1); } assert(by('stand').owned && !by('stand').ok);
  while (S.week < 6) done(); S.credits = 9999; while (S.week < 8) done(); const s = S.roster[0], ev = C.knownFor(s)[0], t = C.expectedTime(S, s, ev); assert(C.buyProject(S, 'suits').ok); assert(C.expectedTime(S, s, ev) < t); done(); C.takeOffer(S, null); assert(!by('suits').owned && by('stand').level === 4); }
// a leadoff leg can break a team record; signing somebody faster than the record moves the record
{ const S = C.newCareer({ seed: 12, teamIndex: 1 }); S.credits = 9999; const p = S.prospects[0], ev = C.knownFor(p)[0]; p.best[ev] = S.teamRecords[ev].time - 1; S.roster = S.roster.filter((s, i) => i !== 0); C.sign(S, p.id); assert(S.teamRecords[ev].name === `${p.first} ${p.last}`); invariants(S); }
// saves from the released version: mid-week, mid-meet, off-season, at offers, and a retiring national team
{ const vm = require('vm'), fs = require('fs'), dir = '/home/claude/swim-game/js/', ctx = vm.createContext({ console }); 
  if (!fs.existsSync(dir + 'core.js')) console.log('released version not found: old-save tests skipped');
  else { for (const f of ['data', 'sim', 'core']) vm.runInContext(fs.readFileSync(dir + f + '.js', 'utf8'), ctx); const O = ctx.LC.Core, keep = {}; let checked = 0;
    ctx.LC.Sim.quick = stub;
    for (const seed of [3, 8, 21]) { const S = O.newCareer({ coach: 'Old', seed, teamIndex: seed % 3 }), save = k => { keep[k + seed + '-' + S.season] = JSON.stringify(S); };
      while (S.season <= 11) { if (S.phase === 'week') { if (O.currentMeet(S)) { if (S.week === 3 || S.week === 8) save('before'); O.startMeet(S); O.quickRace(S); O.quickRace(S); if (S.week === 2 || S.week === 8) save('meet'); O.finishMeet(S); if (S.week === 4) save('week'); if (S.week === 8) save('offseason'); }
          for (const p of S.prospects.slice()) if (p.cost < S.credits && S.roster.length < O.rosterCap(S)) O.sign(S, p.id); O.train(S, S.week > 5 ? 'recovery' : 'technique', 2); O.advanceWeek(S); }
        else if (S.phase === 'offseason') O.endSeason(S); else { save('offers'); const i = O.offers(S).findIndex(o => o.tier > S.team.tier); O.takeOffer(S, i < 0 ? null : i); } } }
    for (const k in keep) { const old = JSON.parse(keep[k]), S = C.migrate(JSON.parse(keep[k])); checked++; noBad(S); if (S.phase !== 'offers') invariants(S); assert.deepStrictEqual(C.migrate(JSON.parse(JSON.stringify(S))), S, 'migrating twice changes nothing');
      assert(S.credits === old.credits && S.season === old.season && S.week === old.week && S.phase === old.phase && S.roster.length === old.roster.length);
      for (const p of S.lastSeason ? [...S.lastSeason.graduated, ...S.lastSeason.retired] : []) assert(p.look && p.line);
      if (S.phase === 'meet') { const m = S.schedule.find(x => x.week === S.week); assert.deepStrictEqual(m.events, old.schedule.find(x => x.week === S.week).events, 'a meet under way keeps its order'); assert(S.meetRun.i === 2 && C.nextRace(S).event === m.events[2]); while (C.nextRace(S)) C.quickRace(S); C.finishMeet(S); }
      for (const m of S.schedule) if (!m.done && S.phase !== 'offseason') { if (m.kind === 'champs' || m.events.length > 5) assert.deepStrictEqual(m.events.slice().sort(), old.schedule.find(x => x.week === m.week).events.slice().sort()); const E = m.events.map(id => LC.EVENTS[id]); E.forEach((e, i) => { if (e.relay && m.kind !== 'champs') assert(i === (e.stroke === 'medley' ? 0 : E.length - 1)); }); }
      const known = C.leaving(S).map(x => x.id); while (S.phase === 'week') { if (C.currentMeet(S)) { C.startMeet(S); C.finishMeet(S); invariants(S); } C.advanceWeek(S); }
      if (S.phase === 'offseason') { const e = C.endSeason(S); assert.deepStrictEqual([...e.graduated, ...e.retired].map(x => x.id).sort(), known.sort(), 'leaving is true for old saves: ' + k); }
      if (S.season >= 5) assert(C.retire(JSON.parse(JSON.stringify(S))).ok); C.takeOffer(S, null); invariants(S); while (S.phase === 'week') { if (C.currentMeet(S)) { C.startMeet(S); C.finishMeet(S); } C.advanceWeek(S); } invariants(S); }
    console.log(`${checked} old saves carried on`); } }
// a very long career still fits in a save
{ const S = C.newCareer({ seed: 2, teamIndex: 0 }), r = LC.rng(5); let size = 0; while (S.season <= 30) { if (S.phase === 'week') { projects(S, r); for (const p of S.prospects.slice()) if (p.cost < S.credits) C.sign(S, p.id); C.train(S, S.week > 5 ? 'recovery' : 'technique', 3); if (C.currentMeet(S)) { C.startMeet(S); let n; while ((n = C.nextRace(S))) C.finishRace(S, stub(n.simOpts)); size = Math.max(size, JSON.stringify(S).length); C.finishMeet(S); } C.advanceWeek(S); } else { const i = C.offers(S).findIndex(o => o.tier > S.team.tier); C.takeOffer(S, i < 0 ? null : i); } }
  console.log(`30 seasons: biggest save ${(size / 1024).toFixed(0)} KB`); assert(size < 60 * 1024); }
assert(!/\bCC\b/.test(JSON.stringify(C._situations)));
const t0 = Date.now(), out = {};
for (const smart of [true, false]) {
  const A = stat(); for (let i = 1; i <= N; i++) career(i, smart, A); out[smart ? 'smart' : 'lazy'] = A;
  console.log(`${smart ? 'SENSIBLE' : 'LAZY'} bot, ${N} careers x ${SEASONS} seasons`);
  console.log(`  first meet won ${pct(A.first)}, season 1 duals won ${pct(A.w1)}, first offer median ${med(A.offerSeason)} [${Math.min(...A.offerSeason)}-${Math.max(...A.offerSeason)}], reaches tier 5 median ${med(A.tier5)}: ${A.tier5.sort((a, b) => a - b).join(' ')}`);
  for (const t in A.champ) console.log(`  tier ${t}: ${A.champ[t].length} seasons, champs place ${mean(A.champ[t]).toFixed(1)}, titles ${A.champ[t].filter(x => x === 1).length}, roster rating ${mean(A.rosterRate[t]).toFixed(1)} v rivals ${mean(A.rivalRate[t]).toFixed(1)}`);
  console.log(`  PBs per swim: season ${pct(A.pb)}, champs ${pct(A.cpb)}; world records ${(A.wr / N).toFixed(1)} + ${(A.rwr / N).toFixed(1)} relays per career; credits median ${med(A.credits)}, max ${Math.max(...A.credits)}; biggest save ${(A.size / 1024).toFixed(0)} KB`);
  console.log(`  national team titles ${A.titles5[1] ? pct(A.titles5) : '-'}; goals reached ${JSON.stringify(A.goals)}`);
  assert(A.size < 60 * 1024, 'save size ' + A.size);
}
console.log('ms', Date.now() - t0);
const s = out.smart, l = out.lazy;
if (N >= 30 && SEASONS >= 12) {
  assert(s.first[0] / s.first[1] > 0.35 && s.first[0] / s.first[1] < 0.75, 'first meet win rate');
  assert(med(s.offerSeason) <= 2, 'first offer'); assert(med(s.tier5) >= 6 && med(s.tier5) <= 10, 'tier 5'); assert(med(l.tier5) > med(s.tier5), 'lazy is slower');
  assert(s.titles5[0] / s.titles5[1] > 0.3 && s.titles5[0] / s.titles5[1] < 0.6, 'national titles are a fight'); assert(med(s.credits) < 2500, 'money is spent');
}
const top = { normal: s.titles5[0] / s.titles5[1] };
for (const d of ['easy', 'hard']) { const A = stat(); for (let i = 1; i <= Math.min(N, 10); i++) career(i + 100, true, A, false, d); console.log(`${d}: first meet won ${pct(A.first)}, first offer median ${med(A.offerSeason)}, tier 5 median ${med(A.tier5)}, national titles ${pct(A.titles5)}`); top[d] = A.titles5[0] / A.titles5[1]; }
if (N >= 30 && SEASONS >= 12) assert(top.easy > top.normal && top.normal > top.hard, 'difficulty matters');
// a few seasons with the real race sim
if (real) { const q = LC.Sim.quick, A = stat(); const keep = stub; const S = C.newCareer({ seed: 3, teamIndex: 0 }); let d = 0, n = 0, worst = 0, dq = 0; const tt = Date.now();
  for (let w = 1; w <= 8; w++) { if (w > 5) C.train(S, 'recovery', 1); else C.train(S, 'sprint', 2); if (C.currentMeet(S)) { C.startMeet(S); let x; while ((x = C.nextRace(S))) { const res = real(x.simOpts); for (const y of res) { if (y.dq) { dq++; continue; } const e = y.time / x.simOpts.lanes.find(l => l.lane === y.lane).target - 1; d += e; n++; worst = Math.max(worst, Math.abs(e)); } C.finishRace(S, res); } console.log('  real sim', C.finishMeet(S).pbs, 'PB'); } C.advanceWeek(S); invariants(S); }
  console.log(`real sim season: ${n} swims, mean error ${(100 * d / n).toFixed(2)}%, worst ${(100 * worst).toFixed(2)}%, dq ${dq}, ${Date.now() - tt} ms`); }
console.log('ALL PASS');
