// LC.Race: any race where the player swims a lane with two pads. Rivals come from LC.Sim.
// Pure logic, no DOM. The result looks like an LC.Sim race (swimmers, clock, drain, results), so the view can draw both.
//   race.press('L'|'R'), race.release('L'|'R')   press and release of a pad
//   Beep: press and hold to dive, keep holding to dolphin kick, let go to come up.
//   Swim: tap left and right in turn. Quick taps are fast but tiring, slow taps save energy, even taps build rhythm.
//   Fly and breaststroke use both pads together; in breaststroke letting go is the kick, then you glide.
//   Walls: near the wall any press turns (hold to stay under). Near the finish any press reaches for the touch.
//
// create({event, seed, lanes, difficulty:'easy'|'normal'|'hard'})   every id in LC.EVENTS. One lane has player:true, in relays also playerLeg 0-3 (default 3).
//   Normal play lands about on the lane's target (relays: on legs[playerLeg].target). speed, endur and tech shape top speed, tank and walls.
//   Relay lanes: legs:[{id,name,sex,target,tech,speed,endur,stroke}] as for LC.Sim, targets of legs 1-3 include the flying start.
// race.auto        get/set at any time. An autopilot swims at the swimmer's own level, press() does nothing. Dead tired swimmers stay tired.
// race.step(dt)    any dt, so fast forward is step(dt * 16). Same race whatever dt is.
// race.mine        true while the player is the one swimming (always, except in relays when a teammate swims)
// race.myLeg       0-3 in relays, else 0        race.relay  true|false       race.difficulty
// race.advice      'Easy'|'Race'|'Sprint': the tempo a coach would want right now. race.tempo is seconds per stroke / race pace (below 0.96 = sprint, above 1.12 = easy)
// race.falseStart  true = the race has stopped and must be started again (easy, normal). On hard a false start is a DQ:
//                  event {type:'false', dq:true}, player.dq = 'False start', player.state = 'dq', and the race goes on without you (relays: 'Left early on the exchange')
// cue kinds: wait, go, under, stroke, kick, flip, wall, touch, flipping, reaching as before. New in relays:
//   {kind:'relay', t 0-1}   your teammate is coming in (last 15 m, t = 1 at the touch). Wait for 'go' (they touched), then press. Too early: slow start, on hard a DQ
//   cue is null while a teammate swims and while auto is on
// events are those of LC.Sim plus quality, kick, warn, false. Relays also emit 'exchange' {lane, leg, time}. No 'stroke' events while auto is on.
// results() rows as LC.Sim (relays with legs). Your row has swim = {...log, left, dry, gap, first, second, clean, auto (share swum by the autopilot), leg, legTime}
(function (g) {
  const LC = g.LC = g.LC || {};
  const POOL = 50, H = 1 / 120;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, cents = t => Math.round(t * 100) / 100;
  const curve = (pts, x) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, u] = pts[i - 1], [b, v] = pts[i]; return lerp(u, v, clamp((x - a) / (b - a), 0, 1)); } return pts[pts.length - 1][1]; };

  const TUNE = {
    // Per stroke: gold = seconds since the last stroke when the next one counts, tired = the same with an empty tank,
    // cruise = gap -> metres per second, ref = the gap the energy tank is measured at, both = needs both pads,
    // surge = how much speed swings inside a stroke, up = metres where coming up pays best
    strokes: {
      free:   { gold: [0.45, 0.72], tired: [0.52, 0.70], start: 0.58, ref: 0.54, span: 1, even: 0.05, surge: 0.05, up: [8, 12], cruise: [[0.40, 1.87], [0.46, 2.00], [0.54, 1.935], [0.62, 1.835], [0.72, 1.70], [0.85, 1.49]] },
      back:   { gold: [0.52, 0.82], tired: [0.58, 0.78], start: 0.66, ref: 0.62, span: 1.1, even: 0.045, surge: 0.04, up: [8, 12], cruise: [[0.46, 1.66], [0.54, 1.82], [0.62, 1.76], [0.72, 1.67], [0.82, 1.55], [0.95, 1.36]] },
      fly:    { gold: [0.92, 1.30], tired: [1.00, 1.24], start: 1.12, ref: 1.08, span: 1.7, even: 0.075, surge: 0.13, up: [8, 12], both: true, cruise: [[0.85, 1.84], [0.95, 1.99], [1.08, 1.92], [1.20, 1.83], [1.32, 1.71], [1.50, 1.48]] },
      breast: { gold: [1.02, 1.52], tired: [1.12, 1.45], start: 1.26, ref: 1.20, span: 2, even: 0.065, surge: 0.24, up: [6.5, 10.5], both: true, cruise: [[0.92, 1.38], [1.04, 1.545], [1.20, 1.485], [1.38, 1.40], [1.52, 1.30], [1.75, 1.10]] }
    },
    kickHold: [0.24, 0.60], kickSpan: 0.95,           // breaststroke: seconds to hold the pull before letting go
    together: 0.18,                                   // two thumbs count as one stroke within this many seconds
    imPace: { fly: 0.93, back: 0.885, breast: 0.975, free: 0.885 },                                    // medley swimmers hold back a little for four strokes
    tank: { 50: 1.15, 100: 0.77, 200: 0.75, 400: 0.68, 800: 0.665, 1500: 0.66, im200: 0.8, im400: 0.75 },   // seconds of race pace swimming in the tank, as a share of the race time
    // longer races: slower strokes, shorter time under water, and a finish where tiredness hurts less
    slower: { 50: 1, 100: 1, 200: 1.12, 400: 1.27, 800: 1.35, 1500: 1.4 },
    upLong: [5, 9], endKick: 0.6,
    // what a coach would ask for: tempo (times race pace) for most of the race and for the last 15%
    plan: { 50: [0.94, 0.94], 100: [1.05, 1.0], 200: [1.06, 0.98], 400: [1.15, 0.98], 800: [1.16, 0.98], 1500: [1.17, 0.98], im200: [1.07, 1.04], im400: [1.13, 1.03] },
    levels: { easy: { zone: 1.35, pen: 0.6 }, normal: { zone: 1, pen: 1 }, hard: { zone: 0.75, pen: 1.25 } },
    // calibration by "node test/bots.js cal" (run it again after changing speeds or tanks): speed factor, then the time of a decent swim with the clock stretched by 0.95, 1.2, 1.5
    cal: /*CAL*/{
      '50free': [1.0811,21.44,26.9,33.53],
      '100free': [1.0009,47.68,59.95,74.7],
      '200free': [0.8977,104.65,131.81,164.49],
      '400free': [0.8586,226.11,285.02,355.78],
      '800free': [0.8369,463.36,585.42,730.3],
      '1500free': [0.8179,889.99,1124.55,1402.23],
      '50back': [1.0533,24.2,30.34,37.76],
      '100back': [0.9792,52.97,66.64,83.02],
      '200back': [0.8859,114.86,144.72,180.57],
      '50breast': [1.1205,26.68,33.53,41.89],
      '100breast': [1.1034,58.4,73.85,92.38],
      '200breast': [1.0161,128.05,162.23,203.06],
      '50fly': [0.9945,22.88,28.7,35.7],
      '100fly': [0.9374,50.84,63.91,79.52],
      '200fly': [0.8292,113.4,142.59,177.55],
      '200im': [0.9973,115.81,145.87,181.97],
      '400im': [0.9501,249.3,314.54,392.64]}/*END*/,
    rhythm: 0.055,                                    // speed gained in full rhythm
    flipZone: 4.6, flip: [0.9, 1.8], flipBest: [1.15, 1.5],     // metres from the wall
    wallWarn: 12, slack: 0.45, slackHard: 0.9,                  // metres of warning before a wall, and how far outside the gold a press still counts as an early flip
    touchZone: 4.2, touch: [0.65, 1.6], touchBest: [0.85, 1.25],
    kick: 2.12, breath: 3.9,                          // dolphin kick speed, and seconds before the breath runs short
    order: ['fly', 'back', 'breast', 'free']
  };

  const wide = ([a, b], k) => [(a + b) / 2 - (b - a) / 2 * k, (a + b) / 2 + (b - a) / 2 * k];
  // The stroke table for one distance and difficulty
  function strokeTable(name, k, zone, long) {
    const T = TUNE.strokes[name], m = a => a.map(x => x * k);
    return { ...T, gold: wide(m(T.gold), zone), tired: wide(m(T.tired), zone), start: T.start * k, ref: T.ref * k, span: T.span * k, even: T.even * k * zone, up: wide(T.up, zone), upWall: wide(long && name !== 'breast' ? TUNE.upLong : T.up, zone), cruise: T.cruise.map(([x, v]) => [x * k, v]) };
  }
  // How much the clock is stretched so that a decent swim takes `time`
  function stretch(cal, time) {
    const K = [0.95, 1.2, 1.5], t = cal.slice(1), i = time < t[1] ? 0 : 1;
    return clamp(K[i] + (time - t[i]) / (t[i + 1] - t[i]) * (K[i + 1] - K[i]), 0.7, 3);
  }

  function create(opts) {
    const event = LC.EVENTS[opts.event], relay = !!event.relay, ref = opts.lanes.find(l => l.player), myLeg = relay ? clamp(ref.playerLeg ?? 3, 0, 3) : 0;
    const total = event.legDist, base = myLeg * total, legN = total / POOL, kind = relay ? event.legStrokes[myLeg] : event.stroke, im = kind === 'im', flying = myLeg > 0;
    const strokeOf = n => im ? TUNE.order[Math.min(3, Math.floor(n * 4 / legN))] : kind, long = total >= 400;
    const src = relay && ref.legs && ref.legs[myLeg] || ref, LV = TUNE.levels[opts.difficulty] || TUNE.levels.normal, Z = event.legDist === 50 && LV.zone < 1 ? 0.85 : LV.zone, PEN = LV.pen, hard = opts.difficulty === 'hard';
    let goal = src.target; if (relay && !(ref.legs && ref.legs.length)) { const rec = event.legStrokes.map((st, i) => LC.legRecord(event.legSex[i], total, st)); goal = ref.target * rec[myLeg] / rec.reduce((a, b) => a + b, 0); }
    const CAL = opts.cal || TUNE.cal[total + kind] || [1, 0, 0, 0], slow = opts.slow || stretch(CAL, goal + (flying ? 0.5 : 0));
    // ratings shape the swim around the same target
    const mid = ((src.speed ?? 50) + (src.endur ?? 50) + (src.tech ?? 50)) / 3, lean = k => clamp(((src[k] ?? 50) - mid) / 99, -0.3, 0.3), topSpeed = 0.3 * lean('speed'), tech = 1 + 0.07 * lean('tech');
    const tank = TUNE.tank[im ? 'im' + total : total] * TUNE.refTime(total, kind) * (1 + 0.25 * lean('endur')), refK = im && total === 400 ? 1.08 : im ? 1 : TUNE.slower[total];
    const S = {}; for (const k of TUNE.order) S[k] = strokeTable(k, refK, Z, long);
    const flipW = [TUNE.flipZone, wide(TUNE.flip, Z), wide(TUNE.flipBest, Z)], touchW = [TUNE.touchZone, wide(TUNE.touch, Z), wide(TUNE.touchBest, Z)], kickHold = wide(TUNE.kickHold, Z), kickTop = TUNE.kick * (long ? 0.93 : 1);
    const sim = LC.Sim.create({ event: opts.event, seed: opts.seed, lanes: opts.lanes.filter(l => l !== ref) });
    const me = { lane: ref.lane, ref, leg: 0, stroke: relay ? event.legStrokes[0] : strokeOf(0), dist: 0, x: 0, dir: 1, state: 'block', phase: 0, v: 0, energy: 1, kicking: false, tiedUp: false, splits: [], reaction: null, finish: null, place: 1, dq: null, rate: 0, part: 0 };
    const swimmers = opts.lanes.map(l => l === ref ? me : sim.swimmers.find(s => s.lane === l.lane));
    let q = [], acc = 0, beep = false, tick = 0;
    const emit = e => q.push(e);
    // private swimmer state
    let d = 0, len = 0, t = 0, held = new Set(), diveAt = null, falseStart = false, legT0 = 0, early = false, takeover = null, legEnd = null, grace = 0;
    let T = S[strokeOf(0)], since = 9, avg = T.start, pending = null, pulling = null, kickMul = 1, next = null, arm = 0, armTo = 0, groove = 0, slip = 0;
    let gap0 = 0, wallQ = null, stay = 0, push = 3, contact = false, lungeAt = null, wallT = 0, heldFor = 0, warned = false, dry = null;
    let auto = false, ghost = null, owe = 0, keep = null, autoRun = 0, wallAt = 0;
    const log = { taps: 0, good: 0, gaps: [], early: 0, late: 0, wrong: 0, ups: [], flips: [], touch: null, bestRhythm: 0, tempo: [[], []], per: Array.from({ length: legN }, (_, i) => ({ stroke: strokeOf(i), taps: 0, good: 0, up: null })) };

    const goldNow = () => { const k = clamp(1 - me.energy / 0.2, 0, 1); return [lerp(T.gold[0], T.tired[0], k), lerp(T.gold[1], T.tired[1], k)]; };
    const openTurn = () => strokeOf(len) !== strokeOf(len + 1) || !!T.both;       // hands on the wall, or a flip
    const zoneOf = () => last() || openTurn() ? touchW : flipW;
    const upZone = () => len ? T.upWall : T.up, mine = () => !relay || (me.leg === myLeg && (myLeg === 0 || legT0 > 0) && legEnd == null), out = () => me.finish != null || me.dq != null;
    const planNow = () => TUNE.plan[im ? 'im' + total : total][(len * POOL + d) / total > 0.85 ? 1 : 0];
    const last = () => (len + 1) * POOL >= total;
    const toWall = () => POOL - d, slack = hard ? TUNE.slackHard : TUNE.slack;
    const say = (quality, what, text) => emit({ type: 'quality', lane: me.lane, quality, moment: what, text });

    const race = {
      relay, myLeg, difficulty: opts.difficulty || 'normal', get mine() { return mine(); }, get auto() { return auto; }, set auto(on) { setAuto(!!on); },
      get wants() { return planNow(); }, get advice() { const p = planNow(); return p < 0.96 ? 'Sprint' : p < 1.12 ? 'Race' : 'Easy'; },
      event, swimmers, player: me, clock: 0, phase: 'blocks', lag: 0, step, press, release, drain, results, marks: () => sim.marks(),
      steady(s) { grace = Math.max(grace, s); }, // keeps you kicking for a moment, as if a thumb were down
      get rhythm() { return groove; }, get next() { return next; }, get log() { return log; }, get falseStart() { return falseStart; }, get gap() { return avg; }, get tempo() { return avg / T.ref; }, im,
      // what the pads should show: kind, marker t 0-1, gold zone lo-hi, best zone plo-phi
      get cue() {
        if (falseStart || out() || auto) return null;
        if (!mine()) { const left = base - me.dist; return me.leg === myLeg - 1 && left < 15 ? { kind: 'relay', t: clamp(1 - left / 15, 0, 1) } : null; }
        if (me.state === 'block' || me.state === 'set') return { kind: !beep ? 'wait' : diveAt == null ? 'go' : 'off', held: held.size > 0 };
        if (me.state === 'dive' || me.state === 'under') return { kind: 'under', t: clamp(d / 15, 0, 1), lo: upZone()[0] / 15, hi: upZone()[1] / 15, held: held.size > 0 };
        if (me.state === 'turn') return { kind: 'flipping', held: held.size > 0 };
        if (lungeAt != null) return { kind: 'reaching' };
        const [zone, ok, best] = zoneOf();
        if (toWall() < zone) { const f = m => clamp((zone - m) / zone, 0, 1); return { kind: last() ? 'touch' : openTurn() ? 'wall' : 'flip', wall: toWall(), soon: toWall() > ok[1] + 0.4, t: f(toWall()), lo: f(ok[1]), hi: f(ok[0]), plo: f(best[1]), phi: f(best[0]) }; }
        const wall = toWall() < TUNE.wallWarn ? toWall() : null, end = last();
        if (pulling != null) return { kind: 'kick', wall, end, t: clamp(pulling / TUNE.kickSpan, 0, 1), lo: kickHold[0] / TUNE.kickSpan, hi: kickHold[1] / TUNE.kickSpan };
        const z = goldNow(); return { kind: 'stroke', wall, end, stroke: me.stroke, both: !!T.both, first: !next, side: T.both ? null : next, t: clamp(since / T.span, 0, 1), lo: z[0] / T.span, hi: z[1] / T.span, span: T.span, ref: T.ref };
      }
    };

    function press(side) {
      if (falseStart || out() || auto) return;
      if (race.phase === 'marks' || race.phase === 'blocks') {
        if (race.phase !== 'marks' || myLeg) return;
        if (hard) { emit({ type: 'false', lane: me.lane, dq: true }); return disqualify('False start'); }
        falseStart = true; emit({ type: 'false', lane: me.lane }); return;
      }
      held.add(side);
      if (!mine()) { // a teammate is still in the water
        if (relay && me.leg === myLeg - 1 && base - me.dist < 4 && me.state !== 'turn' && !early) { early = true; emit({ type: 'false', lane: me.lane, relay: true, dq: hard }); if (hard) return disqualify('Left early on the exchange'); say('early', 'start', 'Too early! Wait for the touch'); }
        return;
      }
      if (me.state === 'block' || me.state === 'set') {
        if (diveAt == null) {
          const rt = race.clock - legT0, a = flying ? 0.2 : 0.24, b = flying ? 0.34 : 0.36;
          leave(flying ? rt : 0.42 + rt); say(rt < a ? 'perfect' : rt < b ? 'good' : 'late', 'start', rt < a ? 'Great start!' : rt < b ? 'Good start' : 'Slow off the block');
        }
        return;
      }
      if (me.state !== 'swim' || lungeAt != null) return;
      if (toWall() < zoneOf()[0] && toWall() > zoneOf()[1][1] + slack) return; // just one more stroke tap, not a flip
      if (toWall() < zoneOf()[0]) return last() ? reach() : flip(false);
      if (!T.both) return tap(side, since);
      if (pulling != null) return; // already pulling
      if (pending && pending.side !== side) { const at = pending.at; pending = null; tap('B', at); since -= at; } else pending = { side, at: since, age: 0 };
    }
    const leave = rt => { diveAt = legT0 + rt; if (myLeg) { takeover = cents(rt); emit({ type: 'exchange', lane: me.lane, time: takeover, leg: myLeg }); } else me.reaction = cents(rt); };
    function disqualify(why) { me.dq = why; me.state = 'dq'; me.v = 0; me.phase = 0; me.kicking = false; ghost = null; }
    function release(side) { held.delete(side); if (pulling != null && held.size < 2) kick(); }
    // Breaststroke: letting go finishes the pull and kicks
    function kick() {
      const h = pulling, ok = h >= kickHold[0] && h <= kickHold[1]; pulling = null; kickMul = ok ? 1.02 : 1.02 - 0.09 * PEN; emit({ type: 'kick', lane: me.lane });
      if (!ok) { groove = Math.max(0, groove - 0.2 * PEN); say(h < kickHold[0] ? 'early' : 'late', 'stroke', h < kickHold[0] ? 'Short pull' : 'Kick sooner'); }
    }

    function tap(side, dt) {
      const z = goldNow(), P = log.per[len], lo0 = T.cruise[0][0], hi0 = T.cruise[T.cruise.length - 1][0];
      log.taps++; P.taps++;
      if (next && side !== next) { log.wrong++; groove = 0; me.v *= 1 - 0.06 * PEN; say('bad', 'stroke', 'Other arm!'); return; }
      emit({ type: 'stroke', lane: me.lane, side });
      if (!next) { avg = T.start; log.good++; P.good++; } // first stroke after coming up sets nothing
      else if (dt < z[0]) { slip = 0.4 * PEN; groove = Math.max(0, groove - 0.5 * PEN); me.energy = Math.max(0, me.energy - 0.008 * PEN * Math.min(1, 100 / total)); log.early++; say('early', 'stroke', 'Too quick, slipping'); avg = lerp(avg, Math.max(dt, lo0), 0.3); }
      else if (dt > z[1]) { groove = Math.max(0, groove - 0.4 * PEN); log.late++; avg = lerp(avg, Math.min(dt, hi0), 0.5); say('late', 'stroke', ''); }
      else {
        const even = Math.abs(dt - avg) < T.even; groove = clamp(groove + (even ? (T.both ? 0.17 : 0.1) : -0.15 * PEN), 0, 1); log.good++; P.good++; log.gaps.push(dt); log.tempo[Math.min(1, len)].push(dt);
        avg = lerp(avg, dt, 0.4); say(even ? 'perfect' : 'good', 'stroke', '');
      }
      log.bestRhythm = Math.max(log.bestRhythm, groove);
      next = side === 'B' ? 'B' : side === 'L' ? 'R' : 'L'; since = side === 'B' ? since : 0; armTo = T.both ? Math.ceil(arm - 0.02) + 1 : armTo + 0.5; if (T.both) arm = Math.max(arm, armTo - 1);
      if (me.stroke === 'breast') { pulling = 0; if (held.size < 2) kick(); }
    }

    function flip(late) {
      const w = toWall(), [, z, b] = zoneOf(); pulling = pending = null;
      wallQ = late ? 'missed' : w >= b[0] && w <= b[1] ? 'perfect' : w >= z[0] && w <= z[1] ? 'good' : w > z[1] ? 'early' : 'late';
      gap0 = Math.max(0.05, w); contact = false; t = 0; me.state = 'turn'; me.phase = 0; groove *= 0.7;
      const K = { perfect: [0.24, 2.85], good: [0.29, 2.7], early: [0.38, 2.4], late: [0.44, 2.4], missed: [0.75, 2.3] }[wallQ]; stay = 0.24 + (K[0] - 0.24) * PEN + (openTurn() ? 0.44 : 0); push = (2.85 + (K[1] - 2.85) * PEN) * tech;
      log.flips.push(wallQ); say(wallQ, 'flip', { perfect: 'Perfect turn!', good: 'Good turn', early: 'Too far from the wall', late: 'Jammed the turn', missed: openTurn() ? 'Missed the wall' : 'Missed the flip' }[wallQ]);
    }
    function reach() {
      const w = toWall(), z = touchW[1], b = touchW[2]; lungeAt = 0; pulling = pending = null;
      log.touch = w >= b[0] && w <= b[1] ? 'perfect' : w >= z[0] && w <= z[1] ? 'good' : w > z[1] ? 'early' : 'late';
      say(log.touch, 'touch', { perfect: 'Perfect touch!', good: 'Good touch', early: 'Gliding in...', late: 'Short stroke' }[log.touch]);
    }
    function surface(forced) {
      const Z0 = upZone();
      me.state = 'swim'; t = 0; next = null; since = 0.25; arm = armTo = 0; slip = 0; kickMul = 1; pending = pulling = null; avg = T.start; log.ups.push(cents(d)); log.per[len].up = d >= Z0[0] && d <= Z0[1];
      if (forced) { me.v = Math.min(me.v, 1.45); say('late', 'up', me.stroke === 'breast' ? 'Out of breath' : '15 m! Too long under'); }
      else say(d >= Z0[0] && d <= Z0[1] ? 'perfect' : d < Z0[0] ? 'early' : 'late', 'up', d >= Z0[0] && d <= Z0[1] ? 'Great breakout!' : d < Z0[0] ? 'Up early' : 'Up late');
      emit({ type: 'breakout', lane: me.lane });
    }
    function spend(sec) {
      if (total >= 200 && !im && (len * POOL + d) / total > 0.85) sec *= TUNE.endKick; // the end is near
      me.energy = Math.max(0, me.energy - sec / slow / tank); if (me.energy <= 0 && !me.tiedUp) { me.tiedUp = true; dry = Math.round(me.dist - base); emit({ type: 'dry', lane: me.lane }); }
    }

    function move() { // one sub-step of the player's lane, in men's speeds
      const h = H / slow; t += H;
      switch (me.state) {
        case 'block': case 'set':
          if (diveAt == null && race.clock - legT0 > (flying ? 1 : 1.4)) { leave(flying ? 1 : 1.4); say('late', 'start', 'Asleep on the block'); }
          if (diveAt != null && race.clock >= diveAt) { me.state = 'dive'; t = 0; me.phase = 0; }
          return;
        case 'dive':
          me.phase = clamp(t / 0.42, 0, 1); d = (me.stroke === 'back' ? 2.5 : 3.1) * me.phase; me.v = (me.stroke === 'back' ? 3 : 3.7) / slow;
          if (t >= 0.42) { me.state = 'under'; t = 0; push = (me.stroke === 'back' ? 3.15 : 3.5) * tech; me.phase = 0; heldFor = 0; emit({ type: 'splash', lane: me.lane, leg: myLeg }); }
          break;
        case 'under': {
          grace = Math.max(0, grace - H); const hold = held.size > 0 || grace > 0, br = me.stroke === 'breast'; if (hold) heldFor += H;
          const tired = lerp(0.9, 1, clamp(me.energy / 0.25, 0, 1)), kick = Math.max(1.1, (br ? 1.42 : im ? kickTop * 0.97 : kickTop) * tech - 0.45 * Math.max(0, heldFor / slow - TUNE.breath)) * tired, base = hold ? kick : 0.9;
          // the glide off the block or wall fades at the same rate as it does for rivals in LC.Sim
          const v = base + (push - base) * Math.exp(-t / (len ? 0.9 : 1.05)) + (br && hold ? 0.55 * Math.exp(-(((t - 1.7) / 0.3) ** 2)) : 0); // breaststroke gets one pull-out
          me.v = v / slow; d += v * h;
          if (br) me.phase = clamp(t / 3.2, 0, 0.999); if (hold) { if (!br) me.phase = (me.phase + H * 2.3) % 1; spend(H * (heldFor / slow > TUNE.breath ? 1.6 : long ? 0.7 : 0.45)); }
          if (d > 13.2 && !warned && !br) { warned = true; emit({ type: 'warn', lane: me.lane }); }
          if (d >= (br ? 20 : 14.9)) surface(true); // breaststroke pull-outs may pass 15 m
          else if (!hold && t > 0.3) surface(false);
          break;
        }
        case 'swim': {
          if (pending && (pending.age += H) > TUNE.together) { pending = null; groove = 0; me.v *= 0.96; log.wrong++; say('bad', 'stroke', 'Both together!'); }
          if (pulling != null && (pulling += H) > TUNE.kickSpan) kick();
          since += H; slip = Math.max(0, slip - H); groove = since > T.gold[1] + 0.23 ? Math.max(0, groove - H * 1.5) : groove;
          const walls = toWall() < zoneOf()[0]; if (walls) pending = pulling = null;
          if (walls && lungeAt == null && since > avg) { since = 0; armTo += T.both ? 1 : 0.5; } // the last strokes into a wall take care of themselves
          let want = curve(T.cruise, avg) * CAL[0] * (im ? TUNE.imPace[me.stroke] : 1) * (1 + topSpeed * clamp(1.05 - avg / T.ref, -0.2, 0.2)) * (me.stroke === 'breast' ? kickMul : 1) * (1 + TUNE.rhythm * groove);
          const glide = T.gold[1] + 0.08; if (since > glide) want *= Math.max(0.5, 1 - 0.85 * (since - glide));
          if (slip > 0) want *= 0.86;
          const e = me.energy; want *= me.tiedUp ? 0.85 : e < 0.22 ? lerp(0.95, 1, e / 0.22) : 1;
          me.v = me.v * slow;
          if (lungeAt != null) { lungeAt += H; me.v = 0.75 + (2.75 - 0.75) * Math.exp(-lungeAt / 0.5); }
          else me.v += (want - me.v) * (1 - Math.exp(-H / 0.45));
          const f = arm % 1, u = me.stroke === 'breast' ? clamp((f - 0.25) / 0.7, 0, 1) : clamp(since / (avg * 0.95), 0, 1), pull = lungeAt == null ? 1 + T.surge * (Math.sin(u * Math.PI) - 0.6) : 1; // speed swings gently inside each stroke
          d += me.v * pull * h; spend(H * Math.pow(T.ref / clamp(avg, T.cruise[0][0], T.cruise[5][0]), 2.6));
          me.v /= slow; me.rate = 60 / avg; me.kicking = avg < T.ref * 0.97 && !me.tiedUp;
          if (me.stroke === 'breast') { // the pull waits for the kick, then the rest is glide
            const b0 = armTo - 1, f0 = arm - b0; if (armTo > 0) arm = pulling != null ? Math.min(b0 + 0.31, arm + H * 0.95) : Math.min(armTo, arm + H * (f0 < 0.64 ? 1.05 : 0.75));
          } else { const step1 = T.both ? 1 : 0.5, sp = step1 / clamp(avg, T.gold[0] * 0.94, T.gold[1]); arm = Math.min(armTo, arm + H * sp * (armTo - arm > step1 ? 1.9 : 1)); }
          me.phase = arm % 1;
          if (last() && d >= POOL) { const over = (d - POOL) / Math.max(me.v, 0.5); wallT = race.clock - over + (log.touch ? 0 : 0.14 * PEN); if (!log.touch) { log.touch = 'none'; say('late', 'touch', 'No reach'); } d = POOL; touchWall(); }
          else if (!last() && lungeAt == null && toWall() < 0.35) flip(true);
          break;
        }
        case 'turn': {
          if (!contact) {
            const v = Math.max(1.25, 1.95 - 0.45 * Math.max(0, gap0 - 1.6)); me.v = v / slow; d += v * h; me.phase = clamp(1 - (POOL - d) / gap0, 0, 1) * 0.5;
            if (d >= POOL) { d = POOL; contact = true; t = 0; wallAt = race.clock; me.splits.push(cents(race.clock)); emit({ type: 'split', lane: me.lane, time: cents(race.clock), leg: me.leg }); emit({ type: 'turn', lane: me.lane }); }
          } else {
            me.v = 0; me.phase = 0.5 + clamp(t / stay, 0, 0.999) * 0.5;
            if (t >= stay) { len++; d = 0; me.dir = -me.dir; me.state = 'under'; t = 0; me.phase = 0; heldFor = 0; warned = false; me.stroke = strokeOf(len); T = S[me.stroke]; }
          }
        }
      }
      place(); 
    }
    function place() { me.dist = base + len * POOL + Math.min(d, POOL); me.x = me.dir > 0 ? d : POOL - d;
    }
    function touchWall() {
      const at = cents(wallT); me.splits.push(at); legEnd = at; me.v = 0; me.kicking = false; emit({ type: 'split', lane: me.lane, time: at, leg: me.leg });
      if (relay && myLeg < 3) { // hand over to the next teammate
        log.left = me.energy; me.energy = 1; me.tiedUp = false; owe = race.clock - wallT; keep = null; ghost = makeGhost(g => g.me.leg > myLeg); return;
      }
      me.finish = at; me.state = 'done'; emit({ type: 'finish', lane: me.lane, time: at, leg: me.leg });
    }

    // ---- the ghost: your own lane in a race of its own. It is the autopilot, and it swims your teammates' legs.
    function makeGhost(until) {
      const g = { sim: LC.Sim.create({ event: opts.event, seed: opts.seed, lanes: [{ ...ref, player: false }] }), now: 0 }; g.me = g.sim.swimmers[0];
      while (g.sim.phase !== 'racing') g.sim.step(1 / 60);
      let n = 0; while (until && !until(g) && n++ < 2e5) g.sim.step(1 / 60);
      if (until) for (const e of g.sim.drain()) if (e.type === 'split') g.last = e.time;
      if (until && legEnd != null) owe -= g.sim.clock - g.last; // the ghost touched a moment ago
      g.sim.drain(); return g;
    }
    function setAuto(on) {
      if (on === auto) return; auto = on;
      if (out() || falseStart) return;
      if (on) { held.clear(); pending = null; if (beep && mine() && !ghost && !(last() && (lungeAt != null || toWall() < 0.5))) board(); } // the last reach is yours
      else if (ghost && mine()) leaveGhost();
    }
    // Find the moment in the ghost's race that matches yours
    function board() {
      const st = me.state, D = me.dist; owe = 0; keep = null;
      if (st === 'block' || st === 'set') {
        ghost = makeGhost(myLeg ? g => g.me.leg === myLeg : null); let w = race.clock - legT0;
        while (w > 1 / 60 && (ghost.me.state === 'block' || ghost.me.state === 'set')) { ghost.sim.step(1 / 60); w -= 1 / 60; } return;
      }
      const wall = st === 'turn' && contact;
      ghost = makeGhost(g => g.me.dist >= D - 1e-6 && (!relay || g.me.leg >= myLeg) && !(st === 'under' && g.me.state === 'turn') && (g.me.dist > 0 || st === 'dive'));
      if (st === 'swim' || st === 'under') keep = st === 'swim' && lungeAt == null ? 'swim' : null;
      if (st === 'under' && ghost.me.state === 'swim') emit({ type: 'breakout', lane: me.lane, leg: me.leg });
      if (wall) for (let w = race.clock - wallAt; w > 1 / 120 && ghost.me.state === 'turn'; w -= 1 / 60) ghost.sim.step(1 / 60);
      else if (ghost.me.v > 0.3) owe = -(ghost.me.dist - D) / ghost.me.v; // the ghost is a few centimetres ahead: it waits
      owe -= 0.03; ghost.sim.drain(); contact = false; // changing over takes a moment
      while (me.splits.length < Math.floor(ghost.me.dist / POOL + 1e-9)) { const at = cents(race.clock); me.splits.push(at); emit({ type: 'split', lane: me.lane, time: at, leg: me.leg }); }
    }
    function follow() {
      const D0 = me.dist, sofar = (me.dist - base) / total, mineNow = mine(); let rate = 1;
      if (mineNow && beep) { const e = me.energy, want = 1 - 0.92 * clamp(sofar, 0, 1); rate = 1 - 0.13 * Math.max(0, want - e - 0.06); }
      owe += H * rate; if (owe <= 0) return; const S1 = ghost.sim, gm = ghost.me; S1.step(owe); owe = 0;
      const mapT = x => cents(Math.max(race.clock - (S1.clock + S1.lag - x) / rate, 0)); let mineStarts = null;
      for (const e of S1.drain()) {
        if (e.type === 'split') { const at = mapT(e.time); wallAt = at; me.splits.push(at); emit({ ...e, time: at }); if (relay && e.leg === myLeg && me.splits.length === (myLeg + 1) * legN) legEnd = at; if (relay && myLeg && me.splits.length === myLeg * legN) mineStarts = at; }
        else if (e.type === 'finish') { me.finish = me.splits[me.splits.length - 1]; emit({ ...e, time: me.finish }); }
        else if (e.type === 'exchange') { if (e.leg === myLeg) takeover = e.time; emit(e); }
        else if (e.type === 'breakout') { if (!keep) emit(e); }
        else if (e.type !== 'record') emit(e);
      }
      const onWall = gm.state === 'turn', glide = gm.state === 'swim' || gm.state === 'under' ? gm.v * S1.lag : 0, left = POOL - (gm.dir > 0 ? gm.x : POOL - gm.x);
      const g1 = Math.min(glide, Math.max(0, left)); if (gm.state !== 'under') keep = null;
      if (gm.leg !== me.leg) { me.energy = 1; me.tiedUp = false; }
      me.leg = gm.leg; me.stroke = gm.stroke; me.dir = gm.dir; me.dist = gm.dist + g1; me.x = gm.x + gm.dir * g1; me.v = gm.v * rate; me.kicking = gm.kicking && !me.tiedUp; me.rate = gm.rate * rate; me.state = keep || gm.state; me.phase = keep ? (race.clock * 0.8) % 1 : gm.phase;
      if (gm.reaction != null && me.reaction == null) me.reaction = gm.reaction;
      if (onWall && left > 0) me.dist = gm.dist;
      if (mineNow) {
        const run = Math.max(0, me.dist - D0), rest = Math.max(1, total - (me.dist - base)); autoRun += run; me.energy = clamp(me.energy - (me.energy - 0.08) * run / rest, 0, 1); }
      if (mineStarts != null && me.leg === myLeg) { legT0 = mineStarts; me.energy = 1; if (!auto) { ghost = null; startLeg(); } }
    }
    function startLeg() { len = 0; d = 0; t = 0; T = S[strokeOf(0)]; me.stroke = strokeOf(0); me.leg = myLeg; me.dir = 1; me.state = 'block'; me.phase = 0; me.v = 0; diveAt = early ? legT0 + 0.6 : null; if (early) leave(0.6); held.clear(); place(); }
    // Back to the pads: carry on from exactly where the autopilot was
    function leaveGhost() {
      const gm = ghost.me, st = me.state, inLeg = me.dist - base; ghost = null; keep = null; groove = 0;
      if (st === 'block' || st === 'set') { len = 0; d = 0; diveAt = null; T = S[strokeOf(0)]; if (me.reaction != null && !myLeg) me.reaction = null; return; }
      const atWall = st === 'turn' && (gm.dir > 0 ? gm.x : POOL - gm.x) >= POOL - 1e-6;
      len = Math.min(legN - 1, atWall ? Math.round(inLeg / POOL) - 1 : Math.floor(inLeg / POOL + 1e-9)); d = clamp(inLeg - len * POOL, 0, POOL); T = S[strokeOf(len)]; me.stroke = strokeOf(len); avg = T.start; contact = false; lungeAt = null; pulling = pending = null; next = null; since = 0.25; arm = armTo = 0; slip = 0; kickMul = 1; warned = false; heldFor = 0;
      if (st === 'dive') t = 0.42 * clamp(me.phase, 0, 1);
      else if (st === 'under') { const v = me.v * slow, b = 0.9; push = 3; t = clamp(-0.95 * Math.log(clamp((v - b) / (push - b), 0.02, 1)), 0.01, 3); grace = 0.7; }
      else if (st === 'turn') { gap0 = Math.max(0.05, POOL - d); stay = 0.29 + (openTurn() ? 0.44 : 0); push = 2.7; wallQ = 'good'; t = 0; log.flips.push('auto'); if (atWall) { contact = true; d = POOL; t = race.clock - wallAt; } }
    }

    function rank() {
      const key = s => s.dq ? -1 : s.finish != null ? 1e6 - s.finish : s.dist;
      for (const s of swimmers) places.set(s, 1 + swimmers.filter(o => o !== s && (key(o) > key(s) || (key(o) === key(s) && o === me))).length);
    }
    const places = new Map(); // rivals keep their own place inside LC.Sim, so overall places live here
    race.placeOf = s => places.get(s) || 1;
    race.lagOf = s => s === me ? acc : sim.lag + acc; // seconds each swimmer still has to be drawn ahead

    function step(dt) {
      if (falseStart) { race.lag = 0; return; }
      if (!(dt > 0)) return; acc += dt;
      while (acc >= H - 1e-9 && !falseStart) {
        acc -= H; if (sim.phase !== 'done') sim.step(H);
        for (const e of sim.drain()) { if (e.type === 'beep') { beep = true; if (auto || myLeg) ghost = makeGhost(); } if (e.type !== 'record') q.push(e); }
        if (!beep) { race.phase = sim.phase; me.state = sim.phase === 'marks' ? 'set' : 'block'; if (me.dq) me.state = 'dq'; continue; }
        if (out() && sim.phase === 'done') { race.phase = 'done'; continue; }
        race.phase = 'racing'; tick++; race.clock = tick * H; if (!out()) { if (ghost) follow(); else move(); }
      }
      if (acc < 0) acc = 0;
      race.lag = acc; rank();
    }
    function drain() { const r = q; q = []; return r; }
    function results() {
      const legs = s => ({ legs: s.ref.legs.map((l, k) => { const n = legN, b = s.splits[(k + 1) * n - 1], a = k ? s.splits[k * n - 1] : 0; return { id: l.id, time: b == null ? null : cents(b - a) }; }) });
      const r = swimmers.map(s => ({ lane: s.lane, id: s.ref.id, time: s.dq ? null : s.finish, dq: s.dq, splits: s.splits.slice(), reaction: s.reaction, ...(relay && s.ref.legs ? legs(s) : {}) })).sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9));
      r.forEach((x, i) => { x.place = x.dq ? null : i && x.time === r[i - 1].time ? r[i - 1].place : i + 1; });
      const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
      r.find(x => x.lane === me.lane).swim = { ...log, left: log.left ?? me.energy, dry, gap: mean(log.gaps), first: mean(log.tempo[0]), second: mean(log.tempo[1]), clean: log.taps ? log.good / log.taps : 0, auto: clamp(autoRun / total, 0, 1), leg: myLeg, legTime: legEnd != null && relay ? cents(legEnd - legT0) : me.finish, takeover };
      return r;
    }
    rank();
    return race;
  }
  // About what a good club swimmer needs, in men's seconds: what the tank and the speed factors are measured against
  TUNE.refTime = (dist, stroke) => LC.EVENTS['M' + dist + stroke].wr * 1.08;
  LC.Race = { create, TUNE };
})(typeof window !== 'undefined' ? window : globalThis);
