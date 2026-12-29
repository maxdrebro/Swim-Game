// Run: node test/sim.test.js
require('../js/data.js'); require('../js/sim.js');
const LC = globalThis.LC, { Sim } = LC; let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c && ++fails < 40) console.log('FAIL', m); }, pct = x => (x * 100).toFixed(2) + '%';
function lanesFor(ev, mult, o = {}) {
  return LC.LANE_ORDER.map((lane, i) => {
    const k = mult + i * 0.006, b = { tech: 60, speed: 60, endur: 60, skin: 1, hair: 1, ...(i ? {} : o) };
    const legs = ev.relay ? ev.legStrokes.map((s, j) => ({ ...b, id: `L${lane}-${j}`, name: 'x', stroke: s, sex: ev.legSex[j], target: LC.legRecord(ev.legSex[j], ev.legDist, s) * k - (j ? 0.5 : 0) })) : null;
    return { ...b, lane, id: 'L' + lane, name: 'S' + lane, team: 'T', c1: '#fff', c2: '#000', sex: ev.sex, mine: !i, player: !i, plan: ['even', 'fast', 'negative'][i % 3], legs, target: legs ? legs.reduce((a, l) => a + l.target, 0) : ev.wr * k };
  });
}
const mk = (id, mult, seed, o) => ({ event: id, seed, lanes: lanesFor(LC.EVENTS[id], mult, o) });
function run(opts, bot, dt = 1 / 60, watch) { const sim = Sim.create(opts), me = sim.swimmers.find(s => s.ref.player); let g = 0; while (sim.phase !== 'done' && g++ < 4e5) { if (bot) bot(sim, me); sim.step(dt); if (watch) watch(sim); sim.drain(); } ok(sim.phase === 'done', opts.event + ' never ended'); return sim; }
const mine = sim => sim.results().find(r => r.coach), err = (o, r) => r.time / o.lanes.find(l => l.player).target - 1;

let worst = 0; for (const id in LC.EVENTS) for (const mult of [1, 1.15, 1.4]) for (let seed = 1; seed <= 5; seed++) {
  const o = mk(id, mult, seed * 77); for (const r of Sim.quick(o)) { const t = o.lanes.find(l => l.lane === r.lane); if (!t.player) { worst = Math.max(worst, Math.abs(r.time / t.target - 1)); ok(Math.abs(r.time / t.target - 1) < 0.0063, id + ' rival error'); } ok(r.splits.length === LC.EVENTS[id].dist / 50 && r.splits.every((x, i) => !i || x > r.splits[i - 1]), id + ' splits'); }
}
console.log('rivals: worst error', pct(worst));

const types = { sprinter: { speed: 80, endur: 45 }, allround: { speed: 60, endur: 60 }, stayer: { speed: 45, endur: 80 }, tired: { speed: 60, endur: 60, tank: -0.12 } };
console.log('\nbest plan (0 easy, 1 steady, 2 strong, 3 all out) and what it is worth; then time against target, mean of 12 seeds');
for (const id of ['M50free', 'M100free', 'M200free', 'M400free', 'M800free', 'M1500free', 'M200im']) for (const [n, t] of Object.entries(types)) {
  const ev = LC.EVENTS[id], T = { ...t, ...(id === 'M200im' ? { strokes: { free: 70, back: 50, breast: 45, fly: 65 } } : {}) }, b = Sim.bestPlan(ev, T), k = b.efforts.length;
  const mean = (e, bot) => { let s = 0; for (let i = 1; i <= 12; i++) { const o = mk(id, 1.12, i * 31, { ...T, efforts: e }); s += err(o, mine(run(o, bot, 0.1))); } return pct(s / 12); };
  const all = new Array(k).fill(3), st = new Array(k).fill(1), dflt = st.map((x, i) => i === k - 1 ? 2 : 1);
  const smart = (sim, me) => { const L = sim.event.dist, left = 1 - me.dist / L; if (me.tiedUp) sim.call('hold'); else if (left < 0.33 && me.energy > left * 1.3 + 0.03) sim.call('go'); }, silly = sim => sim.call('go');
  console.log(id.padEnd(10), n.padEnd(9), b.efforts.join(''), pct(b.gain).padStart(6), '| best', mean(b.efforts), 'best+calls', mean(b.efforts, smart), 'default', mean(dflt), 'default+calls', mean(dflt, smart), 'steady', mean(st), 'all out', mean(all), 'early shouts', mean(b.efforts, silly));
}
for (const x of ['safe', 'normal', 'risky']) { let s = 0, n = 0, dq = 0; for (let i = 0; i < 300; i++) { const o = mk('M4x100free', 1.1, i, { exchange: x }), r = mine({ results: () => Sim.quick(o) }); if (r.dq) dq++; else { s += r.time - o.lanes.find(l => l.player).target; n++; } } console.log('relay', x, 'mean', (s / n).toFixed(2), 's, disqualified', pct(dq / 300)); }

// motion, frame rate, determinism, coarse against fine
let acc = 0; for (const id of ['M50back', 'F200breast', 'M400im', 'F4x100medley', 'M100fly']) {
  const last = new Map(), o = mk(id, 1.1, 9, { efforts: undefined });
  run(o, (sim, me) => { if (me.dist > 20) sim.call('go'); }, 1 / 60, sim => { for (const s of sim.swimmers) { const p = last.get(s.lane); if (p && p.state === s.state && s.state === 'swim') { acc = Math.max(acc, Math.abs(s.v - p.v) * 60); ok(s.dist >= p.dist - 1e-6, id + ' backwards'); } if (s.state === 'under' && s.stroke !== 'breast') ok((s.dir > 0 ? s.x : 50 - s.x) < 15, id + ' past 15 m'); last.set(s.lane, { state: s.state, v: s.v, dist: s.dist }); } });
}
console.log('\nmax surface acceleration', acc.toFixed(1), 'm/s2');
for (const id of ['F200free', 'M400im', 'M4x100medley']) for (let i = 1; i < 8; i++) { const j = d => JSON.stringify(run(mk(id, 1.1, i, { efforts: LC.EVENTS[id].relay ? undefined : [2, 1, 1, 3] }), null, d).results()); const a = j(1 / 60); ok(a === j(0.25), id + ' frame rate'); ok(a === j(1 / 60), id + ' determinism'); const q = Sim.quick(mk(id, 1.1, i, { efforts: LC.EVENTS[id].relay ? undefined : [2, 1, 1, 3] })), f = JSON.parse(a); for (const r of q) { const w = f.find(x => x.lane === r.lane); ok(Math.abs(w.time - r.time) < (r.coach ? 0.5 : 0.08), `${id} quick differs ${(w.time - r.time).toFixed(2)}`); } }
let t0 = performance.now(); for (let i = 0; i < 20; i++) Sim.quick(mk('M1500free', 1.1, i)); console.log('quick 1500', ((performance.now() - t0) / 20).toFixed(1), 'ms');
const s = run(mk('M200free', 1.1, 5, { efforts: [2, 1, 1, 3] })); console.log(mine(s), s.marks()[0]);
console.log(`\n${checks - fails}/${checks} checks passed`);
