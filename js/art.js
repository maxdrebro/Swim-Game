// LC.Art: all pixel art (swimmers, people, icons, portraits, title scene). LC.Audio: small WebAudio synth.
// Swimmers are posed as a little 3D skeleton (x forward, y towards the viewer, z up), projected at the
// pool's tilt into an index-free colour buffer, then shaded, tinted below the waterline and outlined.
(function (g) {
  const LC = g.LC = g.LC || {};
  const PI = Math.PI, sin = Math.sin, cos = Math.cos;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const frac = v => v - Math.floor(v);

  // ---------- colour ----------
  const PAL = { deep: '#0b3a6e', pool: '#1e9be0', light: '#6fd3f5', foam: '#f2fbff', red: '#e8433f', yellow: '#ffd23f', sand: '#e9d3a3', ink: '#14213d', night: '#0d1730', green: '#3fae5a', white: '#ffffff' };
  const SKIN = ['#ffdcc0', '#f3bf95', '#dc9c68', '#b87545', '#8a5232', '#5f3823'];
  const HAIR = ['#2a1d1a', '#5b3420', '#a5652c', '#e8bd5a', '#c4502a', '#3b3f52'];
  const toInt = h => {
    if (typeof h === 'number') return h;
    h = String(h || '#888888').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h.slice(0, 6), 16);
    return isNaN(n) ? 0x888888 : n;
  };
  const mixI = (a, b, t) => {
    const r = Math.round(lerp(a >> 16 & 255, b >> 16 & 255, t)), gg = Math.round(lerp(a >> 8 & 255, b >> 8 & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t));
    return r << 16 | gg << 8 | bl;
  };
  const css = n => '#' + (n & 0xffffff).toString(16).padStart(6, '0');
  const mix = (a, b, t) => css(mixI(toInt(a), toInt(b), t));
  const lum = c => { c = toInt(c); return ((c >> 16 & 255) * 0.3 + (c >> 8 & 255) * 0.59 + (c & 255) * 0.11) / 255; };
  // A material is [base, shade, light]
  const matCache = new Map();
  const mat = c => {
    const k = toInt(c);
    let m = matCache.get(k);
    if (!m) { m = [k, mixI(k, 0x1a1450, 0.27), mixI(k, 0xffffff, 0.3)]; matCache.set(k, m); }
    return m;
  };
  const WATER1 = 0x2a9fe0, WATER2 = 0x176fb4, SHADOW = 0x1674b6, OUTLINE = 0x10264d;

  // blend with the water, then pull red down so skin turns blue-green instead of grey
  const wetTint = (col, water, t) => { const m = mixI(col, water, t); return Math.round((m >> 16 & 255) * 0.72) << 16 | Math.round((m >> 8 & 255) * 0.97) << 8 | Math.min(255, Math.round((m & 255) * 1.12)); };
  const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ---------- pixel buffer ----------
  class Buf {
    constructor(w, h, ax, ay) { this.w = w; this.h = h; this.ax = ax; this.ay = ay; this.c = new Int32Array(w * h).fill(-1); this.dry = new Uint8Array(w * h); this.rot = 0; this.dx = 0; this.dz = 0; this.minWet = 0; }
    // 3D point -> buffer x, y and depth
    P(x, y, z) {
      const s = sin(this.rot), c = cos(this.rot);
      const X = x * c - z * s + this.dx, Z = x * s + z * c + this.dz;
      return [this.ax + X, this.ay + y * 0.55 - Z * 0.8, Z];
    }
    // screen-space point (y up from the anchor), always dry
    S(x, y) { return [this.ax + x, this.ay - y, 9]; }
    set(x, y, col, dry) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const i = y * this.w + x; this.c[i] = toInt(col); this.dry[i] = dry === false ? 0 : 1;
    }
    get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.c[y * this.w + x]; }
    rect(x, y, w, h, col) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, col); }
    tint(col, z) {
      let w = z > -0.7 ? 0 : z > -3 ? 1 : 2;
      if (w < this.minWet) w = this.minWet;
      return w === 0 ? col : w === 1 ? wetTint(col, WATER1, this.minWet ? 0.2 : 0.3) : wetTint(col, WATER2, 0.56);
    }
    // thick tapered line with automatic top light and bottom shade
    seg(a, b, r0, r1, m) {
      m = Array.isArray(m) ? m : mat(m);
      const R = Math.max(r0, r1) + 1, x0 = Math.floor(Math.min(a[0], b[0]) - R), x1 = Math.ceil(Math.max(a[0], b[0]) + R),
        y0 = Math.floor(Math.min(a[1], b[1]) - R), y1 = Math.ceil(Math.max(a[1], b[1]) + R);
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-6;
      for (let y = Math.max(0, y0); y <= y1 && y < this.h; y++) for (let x = Math.max(0, x0); x <= x1 && x < this.w; x++) {
        const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1), ex = x - a[0] - dx * t, ey = y - a[1] - dy * t, r = lerp(r0, r1, t);
        if (ex * ex + ey * ey > r * r) continue;
        const z = lerp(a[2], b[2], t), i = y * this.w + x;
        const k = r < 1.2 ? 0 : (ey > r * 0.34 || (Math.abs(dy) > Math.abs(dx) * 1.5 && ex < -r * 0.45)) ? 1 : (ey < -r * 0.5) ? 2 : 0;
        const wet = z <= -0.7 || this.minWet > 0;
        this.c[i] = this.tint(m[k], z); this.dry[i] = wet ? 0 : 1;
      }
    }
    disc(p, r, m) { this.seg(p, [p[0] + 0.01, p[1], p[2]], r, r, m); }
    toCanvas(flip, opt) {
      opt = opt || {};
      const { w, h, c, dry } = this, cv = makeCanvas(w, h), x2 = cv.getContext('2d'), im = x2.createImageData(w, h), d = im.data;
      const put = (x, y, col, al) => { const i = (y * w + (flip ? w - 1 - x : x)) * 4; d[i] = col >> 16 & 255; d[i + 1] = col >> 8 & 255; d[i + 2] = col & 255; d[i + 3] = al === undefined ? 255 : al; };
      const isDry = (x, y) => x >= 0 && y >= 0 && x < w && y < h && c[y * w + x] >= 0 && dry[y * w + x];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = c[y * w + x];
        if (v >= 0) { put(x, y, v); continue; }
        if (opt.outline === false) continue;
        if (opt.wet && ((x && c[y * w + x - 1] >= 0) || (x < w - 1 && c[y * w + x + 1] >= 0) || (y && c[(y - 1) * w + x] >= 0) || (y < h - 1 && c[(y + 1) * w + x] >= 0))) { put(x, y, y < h - 1 && c[(y + 1) * w + x] >= 0 ? 0x8fdcf7 : opt.wet); continue; }
        const up = isDry(x, y - 1);
        if (isDry(x - 1, y) || isDry(x + 1, y) || isDry(x, y + 1) || up) put(x, y, opt.water && up && y > this.ay ? SHADOW : opt.outline || OUTLINE);
      }
      x2.putImageData(im, 0, 0);
      return cv;
    }
  }

  // ---------- swimmer look ----------
  function look(l) {
    const c1 = toInt(l.c1 || '#e8433f'), c2 = toInt(l.c2 || '#ffffff');
    const suit = lum(c1) > 0.72 ? mixI(c1, 0x14213d, 0.78) : mixI(c1, 0x0d1730, 0.62);
    return {
      key: [c1, c2, l.skin | 0, l.hair | 0, l.sex].join('.'), sex: l.sex, c1, c2,
      skin: mat(SKIN[clamp(l.skin | 0, 0, 5)]), hair: mat(HAIR[clamp(l.hair | 0, 0, 5)]), cap: mat(c1), stripe: c2, suit: mat(suit), trim: c1
    };
  }

  const SW = 58, SH = 46, AX = 29, AY = 26; // sprite size and anchor (body centre at the waterline)
  const newSwim = () => new Buf(SW, SH, AX, AY);

  function drawHead(b, K, p, face, breath) {
    b.disc(p, 3.15, K.cap);
    const T = c => b.tint(c, p[2]), dry = p[2] > -0.7 && !b.minWet;
    const x = Math.round(p[0]), y = Math.round(p[1]);
    if (face === 'up') { // on the back: crown leads, face behind it
      for (let j = -2; j <= 2; j++) for (let i = -3; i <= 0; i++) if (i * i + j * j <= 10) b.set(x + i, y + j, T(K.skin[j > 1 ? 1 : 0]), dry);
      b.set(x + 1, y - 1, T(K.stripe), dry); b.set(x + 1, y, T(K.stripe), dry); b.set(x + 1, y + 1, T(K.stripe), dry);
      b.set(x - 1, y - 1, T(0x14213d), dry); b.set(x - 1, y + 1, T(0x14213d), dry); b.set(x - 1, y, T(K.skin[1]), dry);
      b.set(x - 3, y, T(0xa8433c), dry);
    } else if (face === 'side') { // looking forward / up at the board
      for (let j = -1; j <= 3; j++) for (let i = 0; i <= 3; i++) if (i * i + j * j <= 11) b.set(x + i, y + j, T(K.skin[j > 2 ? 1 : 0]), dry);
      b.set(x + 1, y, T(0x14213d), dry); b.set(x + 2, y, T(0x14213d), dry); b.set(x + 3, y, T(0x6fd3f5), dry); b.set(x, y, T(0x14213d), dry);
      b.set(x - 1, y - 2, T(K.stripe), dry); b.set(x, y - 2, T(K.stripe), dry); b.set(x + 2, y + 2, T(0xa8433c), dry);
    } else {
      b.set(x - 2, y - 1, T(K.stripe), dry); b.set(x - 1, y - 1, T(K.stripe), dry); b.set(x, y - 1, T(K.stripe), dry); b.set(x + 1, y - 1, T(K.stripe), dry);
      b.set(x - 3, y + 1, T(K.hair[0]), dry); b.set(x - 3, y, T(K.hair[0]), dry);
      if (breath) {
        for (const [i, j] of [[0, 1], [1, 1], [2, 1], [-1, 2], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3]]) b.set(x + i, y + j, T(K.skin[0]), dry);
        b.set(x + 1, y + 1, T(0x14213d), dry); b.set(x + 2, y + 1, T(0x14213d), dry); b.set(x + 1, y + 3, T(0x7a2430), dry);
      }
    }
  }
  // j: joints in 3D. n = near side (towards the viewer), f = far side
  function drawBody(b, K, j, o) {
    o = o || {};
    const P = p => b.P(p[0], p[1], p[2]);
    const limb = (s, e, h, r) => { b.seg(P(s), P(e), r, r * 0.92, K.skin); b.seg(P(e), P(h), r * 0.92, r * 0.8, K.skin); };
    const legs = side => {
      const h = P(j.hip), k = P(j['knee' + side]), f = P(j['foot' + side]);
      h[1] += side === 'n' ? 0.7 : -0.7;
      b.seg(k, f, 1.35, 1.0, K.skin); b.seg(h, k, 1.9, 1.45, K.suit);
    };
    const wetN = (j.handn[2] < -1), wetF = (j.handf[2] < -1);
    const armF = () => limb(j.shf, j.elbf, j.handf, 1.45), armN = () => limb(j.shn, j.elbn, j.handn, 1.45);
    if (wetN) armN();
    armF();
    legs('f'); legs('n');
    const ch = P(j.chest), hp = P(j.hip), md = [lerp(ch[0], hp[0], 0.55), lerp(ch[1], hp[1], 0.55), lerp(ch[2], hp[2], 0.55)];
    const F = K.sex === 'F';
    b.seg(md, hp, 2.4, 2.15, F || o.vert ? K.suit : K.skin); b.seg(ch, md, 2.8, 2.5, F ? K.suit : K.skin);
    if (F) { // racing suit: open back with straps / plain front
      b.disc([ch[0] + 0.8, ch[1] - (o.face === 'up' ? 0 : 0.4), ch[2]], 1.6, K.skin);
      if (o.face !== 'up') b.set(ch[0] - 0.5, ch[1] - 0.4, b.tint(K.suit[0], ch[2]), ch[2] > -0.7 && !b.minWet);
      b.set(md[0], md[1] + 1, b.tint(K.trim, md[2]), md[2] > -0.7 && !b.minWet); b.set(md[0] - 1, md[1] + 1, b.tint(K.trim, md[2]), md[2] > -0.7 && !b.minWet);
    } else {
      if (o.face !== 'up') { const s = b.tint(K.skin[1], ch[2]), d = ch[2] > -0.7 && !b.minWet; b.set(ch[0] - 1, ch[1], s, d); b.set(ch[0] - 2, ch[1], s, d); b.set(ch[0] - 3, ch[1], s, d); }
      b.seg([lerp(md[0], hp[0], 0.65), lerp(md[1], hp[1], 0.65), hp[2]], hp, 2.25, 2.15, K.suit);
      b.set(hp[0] + 1, hp[1] + 1, b.tint(K.trim, hp[2]), hp[2] > -0.7 && !b.minWet); b.set(hp[0], hp[1] + 1, b.tint(K.trim, hp[2]), hp[2] > -0.7 && !b.minWet);
    }
    if (o.headFirst) drawHead(b, K, P(j.head), o.face, o.breath);
    if (!wetN && !o.nearArmUnderHead) { if (!o.headFirst) drawHead(b, K, P(j.head), o.face, o.breath); armN(); }
    else { if (!wetN) armN(); if (!o.headFirst) drawHead(b, K, P(j.head), o.face, o.breath); }
  }

  const base = () => ({ head: [7, 0, 0.6], chest: [2, 0, 0], shn: [2.5, 3, 0], shf: [2.5, -3, 0], hip: [-6, 0, 0], kneen: [-10.5, 1, -0.4], kneef: [-10.5, -1, -0.4], footn: [-15.5, 1, -0.9], footf: [-15.5, -1, -0.9], elbn: [8, 2, 0], elbf: [8, -2, 0], handn: [14, 1, 0], handf: [14, -1, 0] });
  const flutter = (j, p, amp) => { const a = sin(p * 2 * PI * 3) * amp; j.kneen[2] += a * 0.45; j.footn[2] += a; j.kneef[2] -= a * 0.45; j.footf[2] -= a; };
  const streamline = (j, z) => { for (const s of ['n', 'f']) { const y = s === 'n' ? 1 : -1; j['elb' + s] = [8, y * 2, z]; j['hand' + s] = [14.5, y * 0.5, z]; } };

  const POSE = {
    free(b, K, p, o) {
      const j = base();
      const arm = (s, q) => {
        const y = s === 'n' ? 1 : -1, sh = j['sh' + s]; let hand, elb;
        q = frac(q);
        if (q < 0.14) { hand = [14.5, y * 1.6, -0.3]; elb = [8.5, y * 2.4, 0]; }
        else if (q < 0.56) { const u = (q - 0.14) / 0.42; hand = [2.5 + 11.5 * cos(PI * u), y * (2 - 1.2 * sin(PI * u)), -7.5 * sin(PI * u) - 0.3]; elb = [lerp(sh[0], hand[0], 0.5) + 1, y * 4, hand[2] * 0.35 - 0.5]; }
        else { const u = (q - 0.56) / 0.44, e = ease(u); hand = [2.5 - 11.5 * cos(PI * e), y * (3 + 4 * sin(PI * u)), 5.6 * sin(PI * u)]; elb = [1.5 + lerp(-5.5, 6, e), y * (3.6 + 2 * sin(PI * u)), 9.5 * Math.pow(sin(PI * clamp(u * 1.05, 0, 1)), 0.8)]; }
        j['hand' + s] = hand; j['elb' + s] = elb;
        sh[2] = q > 0.56 ? 1.6 * sin(PI * (q - 0.56) / 0.44) : -0.2;
      };
      arm('n', p); arm('f', p + 0.5); flutter(j, p, 1.6);
      drawBody(b, K, j, { breath: o.breath && frac(p) > 0.5 && frac(p) < 0.92 });
    },
    back(b, K, p) {
      const j = base(); j.head = [7, 0, 0.7];
      const arm = (s, q) => {
        const y = s === 'n' ? 1 : -1; q = frac(q); let hand, elb;
        if (q < 0.5) { const u = q / 0.5; hand = [2.5 + 11.5 * cos(PI * u), y * (3 + 4.5 * sin(PI * u)), -4.5 * sin(PI * u) - 0.4]; elb = [lerp(2.5, hand[0], 0.45), y * (4 + 3 * sin(PI * u)), hand[2] * 0.7 - 0.4]; }
        else { const u = (q - 0.5) / 0.5; hand = [2.5 - 11.5 * cos(PI * u), y * 3, 13 * sin(PI * u)]; elb = [2.5 - 5.8 * cos(PI * u), y * 3, 6.5 * sin(PI * u)]; }
        j['hand' + s] = hand; j['elb' + s] = elb;
      };
      arm('n', p); arm('f', p + 0.5); flutter(j, p, 1.9); j.footn[2] += 0.6; j.footf[2] += 0.6;
      drawBody(b, K, j, { face: 'up', nearArmUnderHead: false });
    },
    breast(b, K, p) {
      // 0-0.3 pull and breathe, 0.3-0.45 recover + shoot, 0.4-0.62 kick, rest glide
      const j = base(); p = frac(p);
      const up = p < 0.12 ? 0 : p < 0.32 ? ease((p - 0.12) / 0.2) : p < 0.5 ? 1 - ease((p - 0.32) / 0.18) : 0;
      j.head = [7 - up * 0.6, 0, 0.1 + up * 5.6]; j.chest = [2, 0, -0.5 + up * 2.8]; j.hip = [-6 + up * 0.8, 0, -0.6 - up * 0.6];
      let hx, hy, hz = -1.2, ex, ey;
      if (p < 0.16) { const u = ease(p / 0.16); hx = lerp(14.5, 9.5, u); hy = lerp(0.8, 9.5, u); ex = lerp(8.5, 6, u); ey = lerp(2, 6.5, u); }
      else if (p < 0.32) { const u = ease((p - 0.16) / 0.16); hx = lerp(9.5, 7, u); hy = lerp(9.5, 1.6, u); ex = lerp(6, 3, u); ey = lerp(6.5, 5, u); hz = lerp(-1.2, 1.2, u); }
      else if (p < 0.5) { const u = ease((p - 0.32) / 0.18); hx = lerp(7, 14.5, u); hy = lerp(1.6, 0.8, u); ex = lerp(3, 8.5, u); ey = lerp(5, 2, u); hz = lerp(1.2, -1, u); }
      else { hx = 14.5; hy = 0.8; ex = 8.5; ey = 2; hz = -1; }
      let kx, ky, fx, fy;
      if (p < 0.24) { kx = -11; ky = 1; fx = -16; fy = 0.8; }
      else if (p < 0.42) { const u = ease((p - 0.24) / 0.18); kx = lerp(-11, -8, u); ky = lerp(1, 5, u); fx = lerp(-16, -10, u); fy = lerp(0.8, 4, u); }
      else if (p < 0.5) { const u = (p - 0.42) / 0.08; kx = lerp(-8, -9, u); ky = lerp(5, 6, u); fx = lerp(-10, -12.5, u); fy = lerp(4, 10.5, u); }
      else if (p < 0.62) { const u = ease((p - 0.5) / 0.12); kx = lerp(-9, -11, u); ky = lerp(6, 1, u); fx = lerp(-12.5, -16.5, u); fy = lerp(10.5, 0.8, u); }
      else { kx = -11; ky = 1; fx = -16.5; fy = 0.8; }
      for (const [s, y] of [['n', 1], ['f', -1]]) {
        j['hand' + s] = [hx, y * hy, hz]; j['elb' + s] = [ex, y * ey, hz * 0.8]; j['sh' + s] = [2.5, y * 3, j.chest[2] * 0.8];
        j['knee' + s] = [kx, y * ky, -1.5]; j['foot' + s] = [fx, y * fy, -1.6];
      }
      drawBody(b, K, j, { face: up > 0.35 ? 'side' : null, headFirst: false, nearArmUnderHead: true });
    },
    fly(b, K, p) {
      // 0 entry, 0.08-0.5 pull, 0.5-0.9 both arms sweep over
      const j = base(); p = frac(p);
      const w = sin(p * 2 * PI), k = sin(p * 4 * PI - 0.6);
      const br = p > 0.36 && p < 0.74 ? sin(PI * (p - 0.36) / 0.38) : 0;
      j.chest = [2, 0, -0.4 - 1.0 * w * (p < 0.5 ? 0.4 : 1) + br * 2.6]; j.head = [7, 0, j.chest[2] + 0.4 + br * 2]; j.hip = [-6, 0, 0.7 * k + (p < 0.3 ? 1.3 : 0)];
      let hx, hy, hz, ex, ey, ez;
      if (p < 0.08) { hx = 14; hy = 3.4; hz = 0; ex = 8.5; ey = 4; ez = 0.2; }
      else if (p < 0.5) { const u = (p - 0.08) / 0.42; hx = 2.5 + 11.5 * cos(PI * u); hy = 3.4 + 2.5 * sin(PI * u * 1.3); hz = -6.5 * sin(PI * u) - 0.8; ex = lerp(2.5, hx, 0.5); ey = 5.5; ez = hz * 0.5; }
      else if (p < 0.92) { const u = (p - 0.5) / 0.42; hx = 2.5 - 11.5 * cos(PI * ease(u)); hy = 3.6 + 10.5 * sin(PI * u); hz = 2.6 * sin(PI * u) + 0.2; ex = lerp(2.5, hx, 0.52); ey = 3.6 + 5 * sin(PI * u); ez = 4.2 * sin(PI * clamp(u + 0.05, 0, 1)); }
      else { hx = 14; hy = 3.4; hz = 0.2; ex = 8.5; ey = 4; ez = 0.4; }
      for (const [s, y] of [['n', 1], ['f', -1]]) {
        j['hand' + s] = [hx, y * hy, hz]; j['elb' + s] = [ex, y * ey, ez]; j['sh' + s] = [2.5, y * 3.2, Math.max(j.chest[2], -0.3)];
        j['knee' + s] = [-10.5, y * 1, j.hip[2] * 0.3 - 0.6 - k * 0.9]; j['foot' + s] = [-15.5, y * 1, k * 2.6 - 0.2];
      }
      drawBody(b, K, j, { face: br > 0.45 ? 'side' : null, nearArmUnderHead: p > 0.92 || p < 0.1 });
    },
    // streamlined dolphin kick; o.up = on the back
    dolphin(b, K, p, o) {
      b.minWet = 1; const j = base(), a = 2 * PI * p;
      const wave = (x, amp) => sin(a + x * 0.27) * amp;
      j.chest[2] = wave(2, 0.7); j.head[2] = wave(7, 0.4) + 0.2; j.hip[2] = wave(-6, 1.9); streamline(j, 0);
      for (const s of ['n', 'f']) { j['knee' + s][2] = wave(-10.5, 2.4) + (o.up ? 1 : -0.6); j['foot' + s][2] = wave(-15.5, 4.2); j['foot' + s][1] *= 0.7; }
      drawBody(b, K, j, { face: o.up ? 'up' : null });
    },
    flutterUnder(b, K, p) { b.minWet = 1; const j = base(); streamline(j, 0); flutter(j, p, 2.4); drawBody(b, K, j); },
    // breaststroke pull-out: glide, pull to the thighs with one dolphin kick, recover with a breast kick
    pullout(b, K, p) {
      b.minWet = 1; const j = base(); streamline(j, 0);
      const pull = clamp((p - 0.22) / 0.26, 0, 1), rec = clamp((p - 0.7) / 0.26, 0, 1);
      const dk = p > 0.12 && p < 0.42 ? sin((p - 0.12) / 0.3 * 2 * PI) : 0; j.hip[2] = -dk * 1.3;
      for (const [s, y] of [['n', 1], ['f', -1]]) {
        const u = pull * (1 - rec), wide = sin(PI * (rec ? rec : pull)) * (rec ? 1.5 : 7);
        j['hand' + s] = [lerp(14.5, -8, u), y * (1 + u * 2 + wide), 0]; j['elb' + s] = [lerp(8, -2.5, u), y * (2 + u * 1.8 + wide * 0.7), 0];
        const kk = rec > 0 && rec < 1 ? sin(PI * rec) : 0;
        j['knee' + s] = [-10.5 + kk * 3, y * (1 + kk * 4), dk * 1.4]; j['foot' + s] = [-15.5 + kk * 4.5, y * (1 + kk * 6), dk * 3.4];
      }
      drawBody(b, K, j);
    },
    // in the air; p 0..1 from leaving the block to entry. o.up = backstroke start
    air(b, K, p, o) {
      const j = base(); b.rot = o.up ? lerp(0.75, -0.22, p) : lerp(0.42, -0.62, ease(p));
      const reach = clamp(p * 2.6, 0, 1), arch = sin(PI * clamp(p, 0, 1));
      for (const [s, y] of [['n', 1], ['f', -1]]) {
        j['hand' + s] = [lerp(o.up ? 6 : 5, 14.5, reach), y * lerp(3, 0.6, reach) , lerp(o.up ? 8 : -9, 0, reach) - arch * (o.up ? 2.5 : 1)];
        j['elb' + s] = [lerp(4, 8, reach), y * 2.4, lerp(o.up ? 5 : -5, 0, reach)];
        j['knee' + s] = [-10.5, y, o.up ? -1 - arch * 1.5 : lerp(-2, 0.4, reach)]; j['foot' + s] = [-15.5, y, o.up ? -3.5 * arch : lerp(-4, -0.4, reach)];
      }
      j.hip[2] = o.up ? arch * 2.2 : arch * 1.6;
      b.dz = 0; for (const k in j) j[k] = j[k].slice(); b.airborne = true;
      drawBody(b, K, j, { face: o.up ? 'up' : null, dryAll: true });
    },
    // freestyle/backstroke flip: p 0..1, faces the wall (+x) at the start, feet on the wall at the end
    flip(b, K, p, o) {
      const j = base(); b.minWet = p < 0.16 ? 0 : 1;
      const tuck = p < 0.5 ? ease(clamp(p / 0.32, 0, 1)) : 1 - ease(clamp((p - 0.6) / 0.4, 0, 1));
      b.rot = -PI * ease(clamp(p / 0.62, 0, 1)); b.dz = -1 - tuck * 1.5;
      j.chest = [lerp(2, 2.6, tuck), 0, lerp(0, -0.6, tuck)]; j.head = [lerp(7, 4.4, tuck), 0, lerp(0.6, -4.2, tuck)]; j.hip = [lerp(-6, -2.6, tuck), 0, lerp(0, 1.4, tuck)];
      for (const [s, y] of [['n', 1], ['f', -1]]) {
        const out = p > 0.5 ? ease(clamp((p - 0.5) / 0.4, 0, 1)) : 0;
        j['sh' + s] = [2.5, y * 2.6, 0]; j['elb' + s] = [lerp(-2, 8, out), y * 3.6, lerp(-1, 0, out)]; j['hand' + s] = [lerp(-6, 14, out), y * lerp(3.6, 0.8, out), lerp(-2, 0, out)];
        j['knee' + s] = [lerp(-10.5, 1.5, tuck), y * 1.3, lerp(-0.4, -5.5, tuck)]; j['foot' + s] = [lerp(-15.5, -5, tuck), y * 1.3, lerp(-0.9, -6, tuck)];
      }
      drawBody(b, K, j, {});
    },
    // two-hand touch, knees up, drop back, push off (breast/fly). Faces +x until the end
    open(b, K, p) {
      const S = (x, y, w) => { const q = b.S(x, y); q[2] = w ? -2 : 1; return q; };
      if (p < 0.2) { const u = p / 0.2, j = base(); for (const [s, y] of [['n', 1], ['f', -1]]) { j['hand' + s] = [14.5, y * 2.6, 0.8]; j['elb' + s] = [8.5 - u, y * 3.6, 0.6]; } j.head = [7, 0, 1 + u * 2]; j.chest[2] = u; j.hip[2] = -1.5 * u; for (const s of ['n', 'f']) { j['knee' + s] = [-10 + u * 5, s === 'n' ? 1.5 : -1.5, -2 * u - 0.5]; j['foot' + s] = [-15 + u * 5, s === 'n' ? 1.5 : -1.5, -1 - 2 * u]; } drawBody(b, K, j, { face: 'side', nearArmUnderHead: true }); return; }
      if (p < 0.72) { // upright at the wall: near hand lets go, the other sweeps past the ear
        const u = (p - 0.2) / 0.52, lean = lerp(0, -5, ease(u));
        const hx = 7 + lean, hy = 9 - u * 2.5;
        const legM = K.skin;
        b.seg(S(3, -1.5, 1), S(9.5, -2.5, 1), 1.9, 1.5, K.suit); b.seg(S(9.5, -2.5, 1), S(12.5, -5, 1), 1.4, 1.2, legM);
        b.seg(S(5 + lean * 0.8, 4.4), S(3, -1, 1), 2.9, 2.5, K.sex === 'F' ? K.suit : K.skin); b.seg(S(3.6, 0, 1), S(3, -1.5, 1), 2.4, 2.3, K.suit);
        const wx = lerp(14.5, 9, u), wy = lerp(3, 13, sin(PI * u)); // wall arm coming over
        b.seg(S(6 + lean * 0.8, 5), S(lerp(10, 5, u), lerp(4, 11, sin(PI * u))), 1.5, 1.4, K.skin); b.seg(S(lerp(10, 5, u), lerp(4, 11, sin(PI * u))), S(wx, wy), 1.4, 1.2, K.skin);
        const h = b.S(hx, hy); drawHead(b, K, h, 'side');
        b.seg(S(4 + lean, 3.6), S(0 + lean, -1, 1), 1.5, 1.4, K.skin); b.seg(S(lean, -1, 1), S(-4 + lean, -3, 1), 1.4, 1.2, K.skin);
        return;
      }
      const u = (p - 0.72) / 0.28; POSE.flip(b, K, lerp(0.62, 1, u), {});
    },
    // on the block. o.mode: stand, ready (hands on hips / arm swing), set, step
    block(b, K, p, o) {
      const S = (x, y) => b.S(x, y), sk = K.skin, F = K.sex === 'F', tor = F ? K.suit : sk;
      if (o.mode === 'set') { // track start: hands on the front edge, hips high
        const l = p * 1.4;
        b.seg(S(-1 + l, 11), S(4.6 + l * 0.5, 5), 1.35, 1.3, sk); // far arm
        b.seg(S(-5, 9.5), S(-6.5, 4.6), 1.9, 1.5, K.suit); b.seg(S(-6.5, 4.6), S(-9, 0.8), 1.4, 1.2, sk); b.seg(S(-9, 0.6), S(-8, 0.4), 1.2, 1, sk);
        b.seg(S(-5, 9.5), S(-0.5, 5.4), 2.1, 1.6, K.suit); b.seg(S(-0.5, 5.4), S(1.2, 1), 1.5, 1.2, sk); b.seg(S(1.2, 0.6), S(3, 0.4), 1.1, 1, sk);
        b.seg(S(-1 + l, 11), S(-5.4, 10.4), 2.8, 2.5, tor); b.seg(S(-4.6, 10.2), S(-5.4, 9.8), 2.4, 2.4, K.suit);
        drawHead(b, K, S(4 + l, 9.4), null);
        b.seg(S(-0.2 + l, 10.4), S(2.4 + l, 5.4), 1.5, 1.4, sk); b.seg(S(2.4 + l, 5.4), S(5, 0.4), 1.4, 1.2, sk);
        return;
      }
      const sway = o.mode === 'ready' ? p : 0, lift = sin(PI * sway);
      b.seg(S(-2, 9), S(-2.4, 4.6), 1.8, 1.5, K.suit); b.seg(S(-2.4, 4.6), S(-2.6, 0.8), 1.4, 1.2, sk); b.seg(S(-2.6, 0.4), S(-1, 0.4), 1, 0.9, sk);
      b.seg(S(1, 9), S(1.2, 4.6), 1.8, 1.5, K.suit); b.seg(S(1.2, 4.6), S(1, 0.8), 1.4, 1.2, sk); b.seg(S(1, 0.4), S(2.8, 0.4), 1, 0.9, sk);
      if (sway) { b.seg(S(1.6, 15.4), S(4.5 + lift, 14 + lift * 5), 1.4, 1.3, sk); b.seg(S(4.5 + lift, 14 + lift * 5), S(3 + lift * 2, 13 + lift * 11), 1.3, 1.2, sk); }
      else { b.seg(S(2, 15), S(4, 11.5), 1.4, 1.3, sk); b.seg(S(4, 11.5), S(3.6, 8), 1.3, 1.1, sk); }
      b.seg(S(-0.2, 14.8), S(-0.4, 9.4), 2.9, 2.3, tor); b.seg(S(-0.4, 9.8), S(-0.4, 9), 2.4, 2.4, K.suit);
      if (F) b.seg(S(-0.2, 16.4), S(0, 16), 1.7, 1.7, sk); 
      drawHead(b, K, S(0.4, 20), 'side');
      if (sway) { b.seg(S(-1.8, 15), S(-4.5 - lift, 13 + lift * 5), 1.45, 1.35, sk); b.seg(S(-4.5 - lift, 13 + lift * 5), S(-3 - lift, 11 + lift * 12), 1.35, 1.2, sk); }
      else { b.seg(S(-2, 14.8), S(-3.8, 11.4), 1.45, 1.35, sk); b.seg(S(-3.8, 11.4), S(-2.8, 8), 1.35, 1.2, sk); }
    },
    // backstroke start, hanging from the grips on the wall to the left. p = 0 hanging, 1 pulled up
    backset(b, K, p) {
      const S = (x, y, w) => { const q = b.S(x, y); q[2] = w ? -2 : 1; return q; }, up = p * 2.4, sk = K.skin;
      b.seg(S(4.6, 6 + up), S(-1.6, 9.6), 1.4, 1.2, sk);
      b.seg(S(5.6, -1 + up * 0.7, up < 1), S(1.4, 1.6 + up * 0.5), 1.9, 1.5, K.suit); b.seg(S(1.4, 1.6 + up * 0.5), S(-1.4, -3, 1), 1.4, 1.2, sk);
      b.seg(S(5.4 - p, 5.6 + up), S(5.8, 0 + up * 0.7, up < 1), 2.9, 2.4, K.sex === 'F' ? K.suit : sk); b.seg(S(5.8, 0.4 + up * 0.7, up < 1), S(5.8, -1 + up * 0.7, up < 1), 2.4, 2.3, K.suit);
      // back of the head: cap towards us, face to the wall
      drawHead(b, K, S(4.4 - p * 1.6, 10.8 + up), null);
      b.seg(S(5.4 - p, 6.4 + up), S(2, 5.6 + up * 0.6), 1.5, 1.35, sk); b.seg(S(2, 5.6 + up * 0.6), S(-2, 9), 1.35, 1.2, sk);
    },
    // resting at the finish wall (+x side). o.mode: hang, look, win
    wall(b, K, p, o) {
      const S = (x, y, w) => { const q = b.S(x, y); q[2] = w ? -2 : 1; return q; }, sk = K.skin, win = o.mode === 'win', bob = win ? sin(p * 2 * PI) * 1.6 + 1.6 : sin(p * 2 * PI) * 0.6;
      b.seg(S(4, 0, 1), S(1, -4, 1), 2.1, 1.7, K.suit); b.seg(S(1, -4, 1), S(-3, -6 - sin(p * 2 * PI), 1), 1.4, 1.1, sk);
      if (win) { b.seg(S(7, 5 + bob), S(9, 10 + bob), 1.5, 1.4, sk); b.seg(S(9, 10 + bob), S(8 + sin(p * 4 * PI) * 1.4, 16 + bob), 1.4, 1.5, sk); }
      else { b.seg(S(7, 4 + bob), S(10.5, 2.6 + bob * 0.5), 1.45, 1.35, sk); b.seg(S(10.5, 2.6 + bob * 0.5), S(14.5, 3.4), 1.3, 1.2, sk); }
      b.seg(S(5, 4 + bob), S(4.4, -0.4, 1), 2.9, 2.6, K.sex === 'F' ? K.suit : sk); if (K.sex === 'F') b.seg(S(5, 5.8 + bob), S(6, 5.8 + bob), 1.6, 1.5, sk);
      drawHead(b, K, S(5.6, 9.2 + bob), 'side');
      if (o.mode === 'look') { b.seg(S(3.4, 4.6 + bob), S(0.6, 6.4 + bob), 1.45, 1.35, sk); b.seg(S(0.6, 6.4 + bob), S(3.6, 11 + bob), 1.3, 1.2, sk); }
      else if (win) { b.seg(S(3.2, 5 + bob), S(0.4, 9 + bob), 1.5, 1.4, sk); b.seg(S(0.4, 9 + bob), S(-0.6 - sin(p * 4 * PI) * 1.4, 15 + bob), 1.4, 1.5, sk); }
      else { b.seg(S(3.2, 4 + bob), S(-0.4, 1.6), 1.45, 1.3, sk); b.seg(S(-0.4, 1.6), S(-4, 1, 1), 1.3, 1.1, sk); }
    }
  };

  // Cached sprite. frame = 0..n-1 of n
  const spriteCache = new Map();
  const NOWATER = { block: 1, air: 1 };
  function sprite(K, pose, frame, n, flip, o) {
    const key = K.key + '|' + pose + frame + '/' + n + (flip ? 'L' : 'R') + (o ? (o.up ? 'u' : '') + (o.breath ? 'b' : '') + (o.mode || '') : '');
    let s = spriteCache.get(key);
    if (!s) {
      if (spriteCache.size > 4000) spriteCache.clear();
      const b = newSwim();
      if (pose === 'air') { const T = b.tint; b.tint = c => c; b.P = (q => function (x, y, z) { const r = q.call(this, x, y, z); r[2] = 5; return r; })(b.P); POSE.air(b, K, frame / n, o || {}); b.tint = T; }
      else POSE[pose](b, K, frame / n, o || {});
      s = b.toCanvas(flip, { water: !NOWATER[pose], wet: b.minWet ? 0x0f4f8c : 0 });
      spriteCache.set(key, s);
    }
    return s;
  }

  // ---------- people on deck ----------
  // kind: 'timer','coach','official','mate'; pose: 0 stand, 1 shift, 2 arms up, 3 clap/cup hands
  const personCache = new Map();
  function person(o, pose, flip) {
    const key = JSON.stringify(o) + pose + (flip ? 'L' : '');
    let s = personCache.get(key); if (s) return s;
    const b = new Buf(24, 32, 12, 28), S = (x, y) => b.S(x, y), sk = mat(SKIN[o.skin | 0]), hr = mat(HAIR[o.hair | 0]), top = mat(o.top || '#ffffff'), leg = mat(o.legs || '#2b3558');
    const d = pose === 1 ? 1 : 0;
    if (o.sit) {
      b.rect(b.ax - 5, b.ay - 6, 9, 1, 0xc9d6e4); b.rect(b.ax - 5, b.ay - 12, 1, 12, 0xc9d6e4); b.rect(b.ax + 3, b.ay - 5, 1, 5, 0xc9d6e4);
      b.seg(S(-1, 8), S(3, 7.4), 1.9, 1.6, leg); b.seg(S(3, 7), S(3.6, 1.4), 1.4, 1.2, leg); b.seg(S(3.4, 0.6), S(5, 0.4), 1, 1, 0xffffff);
      b.seg(S(-1, 13), S(-1, 8.4), 2.7, 2.4, top); b.seg(S(0, 12.4), S(3.4, 10.4 + d), 1.3, 1.2, top); b.disc(S(4.4, 11 + d), 1.1, sk); b.set(b.ax + 5, b.ay - 12 - d, 0xffd23f); b.set(b.ax + 5, b.ay - 13 - d, 0x14213d);
      headOf(-0.6, 17.6);
    } else {
      b.seg(S(-1.6, 7), S(-1.8, 1), 1.6, 1.3, leg); b.seg(S(1.4, 7), S(1.6, 1), 1.6, 1.3, leg); b.set(b.ax - 1, b.ay, 0xffffff); b.set(b.ax - 2, b.ay, 0xffffff); b.set(b.ax + 2, b.ay, 0xffffff); b.set(b.ax + 3, b.ay, 0xffffff);
      const u = pose === 2;
      if (u) { b.seg(S(-2, 12.6), S(-4.6, 17), 1.4, 1.2, top); b.seg(S(-4.6, 17), S(-4, 21), 1.2, 1.2, sk); b.seg(S(2, 12.6), S(4.8, 17), 1.4, 1.2, top); b.seg(S(4.8, 17), S(4.4, 21), 1.2, 1.2, sk); }
      b.seg(S(0, 12.6), S(0, 7.6), 2.9, 2.4, top); if (o.accent) { b.rect(b.ax - 2, b.ay - 11, 5, 1, o.accent); }
      if (pose === 3) { b.seg(S(-2, 12.4), S(1, 10), 1.4, 1.2, top); b.seg(S(1, 10), S(4.4, 14.6), 1.2, 1.2, sk); b.seg(S(2, 12.4), S(4.6, 11.4), 1.3, 1.2, top); b.seg(S(4.6, 11.4), S(5.2, 15.4), 1.1, 1.1, sk); }
      else if (!u) { b.seg(S(-2.4, 12.4), S(-3.4, 8.6 + d), 1.4, 1.2, top); b.disc(S(-3.4, 7.4 + d), 1, sk); if (o.clip) { b.seg(S(2.4, 12.4), S(4, 9.4), 1.4, 1.2, top); b.rect(b.ax + 3, b.ay - 12 - d, 4, 5, 0xffffff); b.rect(b.ax + 3, b.ay - 13 - d, 4, 1, 0xa5652c); b.set(b.ax + 4, b.ay - 10 - d, 0x8aa0b8); b.set(b.ax + 5, b.ay - 10 - d, 0x8aa0b8); } else { b.seg(S(2.4, 12.4), S(3.4, 8.6 - d), 1.4, 1.2, top); b.disc(S(3.4, 7.4 - d), 1, sk); } }
      headOf(0, 17.4 + (u ? 1 : 0));
    }
    function headOf(x, y) {
      b.disc(S(x, y), 2.9, sk); const X = Math.round(b.ax + x), Y = Math.round(b.ay - y);
      for (let i = -3; i <= 2; i++) { b.get(X + i, Y - 2) >= 0 && b.set(X + i, Y - 2, hr[2]); b.get(X + i, Y - 3) >= 0 && b.set(X + i, Y - 3, hr[0]); }
      b.set(X - 3, Y - 1, hr[0]); b.set(X - 2, Y - 1, hr[0]); b.set(X - 3, Y, hr[0]); if (o.long) { b.set(X - 3, Y + 1, hr[0]); b.set(X - 3, Y + 2, hr[0]); b.set(X - 4, Y + 1, hr[1]); b.set(X - 4, Y + 2, hr[1]); b.set(X - 4, Y + 3, hr[1]); }
      if (o.cap) { for (let i = -2; i <= 2; i++) { b.set(X + i, Y - 3, o.cap); b.set(X + i, Y - 2, o.cap); } b.set(X + 3, Y - 2, o.cap); b.set(X + 4, Y - 2, o.cap); }
      b.set(X + 1, Y, 0x14213d); if (pose === 2 || pose === 3) b.set(X + 1, Y + 2, 0x7a2430);
    }
    s = b.toCanvas(flip, {}); personCache.set(key, s); return s;
  }

  // ---------- 3x5 pixel font for the canvas ----------
  const FONT = {};
  ('A25755 B65656 C34443 D65556 E74647 F74644 G34553 H55755 I72227 J11152 K55655 L44447 M57755 N65555 O25552 P65644 Q25563 R65655 S34216 T72222 U55557 V55552 W55775 X55255 Y55222 Z71247 ' +
    '075557 126227 271747 371717 455711 574717 674757 771122 875757 975717 .00002 :02020 -00700 +02720 /11244 \'22000 !22202 %51245 _00000').split(' ').forEach(s => { FONT[s[0]] = s.slice(1).split('').map(Number); });
  function text(c, str, x, y, col, scale) {
    str = String(str).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); scale = scale || 1; c.fillStyle = col;
    for (const ch of str) {
      const f = FONT[ch];
      if (f) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (f[j] >> (2 - i) & 1) c.fillRect(x + i * scale, y + j * scale, scale, scale);
      x += (ch === '.' || ch === ':' ? 3 : 4) * scale;
    }
    return x;
  }
  const textW = (str, scale) => { let w = 0; for (const ch of String(str)) w += (ch === '.' || ch === ':' ? 3 : 4); return (w - 1) * (scale || 1); };

  // ---------- caustic water tile, looping ----------
  let caustics = null;
  const TW = 96, TH = 48, TN = 10;
  function causticTiles() {
    if (caustics) return caustics;
    const r = LC.rng ? LC.rng(77) : Math.random, pts = [];
    for (let i = 0; i < 22; i++) pts.push({ x: r() * TW, y: r() * TH, a: r() * 6.28, r: 2 + r() * 3, d: r() < 0.5 ? 1 : -1 });
    caustics = [];
    for (let f = 0; f < TN; f++) {
      const out = new Uint8Array(TW * TH), P = pts.map(p => [p.x + cos(p.a + p.d * f / TN * 6.283) * p.r, p.y + sin(p.a + p.d * f / TN * 6.283) * p.r * 0.6]);
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
        let a = 1e9, b = 1e9;
        for (const p of P) {
          let dx = Math.abs(x - p[0]) % TW, dy = Math.abs(y - p[1]) % TH; if (dx > TW / 2) dx = TW - dx; if (dy > TH / 2) dy = TH - dy;
          const d = Math.sqrt(dx * dx * 0.4 + dy * dy * 1.5); if (d < a) { b = a; a = d; } else if (d < b) b = d;
        }
        const e = b - a; out[y * TW + x] = e < 0.55 ? 2 : e < 1.5 ? 1 : a > 7.2 ? 3 : 0; // 2 bright vein, 1 soft edge, 3 dark cell
      }
      caustics.push(out);
    }
    return caustics;
  }
  const WCOL = [0x1e9be0, 0x2fa8e8, 0x5cc6f3, 0x1a92d6];
  // Fill a water area with frame f. floor(x,y) may return a colour for floor markings
  function waterFrame(w, h, f, floor, off) {
    const t = causticTiles()[f % TN], cv = makeCanvas(w, h), c = cv.getContext('2d'), im = c.createImageData(w, h), d = im.data; off = off || 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = t[((y + off) % TH) * TW + (x + off) % TW]; let col = WCOL[k];
      if (floor) { const wob = 0, m = floor(x, y + wob, y); if (m >= 0) col = k === 2 ? mixI(m, 0x6fd3f5, 0.4) : k === 1 ? mixI(m, 0x2fa8e8, 0.25) : m; }
      const i = (y * w + x) * 4; d[i] = col >> 16; d[i + 1] = col >> 8 & 255; d[i + 2] = col & 255; d[i + 3] = 255;
    }
    c.putImageData(im, 0, 0); return cv;
  }

  // ---------- crowd ----------
  // four strips: 0/1 idle, 2/3 cheering. Rows of 8 px
  function crowdStrips(w, rows, seed, shirts) {
    const r = LC.rng(seed || 5), seats = [], strips = [];
    const cols = (shirts || []).concat(['#e8433f', '#ffd23f', '#3fae5a', '#6fd3f5', '#f2fbff', '#e9d3a3', '#8d6bd1', '#f08a3c']);
    for (let j = 0; j < rows; j++) for (let x = (j % 2) * 4 - 4; x < w; x += 8) seats.push({ x, y: j * 8, e: r() < 0.1, sk: SKIN[r.int(0, 5)], hr: HAIR[r.int(0, 5)], sh: r.pick(cols), ph: r() < 0.5 ? 1 : 0, lg: r() < 0.4, hat: r() < 0.12, flag: r() < 0.08 });
    for (let f = 0; f < 4; f++) {
      const cv = makeCanvas(w, rows * 8 + 6), c = cv.getContext('2d'), R = (x, y, a, b, col) => { c.fillStyle = col; c.fillRect(x, y, a, b); };
      for (let j = 0; j < rows; j++) { const base = mix('#22345f', '#101b38', j / Math.max(1, rows)); R(0, j * 8 + 6, w, 8, base); R(0, j * 8 + 12, w, 1, mix(base, '#ffffff', 0.12)); }
      for (const s of seats) {
        const up = f >= 2 && ((f + s.ph) & 1), y = s.y + 6 - (f < 2 ? ((f + s.ph) & 1 && s.hat ? 1 : 0) : up ? 2 : 0), x = s.x;
        if (s.e) { R(x + 1, s.y + 9, 6, 4, '#2f4a80'); R(x + 1, s.y + 9, 6, 1, '#40609c'); continue; }
        R(x + 1, y + 4, 6, 5, s.sh); R(x + 1, y + 4, 1, 5, mix(s.sh, '#14213d', 0.35)); R(x + 6, y + 6, 1, 3, mix(s.sh, '#14213d', 0.35));
        R(x + 2, y, 4, 4, s.sk); R(x + 2, y - 1, 4, 2, s.hat ? '#e8433f' : s.hr); if (s.lg) { R(x + 1, y, 1, 4, s.hr); R(x + 6, y, 1, 4, s.hr); }
        c.fillStyle = '#14213d'; c.fillRect(x + 3, y + 1, 1, 1); c.fillRect(x + 5, y + 1, 1, 1);
        if (up) { R(x, y - 1, 1, 5, s.sk); R(x + 7, y - 1, 1, 5, s.sk); R(x + 4, y + 3, 1, 1, '#7a2430'); if (s.flag) { R(x + 7, y - 6, 1, 5, '#f2fbff'); R(x + 3, y - 6, 4, 3, s.sh); } }
        else if (f >= 2) { R(x, y + 3, 1, 3, s.sk); R(x + 7, y + 3, 1, 3, s.sk); }
      }
      strips.push(cv);
    }
    return strips;
  }

  // ---------- fitting art into a caller's canvas ----------
  function blitFit(canvas, art) {
    if (!canvas.width || !canvas.height) { canvas.width = art.width; canvas.height = art.height; }
    const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, canvas.width, canvas.height);
    const s = Math.min(canvas.width / art.width, canvas.height / art.height), k = s >= 1 ? Math.floor(s) : s, w = art.width * k, h = art.height * k;
    c.drawImage(art, Math.round((canvas.width - w) / 2), Math.round((canvas.height - h) / 2), w, h);
  }
  const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

  // 32x32 bust
  function portrait(canvas, sw, team) {
    team = team || {}; const r = LC.rng(hash((sw.id ?? '') + (sw.last || sw.name || '')) || 9), F = sw.sex === 'F';
    const c1 = toInt(team.c1 || sw.c1 || '#1e9be0'), c2 = toInt(team.c2 || sw.c2 || '#ffffff'), sk = mat(SKIN[clamp(sw.skin | 0, 0, 5)]), hr = mat(HAIR[clamp(sw.hair | 0, 0, 5)]);
    const cv = makeCanvas(32, 32), c = cv.getContext('2d'), bg = mixI(c1, lum(c1) > 0.55 ? 0x0b3a6e : 0xf2fbff, 0.58);
    c.fillStyle = css(bg); c.fillRect(0, 0, 32, 32); c.fillStyle = css(mixI(bg, 0xffffff, 0.16)); for (let i = -32; i < 32; i += 12) for (let y = 0; y < 32; y++) c.fillRect(i + y, y, 5, 1);
    const b = new Buf(32, 32, 16, 16), R = (x, y, w, h, col) => b.rect(x, y, w, h, col), style = r.int(0, 4), jac = mat(c1), wide = F ? 0 : 1;
    const hairBack = () => { if (!F) return; if (style === 0) { R(22, 8, 4, 4, hr[0]); R(24, 11, 3, 9, hr[0]); R(24, 18, 2, 4, hr[1]); } else if (style === 1) { R(12, 1, 8, 5, hr[0]); R(13, 1, 4, 1, hr[2]); } else if (style === 2) { R(7, 9, 18, 13, hr[1]); } else if (style === 3) { R(6, 7, 20, 11, hr[1]); R(5, 10, 22, 6, hr[1]); } else { R(6, 12, 4, 14, hr[0]); R(6, 16, 4, 1, hr[1]); R(6, 20, 4, 1, hr[1]); R(7, 25, 2, 2, c2); } };
    hairBack();
    // shoulders, jacket
    R(6 - wide, 26, 20 + wide * 2, 6, jac[0]); R(8 - wide, 25, 16 + wide * 2, 1, jac[2]); R(6 - wide, 28, 2, 4, jac[1]); R(24 + wide, 28, 2, 4, jac[1]); R(5 - wide, 28, 1, 4, jac[0]); R(26 + wide, 28, 1, 4, jac[0]);
    R(9, 27, 2, 5, c2); R(21, 27, 2, 5, c2); R(13, 21, 6, 6, sk[1]); R(14, 26, 4, 2, sk[1]); R(12, 25, 2, 3, c2); R(18, 25, 2, 3, c2); R(15, 28, 2, 4, jac[1]);
    // head
    R(10, 8, 12, 13, sk[0]); R(11, 21, 10, 1, sk[0]); R(12, 22, 8, 1, sk[1]); R(20, 13, 2, 8, sk[1]); R(9, 13, 1, 4, sk[0]); R(22, 13, 1, 4, sk[1]); if ((sw.skin | 0) < 3) R(11, 9, 2, 4, sk[2]);
    if (!F && r() < 0.6) { R(10, 20, 1, 1, sk[1]); R(12, 22, 8, 2, sk[1]); }
    // eyes, brows, nose, mouth
    const eye = r.pick([0x14213d, 0x14213d, 0x3a2a1c, 0x1d5fa8]), ey = 14;
    R(12, ey, 3, 2, 0xffffff); R(17, ey, 3, 2, 0xffffff); R(13, ey, 1, 2, eye); R(14, ey, 1, 2, eye); R(18, ey, 1, 2, eye); R(17, ey, 1, 2, eye); if (F) { R(11, ey - 1, 3, 1, 0x14213d); R(18, ey - 1, 3, 1, 0x14213d); }
    const brow = r.int(0, 1); if (!F) { R(12, 12 - brow, 3, 1, hr[1]); R(17, 12 - brow, 3, 1, hr[1]); } else { R(12, 11, 2, 1, hr[1]); R(18, 11, 2, 1, hr[1]); }
    R(15, 16, 2, 2, sk[1]); const mo = sw.morale == null ? 70 : sw.morale;
    if (mo >= 65) { R(13, 19, 6, 1, 0x8a2f38); R(14, 20, 4, 1, 0xffffff); } else if (mo >= 35) R(14, 19, 4, 1, 0x8a2f38); else { R(14, 19, 4, 1, 0x8a2f38); R(13, 20, 1, 1, 0x8a2f38); R(18, 20, 1, 1, 0x8a2f38); }
    if (r() < 0.25) { b.set(12, 17, sk[1]); b.set(14, 18, sk[1]); b.set(19, 17, sk[1]); }
    // hair in front
    if (F) {
      R(10, 6, 12, 3, hr[0]); R(9, 7, 2, 6, hr[0]); R(21, 7, 2, 5, hr[0]); R(11, 5, 10, 1, hr[0]); R(12, 6, 5, 1, hr[2]);
      if (style === 2) { R(8, 9, 2, 12, hr[0]); R(22, 9, 2, 12, hr[0]); R(10, 9, 9, 2, hr[0]); } else if (style === 3) { for (const [x, y] of [[7, 6], [10, 4], [14, 3], [18, 4], [21, 6], [7, 10], [22, 10]]) R(x, y, 4, 4, hr[0]); R(14, 4, 2, 1, hr[2]); R(10, 5, 2, 1, hr[2]); } else if (style === 4) { R(16, 8, 5, 2, hr[0]); R(18, 10, 3, 1, hr[0]); } else R(10, 9, 5, 1, hr[0]);
    } else {
      R(10, 5, 12, 4, hr[0]); R(9, 7, 1, 6, hr[0]); R(22, 7, 1, 6, hr[0]);
      if (style === 0) { R(12, 4, 11, 2, hr[0]); R(17, 3, 5, 1, hr[0]); R(13, 5, 6, 1, hr[2]); R(10, 9, 3, 1, hr[0]); }
      else if (style === 1) { R(10, 5, 12, 1, sk[0]); R(11, 6, 10, 2, hr[0]); R(10, 7, 12, 1, hr[1]); b.set(10, 5, -1); R(11, 5, 10, 1, hr[1]); }
      else if (style === 2) { for (const [x, y] of [[9, 5], [12, 3], [16, 3], [19, 5]]) R(x, y, 4, 4, hr[0]); R(13, 4, 2, 1, hr[2]); R(17, 4, 2, 1, hr[2]); }
      else if (style === 3) { for (let i = 0; i < 6; i++) R(10 + i * 2, 3 + (i % 2), 2, 4, hr[0]); R(12, 5, 6, 1, hr[2]); }
      else { R(9, 4, 14, 4, hr[0]); R(9, 8, 7, 2, hr[0]); R(11, 5, 5, 1, hr[2]); }
    }
    if (r() < 0.38) { // goggles pushed up
      R(9, 7, 14, 1, 0x14213d); R(11, 6, 4, 3, 0x14213d); R(17, 6, 4, 3, 0x14213d); R(12, 7, 2, 1, 0x6fd3f5); R(18, 7, 2, 1, 0x6fd3f5);
    }
    c.drawImage(b.toCanvas(false, {}), 0, 0); blitFit(canvas, cv); return canvas;
  }

  // ---------- icons, 16x16 ----------
  const ICOL = { k: '#14213d', w: '#ffffff', f: '#f2fbff', g: '#ffd23f', G: '#d99a1e', y: '#fff0a8', r: '#e8433f', R: '#a82a36', b: '#1e9be0', B: '#0b3a6e', l: '#6fd3f5', s: '#c3d0de', S: '#8496ad', n: '#3fae5a', N: '#27793c', t: '#a5652c', T: '#6e3f1b', d: '#e9d3a3', p: '#f3bf95', P: '#8a5232' };
  const ICON = {
    medal: ['..kkk......kkk..', '..kbbk....krrk..', '...kbbk..krrk...', '...kbwbkkrwrk...', '....kbwbrwrk....', '.....kbbrrk.....', '....kkkkkkkk....', '...k12222221k...', '..k1233333321k..', '..k2331133321k..', '..k2333113321k..', '..k2333113321k..', '..k1231111321k..', '...k12222221k...', '....k111111k....', '.....kkkkkk.....'],
    stopwatch: ['......kkkk......', '......krrk......', '.......kk...kk..', '.....kkkkkkkrk..', '...kkssssssskk..', '..kssfffffffsSk.', '..ksffffkfffSSk.', '.ksfffffkffffSk.', '.ksfffffkffffSk.', '.ksfffffkrfffSk.', '.ksffffffrrffSk.', '..ksffffffrfSk..', '..kssfffffffSk..', '...kSSffffSSk...', '....kkSSSSkk....', '......kkkk......'],
    coin: ['................', '.....kkkkkk.....', '...kkyyyyggkk...', '..kyygggggggGk..', '..kyggkkkkggGk..', '.kyggkkggkkggGk.', '.kyggkkggggggGk.', '.kyggkkggggggGk.', '.kyggkkggggggGk.', '.kyggkkggkkggGk.', '.kygggkkkkgggGk.', '..kygggggggGGk..', '..kgggggggGGGk..', '...kkGGGGGGkk...', '.....kkkkkk.....', '................'],
    star: ['................', '.......kk.......', '......kygk......', '......kygk......', '.....kyyggk.....', '.kkkkkyyggkkkkk.', '.kyyyyyygggggGk.', '..kyyyygggggGk..', '...kyyyggggGk...', '....kyyggGGk....', '....kyygggGk....', '...kyyggggGGk...', '...kyygkkgGGk...', '..kyykk..kkGGk..', '..kkk......kkk..', '................'],
    dumbbell: ['................', '................', '................', '..kkk......kkk..', '..kbk......kbk..', 'kkkbkk....kkbkkk', 'kbkbBk....kbbkbk', 'kbkbBkkkkkkbBkBk', 'kbkbBksssSkbBkBk', 'kbkbBkkkkkkbBkBk', 'kBkbBk....kbBkBk', 'kkkbkk....kkBkkk', '..kBk......kBk..', '..kkk......kkk..', '................', '................'],
    whistle: ['................', '..k....k....k...', '...k...k...k....', '................', '......kkkkkkkkk.', '....kkrrrrrrrrk.', '...krrrrkkrrrrk.', '..krrrrrkkkkkkk.', '..krrkkrrrRk....', '..krkffkrrRk....', '..krkffkrRRk....', '..krrkkrrRk.....', '...kRRRRRk......', '....kkkkk.......', '................', '................'],
    trophy: ['................', '...kkkkkkkkkk...', '.kkkyggggggGkkk.', '.kgkyggggggGkGk.', '.kgkyggggggGkGk.', '.kgkyggggggGkGk.', '..kgkyggggGkGk..', '...kkyggggGkk...', '.....kyggGk.....', '......kgGk......', '......kgGk......', '.....kkgGkk.....', '....kyggggGk....', '....kkkkkkkk....', '....kttttTTk....', '....kkkkkkkk....'],
    pool: ['................', 'kkkkkkkkkkkkkkkk', 'kbbblbbbbbblbbbk', 'kbbbbbbbbbbbbbbk', 'krwrwrwrwrwrwrwk', 'kbbbbbbbbbbbbbbk', 'kblbbbbkkbbbbblk', 'kbbbffkrrkpplbbk', 'kbbbbppppbbbbbbk', 'kbblbbbbbblbbbbk', 'kgwgwgwgwgwgwgwk', 'kbbbbbbbbbbbbbbk', 'kbblbbbbblbbbbbk', 'kbbbbbbbbbbbblbk', 'kkkkkkkkkkkkkkkk', '................'],
    heart: ['................', '................', '...kkk....kkk...', '..krrrk..krrrk..', '.krwwrrkkrrrrRk.', '.krwrrrrrrrrrRk.', '.krrrrrrrrrrrRk.', '.krrrrrrrrrrRRk.', '..krrrrrrrrrRk..', '...krrrrrrrRk...', '....krrrrrRk....', '.....krrrRk.....', '......krRk......', '.......kk.......', '................', '................'],
    bolt: ['................', '........kkkkk...', '.......kyygk....', '......kyygk.....', '.....kyygk......', '....kyygkkkk....', '...kyyggggGk....', '...kkkkyggk.....', '......kygk......', '.....kygGk......', '.....kygk.......', '....kygk........', '....kgk.........', '....kk..........', '................', '................'],
    calendar: ['................', '...kk......kk...', '..kkskkkkkkskk..', '.kRRskrrrrkskRk.', '.krrkkrrrrkkrrk.', '.krrrrrrrrrrrrk.', '.kkkkkkkkkkkkkk.', '.kffffffffffffk.', '.kfssfssfssfssk.', '.kffffffffffffk.', '.kfssfrrfssfssk.', '.kffffrrffffffk.', '.kfssfssfssfssk.', '.kffffffffffffk.', '.kkkkkkkkkkkkkk.', '................'],
    people: ['................', '................', '...kkkk..kkkk...', '..kttttkkTTTTk..', '..ktpptkkTPPTk..', '..kppppkkPPPPk..', '..kppppkkPPPPk..', '...kppk..kPPk...', '.kkkkkkkkkkkkkk.', '.kbbbbbkkrrrrrk.', 'kblbbbbbkrrrrrRk', 'kblbbbbbkrrrrrRk', 'kbbbbbbBkrrrrrRk', 'kbbbbbbBkrrrrrRk', 'kkkkkkkkkkkkkkkk', '................'],
    save: ['................', '.kkkkkkkkkkkkk..', '.kblwwwwwwskbbk.', '.kblwwwwkkskbbk.', '.kblwwwwkkskbbk.', '.kblwwwwwwskbbk.', '.kbbkkkkkkkbbBk.', '.kbbbbbbbbbbbBk.', '.kbkkkkkkkkkkBk.', '.kbkffffffffkBk.', '.kbkfssssssfkBk.', '.kbkffffffffkBk.', '.kbkfssssssfkBk.', '.kBkffffffffkBk.', '.kkkkkkkkkkkkkk.', '................']
  };
  const MEDAL = { gold: ['#c98a1a', '#ffd23f', '#ffe98a'], silver: ['#7d8ea6', '#c3d0de', '#f2fbff'], bronze: ['#7f4520', '#c77a3d', '#eaa971'] };
  const iconCache = {};
  // icon('medal gold') / 'gold' / 'medal-gold' ... -> a fresh canvas (16 px times scale)
  function icon(name, scale) {
    name = String(name).toLowerCase().replace(/[-_]/g, ' ').trim(); scale = Math.max(1, Math.round(scale || 1));
    const met = ['gold', 'silver', 'bronze'].find(m => name.includes(m)), id = met ? 'medal' : name === 'medal' ? 'medal' : ICON[name] ? name : 'star', key = id + (met || '') + scale;
    let src = iconCache[key];
    if (!src) {
      src = iconCache[key] = makeCanvas(16 * scale, 16 * scale); const c = src.getContext('2d'), md = MEDAL[met || 'gold'];
      const num = id === 'medal' && met && met !== 'gold';
      ICON[id].map((row, y) => { // the drawn medal says 1: put the right digit on silver and bronze
        return num && y >= 10 && y <= 12 ? '..k2333333321k..' : num && y === 9 ? '..k2333333321k..' : row;
      }).forEach((row, y) => { for (let x = 0; x < 16; x++) { const ch = row[x]; if (!ch || ch === '.') continue; c.fillStyle = ch >= '1' && ch <= '3' ? md[ch - 1] : ICOL[ch]; c.fillRect(x * scale, y * scale, scale, scale); } });
      if (num) { const two = met === 'silver' ? ['111', '001', '111', '100', '111'] : ['111', '001', '111', '001', '111']; c.fillStyle = '#14213d'; two.forEach((w, y) => { for (let x = 0; x < 3; x++) if (w[x] === '1') c.fillRect((6 + x) * scale, (8 + y) * scale, scale, scale); }); }
    }
    const out = makeCanvas(src.width, src.height); out.getContext('2d').drawImage(src, 0, 0); out.style.imageRendering = 'pixelated'; return out;
  }
  const urlCache = {};
  const iconURL = (name, scale) => urlCache[name + scale] || (urlCache[name + scale] = icon(name, scale || 2).toDataURL());

  // ---------- lane rope: beads, solid ends ----------
  // cols = [main, alt]; the last 5 m at each end is solid red
  function ropePixel(x, ppm, len, main, alt, solid) {
    const m = x / ppm;
    if (Math.abs(m - 15) < 0.3 || Math.abs(m - 35) < 0.3 || Math.abs(m - 25) < 0.3) return main === '#ffd23f' ? '#e8433f' : '#ffd23f';
    if (m < 5 || m > len - 5) return x % 4 === 3 ? mix(solid, '#14213d', 0.3) : solid;
    const k = x % 12; return k === 5 || k === 11 ? mix(main, '#14213d', 0.3) : k < 5 ? main : alt;
  }

  // ---------- small static scene for cards ----------
  // pool(canvas, {c1,c2,lanes,seed}) or pool(canvas, team)
  function pool(canvas, o) {
    o = o || {}; const W0 = canvas.width || 320, H0 = canvas.height || 160, k = Math.max(1, Math.floor(Math.min(W0 / 110, H0 / 50))), w = Math.ceil(W0 / k), h = Math.ceil(H0 / k);
    const cv = makeCanvas(w, h), c = cv.getContext('2d'); scene(c, w, h, 3.1, { c1: o.c1, c2: o.c2, plain: true });
    if (!canvas.width) { canvas.width = W0; canvas.height = H0; }
    const x = canvas.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(cv, 0, 0, w * k, h * k); return canvas;
  }

  // Race night: a full grandstand, the scoreboard that carries the game's name, tall lights and a noisy deck.
  // The board spans 5%-33% of the height; the page puts the logo on its upper part.
  const TICKER = 'FINALS TONIGHT   -   SWIMMERS TAKE YOUR MARKS   -   NO RUNNING ON DECK   -   LANE 4 LOOKS FAST   -   LOST: ONE LEFT FLIPPER   -   POOL RECORD 47.02   -   ';
  function venue(w, h, sky, deck) {
    const rows = Math.max(3, Math.round((sky - h * 0.12) / 8)), strips = crowdStrips(w, rows, 21, ['#ffd23f', '#e8433f', '#6fd3f5']), top = sky - rows * 8 - 6;
    const bw = Math.round(Math.min(w * 0.86, h * 1.6)), bx = Math.round((w - bw) / 2), by = Math.round(h * 0.05), bh = Math.round(h * 0.28), tk = 11;
    const front = makeCanvas(w, sky + deck), f = front.getContext('2d'), R = (x, y, a, z, col) => { f.fillStyle = col; f.fillRect(Math.round(x), Math.round(y), Math.round(a), Math.round(z)); };
    // rail between the stand and the deck, in plain panels
    R(0, sky - 7, w, 7, '#14213d'); R(0, sky - 8, w, 1, '#c3d0de'); for (let x = 0, i = 0; x < w; x += 46, i++) { R(x, sky - 6, 45, 6, i % 2 ? '#24479a' : '#1d3a80'); R(x, sky - 6, 45, 1, i % 2 ? '#3a64bd' : '#2f55a8'); }
    // scoreboard legs, frame, face, ticker slot
    for (const lx of [bx + 16, bx + bw - 22]) { R(lx, by + bh, 6, sky - by - bh, '#0d1730'); R(lx + 1, by + bh, 2, sky - by - bh, '#3a5290'); }
    R(bx - 1, by + 2, bw + 2, bh - 4, '#0a1226'); R(bx + 2, by - 1, bw - 4, bh + 2, '#0a1226'); R(bx, by + 1, bw, bh - 2, '#5a74b8'); R(bx + 1, by, bw - 2, bh, '#5a74b8'); R(bx + 2, by + 2, bw - 4, bh - 4, '#0a1226'); R(bx + 3, by + 3, bw - 6, bh - tk - 5, '#16265a');
    for (let y = by + 3; y < by + bh - tk - 2; y += 3) R(bx + 3, y, bw - 6, 1, '#1a2d68'); R(bx + 3, by + bh - tk - 1, bw - 6, tk - 2, '#050b1a');
    // tall lights at both ends
    const lamps = [Math.round(Math.max(12, bx * 0.45)), Math.round(Math.min(w - 13, w - bx * 0.45))];
    for (const x of lamps) { R(x - 1, 12, 3, sky - 12, '#0a1226'); R(x, 12, 1, sky - 12, '#4a5f98'); R(x - 10, 1, 21, 13, '#0a1226'); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { R(x - 9 + i * 5, 2 + j * 6, 4, 5, '#ffe9a0'); R(x - 9 + i * 5, 2 + j * 6, 3, 3, '#ffffff'); } }
    // people on deck, kept clear of the middle so the water stays open
    const folk = [], tops = ['#ffd23f', '#e8433f', '#ffffff', '#1fa39a', '#8d6bd1'], gap = Math.max(17, Math.round(w / 21)); let i = 0;
    for (let x = 14; x < w - 8; x += gap, i++) { if ([3, 4, 8, 9].includes(i % 10)) continue; const off = i % 10 === 6; folk.push({ x, off, flip: x > w / 2, k: i, o: { skin: (i * 5) % 6, hair: (i * 7) % 6, top: off ? '#ffffff' : tops[i % 5 === 2 ? 3 : i % 5], legs: off ? '#14213d' : '#2b3558', long: i % 3 === 1, clip: off, cap: off ? undefined : i % 4 === 0 ? 0xffd23f : undefined } }); }
    const tick = makeCanvas(textW(TICKER) + 4, 7); text(tick.getContext('2d'), TICKER, 0, 1, '#ffb52e');
    return (c, t) => {
      const beat = Math.floor(t * 2); c.drawImage(strips[2 + beat % 2], 0, top); c.globalAlpha = 0.3; c.fillStyle = '#0d1730'; c.fillRect(0, top + 6, w, sky - top - 6); c.globalAlpha = 1;
      c.drawImage(front, 0, 0);
      const tw = bw - 8, W = tick.width, o = Math.floor(t * 22) % W; for (let x = -o; x < tw; x += W) { const a = Math.max(0, -x), z = Math.min(W - a, tw - Math.max(0, x)); if (z > 0) c.drawImage(tick, a, 0, z, 7, bx + 4 + Math.max(0, x), by + bh - tk, z, 7); }
      for (const p of folk) { const m = (beat + p.k * 3) % 8, pose = p.off ? (m < 4 ? 0 : 1) : m < 3 ? 2 : m < 5 ? 3 : m % 2; c.fillStyle = '#cdb27a'; c.fillRect(p.x - 5, sky + 8, 11, 1); c.drawImage(person(p.o, pose, p.flip), p.x - 12, sky + 7 - 28 - (pose === 2 && m === 1 ? 1 : 0)); }
    };
  }

  // Outdoor evening pool scene used by title() and pool()
  const sceneCache = new Map();
  function scene(c, w, h, t, o) {
    const deck = o.venue ? 12 : 10; let sky = o.plain ? 0 : Math.round(h * (o.venue ? 0.43 : 0.36)), py = sky + deck, ph = h - py, LH = clamp(Math.round(ph / Math.max(3, Math.round(ph / (o.venue ? 24 : 30)))), 16, 40), n = Math.ceil(ph / LH);
    // on the title every lane is whole and the same height: the deck line moves to suit, and a last rope closes the bottom edge
    if (o.venue) { n = Math.max(3, Math.round(ph / LH)); LH = Math.round((ph - 2) / n); ph = n * LH + 2; py = h - ph; sky = py - deck; }
    const key = [w, h, o.c1, o.plain, o.venue].join(); let S = sceneCache.get(key);
    if (!S) {
      if (sceneCache.size > 5) sceneCache.clear();
      const bg = makeCanvas(w, Math.max(1, py)), b = bg.getContext('2d'), R = (x, y, a, z, col) => { b.fillStyle = col; b.fillRect(Math.round(x), Math.round(y), Math.round(a), Math.round(z)); };
      if (sky) {
        const bands = ['#0d1730', '#12255a', '#1d3f86', '#2f64b0', '#5a8fcb', '#f0a873', '#ffcf7a']; const bh = sky / bands.length;
        bands.forEach((q, i) => { R(0, i * bh, w, bh + 1, q); if (i) for (let x = 0; x < w; x += 4) { R(x + (i % 2) * 2, i * bh - 2, 2, 2, q); } });
        const r = LC.rng(12); for (let i = 0; i < w / 6; i++) R(r() * w, r() * sky * 0.42, 1, 1, r() < 0.3 ? '#ffd23f' : '#c9e4ff');
        // hills and stands
        for (let x = 0; x < w; x++) { const z = Math.round(sky * 0.13 + sin(x * 0.045) * sky * 0.045 + sin(x * 0.11 + 2) * 2); R(x, sky - z - 6, 1, z + 6, '#2b3a6e'); }
        for (let x = 0; x < w; x++) { const z = Math.round(6 + sin(x * 0.09 + 1) * 3 + sin(x * 0.31) * 1.5); R(x, sky - z, 1, z, '#1b2a55'); }
        if (!o.venue) for (const fx of [0.12, 0.88]) { const x = Math.round(w * fx); R(x, sky * 0.42, 2, sky * 0.6, '#0d1730'); R(x - 7, sky * 0.42 - 7, 16, 8, '#0d1730'); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) R(x - 5 + i * 5, sky * 0.42 - 6 + j * 3, 3, 2, '#fff6c8'); }
      }
      R(0, sky, w, deck, '#e9d3a3'); R(0, sky, w, 1, '#fff0cf'); for (let x = 0; x < w; x += 9) R(x, sky + 1, 1, deck - 4, '#d6bb84'); R(0, py - 4, w, 2, '#f2fbff'); R(0, py - 2, w, 2, '#0b3a6e');
      const frames = []; for (let f = 0; f < (o.plain ? 1 : TN); f++) frames.push(waterFrame(w, ph, f, (x, y) => { const q = ((y - Math.round(LH / 2)) % LH + LH) % LH; return q < Math.max(2, LH / 9) ? 0x1360a6 : -1; }, 0));
      const rope = makeCanvas(w + 12, 3), rc = rope.getContext('2d'); for (let x = 0; x < w + 12; x++) { const kx = x % 12, col = kx < 6 ? (o.c1 || '#e8433f') : '#f2fbff'; rc.fillStyle = kx % 6 === 5 ? mix(col, '#14213d', 0.35) : col; rc.fillRect(x, 0, 1, 2); rc.fillStyle = '#1674b6'; rc.fillRect(x, 2, 1, 1); }
      S = { bg, frames, rope, v: o.venue ? venue(w, h, sky, deck) : null }; sceneCache.set(key, S);
    }
    c.imageSmoothingEnabled = false; c.drawImage(S.bg, 0, 0); if (S.v) S.v(c, t); c.drawImage(S.frames[Math.floor(t * 7) % S.frames.length], 0, py);
    const teams = [['#e8433f', '#ffffff'], [o.c1 || '#ffd23f', o.c2 || '#14213d'], ['#3fae5a', '#ffd23f'], ['#8d6bd1', '#ffffff'], ['#f08a3c', '#14213d'], ['#14213d', '#6fd3f5']], strokes = ['fly', 'free', 'back', 'breast'], z = LH >= 32 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const y = py + i * LH; if (i) c.drawImage(S.rope, -(i % 2) * 6, y - 1 + (!o.venue && sin(t * 2 + i) > 0.4 ? 1 : 0));
      const st = strokes[i % 4], K = look({ c1: teams[i % 6][0], c2: teams[i % 6][1], skin: [1, 4, 0, 3, 2, 5][i % 6], hair: i % 6, sex: i % 2 ? 'F' : 'M' });
      const sp = [27, 31, 24, 19][i % 4], span = w + 90, x = o.plain ? w * [0.34, 0.68, 0.5, 0.25][i % 4] : ((t * sp + i * 83 + 60) % span) - 45, ph2 = frac(t * [0.85, 0.8, 0.75, 0.72][i % 4] + i * 0.3), cy = y + Math.round(LH / 2);
      // wake
      for (let q = 0; q < 12; q++) { const a = q * 5 + (t * 30 + q * 3) % 5, wx = x - (13 + a) * 1, s = sin(q * 7.1 + t * 9) * (1.5 + q * 0.28); c.fillStyle = q < 4 ? '#f2fbff' : q < 8 ? '#b9e9fa' : '#6fd3f5'; c.fillRect(Math.round(wx), Math.round(cy + 1 + s), q < 5 ? 3 : 2, 1); }
      const im = sprite(K, st, Math.floor(ph2 * 16), 16, false, { breath: Math.floor(t * 0.8 + i) % 2 === 0 });
      c.drawImage(im, Math.round(x - AX), Math.round(cy - AY));
      for (let q = 0; q < 7; q++) { const u = frac(t * 3 + q / 7), dir = q % 2 ? 1 : -1; c.fillStyle = '#f2fbff'; c.fillRect(Math.round(x - 15 - u * 6), Math.round(cy - sin(u * PI) * 5 + dir), 1 + (q % 2), 1); }
    }
    if (o.venue) c.drawImage(S.rope, -(n % 2) * 6, py + n * LH - 1);
    void z;
  }
  // Animated title backdrop. Keeps the canvas crisp at any size; the top third is quiet sky for the logo.
  function title(canvas) {
    let raf = 0, alive = true, last = 0, t = 2; const low = makeCanvas(1, 1), lc = low.getContext('2d'), rm = g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = now => {
      if (!alive) return; raf = requestAnimationFrame(frame); if (document.hidden) { last = now; return; }
      if (now - last < 30) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; t += rm ? dt * 0.35 : dt;
      const cw = canvas.clientWidth || canvas.width, ch = canvas.clientHeight || canvas.height, dpr = Math.min(4, g.devicePixelRatio || 1), W = Math.round(cw * dpr), H = Math.round(ch * dpr);
      if (!W || !H) return; const k = Math.max(1, Math.round(Math.min(W / 150, H / 170))); const w = Math.ceil(W / k), h = Math.ceil(H / k);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } if (low.width !== w || low.height !== h) { low.width = w; low.height = h; }
      scene(lc, w, h, t, { venue: true }); const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(low, 0, 0, w * k, h * k);
    };
    raf = requestAnimationFrame(frame);
    return { stop() { alive = false; cancelAnimationFrame(raf); } };
  }

  LC.Art = { PAL, SKIN, HAIR, portrait, pool, title, icon, iconURL, text, textW, sprite, look, person, waterFrame, crowdStrips, ropePixel, mix, lum, makeCanvas, TN, AX, AY, SW, SH, clearCache() { spriteCache.clear(); personCache.clear(); sceneCache.clear(); } };

  // ==================== audio ====================
  LC.Audio = (function () {
    let ac = null, master = null, noise = null, crowdG = null, crowdLvl = 0, on = true;
    const ensure = () => {
      if (ac) return ac; const AC = g.AudioContext || g.webkitAudioContext; if (!AC) return null;
      try { ac = new AC(); } catch (e) { return null; }
      master = ac.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = noise; src.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 850; f.Q.value = 0.6;
      const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.7; lg.gain.value = 180; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      crowdG = ac.createGain(); crowdG.gain.value = 0; src.connect(f); f.connect(crowdG); crowdG.connect(master); src.start(); return ac;
    };
    const tone = (f, t0, dur, type, vol, f2) => { const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + t0; o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(vol, t + 0.006); a.gain.setValueAtTime(vol, t + dur * 0.6); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(a); a.connect(master); o.start(t); o.stop(t + dur + 0.02); };
    const hiss = (t0, dur, vol, f0, f1, type) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(), t = ac.currentTime + t0; s.buffer = noise; f.type = type || 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(vol, t + 0.02); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(a); a.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.02); };
    const FX = {
      stroke() { hiss(0, 0.13, 0.13, 1500, 500); }, stroke2() { hiss(0, 0.14, 0.15, 2100, 700); tone(392, 0, 0.05, 'triangle', 0.1); },
      beep() { tone(990, 0, 0.42, 'square', 0.3); }, tap() { tone(520, 0, 0.05, 'square', 0.14); }, perfect() { tone(784, 0, 0.07, 'square', 0.18); tone(1175, 0.06, 0.07, 'square', 0.18); tone(1568, 0.12, 0.14, 'square', 0.18); },
      splash() { hiss(0, 0.5, 0.5, 3200, 300); }, turn() { hiss(0, 0.26, 0.28, 900, 260); tone(150, 0.02, 0.09, 'triangle', 0.3, 70); }, cheer() { hiss(0, 1.8, 0.38, 700, 1500, 'bandpass'); hiss(0.1, 1.4, 0.2, 1600, 2600, 'bandpass'); },
      whistle() { for (const t of [0, 0.16, 0.32]) { tone(2350, t, 0.11, 'square', 0.07); tone(2420, t, 0.11, 'square', 0.07); } }, coin() { tone(988, 0, 0.07, 'square', 0.17); tone(1319, 0.07, 0.22, 'square', 0.17); },
      bad() { tone(220, 0, 0.12, 'square', 0.18, 150); tone(150, 0.12, 0.2, 'square', 0.18, 90); }, win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { tone(f, i * 0.11, i === 5 ? 0.4 : 0.1, 'square', 0.17); tone(f / 2, i * 0.11, i === 5 ? 0.4 : 0.1, 'triangle', 0.22); }); }
    };
    const api = {
      unlock() { if (on && ensure() && ac.state === 'suspended') ac.resume().catch(() => {}); },
      play(n) { if (!on || !ac || ac.state !== 'running' || !FX[n]) return; try { FX[n](); } catch (e) { /* sound is optional */ } },
      crowd(l) { crowdLvl = clamp(+l || 0, 0, 1); if (crowdG) crowdG.gain.setTargetAtTime(crowdLvl * crowdLvl * 0.34 + crowdLvl * 0.05, ac.currentTime, 0.25); }
    };
    Object.defineProperty(api, 'enabled', { enumerable: true, get: () => on, set(v) { on = !!v; if (master) master.gain.setTargetAtTime(on ? 0.5 : 0, ac.currentTime, 0.02); } });
    return api;
  })();
})(typeof window !== 'undefined' ? window : globalThis);
