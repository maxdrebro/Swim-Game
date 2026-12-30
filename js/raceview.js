// LC.RaceView: the race, for both modes. mode 'swim' (LC.Race: you swim, or watch on auto) and mode 'coach' (LC.Sim: you call from the deck).
// Pixel art at true scale (16 art px per metre, so a swimmer is a swimmer's length),
// but everything that travels is placed on single screen pixels, so chunky art moves smoothly.
(function (g) {
  const LC = g.LC = g.LC || {};
  const SPEEDS = [1, 2, 4, 8, 16];
  const PPM = 16, PW = 800, ML = 56, MR = 44;       // art px per metre, pool width, deck margins left and right
  const REACH = 16;                                 // sprite centre to fingertips
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

  const CSS = `
.rv-root{position:relative;width:100%;height:100%;min-height:300px;box-sizing:border-box;overflow:hidden;background:#0d1730;color:#fff;display:grid;
 font-family:"Jersey 15","Trebuchet MS",sans-serif;font-size:16px;line-height:1.15;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;
 grid-template-columns:clamp(112px,18%,220px) minmax(0,1fr) clamp(112px,18%,220px);grid-template-rows:auto minmax(0,1fr);grid-template-areas:"lead stage info" "left stage right"}
.rv-root *{box-sizing:border-box}
.rv-head{grid-area:stage;align-self:start;z-index:2;display:flex;align-items:center;height:32px;padding:0 8px;gap:10px;background:#14213d}
.rv-name{flex:1;display:flex;gap:8px;align-items:baseline;min-width:0;white-space:nowrap}
.rv-title{font-size:17px;color:#ffd23f;flex:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;line-height:18px}
.rv-sub{font-size:14px;color:#9fc6e8;overflow:hidden;text-overflow:ellipsis;min-width:0}
.rv-clock{font-family:"Press Start 2P",monospace;font-size:18px;line-height:32px;color:#fff;font-variant-numeric:tabular-nums}
.rv-clock.rv-long{font-size:16px}
.rv-dist{display:flex;gap:8px;font-size:15px;white-space:nowrap;color:#fff;line-height:32px}
.rv-dist small{font-size:15px;color:#6fd3f5}.rv-dist small.rv-up{color:#6fe39a}.rv-dist small.rv-dn{color:#ff9d8f}
.rv-map{width:81px;height:28px;image-rendering:pixelated;display:block}
.rv-btn{font:inherit;color:#14213d;background:#f2fbff;border:3px solid #0a1226;border-bottom-width:6px;border-radius:0;margin:0;padding:0;min-width:44px;min-height:44px;cursor:pointer;touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-appearance:none;appearance:none}
.rv-btn:focus-visible{outline:3px solid #ffd23f;outline-offset:-6px}
.rv-stage{grid-area:stage;position:relative;overflow:hidden;background:#101b38;min-height:0}
.rv-canvas{position:absolute;left:0;top:0;display:block;image-rendering:pixelated;image-rendering:crisp-edges;image-rendering:pixelated}
.rv-banner{position:absolute;left:0;right:0;top:32px;text-align:center;font-family:"Press Start 2P",monospace;font-size:13px;line-height:32px;color:#ffd23f;background:#0d1730;pointer-events:none;visibility:hidden;z-index:1}
.rv-banner.rv-show{visibility:visible}
.rv-lead{grid-area:lead;display:flex;flex-direction:column;background:#14213d;font-size:16px;line-height:24px;white-space:nowrap;overflow:hidden}
.rv-cell{flex:none;min-width:0;padding:0 5px;display:flex;gap:4px;border-bottom:2px solid #0d1730}
.rv-cell b{color:#ffd23f;font-weight:600}.rv-cell span{flex:1;overflow:hidden;text-overflow:ellipsis}.rv-cell i{font-style:normal;color:#9fc6e8}
.rv-cell.rv-me{background:#ffd23f;color:#14213d}.rv-cell.rv-me b,.rv-cell.rv-me i{color:#14213d}.rv-cell.rv-mine{background:#24518a}
.rv-info{grid-area:info;padding:4px 7px 7px;display:grid;gap:4px;font-size:15px;line-height:16px;color:#dff2ff;background:#101b38;border-top:3px solid #050b1a}
.rv-stat{display:flex;justify-content:space-between;gap:6px;white-space:nowrap}.rv-stat b{font-weight:400;color:#fff}.rv-stat b.rv-up{color:#6fe39a}.rv-stat b.rv-dn{color:#ff9d8f}
.rv-plan{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px;height:30px;align-items:end}
.rv-plan i{display:block;position:relative;overflow:hidden;background:#3b4d7a;border:2px solid #050b1a}.rv-plan i u{position:absolute;inset:0;transform-origin:0 0;transform:scaleX(0)}
.rv-plan i.rv-cur{outline:2px solid #fff}
.rv-energy>div{height:16px;border:3px solid #050b1a;background:#22345f;position:relative;overflow:hidden}
.rv-energy>div>div{position:absolute;inset:0;transform-origin:0 0;background:repeating-linear-gradient(90deg,transparent 0 10px,#0d173066 10px 12px),#3fae5a}
.rv-energy.rv-low>div>div{background-color:#e8433f}.rv-energy.rv-mid>div>div{background-color:#ffd23f}
.rv-pause{flex:none;width:40px;height:32px;min-height:0;min-width:0;border:0;background:#24345f;color:#fff;font-family:"Press Start 2P",monospace;font-size:12px;position:relative}
.rv-auto{flex:none;height:32px;min-height:0;min-width:58px;border:0;background:#24345f;color:#ffd23f;font-family:"Press Start 2P",monospace;font-size:11px;position:relative}.rv-auto.rv-on{background:#ffd23f;color:#14213d}
.rv-pause::after,.rv-auto::after{content:"";position:absolute;inset:-4px -4px -10px}
.rv-speed{flex:1;display:none;gap:3px;padding:2px}.rv-watch .rv-speed{display:flex}.rv-watch .sw-bar{display:none}.rv-watch .sw-cue{height:42px;pointer-events:auto}.rv-watch .sw-lab{line-height:35px}
.rv-speed .rv-btn{flex:1;min-width:0;min-height:0;border:0;background:#24345f;color:#dff2ff;font-size:17px;position:relative;touch-action:manipulation}.rv-speed .rv-btn.rv-on{background:#ffd23f;color:#14213d}.rv-speed .rv-btn::after{content:"";position:absolute;inset:-4px 0}
.rv-plan{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px;height:26px;align-items:end}
.rv-plan i{display:block;position:relative;overflow:hidden;background:#3b4d7a}.rv-plan i u{position:absolute;inset:0;transform-origin:0 0;transform:scaleX(0)}.rv-plan i.rv-cur{outline:2px solid #fff}
.rv-coach .sw-pad.sw-r{background:#e8433f;color:#fff;border-bottom-color:#7d1c24}.rv-coach .sw-pad.sw-l{background:#1e9be0;color:#fff;border-bottom-color:#0b3a6e}
.rv-coach .sw-pad.rv-on{background:#ffd23f;color:#14213d;border-bottom-color:#a87511}.rv-coach .sw-pad:disabled:not(.rv-on){background:#24345f;color:#7f94bd;border-bottom-color:#050b1a}
.rv-spec .sw-pad,.rv-spec .rv-info>*{visibility:hidden}
.rv-count i{display:inline-block;width:12px;height:12px;margin-left:4px;background:#33426a;vertical-align:-1px}.rv-count i.rv-full{background:#ffd23f}
.sw-tut{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:5;width:min(92%,520px);background:#0d1730;border:3px solid #ffd23f;padding:10px 14px 12px;display:grid;grid-template-columns:1fr auto;gap:2px 14px;align-items:center;font-size:18px;line-height:1.2}
.sw-tut b{grid-column:1/-1;font-family:"Press Start 2P",monospace;font-weight:400;font-size:14px;color:#ffd23f;line-height:1.5}.sw-tut .rv-btn{min-width:96px;background:#ffd23f}.sw-tut.sw-live{bottom:auto;top:84px;border-color:#6fd3f5;grid-template-columns:1fr}
.rv-menu{position:absolute;inset:0;z-index:6;background:#0d1730ee;display:grid;place-content:center;gap:10px;grid-auto-rows:52px}.rv-menu .rv-btn{width:min(70vw,320px);font-size:19px}.rv-menu .rv-btn:first-child{background:#ffd23f}
.sw-half{grid-area:stage;z-index:1;width:50%;touch-action:none}.sw-half.sw-r{justify-self:end}
.sw-wall{position:absolute;left:0;right:0;bottom:0;height:7px;background:#050b1a;display:none}.sw-cue.sw-near .sw-wall{display:block}.sw-wall i{position:absolute;inset:1px 0;background:#6fd3f5;transform-origin:0 0}.sw-cue.sw-turn .sw-wall i{background:#ffd23f}.sw-cue.sw-near{border-color:#6fd3f5}.sw-cue.sw-turn{border-color:#ffd23f}.rv-watch .sw-wall{display:none!important}
.sw-cue{position:relative;grid-area:stage;align-self:start;justify-self:center;z-index:2;margin-top:34px;width:min(98%,520px);height:32px;display:flex;align-items:stretch;background:#14213d;border:3px solid #050b1a;pointer-events:none}
.sw-lab{flex:0 0 42%;padding:0 8px;font-size:17px;line-height:25px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#dff2ff}
.sw-lab.sw-good{background:#ffd23f;color:#14213d}.sw-lab.sw-ok{background:#3fae5a;color:#fff}.sw-lab.sw-bad{background:#e8433f;color:#fff}
.sw-bar{flex:1;position:relative;background:#22345f;overflow:hidden}.sw-zone,.sw-best{position:absolute;top:0;bottom:0;background:#ffd23f}.sw-best{background:#fff6c9}
.sw-bar.sw-tempo .sw-zone{background:linear-gradient(90deg,#ff7a3d 0 30%,#ffd23f 30% 68%,#8fd66f 68%)}
.sw-mark{position:absolute;left:0;top:-1px;bottom:-1px;width:6px;margin-left:-3px;background:#fff;box-shadow:0 0 0 2px #050b1a;will-change:transform}
.sw-pad{font-family:"Press Start 2P",monospace;font-size:16px;line-height:1.5;border-width:4px;border-bottom-width:12px;margin:4px;background:#2b4a80;color:#9fc6e8;touch-action:none;white-space:nowrap;overflow:hidden}
.sw-pad.sw-l{grid-area:left}.sw-pad.sw-r{grid-area:right}.sw-pad small{display:block;font-family:"Jersey 15","Trebuchet MS",sans-serif;font-size:16px;line-height:18px}
.sw-pad.sw-next{background:#1e9be0;color:#fff;border-bottom-color:#0b3a6e}.sw-pad.sw-hot{background:#ffd23f;color:#14213d;border-bottom-color:#a87511}
.sw-pad.sw-down{border-bottom-width:4px;border-top-width:12px}
.rv-small .rv-sub,.rv-small .rv-title,.rv-small .rv-dist small{display:none}.rv-small .rv-head{gap:7px}.rv-small .rv-lead{font-size:15px;line-height:22px}.rv-small .sw-pad{font-size:14px}
.sw-btns{grid-column:1/-1;display:grid;grid-template-columns:1fr 2fr;gap:10px;position:sticky;bottom:0;margin-top:10px}.sw-btns .rv-cont{margin:0;position:static}.sw-btns .sw-menu{min-height:56px;font-size:18px}
.sw-false{position:absolute;inset:0;z-index:4;display:grid;place-content:center;text-align:center;background:#0d1730dd;font-size:18px;gap:8px}.sw-false b{font-family:"Press Start 2P",monospace;font-weight:400;font-size:22px;color:#e8433f}
.rv-coach .sw-pad.sw-r.rv-dull:not(.rv-on):not(:disabled){background:#6b2f45}.rv-coach .sw-pad.sw-r.rv-now:not(:disabled){background:#ffd23f;color:#14213d;animation:rv-pulse .5s steps(2) infinite}.sw-pad.rv-now small{color:#14213d}@keyframes rv-pulse{50%{background:#fff6c9}}
.rv-board{position:absolute;inset:0;z-index:3;background:#0d1730;overflow:auto;touch-action:pan-y;padding:12px 16px;display:flex;flex-direction:column;align-items:center}
.rv-board>div{width:100%;max-width:640px}.rv-board>div.rv-two{max-width:1000px;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:0 20px;align-items:start}
.rv-two>.rv-top,.rv-two>.rv-cont,.rv-two>.sw-btns{grid-column:1/-1}.rv-top{display:flex;gap:14px;align-items:baseline;margin-bottom:8px}
.rv-board h2{font-family:"Press Start 2P",monospace;font-size:18px;line-height:24px;color:#fff;margin:0;font-weight:400}.rv-board p{margin:0;color:#8fb0dd;font-size:16px}
.rv-row{display:grid;grid-template-columns:32px 24px minmax(0,1fr) auto;gap:0 9px;align-items:center;padding:4px 8px;border-bottom:2px solid #1b2a50;min-height:42px}
.rv-row.rv-mine{background:#1b3a6b}.rv-row.rv-me{background:#ffd23f;color:#14213d;border-color:#ffd23f}.rv-row.rv-me small,.rv-row.rv-me .rv-splits,.rv-row.rv-me .rv-splits b,.rv-row.rv-me .rv-pl{color:#14213d}
.rv-pl{font-family:"Press Start 2P",monospace;font-size:14px;text-align:center;color:#8fb0dd}.rv-pl img{width:28px;height:28px;image-rendering:pixelated;display:block}
.rv-ln{font-size:15px;line-height:22px;text-align:center;color:#fff}
.rv-who{min-width:0}.rv-who div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:18px}.rv-who small{font-size:14px;color:#8fb0dd;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:14px}
.rv-tm{text-align:right;font-size:19px;white-space:nowrap}.rv-tm small{display:block;font-size:14px;color:#8fb0dd;line-height:14px}
.rv-tag{display:inline-block;background:#ffd23f;color:#14213d;font-size:14px;line-height:18px;padding:0 5px;margin-left:5px}.rv-me .rv-tag{background:#14213d;color:#ffd23f}.rv-tag.rv-wr{background:#e8433f!important;color:#fff!important}
.rv-splits{grid-column:3/5;font-size:15px;color:#dff2ff;display:flex;flex-wrap:wrap;gap:0 12px}.rv-splits b{color:#6fd3f5;font-weight:400}
.rv-bd{font-size:17px;line-height:1.2}.rv-bd h3{display:none}.rv-next{font-size:19px;color:#ffd23f;padding:2px 0 8px;line-height:1.2}
.rv-bar2{display:grid;grid-template-columns:70px minmax(0,1fr) 48px;align-items:center;gap:8px;padding:2px 0;font-size:16px;color:#8fb0dd}.rv-bar2 div{height:12px;position:relative;background:linear-gradient(90deg,transparent calc(50% - 1px),#fff 0 calc(50% + 1px),transparent 0) #1b2a50}.rv-bar2 i{position:absolute;top:0;bottom:0}.rv-bar2 b{font-weight:400;text-align:right}
.rv-fact{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-top:2px solid #1b2a50;color:#8fb0dd}.rv-fact b{font-weight:400;white-space:nowrap;text-align:right;color:#fff}.rv-bd b.rv-good{color:#6fe39a}.rv-bd b.rv-poor{color:#ff8a80}
.rv-two>.rv-cont,.rv-board>div>.rv-cont,.sw-btns{box-shadow:0 0 0 12px #0d1730}.rv-cont{position:sticky;bottom:0;display:block;width:100%;margin-top:10px;min-height:56px;background:#ffd23f;border-width:4px;border-bottom:9px solid #a87511;font-family:"Press Start 2P",monospace;font-size:15px}
@media (prefers-reduced-motion:reduce){.rv-pop.rv-show{animation:none}}`;

  function injectStyle() {
    if (document.getElementById('rv-style')) return;
    const s = document.createElement('style'); s.id = 'rv-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  const el = (cls, tag, html) => { const e = document.createElement(tag || 'div'); e.className = cls; if (html != null) e.innerHTML = html; return e; };

  // Metres swum in this length -> sprite centre in art px from the wall it left. Heads match the pool marks
  // in open water; near a wall the drawing eases so feet and fingertips meet it exactly.
  const lenPx = d => d * PPM - 7 + 23 * (1 - ease(d / 13)) - 9 * ease((d - 43) / 7);

  function run(container, simOpts, opt) {
    opt = opt || {};
    const A = LC.Art, Au = LC.Audio, set = opt.settings || {}, rec = opt.records || {}, rm = !!(g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches);
    injectStyle();
    const event = typeof simOpts.event === 'string' ? LC.EVENTS[simOpts.event] : simOpts.event;
    const swim = opt.mode !== 'coach', tutor = opt.steps || null;
    const sim = swim ? LC.Race.create({ ...simOpts, difficulty: opt.difficulty || simOpts.difficulty || 'normal' }) : LC.Sim.create(simOpts);
    if (!swim) { sim.placeOf = s => s.place; sim.lagOf = () => sim.lag || 0; }
    const S = sim.swimmers, player = swim ? sim.player : S.find(s => s.ref.player) || null, placeOf = sim.placeOf;
    if (swim && opt.auto) sim.auto = true;
    const onDeck = () => swim && event.relay && sim.phase === 'racing' && !sim.mine && !sim.cue, watching = () => !swim || sim.auto || onDeck() || (player && !!player.dq);
    const totalM = event.dist, legM = event.relay ? event.legDist : event.dist;
    const snd = n => { if (Au && set.sound !== false) Au.play(n); }, crowdSnd = l => { if (Au) Au.crowd(set.sound === false ? 0 : l); };
    const R = LC.rng((simOpts.seed || 1) ^ 0x9e37), rnd = Math.random;

    // Moving record lines: the best time that matters to this swimmer first, then the big record
    const pace = []; const addPace = (name, time, col) => { if (time && !pace.some(p => Math.abs(p.time - time) < 0.01)) pace.push({ name, time, col, ...LC.Sim.paceLine(event, time) }); };
    if (player && !event.relay) { if (rec.cut) addPace('CUT', rec.cut, '#6fe39a'); addPace('PB', rec.pb, '#ffd23f'); } if (event.relay) addPace('TR', rec.tr, '#ffd23f'); if (rec.mr) addPace('MR', rec.mr, '#ff5a52'); else if (!pace.length || !swim || rec.showWr) addPace('WR', rec.wr || event.wr, '#ff5a52');

    // ---------------------------------------------------------------- DOM
    const root = el('rv-root' + (player ? '' : ' rv-spec') + (swim ? '' : ' rv-coach')); root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Race');
    root.innerHTML = `<div class="rv-head"><button type="button" class="rv-btn rv-pause" aria-label="Pause">II</button><div class="rv-name"><div class="rv-title">${esc(opt.title || event.name)}</div><div class="rv-sub">${esc(opt.subtitle || '')}</div></div>
<div class="rv-clock">0.00</div><div class="rv-dist"></div><canvas class="rv-map" width="54" height="19"></canvas>${swim ? '<button type="button" class="rv-btn rv-auto" aria-pressed="false">AUTO</button>' : ''}</div>
<div class="rv-stage"><canvas class="rv-canvas"></canvas><div class="rv-banner"></div></div>
<div class="sw-half sw-l" data-pad="L"></div><div class="sw-half sw-r" data-pad="R"></div>
<div class="sw-cue"><div class="sw-lab"></div><div class="sw-bar"><div class="sw-zone"></div><div class="sw-best"></div><div class="sw-mark"></div></div><div class="sw-wall"><i></i></div><div class="rv-speed">${SPEEDS.map(x => `<button type="button" class="rv-btn" data-s="${x}" aria-label="Speed ${x} times">${x}x</button>`).join('')}</div></div>
<div class="rv-lead"></div><div class="rv-info"><div class="rv-stat"><span>Energy</span><b class="sw-en"></b></div><div class="rv-energy"><div><div></div></div></div>${swim ? '<div class="rv-stat"><span>Rhythm</span><b class="rv-rate"></b></div><div class="rv-energy sw-rh"><div><div></div></div></div>' : '<div class="rv-stat rv-count"><span>Calls</span><b></b></div><div class="rv-plan"></div>'}</div>
<button type="button" class="rv-btn sw-pad sw-l" data-pad="L" aria-label="${swim ? 'Left arm' : 'Hold'}"></button><button type="button" class="rv-btn sw-pad sw-r" data-pad="R" aria-label="${swim ? 'Right arm' : 'Go'}"></button>`;
    container.appendChild(root);
    const q = s => root.querySelector(s), stage = q('.rv-stage'), cv = q('.rv-canvas'), ctx = cv.getContext('2d', { alpha: false }), clockEl = q('.rv-clock'), distEl = q('.rv-dist'), map = q('.rv-map'), mctx = map.getContext('2d'),
      leadEl = q('.rv-lead'), enEl = q('.rv-energy'), enBar = q('.rv-energy>div>div'), rhBar = q('.sw-rh>div>div'), rateEl = q('.rv-rate'), labEl = q('.sw-lab'), cueEl = q('.sw-cue'), wallEl = q('.sw-wall i'), barEl = q('.sw-bar'), zoneEl = q('.sw-zone'), bestEl = q('.sw-best'), markEl = q('.sw-mark'), padL = q('.sw-pad.sw-l'), padR = q('.sw-pad.sw-r'), banner = q('.rv-banner'), planEl = q('.rv-plan'), countEl = q('.rv-count b'), spB = [...root.querySelectorAll('[data-s]')], autoB = q('.rv-auto'), pauseB = q('.rv-pause');
    const setTxt = (e, t) => { if (e._t !== t) { e._t = t; e.textContent = t; } }, setCls = (e, c, on) => { on = !!on; const k = '_' + c; if (e[k] !== on) { e[k] = on; e.classList.toggle(c, on); } };

    // ---------------------------------------------------------------- state
    let alive = true, raf = 0, last = 0, now = 0, speed = 1, slowed = false, board = null, doneAt = 0, hidden = document.hidden;
    let land = true, K = 1, W = 180, H = 160, LH = 14, top = 40, bot = 14, art = null;
    let cam = -ML + 30, look = 0, excite = 0.12, exTarget = 0.12, cheerT = 0, hudT = 0, popUntil = 0, popTxt = '', popCol = '', labUntil = 0, labTxt = '', labCls = '', falseAt = 0, camV = 0, bannerUntil = 0, splitTxt = '', splitUntil = 0, splitUp = null, cutT = 0, cutTo = null, battle = '', battleT = 0, paused = false, tutLive = null, tutSlow = 1, sbT = 0, flash = 0;
    // Round to a screen pixel, not an art pixel: this is what keeps motion smooth
    const snap = v => Math.round(v * K) / K;
    const vis = S.map((s, i) => {
      const legs = event.relay && s.ref.legs ? s.ref.legs : null, mk = o => A.look({ c1: s.ref.c1, c2: s.ref.c2, skin: o.skin, hair: o.hair, sex: o.sex });
      return { s, i, looks: legs ? legs.map(mk) : [mk(s.ref)], ph: R(), last: 0, cyc: i, x: 0, y: 0, em: 0, wk: 0, leg: 0, prev: null, st: '', age: 0, side: 0 };
    });
    const player_ = player && vis[S.indexOf(player)];
    // Your best swim comes back as a ghost; every swim by hand is written down so it can become one
    const GN = 240, every = Math.max(0.1, Math.round((event.wr * 1.6) / GN * 100) / 100), track = []; let byHand = !!swim && !event.relay;
    const gLook = opt.ghost && player ? A.look({ c1: '#f2fbff', c2: '#c4ecfb', skin: 0, hair: 0, sex: player.ref.sex }) : null;
    function trackSwim() { if (!byHand || sim.phase !== 'racing' || !player || player.finish != null) return; if (sim.auto) { byHand = false; return; } while (track.length * every <= sim.clock) track.push(Math.round(player.dist * 10)); }
    const ghostAt = t => { const G = opt.ghost; if (t >= G.t) return totalM; const x = t / G.every, i = Math.floor(x), a = G.trace[i] ?? totalM * 10, b = G.trace[i + 1] ?? totalM * 10; return Math.min(totalM, (a + (b - a) * (x - i)) / 10); };
    function drawGhost() {
      if (!gLook || sim.phase === 'blocks' || sim.phase === 'marks') return; const m = ghostAt(sim.clock); if (m <= 0.5) return;
      const len = Math.min(totalM / 50 - 1, Math.floor(m / 50 - 1e-6)), d = m - len * 50, L = len % 2 === 1, st = event.stroke === 'im' ? ['fly', 'back', 'breast', 'free'][Math.min(3, Math.floor(m / (totalM / 4) - 1e-6))] : event.stroke, done = m >= totalM, x = L ? PW - lenPx(d) : lenPx(d), f = now * (st === 'free' || st === 'back' ? 0.85 : 0.75) % 1;
      ctx.globalAlpha = 0.45; blit(d < 9 && !done && st !== 'breast' ? A.sprite(gLook, 'dolphin', Math.floor(f * 32) & 15, 16, L, st === 'back' ? { up: true } : undefined) : A.sprite(gLook, st, done ? 0 : Math.floor(f * 32) & 31, 32, L), x, player_.y - 1); ctx.globalAlpha = 1;
    }
    const nameOf = s => { const l = event.relay ? null : s.ref.name, n = String(l || s.ref.team || s.ref.name || 'Lane ' + s.lane).trim().split(/\s+/); return event.relay ? String(s.ref.team || s.ref.name || '').trim() : n[n.length - 1]; };
    const focusOf = () => player && !player.dq ? player : S.filter(s => s.ref.mine && !s.dq).sort((a, b) => placeOf(a) - placeOf(b))[0] || S.reduce((a, b) => placeOf(b) < placeOf(a) ? b : a);

    // ---------------------------------------------------------------- particles: foam on the surface, drops in the air, bubbles below
    const MAXP = 1100, P = []; for (let i = 0; i < MAXP; i++) P.push({ k: 0, t: 0, d: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 1 });
    let pi = 0;
    const spawn = (k, x, y, vx, vy, d, w, z, vz) => { const p = P[pi]; pi = (pi + 1) % MAXP; p.k = k; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.t = 0; p.d = d; p.w = w || 1; p.z = z || 0; p.vz = vz || 0; };
    const burst = (x, y, n, pow, dir) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.28; spawn(2, x + Math.cos(a) * 3, y + Math.sin(a) * 1.5, Math.cos(a) * 16 * pow + (dir || 0) * 14, Math.sin(a) * 7 * pow, 1.4, rnd() < 0.35 ? 2 : 1, 1, (26 + rnd() * 46) * pow); } for (let i = 0; i < n * 0.8; i++) { const a = rnd() * 6.28, r = rnd() * 8 * pow; spawn(1, x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r * 0.5, Math.cos(a) * 7, Math.sin(a) * 3, 0.6 + rnd() * 0.7, 2 + (rnd() * 3 | 0)); } };
    function stepParticles(dt) {
      for (const p of P) { if (!p.k) continue; p.t += dt; if (p.t > p.d) { p.k = 0; continue; } p.x += p.vx * dt; p.y += p.vy * dt; if (p.k === 2) { p.z += p.vz * dt; p.vz -= 170 * dt; if (p.z < 0) { p.k = 1; p.t = 0; p.d = 0.35; p.vx *= 0.2; p.vy = 0; p.w = 2; } } else { p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.5 * dt; } }
    }
    const FC = ['#f2fbff', '#f2fbff', '#c4ecfb', '#8fdcf7', '#5cc6f3'], BC = ['#bfeafb', '#8fd8f5', '#5cc6f3'];

    // ---------------------------------------------------------------- static art for the current size
    const laneY = l => top + (8 - l) * LH + Math.floor(LH / 2) + 1; // lane 1 is nearest the viewer: on the swimmers' right when they leave the blocks
    const ropeCol = i => i === 3 || i === 4 || i === 5 ? '#ffd23f' : i <= 1 || i >= 7 ? '#3fae5a' : '#0b5fae';
    function build() {
      const ww = ML + PW + MR, ph = LH * 8, bg = A.makeCanvas(ww, H), c = bg.getContext('2d'), r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); }, X = m => ML + Math.round(m * PPM);
      const deckH = 13, cy = top - deckH, by = top + ph;
      r(0, 0, ww, H, '#101b38');
      // far deck
      r(0, cy, ww, deckH, '#e9d3a3'); r(0, cy, ww, 2, '#0b3a6e'); r(0, cy + 2, ww, 1, '#fff0cf'); for (let x = 3; x < ww; x += 11) r(x, cy + 3, 1, deckH - 6, '#dcc18d'); r(0, cy + 8, ww, 1, '#dcc18d');
      // left and right decks
      for (const [x0, w0] of [[0, ML], [ML + PW, MR]]) { r(x0, top - 3, w0, ph + 6, '#e9d3a3'); for (let y = top; y < by; y += 9) r(x0, y, w0, 1, '#dcc18d'); for (let x = x0 + 5; x < x0 + w0; x += 11) r(x, top - 3, 1, ph + 6, '#dcc18d'); }
      // near deck
      r(0, by, ww, bot, '#e9d3a3'); for (let x = 6; x < ww; x += 14) r(x, by + 3, 1, bot, '#d3b77f'); for (let y = by + 10; y < H; y += 9) r(0, y, ww, 1, '#d3b77f');
      // pool edge: far wall shows a strip of tile, near edge a white lip
      r(ML - 3, top - 4, PW + 6, 2, '#f2fbff'); r(ML - 3, top - 2, PW + 6, 3, '#0f568f'); for (let x = 0; x < PW; x += 4) r(ML + x, top - 2, 1, 2, '#2f86c4');
      r(ML - 3, top - 4, 3, ph + 8, '#f2fbff'); r(ML - 1, top - 2, 1, ph + 4, '#9fc3dc'); r(ML + PW, top - 4, 3, ph + 8, '#f2fbff'); r(ML + PW, top - 2, 1, ph + 4, '#9fc3dc');
      r(ML - 3, by, PW + 6, 3, '#f2fbff'); r(ML - 3, by + 3, PW + 6, 1, '#b99a63');
      // distance marks on the far deck
      for (const [m, t] of [[15, '15'], [25, '25'], [35, '15']]) { const x = X(m); r(x - 5, cy + 3, 10, 7, '#0b3a6e'); A.text(c, t, x - 3, cy + 4, '#ffd23f'); r(x, top - 4, 1, 2, '#e8433f'); r(x, by, 1, 3, '#e8433f'); }
      // blocks with lane numbers, touch pads at both walls
      for (let l = 8; l >= 1; l--) {
        const y = laneY(l), bx = ML - 15, b = 8;
        r(bx + 2, y - b + 3, 9, b, '#0b3a6e'); r(bx + 2, y - b + 3, 1, b, '#2f64b0'); r(bx + 1, y + 2, 11, 1, '#b99a63'); r(bx + 3, y + 1, 7, 1, '#08264a');
        r(bx - 1, y - b, 15, 3, '#f2fbff'); r(bx - 1, y - b + 2, 15, 1, '#a9c4d8'); r(bx - 2, y - b - 2, 3, 2, '#e8433f'); r(bx + 13, y - b, 1, 3, '#e8433f');
        r(bx - 13, y - 3, 8, 8, '#14213d'); r(bx - 12, y - 2, 6, 6, '#0b3a6e'); r(bx - 12, y + 5, 6, 1, '#b99a63'); A.text(c, l, bx - 10, y - 2, '#ffd23f'); // number plate behind the block
        r(ML, y - Math.floor(LH / 2) + 1, 1, LH - 2, '#ffd23f'); r(ML + PW - 1, y - Math.floor(LH / 2) + 1, 1, LH - 2, '#ffd23f');
        r(ML + PW + 5, y - 3, 7, 7, '#0b3a6e'); A.text(c, l, ML + PW + 7, y - 2, '#fff');
      }
      // things people leave by the pool
      if (bot > 10) {
        const o = LC.rng(31);
        for (let x = 20; x < ww - 20; x += 40 + o.int(0, 40)) {
          const y = Math.min(H - 8, by + 5 + (bot > 24 ? o.int(0, 5) : 0)), k = o.int(0, 4), col = o.pick(['#e8433f', '#3fae5a', '#1e9be0', '#8d6bd1', '#f08a3c']), dk = A.mix(col, '#14213d', 0.4);
          if (k === 0) { r(x, y, 12, 5, col); r(x + 1, y - 1, 10, 1, col); r(x, y + 4, 12, 1, dk); r(x + 4, y + 1, 4, 2, '#f2fbff'); }          // kickboard
          else if (k === 1) { r(x, y - 1, 11, 6, dk); r(x + 1, y - 2, 9, 5, col); r(x + 3, y - 4, 5, 1, '#14213d'); r(x + 3, y - 3, 1, 1, '#14213d'); r(x + 7, y - 3, 1, 1, '#14213d'); } // bag
          else if (k === 2) { r(x, y - 2, 3, 7, '#6fd3f5'); r(x, y - 4, 3, 2, '#f2fbff'); r(x + 5, y, 3, 5, col); r(x + 5, y - 2, 3, 2, '#f2fbff'); } // bottles
          else if (k === 3) { r(x, y, 14, 2, '#f2fbff'); r(x, y + 2, 14, 2, col); r(x, y + 4, 14, 1, dk); }                                        // towel
          else { r(x, y + 1, 4, 3, '#f2fbff'); r(x + 4, y, 4, 4, col); r(x + 9, y + 1, 4, 3, '#f2fbff'); r(x + 13, y, 4, 4, col); }                  // pull buoys
        }
      }
      const lineH = LH >= 14 ? 1 : 0;
      const floor = (x, y) => {
        const l = Math.floor(y / LH), dy = y - l * LH - Math.floor(LH / 2) - 2;
        if (x === 400 || x === 401) return (y & 3) < 2 ? 0x1784cc : -1;                       // 25 m tiles
        if (Math.abs(dy) <= 1 + (lineH && dy < 0 ? 1 : 0) && x >= 32 && x <= PW - 33) return Math.abs(x - 400) < 8 ? 0x0b3a6e : 0x135ba0;
        if (((x >= 32 && x < 36) || (x < PW - 32 && x >= PW - 36)) && Math.abs(dy) <= 4) return 0x135ba0; // the T
        if (x % 32 === 0) return 0x1b90d4; // tile seams every 2 m, so the bottom visibly slides past
        return -1;
      };
      const water = []; for (let f = 0; f < A.TN; f++) { const w = A.waterFrame(PW, ph, f, floor, 0), k = w.getContext('2d'); k.fillStyle = '#1677bb'; k.fillRect(0, 0, PW, 2); k.fillRect(0, 0, 2, ph); water.push(w); }
      const ropes = []; for (let i = 0; i <= 8; i++) { const w = A.makeCanvas(PW, 3), k = w.getContext('2d'); for (let x = 0; x < PW; x++) { const col = A.ropePixel(x, PPM, 50, ropeCol(i), '#f2fbff', '#e8433f'); k.fillStyle = col; k.fillRect(x, 0, 1, 1); k.fillStyle = A.mix(col, '#14213d', 0.25); k.fillRect(x, 1, 1, 1); k.fillStyle = '#1674b6'; k.fillRect(x, 2, 1, 1); } ropes.push(w); }
      const crowdH = Math.max(0, cy), rows = Math.ceil(crowdH / 8), shirts = [...new Set(S.map(s => s.ref.c1))];
      const crowd = rows ? A.crowdStrips(ww, rows, 7 + (simOpts.seed || 0) % 90, shirts.concat(shirts)) : null;
      art = { bg, water, ropes, crowd, crowdH, cy, by, ww, off: crowdH - rows * 8 - 6, sb: A.makeCanvas(1, 1) };
      sbT = 0;
    }
    function resize() {
      const rw = root.clientWidth, rh = root.clientHeight; if (!rw || !rh) return;
      land = true; root.classList.toggle('rv-small', land && rw < 900);
      let dpr = Math.max(1, Math.min(4, g.devicePixelRatio || 1)); if (stage.clientWidth * stage.clientHeight * dpr * dpr > 2.4e6) dpr = Math.max(1, dpr * 0.75);
      const pw = stage.clientWidth * dpr, ph = stage.clientHeight * dpr; if (pw < 8 || ph < 8) return;
      const k = Math.max(1, Math.min(Math.floor(pw / 170), Math.round(ph / 150)) || 1), w = Math.min(Math.ceil(pw / k), 1400), h = Math.max(110, Math.ceil(ph / k));
      if (w === W && h === H && art && K === k && cv._d === dpr) return;
      W = w; H = h; K = k; cv._d = dpr; cv.width = W * k; cv.height = H * k; cv.style.width = W * k / dpr + 'px'; cv.style.height = H * k / dpr + 'px'; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = false;
      LH = clamp(Math.floor((H - (H > 170 ? 52 : 44)) / 8), 9, 18); const rest = H - LH * 8; bot = clamp(Math.round(rest * 0.25), 8, 34); top = rest - bot;
      if (land) { const over = Math.ceil(68 * dpr / k); bot = 6; LH = clamp(Math.floor((H - over - bot) / 8), 11, 18); top = Math.max(over, Math.round((H - LH * 8) * 0.72)); bot = H - top - LH * 8; } // the 66 css px on top hold the clock and the timing bar
      build();
    }

    // ---------------------------------------------------------------- where everyone is
    // The arm nearest the viewer is the right arm on the way out and the left on the way back. True when the drawing starts on the other one.
    let firstArm = 'R'; const armSide = s => (s.stroke === 'free' || s.stroke === 'back') && (firstArm === 'R') !== ((s.dir > 0) !== (s.stroke === 'back')); // face up, the arms swap sides
    function place(v, dt, vdt) {
      const s = v.s, y = laneY(s.lane), lag = sim.lagOf(s);
      if (s.state !== v.st) { v.st = s.state; v.age = 0; } else v.age += dt;
      if (s.leg !== v.leg) { v.prev = { leg: v.leg, age: 0 }; v.leg = s.leg; } if (v.prev) { v.prev.age += dt; if (v.prev.age > 4) v.prev = null; }
      let d = s.dir > 0 ? s.x : 50 - s.x; if (s.state === 'swim' || s.state === 'under') d = Math.min(50, d + s.v * lag);
      let c = lenPx(d); v.y = y; v.h = 0; v.d = d;
      if (s.state === 'dive') { const e = s.phase, back = s.stroke === 'back'; c = lerp(back ? 9 : -7, lenPx(back ? 2.5 : 3.1), e); v.h = back ? 4 + 9 * Math.sin(Math.PI * Math.min(1, e * 1.08)) : lerp(17, 0, e * e) + 10 * Math.sin(Math.PI * e) * 0.8; }
      v.x = s.dir > 0 ? c : PW - c;
      // stroke cycle: follow the sim at normal speeds, slow the arms down when fast-forwarding so they stay readable
      let ph = s.phase; if (s === player && s.state === 'swim' && armSide(s)) ph = (ph + 0.5) % 1;
      if (speed <= 2 || s.state !== 'swim') { if (s.state === 'swim' && ph < v.ph - 0.5) v.cyc++; v.ph = ph; } else { v.ph += vdt; if (v.ph >= 1) { v.ph -= 1; v.cyc++; } }
    }
    function emit(v, vdt) {
      const s = v.s, dir = s.dir, x = v.x, y = v.y, hard = s.kicking ? 1.7 : 1, sp = clamp(s.v / 1.9, 0.4, 1.3);
      const p0 = v.last, p1 = v.ph, cross = q => p0 <= p1 ? p0 < q && p1 >= q : p0 < q || p1 >= q; v.last = p1;
      if (s.state === 'swim') {
        const st = s.stroke; v.em += vdt * (st === 'free' ? 44 : st === 'back' ? 24 : st === 'fly' ? 9 : 5) * hard * sp;
        while (v.em > 1) { v.em--; const jx = x - dir * (14 + rnd() * 5); spawn(1, jx, y + (rnd() - 0.4) * 5, -dir * 6, (rnd() - 0.5) * 6, 0.7 + rnd() * 0.9, 1 + (rnd() * 3 | 0)); if (st !== 'breast' && rnd() < 0.5 * hard) spawn(2, jx, y + rnd() * 2, -dir * (4 + rnd() * 10), (rnd() - 0.5) * 5, 1, 1, 1, 18 + rnd() * 22 * hard); }
        v.st4 = (v.st4 || 0) + vdt * 9 * sp * sp; while (v.st4 > 1) { v.st4--; spawn(4, x + dir * (rnd() * 26 - 10), y + (rnd() < 0.5 ? -5 : 5) + rnd() * 2 - 1, -dir * (26 + rnd() * 22), 0, 0.28 + rnd() * 0.2, 5 + (rnd() * 7 | 0)); }
        v.wk += vdt * 22 * sp; while (v.wk > 1) { v.wk--; v.side ^= 1; spawn(1, x - dir * (rnd() * 8 - 4), y + (v.side ? 3 : -3), -dir * 2, v.side ? 5 : -5, 0.9 + rnd() * 0.5, 2 + (rnd() * 2 | 0)); }
        const hit = (n, ox, oy, pw) => { for (let i = 0; i < n; i++) spawn(2, x + dir * (ox + rnd() * 3), y + oy + rnd() * 2, dir * (6 + rnd() * 14), (rnd() - 0.5) * 8, 1, 1, 1, (16 + rnd() * 22) * pw); };
        if (st === 'free' || st === 'back') { if (cross(st === 'free' ? 0.99 : 0.99)) hit(4 * hard | 0, 13, 1, 0.9); if (cross(0.49)) hit(3 * hard | 0, 13, -2, 0.9); }
        if (st === 'fly') { if (cross(0.93)) { hit(7, 12, 3, 1.1); hit(6, 12, -4, 1.1); } for (const k of [0.12, 0.62]) if (cross(k)) for (let i = 0; i < 9 * hard; i++) spawn(2, x - dir * (15 + rnd() * 3), y + rnd() * 3 - 1, -dir * (4 + rnd() * 14), (rnd() - 0.5) * 8, 1.2, rnd() < 0.3 ? 2 : 1, 1, 26 + rnd() * 34 * hard); }
        if (st === 'breast') { if (cross(0.3)) hit(3, 6, 1, 0.6); if (cross(0.55)) for (let i = 0; i < 8 * hard; i++) spawn(1, x - dir * (15 + rnd() * 4), y + (rnd() - 0.5) * 9, -dir * (6 + rnd() * 9), (rnd() - 0.5) * 4, 0.5 + rnd() * 0.5, 2 + (rnd() * 2 | 0)); }
      } else if (s.state === 'under') {
        v.em += vdt * 15; while (v.em > 1) { v.em--; const f = rnd() < 0.5; spawn(3, x + dir * (f ? 6 : -14), y + rnd() * 3 - 1, -dir * 4, -5 - rnd() * 4, 0.5 + rnd() * 0.6, rnd() < 0.3 ? 2 : 1); }
      }
    }

    // ---------------------------------------------------------------- drawing
    const blit = (im, x, y) => ctx.drawImage(im, snap(x) - camI - A.AX, snap(y) - A.AY);
    let camI = 0;
    function swimmerSprite(v) {
      const s = v.s, look_ = v.looks[0], L = s.dir < 0, back = s.stroke === 'back', fr = Math.floor(v.ph * 32) & 31;
      switch (s.state) {
        case 'block': case 'set': {
          if (back && s.leg === 0) { const p = s.state === 'set' ? Math.min(3, v.age * 7 | 0) : 0; blit(A.sprite(look_, 'backset', p, 4, false), 3, v.y + 2); return; }
          if (s.leg > 0 || s.state === 'set') { blit(A.sprite(look_, 'block', s.leg > 0 ? 3 : Math.min(3, v.age * 6 | 0), 4, false, { mode: 'set' }), -7, v.y - 8); return; }
          const sw = v.i % 3 === 0 ? 0 : Math.max(0, Math.sin(now * 5 + v.i)); blit(A.sprite(look_, 'block', Math.min(4, sw * 4 | 0), 8, false, { mode: 'ready' }), -7, v.y - 8); return;
        }
        case 'dive': { const p = s.phase; ctx.fillStyle = '#1677bb'; if (v.x > 6) ctx.fillRect(snap(v.x) - 9 - camI, v.y + 2, 18, 2); blit(A.sprite(look_, 'air', Math.min(15, p * 16 | 0), 16, false, { up: back }), v.x, v.y - v.h); return; }
        case 'under': {
          const deep = (4 * Math.min(1, v.age * 4 + 0.4) * (1 - ease((v.d - 8) / 5))); let im;
          if (s.stroke === 'breast') im = A.sprite(look_, 'pullout', fr, 32, L); else im = A.sprite(look_, 'dolphin', Math.floor(v.ph * 16) & 15, 16, L, back ? { up: true } : undefined);
          blit(im, v.x, v.y + (s.lane === 1 ? 1 : Math.max(1, deep))); return; // lane 1 stays clear of the near pool edge
        }
        case 'swim': blit(A.sprite(look_, s.stroke, fr, 32, L, s.stroke === 'free' ? { breath: v.cyc % 2 === 0 && !(totalM - s.dist < 8) } : undefined), v.x, v.y); return;
        case 'turn': {
          const flip = nextStroke(s) === s.stroke && (s.stroke === 'free' || back), dir = s.dir, p = s.phase, f = flip ? (p < 0.5 ? p * 1.15 : lerp(0.575, 1, (p - 0.5) * 2)) : (p < 0.5 ? p * 0.4 : lerp(0.2, 1, (p - 0.5) * 2));
          const fl = flip ? f : f < 0.72 ? 0 : lerp(0.62, 1, (f - 0.72) / 0.28), tuck = fl < 0.5 ? ease(fl / 0.32) : 1 - ease((fl - 0.6) / 0.4);
          blit(A.sprite(look_, flip ? 'flip' : 'open', Math.min(23, f * 24 | 0), 24, L), v.x + dir * 9 * tuck * (flip ? 1 : f < 0.72 ? 0 : 1), v.y + (fl > 0.5 ? 1 : 0)); return;
        }
        case 'done': {
          const win = placeOf(s) === 1 || (s === player && rec.pb && s.finish < rec.pb), mode = v.age < 0.5 ? 'hang' : win ? 'win' : v.age < 2.4 ? 'look' : 'hang';
          blit(A.sprite(look_, 'wall', Math.floor(now * (rm ? 2 : 6) + v.i) % 6, 6, L, { mode }), v.x, v.y + 1); return;
        }
        case 'dq': if (s.leg === 0 && s.dist < 1) blit(A.sprite(look_, 'block', 0, 8, false, { mode: 'ready' }), -24, v.y - 2); else blit(A.sprite(look_, 'wall', 0, 6, true, { mode: 'hang' }), REACH, v.y + 1);
      }
    }
    function nextStroke(s) { if (event.stroke !== 'im') return s.stroke; const q4 = totalM / 4, n = Math.floor((Math.round(s.dist / 50) * 50) / q4 + 0.001); return ['fly', 'back', 'breast', 'free'][Math.min(3, n)]; }

    function drawTeamOnDeck(v) { // relay team-mates
      if (v.looks.length < 2 || camI > 0) return; const s = v.s;
      const nx = s.leg + 1, onLeg = s.dist - s.leg * legM, soon = s.state !== 'block' && s.state !== 'set' && onLeg > legM - 25;
      for (let l = v.looks.length - 1; l >= nx; l--) {
        const next = l === nx && soon, set_ = next && onLeg > legM - 9;
        if (set_) blit(A.sprite(v.looks[l], 'block', 2, 4, false, { mode: 'set' }), -7, v.y - 8);
        else if (next) blit(A.sprite(v.looks[l], 'block', Math.min(4, Math.max(0, Math.sin(now * 6 + v.i)) * 4 | 0), 8, false, { mode: 'ready' }), -7, v.y - 8);
        else blit(A.sprite(v.looks[l], 'block', excite > 0.5 && !rm ? Math.floor(now * 6 + v.i + l) % 5 : 0, 8, false, { mode: 'ready' }), -19 - (l - nx) * 9, v.y - 2);
      }
      if (v.prev) blit(A.sprite(v.looks[v.prev.leg], 'wall', Math.floor(now * 5) % 6, 6, true, { mode: 'hang' }), REACH - 2, v.y + 3);
    }
    const helpers = S.length ? Array.from({ length: 8 }, (_, i) => ({ skin: R.int(0, 5), hair: R.int(0, 5), long: R() < 0.5, top: '#f2fbff', legs: '#2b3558', accent: '#1e9be0', sit: 1 })) : [];
    const teams = []; for (const s of S) if (!teams.some(t => t.c1 === s.ref.c1 && t.n === s.ref.team)) teams.push({ c1: s.ref.c1, c2: s.ref.c2, n: s.ref.team, mine: s.ref.mine });
    const coaches = teams.map((t, i) => ({ o: { skin: R.int(0, 5), hair: R.int(0, 5), long: R() < 0.5, top: t.c1, legs: '#2b3558', cap: R() < 0.4 ? t.c2 : undefined, clip: i % 2 === 0, accent: t.c2 }, x: [250, 290, 330, 370, 430, 470, 510, 550][(i * 5) % 8] + R.int(0, 3), ph: R() * 6 }));
    const mates = Array.from({ length: 11 }, (_, i) => { const t = teams[i % teams.length] || { c1: '#e8433f', c2: '#fff' }; return { o: { skin: R.int(0, 5), hair: R.int(0, 5), long: R() < 0.5, top: t.c1, legs: A.mix(t.c1, '#14213d', 0.7), accent: t.c2 }, x: 20 + i * 72 + R.int(0, 12), ph: R() * 6 }; });
    const pose = (ph, hot) => excite > hot ? (Math.sin(now * (rm ? 2 : 9) + ph) > 0 ? 2 : 3) : Math.sin(now * 1.3 + ph) > 0.4 ? 1 : 0;
    const drawPerson = (o, p, x, y, f) => ctx.drawImage(A.person(o, p, f), snap(x) - camI - 12, y - 28);

    function drawScoreboard() {
      if (land || art.crowdH < 22) return;
      const rows = clamp(Math.floor((art.crowdH - 14) / 7), 1, 8), sw = 82, sh = 12 + rows * 7;
      if (now - sbT > 0.12 || !sbT) {
        sbT = now; if (art.sb.width !== sw || art.sb.height !== sh) { art.sb.width = sw; art.sb.height = sh; } const c = art.sb.getContext('2d');
        c.fillStyle = '#050b1a'; c.fillRect(0, 0, sw, sh); c.fillStyle = '#2b3a63'; c.fillRect(1, 1, sw - 2, 1); c.fillStyle = '#0a1a14'; c.fillRect(2, 2, sw - 4, sh - 4);
        A.text(c, event.short.replace('medley', 'med').slice(0, 10), 4, 4, '#ffd23f'); const t = LC.fmt(sim.clock).slice(0, -1); A.text(c, t, sw - 4 - A.textW(t), 4, '#f2fbff');
        S.slice().sort((a, b) => placeOf(a) - placeOf(b)).slice(0, rows).forEach((s, i) => { const y = 11 + i * 7, me = s === player; if (sim.phase === 'blocks' || sim.phase === 'marks') s = S.slice().sort((a, b) => a.lane - b.lane)[i] || s; A.text(c, s.lane, 4, y, '#e8433f'); A.text(c, nameOf(s).slice(0, 8), 10, y, me ? '#ffd23f' : '#6fe39a'); const r = s.dq ? 'DQ' : s.finish != null ? LC.fmt(s.finish) : ''; if (r) A.text(c, r, sw - 4 - A.textW(r), y, '#f2fbff'); });
      }
      for (const wx of [78, 322]) { const x = wx - sw / 2 - camI; if (x < W && x > -sw) { ctx.fillStyle = '#0a1226'; ctx.fillRect(x + 8, 0, 3, 4); ctx.fillRect(x + sw - 11, 0, 3, 4); ctx.drawImage(art.sb, x, 1); } }
    }

    function draw() {
      const c = ctx, ox = -ML - camI; // world px -> screen
      c.drawImage(art.bg, ox, 0);
      if (ox > 0 || ox + art.ww < W) { c.fillStyle = '#e9d3a3'; if (ox > 0) c.fillRect(0, art.cy, ox, H); if (ox + art.ww < W) c.fillRect(ox + art.ww, art.cy, W, H); }
      // crowd, in slices so cheering runs along the stand like a wave
      if (art.crowd) {
        const y = art.off;
        for (let x = 0; x < art.ww; x += 16) {
          const sx = x + ox; if (sx < -16 || sx > W) continue; const n = Math.sin(x * 12.9 + 4.1) * 0.5 + 0.5, wave = Math.sin(now * (rm ? 1 : 2.6) - x * 0.03) * 0.25, hot = excite + wave > 0.35 + n * 0.55, f = hot ? 2 + (Math.floor(now * (rm ? 1.5 : 6) + n * 5) & 1) : Math.floor(now * (rm ? 0.5 : 1.4) + n * 7) & 1;
          c.drawImage(art.crowd[f], x, 0, 16, art.crowd[f].height, sx, y, 16, art.crowd[f].height);
        }
        // the deck edge hides the front row's feet
        c.fillStyle = '#0b3a6e'; c.fillRect(0, art.cy, W, 2); c.fillStyle = '#2f64b0'; c.fillRect(0, art.cy, W, 1);
        if (flash > 0 && !rm) { c.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) { const fx = rnd() * W | 0, fy = rnd() * (art.crowdH - 4) | 0; if (rnd() < 0.3) { c.fillRect(fx, fy - 1, 1, 3); c.fillRect(fx - 1, fy, 3, 1); } } }
        drawScoreboard();
      }
      for (const k of coaches) drawPerson(k.o, pose(k.ph, 0.5), k.x + Math.sin(now * 0.5 + k.ph) * 3, top - 4 - (excite > 0.5 && !rm ? snap(Math.abs(Math.sin(now * 7 + k.ph))) : 0), Math.cos(now * 0.5 + k.ph) < 0);
      for (const jy of [2, 5, 7]) drawPerson({ skin: jy % 5, hair: jy % 4, top: '#f2fbff', legs: '#f2fbff', accent: '#e8433f', clip: 1 }, now * 0.7 + jy & 1, PW + 26, laneY(jy) + 6, true);
      // water
      { const wt = now * (rm ? 3 : 7), w0 = Math.floor(wt); c.drawImage(art.water[w0 % A.TN], -camI, top); c.globalAlpha = wt - w0; c.drawImage(art.water[(w0 + 1) % A.TN], -camI, top); c.globalAlpha = 1; } // frames melt into each other
      if (player && !player.dq) { c.fillStyle = 'rgba(242,251,255,0.13)'; c.fillRect(-camI, top + (8 - player.lane) * LH + 2, PW, LH - 2); } // the player's lane is a shade brighter
      // foam and bubbles lie under the swimmers
      for (const p of P) { if (p.k !== 1 && p.k !== 3 && p.k !== 4) continue; const u = p.t / p.d, x = snap(p.x) - camI; if (x < -14 || x > W) continue; if (p.k === 4) { c.fillStyle = u < 0.5 ? '#bfeafb' : '#6fd3f5'; c.fillRect(x, Math.round(p.y), p.w, 1); continue; } c.fillStyle = p.k === 1 ? FC[Math.min(4, u * 5 | 0)] : BC[Math.min(2, u * 3 | 0)]; const w = p.k === 1 ? Math.max(1, Math.round(p.w * (1 - u * 0.5))) : p.w; c.fillRect(x, Math.round(p.y), w, p.k === 3 ? p.w : 1); }
      // lanes, far to near
      for (let l = 8; l >= 0; l--) {
        const y = top + (8 - l) * LH + (l === 8 ? 1 : l === 0 ? -3 : 0);
        c.drawImage(art.ropes[l], -camI, y + (l && l < 8 && !rm ? snap(0.5 + 0.5 * Math.sin(now * 1.8 + l * 1.7)) : 0));
        if (!l) break; const v = byLane[l]; if (!v) continue;
        if (camI < 0) drawPerson(helpers[l - 1], Math.sin(now + l) > 0 ? 1 : 0, -47, v.y + 5);
        const st = v.s.state;
        if ((st === 'swim' || st === 'under') && l > 1) { c.fillStyle = '#1677bb'; const x = snap(v.x) - camI; c.fillRect(x - 11, v.y + 6, 20, 1); if (LH > 11) c.fillRect(x - 7, v.y + 7, 14, 1); }
        drawTeamOnDeck(v); swimmerSprite(v); if (l === 1 && (st === 'under' || st === 'turn')) c.drawImage(art.bg, 0, art.by, art.ww, 4, ox, art.by, art.ww, 4); // keep the pool edge in front of deep swimmers
        if (st === 'swim') { // broken line of foam where the body meets the water
          const x = snap(v.x) - camI, d = v.s.dir, k = Math.floor(now * 10); c.fillStyle = '#f2fbff'; for (let i = 0; i < 5; i++) if ((i * 5 + k) % 3) c.fillRect(x + d * (8 - i * 5) - (k + i & 1), v.y + 3 - (i === 0 ? 1 : 0), 2, 1);
        }
      }
      for (const p of P) { if (p.k !== 2) continue; const x = snap(p.x) - camI; if (x < -3 || x > W) continue; c.fillStyle = p.w > 1 || p.t < 0.25 ? '#ffffff' : '#c4ecfb'; c.fillRect(x, snap(p.y - p.z), p.w, p.w); }
      drawPace(); drawGhost(); drawFlags(80); drawFlags(PW - 80);
      if (bot >= 22) for (const m of mates) { const p = pose(m.ph, 0.42); drawPerson(m.o, p, m.x, H - 1 + (bot > 27 ? -1 : 4) - (p > 1 && !rm ? snap(Math.abs(Math.sin(now * 8 + m.ph)) * 2) : 0), m.x > camI + W / 2); }
      drawTags();
    }
    function drawPace() { // record lines sweep up and down the pool, as on a broadcast
      if (sim.phase !== 'racing') return; const c = ctx, y0 = top, y1 = top + LH * 8;
      let used = [];
      for (const p of pace) {
        const d = p.dist(sim.clock); if (d >= totalM) continue; const n = Math.floor(d / 50), out = n % 2 === 0, e = lenPx(d - n * 50) + 9, x = snap(out ? e : PW - e) - camI; if (x < -12 || x > W + 12) continue;
        c.fillStyle = p.col; for (let y = y0; y < y1; y++) if ((y + (now * 14 | 0)) % 6 < 4) c.fillRect(x, y, 1, 1);
        const w = A.textW(p.name) + 4; let lx = x - (w >> 1); for (const [u, uw] of used) if (lx < u + uw + 2 && lx + w + 2 > u) lx = lx + w / 2 < u + uw / 2 ? u - w - 2 : u + uw + 2; used.push([lx, w]); c.fillStyle = '#0a1226'; c.fillRect(lx - 1, y1 + 1, w + 2, 9); c.fillStyle = p.col; c.fillRect(lx, y1 + 2, w, 7); A.text(c, p.name, lx + 2, y1 + 3, A.lum(p.col) > 0.55 ? '#14213d' : '#ffffff');
      }
    }
    function drawFlags(x) {
      const sx = x - camI; if (sx < -8 || sx > W + 8) return; const c = ctx, y0 = top - 19, y1 = art.by - 11, cols = ['#e8433f', '#ffd23f', '#f2fbff', '#3fae5a'];
      c.fillStyle = '#c3d0de'; c.fillRect(sx, y0, 1, 16); c.fillRect(sx - 1, top - 4, 3, 1); c.fillStyle = '#f2fbff'; for (let y = y0; y < y1; y += 2) c.fillRect(sx, y, 1, 1);
      for (let y = y0 + 3, i = 0; y < y1 - 3; y += 7, i++) { const f = !rm && Math.sin(now * 3 + i) > 0 ? 1 : 0; c.fillStyle = cols[i % 4]; c.fillRect(sx + 1, y, 1, 4); c.fillRect(sx + 2, y + f, 1, 3); c.fillRect(sx + 3, y + 1 + f, 1, 1); }
      c.fillStyle = '#c3d0de'; c.fillRect(sx, y1, 1, 14); c.fillStyle = '#8496ad'; c.fillRect(sx - 1, y1 + 13, 3, 1);
    }
    function drawTags() {
      const c = ctx, intro = sim.phase === 'blocks' || sim.phase === 'marks';
      if (intro) for (const v of vis) { // who is in which lane
        const n = nameOf(v.s).slice(0, 14), w = A.textW(n) + 6, x = 36 - camI, y = v.y - 4, me = v.s === player; c.fillStyle = '#14213d'; c.fillRect(x, y, w + 4, 9); c.fillStyle = v.s.ref.c1; c.fillRect(x + 1, y + 1, 3, 7); c.fillStyle = me ? '#ffd23f' : v.s.ref.mine ? '#24518a' : '#0b3a6e'; c.fillRect(x + 5, y + 1, w - 2, 7); A.text(c, n, x + 7, y + 2, me ? '#14213d' : '#f2fbff');
      } else if (land) for (const v of vis) { // place and name swim along behind each swimmer
        const s = v.s, me = s === player, n = nameOf(s).slice(0, 14), t = s.dq ? 'DQ' : s.finish != null ? LC.fmt(s.finish) : '', nw = A.textW(n), w = 10 + nw + 4 + (t ? A.textW(t) + 4 : 0), y = v.y - 4;
        const done = s.finish != null, gap = done ? 17 : 30, early = s.state === 'block' || s.state === 'set' || s.state === 'dive' || (s.dist - s.leg * legM < 9 && s.state === 'under'), back = early ? Math.max(v.x, 6) + 26 : s.dir > 0 ? v.x - gap - w : v.x + gap, x = snap(clamp(back - camI, 1, W - w - 1));
        c.fillStyle = '#0a1226'; c.fillRect(x, y, w, 9); c.fillStyle = s.ref.c1; c.fillRect(x + 1, y + 1, 7, 7); A.text(c, s.dq ? '-' : placeOf(s), x + 3, y + 2, A.lum(s.ref.c1) > 0.5 ? '#14213d' : '#ffffff');
        c.fillStyle = me ? '#ffd23f' : s.ref.mine ? '#24518a' : '#14213d'; c.fillRect(x + 9, y + 1, w - 10, 7); A.text(c, n, x + 11, y + 2, me ? '#14213d' : '#f2fbff'); if (t) A.text(c, t, x + 15 + nw, y + 2, me ? '#14213d' : '#ffd23f');
      } else for (const v of vis) { // live place, pinned to the left edge
        const s = v.s, y = v.y - 4, me = s === player, t = s.dq ? 'X' : s.place; c.fillStyle = '#14213d'; c.fillRect(0, y, 9, 9); c.fillStyle = me ? '#ffd23f' : s.ref.mine ? '#3fa3ea' : '#f2fbff'; c.fillRect(1, y + 1, 7, 7); c.fillStyle = s.ref.c1; c.fillRect(0, y + 1, 1, 7); A.text(c, t, 3, y + 2, '#14213d');
        if (s.finish != null) { const f = LC.fmt(s.finish), w = A.textW(f); c.fillStyle = '#14213d'; c.fillRect(10, y, w + 4, 9); A.text(c, f, 12, y + 2, me ? '#ffd23f' : '#f2fbff'); }
      }
      const f = player_ || vis[S.indexOf(focusOf())]; if (!f || f.s.dq) return;
      const st = f.s.state, onDeck = st === 'block' || (st === 'set' && f.s.stroke !== 'back'), h = onDeck ? (f.s.leg || st === 'set' ? 30 : 41) : st === 'dive' ? 16 + f.h : st === 'done' || st === 'set' ? 24 : st === 'under' ? 6 : f.s.stroke === 'breast' && st === 'swim' ? 12 : 10;
      const x = snap(onDeck ? -7 : f.x + (st === 'swim' || st === 'under' ? f.s.dir * 6 : 0)) - camI, y = Math.max(1, snap(f.y - h - (rm ? 0 : Math.abs(Math.sin(now * 4)) * 1.4)));
      const cue = watching() ? null : sim.cue, mini = cue && cue.lo != null && !(cue.kind === 'under' && !cue.held); // the timing bar again, small, right where you are looking
      if (mini) { const bw = 40, bx = snap(clamp(x - bw / 2, 2, W - bw - 2)), by = snap(f.y + LH / 2 - 4), z = (a, b, col) => { c.fillStyle = col; c.fillRect(bx + snap(a * bw), by, snap((b - a) * bw), 4); }; c.fillStyle = '#050b1a'; c.fillRect(bx - 1, by - 1, bw + 2, 6); z(0, 1, '#2b4a80'); z(cue.lo, cue.hi, '#ffd23f'); if (cue.phi) z(cue.plo, cue.phi, '#fff6c9'); const mx = bx + snap(cue.t * bw); c.fillStyle = '#050b1a'; c.fillRect(mx - 2, by - 2, 4, 8); c.fillStyle = '#ffffff'; c.fillRect(mx - 1, by - 2, 2, 8); }
      if (now < popUntil) { const w = A.textW(popTxt) + 6, px = snap(clamp(x - w / 2, 1, W - w - 1)), py = y - 22 - Math.min(3, (popUntil - now < 1 ? 1 - (popUntil - now) : 0) * 4); c.fillStyle = '#0a1226'; c.fillRect(px, snap(py), w, 11); c.fillStyle = popCol; c.fillRect(px + 1, snap(py) + 1, w - 2, 9); A.text(c, popTxt, px + 3, snap(py) + 3, popCol === '#ffd23f' ? '#14213d' : '#ffffff'); }
      c.fillStyle = '#14213d'; for (let i = 0; i < 4; i++) c.fillRect(x - 4 + i, y - 1 + i, 9 - i * 2, 3); c.fillStyle = hot ? '#fff6c9' : '#ffd23f'; c.fillRect(x - 3, y, 7, 1); for (let i = 0; i < 3; i++) c.fillRect(x - 2 + i, y + 1 + i, 5 - i * 2, 1); c.fillStyle = '#fff0a8'; c.fillRect(x - 3, y, 7, 1);
    }
    const byLane = []; vis.forEach(v => { byLane[v.s.lane] = v; });

    function drawMap() {
      const c = mctx; c.fillStyle = '#050b1a'; c.fillRect(0, 0, 54, 19); c.fillStyle = '#1e9be0'; c.fillRect(1, 1, 52, 17); c.fillStyle = '#157fbd'; for (let i = 0; i < 8; i += 2) c.fillRect(1, 2 + i * 2, 52, 2);
      const a = clamp(camI / PW * 50, 0, 50), b = clamp((camI + W) / PW * 50, 0, 50); c.fillStyle = '#6fd3f5'; c.fillRect(2 + Math.round(a), 0, Math.round(b - a), 1); c.fillRect(2 + Math.round(a), 18, Math.round(b - a), 1);
      for (const v of vis) { const s = v.s; if (s === player || s.dq) continue; c.fillStyle = s.ref.mine ? '#ffd23f' : '#f2fbff'; c.fillRect(1 + Math.round(clamp(v.x / PW * 50, 0, 50)), 2 + (8 - s.lane) * 2, 2, 1); }
      if (player_) { const x = 1 + Math.round(clamp(player_.x / PW * 50, 0, 50)), y = 2 + (8 - player.lane) * 2; c.fillStyle = '#14213d'; c.fillRect(x - 1, y - 1, 5, 4); c.fillStyle = Math.floor(now * 5) & 1 ? '#ffd23f' : '#e8433f'; c.fillRect(x, y, 3, 2); }
    }

    // ---------------------------------------------------------------- HUD
    function hud() {
      const t = LC.fmt(sim.clock); setTxt(clockEl, t); setCls(clockEl, 'rv-long', t.length > 7);
      const f = focusOf();
      if (now - hudT > 0.18) {
        hudT = now; const left = totalM - f.dist, splitting = now < splitUntil, note = splitting ? splitTxt : f.finish != null ? 'Finished' : f.dq ? 'Disqualified' : event.relay ? `Leg ${f.leg + 1} of 4` : event.stroke === 'im' ? LC.STROKES[f.stroke] : left > 0 ? `${Math.ceil(left)} m to go` : '';
        const key = Math.floor(f.dist) + '|' + note, cl = splitting && splitUp != null ? splitUp ? ' class="rv-up"' : ' class="rv-dn"' : ''; if (distEl._k !== key) { distEl._k = key; distEl.innerHTML = `${Math.floor(f.dist)} / ${totalM} m<small${cl}>${esc(note)}</small>`; }
        const ord = S.slice().sort((a, b) => placeOf(a) - placeOf(b)), n = root.clientHeight > 480 ? 8 : 4; let list = ord.slice(0, n); if (player && !list.includes(player)) list = ord.slice(0, n - 1).concat(player);
        const racing = sim.phase === 'racing' || sim.phase === 'done', ld = ord[0], h = !racing ? ord.sort((a, b) => a.ref.target - b.ref.target).filter(s => s !== player).slice(0, player ? n - 1 : n).map(s => `<div class="rv-cell${s.ref.mine ? ' rv-mine' : ''}"><b>${s.lane}</b><span>${esc(nameOf(s))}</span></div>`).concat(player ? `<div class="rv-cell rv-me"><b>${player.lane}</b><span>${esc(swim && !event.relay ? 'You' : nameOf(player))}</span></div>` : '').join('') : list.map(s => { const gap = s === ld ? (s.finish != null ? LC.fmt(s.finish) : '') : s.dq ? 'DQ' : s.finish != null ? '+' + (s.finish - ld.finish).toFixed(2) : '+' + (Math.max(0, ld.finish != null ? sim.clock - ld.finish + (totalM - s.dist) / 1.8 : (ld.dist - s.dist) / Math.max(1.5, s.v))).toFixed(1); return `<div class="rv-cell${s === player ? ' rv-me' : s.ref.mine ? ' rv-mine' : ''}"><b>${placeOf(s)}</b><span>${esc(nameOf(s))}</span><i>${gap}</i></div>`; }).join('');
        if (leadEl._h !== h) { leadEl._h = h; leadEl.innerHTML = h; }
        crowdSnd(clamp(excite, 0, 1)); drawMap(); if (!swim) findBattle(ord);
      }
      const bn = now < bannerUntil ? banner._txt : ''; setCls(banner, 'rv-show', !!bn); if (bn) setTxt(banner, bn);
      setCls(root, 'rv-watch', watching());
      if (!player) { setTxt(labEl, sim.phase === 'racing' ? battle || 'Watching' : ''); return; }
      const e = player.energy; if (Math.abs((enBar._e ?? -1) - e) > 0.004) { enBar._e = e; enBar.style.transform = `scaleX(${e.toFixed(3)})`; }
      setCls(enEl, 'rv-low', e < 0.2 || player.tiedUp); setCls(enEl, 'rv-mid', e >= 0.2 && e < 0.45 && !player.tiedUp);
      if (!swim) return coachHud();
      const r = sim.rhythm; if (Math.abs((rhBar._e ?? -1) - r) > 0.01) { rhBar._e = r; rhBar.style.transform = `scaleX(${r.toFixed(3)})`; rhBar.style.backgroundColor = r > 0.75 ? '#ffd23f' : '#1e9be0'; }
      setTxt(rateEl, player.state === 'swim' ? (sim.tempo < 0.96 ? 'Sprint' : sim.tempo < 1.12 ? 'Race' : 'Easy') : '');
      cueHud();
    }
    function coachHud() {
      const over = !!player.dq || player.finish != null || sim.phase !== 'racing', cur = sim.calls[sim.calls.length - 1], active = cur && cur.on && !over ? cur.type : '';
      for (const [b, t] of [[padL, 'hold'], [padR, 'go']]) { const off = over || !!active || !sim.callsLeft; if (b.disabled !== off) b.disabled = off; setCls(b, 'rv-on', active === t); }
      const gp = sim.goPower, gw = over ? 'attack' : player.tiedUp ? 'no energy' : gp < 0.75 ? 'too early' : gp < 1.1 ? 'attack' : gp < 1.35 ? 'strong' : 'now!', hw = active === 'hold' ? 'saving' : sim.banked > 0.5 ? 'power saved' : player.tiedUp ? 'recover' : 'save power';
      if (padR._g !== gw) { padR._g = gw; padR.innerHTML = `GO!<small>${gw}</small>`; setCls(padR, 'rv-now', gw === 'now!'); setCls(padR, 'rv-dull', gw === 'too early' || gw === 'no energy'); } if (padL._g !== hw) { padL._g = hw; padL.innerHTML = `HOLD<small>${hw}</small>`; }
      const key = sim.callsLeft + ''; if (countEl._k !== key) { countEl._k = key; countEl.innerHTML = Array.from({ length: sim.callsMax }, (_, i) => `<i class="${i < sim.callsLeft ? 'rv-full' : ''}"></i>`).join(''); }
      drawPlan(); const prog = (player.dist - player.leg * legM) / legM; let h = '', cl = '';
      if (now < labUntil) { h = labTxt; cl = labCls; } else if (player.dq) { h = 'Disqualified'; cl = 'sw-bad'; } else if (player.finish != null) h = `${ORD[player.place]} in ${LC.fmt(player.finish)}`;
      else if (sim.phase !== 'racing') h = 'Watch, and pick your moment'; else if (player.tiedUp && sim.callsLeft && !active) { h = 'Out of energy! Hold'; cl = 'sw-bad'; }
      else if (battle) h = battle; else if (sim.callsLeft && !active && prog > 0.7 && prog < 0.93 && player.energy > (1 - prog) * 1.35 + 0.04) h = 'Plenty left. Time to go?'; else h = player.rate ? `Stroke rate ${Math.round(player.rate)}` : '';
      setTxt(labEl, h); if (labEl._c !== cl) { labEl._c = cl; labEl.className = 'sw-lab ' + cl; }
    }
    const EC = ['#6fd3f5', '#3fae5a', '#f0a020', '#e8433f'];
    function drawPlan() { // effort bars that fill as the race goes
      const e = sim.efforts, k = player.leg + e.join(''); if (planEl._k !== k) { planEl._k = k; planEl.innerHTML = e.map(v => `<i style="height:${25 + v * 25}%"><u style="background:${EC[v]}"></u></i>`).join(''); }
      const p = clamp((player.dist - player.leg * legM) / legM, 0, 1) * e.length; [...planEl.children].forEach((n, i) => { const v = clamp(p - i, 0, 1).toFixed(2); if (n._v !== v) { n._v = v; n.firstChild.style.transform = `scaleX(${v})`; } setCls(n, 'rv-cur', p >= i && p < i + 1 && player.finish == null); });
    }
    function findBattle(ord) { // two swimmers side by side with the wall coming up
      if (now < battleT) return; const was = battle; battle = ''; if (sim.phase !== 'racing' || ord[0].dist < totalM * 0.6) return;
      for (let i = 0; i < 3; i++) { const a = ord[i], b = ord[i + 1]; if (b && !b.dq && a.finish == null && b.dist > totalM * 0.6 && a.dist - b.dist < 0.35) { battle = `Battle for ${ORD[i + 1]}: ${nameOf(a)} v ${nameOf(b)}`; battleT = now + (battle === was ? 0.5 : 2.5); return; } }
    }
    let homeT = 0; let hot = false;
    const TXT = { relay: ['Wait for the touch', 'WAIT', 'watch the wall'], wait: ['Wait for the beep', 'Wait', ''], off: ['Keep holding', 'HOLD', 'keep holding'], go: ['Dive! Press and hold', 'DIVE', 'and hold'], flipping: ['Keep holding', 'HOLD', 'to kick'], flip: ['Press to flip, then hold', 'FLIP', 'then hold'], wall: ['Press to turn, then hold', 'TURN', 'then hold'], kick: ['Let go to kick', 'LET GO', 'to kick'], touch: ['Reach for the wall', 'TOUCH', ''], reaching: ['Reaching', 'TOUCH', ''] };
    let wallTick = 9;
    function wallHud(c) { // the wall counts down before the buttons change
      const w = c && c.wall != null ? c.wall : null, turn = !!c && (c.kind === 'flip' || c.kind === 'wall' || c.kind === 'touch');
      setCls(cueEl, 'sw-near', w != null); setCls(cueEl, 'sw-turn', turn); if (w == null) { wallTick = 9; return; }
      wallEl.style.transform = `scaleX(${clamp(w / 12, 0, 1).toFixed(3)})`; const k = w > 9 ? 3 : w > 7 ? 2 : w > 5 ? 1 : 0; if (k < wallTick) { wallTick = k; if (k) snd('tap'); }
    }
    function cueHud() { // timing bar and pads say the same thing in two places
      if (sim.auto) { hot = false; wallHud(null); setTxt(labEl, player.finish != null ? `${ORD[placeOf(player)]} in ${LC.fmt(player.finish)}` : 'On autopilot'); if (labEl._c !== '') { labEl._c = ''; labEl.className = 'sw-lab'; } for (const p of [padL, padR]) { if (p._w !== 'auto') { p._w = 'auto'; p.innerHTML = 'AUTO<small>tap to swim</small>'; } setCls(p, 'sw-next', false); setCls(p, 'sw-hot', false); } return; }
      const c = sim.cue, pop_ = now < labUntil && !(sim.cue && sim.cue.wall != null && sim.cue.kind !== 'stroke' && sim.cue.kind !== 'kick'); wallHud(c); let lab = '', l = ['LEFT', ''], r = ['RIGHT', ''], nl = false, nr = false; hot = false;
      if (c) {
        const tx = TXT[c.kind] || TXT.wait;
        if (c.kind === 'stroke') { hot = c.t >= c.lo && c.t <= c.hi; nl = !c.side || c.side === 'L'; nr = !c.side || c.side === 'R'; if (c.both) { l = r = ['BOTH', c.stroke === 'breast' ? 'to pull' : 'together']; } const nm = { free: 'Free', back: 'Back', breast: 'Breast', fly: 'Fly' }[c.stroke]; lab = c.first ? `${nm}: ${c.both ? 'press both' : 'left and right'}` : (event.stroke === 'im' ? nm + ': ' : '') + (c.both ? c.stroke === 'breast' ? 'glide, then pull' : 'both arms' : c.side === 'L' ? 'left' : 'right'); lab = lab[0].toUpperCase() + lab.slice(1); }
        else if (c.kind === 'under') { hot = c.held && c.t >= c.lo && c.t <= c.hi; nl = nr = true; const w = !c.held ? ['UP', ''] : hot ? ['LET GO', 'to swim'] : c.t > c.hi ? ['LET GO', 'too long'] : ['HOLD', 'to kick']; l = r = w; lab = !c.held ? 'Coming up' : hot ? 'Let go now' : 'Hold to kick underwater'; }
        else { nl = nr = c.kind !== 'wait' && c.kind !== 'relay'; hot = c.kind === 'go' || c.kind === 'off' || c.kind === 'flipping' || (c.lo != null && c.t >= c.lo && c.t <= c.hi); l = r = [tx[1], tx[2]]; lab = tx[0]; if (c.soon) { nl = nr = false; l = r = ['WAIT', 'stop tapping']; lab = c.kind === 'touch' ? 'Get ready to touch' : c.kind === 'flip' ? 'Get ready to flip' : 'Get ready to turn'; } }
        if (c.wall != null && (c.kind === 'stroke' || c.kind === 'kick')) lab = `${c.end ? 'Finish' : 'Wall'} in ${Math.ceil(c.wall)} m`;
        const z = c.lo != null; setCls(barEl, 'sw-tempo', c.kind === 'stroke');
        const key = z ? [c.lo, c.hi, c.plo ?? 0, c.phi ?? 0].map(v => v.toFixed(2)).join() : ''; if (barEl._k !== key) { barEl._k = key; const put = (e, a, b) => { e.style.left = a * 100 + '%'; e.style.width = (b - a) * 100 + '%'; }; put(zoneEl, c.lo || 0, c.hi || 0); put(bestEl, c.plo || 0, c.phi || 0); }
        markEl.style.visibility = z ? 'visible' : 'hidden'; if (z) markEl.style.transform = `translateX(${(c.t * barEl.clientWidth).toFixed(1)}px)`;
      } else if (onDeck() && !player.dq) { const n = i => player.ref.legs ? player.ref.legs[i].name.split(/\s+/).pop() : 'A teammate'; const k = sim.myLeg - player.leg; lab = k > 1 ? `${n(player.leg)} is swimming` : k === 1 ? 'You are next' : 'Your leg is done'; l = r = k > 0 ? ['WAIT', k === 1 ? 'you are next' : `you swim ${ORD[sim.myLeg + 1]}`] : ['DONE', 'cheer them on']; markEl.style.visibility = 'hidden';
      } else { if (player.dq) { lab = 'Disqualified'; l = r = ['OUT', '']; } else lab = player.finish != null ? `${ORD[placeOf(player)]} in ${LC.fmt(player.finish)}` : ''; markEl.style.visibility = 'hidden'; }
      setTxt(labEl, pop_ ? labTxt : lab); const cl = pop_ ? labCls : ''; if (labEl._c !== cl) { labEl._c = cl; labEl.className = 'sw-lab ' + cl; }
      for (const [p, w, n] of [[padL, l, nl], [padR, r, nr]]) { const k = w.join('|'); if (p._w !== k) { p._w = k; p.innerHTML = w[0] + (w[1] ? `<small>${w[1]}</small>` : ''); } setCls(p, 'sw-next', n); setCls(p, 'sw-hot', n && hot); }
    }
    const LOOKS = { perfect: ['sw-good', '#ffd23f'], good: ['sw-ok', '#27793b'], early: ['sw-bad', '#c22f35'], late: ['sw-bad', '#c22f35'], bad: ['sw-bad', '#c22f35'], missed: ['sw-bad', '#c22f35'] };
    function feedback(e) {
      if (!e.text) return; const [cls, col] = LOOKS[e.quality] || LOOKS.good; labTxt = e.text; labCls = cls; labUntil = now + (e.moment === 'stroke' ? 0.5 : 1.1);
      if (e.moment !== 'stroke') { popTxt = e.text.toUpperCase().replace(/[^A-Z0-9 .!]/g, ''); popCol = col; popUntil = now + 1.2; snd(e.quality === 'perfect' ? 'perfect' : e.quality === 'good' ? 'coin' : 'bad'); } else snd('bad');
    }
    function say(t, s) { banner._txt = t; bannerUntil = now + s; }

    const stroke = () => { if (Au && set.sound !== false) Au.play(sim.rhythm > 0.75 ? 'stroke2' : 'stroke'); };
    function events() {
      for (const e of sim.drain()) {
        const v = e.lane != null ? byLane[e.lane] : null, mine = v && v.s === player, vol = !v || mine;
        if (e.type === 'stroke' && mine) { if (sim.log.taps === 1 || player.phase === 0) firstArm = e.side; v.last = 0; if (g.navigator && navigator.vibrate) { try { navigator.vibrate(8); } catch (x) { /* optional */ } } if (speed <= 2) stroke(); }
        else if (e.type === 'quality' && mine) { if (!sim.auto) feedback(e); }
        else if (e.type === 'call' && mine) { const n = nameOf(player); feedback({ quality: e.call === 'go' && (e.tired || e.worth < 0.7) ? 'bad' : 'perfect', moment: 'call', text: e.call === 'go' ? (e.tired ? 'Nothing left!' : e.worth > 1.3 ? 'Perfect timing!' : e.worth < 0.7 ? 'Too early!' : `${n} goes!`) : e.tired ? `${n} settles` : 'Long strokes' }); }
        else if (e.type === 'kick') { stroke(); v.last = 0; }
        else if (e.type === 'warn') sim.auto || feedback({ quality: 'bad', moment: 'up', text: 'Let go! 15 m is close' });
        else if (e.type === 'false' && e.relay && !e.dq) snd('bad');
        else if (e.type === 'false' && e.dq) { snd('bad'); say('Disqualified', 3); }
        else if (e.type === 'false') { falseAt = now; snd('bad'); const f = el('sw-false', 'div', '<b>False start</b><span>Wait for the beep, then press and hold.</span>'); root.appendChild(f); }
        else if (e.type === 'marks') { say('Take your marks', 5); snd('whistle'); exTarget = 0.05; }
        else if (e.type === 'beep') { bannerUntil = 0; snd('beep'); exTarget = 0.42; flash = 0.8; }
        else if (e.type === 'splash') { place(v, 0, 0); burst(v.x + 13, v.y, 22, 1.05, 1); if (vol) snd('splash'); }
        else if (e.type === 'breakout') burst(v.x + v.s.dir * 9, v.y, 7, 0.6, v.s.dir);
        else if (e.type === 'turn') { const wx = v.s.dir > 0 ? PW - 5 : 5; burst(wx, v.y, 12, 0.75, -v.s.dir); if (vol) snd('turn'); }
        else if (e.type === 'exchange') { if (vol) say(swim && player.ref.playerLeg === e.leg ? 'Your leg!' : 'Leg ' + (e.leg + 1), 1.4); }
        else if (e.type === 'split' && v) { if (v.s === focusOf()) { const sp = v.s.splits, n = sp.length; splitTxt = `${LC.fmt(sp[n - 1])}${n > 1 ? ' (' + (sp[n - 1] - sp[n - 2]).toFixed(1) + ')' : ''}`; const pp = pace[0], g1 = pp && pp.splits[n - 1] != null ? sp[n - 1] - pp.splits[n - 1] : null; splitUp = g1 == null ? null : g1 < 0; if (g1 != null) splitTxt = `${LC.fmt(sp[n - 1])} ${g1 < 0 ? '-' : '+'}${Math.abs(g1).toFixed(2)}`; splitUntil = now + 4; } }
        else if (e.type === 'finish') { const right = v.s.dir > 0; burst(right ? PW - 5 : 5, v.y, placeOf(v.s) === 1 ? 20 : 10, 0.8, right ? -1 : 1); const p1 = placeOf(v.s) === 1; cheerT = p1 ? 4 : Math.max(cheerT, 2); if (p1) snd('cheer'); if (mine) snd(p1 ? 'win' : 'splash'); }
        else if (e.type === 'record') say('World record!', 4);
        else if (e.type === 'dry' && mine) feedback({ quality: 'bad', moment: 'energy', text: 'Tying up!' });
      }
    }

    // ---------------------------------------------------------------- input
    const L = []; const on = (t, n, f, o) => { t.addEventListener(n, f, o); L.push([t, n, f, o]); };
    const stop = e => { if (e.cancelable) e.preventDefault(); };
    const fingers = new Map(), padOf = { L: padL, R: padR };
    const down = (id, side) => { if (board || fingers.has(id)) return; if (Au) Au.unlock(); fingers.set(id, side); setCls(padOf[side], 'sw-down', true); if (paused) return; if (!swim) { if (sim.call(side === 'L' ? 'hold' : 'go')) events(); return; } if (sim.auto) { keyOn = false; setAuto(false); fingers.set(id, side); setCls(padOf[side], 'sw-down', true); const c = sim.cue; if (c && (c.kind === 'under' || c.kind === 'flipping')) sim.press(side); return; } sim.press(side); events(); };
    const up = id => { const side = fingers.get(id); if (!side) return; fingers.delete(id); if (![...fingers.values()].includes(side)) setCls(padOf[side], 'sw-down', false); if (![...fingers.values()].includes(side)) { if (swim) { sim.release(side); events(); } } };
    root.querySelectorAll(swim ? '[data-pad]' : '.sw-pad').forEach(e => on(e, 'pointerdown', x => { stop(x); down(x.pointerId, e.dataset.pad); }));
    on(g, 'pointerup', e => up(e.pointerId)); on(g, 'pointercancel', e => up(e.pointerId));
    on(root, 'contextmenu', stop); on(root, 'selectstart', stop); on(root, 'dragstart', stop);
    const KEYS = { ArrowLeft: 'L', a: 'L', A: 'L', f: 'L', F: 'L', ArrowRight: 'R', d: 'R', D: 'R', j: 'R', J: 'R', ' ': 'R' };
    on(g, 'keydown', e => { const s = KEYS[e.key]; if (!s || board || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; stop(e); down('k' + s, s); });
    on(g, 'keyup', e => { const s = KEYS[e.key]; if (s) up('k' + s); });
    function setSpeed(x) { speed = x; spB.forEach(b => { const o = +b.dataset.s === x; b.classList.toggle('rv-on', o); b.setAttribute('aria-pressed', o); }); }
    spB.forEach(b => on(b, 'click', () => { if (Au) Au.unlock(); snd('tap'); setSpeed(+b.dataset.s); b.blur(); }));
    function setAuto(o) { sim.auto = o; setSpeed(1); fingers.clear(); setCls(padL, 'sw-down', false); setCls(padR, 'sw-down', false); setCls(autoB, 'rv-on', o); autoB.setAttribute('aria-pressed', o); say(o ? 'Autopilot' : 'You have it!', 1); }
    if (autoB) { on(autoB, 'click', () => { snd('tap'); keyOn = false; setAuto(!sim.auto); autoB.blur(); }); if (opt.auto) setCls(autoB, 'rv-on', true); if (tutor) autoB.style.display = 'none'; }
    // pause menu
    if (!swim) { padL.innerHTML = 'HOLD<small>save energy</small>'; padR.innerHTML = 'GO!<small>attack</small>'; }
    let menu = null, readyT = 0; // a breath to get your thumbs back in place
    const ready = () => { if (swim && !sim.auto && !tutBox && sim.mine && sim.phase === 'racing' && player.finish == null) { readyT = 1.3; say('Get ready', 1.3); } if (sim.steady) sim.steady(0.9); };
    const setPause = o => { paused = o || !!(tutBox && !tutLive); if (menu) { menu.remove(); menu = null; } if (!o) return;
      for (const id of [...fingers.keys()]) up(id); menu = el('rv-menu');
      const add = (t, f) => { const b = el('rv-btn', 'button', t); b.type = 'button'; b.addEventListener('click', () => { snd('tap'); f(); }); menu.appendChild(b); };
      add('Resume', () => { setPause(false); ready(); }); if (!tutor) add('Skip to result', () => { setPause(false); skip(); }); add(tutor ? 'Skip tutorial' : opt.practice ? 'Back to menu' : 'Leave race', () => { setPause(false); if (tutor || !opt.onQuit) opt.onDone && opt.onDone(null, false); else opt.onQuit(); });
      root.appendChild(menu); crowdSnd(0); };
    on(pauseB, 'click', () => { if (!board && !falseAt) { const m = menu; setPause(!m); if (m) ready(); } pauseB.blur(); });
    on(document, 'visibilitychange', () => { hidden = document.hidden; last = 0; if (hidden) { crowdSnd(0); for (const id of [...fingers.keys()]) up(id); if (swim && !sim.auto && !board && !tutor && sim.phase !== 'done') setPause(true); } });
    let ro = null; if (g.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(root); ro.observe(stage); } on(g, 'resize', resize);

    // ---------------------------------------------------------------- results
    function skip() { if (board) return; if (sim.falseStart) { restart(); return; } byHand = false; if (swim) sim.auto = true; let i = 0; while (sim.phase !== 'done' && i++ < 60000) sim.step(0.25); sim.drain(); showBoard(); }
    // Where the race was won or lost, from what every lane really did
    function coachBreakdown(res) {
      const r = res.find(x => x.coach); if (!r || !player || r.time == null) return '';
      const rival = res.find(x => x !== r && x.time != null); if (!rival) return '';
      const won = r.place === 1, per = event.relay ? legM / 50 : Math.max(1, Math.ceil(r.splits.length / 8)), seg = (x, i) => x.splits[Math.min(i + per, x.splits.length) - 1] - (i ? x.splits[i - 1] : 0), bars = [];
      for (let i = 0; i < r.splits.length; i += per) bars.push([event.relay ? player.ref.legs[i / per].name.split(/\s+/).pop() : event.stroke === 'im' && per === totalM / 200 ? ['Fly', 'Back', 'Breast', 'Free'][i / per] : `${(i + per) * 50} m`, seg(r, i) - seg(rival, i)]);
      const big = Math.max(0.3, ...bars.map(b => Math.abs(b[1]))), sg = v => (v < 0 ? '-' : '+') + Math.abs(v).toFixed(2), cls = v => v <= 0 ? 'rv-good' : 'rv-poor';
      const mk = sim.marks(), me = mk.find(m => m.lane === r.lane), rank = (f, v) => mk.filter(m => f(m) != null && f(m) < v - 1e-6).length + 1, sum = a => a.reduce((x, y) => x + y, 0), facts = [], c = r.coach;
      let sRank = 0, tRank = 0;
      if (me.to15) { sRank = rank(m => m.to15, me.to15); facts.push(['Start to 15 m', `${me.to15.toFixed(2)}, ${sRank === 1 ? 'fastest' : ORD[sRank] + ' fastest'}`, sRank <= 3 ? 'rv-good' : sRank > 5 ? 'rv-poor' : '']); }
      const full = mk.filter(m => m.turns.length === me.turns.length); if (me.turns.length) { const t = sum(me.turns), b = Math.min(...full.map(m => sum(m.turns))); tRank = full.filter(m => sum(m.turns) < t - 1e-6).length + 1; facts.push([me.turns.length > 1 ? 'Turns' : 'Turn', tRank === 1 ? 'Best in the field' : `${(t - b).toFixed(2)} lost to the best`, tRank <= 3 ? 'rv-good' : tRank > 5 ? 'rv-poor' : '']); }
      if (event.relay) facts.push(['Exchanges', c.exchange > 0.02 ? `${c.exchange.toFixed(2)} won` : c.exchange < -0.02 ? `${(-c.exchange).toFixed(2)} given away` : 'As practiced', c.exchange > 0.02 ? 'rv-good' : c.exchange < -0.02 ? 'rv-poor' : '']);
      else { const v = c.plan + c.tired; facts.push(['Race plan', v >= 0.03 ? `${v.toFixed(2)} won` : v <= -0.03 ? `${(-v).toFixed(2)} lost` : 'About even', v >= 0.03 ? 'rv-good' : v <= -0.03 ? 'rv-poor' : '']); }
      for (const k of c.calls) facts.push([`${k.type === 'go' ? 'Go' : 'Hold'} at ${k.at} m`, k.gain >= 0.01 ? `${k.gain.toFixed(2)} won` : k.tired ? 'Too late, tank empty' : `${(-k.gain).toFixed(2)} spent, energy saved`, k.gain >= 0.01 ? 'rv-good' : k.tired ? 'rv-poor' : '']);
      if (!c.calls.length) facts.push(['Calls', 'None used', 'rv-poor']);
      if (!event.relay) facts.push(['Energy', c.dryAt != null ? c.dryAt >= totalM - 6 ? 'Empty right at the wall' : `Ran out at ${c.dryAt} m` : c.left > 0.12 ? `${Math.round(c.left * 100)}% unused` : 'Nearly all used', c.dryAt != null && c.dryAt < totalM * 0.93 ? 'rv-poor' : c.left > 0.2 ? 'rv-poor' : 'rv-good']);
      const worst = bars.reduce((a, b) => b[1] > a[1] ? b : a), wi = bars.indexOf(worst), early = c.dryAt != null && c.dryAt < totalM * 0.9;
      const tip = won && !early ? (r.time < (rec.pb || 0) ? 'A win and a best time. Write that plan down.' : 'A win. Whatever you did, do it again.') : early ? 'Next time: save more for the end, or train Distance.' : !event.relay && c.dryAt == null && c.left > 0.2 ? 'Next time: push harder. There was more in there.' : Math.max(sRank, tRank) >= 6 ? 'To train: Technique, for faster starts and turns.' : worst[1] <= 0 ? 'To train: nothing obvious. That was a clean race.' : wi === 0 && !event.relay ? 'To train: Sprint, for more early speed.' : wi >= bars.length / 2 && totalM > 100 ? 'To train: Distance, to hold on at the end.' : `Lost most on ${worst[0]}.`;
      return `<div class="rv-bd"><h3>Race breakdown<small>${won ? 'v 2nd' : 'v winner'}</small></h3><div class="rv-next">${esc(tip)}</div><div style="padding:5px 0">${bars.map(([n, v]) => { const w = Math.min(50, Math.abs(v) / big * 50); return `<div class="rv-bar2"><span>${esc(n)}</span><div><i style="${v <= 0 ? 'right:50%' : 'left:50%'};width:${w.toFixed(1)}%;background:${v <= 0 ? '#3fae5a' : '#e8433f'}"></i></div><b class="${cls(v)}">${sg(v)}</b></div>`; }).join('')}</div>${facts.map(([a, b, k]) => `<div class="rv-fact"><span>${a}</span><b class="${k}">${b}</b></div>`).join('')}</div>`;
    }
    function breakdown(res, raw) {
      if (!swim) return coachBreakdown(res); const r = res.find(x => x.swim); if (!r || r.time == null || !r.swim.taps) return ''; const w = { ...r.swim, flips: r.swim.flips.filter(q => q !== 'auto') }, rows = [], W1 = { perfect: 'Perfect', good: 'Good', early: 'Too far out', late: 'Jammed', missed: 'Missed', none: 'No reach' }, cl = q => q === 'perfect' || q === 'good' ? 'rv-good' : 'rv-poor';
      rows.push(['Reaction', r.reaction == null ? '-' : r.reaction.toFixed(2), r.reaction <= 0.68 ? 'rv-good' : r.reaction > 0.78 ? 'rv-poor' : '']);
      if (sim.im) { const N = { fly: 'Fly', back: 'Back', breast: 'Breast', free: 'Free' }; for (const p of w.per) { const c = p.taps ? p.good / p.taps : 0; rows.push([`${N[p.stroke]} strokes`, `${Math.round(c * 100)}% in the zone`, c > 0.9 ? 'rv-good' : c < 0.75 ? 'rv-poor' : '']); } const ub = w.per.filter(p => p.up).length, fb = w.flips.filter(q => q === 'perfect' || q === 'good').length; rows.push(['Breakouts', `${ub} of 4 in the gold`, ub >= 3 ? 'rv-good' : ub < 2 ? 'rv-poor' : ''], ['Turns', `${fb} of ${w.flips.length} good`, fb === w.flips.length ? 'rv-good' : fb < 2 ? 'rv-poor' : '']); }
      else { w.ups.forEach((u, i) => w.ups.length < 5 && rows.push([i ? 'Breakout after turn' : 'First breakout', `${u.toFixed(1)} m`, u >= 8 && u <= 12 ? 'rv-good' : 'rv-poor']));
      if (w.flips.length < 4) w.flips.forEach(q => rows.push(['Turn', W1[q], cl(q)])); else { const k = w.flips.filter(q => cl(q) === 'rv-good').length; rows.push(['Turns', `${k} of ${w.flips.length} good`, k >= w.flips.length * 0.8 ? 'rv-good' : 'rv-poor']); } }
      if (W1[w.touch]) rows.push(['Finish', W1[w.touch] || '-', cl(w.touch)]);
      if (!sim.im) rows.push(['Strokes in the zone', `${Math.round(w.clean * 100)}%`, w.clean > 0.9 ? 'rv-good' : w.clean < 0.75 ? 'rv-poor' : '']);
      if (!sim.im) rows.push(['Tempo', w.gap ? `${w.gap.toFixed(2)} s a stroke` : '-', '']);
      rows.push(['Energy', w.dry != null ? `Ran out at ${w.dry} m` : `${Math.round(w.left * 100)}% left`, w.dry != null && w.dry < totalM * 0.9 ? 'rv-poor' : w.left > 0.2 ? 'rv-poor' : 'rv-good']);
      const badTurn = w.flips.find(q => q !== 'perfect' && q !== 'good');
      const weak = sim.im && w.per.filter(p => p.taps).sort((a, b) => a.good / a.taps - b.good / b.taps)[0];
      const tip = weak && weak.good / weak.taps < 0.75 ? { fly: 'Fly cost you. Both thumbs land together, about once a second.', back: 'Back cost you. It is slower than free, so wait for the gold.', breast: 'Breast cost you. Pull, let go to kick, then be patient in the glide.', free: 'Free cost you. Keep the taps even when you are tired.' }[weak.stroke] : w.dry != null && w.dry < totalM * 0.9 ? 'You went out too fast. Tap later in the zone for the first half.' : w.clean < 0.75 ? `Work on timing. ${w.early > w.late ? 'You are tapping too soon.' : 'You are tapping too late.'}` : badTurn ? 'The turn cost you. Watch the marker, then press and keep holding.' : w.ups.some(u => u < 7.5) ? 'Hold longer off the walls. Kicking under is faster than swimming.' : w.ups.some(u => u > 12.8) ? 'Let go sooner off the walls. You are running out of breath.' : w.left > 0.2 ? 'You had more to give. Speed up your taps in the last 25.' : w.bestRhythm < 0.75 ? 'Keep your taps even. Rhythm makes every stroke faster.' : w.touch !== 'perfect' && w.touch !== 'good' ? 'Time that last reach. It wins close races.' : r.time < (rec.pb || 1e9) ? opt.practice && !/National/.test(opt.subtitle || '') ? 'That was a great swim. Try a tougher field.' : 'That was a great swim.' : 'Clean race. Now shave the edges.';
      if (raw) return { tip, rows };
      return `<div class="rv-bd"><h3>Your race<small>${LC.fmt(r.time)}</small></h3><div class="rv-next">${esc(tip)}</div>${rows.map(([a, b, k]) => `<div class="rv-fact"><span>${a}</span><b class="${k}">${b}</b></div>`).join('')}</div>`;
    }
    function showBoard() {
      if (board || !alive) return; const res = sim.results(), best = res.find(r => r.time != null); crowdSnd(0.12);
      const mineR = swim && res.find(r => r.swim); if (mineR && byHand && mineR.time != null) mineR.track = { t: mineR.time, every, trace: track.slice() };
      if (opt.noBoard) { board = el('rv-gone'); opt.onDone(res, true, { ...(breakdown(res, true) || {}), splits: mineR ? mineR.splits : [] }); return; }
      const splitHtml = (r, ref) => {
        if (event.relay && r.legs && ref.legs) return r.legs.map((l, i) => `<span><b>${esc(ref.legs[i].name.split(/\s+/).pop())}</b> ${LC.fmt(l.time)}</span>`).join('');
        let sp = r.splits || []; if (sp.length < 2) return r.reaction != null ? `<span><b>Reaction</b> ${r.reaction.toFixed(2)}</span>` : ''; const st = sp.length > 8 ? 2 : 1, out = [];
        for (let i = st - 1; i < sp.length; i += st) out.push(`<span><b>${(i + 1) * 50}</b> ${LC.fmt(sp[i] - (i >= st ? sp[i - st] : 0))}</span>`); return out.join('');
      };
      const tags = (r, ref) => { if (r.time == null) return ''; let t = ''; const w = rec.wr || event.wr; if (w && r.time < w) t += '<span class="rv-tag rv-wr">WR</span>'; if (rec.mr && r.time < rec.mr) t += '<span class="rv-tag">MR</span>'; if (rec.tr && ref.mine && r.time < rec.tr) t += '<span class="rv-tag">TR</span>'; const pb = ref.pb ?? (ref.player ? rec.pb : null); if (pb && r.time < pb) t += '<span class="rv-tag">PB</span>'; return t; };
      board = el('rv-board'); board.setAttribute('role', 'dialog'); board.setAttribute('aria-label', 'Results');
      const bd = breakdown(res); board.innerHTML = `<div class="${bd ? 'rv-two' : ''}"><div class="rv-top"><h2>${esc(opt.title || event.name)}</h2><p>${esc(opt.subtitle || 'Results')}</p></div><div class="rv-tbl">${res.map(r => { const ref = S.find(s => s.lane === r.lane).ref, sp = ref.mine ? splitHtml(r, ref) : ''; return `<div class="rv-row${ref.player ? ' rv-me' : ref.mine ? ' rv-mine' : ''}"><div class="rv-pl">${r.place && r.place <= 3 ? `<img alt="${ORD[r.place]}" src="${A.iconURL('medal ' + ['gold', 'silver', 'bronze'][r.place - 1], 2)}">` : r.place || '-'}</div><div class="rv-ln" style="background:${/^#[0-9a-f]{3,8}$/i.test(ref.c1) ? ref.c1 : '#0b3a6e'};color:${A.lum(ref.c1) > 0.6 ? '#14213d' : '#fff'}">${r.lane}</div><div class="rv-who"><div>${esc(event.relay ? ref.team || ref.name : ref.name)}</div><small>${esc(event.relay ? (ref.legs || []).map(l => l.name.split(/\s+/).pop()).join(', ') : ref.team || '')}</small></div><div class="rv-tm">${r.dq ? 'DQ' : LC.fmt(r.time)}${tags(r, ref)}<small>${r.dq ? esc(r.dq) : r.place > 1 && best ? '+' + (r.time - best.time).toFixed(2) : ''}</small></div>${sp ? `<div class="rv-splits">${sp}</div>` : ''}</div>`; }).join('')}</div>${bd}${opt.practice ? '<div class="sw-btns"><button type="button" class="rv-btn sw-menu">Menu</button><button type="button" class="rv-btn rv-cont">Race again</button></div>' : '<button type="button" class="rv-btn rv-cont">Continue</button>'}</div>`;
      root.appendChild(board); const meRow = board.querySelector('.rv-me'); if (meRow) { const o = meRow.offsetTop + meRow.offsetHeight - (board.clientHeight - 84); if (o > 0) board.scrollTop = o + 12; } const b = board.querySelector('.rv-cont'); const t0 = performance.now(); let used = false; const fin = again => () => { if (used || performance.now() - t0 < 600) return; used = true; snd('tap'); if (opt.onDone) opt.onDone(res, again); }; on(b, 'click', fin(true)); if (opt.practice) on(board.querySelector('.sw-menu'), 'click', fin(false)); if (opt.onResult) opt.onResult(res);
    }

    // ---------------------------------------------------------------- main loop
    const clampPlain = c => clamp(c, -ML, Math.max(-ML, PW + MR - W));
    function frame(t) {
      if (!alive) return; raf = requestAnimationFrame(frame); if (hidden) return;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t; if (board) return; now += dt;
      if (paused) { if (art) draw(); return; }
      if (tutor) tutorial();
      if (readyT > 0) { readyT -= dt; if (sim.steady) sim.steady(0.9); }
      if (!paused && readyT <= 0) { let adv = dt * (watching() ? speed : 1) * tutSlow; if (player && !tutor && (player.finish != null || player.dq) && sim.phase === 'racing') { homeT += dt; if (homeT > 2.5) adv = Math.max(adv, dt * 8); } while (adv > 1e-9) { const x = Math.min(0.25, adv); sim.step(x); adv -= x; } }
      keyMoments(); trackSwim();
      if (falseAt && now - falseAt > 1.7) { restart(); return; }
      const f = focusOf(); if (speed > 1 && !watching()) setSpeed(1);
      if (set.autoSlow !== false && watching() && !slowed && totalM > 100 && f.dist >= totalM - 50) { slowed = true; if (speed > 1) { setSpeed(1); say('Last 50', 1.5); } }
      const vdt = dt * tutSlow * Math.min(speed, 2.4); events(); for (const v of vis) { place(v, dt * speed, vdt); emit(v, vdt); }
      stepParticles(vdt || 0);
      // mood of the stand
      flash = Math.max(0, flash - dt); cheerT = Math.max(0, cheerT - dt);
      if (sim.phase === 'racing') { const lead = Math.max(...S.map(s => s.dq ? 0 : s.dist)), left = totalM - lead; exTarget = left <= 0 ? 0.8 : left < 25 ? lerp(1, 0.5, left / 25) : totalM > 200 ? 0.28 : 0.4; } else if (sim.phase === 'done') exTarget = 0.6;
      excite += ((cheerT > 0 ? Math.max(1, exTarget) : exTarget) - excite) * Math.min(1, dt * 3);
      // camera
      const fv = vis[S.indexOf(f)], pre = sim.phase === 'blocks' || sim.phase === 'marks', deck = f.state === 'block' || f.state === 'set'; let fx = deck ? -7 : fv.x;
      if (watching() && player && sim.phase === 'racing' && !deck) { // share the picture with the leader, or cut to them now and then
        const ldr = S.reduce((a, b) => !b.dq && placeOf(b) < placeOf(a) ? b : a), lx = vis[S.indexOf(ldr)].x;
        if (ldr === f || ldr.finish != null) cutTo = null; else if (Math.abs(lx - fv.x) < W * 0.5) { fx = lerp(fv.x, lx, 0.5); cutTo = null; }
        else { if (now > cutT) { cutTo = cutTo ? null : ldr; cam = clampPlain((cutTo ? lx : fv.x) - W / 2); camV = 0; cutT = now + (cutTo ? 3.5 : 12); } if (cutTo) fx = lx; }
      }
      // The camera glides at the swimmer's average speed, so the surge of each stroke shows on the swimmer, not on the whole pool
      const dirn = f.finish != null || f.state === 'turn' ? 0 : f.dir; look += (dirn * W * (deck ? 0.2 : 0.12) - look) * Math.min(1, dt * 1.8);
      const lo = -ML, hi = PW + MR - W, clampCam = c => hi < lo ? (lo + hi) / 2 : clamp(c, lo, hi), want = clampCam(fx + look - W / 2), k1 = (pre ? 9 : 26) * Math.max(1, speed), k2 = 2 * Math.sqrt(k1);
      for (let n = Math.max(1, Math.ceil(dt * 120 * Math.sqrt(speed))), h = dt / n; n > 0; n--) { camV += ((want - cam) * k1 - camV * k2) * h; cam += camV * h; } // a soft, critically damped spring
      cam = clampCam(cam);
      camI = snap(cam);
      if (art) draw(); hud();
      if (sim.phase === 'done') { doneAt = doneAt || now; if (now - doneAt > 2.6) showBoard(); }
    }
    // guided races: each step shows once, when its moment comes. A live step slows the race instead of stopping it.
    const seen = new Set(); let tutBox = null;
    function tutorial() {
      if (tutLive && tutLive.until(sim, player)) { tutBox.remove(); tutBox = tutLive = null; tutSlow = 1; }
      if (tutBox) return;
      const st = tutor.find(x => !seen.has(x) && x.when(sim, player)); if (!st) return; seen.add(st);
      tutBox = el('sw-tut' + (st.until ? ' sw-live' : ''), 'div', `<b>${st.title}</b><span>${st.text}</span>${st.until ? '' : '<button type="button" class="rv-btn">Got it</button>'}`); root.appendChild(tutBox);
      if (st.until) { tutLive = st; tutSlow = st.slow || 0.5; return; }
      paused = true; for (const id of [...fingers.keys()]) up(id);
      tutBox.querySelector('button').addEventListener('click', () => { snd('tap'); if (Au) Au.unlock(); tutBox.remove(); tutBox = null; paused = false; });
    }
    // Key moments: you swim the start, the middle and the finish of a long race; the autopilot takes the lengths between
    let keyOn = !!opt.key && swim && !event.relay && totalM >= 400, keyWarn = false;
    const KEYS_ = keyOn ? [[0, 70], [totalM / 2 - 5, totalM / 2 + 65], [totalM - 105, totalM + 9]] : [];
    function keyMoments() {
      if (!keyOn || sim.phase !== 'racing' || player.finish != null || player.dq) return;
      const d = player.dist, inKey = KEYS_.some(([a, b]) => d >= a && d < b), next = KEYS_.find(k => k[0] > d), ok = player.state === 'swim';
      if (inKey && sim.auto && ok) { setAuto(false); keyWarn = false; say(d > totalM - 110 ? 'Last 100, go!' : 'You swim!', 1.6); snd('whistle'); }
      else if (!inKey && !sim.auto && ok) { setAuto(true); setSpeed(8); say('Autopilot', 1); }
      else if (sim.auto && next && !keyWarn && next[0] - d < 12) { keyWarn = true; setSpeed(1); say('Get ready', 2.2); }
    }
    let current = null; function restart() { api.destroy(); current = run(container, { ...simOpts, seed: (simOpts.seed || 1) + 1 }, opt); }
    setSpeed(1); resize(); if (!art) requestAnimationFrame(resize); raf = requestAnimationFrame(frame);

    const api = { sim, probe: () => ({ cam: camI, x: player_ ? snap(player_.x) - camI : 0, y: player_ ? player_.y : 0, k: K, state: player.state, d: player.dist, riv: vis.filter(v => v !== player_).map(v => [v.s.state, snap(v.x)]) }), destroy() { if (current) current.destroy(); if (!alive) return; alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect(); for (const [t, n, fn, o] of L) t.removeEventListener(n, fn, o); L.length = 0; if (Au) Au.crowd(0); root.remove(); art = null; } };
    return api;
  }

  // ---------------------------------------------------------------- tutorials
  const at = d => (s, p) => p.dist >= d, cue = (k, x) => s => { const c = s.cue; return !!c && c.kind === k && (!x || x(c)); };
  const DIVE = { when: s => s.phase === 'blocks', title: 'The start', text: 'When you hear the beep, press either side and keep holding.' };
  const UNDER = { when: (s, p) => p.state === 'under' && p.dist < 45, until: (s, p) => p.state !== 'under', slow: 0.45, title: 'Kick underwater', text: 'Holding kicks you along. Let go when the marker reaches the gold.' };
  const STEPS = {
    swim: [DIVE, UNDER,
      { when: cue('stroke', c => c.first), title: 'Swim', text: 'Tap left, right, left, right. Each tap is one arm. Tap when the marker is in the colored zone.' },
      { when: at(24), title: 'Tempo', text: 'Early in the zone is fast but tiring. Late saves energy. Even taps build rhythm, and rhythm is free speed.' },
      { when: at(41), title: 'The turn', text: 'The top bar counts down to the wall. When the buttons say WAIT, stop tapping. Press in the gold to flip, then keep holding to kick.' },
      { when: at(70), title: 'Energy', text: 'The bar at the top right is your tank. If it runs out you slow right down, so save some for the last 25.' },
      { when: at(92), title: 'The finish', text: 'Stop when it says WAIT. Then press once in the gold to reach for the wall.' }],
    strokes: [DIVE,
      { when: cue('stroke', c => c.stroke === 'fly' && c.first), title: 'Butterfly', text: 'Press both sides together, about once a second. Wait for the colored zone each time.' },
      { when: at(42), title: 'Medley walls', text: 'When the buttons say WAIT, stop. Press once in the gold to touch, then keep holding to push off and kick.' },
      { when: cue('stroke', c => c.stroke === 'back' && c.first), title: 'Backstroke', text: 'Left, right, like freestyle but a little slower.' },
      { when: cue('stroke', c => c.stroke === 'breast' && c.first), title: 'Breaststroke', text: 'Press both sides to pull. Let go to kick. Then glide and wait for the zone.' },
      { when: cue('stroke', (c) => c.stroke === 'free' && c.first), title: 'Freestyle', text: 'Back to left, right. Give it everything that is left in the tank.' }],
    coach: [
      { when: s => s.phase === 'blocks', title: 'Your swimmer is up', text: 'You set the plan before the race. The colored blocks at the top right show the effort for each part.' },
      { when: at(30), title: 'Energy', text: 'The green bar is the tank. Hard efforts drain it. An empty tank is slow.' },
      { when: at(70), title: 'Hold', text: 'Press HOLD now. Long, easy strokes save energy and make your next GO stronger.' },
      { when: at(105), title: 'Speed', text: 'The buttons along the top speed up the race. It slows down again for the last 50.' },
      { when: at(152), title: 'Go!', text: 'The red button shows what a GO is worth. Early is weak. Late, next to a rival, is best. Press it when it says strong or now!' }]
  };
  function tutorial(container, kind, o) {
    o = o || {}; const coach = kind === 'coach', id = kind === 'strokes' ? 'M200im' : coach ? 'M200free' : 'M100free', simOpts = LC.makeField(id, 'easy', 7), me = simOpts.lanes.find(l => l.player);
    const six = simOpts.lanes.find(l => l.lane === 6); if (six && six !== me) { six.lane = me.lane; me.lane = 6; simOpts.lanes.sort((x, y) => x.lane - y.lane); } // clear of the text box
    if (coach) Object.assign(me, { name: 'Sam Rivers', efforts: [2, 1, 1, 2], trust: 80, target: LC.EVENTS[id].wr * 1.17 });
    return run(container, simOpts, { mode: coach ? 'coach' : 'swim', title: LC.EVENTS[id].short, subtitle: 'Tutorial', difficulty: 'easy', settings: o.settings || {}, steps: STEPS[kind] || STEPS.swim, onDone: r => o.onDone && o.onDone(r) });
  }
  LC.RaceView = { run, tutorial };
})(typeof window !== 'undefined' ? window : globalThis);
