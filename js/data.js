// Shared data: events, record times, rating-to-time formula and small helpers.
(function (g) {
  const LC = g.LC = g.LC || {};

  LC.STROKES = { free: 'Freestyle', back: 'Backstroke', breast: 'Breaststroke', fly: 'Butterfly', im: 'Individual medley', medley: 'Medley relay' };
  LC.LANE_ORDER = [4, 5, 3, 6, 2, 7, 1, 8];
  LC.POINTS = [9, 7, 6, 5, 4, 3, 2, 1]; // relays score double

  const t = (m, s) => m * 60 + s;
  // [distance, stroke, men's record, women's record] in seconds, long course
  const INDIVIDUAL = [
    [50, 'free', 20.88, 23.19], [100, 'free', 46.40, 51.68], [200, 'free', t(1, 42.00), t(1, 52.23)],
    [400, 'free', t(3, 39.96), t(3, 54.18)], [800, 'free', t(7, 32.12), t(8, 4.12)], [1500, 'free', t(14, 26.79), t(15, 20.48)],
    [50, 'back', 23.55, 26.56], [100, 'back', 51.60, 57.13], [200, 'back', t(1, 51.92), t(2, 3.14)],
    [50, 'breast', 25.95, 29.16], [100, 'breast', 56.88, t(1, 4.13)], [200, 'breast', t(2, 4.83), t(2, 17.55)],
    [50, 'fly', 22.27, 24.43], [100, 'fly', 49.45, 54.33], [200, 'fly', t(1, 50.34), t(2, 1.65)],
    [200, 'im', t(1, 52.69), t(2, 5.70)], [400, 'im', t(4, 2.50), t(4, 23.65)]
  ];
  // relays: [leg distance, kind, men, women, mixed]
  const RELAYS = [
    [100, 'free', t(3, 8.24), t(3, 27.96), t(3, 18.48)],
    [200, 'free', t(6, 58.55), t(7, 37.50), null],
    [100, 'medley', t(3, 26.78), t(3, 49.34), t(3, 36.70)]
  ];
  const LEGS = { free: ['free', 'free', 'free', 'free'], medley: ['back', 'breast', 'fly', 'free'] };
  const SEX = { M: "Men's", F: "Women's", X: 'Mixed' };
  const SHORT = { free: 'free', back: 'back', breast: 'breast', fly: 'fly', im: 'IM', medley: 'medley' };

  LC.EVENTS = {};      // id -> event
  LC.EVENT_LIST = [];  // championship order
  function add(e) { LC.EVENTS[e.id] = e; LC.EVENT_LIST.push(e); }
  for (const [dist, stroke, m, f] of INDIVIDUAL) for (const sex of ['F', 'M']) {
    add({ id: sex + dist + stroke, sex, dist, stroke, relay: false, legDist: dist, wr: sex === 'M' ? m : f,
      name: `${SEX[sex]} ${dist} ${SHORT[stroke]}`, short: `${dist} ${SHORT[stroke]}`,
      strokes: stroke === 'im' ? ['fly', 'back', 'breast', 'free'] : [stroke] });
  }
  for (const [leg, kind, m, f, x] of RELAYS) for (const sex of ['F', 'M', 'X']) {
    const wr = { M: m, F: f, X: x }[sex];
    if (!wr) continue;
    // mixed relays: legSex says who swims which leg
    const legSex = sex === 'X' ? (kind === 'medley' ? ['F', 'M', 'F', 'M'] : ['M', 'M', 'F', 'F']) : [sex, sex, sex, sex];
    add({ id: `${sex}4x${leg}${kind}`, sex, dist: leg * 4, stroke: kind, relay: true, legDist: leg, legStrokes: LEGS[kind], legSex, wr,
      name: `${SEX[sex]} 4x${leg} ${SHORT[kind]}`, short: `4x${leg} ${SHORT[kind]}`, strokes: LEGS[kind] });
  }
  // e.g. LC.EVENTS.M100free, F400im, M4x100medley, X4x100free

  LC.fmt = function (s) {
    if (s == null || !isFinite(s)) return '--';
    let c = Math.round(s * 100); const m = Math.floor(c / 6000); c -= m * 6000;
    const sec = Math.floor(c / 100), h = String(c % 100).padStart(2, '0');
    return m ? `${m}:${String(sec).padStart(2, '0')}.${h}` : `${sec}.${h}`;
  };

  // Seeded random. r() in 0..1, r.int(a,b), r.pick(arr), r.norm() ~ N(0,1), r.state()
  LC.rng = function (seed) {
    let a = seed >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    r.pick = arr => arr[Math.floor(r() * arr.length)];
    r.norm = () => (r() + r() + r() + r() + r() + r() - 3) / 0.7071;
    r.state = () => a;
    return r;
  };

  // How much endurance matters by distance (rest is speed)
  const END_SHARE = { 50: 0.05, 100: 0.25, 200: 0.55, 400: 0.8, 800: 0.93, 1500: 1 };
  // 0-99 rating of a swimmer in an individual event, or a relay leg of legDist in the given stroke
  LC.eventRating = function (sw, dist, stroke) {
    const st = stroke === 'im'
      ? (sw.free + sw.back + sw.breast + sw.fly) / 4 * 0.75 + Math.min(sw.free, sw.back, sw.breast, sw.fly) * 0.25
      : sw[stroke];
    const e = END_SHARE[dist] ?? 0.5;
    return st * 0.6 + (sw.endur * e + sw.speed * (1 - e)) * 0.32 + sw.tech * 0.08;
  };
  // Rating -> seconds. 99 is world-record pace; about 0.42% slower per point below that.
  LC.ratingToTime = (rating, record) => record * (1 + 0.0042 * (99 - rating));
  // Record pace for one relay leg (flying start is worth about 0.5 s)
  LC.legRecord = (sex, dist, stroke) => LC.EVENTS[(sex || 'M') + dist + stroke].wr;
  LC.targetTime = function (sw, dist, stroke, flyingStart) {
    return LC.ratingToTime(LC.eventRating(sw, dist, stroke), LC.legRecord(sw.sex, dist, stroke)) - (flyingStart ? 0.5 : 0);
  };
})(typeof window !== 'undefined' ? window : globalThis);
