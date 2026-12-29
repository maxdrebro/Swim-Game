// node test/bots.js        how players of different skill do in every event, against the lane's target
// node test/bots.js cal    works out the speed table (TUNE.cal) again and writes it into js/player.js
for (const f of ['data', 'sim', 'player', 'field']) require('../js/' + f + '.js');
const { Race, makeField, fmt } = LC;
// Skill: sd = timing scatter, react = reaction, up = where in the breakout zone (0-1), slipup = share of wrong taps, tempo = against the advised tempo
const P = {
  perfect: { sd: 0, react: 0.17, up: 0.6, slipup: 0, tempo: 1 }, expert: { sd: 0.02, react: 0.2, up: 0.6, slipup: 0, tempo: 1 },
  decent: { sd: 0.035, react: 0.25, up: 0.5, slipup: 0.01, tempo: 1.02 }, beginner: { sd: 0.07, react: 0.33, up: 0.15, slipup: 0.05, tempo: 1.04 },
  sprinter: { sd: 0.03, react: 0.22, up: 0.5, slipup: 0, flat: 0.9 }, cruiser: { sd: 0.03, react: 0.25, up: 0.5, slipup: 0, flat: 1.27 }
};
// Plays one race. hook(race) is called every frame.
function play(simOpts, seed, o, dt = 1 / 60, hook) {
  const s = Race.create(simOpts), me = s.player, r = LC.rng(seed + 5), n = sd => r.norm() * sd; let aim = null, down = null, key = '', g = 0;
  const off = () => { s.release('L'); s.release('R'); down = null; };
  while (s.phase !== 'done' && !s.falseStart && g++ < 1.5e5) {
    s.step(dt); s.drain(); if (hook) hook(s, g); const c = s.cue; if (!c) { if (s.auto && key) { key = ''; off(); } continue; }
    const c1 = c.kind + Math.floor(me.dist / 50);
    if (c.kind === 'go') { if (key !== c1) { key = c1; aim = s.clock + o.react + Math.abs(n(o.sd)); } if (aim != null && s.clock >= aim) { s.press('L'); down = 'L'; aim = null; } }
    else if (c.kind === 'kick') { if (key !== 'k') { key = 'k'; aim = (c.lo + c.hi) / 2 + n(o.sd); } if (c.t >= aim) { off(); key = ''; } }
    else if (c.kind === 'under') { if (key !== c1) { key = c1; aim = c.lo + (c.hi - c.lo) * o.up + n(o.sd * 1.7); } if (!down && c.t < aim) { s.press('L'); down = 'L'; } if (down && c.t >= aim) off(); }
    else if (c.kind === 'stroke') {
      const k = 's' + s.log.taps + me.dir;
      if (key !== k) { key = k; const w = s.wants, x = o.flat || w * (w < 0.96 ? 1 : o.tempo); aim = (x * c.ref + n(o.sd) * Math.sqrt(c.ref / 0.54)) / c.span; }
      if (c.t >= aim) { const w = r() < o.slipup, side = c.side || 'L'; if (c.both) { s.press('L'); if (!w) s.press('R'); if (me.stroke !== 'breast') off(); } else { s.press(w ? (side === 'L' ? 'R' : 'L') : side); off(); } key = ''; }
    } else if (c.kind === 'flip' || c.kind === 'wall' || c.kind === 'touch') { if (key !== c1) { key = c1; aim = (c.plo + c.phi) / 2 + n(o.sd * 1.6); } if (aim != null && c.t >= aim) { s.press('L'); down = 'L'; aim = null; } }
  }
  return { race: s, res: s.results(), stuck: g >= 1.5e5 };
}
// The player's lane alone, at a given strength (rating 0-99 -> time)
function solo(ev, o, seed, extra = {}, rating = 70) {
  const E = LC.EVENTS[ev], x = { sex: E.sex, tech: 60, speed: 60, endur: 60, ...extra.sw }, leg = extra.playerLeg ?? 0, target = LC.ratingToTime(rating, E.wr);
  const lane = { lane: 4, id: 'me', name: 'You', ...x, target, plan: 'even', player: true };
  if (E.relay) { lane.playerLeg = leg; lane.legs = E.legStrokes.map((st, i) => ({ id: i === leg ? 'me' : 'm' + i, name: 'Mate ' + i, ...x, sex: E.legSex[i], stroke: st, target: LC.ratingToTime(rating, LC.legRecord(E.legSex[i], E.legDist, st)) - (i ? 0.5 : 0) })); lane.target = lane.legs.reduce((a, l) => a + l.target, 0); }
  return play({ event: ev, seed, lanes: [lane], ...extra.opts }, seed, o, extra.dt, extra.hook);
}
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
module.exports = { play, solo, P, mean };
if (require.main === module) {
  const reps = d => d >= 800 ? 4 : d >= 400 ? 8 : 24, evs = LC.EVENT_LIST.filter(e => !e.relay);
  if (process.argv[2] === 'cal') {
    const fs = require('fs'), file = __dirname + '/../js/player.js', out = {};
    for (const e of evs.filter(e => e.sex === 'M')) {
      const at = (pace, slow) => mean(Array.from({ length: reps(e.dist) * 2 }, (_, i) => solo(e.id, P.decent, i * 13 + 1, { opts: { cal: [pace, 0, 0, 0], slow } }).res[0].time));
      let pace = 1; const want = Race.TUNE.refTime(e.dist, e.stroke); // at a stretch of 1 a decent club swimmer
      for (let k = 0; k < 4; k++) pace *= 1 + (at(pace, 1) / want - 1) * 1.15;
      pace = +pace.toFixed(4); out[e.dist + e.stroke] = [pace, ...[0.95, 1.2, 1.5].map(x => +at(pace, x).toFixed(2))];
    }
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\/\*CAL\*\/.*?\/\*END\*\//s, '/*CAL*/' + JSON.stringify(out).replace(/"(\w+)":/g, "'$1': ").replace(/\],/g, '],\n      ').replace(/\{/, '{\n      ') + '/*END*/'));
    console.log(JSON.stringify(out));
  } else {
    console.log('percent against target: '.padEnd(12) + Object.keys(P).join('  '));
    for (const e of evs) { const T = LC.ratingToTime(70, e.wr); let left = '';
      console.log(e.id.padEnd(11), Object.entries(P).map(([k, o]) => { const a = Array.from({ length: Math.ceil(reps(e.dist) / 2) }, (_, i) => solo(e.id, o, i * 31 + 7).res[0]); if (k === 'decent') left = a[0].swim.left.toFixed(2) + ' ' + a[0].splits.map((x, i) => (x - (i ? a[0].splits[i - 1] : 0)).toFixed(1)).slice(0, 8).join(' '); return ((mean(a.map(x => x.time)) / T - 1) * 100).toFixed(1).padStart(6) + (mean(a.map(x => x.swim.dry ? 1 : 0)) > 0.5 ? '*' : ' '); }).join('  '), ' left', left); }
    for (const lv of ['easy', 'normal', 'hard']) console.log(lv.padEnd(7), ['M100free', 'F200im', 'M400free', 'F100breast'].map(ev => ev + ' ' + ['perfect', 'decent', 'beginner'].map(k => ((mean(Array.from({ length: 8 }, (_, i) => solo(ev, P[k], i * 7 + 3, { opts: { difficulty: lv } }).res[0].time)) / LC.ratingToTime(70, LC.EVENTS[ev].wr) - 1) * 100).toFixed(1)).join('/')).join('   '));
  }
}
