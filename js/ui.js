// LC.UI: everything outside the race. Title, save slots, new game, both homes and every screen behind them, saves and backup.
// Each screen is a function in SCREENS returning {title, sub, right, back, team, body, foot, flush, line, after}.
// Buttons carry data-a="action" and are handled in ACTIONS. After an action that changes the career, call changed() (save + redraw).
(function (g) {
  const LC = g.LC = g.LC || {}, C = LC.Core, K = LC.Career, Art = LC.Art;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const full = s => s.name || `${s.first} ${s.last}`;
  const ord = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
  const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || w + 's'}`;
  const Cap = s => String(s)[0].toUpperCase() + String(s).slice(1);
  const calm = g.matchMedia ? g.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  // ==================== landscape frame ====================
  // The game is laid out for about 740x350 and scaled up on bigger screens. Upright touch screens get it turned sideways,
  // upright windows with a mouse get a landscape box. #race undoes the scale so the race view sees real pixels.
  let typing = false;
  function fitScreen() {
    const r = document.documentElement, w = g.innerWidth, h = g.innerHeight; if (!w || !h) return;
    const tall = h > w, touch = !!(g.matchMedia && g.matchMedia('(pointer: coarse)').matches), rot = tall && !typing && (touch || w < 500);
    const p = getComputedStyle($('probe')), pad = k => parseFloat(p['padding' + k]) || 0, X = pad('Left') + pad('Right'), Y = pad('Top') + pad('Bottom');
    let W = rot ? h : w, H = rot ? w : h, y = 0;
    if (tall && !rot && !typing) { H = Math.round(Math.max(w * 0.6, Math.min(h, 340))); y = Math.round((h - H) / 2); }
    const s = typing && tall ? 1 : clamp(Math.min((W - (rot ? Y : X)) / 740, (H - (rot ? pad('Left') : pad('Bottom'))) / 356), 1, 2.4);
    r.classList.toggle('rot', rot);
    for (const [k, v] of [['--gw', W / s + 'px'], ['--gh', H / s + 'px'], ['--gx', '0px'], ['--gy', y + 'px'], ['--gs', s]]) r.style.setProperty(k, v);
  }
  fitScreen();

  // Browsers do not reliably turn a swipe along with a turned page, so while turned the game scrolls its own lists.
  let drag = null, glide = 0;
  const scroller = e => { for (; e && e !== document.body; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e; return null; };
  document.addEventListener('touchstart', e => {
    cancelAnimationFrame(glide); drag = null;
    if (e.touches.length !== 1 || !document.documentElement.classList.contains('rot')) return;
    const box = scroller(e.target); if (box) drag = { box, x0: e.touches[0].clientX, x: e.touches[0].clientX, t: e.timeStamp, v: 0, on: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!drag) return; const x = e.touches[0].clientX, dt = Math.max(1, e.timeStamp - drag.t);
    if (!drag.on && Math.abs(x - drag.x0) < 8) return;
    if (e.cancelable) e.preventDefault();
    drag.on = true; drag.box.scrollTop += x - drag.x; drag.v = drag.v * 0.6 + (x - drag.x) / dt * 0.4; drag.x = x; drag.t = e.timeStamp;
  }, { passive: false });
  document.addEventListener('touchend', e => {
    const d = drag; drag = null; if (!d || !d.on) return; if (e.cancelable) e.preventDefault(); if (e.timeStamp - d.t > 80 || calm.matches) return;
    let v = d.v * 16, y = d.box.scrollTop; const step = () => { y += v; v *= 0.95; d.box.scrollTop = y; if (Math.abs(v) > 0.3 && d.box.isConnected) glide = requestAnimationFrame(step); }; step();
  }, { passive: false });
  document.addEventListener('touchcancel', () => { drag = null; });

  // ==================== state and saving ====================
  const KEY = 'lane4.slots.v2', OLD = 'lane4.save.v1';
  const DEF = { sound: true, autoSlow: true };
  let DB = { slots: [null, null, null, null, null], settings: { ...DEF } };
  let cur = -1, S = null, mode = null;   // the open slot, its career, 'swim' | 'coach'
  let route = { name: 'title', args: {} }, trail = [], race = null, titleScene = null, busy = false, liveTip = null;

  function tidy(o) { // anything read from outside goes through here
    const d = { slots: [null, null, null, null, null], settings: { ...DEF } };
    if (!o || typeof o !== 'object') return null;
    if (!Array.isArray(o.slots)) return null;
    for (let i = 0; i < 5; i++) { const s = o.slots[i]; if (s && s.S && typeof s.S === 'object' && (s.mode === 'swim' || s.mode === 'coach')) { try { const m = (s.mode === 'swim' ? K : C).migrate(s.S); if (m && (s.mode === 'swim' ? m.me && m.me.first : m.coach && m.coach.name && m.team)) d.slots[i] = { ...s, S: m, name: String(s.name || (s.mode === 'swim' ? m.me.first : m.coach.name)), savedAt: +s.savedAt || Date.now() }; } catch (e) { /* not a career */ } } }
    if (o.settings && typeof o.settings === 'object') d.settings = { ...d.settings, ...o.settings };
    return d;
  }
  const readJSON = s => { try { return JSON.parse(s); } catch (e) { return null; } };
  const readKey = k => { try { return readJSON(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const Save = {
    ref: null, ready: false, cloud: null, timer: 0, writing: false, dirty: false, localAt: 0, failed: 0, full: false,
    now() { // call after every action
      if (cur >= 0 && S) DB.slots[cur] = { mode, name: mode === 'swim' ? full(S.me) : S.coach.name, difficulty: S.difficulty || 'normal', savedAt: Date.now(), S };
      this.localAt = Date.now(); if (!this.local() && !this.ready && !this.warned) { this.warned = true; setTimeout(() => toast('This phone is not letting the game save. Use Menu, Back up saves.', true), 600); } this.dirty = true; this.queue();
    },
    local() { try { localStorage.setItem(KEY, JSON.stringify({ ...DB, savedAt: this.localAt })); return true; } catch (e) { return false; } },
    queue() { if (!this.ready || this.timer) return; this.timer = setTimeout(() => { this.timer = 0; this.flush(); }, 3000); },
    async flush() {
      if (!this.ready || this.writing || !this.dirty) return;
      this.dirty = false; this.writing = true;
      try { await this.ref.set({ json: JSON.stringify(DB), savedAt: this.localAt }); this.failed = 0; } catch (e) { this.dirty = true; this.failed++; }
      this.writing = false; if (this.dirty && this.failed < 5) this.queue();
    },
    async connect() { // read the cloud copy first; writing is only switched on after a good read
      try {
        const db = await g.claude?.use?.('db'), user = await g.claude?.use?.('user'); if (!db || !user) return;
        const id = await user.id(); if (!id) return;
        this.ref = db.doc(`data/users/${id}/slots`);
        const snap = await this.ref.get();
        if (snap.exists) { const d = snap.data(); if (d && typeof d.savedAt === 'number') this.cloud = { json: String(d.json || ''), savedAt: d.savedAt }; }
        else { const old = await db.doc(`data/users/${id}/save`).get(); if (old.exists && !DB.slots[0]) importOld(old.data()); }
        this.ready = true;
        if (this.cloud && this.cloud.savedAt > this.localAt) newer(this.cloud); else if (this.localAt) { this.dirty = true; this.queue(); }
        if (route.name === 'title' || route.name === 'slots') draw(false);
      } catch (e) { /* the game works without the cloud */ }
    }
  };
  function importOld(o) { // the coach-only version kept one career
    if (!o || !o.json) return; const s = readJSON(o.json); if (!s) return;
    try { const c = C.migrate(s); if (!c || !c.coach) return; const set = c.settings || {}; DB.slots[0] = { mode: 'coach', name: c.coach.name, difficulty: c.difficulty || 'normal', savedAt: o.savedAt || Date.now(), S: c }; if (set.sound === false) DB.settings.sound = false; Save.localAt = o.savedAt || Date.now(); Save.local(); Save.dirty = true; } catch (e) { /* not a career */ }
  }
  function useCloud(c) { const d = tidy(readJSON(c.json)); if (!d) return; DB = d; Save.localAt = c.savedAt; Save.local(); cur = -1; S = null; mode = null; applySound(); }
  function newer(c) {
    if (!tidy(readJSON(c.json))) return;
    if (cur < 0 && !race && $('pop').hidden && (route.name === 'title' || route.name === 'slots')) { useCloud(c); draw(false); return; }
    pop(`<h2 class="px l">Newer saves found</h2><p>These saves were played later on another device. Which ones do you want?</p><div class="acts">${btn('keeplocal', 'Keep these')}${btn('usecloud', 'Use newer')}</div>`, { stay: true });
  }
  function openSlot(i) {
    const d = DB.slots[i]; if (!d) return false;
    try { const s = (d.mode === 'swim' ? K : C).migrate(d.S); if (!s) throw 0; s.ui = s.ui || {}; s.ui.tips = s.ui.tips || {}; S = d.S = s; cur = i; mode = d.mode; return true; }
    catch (e) { S = null; cur = -1; mode = null; toast('This save could not be opened.', true); return false; }
  }
  const applySound = () => { try { LC.Audio.enabled = DB.settings.sound; } catch (e) { /* no sound */ } };
  const snd = n => { try { LC.Audio.play(n); } catch (e) { /* no sound */ } };

  // ---------- backup code: gzip + base64 where the browser can ----------
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pipe = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
  async function makeCode() {
    const u = new TextEncoder().encode(JSON.stringify(DB));
    try { return 'L4Z' + b64(await pipe(u, new CompressionStream('gzip'))); } catch (e) { return 'L4J' + b64(u); }
  }
  async function readCode(t) {
    t = String(t).replace(/\s+/g, ''); const u = un64(t.slice(3));
    const raw = t.startsWith('L4Z') ? await pipe(u, new DecompressionStream('gzip')) : t.startsWith('L4J') ? u : null;
    return raw && tidy(JSON.parse(new TextDecoder().decode(raw)));
  }

  // ==================== small building blocks ====================
  let paints = []; // canvases waiting to be drawn after innerHTML
  const cv = (w, h, cls, fn, live) => { paints.push([fn, live]); return `<canvas class="${cls}" width="${w}" height="${h}" data-p="${paints.length - 1}" aria-hidden="true"></canvas>`; };
  const face = (sw, team, cls = '') => cv(32, 32, 'face ' + cls, c => Art.portrait(c, sw, team));
  const icon = (n, cls = '') => `<img class="ico ${cls}" src="${Art.iconURL(n, 3)}" alt="">`;
  const lum = c => Art.lum(c || '#1e9be0'), onCol = c => lum(c) > 0.55 ? '#14213d' : '#ffffff';
  const pennant = (t, cls = '') => `<span class="pen ${cls}" style="--a:${esc(t.c1)};--b:${esc(t.c2)};--t:${onCol(t.c1)}">${esc(t.short)}</span>`;
  const btn = (a, label, cls = '', data = '', off) => `<button class="btn ${cls}" data-a="${a}" ${data} ${off ? 'disabled' : ''}>${label}</button>`;
  const go = (a, label, data = '', off) => btn(a, label, 'go', data, off);
  const stars = n => `<span class="stars" role="img" aria-label="${n} of 5 stars">${[1, 2, 3, 4, 5].map(i => `<i class="${n >= i ? 'f' : n >= i - 0.5 ? 'h' : ''}"></i>`).join('')}</span>`;
  const heat = v => v >= 60 ? 'var(--green)' : v >= 35 ? 'var(--yellow)' : 'var(--red)';
  const bar = (v, col) => `<span class="bar" style="--v:${clamp(v / 100, 0.01, 1).toFixed(3)};--col:${col || 'var(--light)'}"></span>`;
  const stat = (label, v, col, word) => `<div class="stat"><span class="dim">${label}</span>${bar(v, col)}<b class="num">${word ?? Math.round(v)}</b></div>`;
  const tag = (t, cls = '') => `<span class="tag ${cls}">${esc(t)}</span>`;
  const tone = c => c.tone === 'good' ? 'good' : c.tone === 'bad' ? 'bad' : 'dim';
  const ev = id => LC.EVENTS[id];
  const SEX = { F: 'Women', M: 'Men', X: 'Mixed' };
  const evFull = id => `${SEX[ev(id).sex]}, ${ev(id).short}`;
  const seg = (a, L, on, cls = '') => `<div class="seg ${cls}">${L.map(([k, l, off]) => `<button data-a="${a}" data-v="${k}" aria-pressed="${String(k) === String(on)}" ${off ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
  const set = (l, inner) => `<div class="set"><span class="dim">${l}</span>${inner}</div>`;
  const cc = n => `<span class="fx num" style="display:inline-flex;gap:5px">${icon('coin', 's')}${n}</span>`;
  const medalIcon = p => p === 1 ? 'medal gold' : p === 2 ? 'medal silver' : 'medal bronze';
  const lab = t => `<span class="dim">${t}</span>`;
  const byId = id => S.roster.find(s => s.id === id);
  const unread = () => S.inbox.filter(m => !m.done).length;

  // a swimmer standing on a starting block; 40x52 art pixels
  function onBlock(c, o, f) {
    const x = c.getContext('2d'), R = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(a, b, w, h); }, t = o.team ? { c1: lift(o.team.c1), c2: lift(o.team.c2) } : { c1: '#1b2c57', c2: '#2a3d70' };
    x.clearRect(0, 0, 40, 52); R(3, 50, 34, 2, '#2a3d70'); R(9, 32, 22, 18, t.c1); R(9, 48, 22, 2, Art.mix(t.c1, '#0d1730', 0.35)); R(5, 29, 30, 4, t.c2); R(5, 32, 30, 1, Art.mix(t.c2, '#0d1730', 0.4));
    const n = String(o.num); Art.text(x, n, 20 - Math.floor(Art.textW(n, 2) / 2), 36, o.sw || o.bright ? onCol(t.c1) : '#7d93c4', 2);
    if (o.sw) x.drawImage(Art.person(dress(o.sw, t, o.coach), o.pose ?? idle(f, o.num)), 8, 1);
  }
  const idle = (f, k) => { const b = (f + (k | 0) * 5) % 18; return b === 15 || b === 16 ? 2 : b % 6 < 3 ? 0 : 1; };
  const dress = (s, t, coach) => ({ skin: s.skin | 0, hair: s.hair | 0, long: s.sex === 'F' ? 1 : 0, top: coach ? '#ffffff' : t.c1, accent: t.c2, legs: '#4d639c', ...(coach ? { cap: t.c1, clip: 1 } : {}) });
  const lift = c => lum(c) < 0.2 ? Art.mix(c, '#7fa0e8', 0.4) : c; // very dark team colors would vanish on the navy screen
  const COACH = { skin: 2, hair: 1, sex: 'M' };
  // poolside after a meet: you between your rivals, water behind
  function deckScene(c, f, yay) {
    const W = c.width, H = c.height, x = c.getContext('2d'), R = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(a, b, w, h); }, t = { c1: lift(S.team.c1), c2: S.team.c2 };
    R(0, 0, W, H - 9, '#1e9be0'); for (let i = 0; i < W; i += 11) R((i + (f >> 1)) % W, 4 + (i * 7) % (H - 20), 5, 1, '#5cc6f3'); for (let y = 6; y < H - 14; y += 11) for (let i = 0; i < W; i += 6) R(i, y, 4, 1, (i / 6 | 0) % 2 ? '#f2fbff' : '#e8433f');
    R(0, H - 9, W, 9, '#e3cf9f'); R(0, H - 9, W, 1, '#f6e8c0'); const L = [S.rivals[0], S.rivals[1], S.me, S.rivals[2], S.rivals[3]].filter(Boolean), g = Math.min(34, W / (L.length + 1));
    L.forEach((p, i) => { const me = p === S.me, tt = me ? t : { c1: lift((p.team || S.team).c1), c2: (p.team || S.team).c2 }; x.drawImage(Art.person(dress(p, tt), me && yay ? (f % 3 ? 2 : 0) : idle(f, i * 4 + 2), i > 2), Math.round(W / 2 + (i - (L.length - 1) / 2) * g - 12), H - 33); });
  }
  // the whole team standing on the line above the menu
  function crewLine(c, f, yay) {
    const W = c.width, x = c.getContext('2d'), t = { c1: lift(S.team.c1), c2: S.team.c2 }, L = S.roster.slice().sort((a, b) => b.star - a.star).slice(0, 14), gap = Math.min(28, (W - 30) / (L.length + 1)), x0 = Math.round((W - gap * (L.length + 1)) / 2); x.clearRect(0, 0, W, c.height);
    L.forEach((s, i) => { const hurt = s.injured || s.fatigue > 70; x.drawImage(Art.person(dress(s, t), yay ? ((f + i) % 3 ? 2 : 0) : hurt ? 0 : idle(f, i * 3 + 1), i % 2 === 1), Math.round(x0 + gap * (i + 1)), 5); });
    x.drawImage(Art.person(dress(COACH, t, 1), f % 8 < 4 ? 0 : 1), x0, 5);
  }

  // A tip shows once, on the first screen that asks for it
  function tip(k, text) {
    S.ui.tips = S.ui.tips || {};
    if (S.ui.tips[k] ? liveTip !== k : liveTip) return '';
    S.ui.tips[k] = 1; liveTip = k;
    return `<div class="tip"><span class="gr">${text}</span><button data-a="tipok">OK</button></div>`;
  }

  // ==================== drawing a screen ====================
  let live = [], frame = 0;
  setInterval(() => { if (document.hidden || race || !live.length || calm.matches) return; frame++; for (const [c, fn] of live) if (c.isConnected) fn(c, frame); }, 260);
  function paint() {
    for (const c of document.querySelectorAll('canvas[data-p]')) {
      const p = paints[+c.dataset.p]; c.removeAttribute('data-p'); if (!p) continue;
      try { p[0](c, frame); if (p[1]) live.push([c, p[0]]); } catch (e) { /* a missing picture is not worth stopping for */ }
    }
    paints = [];
  }
  function fitText() { // long names get a smaller size instead of being cut off
    for (const e of document.querySelectorAll('[data-fit]')) { let z = parseFloat(getComputedStyle(e).fontSize); const lo = Math.max(10, z * 0.4); while (e.scrollWidth > e.clientWidth && z > lo) e.style.fontSize = (z -= 1) + 'px'; }
  }
  function draw(fresh) {
    const isTitle = route.name === 'title'; if (fresh) { document.querySelector('.confetti')?.remove(); if (Date.now() - toastAt > 200) $('toast').replaceChildren(); }
    live = live.filter(l => l[0].isConnected && $('pop').contains(l[0]));
    $('title').hidden = !isTitle; $('app').hidden = isTitle;
    if (isTitle) { drawTitle(); return; }
    if (titleScene) { titleScene.stop(); titleScene = null; $('title').innerHTML = ''; }
    const v = (SCREENS[route.name] || SCREENS.home)(route.args), body = $('body'), at = body.scrollTop, act = document.activeElement, key = act && act.dataset && act.dataset.a ? act.dataset.a + '|' + (act.dataset.id ?? '') + '|' + (act.dataset.v ?? '') : '';
    const t = v.team || (S && S.team) || { c1: '#1e9be0', c2: '#ffd23f' }, rs = document.documentElement.style;
    rs.setProperty('--c1', t.c1); rs.setProperty('--c2', t.c2); rs.setProperty('--ct', onCol(t.c1));
    $('app').className = fresh ? 'new' : '';
    $('head').innerHTML = `${v.back ? '<button class="ib back" data-a="back" aria-label="Back"></button>' : ''}<h1>${v.title}</h1>${v.sub ? `<span class="sub">${v.sub}</span>` : ''}<div class="hr">${v.right || ''}${v.back || !S ? '' : '<button class="ib gear" data-a="open" data-id="menu" aria-label="Menu"></button>'}</div>`;
    body.className = v.flush ? 'flush' : ''; body.innerHTML = v.body; $('foot').innerHTML = v.foot || ''; $('foot').className = v.line ? 'line' : '';
    body.scrollTop = fresh ? 0 : at; paint(); fitText(); v.after?.();
    if (!fresh && key) for (const b of document.querySelectorAll('#app [data-a]')) if (b.dataset.a + '|' + (b.dataset.id ?? '') + '|' + (b.dataset.v ?? '') === key) { b.focus({ preventScroll: true }); break; }
  }
  function open(name, args = {}, push = true) { if (push) trail.push({ ...route, top: $('body').scrollTop }); route = { name, args }; liveTip = null; closePop(); draw(true); }
  function root(name, args) { trail = []; open(name, args, false); }
  function back() {
    const r = trail.pop(); if (!r) { S ? root(homeFor()) : root('title'); return; }
    route = { name: r.name, args: r.args }; liveTip = null; draw(true); $('body').scrollTop = r.top || 0;
  }
  function changed() { Save.now(); draw(false); }
  function homeFor() { return S.phase === 'meet' ? 'race' : S.phase === 'offseason' ? 'season' : S.phase === 'offers' ? 'offers' : S.phase === 'over' ? 'career' : 'home'; }

  let popBack = null, onYes = null;
  function pop(html, opts = {}) {
    if ($('pop').hidden) popBack = document.activeElement;
    $('pop').innerHTML = `<div class="sheet ${opts.top ? 'top' : ''}" role="dialog" aria-modal="true" ${opts.wide ? `style="max-width:${opts.wide}px"` : ''}>${html}</div>`; $('pop').hidden = false; $('pop').dataset.stay = opts.stay ? 1 : ''; $('pop').scrollTop = 0;
    paint(); fitText(); $('app').inert = true; const i = $('pop').querySelector('input,textarea:not([readonly])'); if (i) i.focus(); else $('pop').querySelector('.btn.go,.btn')?.focus({ preventScroll: true });
  }
  function closePop() { if ($('pop').hidden) return; document.activeElement?.blur?.(); $('pop').hidden = true; $('pop').innerHTML = ''; $('app').inert = false; if (popBack?.isConnected) popBack.focus({ preventScroll: true }); popBack = null; }
  let toastAt = 0;
  function toast(text, no) { toastAt = Date.now(); const d = document.createElement('div'); d.textContent = text; if (no) { d.className = 'no'; snd('bad'); } $('toast').replaceChildren(d); setTimeout(() => d.remove(), Math.max(2200, Math.min(4200, text.length * 60))); }
  function ask(head, text, yes, fn) { onYes = fn; pop(`<h2 class="px l">${head}</h2><p>${text}</p><div class="acts">${btn('close', 'Go back')}${btn('yes', yes, 'red')}</div>`); }

  const NAME = LC.TITLE || ['Pixel', 'Swim'];
  function drawTitle() {
    const el = $('title');
    const last = DB.slots.map((d, i) => [d, i]).filter(x => x[0]).sort((x, y) => (y[0].savedAt || 0) - (x[0].savedAt || 0))[0];
    const key = (a, label, small, ic, cls = '', attr = '') => `<button class="tkey ${cls}" data-a="${a}" ${attr}>${ic ? icon(ic) : ''}<span><b>${label}</b>${small ? `<small>${small}</small>` : ''}</span></button>`;
    el.innerHTML = `<canvas aria-hidden="true"></canvas><h1 class="logo" aria-label="${NAME.join(' ')}"><span aria-hidden="true">${NAME[0]}</span><b aria-hidden="true">${NAME[1]}</b></h1>
      <div class="keys">${key('open', 'Practice', '', 'stopwatch', '', 'data-id="practice"')}${last ? key('continue', 'Continue', `${esc(last[0].name)}, season ${last[0].S.season | 0}`, '', 'main', `data-v="${last[1]}"`) + key('slots', 'My games', '', 'trophy') : key('slots', 'Play', '', '', 'main') + key('lessons', 'How to swim', '', 'whistle')}</div>`;
    if (titleScene) titleScene.stop();
    try { titleScene = Art.title(el.querySelector('canvas')); } catch (e) { titleScene = null; }
  }

  // ==================== words about a meet ====================
  const myLevel = () => S.roster.reduce((a, s) => a + C.rating(s), 0) / Math.max(1, S.roster.length) - 2.5;
  function rivalWord(m) { const t = Math.max(...m.rivals.map(r => r.strength)) - myLevel(); return t > 4 ? ['Very strong field', 'bad'] : t > 1.5 ? ['Tough field', 'bad'] : t > -1.5 ? ['Even match', 'gold'] : ['You are the favorite', 'good']; }
  const moodWord = v => v >= 78 ? 'Buzzing' : v >= 58 ? 'Happy' : v >= 40 ? 'Okay' : 'Low';
  const energyWord = v => v >= 78 ? 'Fresh' : v >= 58 ? 'Good' : v >= 35 ? 'Tired' : 'Worn out';
  const NAV = { coach: [['team', 'Team', 'people'], ['recruit', 'Recruit', 'star'], ['build', 'Build', 'pool'], ['inbox', 'Inbox', 'whistle'], ['trophies', 'Trophies', 'trophy']], swim: [['me', 'Me', 'stopwatch'], ['rivals', 'Rivals', 'people'], ['inbox', 'Inbox', 'whistle'], ['trophies', 'Trophies', 'trophy']] };
  const nav = () => { const n = unread(); return NAV[mode].map(([id, l, ic]) => `<button class="nav" data-a="open" data-id="${id}">${icon(ic)}${l}${id === 'inbox' && n ? `<span class="dot">${n}</span>` : ''}</button>`).join(''); };
  const weeks = (n, box) => `<div class="wk" role="img" aria-label="Week ${S.week} of ${n}">${Array.from({ length: n }, (_, i) => box(i + 1)).join('')}</div>`;

  // ==================== screens ====================
  const DIFFTEXT = {
    swim: { easy: ['Softer rivals.', 'Wide timing zones. False starts just restart.'], normal: ['Fair rivals.', 'Timing matters. False starts just restart.'], hard: ['Tough rivals.', 'Tight timing. One false start and you are out.'] },
    coach: { easy: ['Softer rivals.', 'Three calls a race.'], normal: ['Fair rivals.', 'Two calls a race.'], hard: ['Tough rivals.', 'One call a race, and no energy forecast.'] }
  };
  const STROKES = [['free', 'Free'], ['back', 'Back'], ['breast', 'Breast'], ['fly', 'Fly'], ['im', 'Medley']];
  const stages = () => K.STAGES || [0, 1, 2, 3, 4, 5, 6, 7].map(K.stageName);
  const HOW = {
    coach: [['medal gold', 'Win meets', 'First gets 9 points, eighth gets 1. Relays count double.'], ['stopwatch', 'Plan races', 'Set the effort for each part. An empty tank is slow.'], ['whistle', 'Make the call', 'A late GO next to a rival is worth most. HOLD first makes it stronger.'], ['dumbbell', 'Train, then rest', 'Hard weeks build speed. Rest before the championship.'], ['people', 'Move up', 'Good seasons bring offers from bigger teams.'], ['star', 'Sign swimmers', 'Coach credits from meets pay for new names.']],
    swim: [['stopwatch', 'Hit the cuts', 'One time cut is enough to move up a level.'], ['bolt', 'Pace it', 'Hold back early in long races. Save a strong finish.'], ['dumbbell', 'Train, then rest', 'Training makes you faster but tired. Rest before big meets.'], ['heart', 'Keep it balanced', 'Good mood helps you race. Low school costs you practice.'], ['people', 'Know your rivals', 'They grow up with you, and they remember.'], ['trophy', 'The Games', 'Every fourth season. Top two at Trials make the team.']]
  };
  const swimmerLook = a => ({ id: 'me', first: a.first, last: a.last, sex: a.sex, skin: a.skin, hair: a.hair, morale: 80 });
  const CLUBC = { c1: '#1e9be0', c2: '#ffd23f' };

  const SCREENS = {
    slots(a) {
      return {
        title: 'Your games', back: true, right: DB.slots.some(Boolean) ? btn('delmode', a.del ? 'Done' : 'Delete', 'sm') : '',
        body: `<div class="slots ${a.del ? 'del' : ''}">${DB.slots.map((d, i) => {
          if (!d) return `<button class="tile slot none" data-a="slot" data-v="${i}">${cv(40, 52, '', c => onBlock(c, { num: i + 1 }))}<span class="big">New game</span></button>`;
          const s = d.S, sw = d.mode === 'swim', t = s.team || CLUBC, days = Math.floor((Date.now() - (d.savedAt || 0)) / 864e5);
          return `<button class="tile slot" data-a="slot" data-v="${i}">${cv(40, 52, '', (c, f) => onBlock(c, { num: i + 1, team: t, sw: sw ? s.me : COACH, coach: !sw }, f), true)}<span class="big" data-fit style="width:100%;white-space:nowrap;overflow:hidden">${esc(d.name)}</span><span>${esc(sw ? K.levelName(s) : t.name)}</span><span class="dim">Season ${s.season | 0}</span><span class="dim">${Cap(d.difficulty)}</span><small class="dim cut">${days < 1 ? 'Played today' : days < 2 ? 'Yesterday' : days + ' days ago'}</small></button>`;
        }).join('')}</div>`
      };
    },
    new1: () => ({
      title: 'New game', back: true,
      body: `<div class="g2" style="height:100%">
        <button class="tile pic" data-a="mode" data-v="swim" style="padding:0 0 14px">${cv(360, 150, '', c => Art.pool(c, CLUBC))}<span><b class="px l">Swimmer</b><br>Swim every race yourself</span></button>
        <button class="tile pic" data-a="mode" data-v="coach" style="padding:0 0 14px">${cv(180, 75, '', deckPic, true)}<span><b class="px l">Coach</b><br>Build a team and call the races</span></button></div>`
    }),
    new2: a => ({
      title: a.mode === 'swim' ? 'Swimmer' : 'Coach', sub: 'How hard?', back: true,
      body: `<div class="g3" style="height:100%">${['easy', 'normal', 'hard'].map((k, i) => `<button class="tile lev" data-a="diff" data-v="${k}"><span class="pips" style="width:84px">${[0, 1, 2].map(n => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</span><b class="px l">${Cap(k)}</b><span class="big">${DIFFTEXT[a.mode][k][0]}</span><span class="dim">${DIFFTEXT[a.mode][k][1]}</span></button>`).join('')}</div>`
    }),
    new3(a) {
      if (a.mode === 'coach') return {
        title: 'Pick a club', back: true,
        body: `<div class="st" style="height:100%;grid-template-rows:auto minmax(0,1fr)"><div class="fx"><span class="dim">Coach</span><button class="tile fx gr" data-a="name" style="max-width:300px"><span class="big gr cut">${esc(a.coach || 'Your name')}</span><span class="hot">Edit</span></button></div>
          <div class="g3">${C.starterTeams.map((t, k) => `<button class="tile st mid" data-a="arg" data-id="team" data-v="${k}" aria-pressed="${k === a.team}" style="gap:6px">${pennant(t).replace('style="','style="justify-self:start;')}<span class="big">${esc(t.name)}</span><small class="dim">${esc(t.blurb)}</small></button>`).join('')}</div></div>`,
        foot: go('tuto', 'Next')
      };
      const swatch = (k, l, P) => `<button class="tile fx" data-a="cycle" data-id="${k}"><i class="sw" style="background:${P[a[k]]}"></i>${l}</button>`;
      return {
        title: 'Your swimmer', back: true,
        body: `<div class="split" style="--cols:150px 1fr;gap:24px">${cv(40, 52, 'hero', (c, f) => onBlock(c, { num: 4, team: CLUBC, sw: a }, f), true)}
          <div class="st mid">${set('Name', `<button class="tile fx" data-a="name"><span class="big gr cut">${esc(a.first + ' ' + a.last)}</span><span class="hot">Edit</span></button>`)}
          ${set('Look', `<div class="g2">${seg('sex', [['F', 'Woman'], ['M', 'Man']], a.sex)}<div class="g2">${swatch('skin', 'Skin', Art.SKIN)}${swatch('hair', 'Hair', Art.HAIR)}</div></div>`)}
          ${set('Stroke', seg('argm', STROKES, a.main))}${set('Build', seg('argb', [['sprint', 'Sprinter'], ['allround', 'All-round'], ['distance', 'Distance']], a.build))}</div></div>`,
        foot: go('tuto', 'Next')
      };
    },
    new4: a => ({
      title: 'Tutorial', back: true,
      body: `<div class="st w" style="height:100%;grid-template-rows:auto minmax(0,1fr)"><h2 class="px l">Play the tutorial?</h2><div class="g2">
        <button class="tile lev" data-a="start" data-v="1"><b class="px l hot">Yes</b><span class="big">${a.mode === 'swim' ? 'Learn the dive, strokes and turns' : 'Learn to plan and call a race'}</span><span class="dim">About a minute</span></button>
        <button class="tile lev" data-a="start" data-v=""><b class="px l">No</b><span class="big">Go straight in</span><span class="dim">You can find it later in the menu</span></button></div></div>`
    }),

    home: () => mode === 'swim' ? swimHome() : coachHome(),

    menu: () => ({
      title: 'Menu', back: true,
      body: `<div class="split" style="--cols:1fr 1fr"><div class="st" style="gap:7px">${toggles()}${btn('open', 'How to play', '', 'data-id="how"')}${btn('open', 'Back up saves', '', 'data-id="backup"')}</div>
        <div class="st">${lab('Tutorials')}${btn('learn', 'Learn to swim', '', 'data-v="swim"')}${btn('learn', 'Learn fly, back and breast', '', 'data-v="strokes"')}${btn('learn', 'Learn to coach', '', 'data-v="coach"')}</div></div>`,
      foot: '<span class="dim">The game saves by itself.</span>' + go('quit', 'Save and quit')
    }),
    how: () => ({ title: 'How to play', back: true, body: `<div class="g3 how" style="height:100%;gap:14px 24px">${HOW[mode || 'swim'].map(([ic, h, t]) => `<div class="st t">${icon(ic, 'l')}<b class="big hot">${h}</b><span>${t}</span></div>`).join('')}</div>` }),
    backup: () => ({
      title: 'Back up', back: true,
      body: `<div class="split"><div class="st"><b class="big">Save code</b><p>A copy of all your games. Paste it somewhere safe.</p>${btn('makecode', 'Show my code')}</div><div class="st"><b class="big">Bring games back</b><p>Paste a code from another device. It replaces the games here.</p>${btn('pastecode', 'Paste a code')}</div></div>`
    }),
    practice() {
      const p = prac(), who = whoNow(p), pb = who.S && (p.sex = who.S.me.sex), best = bests()[bestKey(p)], D = { free: [50, 100, 200, 400, 800, 1500], im: [200, 400] }[p.st] || [50, 100, 200];
      return {
        title: 'Practice pool', back: true, team: CLUBC, right: `<button class="btn sm" data-a="prwho">Swim as: ${esc(who.name)}</button>`,
        body: `<div class="st mid" style="height:100%;gap:9px">${set('Stroke', seg('pr', STROKES.map(([k, l]) => ['st:' + k, l]), 'st:' + p.st))}${set('Meters', seg('pr', D.map(d => ['d:' + d, d]), 'd:' + p.d))}
          <div class="g2" style="gap:20px">${set('Race', seg('pr', [['sex:F', 'Women', who.S && p.sex !== 'F'], ['sex:M', 'Men', who.S && p.sex !== 'M']], 'sex:' + p.sex))}${set('Controls', seg('pr', [['df:easy', 'Easy'], ['df:normal', 'Normal'], ['df:hard', 'Hard']], 'df:' + p.df))}</div>${set('Rivals', seg('pr', Object.entries(LC.LEVELS).map(([k, l]) => ['lv:' + k, l.name]), 'lv:' + p.lv))}</div>`,
        foot: btn('lessons', 'Tutorials') + (best ? btn('ghost', `Ghost ${DB.settings.ghost === false ? 'off' : 'on'}`) + `<span class="num" style="line-height:1.05"><small class="dim">Best</small><br><b>${LC.fmt(best.t)}</b></span>` : '') + '<span class="gr"></span>' + go('practice', 'Swim')
      };
    },

    // ---------- both modes ----------
    inbox(a) {
      const L = S.inbox, m = L.find(x => x.id === a.id) || L.find(x => !x.done);
      if (!m) return { title: 'Inbox', back: true, body: L.length ? `<div class="rows">${L.map(x => `<button data-a="open" data-id="inbox" data-v="${x.id}"><span class="gr cut">${esc(x.title)}</span><span class="dim">${esc(x.from)}</span></button>`).join('')}</div>` : `<div class="st c mid" style="height:100%;justify-items:center">${icon('whistle', 'xl')}<p class="big">All quiet</p></div>`, foot: go('home', 'Home') };
      const who = sender(m), more = L.some(x => !x.done && x.id !== m.id), n = m.choices.length;
      return {
        title: 'Inbox', back: true,
        body: `<div class="st w" style="min-height:100%;grid-template-rows:1fr auto"><div class="fx top" style="gap:18px">${who ? face(who, who.team || S.team, 'l') : `<span class="tile" style="width:96px;height:96px;display:grid;place-items:center">${icon('whistle', 'l')}</span>`}<div class="gr st t">${lab(esc(m.from))}<b class="px" style="line-height:1.4">${esc(m.title)}</b><p style="margin-top:4px">${esc(m.text)}</p></div></div>
          ${m.done ? `<p class="big hot">${esc(a.reply || m.reply || 'Sorted.')}</p>${(m.did || []).length ? `<div class="fx wrap" style="gap:4px 14px">${m.did.map(x => `<span class="${x.v > 0 ? 'good' : 'bad'}">${esc(x.k)} ${x.v > 0 ? '+' : ''}${Math.abs(x.v) < 1 ? x.v.toFixed(1) : Math.round(x.v)}</span>`).join('')}</div>` : ''}` : `<div class="${n === 3 ? 'g3' : n > 3 ? 'g4' : 'g2'}">${m.choices.map((c, i) => `<button class="tile st t mid" data-a="answer" data-id="${m.id}" data-v="${i}" ${c.cost && S.credits < c.cost ? 'disabled' : ''}><span class="fx"><b class="big gr">${esc(c.label)}</b>${c.cost ? cc(c.cost) : ''}</span>${c.hint ? `<span class="dim">${esc(c.hint)}</span>` : ''}${c.fx && c.fx.length ? `<span class="fx wrap" style="gap:2px 10px">${c.fx.slice(0, 4).map(x => `<small class="${x.v > 0 ? 'good' : 'bad'}">${esc(x.k)} ${x.v > 0 ? '+' : ''}${Math.abs(x.v) < 1 ? '' : Math.round(x.v)}${Math.abs(x.v) < 1 ? (x.v > 0 ? '' : '-') : ''}</small>`).join('')}${c.risk ? '<small class="hot">Risky</small>' : ''}${c.later ? '<small class="hot">More later</small>' : ''}</span>` : ''}</button>`).join('')}</div>`}</div>`,
        foot: m.done ? (more ? btn('home', 'Home') + go('nextmail', 'Next message') : go('home', 'Home')) : ''
      };
    },
    trophies: a => mode === 'swim' ? swimTrophies(a) : coachTrophies(a),
    race: a => mode === 'swim' ? swimRace(a) : coachRace(a),
    results: a => mode === 'swim' ? swimResults(a) : coachResults(a),
    season: () => mode === 'swim' ? swimSeason() : coachSeason(),
    offers: a => mode === 'swim' ? swimOffers(a) : coachOffers(a),
    train: a => mode === 'swim' ? swimTrain(a) : coachTrain(a),

    // ---------- coach only ----------
    team(a) {
      const last = new Map((C.leaving ? C.leaving(S) : []).map(x => [x.id, x.why])), f = a.f || 'all', L = S.roster.filter(s => f === 'all' || s.sex === f).sort((x, y) => C.rating(y) - C.rating(x));
      return {
        title: 'Team', sub: `${S.roster.length} of ${C.rosterCap(S)}`, back: true, right: seg('filter', [['all', 'All'], ['F', 'Women'], ['M', 'Men']], f),
        body: `<div class="g4">${L.map(s => { const c = C.condition(s); return `<button class="tile fx" style="padding:6px 8px" data-a="open" data-id="swimmer" data-v="${s.id}">${face(s, S.team)}<span class="gr st t" style="gap:3px"><b data-fit style="white-space:nowrap;overflow:hidden">${esc(s.last)}</b>${stars(s.star)}<small class="${last.has(s.id) && c.tone !== 'bad' ? 'hot' : tone(c)}">${last.has(s.id) && c.tone !== 'bad' ? esc(last.get(s.id)) : c.label}</small></span></button>`; }).join('')}</div>`
      };
    },
    swimmer(a) {
      const mine = byId(a.id), s = mine || S.prospects.find(p => p.id === a.id); if (!s) return { title: 'Swimmer', back: true, body: '<p class="big">This swimmer has moved on.</p>' };
      const c = C.condition(s), t = mine ? S.team : { c1: '#6b7c93', c2: '#f2fbff' }, wk = S.phase === 'week';
      const best = LC.EVENT_LIST.filter(e => !e.relay && s.best[e.id]).map(e => ({ e, r: LC.eventRating(s, e.dist, e.stroke) })).sort((x, y) => y.r - x.r).slice(0, 6);
      return {
        title: esc(full(s)), sub: mine ? '' : 'Recruit', back: true,
        body: `<div class="split" style="--cols:1.05fr 1fr .8fr;gap:24px"><div class="st"><div class="fx top">${face(s, t, 'l')}<div class="st t">${stars(s.star)}<span>${s.year ? s.year + ', ' : ''}age ${s.age}</span>${mine ? `<span class="${tone(c)}">${c.label}</span>` : ''}<span class="hot">${esc((mine && C.leaving && (C.leaving(S).find(x => x.id === s.id) || {}).why) || C.potLabel(s))}</span></div></div>
          ${mine ? `<div>${stat('Mood', s.morale, heat(s.morale))}${stat('Energy', 100 - s.fatigue, heat(100 - s.fatigue))}</div>` : ''}<p class="dim">${mine ? `${s.quirk ? esc(s.quirk) + '. ' : ''}${C.trustWord(s)}.` : esc(s.blurb || '')}</p></div>
          <div class="st" style="gap:5px">${skills(s)}</div>
          <div>${lab('Best times')}<div class="rows" style="--rh:30px">${best.map(({ e }) => `<div><span class="gr">${e.short}</span><b class="num">${LC.fmt(s.best[e.id])}</b></div>`).join('') || '<div>None yet</div>'}</div></div></div>`,
        foot: mine ? btn('release', 'Release', '', `data-id="${s.id}"`, !wk) + btn('rest', `Massage and rest ${cc(C.restCost(S))}`, '', `data-id="${s.id}"`, s.rested || !wk) : `<span class="dim">You have ${S.credits} credits</span>` + go('sign', `Sign for ${s.cost}`, `data-id="${s.id}"`, S.credits < s.cost || !wk)
      };
    },
    recruit() {
      const L = S.prospects.slice().sort((a, b) => b.star - a.star), cost = L.length ? 15 + 10 * S.team.tier : 0, grey = { c1: '#6b7c93', c2: '#f2fbff' };
      return {
        title: 'Recruit', sub: `Team ${S.roster.length} of ${C.rosterCap(S)}`, back: true, right: cc(S.credits),
        body: `<div class="g3">${L.map(s => `<button class="tile fx" data-a="open" data-id="swimmer" data-v="${s.id}">${face(s, grey)}<span class="gr st t"><b class="cut">${esc(full(s))}</b>${stars(s.star)}<small class="dim">${C.knownFor(s).map(x => ev(x).short).join(', ')}</small><span class="fx"><small class="hot gr" data-fit style="white-space:nowrap;overflow:hidden">${esc(C.potLabel(s))}</small>${cc(s.cost)}</span></span></button>`).join('') || '<p class="big">Everyone has signed. Look again next week.</p>'}</div>`,
        foot: btn('refresh', cost ? `Other names ${cc(cost)}` : 'Other names', '', '', S.credits < cost) + '<span class="dim">New names come every week.</span>'
      };
    },
    build(a) {
      const IC = { pool: 'pool', gym: 'dumbbell', recovery: 'heart', dorm: 'people' };
      const P = C.projects ? C.projects(S) : [], tabs = P.length ? seg('t2', [['base', 'Pool'], ['proj', 'Projects']], a.t2 || 'base') : '';
      if (a.t2 === 'proj' && P.length) return {
        title: 'Build', back: true, right: tabs + cc(S.credits),
        body: `<div class="g3">${P.map(p => `<button class="tile st t" style="gap:4px;align-content:start" data-a="project" data-id="${esc(p.id)}" ${p.ok ? '' : 'disabled'}><span class="fx"><b class="big gr">${esc(p.name)}</b>${p.owned && !p.ok ? tag('Done', 'good') : cc(p.cost)}</span><span class="dim" style="line-height:1.1">${esc(p.ok || p.owned ? p.text : p.why || p.text)}</span></button>`).join('')}</div>`
      };
      return {
        title: 'Build', back: true, right: tabs + cc(S.credits),
        body: `<div class="g4" style="gap:22px;height:100%">${Object.keys(C.FACILITIES).map(k => { const lv = S.facilities[k], c = C.upgradeCost(S, k), F = C.FACILITIES[k]; return `<div class="st">${icon(IC[k], 'xl')}<b class="big">${F.name}</b><div class="pips" role="img" aria-label="Level ${lv} of 5">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= lv ? 'on' : ''}"></i>`).join('')}</div><span class="dim" style="min-height:44px">${esc(F.blurb)}</span>${c == null ? '<span class="hot" style="line-height:48px">Top level</span>' : btn('upgrade', cc(c), '', `data-id="${k}" aria-label="Upgrade ${F.name} for ${c}"`, S.credits < c || S.phase !== 'week')}</div>`; }).join('')}</div>`
      };
    },
    farewell() {
      const G = [...S.lastSeason.graduated, ...S.lastSeason.retired].filter(p => p.look), t = S.team;
      return {
        title: 'Goodbye, and thank you', sub: `Season ${S.lastSeason.summary.season}`,
        body: `<div class="g2" style="gap:14px 24px">${G.slice(0, 6).map(p => `<div class="fx top">${face({ id: p.id, last: p.name, ...p.look, morale: 80 }, t, 'l')}<span class="gr" style="line-height:1.12"><b class="big">${esc(p.name)}</b><br><span class="hot">${plural(p.seasons || 1, 'season')} with you</span><br><span class="dim">${esc(p.line || '')}</span></span></div>`).join('')}</div>${G.length > 6 ? `<p class="dim">And ${G.length - 6} more.</p>` : ''}`,
        foot: go('tooffers', 'Next')
      };
    },
    setup() {
      const m = C.currentMeet(S); if (!m) return coachHome();
      const L = lineup(m), bad = C.validateLineup(S, L);
      const names = id => { const q = L[id] || []; return q.length ? esc(byId(q[0])?.last || '?') + (q.length > 1 ? ` and ${q.length - 1} more` : '') : 'Nobody'; };
      return {
        title: 'Line-up', sub: esc(m.name), back: true, right: btn('auto', 'Best line-up', 'sm'),
        body: `<div class="g3">${m.events.map(id => `<button class="tile st t" style="padding:7px 10px" data-a="event" data-id="${id}"><span class="fx" style="gap:7px"><b class="big">${ev(id).short}</b><small class="dim">${SEX[ev(id).sex]}</small></span><small class="cut ${(L[id] || []).length ? '' : 'dim'}">${names(id)}</small></button>`).join('')}</div>`,
        foot: (bad.length ? `<span class="bad cut gr">${esc(bad[0])}</span>` : `<span class="dim">Tap an event to change it. Up to ${C.entryLimit(S).individual} events each.</span>`) + go('startmeet', 'Start meet', '', bad.length > 0)
      };
    },
    event(a) {
      const m = C.currentMeet(S); if (!m) return coachHome(); const e = ev(a.id), L = lineup(m), lim = C.entryLimit(S), ids = L[a.id] || [], leg = a.leg || 0, sex = e.relay ? e.legSex[leg] : e.sex, swimEv = e.relay ? sex + e.legDist + e.legStrokes[leg] : e.id;
      const used = id => m.events.filter(x => !ev(x).relay && (L[x] || []).includes(id)).length;
      const P = S.roster.filter(s => s.sex === sex).map(s => ({ s, t: C.expectedTime(S, s, swimEv) })).sort((x, y) => x.t - y.t);
      return {
        title: e.short, sub: e.relay ? 'Pick a leg, then a swimmer' : `${SEX[e.sex]}, ${ids.length} of ${lim.perEvent} entered`, back: true,
        body: (e.relay ? `<div style="margin-bottom:10px">${seg('leg', e.legStrokes.map((st, i) => [i, `${Cap(st)}: ${esc(byId(ids[i])?.last || 'Empty')}`]), leg)}</div>` : '') + `<div class="g3">${P.map(({ s, t }) => {
          const on = e.relay ? ids[leg] === s.id : ids.includes(s.id), n = used(s.id), other = e.relay && ids.includes(s.id) && !on, off = !!s.injured || (!e.relay && !on && (n >= lim.individual || ids.length >= lim.perEvent)), c = C.condition(s);
          return `<button class="tile fx" style="padding:6px 8px" data-a="enter" data-id="${s.id}" aria-pressed="${on}" ${off ? 'disabled' : ''}>${face(s, S.team)}<span class="gr st t" style="gap:2px"><span class="fx"><b class="gr cut">${esc(s.last)}</b><b class="num">${LC.fmt(t)}</b></span><small class="dim">${other ? 'Swims leg ' + (ids.indexOf(s.id) + 1) : `${c.label}, ${plural(n, 'event')}`}</small></span></button>`;
        }).join('')}</div>`, foot: go('back', 'Done')
      };
    },

    // ---------- swimmer only ----------
    enter(a) {
      const m = K.currentMeet(S); if (!m) return swimHome(); const pick = a.pick = a.pick || K.suggestEntries(S), left = m.max - pick.length;
      return {
        title: esc(m.name), sub: esc(m.place), back: true, right: `<span>${pick.length} of ${m.max}</span>`,
        body: tip('enter', `Pick up to ${m.max}. A cut opens the next level.`) + `<div class="g4">${m.events.map(e => { const on = pick.includes(e.id), cut = (K.cuts(S).find(c => c.event === e.id) || {}).cut || (typeof e.cutFor === 'number' ? e.cutFor : 0); return `<button class="tile st t" style="gap:1px;padding:6px 10px" data-a="pick" data-id="${e.id}" aria-pressed="${on}" ${!on && left <= 0 ? 'data-full="1"' : ''}><span class="fx"><b class="big gr" data-fit style="white-space:nowrap;overflow:hidden">${ev(e.id).short}</b><small class="dim">${ord(e.rank)}</small></span><span class="fx"><b class="num gr ${e.nt ? 'dim' : ''}">${e.nt ? 'No time' : LC.fmt(e.seed)}</b>${cut ? `<small class="hot num"><span class="wide">Cut </span>${LC.fmt(cut)}</small>` : ''}</span></button>`; }).join('')}</div>${m.relays?.length ? `<p class="dim" style="margin-top:10px">Relay picked by the coach: ${m.relays.map(x => ev(x).short).join(', ')}</p>` : ''}`,
        foot: `<span class="dim cut gr">${esc(m.note || 'The place is a guess at where you would finish.')}</span>` + go('swimstart', 'Go', '', !pick.length)
      };
    },
    raced(a) {
      const r = a.r, I = a.info, nx = K.nextRace(S), notes = (r.notes || []).filter(x => !/^Your leg/.test(x.text)), e = ev(r.event), tab = a.tab || 'news', sp = a.splits || [], n = Math.max(1, Math.ceil(sp.length / 4));
      const parts = sp.length > 1 && !e.relay ? sp.filter((x, i) => (i + 1) % n === 0).map((x, i, L) => `<span><small class="dim">${(i + 1) * n * 50}</small> <b class="num">${LC.fmt(x - (i ? L[i - 1] : 0))}</b></span>`).join('') : '';
      const IC = { pb: 'stopwatch', cut: 'star', win: 'trophy', medal: medalIcon(r.medal || r.place), rival: 'people', final: 'whistle', team: 'people', record: 'trophy', meetrec: 'trophy', dq: 'whistle', challenge: 'star', dare: 'star', mood: 'heart' };
      const news = notes.slice(0, 5).map(x => `<div class="fx" style="line-height:1.1">${icon(IC[x.kind] || 'heart')}<span class="gr">${esc(x.text)}</span></div>`).join('') || `<p class="dim">${r.dq ? 'Everyone has one of these.' : 'A quiet swim. The clock was the only one watching.'}</p>`;
      const table = `<div class="rows" style="--rh:25px">${(r.rows || []).slice(0, 8).map(x => `<div class="${x.me ? 'me' : ''}"><span style="width:24px">${x.place || '-'}</span><span class="gr cut">${esc(x.name)}</span><b class="num">${x.time ? LC.fmt(x.time) : 'DQ'}</b></div>`).join('')}</div>`;
      const mine = I ? `<p class="hot" style="line-height:1.1;margin-bottom:4px">${esc(I.tip)}</p><div class="rows" style="--rh:25px">${I.rows.map(([l, v, c]) => `<div><span class="gr dim">${l}</span><b class="${c === 'rv-good' ? 'good' : c === 'rv-poor' ? 'bad' : ''}">${v}</b></div>`).join('')}</div>` : '';
      return {
        title: esc(e.short), sub: esc(r.round || ''),
        body: `<div class="split" style="--cols:1fr 1.25fr"><div class="st mid" style="gap:10px"><b class="px xxl ${r.place <= 3 && !r.dq ? 'hot' : ''}">${r.dq ? 'DQ' : ord(r.place)}</b><b class="px l num">${r.dq ? '--' : LC.fmt(r.time)}</b><span class="fx wrap">${r.pb ? tag(r.before ? 'Best time' : 'First time', r.before ? 'gold' : '') : ''}${r.made ? tag('Through', 'good') : ''}${r.pb && r.before ? `<span class="good num">${(r.time - r.before).toFixed(2)}</span>` : !r.dq && r.before && !r.relay ? `<span class="dim num">+${(r.time - r.before).toFixed(2)} on your best</span>` : ''}${r.split ? `<span class="dim num">Your leg ${LC.fmt(r.split)}</span>` : ''}</span>${parts ? `<div class="fx wrap" style="gap:4px 14px">${parts}</div>` : ''}</div>
          <div style="display:grid;grid-template-rows:auto minmax(0,1fr);gap:10px">${seg('tab', [['news', 'News'], I && ['mine', 'Your swim'], ['table', 'Results']].filter(Boolean), tab)}<div class="scroll st" style="gap:9px">${tab === 'table' ? table : tab === 'mine' && I ? mine : news}</div></div></div>`,
        foot: nx ? go('nextrace', 'Next race') : go('meetdone', 'Finish meet'), after: fresh => { if (fresh !== false && !a.seen && (r.medal === 1 || (r.cuts || []).length)) { a.seen = 1; confetti(); } }
      };
    },
    me() {
      const m = S.me, L = K.cuts(S), T = K.topEvents(S, 6), f = K.form ? K.form(S) : null;
      const c = L.slice(0, 5);
      return {
        title: esc(full(m)), sub: `Age ${m.age}`, back: true,
        body: `<div class="split" style="--cols:120px 1fr 1.25fr;gap:24px"><div class="st">${cv(40, 52, '', (c2, fr) => onBlock(c2, { num: 4, team: S.team, sw: m }, fr), true).replace('class=""', 'style="width:120px"')}${f ? `<span class="c ${tone(f)}">${f.label}</span>` : ''}</div>
          <div class="st" style="gap:5px">${skills(m)}</div>
          <div>${c.length ? `<div class="fx dim"><span class="gr">Cuts for ${esc(c[0].next)}</span></div><div class="rows" style="--rh:32px">${c.map(x => `<div class="${x.hit ? 'me' : ''}"><span class="gr">${ev(x.event).short}</span><span class="num dim">${x.best ? LC.fmt(x.best) : '--'}</span><b class="num" style="width:76px;text-align:right">${LC.fmt(x.cut)}</b></div>`).join('')}</div>` : `${lab('Best times')}<div class="rows" style="--rh:32px">${T.map(id => `<div><span class="gr">${ev(id).short}</span><b class="num">${LC.fmt(m.pb[id])}</b></div>`).join('')}</div>`}</div></div>`,
        foot: btn('open', 'All best times', '', 'data-id="times"')
      };
    },
    times: () => ({ title: 'Best times', back: true, body: `<div class="g3" style="gap:0 24px">${LC.EVENT_LIST.filter(e => !e.relay && e.sex === S.me.sex).map(e => `<div class="rows" style="--rh:34px"><div style="box-shadow:inset 0 -2px 0 #1b2c57"><span class="gr">${e.short}</span><b class="num ${S.me.pb[e.id] ? '' : 'dim'}">${LC.fmt(S.me.pb[e.id])}</b></div></div>`).join('')}</div>` }),
    rivals: () => ({
      title: 'Rivals', back: true,
      body: S.rivals.length ? `<div class="g3" style="gap:14px 22px">${S.rivals.map(r => `<div class="fx top">${face(r, r.team)}<div class="gr" style="line-height:1.12"><b data-fit style="display:block;white-space:nowrap;overflow:hidden">${esc(full(r))}</b><b class="num ${r.w > r.l ? 'good' : r.l > r.w ? 'bad' : ''}">${r.w}-${r.l}</b> <span class="dim">${esc((r.strokes || [r.main]).slice(0, 2).map(x => x === 'im' ? 'medley' : x).join(' and '))}</span><br><small>${esc(r.line)}</small></div></div>`).join('')}</div>` : '<p class="big">You have not met anyone yet.</p>'
    }),
    career() {
      if (mode === 'coach') { const c = S.career || {}; return {
        title: esc(S.coach.name), sub: 'Career',
        body: `<div class="split" style="--cols:1.4fr 1fr"><div class="st"><h2 class="px l hot">${esc(c.title || 'Retired')}</h2><p>${esc(c.text || '')}</p><div class="fx" style="gap:22px">${[['Titles', c.titles], ['Won', c.wins], ['Lost', c.losses], ['World records', c.records]].map(([l, n]) => `<span style="line-height:1.05"><small class="dim">${l}</small><br><b class="px l">${n || 0}</b></span>`).join('')}</div><span class="dim">${plural(c.seasons || S.season, 'season')}${c.games ? `, ${c.games} Games` : ''}</span></div><div>${lab('Swimmers to remember')}<div class="rows" style="--rh:40px">${(c.best || []).slice(0, 5).map(b => `<div style="line-height:1.05"><span class="gr"><b>${esc(b.name)}</b><br><small class="dim">${esc(b.line || '')}</small></span></div>`).join('')}</div></div></div>`,
        foot: btn('open', 'Trophies', '', 'data-id="trophies"') + go('quit', 'Main menu') }; }
      const c = S.career || {}, md = c.medals || { g: 0, s: 0, b: 0 };
      return {
        title: esc(full(S.me)), sub: 'Career',
        body: `<div class="split" style="--cols:1.4fr 1fr"><div class="st"><h2 class="px l hot">${esc(c.title || 'Retired')}</h2><p>${esc(c.text || '')}</p><div class="fx" style="gap:22px">${[['gold', md.g], ['silver', md.s], ['bronze', md.b]].map(([k, n]) => `<span class="fx">${icon('medal ' + k, 'm')}<b class="px l">${n || 0}</b></span>`).join('')}</div><span class="dim">${plural(c.seasons || S.season, 'season')}, ${plural((S.record && S.record.games) || 0, 'Games', 'Games')}${c.bestStage != null ? ', reached ' + esc(typeof c.bestStage === 'number' ? K.stageName(c.bestStage) : c.bestStage) : ''}</span></div>
          <div>${lab('Best times')}<div class="rows" style="--rh:32px">${(c.best || []).slice(0, 5).map(b => `<div><span class="gr">${ev(b.event).short}</span><b class="num">${LC.fmt(b.time)}</b></div>`).join('')}</div></div></div>`,
        foot: btn('open', 'Trophies', '', 'data-id="trophies"') + btn('open', 'Rivals', '', 'data-id="rivals"') + go('quit', 'Main menu')
      };
    }
  };
  const SK = { free: 'Free', back: 'Back', breast: 'Breast', fly: 'Fly', speed: 'Speed', endur: 'Stamina', tech: 'Turns' };
  const skills = (s, up = {}) => Object.keys(SK).map(k => `<div class="stat"><span class="dim">${SK[k]}</span>${bar(s[k], k in { speed: 1, endur: 1, tech: 1 } ? 'var(--yellow)' : 'var(--light)')}<b class="num">${Math.round(s[k])}</b></div>`).join('');
  const toggles = () => [['sound', 'Sound'], ['autoSlow', 'Slow down for the finish']].map(([k, l]) => `<button class="tile fx" data-a="set" data-id="${k}" role="switch" aria-checked="${!!DB.settings[k]}"><span class="gr">${l}</span><span class="toggle ${DB.settings[k] ? 'on' : ''}"></span></button>`).join('');
  // who you swim as: the fair-test swimmer, or one of your careers
  const swimmers = () => [{ k: 'you', name: 'You' }, ...DB.slots.map((d, i) => d && d.mode === 'swim' && d.S && d.S.me ? { k: 's' + i, name: full(d.S.me), S: d.S } : null).filter(Boolean)];
  const whoNow = p => swimmers().find(w => w.k === p.who) || swimmers()[0];
  const bestKey = p => `${p.who || 'you'}${whoNow(p).S ? ':' + whoNow(p).name : ''}|${p.sex}${p.d}${p.st}|${p.df}`;
  const bests = () => DB.settings.bests = DB.settings.bests || {};
  function keepBest(p, res) { // hand-swum races only; true for a new best
    const r = res.find(x => x.swim), t = r && r.track; if (!t) return false; const B = bests(), k = bestKey(p), o = B[k]; if (o && o.t <= t.t) return false;
    B[k] = { t: t.t, every: t.every, trace: t.trace, at: Date.now() }; const L = Object.keys(B); if (L.length > 48) delete B[L.sort((a, b) => B[a].at - B[b].at)[0]]; Save.now(); return !!o;
  }
  const prac = () => DB.settings.practice = { st: 'free', d: 100, sex: 'M', lv: 'easy', df: 'normal', ...(DB.settings.practice || {}) };
  function sender(m) {
    if (mode === 'swim') return S.rivals.find(r => String(m.from).includes(r.first)) || null;
    const L = (m.ids || []).map(byId).filter(s => s && `${m.from} ${m.title} ${m.text}`.includes(s.first)); return L.find(s => String(m.from).includes(s.first)) || L[0] || null;
  }
  function deckPic(c, f) {
    const x = c.getContext('2d'), R = (a, b, w, h, k) => { x.fillStyle = k; x.fillRect(a, b, w, h); }, t = { c1: '#e8433f', c2: '#ffd23f' }; x.clearRect(0, 0, 180, 75);
    R(0, 0, 180, 75, '#24508f'); for (let i = 0; i < 20; i++) R(i * 9 + 1, 4, 7, 5, i % 2 ? '#ffd23f' : '#e8433f'); R(0, 3, 180, 1, '#0d1730'); R(0, 49, 180, 12, '#e9d3a3'); R(0, 61, 180, 14, '#1e9be0'); R(0, 59, 180, 2, '#f2fbff');
    for (let i = 0; i < 9; i++) R((i * 23 + f * 2) % 190 - 8, 64 + i * 5 % 9, 8, 1, '#6fd3f5');
    [[1, 0, 'F'], [4, 3, 'M'], [2, 2, 'M'], [0, 4, 'F'], [5, 0, 'M']].forEach(([skin, hair, sex], i) => x.drawImage(Art.person(dress({ skin, hair, sex }, t), idle(f, i * 4 + 2), i % 2 === 1), 58 + i * 23, 25)); x.drawImage(Art.person(dress(COACH, t, 1), f % 8 < 4 ? 0 : 1), 18, 25);
  }

  // ==================== coach mode ====================
  function coachHome() {
    const m = C.currentMeet(S), nx = m || C.nextMeet(S), av = C.teamAverages(S), first = S.season === 1 && S.week === 1 && !S.ui.meets;
    let main, other = '';
    if (m && (S.trained || first)) main = go('open', 'Go to meet', 'data-id="setup"');
    else if (!S.trained) { main = go('open', 'Train', 'data-id="train"'); if (m) other = btn('open', 'Meet', '', 'data-id="setup"'); }
    else main = go('week', 'Next week');
    const big = S.schedule.find(x => x.kind === 'champs' && !x.done), to = big ? big.week - S.week : 9, taper = to === 2 || to === 1 ? `Champs in ${to === 1 ? '1 week' : '2 weeks'}. Taper now: Recovery or Easy.` : '';
    const w = nx && rivalWord(nx), left = S.schedule.length && nx ? (m ? 'This week' : nx.week - S.week === 1 ? 'Next week' : `In ${nx.week - S.week} weeks`) : '';
    return {
      title: `${esc(S.team.name)}`, sub: `Season ${S.season}`, right: cc(S.credits), flush: true, line: true,
      body: `<div style="height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto"><div class="split" style="--cols:1.3fr 1fr;gap:32px;height:auto">
        <div class="st" style="gap:9px">${nx ? `<span class="hot">${left}</span><h2 class="px l" data-fit style="white-space:nowrap;overflow:hidden">${esc(nx.name)}</h2><div class="fx" style="gap:6px"><span class="dim">against</span>${nx.rivals.slice(0, 6).map(r => pennant(r)).join('')}</div><div class="fx">${tag(...w)}<span class="dim cut">${plural(nx.events.length, 'event')}, ${esc(nx.place)}</span></div>` : '<h2 class="px l">Season done</h2>'}</div>
        <div class="st" style="gap:9px;--rw:70px;--lw:58px">${stat('Mood', av.morale, heat(av.morale), moodWord(av.morale))}${stat('Energy', 100 - av.fatigue, heat(100 - av.fatigue), energyWord(100 - av.fatigue))}
          ${weeks(8, k => { const x = S.schedule.find(q => q.week === k), done = x && x.done && x.result; return `<span class="${k === S.week ? 'now' : done ? (done.place === 1 ? 'won' : 'done') : x && x.kind === 'champs' ? 'champ' : ''}">${done ? done.place : x ? k : '-'}</span>`; })}${taper ? `<span class="hot" style="line-height:1.1">${taper}</span>` : `<span class="dim" style="line-height:1.1">Goal: ${esc(S.goal.text)}</span>`}</div></div>
        ${cv(360, 34, 'crew', (c, f) => { const W = Math.round(c.clientWidth / 2); if (W && c.width !== W) c.width = W; crewLine(c, f); }, true)}</div>`,
      foot: nav() + `<span class="gr"></span>` + other + main
    };
  }
  function coachTrain(a) {
    const f = a.focus || S.weekPlan.focus, e = a.effort || S.weekPlan.effort, av = C.teamAverages(S), rec = f === 'recovery', IC = { sprint: 'bolt', distance: 'stopwatch', technique: 'medal gold', recovery: 'heart' }, champIn = C.nextMeet(S) ? 8 - S.week : 0;
    const word = rec ? 'Swimmers rest and sharpen up.' : e === 3 ? 'Big gains, tired swimmers.' : e === 2 ? 'Solid gains, a bit tired.' : 'Small gains, fresh swimmers.';
    return {
      title: 'Train', sub: `Week ${S.week}`, back: true, right: champIn > 0 && champIn < 3 ? `<span>${champIn === 1 ? 'Championship next week' : 'Championship in 2 weeks'}</span>` : '',
      body: `<div class="st" style="height:100%;grid-template-rows:minmax(0,1fr) auto;gap:14px"><div class="g4">${Object.keys(C.FOCUS).map(k => `<button class="tile st mid c" style="justify-items:center;gap:6px" data-a="focus" data-v="${k}" aria-pressed="${k === f}" ${S.trained ? 'disabled' : ''}>${icon(IC[k], 'l')}<b class="big">${C.FOCUS[k].name}</b><span class="dim">${{ sprint: '50s and 100s', distance: '200s and up', technique: 'Strokes and turns', recovery: 'Rest and taper' }[k]}</span></button>`).join('')}</div>
        <div class="split" style="--cols:1.2fr 1fr;height:auto;align-items:center">${rec ? `<span class="big">${word}</span>` : seg('effort', [1, 2, 3].map(n => [n, C.EFFORT[n].name, S.trained]), e)}<div class="st t" style="--rw:70px;--lw:58px">${stat('Energy', 100 - av.fatigue, heat(100 - av.fatigue), energyWord(100 - av.fatigue))}${rec ? '' : `<span class="dim">${word}</span>`}</div></div></div>`,
      foot: S.trained ? '<span class="dim">Trained for this week.</span>' + go('home', 'Home') : go('train', rec ? 'Rest' : 'Train')
    };
  }
  const teamOf = (m, short) => short === S.team.short ? S.team : (m.rivals || []).find(r => r.short === short) || { short, c1: '#48608a', c2: '#f2fbff' };
  const scoreRow = (m, t, max, p) => `<div class="${t.mine ? 'me' : ''}"><span style="width:18px">${p}</span>${pennant(teamOf(m, t.short))}<span class="gr">${bar(t.pts / max * 100, t.mine ? 'var(--yellow)' : '#5470b0')}</span><b class="px num">${t.pts}</b></div>`;
  function scoreBoard(m, few) {
    const L = Object.entries(S.meetRun.scores).map(([short, pts]) => ({ short, pts, mine: short === S.team.short })).sort((a, b) => b.pts - a.pts || b.mine - a.mine), max = Math.max(1, L[0].pts);
    return `<div class="rows" style="--rh:34px">${L.map((t, i) => scoreRow(m, t, max, i + 1)).slice(0, few || 9).join('')}</div>`;
  }
  const lastRow = (r, i) => `<div class="${r.mine ? 'me' : ''}"><span style="width:20px">${r.dq ? '-' : r.place}</span><span class="gr cut">${esc(r.name)}${r.mine ? '' : ` <small class="dim">${esc(r.team)}</small>`}</span>${(r.tags || []).slice(0, 1).map(t => tag(t, 'gold')).join('')}<b class="num">${r.dq ? 'DQ' : LC.fmt(r.time)}</b><span class="good num" style="width:26px;text-align:right">${r.pts ? '+' + r.pts : ''}</span></div>`;
  function laneRows(L, ctrl, nt) {
    return `<div class="rows lanes">${L.slice().sort((x, y) => x.lane - y.lane).map(l => `<div class="${l === ctrl ? 'me' : ''}"><span class="ln">${l.lane}</span><span class="gr cut">${esc(l.name)}</span><small class="dim">${esc(l.team)}</small><b class="num" style="min-width:62px;text-align:right">${l === ctrl && nt ? 'NT' : LC.fmt(l.seed ?? null)}</b></div>`).join('')}</div>`;
  }
  function coachRace(a) {
    const r = C.nextRace(S), m = S.schedule.find(x => x.week === S.week), LR = S.meetRun.results, last = LR[LR.length - 1];
    if (!r) return { title: esc(m.name), sub: 'All races done', body: `<div class="split">${last ? `<div>${lab(esc(ev(last.event).name))}<div class="rows" style="--rh:32px">${last.rows.filter((x, i) => i < 3 || x.mine).slice(0, 5).map(lastRow).join('')}</div></div>` : '<div></div>'}<div>${lab('Points')}${scoreBoard(m, 5)}</div></div>`, foot: go('meetdone', 'Final result') };
    const e = ev(r.event), mine = r.simOpts.lanes.filter(l => l.mine && !l.exhibition), ctrl = r.simOpts.lanes.find(l => l.player), tab = a.tab || (ctrl ? 'plan' : 'lanes'), key = ctrl && isKey(r, ctrl);
    const rec = [r.records.pb && ['Best', r.records.pb], r.records.tr && ['Team', r.records.tr], ['World', r.records.wr]].filter(Boolean).slice(0, 3);
    const lastName = n => esc(n.split(' ').slice(1).join(' ') || n);
    const who = !ctrl ? '<p class="dim">Nobody from your team in this one.</p>' : e.relay ? `<div class="g2" style="gap:4px 10px">${ctrl.legs.map(l => `<div class="fx" style="gap:8px">${face({ ...l, last: l.name.split(' ').slice(1).join(' ') }, S.team, 's')}<span style="line-height:1;min-width:0" class="cut">${lastName(l.name)}<br><small class="dim">${Cap(l.stroke)}</small></span></div>`).join('')}</div>`
      : `<div class="g4" style="gap:6px;max-width:${Math.min(4, mine.length) * 78}px;grid-template-columns:repeat(${Math.min(4, mine.length)},minmax(0,1fr))">${mine.slice(0, 4).map(l => `<button class="tile st t c" style="padding:5px 3px;justify-items:center;gap:1px" data-a="player" data-id="${l.id}" aria-pressed="${l === ctrl}">${face(byId(l.id) || l, S.team)}<small data-fit style="width:100%;overflow:hidden;white-space:nowrap">${esc((byId(l.id) || {}).last || l.name)}</small></button>`).join('')}</div>`;
    const right = tab === 'plan' && ctrl ? planner(e, ctrl, r.plan) : tab === 'score' ? scoreBoard(m, 5) : tab === 'last' && last ? `${lab(esc(ev(last.event).name))}<div class="rows" style="--rh:28px">${last.rows.filter((x, i) => i < 3 || x.mine).slice(0, 5).map(lastRow).join('')}</div>` : `<div class="g2" style="gap:0 18px">${r.simOpts.lanes.slice().sort((x, y) => x.lane - y.lane).map(l => `<div class="rows"><div class="${l === ctrl ? 'me' : ''}"><span class="ln">${l.lane}</span><span class="gr" data-fit style="white-space:nowrap;overflow:hidden">${l.legs ? esc(l.team) : lastName(l.name)}</span><b class="num">${LC.fmt(l.seed ?? null)}</b></div></div>`).join('')}</div>`;
    const tabs = [ctrl && ['plan', e.relay ? 'Relay' : 'Plan'], ['lanes', 'Lanes'], ['score', 'Score'], last && ['last', 'Last race']].filter(Boolean);
    return {
      title: `Race ${r.index + 1} of ${r.total}`, sub: esc(m.kind === 'champs' ? m.place : m.name),
      body: `<div class="split race" style="--cols:290px 1fr;gap:28px"><div class="st" style="gap:7px"><div><span class="dim">${SEX[e.sex]}</span>${key ? ' <span class="hot">Big race</span>' : ''}<h2 class="px xl" data-fit style="white-space:nowrap;overflow:hidden">${e.short}</h2></div><div class="fx" style="gap:18px">${rec.map(([l, t]) => `<span style="line-height:1.05"><small class="dim">${l}</small><br><b class="num">${LC.fmt(t)}</b></span>`).join('')}</div><div class="st t">${ctrl ? `<small class="dim">${e.relay ? 'Your relay' : mine.length > 1 ? 'Who do you coach?' : 'You coach'}</small>` : ''}${who}</div></div>
        <div style="display:grid;grid-template-rows:auto minmax(0,1fr);gap:8px">${!ctrl || e.relay ? '' : tip('race', 'Tap the columns to set the effort for each part.')}${S.ui.tips.race && liveTip === 'race' ? '' : seg('tab', tabs, tab)}<div class="scroll">${right}</div></div></div>`,
      foot: btn('simrest', 'Finish the meet') + `<span class="gr"></span>` + (ctrl ? key ? btn('quick', 'Quick result') + go('run', 'Race') : btn('run', 'Race it') + go('quick', 'Quick result') : btn('run', 'Watch') + go('skipto', 'My next race'))
    };
  }
  // Up to three big races a meet: the close ones, and the last. The rest are one tap.
  function isKey(r, ctrl) {
    const at = S.season * 100 + S.week, k = S.ui.key && S.ui.key.at === at ? S.ui.key : S.ui.key = { at, n: 0, i: {} }; if (r.index in k.i) return k.i[r.index];
    const T = r.simOpts.lanes.filter(l => !l.mine).map(l => l.target), gap = T.length ? Math.abs(Math.min(...T) - ctrl.target) / ctrl.target : 1, left = r.total - r.index;
    const on = left <= 1 || (r.index === 0 && !S.ui.meets) || (k.n < 2 && (gap < 0.007 || left <= 3 - k.n)); if (on) k.n++; return k.i[r.index] = on;
  }
  const EFFORT = ['Easy', 'Steady', 'Strong', 'All out'];
  function planner(e, lane, plan) {
    if (e.relay) { const X = [['safe', 'Safe', 'Slow but sure.'], ['normal', 'Normal', 'As practiced.'], ['risky', 'Risky', 'Fast, but it can end in a disqualification.']]; return `<div class="st" style="padding-top:6px">${seg('plan', X, plan)}<p class="big">${X.find(x => x[0] === plan)[2]}</p></div>`; }
    const parts = LC.Sim.planParts(e), cols = `<div class="plan">${parts.map((p, i) => `<button data-a="effortat" data-v="${i}" aria-label="${p}: ${EFFORT[plan[i]]}"><span class="col e${plan[i]}">${[0, 1, 2, 3].map(n => `<i class="${n <= plan[i] ? 'on' : ''}"></i>`).join('')}</span><b>${EFFORT[plan[i]]}</b><br><small class="dim">${p}</small></button>`).join('')}</div>`;
    if (S.difficulty === 'hard') return cols; // no forecast on hard: the coach has to know
    const f = LC.Sim.planForecast(e, lane, plan), late = f.dryAt != null && f.dryAt >= e.dist * 0.93, [word, t] = f.dryAt != null && !late ? [`Empty near ${Math.max(10, Math.round(f.dryAt / 5) * 5)} m`, 'bad'] : f.risky || late ? ['On the edge', 'hot'] : f.left > 0.2 ? ['Safe, plenty left', ''] : ['Good plan', 'good'];
    return `${cols}<div class="stat" style="margin-top:8px;--lw:auto;--rw:auto"><span class="dim">Energy left</span>${bar(Math.max(3, f.left * 100), f.dryAt != null && !late ? 'var(--red)' : f.risky ? 'var(--yellow)' : 'var(--green)')}<b class="${t}">${word}</b></div>`;
  }
  function coachResults(a) {
    const R = a.res, mvp = R.mvp && byId(R.mvp.id), max = Math.max(1, ...R.table.map(t => t.pts));
    const got = [['Credits', '+' + R.credits], ['Reputation', Math.abs(R.rep) < 0.5 ? '0' : (R.rep > 0 ? '+' : '') + Math.round(R.rep)], ['Best times', R.pbs]], news = [R.goalMet && 'Season goal met.', R.coachLevelUp && `You are now a level ${S.coach.level} coach.`, ...R.levelUps].filter(Boolean).slice(0, 2);
    return {
      title: esc(R.meet.name), sub: 'Final result',
      body: `<div style="height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto"><div class="split" style="height:auto"><div class="st" style="gap:12px"><b class="px xl ${R.place === 1 ? 'hot' : ''}">${R.place === 1 ? 'You won' : ord(R.place) + ' place'}</b><p>${esc(R.text)}</p><div class="fx" style="gap:24px">${got.map(([l, v]) => `<span><small class="dim">${l}</small><br><b class="px l">${v}</b></span>`).join('')}</div>${news.map(t => `<p class="hot">${esc(t)}</p>`).join('')}</div>
        <div class="st"><div class="rows" style="--rh:34px">${R.table.map((t, i) => [t, i]).filter(([t, i]) => i < 5 && !(i === 4 && R.place > 5) || i === R.place - 1).map(([t, i]) => scoreRow(R.meet, t, max, i + 1)).join('')}</div>${mvp ? `<div class="fx">${face(mvp, S.team)}<span class="gr" style="line-height:1.1"><span class="hot">Star of the meet</span><br>${esc(R.mvp.name)}. <span class="dim">${esc(R.mvp.text)}</span></span></div>` : ''}</div></div>${cv(360, 34, 'crew res', (c, f) => { const W = Math.round(c.clientWidth / 2); if (W && c.width !== W) c.width = W; crewLine(c, f, R.place === 1); }, true)}</div>`,
      foot: go('aftermeet', 'Continue'), after: () => { if (R.place === 1) confetti(); }
    };
  }
  function coachSeason() {
    const s = S.lastSeason; if (!s) return coachHome(); const q = s.summary, gone = [...s.graduated, ...s.retired], find = n => S.roster.find(x => full(x) === n);
    return {
      title: `Season ${q.season}`, sub: esc(q.team),
      body: `<div class="split"><div class="st"><b class="px xl ${q.champPlace <= 3 ? 'hot' : ''}">${ord(q.champPlace)}</b><span class="dim">at the championship</span><p>${esc(q.text)}</p><div class="fx wrap">${tag(plural(q.pbs, 'best time'))}${tag(q.goalMet ? 'Goal met' : 'Goal missed', q.goalMet ? 'good' : 'bad')}</div>${s.improved.length ? `<p class="dim">${s.improved.slice(0, 2).map(p => `${esc(p.name)} <span class="good">+${p.delta}</span>`).join(', ')}</p>` : ''}</div>
        <div class="st">${s.awards.slice(0, 3).map(w => { const p = find(w.name); return `<div class="fx">${p ? face(p, S.team) : icon('medal gold', 'l')}<span class="gr" style="line-height:1.1"><span class="hot">${esc(w.title)}</span><br>${esc(w.name)}. <span class="dim">${esc(w.text)}</span></span></div>`; }).join('')}${gone.length ? `<p><span class="dim">Goodbye to</span> ${gone.slice(0, 2).map(p => esc(p.name)).join(', ')}${gone.length > 2 ? ` and ${gone.length - 2} more` : ''}</p>` : ''}</div></div>`,
      foot: go('tooffers', 'Next')
    };
  }
  function coachOffers(a) {
    const O = C.offers(S), pick = a.pick ?? null, need = S.team.tier < 5 ? C.reputationNeeded(S.team.tier + 1) : 0, rep = Math.round(S.coach.rep);
    const L = [...O.slice(0, 3).map((o, i) => ({ t: o.team, h: o.team.name, s: C.tierName(o.tier), b: o.blurb, c: o.credits, k: i })), { t: S.team, h: S.team.name, s: 'Stay here', b: 'Keep your swimmers.', k: 'stay' }];
    return {
      title: O.length ? 'Job offers' : 'No offers yet', back: false,
      body: `<div class="st" style="height:100%;grid-template-rows:minmax(0,1fr) auto"><div style="display:grid;gap:10px;grid-template-columns:repeat(${L.length},minmax(0,${L.length === 1 ? '340px' : '1fr'}))">${L.map(o => `<button class="tile st mid" data-a="offer" data-v="${o.k}" aria-pressed="${o.k === 'stay' ? pick === null : pick === o.k}" style="${L.length > 1 ? 'gap:4px' : ''}">${L.length > 1 ? pennant(o.t).replace('style="', 'style="justify-self:start;') : pennant(o.t, 'l')}<span class="big">${esc(o.h)}</span><span class="hot">${esc(o.s)}</span><small class="dim">${esc(o.b)}</small>${o.c ? cc('+' + o.c) : ''}</button>`).join('')}</div>
        <div style="--lw:92px">${stat('Reputation', rep, 'var(--yellow)')}<span class="dim" ${O.length ? 'hidden' : ''}>${need ? (rep >= need ? `Finish in the top 5 at the championship to hear from a ${C.tierName(S.team.tier + 1).toLowerCase()}.` : `${C.tierName(S.team.tier + 1)}s start calling at ${need}.`) : 'You are at the top of the sport.'}</span></div></div>`,
      foot: (C.canRetire && C.canRetire(S) ? btn('retire', 'Retire') : '') + go('takeoffer', pick === null ? 'Stay' : 'Take the job')
    };
  }
  function coachTrophies(a) {
    const t = a.t || 'trophies'; let b;
    if (t === 'goals') b = `<div class="g2" style="gap:12px 28px">${C.longGoals(S).slice().sort((x, y) => (x.done - y.done) || y.progress - x.progress).map(g => `<div class="st" style="gap:4px"><span class="fx"><span class="gr ${g.done ? 'good' : ''}" style="line-height:1.1">${esc(g.text)}</span><small class="${g.done ? 'good' : 'dim'}">${g.done ? 'Done' : esc(typeof g.reward === 'number' ? '+' + g.reward + ' credits' : g.reward || '')}</small></span>${bar(g.done ? 100 : g.progress * 100, g.done ? 'var(--green)' : 'var(--yellow)')}</div>`).join('')}</div>`;
    else if (t === 'trophies') b = shelf(S.coach.trophies.map(x => ({ p: x.place, h: x.name || 'Championship', s: `Season ${x.season}` })), 'A top 3 at the championship fills this shelf.');
    else if (t === 'records') { const L = LC.EVENT_LIST.filter(e => S.teamRecords[e.id]); b = L.length ? `<div class="g2" style="gap:0 28px">${L.map(e => { const r = S.teamRecords[e.id]; return `<div class="rows"><div style="box-shadow:inset 0 -2px 0 #1b2c57"><small class="dim" style="width:46px">${SEX[e.sex]}</small><b style="width:92px">${e.short}</b><span class="gr cut dim">${esc(r.name)}</span><b class="num">${LC.fmt(r.time)}</b></div></div>`; }).join('')}</div>` : '<p class="big">No team records yet.</p>'; }
    else b = S.coach.history.length ? `<div class="rows">${S.coach.history.slice().reverse().map(h => `<div><span class="px" style="width:44px">${h.season}</span><b class="gr cut">${esc(h.team)}</b><span class="dim">${esc(C.tierName(h.tier))}, ${h.record}</span><b class="${h.champPlace <= 3 ? 'hot' : ''}" style="width:44px;text-align:right">${ord(h.champPlace)}</b></div>`).join('')}</div>` : '<p class="big">Your story starts with this season.</p>';
    return { title: 'Trophies', back: true, right: seg('htab', [['trophies', 'Trophies'], ...(C.longGoals ? [['goals', 'Goals']] : []), ['records', 'Records'], ['history', 'History']], t), body: b };
  }
  const WAIT = () => mode === 'swim' ? [['medal bronze', 'First medal'], ['medal gold', 'First win'], ['trophy', 'Championship gold'], ['star', 'Meet record'], ['trophy', 'National title'], ['medal gold', 'Games medal'], ['trophy', 'Games gold'], ['stopwatch', 'World record']] : [['medal bronze', 'Top 3 finish'], ['trophy', 'County title'], ['trophy', 'Regional title'], ['trophy', 'College title'], ['trophy', 'World title'], ['trophy', 'Games title'], ['star', 'Unbeaten season'], ['stopwatch', 'World record']];
  const shelf = (L, none) => L.length ? `<div class="g4 shelf">${L.map(x => `<div class="st t c">${icon(x.p === 1 && x.big !== false ? 'trophy' : medalIcon(x.p), 'l')}<b class="cut" style="max-width:100%">${esc(x.h)}</b><small class="dim">${esc(x.s)}</small></div>`).join('')}</div>` : `<div class="st" style="gap:10px"><p class="dim">${none}</p><div class="g4 shelf none">${WAIT().map(([ic, t]) => `<div class="st t c">${icon(ic, 'l')}<small>${t}</small></div>`).join('')}</div></div>`;
  function lineup(m) { // the line-up being edited, kept with the save
    if (!S.ui.lineup || S.ui.lineup.meet !== m.id) S.ui.lineup = { meet: m.id, L: C.autoLineup(S) };
    else for (const e in S.ui.lineup.L) if (!ev(e).relay) S.ui.lineup.L[e] = S.ui.lineup.L[e].filter(id => byId(id)); // released since
    return S.ui.lineup.L;
  }

  // ==================== swimmer mode ====================
  const TRI = { sprint: 'bolt', distance: 'stopwatch', stroke: 'pool', walls: 'medal gold', gym: 'dumbbell', rest: 'heart' };
  const statCol = () => `${stat('Energy', S.energy, heat(S.energy))}${stat('Mood', S.mood, heat(S.mood))}${S.school != null ? stat('School', S.school, heat(S.school)) : ''}${stat('Fame', S.fame, 'var(--yellow)')}`;
  function swimHome() {
    const m = K.currentMeet(S), nx = m || K.nextMeet(S), GA = K.goals(S), dare = GA.find(x => x.kind === 'challenge'), G = dare ? [GA.find(x => x !== dare), dare].filter(Boolean) : GA.slice(0, 2), free = nx ? nx.week - S.week : 0;
    let main, other = '';
    if (m && S.trained) main = go('open', 'Go to meet', 'data-id="enter"');
    else if (!S.trained) { main = go('open', 'Train', 'data-id="train"'); if (m) other = btn('open', 'Meet', '', 'data-id="enter"'); }
    else main = go('week', 'Next week');
    return {
      title: esc(S.team.name), sub: `${esc(K.levelName(S))}, season ${S.season}`, right: `<span>Age ${S.me.age}</span>`, flush: true, line: true,
      body: `<div class="split" style="--cols:150px 1.45fr 1fr;gap:22px"><div style="display:grid;align-items:end;min-height:0">${cv(40, 52, '', (c, f) => onBlock(c, { num: 4, team: S.team, sw: S.me }, f), true).replace('class=""', 'style="height:100%;max-height:208px;margin:0 auto"')}</div>
        <div class="st" style="gap:7px">${nx ? `<span class="hot">${m ? 'This week' : free === 1 ? 'Next week' : `In ${free} weeks`}</span><h2 class="px l" data-fit style="white-space:nowrap;overflow:hidden">${esc(nx.name)}</h2><span class="dim cut">${esc(nx.place)}</span>` : '<h2 class="px l">Season done</h2>'}
          <div class="st" style="gap:9px;margin-top:8px">${G.map(x => `<div class="st" style="gap:4px"><span class="${x.done ? 'good' : ''}" style="line-height:1.05">${esc(x.text)}</span>${bar(x.done ? 100 : x.progress * 100, x.done ? 'var(--green)' : 'var(--yellow)')}</div>`).join('')}</div></div>
        <div class="st" style="gap:9px;--lw:56px">${statCol()}<div style="margin-top:6px">${weeks(10, k => { const x = S.schedule.find(q => q.week === k); return `<span class="${k === S.week ? 'now' : x && x.done ? 'done' : x && x.big ? 'champ' : ''}">${x ? k : '-'}</span>`; })}</div></div></div>`,
      foot: nav() + '<span class="gr"></span>' + other + main
    };
  }
  function swimTrain() {
    const O = K.trainOptions(S);
    return {
      title: 'Train', sub: `Week ${S.week}`, back: true, right: `${O[0].power ? `<small>Practice works at ${O[0].power}%</small>` : ''}<span class="fx" style="width:150px"><small>Energy</small><span class="gr">${bar(S.energy, 'currentColor')}</span></span>`,
      body: `<div class="g3" style="height:100%;grid-auto-rows:minmax(0,1fr)">${O.map(o => `<button class="tile fx" data-a="dotrain" data-id="${o.id}" ${S.trained ? 'disabled' : ''}>${icon(TRI[o.id] || 'star', 'l')}<span class="gr" style="line-height:1.1"><span class="fx"><b class="big gr">${esc(o.label)}</b><span class="${o.energy > 0 ? 'good' : 'dim'} num">${o.energy > 0 ? '+' : ''}${o.energy}</span></span><span class="dim">${esc(o.hint)}</span></span></button>`).join('')}</div>`
    };
  }
  function swimRace() {
    const r = K.nextRace(S), M = S.lastMeet; if (!r) return { title: 'Meet', body: '<p class="px l">All races done</p>', foot: go('meetdone', 'Finish meet') };
    const e = ev(r.event), meet = S.schedule.find(x => x.week === S.week) || {}, me = r.simOpts.lanes.find(l => l.player), rv = r.rival, who = rv && S.rivals.find(x => x.id === rv.id);
    return {
      title: `Race ${r.index} of ${r.total}`, sub: esc(meet.name || ''),
      body: `<div class="split" style="--cols:1fr 1.1fr"><div class="st" style="gap:7px"><div><span class="hot">${esc(r.round)}${r.playerLeg != null && e.relay ? `, you swim leg ${r.playerLeg + 1}` : ''}</span><h2 class="px xl" data-fit style="white-space:nowrap;overflow:hidden">${e.short}</h2></div><div class="fx" style="gap:20px">${[['Lane', r.lane ?? me.lane], !e.relay && ['Your best', r.records.pb ? LC.fmt(r.records.pb) : 'None'], r.goal ? [esc(r.goal.label), LC.fmt(r.goal.time), 1] : r.meetRecord && r.meetRecord.time ? ['Meet record', LC.fmt(r.meetRecord.time)] : ['World', LC.fmt(r.records.wr)]].filter(Boolean).map(([l, t, hot]) => `<span style="line-height:1.05"><small class="dim">${l}</small><br><b class="big num ${hot ? 'hot' : ''}">${t}</b></span>`).join('')}</div>
        ${rv ? `<div class="fx top" style="margin-top:4px">${who ? face(who, who.team) : ''}<span class="gr" style="line-height:1.12"><b>${esc(rv.name)}</b> <b class="num ${rv.w >= rv.l ? 'good' : 'bad'}">${rv.w}-${rv.l}</b><br><span class="dim">${esc(rv.line || '')}</span></span></div>` : e.relay ? `<p class="dim">${LC.STROKES[e.legStrokes[r.playerLeg]]}, ${e.legDist} meters</p>` : `<p class="dim">${esc(r.subtitle || '')}</p>`}</div>
        <div>${laneRows(r.simOpts.lanes, me, !e.relay && !r.records.pb)}</div></div>`,
      foot: btn('quick', 'Quick result') + btn('autoswim', 'Watch on auto') + go('run', 'Swim')
    };
  }
  function swimResults(a) {
    const R = a.res, L = R.races || [];
    return {
      title: esc(R.name), sub: 'Meet over',
      body: `<div style="height:100%;"><div class="split" style="height:auto"><div class="st" style="gap:9px">${R.unlocked ? `<b class="px l hot" style="line-height:1.35">Up to ${esc(R.unlocked.name)}</b><p>${esc(R.unlocked.text || '')}</p>` : ''}${R.unlocked ? '' : `<p class="big">${esc(R.text)}</p>`}<div class="fx" style="gap:20px" ${R.ribbons ? 'hidden' : ''}>${[['gold', R.medals.g], ['silver', R.medals.s], ['bronze', R.medals.b]].filter(x => x[1]).map(([k, n]) => `<span class="fx">${icon('medal ' + k, 'm')}<b class="px l">${n}</b></span>`).join('')}</div><div class="fx" style="gap:24px;margin-top:-4px">${[['Best times', R.pbs], ['Fame', '+' + Math.round(R.fame)]].map(([l, v]) => `<span><small class="dim">${l}</small><br><b class="px l">${v}</b></span>`).join('')}</div></div>
        <div class="st" style="height:100%;grid-template-rows:auto 1fr"><div class="rows">${L.slice(0, 6).map(x => `<div class="${x.place && x.place <= 3 ? 'me' : ''}"><b class="px" style="width:72px">${x.place ? ord(x.place) : 'DQ'}</b><span class="gr cut">${ev(x.event).short}${x.round === 'Heat' ? ' <small class="dim">heat</small>' : ''}</span>${x.pb ? tag(x.first ? 'First' : 'Best', x.first ? '' : 'gold') : ''}<b class="num">${LC.fmt(x.time)}</b></div>`).join('')}</div>${L.length < 4 ? cv(360, 44, 'crew deck', (c, f) => { const W = Math.round(c.clientWidth / 2); if (W && c.width !== W) c.width = W; deckScene(c, f, R.unlocked || R.medals.g); }, true) : ''}</div></div></div>`,
      foot: go('aftermeet', 'Continue'), after: () => { if (R.unlocked || R.medals.g) confetti(); }
    };
  }
  function swimSeason() {
    const s = S.lastSeason; if (!s) return swimHome(); const st = K.path ? K.path(S) : stages().map((name, i) => ({ name, state: i < S.stage ? 'done' : i === S.stage ? 'now' : 'next' }));
    return {
      title: `Season ${s.season}`, sub: esc(S.team.name),
      body: `<div class="st" style="gap:16px"><div class="wk" style="gap:4px">${st.map(x => `<small style="flex:1;line-height:1.05" class="${x.state === 'now' ? 'hot' : x.state === 'done' ? '' : 'dim'}"><span class="${x.state !== 'next' ? 'won' : ''}" style="display:block;height:10px;margin-bottom:4px;${x.state === 'now' ? 'background:var(--yellow)' : ''}"></span>${esc(x.name)}</small>`).join('')}</div>
        <div class="split" style="height:auto"><div class="st"><p class="big">${esc(s.summary)}</p><div class="fx" style="gap:18px">${[['gold', s.medals.g], ['silver', s.medals.s], ['bronze', s.medals.b]].map(([k, n]) => `<span class="fx">${icon('medal ' + k, 'm')}<b class="px">${n}</b></span>`).join('')}<span class="dim">${plural(s.pbs, 'best time')}</span></div></div>
        <div class="st">${(s.improved || []).slice(0, 3).map(x => `<div class="stat" style="--rw:70px"><span class="dim">${SK[x.stat]}</span>${bar(x.to, 'var(--green)')}<b class="num">${Math.round(x.from)} to ${Math.round(x.to)}</b></div>`).join('')}${(s.rivals || []).slice(0, 2).map(t => `<p class="dim" style="line-height:1.1">${esc(t)}</p>`).join('')}${(s.awards || []).slice(0, 1).map(w => `<p><span class="hot">${esc(w.title)}</span><br>${esc(w.text)}</p>`).join('')}</div></div></div>`,
      foot: go('tooffers', 'Next')
    };
  }
  function swimOffers(a) {
    const O = K.offers(S), pick = a.pick ?? null, L = [...O.slice(0, 4).map((o, i) => ({ t: o.team, h: o.team.name, b: o.blurb, p: o.perk, k: i })), { t: S.team, h: S.team.name, b: 'Stay where you are.', p: '', k: 'stay' }];
    return {
      title: O.length ? (O[0].kind === 'college' ? 'College offers' : 'Team offers') : 'Next season', sub: `Age ${S.me.age}`,
      body: `<div style="height:100%;display:grid;gap:10px;grid-template-columns:repeat(${L.length},minmax(0,${L.length === 1 ? '340px' : '1fr'}));justify-content:center">${L.map(o => `<button class="tile st mid" data-a="offer" data-v="${o.k}" style="gap:7px" aria-pressed="${o.k === 'stay' ? pick === null : pick === o.k}">${L.length > 3 ? pennant(o.t).replace('style="', 'style="justify-self:start;') : pennant(o.t, 'l')}<span class="big" ${L.length > 3 ? 'style="font-size:19px"' : ''}>${esc(o.h)}</span><small class="dim">${esc(o.b)}</small>${o.p ? `<small class="hot">${esc(Cap(o.p))}</small>` : ''}</button>`).join('')}</div>`,
      foot: (K.canRetire(S) ? btn('retire', 'Retire') : '') + go('takeoffer', pick === null ? (O.length ? 'Stay' : 'Start season') : 'Join')
    };
  }
  function medalGroups() { // the same medal won again and again shows once with a count, big meets first
    const G = new Map(); for (const x of S.trophies.slice().reverse()) { const k = [x.meet, x.event, x.place].join('|'), o = G.get(k); if (o) o.n++; else G.set(k, { p: x.place, big: !!x.big, h: ev(x.event).short, meet: x.meet, season: x.season, n: 1 }); }
    return [...G.values()].sort((a, b) => b.big - a.big).slice(0, 24).map(o => ({ ...o, s: o.meet + (o.n > 1 ? `, x${o.n}` : `, season ${o.season}`) }));
  }
  function swimTrophies(a) {
    const t = a.t || 'trophies', R = S.record || {};
    const b = t === 'trophies' ? shelf(medalGroups(), 'A top 3 finish fills this shelf.')
      : t === 'history' ? (S.history.length ? `<div class="rows">${S.history.slice().reverse().map(h => `<div><span class="px" style="width:44px">${h.season}</span><b style="width:160px" class="cut">${esc(h.stageName)}</b><span class="gr cut dim">${esc(h.team.name || h.team)}, age ${h.age}</span>${h.best ? `<span class="num">${ev(h.best.event).short} ${LC.fmt(h.best.time)}</span>` : ''}<b class="hot r" style="width:80px">${plural((h.medals.g || 0) + (h.medals.s || 0) + (h.medals.b || 0), 'medal')}</b></div>`).join('')}</div>` : '<p class="big">Your story starts with this season.</p>')
      : `<div class="g4" style="gap:22px 10px">${[['Races', R.races], ['Wins', R.wins], ['Gold', R.g], ['Silver', R.s], ['Bronze', R.b], ['Games', R.games], ['Games medals', R.gamesMedals], ['Games gold', R.gamesGold]].map(([l, n]) => `<div><span class="dim">${l}</span><br><b class="px xl">${n || 0}</b></div>`).join('')}</div>`;
    return { title: 'Trophies', back: true, right: seg('htab', [['trophies', 'Trophies'], ['numbers', 'Numbers'], ['history', 'History']], t), body: b };
  }

  // ==================== races ====================
  const settings = () => ({ sound: DB.settings.sound, autoSlow: DB.settings.autoSlow });
  function closeRace() { if (race) { try { race.destroy(); } catch (e) { /* already gone */ } race = null; } $('race').hidden = true; $('race').innerHTML = ''; $('app').inert = false; }
  function openRace(simOpts, opt, done, quit) {
    closeRace(); closePop(); $('toast').replaceChildren(); $('title').hidden = true; if (titleScene) { titleScene.stop(); titleScene = null; } $('race').hidden = false; $('race').innerHTML = '<div></div>'; $('app').inert = true; let over = false;
    const end = fn => (...x) => { if (over) return; over = true; closeRace(); fn(...x); }, o = { settings: settings(), onDone: end((r, again, info) => r ? done(r, again, info) : quit()), onQuit: end(quit), ...opt };
    try { race = LC.RaceView.run($('race').firstChild, simOpts, o); if (over) race = null; } catch (e) { console.error(e); if (!over) end(quit)(); toast('That race could not start.', true); }
  }
  function lesson(kind, then) {
    const next = () => kind === 'swim' ? (draw(true), pop(`<h2 class="px l">Nice swim</h2><p class="big">Learn fly, back and breast too?</p><p class="dim">Fly and breaststroke use both thumbs at once.</p><div class="acts">${btn('lessonend', 'Not now')}${go('lessonmore', 'Learn them')}</div>`, { stay: true }), afterLesson = then) : then();
    if (!LC.RaceView.tutorial) return then();
    closeRace(); closePop(); $('title').hidden = true; if (titleScene) { titleScene.stop(); titleScene = null; } $('race').hidden = false; $('race').innerHTML = '<div></div>'; $('app').inert = true; let over = false;
    race = LC.RaceView.tutorial($('race').firstChild, kind, { settings: settings(), onDone: r => { if (over) return; over = true; closeRace(); r === null ? then() : next(); } });
  }
  let afterLesson = null;
  function runRace(auto) {
    const r = mode === 'swim' ? K.nextRace(S) : C.nextRace(S); if (!r) return;
    openRace(r.simOpts, { mode, title: ev(r.event).name, subtitle: r.subtitle, records: { ...r.records, cut: r.goal ? r.goal.time : null }, difficulty: S.difficulty, auto: !!auto, noBoard: mode === 'swim' }, (res, again, info) => after(mode === 'swim' ? K.finishRace(S, res) : C.finishRace(S, res), r, info), () => root('race'));
  }
  function after(res, r, info) { // the race just swum
    Save.now(); const n = (res.notes || []).filter(x => x.kind !== 'pb');
    if (mode === 'swim') { root('raced', { r: res, info: info && info.rows ? info : null, splits: info && info.splits }); swimPodium(res, r); snd(res.dq ? 'bad' : res.place === 1 || (res.cuts || []).length ? 'win' : res.pb ? 'cheer' : 'coin'); return; }
    root('race'); const best = n.find(x => x.kind === 'record') || n.find(x => x.kind === 'win') || n[0]; if (best) toast(best.text, best.kind === 'dq');
    snd(best && best.kind === 'win' ? 'win' : best && best.kind === 'record' ? 'cheer' : best && best.kind === 'dq' ? 'bad' : 'coin');
  }
  function skim(stop, then) { // quick-sims a run of events a few at a time so the screen keeps moving
    if (busy) return; busy = true;
    const step = () => {
      const r = C.nextRace(S); if (!r || stop(r)) { busy = false; closePop(); Save.now(); then(); return; }
      pop(`<div class="st c"><span class="dim">Race ${r.index + 1} of ${r.total}</span><b class="px l">${ev(r.event).short}</b>${bar((r.index + 1) / r.total * 100, 'var(--yellow)')}</div>`, { stay: true });
      C.quickRace(S); snd('tap'); setTimeout(step, calm.matches ? 10 : 70);
    }; step();
  }
  function meetDone() {
    const res = mode === 'swim' ? K.finishMeet(S) : C.finishMeet(S); S.ui.meets = (S.ui.meets || 0) + 1; S.ui.lineup = null; Save.now(); root('results', { res }); if (mode === 'coach' && res.place === 1 && res.meet.kind === 'champs') { const L = S.roster.slice().sort((a, b) => (res.mvp && b.id === res.mvp.id) - (res.mvp && a.id === res.mvp.id) || b.star - a.star); podium({ cast: L.slice(0, 3).map(s => ({ sw: s, team: S.team, name: s.last, me: true })), title: 'Champions', ev: S.team.name, sub: res.meet.name, big: true }); }
    snd((mode === 'swim' ? res.unlocked || res.medals.g : res.place === 1) ? 'win' : 'whistle');
  }
  // ==================== the podium ====================
  function swimPodium(res, r) {
    if (res.dq || res.round === 'Heat' || !r) return; const meet = S.schedule.find(x => x.id === (S.meetRun || {}).id) || {}, wr = (res.notes || []).some(n => n.kind === 'record'), games = meet.kind === 'games', p = res.place;
    if (!(wr || p <= 3 && (games || meet.level >= 5 && meet.big) || p === 1 && meet.big)) return;
    const L = r.simOpts.lanes, cast = (res.rows || []).filter(x => x.place).slice(0, 3).map(x => { const l = L.find(q => x.me ? q.player : q.name === x.name || q.team === x.name) || L[0]; return { sw: l, team: l, name: x.me && !res.relay ? S.me.last : res.relay ? l.team : String(x.name).split(' ').slice(1).join(' '), me: x.me }; });
    podium({ cast, title: wr ? 'World record' : (games ? 'Games ' : '') + ['', 'gold', 'silver', 'bronze'][p], ev: ev(res.event).short, time: LC.fmt(res.time), sub: meet.name || '', big: games || wr });
  }
  let podT = 0;
  function podium(o) {
    document.getElementById('podium')?.remove(); clearInterval(podT);
    const d = document.createElement('div'); d.id = 'podium'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', o.title);
    d.innerHTML = `<canvas aria-hidden="true"></canvas><div class="st"><span class="dim">${esc(o.sub)}</span><h2 class="px xl hot" style="white-space:nowrap${o.title.length > 10 ? ';font-size:26px' : ''}">${esc(Cap(o.title))}</h2><b class="px l">${esc(o.ev || '')}</b>${o.time ? `<b class="px xl num">${esc(o.time)}</b>` : ''}</div><button class="btn go">Continue</button>`; document.body.append(d);
    const c0 = d.firstChild, W = c0.width = Math.ceil(document.body.clientWidth / 3), H = c0.height = Math.ceil(document.body.clientHeight / 3), c = c0.getContext('2d'), R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
    const T = o.cast.map(x => ({ c1: lift(x.team.c1), c2: x.team.c2 })), crowd = Art.crowdStrips(W, 3, 9, [T[0].c1, T[0].c2]), fy = H - 18, cx = Math.round(W * 0.7), SP = [[0, 27], [-42, 19], [42, 13]], col = [T[0].c1, '#ffd23f', '#e8433f', '#f2fbff', '#6fd3f5'];
    const P = Array.from({ length: o.big ? 130 : 70 }, (_, i) => ({ x: Math.random() * W, y: -Math.random() * H * 1.5, v: 0.8 + Math.random() * 1.3, c: col[i % 5] })); let n = 0;
    const draw = () => {
      R(0, 0, W, H, '#101b38'); c.drawImage(crowd[calm.matches ? 2 : 2 + (n >> 2) % 2], 0, 0); R(0, 30, W, 2, '#ffd23f'); R(0, 32, W, fy - 32, '#14234a');
      if (!calm.matches) for (let i = 0; i < 3; i++) if ((n + i * 5) % 11 < 2) { const x = (n * 37 + i * 91) % W, y = (n * 13 + i * 17) % 26; R(x - 1, y, 3, 1, '#ffffff'); R(x, y - 1, 1, 3, '#ffffff'); }
      R(0, fy, W, H - fy, '#e3cf9f'); R(0, fy, W, 1, '#f6e8c0'); for (let x = 0; x < W; x += 12) R(x, fy + 1, 1, H - fy, '#cdb783');
      SP.forEach(([dx, h], i) => { // step, swimmer, medal and flag
        const x = cx + dx, y = fy + 4 - h, k = o.cast[i], rise = Math.min(1, Math.max(0, (n - (2 - i) * 7) / 9)); R(x - 20, y, 40, h, i ? '#dfe9f7' : '#ffffff'); R(x - 20, y, 40, 3, ['#ffd23f', '#c3d0de', '#d08a4a'][i]); R(x + 18, y, 2, h, '#a9bad4'); const s = String(i + 1); Art.text(c, s, x - Math.floor(Art.textW(s, 2) / 2), y + (i === 2 ? 4 : 6), '#14213d', 2);
        if (!k || !rise) return; const fh = Math.round((1 - rise) * 26), f = T[i], fx = x - 9; if (o.flags !== false) { R(fx, 35 + i * 3 + fh, 18, 4, f.c1); R(fx, 39 + i * 3 + fh, 18, 4, f.c2); R(fx, 34 + i * 3 + fh, 18, 1, '#c3d0de'); }
        if (rise >= 1 || calm.matches) { const hop = k.me && !calm.matches ? [0, 1, 2, 1][(n >> 1) % 4] : 0, up = k.me ? 2 : (n + i * 5) % 16 < 5 ? 2 : 0; const four = k.sw.legs && k.sw.legs.length === 4 ? k.sw.legs : [k.sw]; four.forEach((q, j) => { const qx = Math.round(x + (j - (four.length - 1) / 2) * 10), qh = four.length > 1 && hop ? [0, 1, 2, 1][((n >> 1) + j) % 4] : hop; c.drawImage(Art.person(dress(q, f), four.length > 1 && !k.me ? ((n + (i + j) * 5) % 16 < 5 ? 2 : 0) : up), qx - 12, y - 28 - qh); R(qx - 1, y - 11 - qh, 3, 3, ['#ffd23f', '#e6eef8', '#d08a4a'][i]); }); const w = Art.textW(k.name.toUpperCase()); R(x - w / 2 - 2, fy + 6, w + 3, 9, k.me ? '#ffd23f' : '#14213d'); Art.text(c, k.name.toUpperCase(), Math.round(x - w / 2), fy + 8, k.me ? '#14213d' : '#ffffff'); }
      });
      if (!calm.matches && n > 20) for (const p of P) { p.y += p.v; if (p.y > H) p.y = -4; R(p.x + Math.sin(p.y / 7) * 3, p.y, 2, n % 4 < 2 ? 1 : 2, p.c); }
      n++;
    };
    if (calm.matches) n = 40; draw(); podT = setInterval(() => { if (!d.isConnected) return clearInterval(podT); if (!document.hidden && !calm.matches) draw(); }, 60); setTimeout(() => { snd('win'); snd('cheer'); }, 500);
    const b = d.lastChild, t0 = Date.now(); d.addEventListener('click', () => { if (Date.now() - t0 < 900) return; snd('tap'); clearInterval(podT); d.remove(); }); b.focus({ preventScroll: true });
  }
  function confetti() {
    if (calm.matches) return; document.querySelector('.confetti')?.remove();
    const c0 = document.createElement('canvas'), W = c0.width = Math.ceil(document.body.clientWidth / 5), H = c0.height = Math.ceil(document.body.clientHeight / 5), c = c0.getContext('2d'), t = S ? S.team : CLUBC, col = [t.c1, t.c2, '#ffd23f', '#e8433f', '#f2fbff'];
    c0.className = 'confetti'; document.body.append(c0); const P = Array.from({ length: 60 }, (_, i) => ({ x: Math.random() * W, y: -Math.random() * H, v: 1 + Math.random() * 1.6, c: col[i % 5] })); let n = 0;
    const id = setInterval(() => { c.clearRect(0, 0, W, H); for (const p of P) { p.y += p.v; c.fillStyle = p.c; c.fillRect(Math.round(p.x + Math.sin(p.y / 6) * 2), Math.round(p.y), 2, n % 4 < 2 ? 1 : 2); } if (++n > 80 || !c0.isConnected) { clearInterval(id); c0.remove(); } }, 40);
  }

  // ==================== actions ====================
  const setArg = (k, v) => { route.args[k] = v; draw(false); };
  const NAMES = { F: ['Robin', 'Skye', 'Maya', 'Noor', 'Tess'], M: ['Robin', 'Finn', 'Theo', 'Amir', 'Jude'], last: ['Rivers', 'Waters', 'Lane', 'Brook', 'Marsh', 'Poole'] }, any = L => L[Math.floor(Math.random() * L.length)];
  function toHome() { if (S.phase === 'offseason') { S.lastSeason = (mode === 'swim' ? K : C).endSeason(S) || S.lastSeason; Save.now(); root('season'); } else root(homeFor()); }
  function weekOn() {
    const r = mode === 'swim' ? K.advanceWeek(S) : C.advanceWeek(S), M = r.messages || []; if (!r.ok) return toast(M[0] || r.why || 'Not yet.', true);
    Save.now(); snd('whistle'); toHome(); const X = M.filter(t => !/^New message/.test(t)), mail = M.length - X.length; if (S.phase === 'week' && M.length) toast([...X.slice(0, 2), mail ? (mail > 1 ? `${mail} new messages` : M.find(t => /^New message/.test(t))) : ''].filter(Boolean).slice(0, 2).join('. ').replace(/\.\. /g, '. '));
  }
  const ACTIONS = {
    back, close: closePop, yes() { const f = onYes; onYes = null; closePop(); f?.(); }, tipok() { liveTip = null; Save.now(); draw(false); }, home: toHome,
    open(d) { if (route.name === 'title') trail = []; const same = route.name === d.id; open(d.id, d.v != null ? { id: d.v } : {}, !same); },
    slots() { cur = -1; S = null; mode = null; trail = [{ name: 'title', args: {} }]; open('slots', {}, false); snd('whistle'); },
    quit() { Save.now(); closeRace(); ACTIONS.slots(); }, delmode() { setArg('del', !route.args.del); },
    continue(d) { ACTIONS.slots(); ACTIONS.slot(d); },
    slot(d) {
      const i = +d.v, o = DB.slots[i];
      if (route.args.del) { if (o) ask('Delete this game?', `${esc(o.name)}, season ${o.S.season}. This cannot be undone.`, 'Delete', () => { DB.slots[i] = null; Save.now(); if (!DB.slots.some(Boolean)) route.args.del = false; draw(true); toast('Game deleted.'); }); return; }
      if (o) { if (openSlot(i)) { trail = []; toHome(); } } else open('new1', { slot: i });
    },
    // new game
    mode(d) { open('new2', { ...route.args, mode: d.v }); },
    diff(d) { const a = route.args, sex = Math.random() < 0.5 ? 'F' : 'M'; open('new3', { ...a, diff: d.v, team: 0, coach: '', sex, first: any(NAMES[sex]), last: any(NAMES.last), skin: Math.floor(Math.random() * 6), hair: Math.floor(Math.random() * 6), main: 'free', build: 'allround' }); },
    arg(d) { setArg(d.id, +d.v); }, argm(d) { setArg('main', d.v); }, argb(d) { setArg('build', d.v); }, sex(d) { if (route.args.sex !== d.v && !route.args.named) route.args.first = any(NAMES[d.v]); setArg('sex', d.v); },
    cycle(d) { setArg(d.id, (route.args[d.id] + 1) % 6); },
    name() {
      const a = route.args, sw = a.mode === 'swim', inp = (id, l, v) => `<label class="st t gr">${lab(l)}<input class="field" id="${id}" maxlength="12" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${esc(v)}"></label>`;
      pop(`<h2 class="px">${sw ? 'Your name' : 'Coach name'}</h2><div class="fx">${sw ? inp('n1', 'First', a.first) + inp('n2', 'Last', a.last) : inp('n1', 'Name', a.coach)}</div><div class="acts">${go('nameok', 'Done')}</div>`, { top: true });
    },
    nameok() { const a = route.args, v = id => ($(id)?.value || '').trim().replace(/\s+/g, ' ').slice(0, 12); if (a.mode === 'swim') { a.first = v('n1') || a.first; a.last = v('n2') || a.last; a.named = 1; } else a.coach = v('n1'); closePop(); draw(false); },
    tuto() { open('new4', { ...route.args }); },
    start(d) {
      const a = route.args, seed = Math.floor(Math.random() * 2 ** 31);
      S = a.mode === 'swim' ? K.newCareer({ first: a.first, last: a.last, sex: a.sex, skin: a.skin, hair: a.hair, main: a.main, build: a.build, difficulty: a.diff, seed }) : C.newCareer({ coach: a.coach || 'Coach', teamIndex: a.team, difficulty: a.diff, seed });
      S.ui = { tips: {} }; cur = a.slot; mode = a.mode; Save.now(); snd('whistle'); trail = []; route = { name: 'home', args: {} }; if (d.v) lesson(mode, toHome); else toHome();
    },
    // menu
    set(d) { DB.settings[d.id] = !DB.settings[d.id]; applySound(); try { LC.Audio.unlock(); } catch (e) { /* no sound */ } changed(); },
    prwho() { const p = prac(), L = swimmers(); if (L.length < 2) return toast('Start a swimmer career and you can bring them here.'); p.who = L[(L.findIndex(w => w.k === whoNow(p).k) + 1) % L.length].k; Save.now(); draw(false); },
    ghost() { DB.settings.ghost = DB.settings.ghost === false; Save.now(); draw(false); },
    lessons() { const t = route.name === 'title'; pop(`<h2 class="px l">${t ? 'How to swim' : 'Tutorials'}</h2><div class="${t ? 'st' : 'g2'}">${btn('learn', 'Learn to swim', '', 'data-v="swim"')}${btn('learn', 'Fly, back and breast', '', 'data-v="strokes"')}${t ? btn('learn', 'Learn to coach', '', 'data-v="coach"') : ''}</div><div class="acts">${btn('close', 'Not now')}</div>`); },
    learn(d) { lesson(d.v, () => draw(true)); }, lessonmore() { const f = afterLesson; lesson('strokes', f); }, lessonend() { closePop(); afterLesson?.(); },
    async makecode() {
      const c = await makeCode(); pop(`<h2 class="px">Your save code</h2><textarea class="field" id="code" readonly>${c}</textarea><p class="dim">${plural(DB.slots.filter(Boolean).length, 'game')} in this code.</p><div class="acts">${btn('close', 'Close')}${go('copycode', 'Copy')}</div>`);
    },
    async copycode() { const t = $('code'); let ok = false; try { await navigator.clipboard.writeText(t.value); ok = true; } catch (e) { try { t.focus(); t.select(); t.setSelectionRange(0, t.value.length); ok = document.execCommand('copy'); } catch (x) { /* shown for copying by hand */ } } toast(ok ? 'Copied.' : 'Select the code and copy it.', !ok); },
    pastecode() { pop(`<h2 class="px">Paste a save code</h2><textarea class="field" id="code" aria-label="Save code" autocomplete="off" spellcheck="false"></textarea><p class="dim">This replaces all games on this device.</p><div class="acts">${btn('close', 'Cancel')}${go('usecode', 'Restore')}</div>`, { top: true }); },
    async usecode() {
      let d = null; try { d = await readCode($('code').value); } catch (e) { /* not a code */ } if (!d) return toast('That is not a Pixel Swim code.', true);
      DB = d; cur = -1; S = null; mode = null; applySound(); Save.now(); closePop(); ACTIONS.slots(); toast('Your games are back.');
    },
    usecloud() { closePop(); closeRace(); useCloud(Save.cloud); ACTIONS.slots(); }, keeplocal() { closePop(); Save.now(); },
    // practice
    pr(d) { const p = prac(), [k, v] = d.v.split(':'); p[k] = k === 'd' ? +v : v; const D = p.st === 'free' ? [50, 100, 200, 400, 800, 1500] : p.st === 'im' ? [200, 400] : [50, 100, 200]; if (!D.includes(p.d)) p.d = D.includes(100) ? 100 : 200; Save.now(); draw(false); },
    practice(d) {
      const p = prac(), who = whoNow(p), id = p.sex + p.d + p.st, best = bests()[bestKey(p)], o = LC.makeField(id, p.lv, Math.floor(Math.random() * 1e9), who.S ? { ...who.S.me, team: who.S.team } : null); o.difficulty = p.df;
      openRace(o, { mode: 'swim', title: ev(id).name, subtitle: LC.LEVELS[p.lv].name, records: { wr: ev(id).wr, pb: best && best.t, showWr: true }, difficulty: p.df, practice: true, ghost: best && DB.settings.ghost !== false ? best : null, onResult: res => { if (keepBest(p, res)) { snd('win'); toast('New practice best!'); } } }, (r, again) => again ? ACTIONS.practice() : draw(true), () => draw(true));
    },
    // both homes
    week: weekOn, nextmail() { root('home'); open('inbox'); },
    answer(d) { const r = (mode === 'swim' ? K : C).answer(S, d.id, +d.v); if (r.ok === false) return toast(r.text || r.why || 'Not now.', true); snd('coin'); route.args = { id: d.id, reply: r.text }; Save.now(); draw(true); },
    htab(d) { setArg('t', d.v); }, offer(d) { setArg('pick', d.v === 'stay' ? null : +d.v); },
    run() { runRace(false); }, autoswim() { runRace(true); }, quick() { const r = (mode === 'swim' ? K : C).nextRace(S); after(mode === 'swim' ? K.quickRace(S) : C.quickRace(S), r); }, meetdone: meetDone, nextrace() { root('race'); },
    aftermeet() { if (S.phase === 'offseason') { mode === 'swim' ? S.lastSeason = K.endSeason(S) : C.endSeason(S); Save.now(); root('season'); } else toHome(); },
    tooffers() { if (S.phase === 'offseason') { mode === 'swim' ? K.endSeason(S) : C.endSeason(S); Save.now(); }
      if (mode === 'coach' && route.name === 'season' && S.lastSeason && [...S.lastSeason.graduated, ...S.lastSeason.retired].some(p => p.look)) return open('farewell', {}, false);
      const X = mode === 'swim' ? K : C; if (!X.offers(S).length && !(X.canRetire && X.canRetire(S))) return ACTIONS.takeoffer(); root('offers'); },
    takeoffer() {
      const p = route.args.pick ?? null, r = (mode === 'swim' ? K : C).takeOffer(S, p); if (!r.ok) return toast(r.text || r.why, true);
      S.ui.lineup = null; Save.now(); snd('win'); root('home'); pop(`<div class="fx" style="gap:20px">${pennant(S.team, 'l')}<h2 class="px l">Season ${S.season}</h2></div><p class="big">${esc(r.text)}</p><div class="acts">${go('close', 'Let us go')}</div>`); if (p != null) confetti();
    },
    // coach
    t2(d) { setArg('t2', d.v); },
    project(d) { const p = C.projects(S).find(x => x.id === d.id); ask(p.name, `${esc(p.text)} It costs ${p.cost} credits.`, 'Do it', () => { const r = C.buyProject(S, d.id); if (!r.ok) return toast(r.why, true); snd('coin'); Save.now(); toast(r.text || 'Done.'); draw(true); }); },
    filter(d) { setArg('f', d.v); }, tab(d) { setArg('tab', d.v); }, focus(d) { setArg('focus', d.v); }, effort(d) { setArg('effort', +d.v); },
    rest(d) { const r = C.rest(S, d.id); if (!r.ok) return toast(r.why, true); snd('coin'); toast('A massage and a long nap. Better already.'); changed(); },
    release(d) { const s = byId(d.id); ask('Release?', `Say goodbye to ${esc(full(s))}? They will not come back.`, 'Release', () => { const r = C.release(S, d.id); if (!r.ok) return toast(r.why, true); S.ui.lineup = null; Save.now(); toast(`${s.first} cleared out the locker.`); back(); }); },
    train() {
      const f = route.args.focus || S.weekPlan.focus, e = route.args.effort || S.weekPlan.effort, r = C.train(S, f, e); if (!r.ok) return toast('Already trained this week.', true);
      S.weekPlan = { focus: f, effort: e }; Save.now(); snd('splash'); const by = {}; for (const x of r.gains) if (x.delta > 0) { const o = by[x.id] = by[x.id] || { name: x.name, sum: 0, top: x }; o.sum += x.delta; if (x.delta > o.top.delta) o.top = x; }
      const L = Object.entries(by).sort((a, b) => b[1].sum - a[1].sum), max = L.length ? L[0][1].sum : 1; draw(false);
      pop(`<h2 class="px l">${f === 'recovery' ? 'Well rested' : 'Good session'}</h2>${L.length ? `<div class="st" style="gap:6px">${L.slice(0, 4).map(([id, x]) => `<div class="fx">${byId(id) ? face(byId(id), S.team, 's') : ''}<span class="cut" style="width:150px">${esc(x.name)}</span><span class="gr">${bar(x.sum / max * 100, 'var(--green)')}</span><span class="dim r" style="width:80px">${SK[x.top.stat] || ''}</span></div>`).join('')}</div>` : '<p class="big">Legs up, snacks out. The team feels fresher.</p>'}
        ${r.news.slice(0, 2).map(t => `<p class="hot">${esc(t)}</p>`).join('')}<div class="acts" style="align-items:center"><span class="gr" style="--rw:76px;--lw:58px">${stat('Energy', 100 - r.fatigue, heat(100 - r.fatigue), energyWord(100 - r.fatigue))}</span>${trained()}</div>`);
    },
    refresh() { const r = C.refreshProspects(S); if (!r.ok) return toast(r.why, true); snd('coin'); Save.now(); draw(true); },
    sign(d) { // a full team has to make room first
      if (S.roster.length < C.rosterCap(S)) return ACTIONS.signnow(d);
      const p = S.prospects.find(x => x.id === d.id), L = S.roster.filter(s => S.roster.filter(o => o.sex === s.sex && !o.injured).length > 5).sort((a, b) => (b.sex === p.sex) - (a.sex === p.sex) || C.rating(a) - C.rating(b)).slice(0, 4);
      if (!L.length) return toast('Nobody can leave now. Build up the team house for more room.', true);
      pop(`<h2 class="px l">Team full</h2><p>Who makes room for ${esc(full(p))}?</p><div class="g2">${L.map(s => `<button class="tile fx" data-a="swap" data-id="${p.id}" data-v="${s.id}">${face(s, S.team)}<span class="gr"><b class="cut">${esc(full(s))}</b><br><small class="dim">${C.knownFor(s).map(x => ev(x).short).join(', ')}</small></span></button>`).join('')}</div><div class="acts">${btn('close', 'Nobody')}</div>`);
    },
    swap(d) { closePop(); const r = C.release(S, d.v); if (!r.ok) return toast(r.why, true); ACTIONS.signnow(d); },
    signnow(d) { const p = S.prospects.find(x => x.id === d.id), r = C.sign(S, d.id); if (!r.ok) return toast(r.why, true); snd('coin'); S.ui.lineup = null; Save.now(); toast(`${p.first} joins the team!`); draw(true); },
    upgrade(d) { const r = C.upgrade(S, d.id); if (!r.ok) return toast(r.why, true); snd('coin'); toast(`${C.FACILITIES[d.id].name} is now level ${S.facilities[d.id]}.`); changed(); },
    event(d) { open('event', { id: d.id }); }, leg(d) { setArg('leg', +d.v); }, auto() { S.ui.lineup = null; lineup(C.currentMeet(S)); toast('Best line-up filled in.'); changed(); },
    enter(d) {
      const e = ev(route.args.id), L = lineup(C.currentMeet(S)), ids = L[e.id] = (L[e.id] || []).slice();
      if (e.relay) { const leg = route.args.leg || 0, at = ids.indexOf(d.id); if (at >= 0 && at !== leg) ids[at] = ids[leg]; ids[leg] = d.id; } else { const at = ids.indexOf(d.id); if (at >= 0) ids.splice(at, 1); else ids.push(d.id); }
      changed();
    },
    startmeet() { const r = C.startMeet(S, lineup(C.currentMeet(S))); if (!r.ok) return toast(r.problems[0], true); Save.now(); snd('whistle'); root('race'); },
    player(d) { C.setPlayer(S, d.id); changed(); }, plan(d) { C.setPlan(S, d.v); changed(); },
    effortat(d) { const r = C.nextRace(S), p = r.plan.slice(); p[+d.v] = (p[+d.v] + 1) % 4; C.setPlan(S, p); changed(); },
    skipto() { skim(r => r.hasMine, () => root('race')); }, simrest() { ask('Finish the meet?', 'Every race left is swum without you.', 'Finish it', () => skim(() => false, meetDone)); },
    // swimmer
    dotrain(d) {
      const before = { ...S.me }, r = K.train(S, d.id); if (!r.ok) return toast(r.why || 'Already trained this week.', true); Save.now(); snd(r.missed ? 'bad' : 'splash'); draw(false); const G = (r.gains || []).filter(x => x.delta > 0);
      pop(`<h2 class="px l">${r.missed ? 'No practice' : d.id === 'rest' ? 'Well rested' : 'Good work'}</h2><p class="big">${esc(r.text)}</p>${G.map(x => `<div class="stat" style="--lw:80px;--rw:52px"><span class="dim">${SK[x.stat]}</span>${bar(S.me[x.stat], 'var(--green)')}<b class="good num">+${x.delta < 0.05 ? '0.1' : x.delta.toFixed(1)}</b></div>`).join('')}<div class="acts" style="align-items:center"><span class="gr" style="--lw:58px">${stat('Energy', S.energy, heat(S.energy))}</span>${trained()}</div>`);
    },
    pick(d) { const m = K.currentMeet(S), p = route.args.pick, at = p.indexOf(d.id); if (at >= 0) p.splice(at, 1); else if (p.length < m.max) p.push(d.id); else if (m.max === 1) p[0] = d.id; else return toast(`Only ${m.max} races here. Take one off first.`, true); draw(false); },
    swimstart() { const r = K.startMeet(S, route.args.pick); if (!r.ok) return toast(r.why || 'Pick a race first.', true); Save.now(); snd('whistle'); root('race'); },
    retire() { ask('Retire?', mode === 'swim' ? 'Hang up the goggles and look back on it all?' : 'Hand over the stopwatch and look back on it all?', 'Retire', () => { (mode === 'swim' ? K : C).retire(S); Save.now(); snd('win'); root('career'); confetti(); }); }
  };
  // after training: straight on to the meet or the next week, one tap
  function trained() { const m = (mode === 'swim' ? K : C).currentMeet(S); return m ? go('open', 'Go to meet', `data-id="${mode === 'swim' ? 'enter' : 'setup'}"`) : btn('home', 'Home') + go('week', 'Next week'); }

  // ==================== boot ====================
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled || busy) return;
    try { LC.Audio.unlock(); } catch (x) { /* no sound */ }
    const f = ACTIONS[b.dataset.a]; if (f) { snd('tap'); f(b.dataset); }
  });
  document.addEventListener('keydown', e => {
    if (race) return;
    if (e.key === 'Enter' && /^n[12]$/.test(e.target.id)) { e.preventDefault(); ACTIONS.nameok(); }
    if (e.key === 'Escape') { if (!$('pop').hidden) { if (!$('pop').dataset.stay) closePop(); } else if (route.name !== 'title' && $('head').querySelector('.back')) back(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(Save.timer); Save.timer = 0; Save.flush(); } });
  document.addEventListener('contextmenu', e => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });
  let size = ''; const resized = () => { fitScreen(); const s = document.body.clientWidth + 'x' + document.body.clientHeight; if (s !== size) { size = s; if (!race && !typing && route.name !== 'title') draw(false); } };
  g.addEventListener('resize', resized); g.addEventListener('orientationchange', () => setTimeout(resized, 200));
  // Typing works better upright: stand the game up while a text box has the keyboard.
  const box = e => /INPUT|TEXTAREA/.test(e.target.tagName) && !e.target.readOnly;
  document.addEventListener('focusin', e => { if (box(e)) { typing = true; fitScreen(); } });
  document.addEventListener('focusout', e => { if (box(e)) { typing = false; setTimeout(() => { if (!typing) resized(); }, 60); } });

  const saved = readKey(KEY); if (saved) { const d = tidy(saved); if (d) { DB = d; Save.localAt = saved.savedAt || 0; } }
  if (!DB.slots[0] && !DB.settings.imported) { const o = readKey(OLD); if (o) { importOld(o); DB.settings.imported = 1; Save.local(); } }
  applySound(); draw(true); Save.connect();
  document.fonts?.ready?.then(() => { if (route.name !== 'title') fitText(); });
  LC.UI = { get state() { return S; }, get route() { return route; }, get db() { return DB; }, open, root, draw }; // for tests
})(window);
