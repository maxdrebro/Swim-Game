// LC.Sim: pure race physics. No DOM. See SPEC.md for the public shape.
//
// How it works: every swimmer has a plan, the race time at which each wall should be touched.
// Dives, push-offs and turns are played out as fixed motion; while on the surface the swimmer picks the
// speed that reaches the wall on plan. The coached swimmer (lane.player) also has a tank: the race plan
// sets an effort for each part, coach calls add to it, and the seconds won or lost move `offset`
// against the plan, so finishing times stay calibrated for every event.
(function (g) {
  const LC = g.LC = g.LC || {};

  const H = 1 / 60;          // fixed sub-step
  const POOL = 50;
  const TWO_PI = Math.PI * 2;
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const cents = t => Math.round(t * 100) / 100;

  // ---------------------------------------------------------------- tuning
  const TUNE = {
    autoNoise: 0.0042,       // auto finish is target * (1 +- this)
  };

  // ---------------------------------------------------------------- race plans
  // Effort levels: easy, steady, strong, all out. Speed change, and tank used per whole race at that effort.
  // Going faster costs more and more, so spreading the effort beats lurching, but the first part suits
  // sprinters, the last part suits stayers, and in an IM a push pays best on a swimmer's strong strokes.
  const EFFORT = { speed: [-0.024, 0, 0.018, 0.033], cost: [0.5, 1, 1.6, 2.6] };
  const CALL = { count: 2, go: 0.034, goCost: 1, hold: -0.003, holdCost: 0.5, share: 0.15 };
  const DRY = { slow: 0.075, held: 0.035, fade: 0.007, low: 0.2 }; // an empty tank, and the fade just before it
  const DAY = 0.1;           // how far the real tank can be from the estimate
  const SEGMENTS = { 50: 2, 100: 2, 200: 4, 400: 4, 800: 4, 1500: 5 };
  const EXCHANGE = { safe: { gap: 0.14, risk: 0 }, normal: { gap: 0, risk: 0 }, risky: { gap: -0.16, risk: 0.03 } };

  // Names of the parts of a race that get their own effort
  function planParts(event) {
    if (event.relay) return [];
    const n = SEGMENTS[event.dist], d = event.dist / n;
    if (event.stroke === 'im') return ['Fly', 'Back', 'Breast', 'Free'];
    return Array.from({ length: n }, (_, i) => event.dist === 50 ? ['First 25', 'Last 25'][i] : `${i * d}-${(i + 1) * d}`);
  }
  // What the tank looks like for one swim. `src` is a lane or a relay leg.
  function tankModel(src, dist, stroke, n) {
    const speed = clamp((src.speed ?? 50) / 99, 0, 1), endur = clamp((src.endur ?? 50) / 99, 0, 1);
    const e = { 50: 0.1, 100: 0.3, 200: 0.6 }[dist] ?? 0.95, mix = endur * e + speed * (1 - e);
    const tank = (src.tank ?? 0) + 1.2 + 0.7 * (mix - 0.55) + ({ 50: 0.5, 100: 0.22 }[dist] ?? 0);
    const sprint = clamp((speed - endur) / 0.25, -1, 1), cost = new Array(n).fill(1), fit = new Array(n).fill(1);
    cost[0] = 0.92 - 0.16 * sprint; if (n > 1) cost[n - 1] = 0.94 + 0.16 * sprint;
    if (stroke === 'im' && src.strokes) { const v = IM_ORDER.map(k => src.strokes[k]), a = v.reduce((x, y) => x + y, 0) / 4; v.forEach((x, i) => { fit[i] = clamp(1 + (x - a) / 30, 0.6, 1.5); }); }
    return { n, tank, cost, fit };
  }
  // Plays a plan through on paper. gain = share of the race time won against steady swimming all the way.
  function forecast(model, efforts, tank) {
    let left = tank ?? model.tank, gain = 0, dry = null; const full = left, N = 24, f = 1 / (model.n * N);
    for (let i = 0; i < model.n; i++) for (let j = 0; j < N; j++) {
      const lv = efforts[i];
      if (dry == null) { left -= EFFORT.cost[lv] * model.cost[i] * f; if (left <= 0) { left = 0; dry = (i * N + j) * f; } }
      gain += f * (dry != null ? Math.min(0, EFFORT.speed[lv]) - DRY.slow : EFFORT.speed[lv] * (lv > 1 ? model.fit[i] : 1) - DRY.fade * clamp((DRY.low - left / full) / DRY.low, 0, 1));
    }
    return { gain, left: left / full, dryAt: dry };
  }
  function bestPlan(model) {
    let best = null; const n = model.n, e = new Array(n);
    for (let c = 0; c < 4 ** n; c++) { let x = c; for (let i = 0; i < n; i++) { e[i] = x & 3; x >>= 2; } const r = forecast(model, e); if (!best || r.gain > best.gain) best = { gain: r.gain, efforts: e.slice() }; }
    return best;
  }
  const modelFor = (event, lane) => tankModel(lane, event.dist, event.stroke, SEGMENTS[event.dist]);
  // For the menus: how a plan should go, as far as the coach can know
  function planForecast(event, lane, efforts) {
    const m = modelFor(event, lane), r = forecast(m, efforts), bad = forecast(m, efforts, m.tank * (1 - DAY));
    return { left: r.left, dryAt: r.dryAt == null ? null : r.dryAt * event.dist, risky: bad.dryAt != null, gain: r.gain };
  }

  // Time shares of each 50, from typical elite races
  const SPLITS = {
    free: { 100: [22.3, 24.1], 200: [24.4, 25.8, 26.0, 25.8], 400: [26.0, 27.7, 27.9, 27.9, 28.0, 28.0, 27.9, 26.7] },
    back: { 100: [25.1, 26.5], 200: [26.7, 28.2, 28.6, 28.4] },
    breast: { 100: [26.7, 30.2], 200: [29.0, 31.9, 32.3, 32.3] },
    fly: { 100: [23.1, 26.3], 200: [24.4, 28.0, 28.7, 29.2] },
    im: { 200: [24.3, 28.6, 32.6, 27.2], 400: [25.6, 29.8, 30.6, 31.0, 33.6, 34.4, 29.3, 28.2] }
  };
  // Stroke cycles per minute
  const RATE = {
    free: { 50: 62, 100: 53, 200: 45, 400: 41, 800: 39, 1500: 38 },
    back: { 50: 55, 100: 49, 200: 42, 400: 39 },
    breast: { 50: 62, 100: 53, 200: 41, 400: 39 },
    fly: { 50: 63, 100: 55, 200: 49, 400: 47 }
  };
  const RIPPLE = { free: 0.03, back: 0.03, breast: 0.2, fly: 0.12 }; // speed change inside one stroke cycle
  const IM_ORDER = ['fly', 'back', 'breast', 'free'];

  function splitShares(dist, stroke) {
    const table = SPLITS[stroke] && SPLITS[stroke][dist];
    if (table) return table.slice();
    const n = Math.max(1, Math.round(dist / POOL));
    const out = new Array(n).fill(1);
    if (n > 1) { out[0] = 0.935; out[n - 1] = 0.95; }
    if (n > 8) { out[n - 2] = 0.985; }
    return out;
  }

  // ---------------------------------------------------------------- plan for one swim (or one relay leg)
  function makeLeg(src, dist, stroke, rnd, plan, isLead) {
    const n = Math.max(1, Math.round(dist / POOL));
    const tech = clamp((src.tech ?? 50) / 99, 0, 1), endur = clamp((src.endur ?? 50) / 99, 0, 1);
    const speed = clamp((src.speed ?? 50) / 99, 0, 1);
    const lean = plan === 'fast' ? 1 : plan === 'negative' ? -1 : 0;

    // Going out fast suits sprinters a little, going out easy suits stayers a little
    const planFit = dist > 50 ? -lean * clamp(speed - endur, -0.5, 0.5) * 0.003 : 0;
    const noise = (rnd() + rnd() - 1) * TUNE.autoNoise;
    const time = src.target * (1 + noise + planFit);

    // Positive tilt means a quick start and a fade
    const tilt = (0.6 - endur) * 0.015 + lean * 0.007;
    const share = splitShares(dist, stroke);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) * 2 - 1 : 0;
      share[i] *= (1 + tilt * u) * (n > 1 ? 1 + (rnd() - 0.5) * 0.008 : 1);
      sum += share[i];
    }
    const lengths = [];
    const rateVar = 0.96 + rnd() * 0.08; // everyone's stroke rate is a little different
    let end = 0;
    for (let i = 0; i < n; i++) {
      const t = share[i] / sum * time;
      end += t;
      const st = stroke === 'im' ? IM_ORDER[Math.min(3, Math.floor(i * 4 / n))] : stroke;
      const pace = POOL / t * (i === 0 ? 0.9 : 0.97); // rough surface speed
      let under;
      const tired = n > 1 ? i / (n - 1) : 0;
      if (i === 0) {
        under = { free: 10.2 + 2.3 * tech, back: 11.2 + 2.4 * tech, fly: 11.2 + 2.4 * tech, breast: 9.2 + 1.6 * tech }[st];
      } else if (st === 'free') under = dist >= 400 ? 4.6 + 1.6 * tech : 5.8 + 2.8 * tech - 0.8 * tired;
      else if (st === 'breast') under = 7.6 + 2 * tech - 0.8 * tired;
      else under = 7.6 + 4 * tech - 1.6 * tired;
      under += (rnd() - 0.5) * 0.6;
      const wallKick = st === 'free' ? (i === 0 ? 1.08 : 1.02) : st === 'breast' ? 0.92 : 1.08;
      lengths.push({ end, t, stroke: st, rate: (RATE[st][dist] || RATE[st][400]) / 60 * rateVar, ripple: RIPPLE[st], pace, under: Math.min(under, 13.7), kickV: pace * wallKick, pushV: 1.25 + 0.9 * pace, flightV: (2.6 + 1.15 * pace) * (st === 'back' ? 0.9 : 1) });
    }
    return {
      n, dist, time, tech, endur, lengths,
      reaction: isLead ? clamp(0.72 - 0.08 * tech + (rnd() - 0.5) * 0.08, 0.6, 0.8) : clamp(0.24 - 0.12 * tech + (rnd() - 0.5) * 0.16, 0, 0.4),
      autoKickAt: 0.82 + (rnd() - 0.5) * 0.06
    };
  }

  // Underwater speed `t` seconds after hitting the water (dive) or leaving the wall (push-off)
  function underSpeed(len, t, first) {
    const top = first ? len.flightV : len.pushV;
    if (!first && t < 0.2) return top * smooth(t / 0.2);
    const tt = first ? t : t - 0.2;
    let v = len.kickV + (top - len.kickV) * Math.exp(-tt / (first ? 1.05 : 0.9));
    if (len.stroke === 'breast') { // the pull-out: arms pull through, then a kick to the surface
      const a = (tt - 1.5) / 0.3;
      v += len.pace * 0.35 * Math.exp(-a * a) - len.pace * 0.12 * smooth((tt - 2) / 0.5);
    }
    return v;
  }

  // ---------------------------------------------------------------- the race
  // `coarse` (only used by quick) crosses the middle of each length in one hop
  function create(opts, coarse) {
    const event = typeof opts.event === 'string' ? LC.EVENTS[opts.event] : opts.event;
    const seed = (opts.seed ?? 1) >>> 0;
    const rnd = LC.rng(seed);
    const relay = !!event.relay, legDist = relay ? event.legDist : event.dist;
    const hold = 1.2 + rnd() * 1.2;

    let queue = [];
    let acc = 0, phaseTime = 0, tick = 0;
    let lastFinish = -1;
    const crossed = [];      // finishes inside one sub-step, so close touches are ranked properly
    const emit = e => { queue.push(e); };

    const swimmers = [], priv = [];
    for (const lane of opts.lanes) {
      const r = LC.rng((seed * 31 + lane.lane * 7919 + 17) >>> 0);
      const legs = [];
      if (relay && lane.legs && lane.legs.length) {
        lane.legs.forEach((l, i) => legs.push(makeLeg(l, legDist, l.stroke || event.legStrokes[i], r, lane.plan, i === 0)));
      } else if (relay) { // no names given: split the team target evenly by stroke
        const rec = event.legStrokes.map((s, i) => LC.legRecord(event.legSex[i], legDist, s));
        const total = rec.reduce((a, b) => a + b, 0);
        rec.forEach((x, i) => legs.push(makeLeg({ target: lane.target * x / total, tech: lane.tech, speed: lane.speed, endur: lane.endur }, legDist, event.legStrokes[i], r, lane.plan, i === 0)));
      } else legs.push(makeLeg(lane, event.dist, event.stroke, r, lane.plan, true));
      let start = 0;
      for (const l of legs) { l.start = start; start += l.time; }
      const sw = {
        lane: lane.lane, ref: lane, leg: 0, stroke: legs[0].lengths[0].stroke, dist: 0, x: 0, dir: 1, state: 'block',
        phase: 0, v: 0, energy: 1, kicking: false, tiedUp: false, splits: [], reaction: null, finish: null, place: swimmers.length + 1, dq: null, rate: 0, part: 0
      };
      swimmers.push(sw);
      priv.push({
        sw, legs, leg: legs[0], li: 0, len: legs[0].lengths[0], d: 0, // d = metres swum in this length
        t: 0, offset: 0, vs: 0, ripple: 0, coach: lane.player ? {} : null, goAt: legs[0].reaction,
        flipV: 0, contact: 0, wallV: 0, underFrom: 0, flip: false, zone: 0, wallShare: 0, wakeAt: 0,
        t0: 0, last: 0, to15: null, turnIn: null, turns: [],
        cycle: r()
      });
    }
    const me = priv.find(p => p.coach) || null;
    for (const p of priv) if (p !== me) p.coach = null;
    const exchange = me && relay ? EXCHANGE[me.sw.ref.exchange] || EXCHANGE.normal : null;
    const callRnd = LC.rng(seed ^ 0x5bd1e995); // the coached lane's own luck, kept apart so rivals never change
    const calls = [], book = { plan: 0, call: 0, tired: 0, exchange: 0 }; // seconds won against the usual swim
    let dryAt = null;
    const trust = me ? clamp((me.sw.ref.trust ?? 55) / 100, 0, 1) : 0;
    if (me) fillTank();

    // A fresh tank for the coached swim, or for the next relay leg
    function fillTank() {
      const c = me.coach, ref = me.sw.ref;
      if (relay) {
        const src = (ref.legs && ref.legs[me.sw.leg]) || ref, n = me.leg.n;
        Object.assign(c, { model: tankModel(src, legDist, 'relay', n), efforts: new Array(n).fill(1), par: 0 });
      } else {
        const m = modelFor(event, ref), e = Array.isArray(ref.efforts) && ref.efforts.length === m.n ? ref.efforts : new Array(m.n).fill(1);
        Object.assign(c, { model: m, efforts: e, par: bestPlan(m).gain * 0.5 }); // a sensible plan swims the target; the best one beats it
      }
      c.full = c.left = c.model.tank * (1 + (callRnd() + callRnd() - 1) * DAY); c.call = null;
    }

    const sim = {
      event, phase: 'blocks', clock: 0, swimmers, calls,
      get callsMax() { return opts.calls ?? CALL.count; },
      get callsLeft() { return me ? (opts.calls ?? CALL.count) - calls.length : 0; },
      get efforts() { return me ? me.coach.efforts : null; },
      get lag() { return acc; }, // seconds not yet simulated (< 1/60), for smooth drawing: dist + v * lag
      step, call, drain, results, marks,
      get goPower() { return me ? goPower() : 0; }, get banked() { return me ? me.coach.bank || 0 : 0; } // what a GO is worth right now (about 0.4 to 2), and energy banked by a HOLD (0-1)
    };

    // A GO is worth little early, and most late in the race with somebody alongside. A HOLD first makes it stronger.
    function goPower() {
      const p = me, sw = p.sw, done = clamp((p.li * POOL + p.d) / p.leg.dist, 0, 1), near = priv.some(o => o !== p && !o.sw.dq && o.sw.finish == null && Math.abs(o.sw.dist - sw.dist) < 1.3);
      return (0.4 + 0.75 * clamp((done - 0.15) / 0.45, 0, 1)) * (done > 0.5 && near ? 1.3 : 1) * (1 + 0.35 * (p.coach.bank || 0)) * (done > 0.93 ? 0.6 : 1);
    }
    // The coach shouts. 'go': faster for a while, burns the tank. 'hold': long strokes, saves the tank, steadies a tired swimmer.
    function call(type) {
      if (!me || sim.phase !== 'racing' || me.sw.dq || me.sw.finish != null || !sim.callsLeft || (me.coach.call && me.coach.call.on)) return null;
      const span = clamp(legDist * CALL.share, 12, 120) * (type === 'hold' ? 1.4 : 1);
      const c = { type, at: Math.round(me.sw.dist), span, run: 0, on: true, gain: 0, power: (0.7 + 0.6 * trust) * (type === 'go' ? goPower() : 1), worth: type === 'go' ? goPower() : 1, tired: me.sw.tiedUp };
      if (type === 'go') me.coach.bank = 0;
      me.coach.call = c; calls.push(c); emit({ type: 'call', lane: me.sw.lane, call: type, tired: c.tired, worth: c.worth });
      return c;
    }

    function disqualify(p, why) { p.sw.dq = why; p.sw.state = 'dq'; p.sw.v = 0; p.sw.kicking = false; p.sw.phase = 0; }

    // ------------------------------------------------------------ one swimmer, one sub-step
    function place3(p) { // write position to the public object
      const sw = p.sw;
      if (!coarse) { // split times that broadcasts show: 15 m from the start, and 5 m in to 10 m out of each turn
        if (p.to15 == null && sw.leg === 0 && p.li === 0 && p.d >= 15) p.to15 = sim.clock;
        if (p.li < p.leg.n - 1 && p.last < 45 && p.d >= 45) p.turnIn = sim.clock;
        if (p.li > 0 && p.turnIn != null && p.d >= 10 && p.d < 45) { p.turns.push(sim.clock - p.turnIn); p.turnIn = null; }
        p.last = p.d;
      }
      sw.dist = (sw.leg * p.leg.n + p.li) * POOL + p.d;
      sw.x = sw.dir > 0 ? p.d : POOL - p.d;
    }

    function goUnder(p) {
      const sw = p.sw;
      sw.state = 'under'; p.t = 0; p.cycle = 0; p.underFrom = p.d;
    }

    function startLength(p) { p.len = p.leg.lengths[p.li]; p.sw.stroke = p.len.stroke; }

    // Effort, tiredness and energy over `steps` sub-steps. Returns the speed multiplier.
    function effort(p, steps) {
      const sw = p.sw, leg = p.leg, done = clamp((p.li * POOL + p.d) / leg.dist, 0, 0.9999), dt = (steps || 1) * H;
      if (!p.coach) { // everyone else: the closing kick is already in their plan
        sw.kicking = done >= leg.autoKickAt; sw.energy = 1 - 0.8 * done; sw.rate = p.len.rate * 60 * (sw.kicking ? 1.06 : 1);
        return 1;
      }
      const c = p.coach, M = c.model, part = Math.min(M.n - 1, Math.floor(done * M.n)), lv = c.efforts[part], share = dt / leg.time;
      sw.part = part;
      let k = c.call && c.call.on ? c.call : null;
      if (k) { k.run += Math.max(sw.v, 0.5) * dt; if (k.type === 'hold') c.bank = Math.min(1, k.run / k.span); if (k.run > k.span) { k.on = false; k = null; } }
      const go = k && k.type === 'go', hold = k && k.type === 'hold';
      let cost = EFFORT.cost[lv] * M.cost[part]; if (go) cost += CALL.goCost * Math.max(0.75, 1.3 - 0.3 * k.power); if (hold) cost *= CALL.holdCost;
      c.left = Math.max(0, c.left - cost * share);
      if (c.left <= 0 && !sw.tiedUp) { sw.tiedUp = true; dryAt = Math.round(sw.dist); emit({ type: 'dry', lane: sw.lane }); }
      const low = clamp((DRY.low - c.left / c.full) / DRY.low, 0, 1);
      const plan = (sw.tiedUp ? Math.min(0, EFFORT.speed[lv]) : EFFORT.speed[lv] * (lv > 1 ? M.fit[part] : 1)) - c.par;
      const slow = sw.tiedUp ? DRY.slow : DRY.fade * low, eased = hold ? (sw.tiedUp ? DRY.held : 0) : slow;
      const shout = go ? (sw.tiedUp ? -0.004 : CALL.go * k.power) : hold ? CALL.hold + (slow - eased) * Math.min(1, k.power) : 0;
      const m = 1 + plan - slow + shout;
      book.plan += plan * dt; book.tired -= slow * dt; book.call += shout * dt; if (k) k.gain += shout * dt;
      sw.energy = c.left / c.full; sw.kicking = !sw.tiedUp && (lv > 1 || !!go);
      sw.rate = p.len.rate * 60 * (sw.tiedUp ? 0.93 : 1 + (lv - 1) * 0.035 + (go ? 0.06 : hold ? -0.05 : 0));
      p.offset -= (m - 1) * dt;
      return m;
    }

    const planEnd = p => p.leg.start + p.len.end + p.offset;
    const isFlip = p => (p.sw.stroke === 'free' || p.sw.stroke === 'back') && p.leg.lengths[p.li + 1].stroke === p.sw.stroke;

    function moveOne(p) {
      const sw = p.sw;
      switch (sw.state) {
        case 'set': case 'block': { // waiting for the start, or for the takeover
          if (sim.clock + 1e-9 < p.goAt) return;
          if (sw.leg === 0) sw.reaction = cents(p.goAt);
          else emit({ type: 'exchange', lane: sw.lane, time: cents(p.goAt - p.t0), leg: sw.leg });
          sw.state = 'dive'; p.t = 0; sw.dir = 1;
          return;
        }
        case 'dive': {
          p.t += H;
          sw.v = p.len.flightV * smooth(p.t / 0.16);
          p.d += sw.v * H;
          const entry = p.len.stroke === 'back' ? 2.5 : 3.1;
          sw.phase = clamp(p.d / entry, 0, 0.999);
          if (p.d >= entry) { emit({ type: 'splash', lane: sw.lane, leg: sw.leg }); goUnder(p); }
          place3(p);
          return;
        }
        case 'under': {
          p.t += H;
          const m = effort(p);
          sw.v = underSpeed(p.len, p.t, p.li === 0) * m;
          p.d += sw.v * H;
          if (p.len.stroke === 'breast') sw.phase = clamp((p.d - p.underFrom) / (p.len.under - p.underFrom), 0, 0.999);
          else { p.cycle += H * 2.1; p.cycle -= Math.floor(p.cycle); sw.phase = p.cycle; }
          const up = p.d >= p.len.under;
          if (up) {
            sw.state = 'swim'; p.vs = sw.v; p.ripple = 0; p.cycle = 0;
            emit({ type: 'breakout', lane: sw.lane, leg: sw.leg });
          }
          place3(p);
          return;
        }
        case 'swim': return swim(p);
        case 'turn': return turn(p);
        case 'done': sw.v = Math.max(0, sw.v - 4 * H); return;
      }
    }

    function swim(p) {
      const sw = p.sw, leg = p.leg, len = p.len;
      const rem = POOL - p.d, left = planEnd(p) - sim.clock;
      const last = p.li === leg.n - 1, flip = !last && isFlip(p);
      // Slowing zone before a turn. `extra` is that slow part expressed as extra metres at cruising speed.
      const zone = last ? 0 : flip ? 1.0 : 0.7, wallShare = flip ? 0.25 : 0.5;
      const extra = zone * (2 / (1 + wallShare) - 1);
      let want = (rem + extra) / Math.max(left, 0.05);
      want = clamp(want, len.pace * 0.55, len.pace * 1.35);
      if (coarse && rem > 9) { // steady speed lands on the same plan, so nothing is lost by hopping
        const go = p.coach ? Math.min(rem - 8, p.d < 25 ? 25.01 - p.d : 99, 6) : rem - 8; // small hops where the tank matters
        const hop = Math.max(1, Math.floor(go / want / H)); want *= effort(p, hop);
        p.d += want * hop * H; p.vs = sw.v = want; p.wakeAt = tick + hop;
        place3(p);
        return;
      }
      const m = effort(p);
      want *= (1 + 0.03 * clamp((rem - 10) / 30, 0, 1)) * m; // a touch quicker just after the breakout
      p.vs += (want - p.vs) * Math.min(1, H / (rem < 3 ? 0.1 : 0.22));

      // Arms
      p.cycle += (sw.rate / 60) * H;
      if (p.cycle >= 1) p.cycle -= 1;
      sw.phase = p.cycle;
      p.ripple += ((rem < 2.5 ? 0 : 1) - p.ripple) * H * 4;
      sw.v = p.vs * (1 + len.ripple * p.ripple * Math.sin(TWO_PI * p.cycle));
      p.d += sw.v * H;

      if (!last && POOL - p.d <= zone) {
        sw.state = 'turn'; p.t = 0; p.flip = flip; p.flipV = sw.v; p.zone = POOL - p.d; p.contact = -1; p.wallShare = wallShare;
      } else if (last && p.d >= POOL) touch(p);
      place3(p);
    }

    // time of a wall touch inside this sub-step
    const touchTime = p => sim.clock - (p.d - POOL) / Math.max(p.sw.v, 0.3);

    function turn(p) {
      const sw = p.sw;
      p.t += H;
      if (p.contact < 0) { // coming in: slow down over the last metre
        const f = clamp((POOL - p.d) / p.zone, 0, 1), vw = p.flipV * p.wallShare;
        sw.v = Math.sqrt(vw * vw + (p.flipV * p.flipV - vw * vw) * f);
        p.d += sw.v * H;
        const total = 2 * p.zone / (p.flipV + vw);
        sw.phase = clamp(p.t / total, 0, 1) * 0.5;
        if (p.d >= POOL) {
          const time = touchTime(p);
          p.d = POOL; p.wallV = sw.v; p.t = 0;
          p.contact = p.flip ? 0.36 - 0.1 * p.leg.tech : 0.95 - 0.2 * p.leg.tech;
          split(p, time);
          emit({ type: 'turn', lane: sw.lane, leg: sw.leg });
        }
      } else { // on the wall
        sw.v = p.wallV * (1 - smooth(p.t / 0.15));
        const stay = p.contact;
        sw.phase = 0.5 + clamp(p.t / stay, 0, 0.999) * 0.5;
        if (p.t >= stay) {
          p.li++; p.d = 0; sw.dir = -sw.dir; sw.v = 0;
          startLength(p); goUnder(p);
        }
      }
      place3(p);
    }

    function split(p, time) {
      p.sw.splits.push(cents(time));
      emit({ type: 'split', lane: p.sw.lane, time: cents(time), leg: p.sw.leg });
    }

    function touch(p) { // end of the swim or of a relay leg
      const sw = p.sw, time = touchTime(p);
      p.d = POOL;
      if (sw.leg === p.legs.length - 1) {
        sw.state = 'done'; sw.kicking = false;
        crossed.push({ p, time });
        return;
      }
      split(p, time);
      sw.leg++; p.leg = p.legs[sw.leg]; p.li = 0; p.d = 0; startLength(p);
      p.t0 = time;
      sw.dir = 1; sw.v = 0; sw.phase = 0; sw.state = 'block';
      sw.energy = 1; sw.tiedUp = false; sw.kicking = false;
      p.goAt = time + p.leg.reaction;
      if (p !== me) return;
      fillTank();
      const gap = Math.max(-0.03, p.leg.reaction + exchange.gap); // the relay plan decides how close to cut it
      p.goAt = time + Math.max(0, gap); p.offset += Math.max(0, gap) - p.leg.reaction; book.exchange -= Math.max(0, gap) - p.leg.reaction;
      if (callRnd() < exchange.risk) { place3(p); disqualify(p, 'Left early on the exchange'); }
    }

    function settleFinishes() {
      if (crossed.length > 1) crossed.sort((a, b) => a.time - b.time);
      for (const { p, time } of crossed) {
        // No dead heats: the later touch is at least 0.01 behind, so places are always unique
        const t = Math.max(cents(time), lastFinish + 0.01);
        lastFinish = p.sw.finish = cents(t);
        split(p, lastFinish);
        emit({ type: 'finish', lane: p.sw.lane, time: lastFinish, leg: p.sw.leg });
        if (event.wr && lastFinish < event.wr) emit({ type: 'record', lane: p.sw.lane, time: lastFinish, leg: p.sw.leg });
      }
      crossed.length = 0;
    }

    // ------------------------------------------------------------ clock
    function subStep() {
      if (sim.phase === 'racing') {
        tick++; sim.clock = tick * H;
        let busy = false;
        for (let i = 0; i < priv.length; i++) {
          const p = priv[i];
          if (p.sw.state === 'dq') continue;
          if (p.wakeAt > tick) { busy = true; continue; }
          moveOne(p);
          if (p.sw.state !== 'done' && p.sw.state !== 'dq') busy = true;
        }
        if (crossed.length) settleFinishes();
        if (!busy) { sim.phase = 'done'; }
        return;
      }
      if (sim.phase === 'done') { for (const p of priv) if (p.sw.v > 0) p.sw.v = Math.max(0, p.sw.v - 4 * H); return; }
      phaseTime += H;
      if (sim.phase === 'blocks' && phaseTime >= 1.5) {
        sim.phase = 'marks'; phaseTime = 0;
        for (const p of priv) p.sw.state = 'set';
        emit({ type: 'marks', lane: null });
      } else if (sim.phase === 'marks' && phaseTime >= hold) {
        sim.phase = 'racing';
        emit({ type: 'beep', lane: null });
      }
    }

    function order() {
      return swimmers.slice().sort((a, b) => {
        if (!a.dq !== !b.dq) return a.dq ? 1 : -1;
        if (a.finish != null || b.finish != null) return (a.finish ?? Infinity) - (b.finish ?? Infinity);
        return b.dist - a.dist || a.lane - b.lane;
      });
    }
    function rank() { order().forEach((s, i) => { s.place = i + 1; }); }

    function step(dt) {
      if (!(dt > 0)) return;
      acc += dt;
      while (acc >= H - 1e-9) { acc -= H; subStep(); }
      if (acc < 0) acc = 0;
      rank();
    }
    function drain() { const q = queue; queue = []; return q; }

    function results() {
      return order().map((s, i) => {
        const r = { lane: s.lane, id: s.ref.id, time: s.dq ? null : s.finish, place: s.dq ? null : i + 1, dq: s.dq, splits: s.splits.slice(), reaction: s.reaction };
        if (relay && s.ref.legs) {
          const per = legDist / POOL;
          r.legs = s.ref.legs.map((l, k) => {
            const end = s.splits[(k + 1) * per - 1], from = k ? s.splits[k * per - 1] : 0;
            return { id: l.id, time: end == null ? null : cents(end - from) };
          });
        }
        if (me && me.sw === s) r.coach = { calls: calls.map(c => ({ type: c.type, at: c.at, gain: cents(c.gain), tired: c.tired })), left: s.energy, dryAt, plan: cents(book.plan), call: cents(book.call), tired: cents(book.tired), exchange: cents(book.exchange) };
        return r;
      });
    }
    // Start and turn times of every lane, for the race breakdown
    function marks() { return priv.map(p => ({ lane: p.sw.lane, to15: p.to15, turns: p.turns.slice(), tech: p.leg.tech })); }
    return sim;
  }

  function quick(opts) {
    const sim = create(opts, true);
    for (let i = 0; i < 200 && sim.phase !== 'done'; i++) sim.step(20);
    return sim.results();
  }

  // Where a swimmer on course for `finish` seconds should be after t seconds: the moving record line
  function paceLine(event, finish) {
    const ends = [0]; let sum = 0;
    const legs = event.relay ? event.legStrokes.map((st, i) => ({ st, d: event.legDist, w: LC.legRecord(event.legSex[i], event.legDist, st) })) : [{ st: event.stroke, d: event.dist, w: 1 }];
    for (const l of legs) { const sh = splitShares(l.d, l.st), t = sh.reduce((a, b) => a + b, 0); for (const x of sh) { sum += x / t * l.w; ends.push(sum); } }
    const at = ends.map(e => e / sum * finish);
    return {
      splits: at.slice(1),
      dist(t) { if (t <= 0) return 0; for (let i = 1; i < at.length; i++) if (t < at[i]) { const u = (t - at[i - 1]) / (at[i] - at[i - 1]); return (i - 1 + (i === 1 ? u + 0.16 * u * (1 - u) : u)) * POOL; } return event.dist; }
    };
  }

  LC.Sim = { create, quick, planParts, planForecast, bestPlan: (event, lane) => bestPlan(modelFor(event, lane)), paceLine, EXCHANGE, CALL, TUNE };
})(typeof window !== 'undefined' ? window : globalThis);
