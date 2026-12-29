// node test/race.test.js
const { play, solo, P } = require('./bots.js'); const { Race, makeField, ratingToTime, EVENTS, EVENT_LIST, rng } = LC;
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; if (bad < 25) console.log('FAIL', m); } };
const near = (a, b, p) => Math.abs(a / b - 1) <= p;
function field(ev, seed, leg) { // eight lanes, relays too
  const E = EVENTS[ev], r = rng(seed), lanes = [];
  for (let i = 1; i <= 8; i++) {
    const rate = 60 + r() * 20, x = { sex: E.sex === 'X' ? 'F' : E.sex, tech: 40 + r() * 40, speed: 40 + r() * 40, endur: 40 + r() * 40 };
    const l = { lane: i, id: i === 4 ? 'me' : 'r' + i, name: 'S' + i, ...x, target: ratingToTime(rate, E.wr), plan: 'even', player: i === 4 };
    if (E.relay) { l.playerLeg = leg; l.legs = E.legStrokes.map((st, k) => ({ id: l.id + k, name: 'L' + k, ...x, sex: E.legSex[k], stroke: st, target: ratingToTime(rate, LC.legRecord(E.legSex[k], E.legDist, st)) - (k ? 0.5 : 0) })); l.target = l.legs.reduce((a, b) => a + b.target, 0); }
    lanes.push(l);
  }
  return { event: ev, seed, lanes };
}
function sane(o, tag) {
  const E = EVENTS[o.race.event.id], m = o.res.find(x => x.swim), k = E.dist / 50;
  ok(!o.stuck, tag + ' stuck'); if (m.dq) { ok(m.time == null && m.place == null, tag + ' dq row'); return m; }
  ok(m.time > 0 && m.splits.length === k && m.splits.every((x, i) => isFinite(x) && (!i || x > m.splits[i - 1] + 15)), tag + ' splits ' + m.splits); ok(m.splits[k - 1] === m.time, tag + ' last split');
  ok(m.splits[0] < 60 && (E.relay || m.reaction > 0.5), tag + ' first split/reaction ' + m.reaction); ok(o.res.every(x => x.dq || x.place >= 1), tag + ' places');
  if (E.relay) ok(m.legs.length === 4 && Math.abs(m.legs.reduce((a, l) => a + l.time, 0) - m.time) < 0.03, tag + ' legs'); return m;
}
// 1 every event by hand and by autopilot, with a field, all relay legs
const T0 = Date.now(); let worst = 0;
for (const E of EVENT_LIST) for (const leg of E.relay ? [0, 1, 2, 3] : [0]) {
  const f = field(E.id, E.dist + leg * 7, leg), goal = E.relay ? f.lanes[3].legs[leg].target : f.lanes[3].target;
  const kinds = {}, hand = play(f, 3, P.decent, 1 / 60, s => { for (const w of s.swimmers) ok(isFinite(w.dist) && isFinite(w.phase) && w.x >= -1e-6 && w.x <= 50.001, E.id + ' nan ' + w.dist); }), m = sane(hand, E.id + ' hand ' + leg);
  ok(near(E.relay ? m.swim.legTime : m.time, goal, 0.022), `${E.id} leg ${leg} hand ${(E.relay ? m.swim.legTime : m.time)} vs ${goal.toFixed(2)}`);
  const au = play(f, 3, P.decent, 1 / 60, s => { s.auto = true; }), a = sane(au, E.id + ' auto ' + leg), e = a.time / f.lanes[3].target - 1; worst = Math.max(worst, Math.abs(e)); ok(Math.abs(e) < 0.007, `${E.id} auto ${a.time} vs ${f.lanes[3].target.toFixed(2)}`);
  const s = Race.create(f); s.auto = true; let ex = 0; for (let i = 0; i < 1e4 && s.phase !== 'done'; i++) { s.step(16 / 60 + (i % 3) * 0.3); ex += s.drain().filter(e => e.type === 'exchange' && e.lane === 4).length; }
  ok(s.results().find(x => x.swim).time === a.time, E.id + ' auto depends on dt ' + s.results().find(x => x.swim).time + ' ' + a.time); if (E.relay) ok(ex === 3, E.id + ' exchanges ' + ex);
}
console.log('events', n, 'checks, auto worst', (worst * 100).toFixed(2) + '%', Date.now() - T0 + 'ms');
// 2 toggling the autopilot at random
let tw = 0; for (const E of EVENT_LIST) for (let k = 0; k < (E.dist > 400 ? 1 : 5); k++) {
  const r = rng(k * 91 + E.dist), f = field(E.id, k + 50, k % 4); let prev = -1;
  const o = play(f, k, P.decent, 1 / 60, s => { if (r() < 0.012) s.auto = !s.auto; const d = s.player.dist; ok(d >= prev - 0.25 && d - prev < 3.5, `${E.id} jump ${prev} ${d} ${s.player.state}`); prev = d; }), m = sane(o, E.id + ' toggle');
  const e = m.time / f.lanes[3].target - 1; tw = Math.max(tw, Math.abs(e)); ok(e > -0.025 && e < 0.075, `${E.id} toggle off by ${(e * 100).toFixed(1)}%`);
}
// constant flicking must not be a cheat
const fl = play(field('M100free', 9), 1, P.decent, 1 / 60, (s, g) => { if (g % 6 === 0) s.auto = !s.auto; }); ok(fl.res.find(x => x.swim).time > field('M100free', 9).lanes[3].target * 0.985, 'flicking is fast');
console.log('toggles', n, 'worst', (tw * 100).toFixed(1) + '%');
// 3 idle, mashing, holding, in every event
const idle = () => {}, hold = s => { s.press('L'); s.press('R'); }, mash = (s, i) => { const k = i % 4; k === 0 ? s.press('L') : k === 1 ? s.release('L') : k === 2 ? s.press('R') : s.release('R'); };
for (const E of EVENT_LIST) for (const [nm, fn] of [['idle', idle], ['hold', hold], ['mash', mash]]) for (const lv of ['easy', 'normal', 'hard']) {
  if (E.dist > 400 && lv !== 'normal') continue; const s = Race.create({ ...field(E.id, 5, 2), difficulty: lv }); let i = 0; for (; i < 2e5 && s.phase !== 'done' && !s.falseStart; i++) { s.step(1 / 60); s.drain(); s.cue; if (s.phase === 'racing') fn(s, i); }
  const m = s.results().find(x => x.swim), g = s.player.ref.target; ok(i < 2e5, `${E.id} ${nm} stuck`); if (!m.dq && !E.relay) ok(m.time > g * 1.02 && m.time < g * 3.2, `${E.id} ${nm} ${lv} ${m.time} vs ${g.toFixed(1)}`); if (E.relay && nm !== 'idle' && lv === 'hard') ok(m.dq, 'early relay start not punished');
}
// 4 same presses, any dt
for (const ev of ['M100free', 'F200im', 'M100breast', 'F400free', 'M4x100medley']) { const t = [1 / 120, 1 / 60, 1 / 30, 1 / 15].map(dt => { const s = Race.create(field(ev, 11, 1)), per = Math.round(1 / 15 / dt); for (let j = 0; j < 9e3 && s.phase !== 'done'; j++) { for (let k = 0; k < per; k++) s.step(dt); if (s.phase !== 'racing') continue; if (j % 16 === 0) { s.press('L'); s.press('R'); } else if (j % 16 === 5) { s.release('L'); s.release('R'); } else if (j % 16 === 9) { s.press('L'); s.release('L'); } } return JSON.stringify(s.results()); }); ok(t.every(x => x === t[0]), ev + ' depends on dt'); }
// 5 difficulty and false starts
for (const lv of ['easy', 'normal', 'hard']) { const s = Race.create({ ...field('F100free', 4), difficulty: lv }); while (s.phase !== 'marks') s.step(1 / 60); s.press('L'); s.step(0.1); const e = s.drain().find(e => e.type === 'false'); ok(!!e, 'false event'); ok(lv === 'hard' ? s.player.dq && !s.falseStart && e.dq : s.falseStart, lv + ' false start'); if (lv === 'hard') { for (let i = 0; i < 9e3 && s.phase !== 'done'; i++) s.step(1 / 30); ok(s.phase === 'done' && s.results().at(-1).dq === 'False start', 'dq race ends'); } }
for (const ev of ['M100free', 'F200im', 'M200breast', 'F400free']) { const t = ['easy', 'normal', 'hard'].map(d => [1, 2, 3, 4, 5, 6].reduce((a, i) => a + solo(ev, P.beginner, i, { opts: { difficulty: d } }).res[0].time, 0)); ok(t[0] < t[1] && t[1] < t[2], ev + ' difficulty order ' + t); }
// 6 strokes and turns
for (const [ev, kinds, st] of [['M100back', ['flip', 'touch'], 'back'], ['F100fly', ['wall', 'touch'], 'fly'], ['M400im', ['wall', 'flip', 'touch'], 'fly'], ['F200breast', ['wall', 'touch'], 'breast']]) { const seen = new Set(); let first = null, max = 0; const o = play(field(ev, 2), 2, P.decent, 1 / 60, s => { first = first || s.player.stroke; if (s.cue) seen.add(s.cue.kind); }); ok(first === st && kinds.every(k => seen.has(k)) && ['flip', 'wall'].every(k => kinds.includes(k) || !seen.has(k)), ev + ' ' + [...seen]); }
console.log(bad ? bad + ' FAILED of ' + n : 'all ' + n + ' passed', Date.now() - T0 + 'ms'); process.exitCode = bad ? 1 : 0;
