// LC.Career: swimmer mode. You are one swimmer from summer league to the Games. Pure functions over a plain JSON state S. No DOM.
/* ------------------------------------------------------------------------------------------------------------
API (functions take S first, change it and return a result object. All safe to call with anything; {ok:false, why} when not allowed)

FLOW  phase 'week'      : answer inbox (optional), train(S,id) once, then the meet if currentMeet(S) (startMeet), then advanceWeek(S).
      phase 'meet'      : loop { r = nextRace(S); if(!r) break; finishRace(S, results) or quickRace(S) }  then finishMeet(S) -> 'week', or 'offseason' after the last meet
      phase 'offseason' : endSeason(S) -> 'offers'
      phase 'offers'    : offers(S) (often []), takeOffer(S, i|null) -> 'week' of the next season. Or retire(S) when canRetire(S) -> 'over'
      phase 'over'      : show S.career (the career summary). Nothing else to do.
      A season has 10 weeks, with meets in weeks 2, 4, 6, 8, 10. The last one is the big one.

newCareer({first,last,sex:'M'|'F',skin,hair,main:'free|back|breast|fly|im',build:'sprint'|'allround'|'distance',difficulty:'easy'|'normal'|'hard',seed}) -> S
S = {mode:'swim', v:1, difficulty, season (1..), week (1-10), phase, stage 0-7,
     me:{id:'me',first,last,sex,age,skin,hair,main,build,free,back,breast,fly,speed,endur,tech,pot, pb:{[eventId]:seconds}},   ratings carry decimals: round for display
     team:{name,short,c1,c2}, energy 0-100, mood 0-100, school 0-100 or null (after college), fame 0-100,
     trained:bool (this week), schedule:[{id,name,place,level,week,big,kind,done,result?:{medals,pbs,text}}],
     inbox:[{id,from,title,text,choices:[{label,hint}],done,reply?}]   newest first; unanswered ones expire after 3 weeks,
     rivals:[{id,first,last,name,sex,skin,hair,age,main,build,strokes:[..],line,team:{name,short,c1,c2},w,l,last?:{event,won,season}, ...ratings}]   w = times YOU beat them
     trophies:[{season,meet,big,event,place,time,relay?}] (top 3s), history:[{season,age,stage,stageName,team,medals:{g,s,b},pbs,best:{event,time},text}],
     record:{races,wins,g,s,b,gamesGold,gamesMedals,games (number of Games swum)}, gamesTeam:[eventIds]|null, meetRun, lastMeet (finishMeet result), lastSeason, career}

stageName(i)              -> 'Summer league','Club','Sectionals','Junior nationals','College','Nationals','National team','The Games'      STAGES = that list
goals(S)                  -> up to 3 {text, progress 0-1, done}
cuts(S)                   -> up to 5 {event, best|null, cut, next:'Sectionals', hit} for your best events, best chance first. One cut hit = you move up after the meet.
                             At stage 3 and 4 next is 'Nationals'. At stage 6-7 it is the time that should make the Games team / win a medal.
trainOptions(S)           -> [{id:'sprint'|'distance'|'stroke'|'walls'|'gym'|'rest', label, hint, up:[stat], energy:-n|+n}]
train(S,id)               -> {ok, missed?:bool, gains:[{stat,delta}], text}    ok:false when already trained. missed: low School cost you the practice
                             stat is one of free back breast fly speed endur tech.   STATS {key:label}
advanceWeek(S)            -> {ok, messages:[text], why?}   ok:false when this week's meet is still waiting. Not trained yet = a light week
currentMeet(S)            -> null | {id,name,place,level (stage number),week,big,kind,max,note?,relays:[eventIds], events:[{id,seed,rank,cutFor?,cut?}]}   the meet of THIS week if not done
                             seed = your entry time (best time, or an estimate when S.me.pb has none), rank = expected place on paper, cutFor + cut = stage and time of a cut you do not have yet
nextMeet(S)               -> the next meet still to come this season (same shape as schedule items) or null
suggestEntries(S)         -> [ids]
startMeet(S, ids)         -> {ok, why}      1 to max individual events; relays are added by the coach
nextRace(S)               -> null | {event, round:'Heat'|'Final'|'Timed final', relay:bool, simOpts:{event,seed,lanes,difficulty}, subtitle, records:{pb,wr},
                             index (1..), total, lane, seed, playerLeg?, rival?:{id,name,w,l,line}}      same answer until the race is finished
                             (Final rounds are added to total only when you get through)
finishRace(S,results)     -> {event, round, place, of, time, dq, pb:bool, before:previous best|null, made?:bool (through to the final / top 2 at Trials), relay,
                             split? (your relay leg), medal?:1|2|3, notes:[{kind:'pb'|'cut'|'win'|'medal'|'rival'|'final'|'team'|'record'|'dq'|'info',text}], cuts:[{event,next,cut}], rows:[{place,name,time,me}]}
                             place in a heat is the place over all heats
quickRace(S)              -> finishRace with an instant result at your own level
finishMeet(S)             -> {name, big, races:[{event,round,place,time,pb,medal}], medals:{g,s,b}, pbs, fame (gained), text, unlocked?:{stage,name,text}, last:bool}   quick-races whatever is left
answer(S,id,choice)       -> {ok, text}
endSeason(S)              -> {season, summary (text), stage, medals:{g,s,b}, pbs, improved:[{stat,from,to}], awards:[{title,text}], graduated?:bool, canRetire}
offers(S)                 -> [{team:{name,short,c1,c2}, kind:'college'|'club', stage, blurb, perk}]   [] most seasons
takeOffer(S,i|null)       -> {ok, text}     null = stay (or, at 18, walk on at the local college)
canRetire(S)              -> bool (Games gold, or 30+)       retire(S) -> {ok, career:{title,text,seasons,age,best:[{event,time}],medals,games,bestStage,rivals:[{name,w,l}],fame}}
migrate(S)                -> S with missing fields filled in
HELPERS  overall(S.me) -> 0-99, topEvents(S,n) -> [eventIds], expected(S,eventId) -> seconds you should swim this week, form(S) -> {mult,label,tone:'good'|'ok'|'bad'},
         isGames(season), isWorlds(season), yearsToGames(S)
------------------------------------------------------------------------------------------------------------ */
(function (g) {
  const LC = g.LC = g.LC || {}, C = LC.Career = {};
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x)), r2 = x => Math.round(x * 100) / 100, sum = a => a.reduce((x, y) => x + y, 0);
  const ST = ['free', 'back', 'breast', 'fly'], RATED = [...ST, 'speed', 'endur', 'tech'];
  const INDIV = LC.EVENT_LIST.filter(e => !e.relay);
  C.STATS = { free: 'Freestyle', back: 'Backstroke', breast: 'Breaststroke', fly: 'Butterfly', speed: 'Speed', endur: 'Endurance', tech: 'Technique' };
  C.STAGES = ['Summer league', 'Club', 'Sectionals', 'Junior nationals', 'College', 'Nationals', 'National team', 'The Games'];
  C.stageName = i => C.STAGES[clamp(i | 0, 0, 7)];

  // ---------------------------------------------------------------- tuning
  const CUT = { 1: 42, 2: 51, 3: 60, 5: 74, 6: 84, 7: 91, 8: 95 };       // event rating whose time opens each stage (7: makes the Games team, 8: medals)
  const FIELD = [[26, 44], [36, 53], [45, 62], [54, 71], [62, 78], [71, 88], [81, 94], [84, 96.5]]; // rival ratings by level
  const HARDER = { easy: -5, normal: 0, hard: 1.1 }, KEEP = { easy: -2, normal: 0.3, hard: 0.4 }; // KEEP: how far above you the best of a national field stays
  const deals = (S, k) => (S.deals || []).filter(x => x === k).length;
  const GROW = { train: 0.032, base: 0.0075, cap: 98 };
  const LAST_WEEK = 10, MEETS = [2, 4, 6, 8, 10];
  const ageFactor = a => a < 20 ? 1 : a < 25 ? 0.95 : a < 28 ? 0.7 : a < 30 ? 0.4 : 0.15;
  C.isGames = s => s % 4 === 2; C.isWorlds = s => s % 2 === 1; C.yearsToGames = S => (2 - S.season % 4 + 4) % 4;

  // ---------------------------------------------------------------- random numbers and words
  function rnd(S) {
    const r = () => { const q = LC.rng(S.rng), v = q(); S.rng = q.state(); return v; };
    r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)); r.pick = a => a[Math.floor(r() * a.length)];
    r.norm = () => { let t = -3; for (let i = 0; i < 6; i++) t += r(); return t / 0.7071; }; return r;
  }
  function hash(...parts) { let h = 2166136261; const s = parts.join('|'); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return (h ^ (h >>> 13)) >>> 0; }
  const FIRST = {
    M: 'Theo Mateo Kofi Ravi Jonah Emeka Luca Tariq Anders Diego Kenji Malik Owen Bao Nikhil Silas Ezra Tomasz Hugo Idris Felix Kai Rohan Eli Joaquin Dev Leon Wyatt Yusuf Callum Andre Tevita Omar Sven Pablo Jin Amari Gus Rafael Milo Isaac Koa Desmond Stefan Arlo Hassan Quinn Bruno'.split(' '),
    F: 'Maya Ines Zadie Priya Noor Astrid Lucia Amara Hana Freya Imani Sofia Mei Tessa Leila Greta Naomi Ruby Anika Camila Yara Ivy Elsie Rosa Kiri Simone Talia Wren Bianca Ada Farah Juno Mina Clara Zuri Paloma Signe Beatriz Lani Odette Sana Vera Marisol Thandi Esme Yuki Dalia Nell'.split(' ')
  };
  const LAST = 'Abernight Adeyinka Alcazar Amundrud Arkwell Asante Bakshi Banerji Barrowby Bexfield Boateng Brightwater Castellan Chanda Cordero Dahlgren Dankworth Delacourt Dunmore Eastlake Ekwueme Escarra Farrow Fennimore Ferreiro Fonoti Ghorbani Gorse Halloran Hartigan Hoshino Ibekwe Iversby Kapule Kestrel Kowalik Larkspur Leclair Mbeki Merriweather Mukherji Nakagawa Nilsen Oduya Okafor Osterhaus Pemberley Penhale Quill Quintero Rahimi Ravenel Rosales Sandoval Seabright Sefton Solano Stroud Tamura Thackeray Tuilagi Underhill Valdivia Varga Wainwright Whitlock Winslow Yamane Yilmaz Zabala Zielin'.split(' ');
  const T = (name, short, c1, c2) => ({ name, short, c1, c2 });
  const CLUBS = [T('Millbrook Minnows', 'MIL', '#1e9be0', '#ffffff'), T('Harbor Lane Herons', 'HAR', '#1fa39a', '#ffffff'), T('Cedar Hollow Otters', 'CED', '#8a5a2b', '#ffd23f'), T('Granite Bay Pikes', 'GBP', '#3fae5a', '#14213d'), T('Foxglove Swim Club', 'FOX', '#8d5bd1', '#ffd23f'), T('Lantern Street Aquatics', 'LAN', '#e8433f', '#ffffff'), T('Old Mill Barracudas', 'OMB', '#14213d', '#6fd3f5'), T('Sandpiper Swim Team', 'SAN', '#ff8a3d', '#14213d'), T('Thistle Creek Terns', 'THI', '#f2fbff', '#e8433f'), T('Bramble Park Seals', 'BRA', '#5b6b8c', '#ffd23f')];
  const PRO = [T('Northlight Aquatics', 'NLA', '#14213d', '#ffd23f'), T('Tidewater Performance', 'TWP', '#1fa39a', '#14213d'), T('Copper Coast Swimming', 'COP', '#b8642d', '#ffffff'), T('Blackrock Racing Club', 'BRC', '#2b2f3a', '#6fd3f5'), T('Meridian Swim Lab', 'MSL', '#8d5bd1', '#ffffff')];
  const COLLEGES = [T('Harrowgate State', 'HGS', '#7a1f2b', '#ffd23f'), T('Pine Ridge University', 'PRU', '#1f6b45', '#ffffff'), T('Lakemont College', 'LKM', '#1e6fd0', '#ffffff'), T('Coldwater Tech', 'CWT', '#2b2f3a', '#ff8a3d'), T('Saint Orrin University', 'SOU', '#5a2d82', '#ffd23f'), T('Marrow Bay University', 'MBU', '#0f8b8d', '#ffffff'), T('Westering University', 'WST', '#c8102e', '#14213d'), T('Eastfold A&M', 'EFA', '#c46a1b', '#14213d')];
  const HOME = T('Marlow Isles', 'MAR', '#1e9be0', '#ffd23f');
  const NATIONS = [T('Norvale', 'NOR', '#c8102e', '#ffffff'), T('Costa Brisa', 'COB', '#3fae5a', '#ffd23f'), T('Tarsus', 'TAR', '#ff8a3d', '#14213d'), T('Kesh', 'KSH', '#14213d', '#e8433f'), T('Ostrava Bay', 'OSB', '#5a2d82', '#ffffff'), T('Great Heath', 'GRH', '#1f6b45', '#ffffff'), T('Solenne', 'SOL', '#1e6fd0', '#ffffff'), T('Ruan', 'RUA', '#ffd23f', '#c8102e'), T('Volta Rica', 'VRI', '#8a5a2b', '#ffd23f'), T('Isla Quenda', 'ISQ', '#1fa39a', '#14213d')];
  const PLACES = ['Kettle Road Pool', 'Harbor Natatorium', 'Birchwood Rec Center', 'Sunset Outdoor Pool', 'Quarry Lake Aquatic Center', 'Fairview Fifty', 'Mason Street Baths', 'Greywater Arena', 'Beacon Hill Pool', 'The Glasshouse'];
  const BIGPLACES = ['Capital Aquatic Center', 'Riverside Fifty Hall', 'Blue Dome', 'Crescent Bay Arena'];
  const LINES = ['Hums the whole way to the blocks and never the same song', 'Shakes your hand too hard, then swims just as hard', 'Eats exactly four crackers before every race', 'Says "good luck" and somehow means it', 'Always asks what your taper is like', 'Slaps their arms so loudly the timers jump', 'Wears odd socks on deck and claims they are fast', 'Never looks at the scoreboard, always asks you instead', 'Writes race plans on their hand and washes them off', 'Has read every stroke manual twice', 'Falls asleep between heats and still makes the final', 'Brings a tiny plastic shark to every meet'];

  // ---------------------------------------------------------------- swimmers
  const rated = (sw, ev) => LC.eventRating(sw, ev.legDist, ev.stroke);
  C.overall = sw => Math.round(clamp(Math.max(...INDIV.filter(e => e.sex === sw.sex).map(e => rated(sw, e))), 0, 99));
  const events = sex => INDIV.filter(e => e.sex === sex);
  const liking = (S, e) => rated(S.me, e) - (e.dist >= 800 ? (S.me.build === 'distance' ? 1 : 4) : 0) + (S.me.main === e.stroke ? 0.5 : 0);
  C.topEvents = (S, n = 5) => events(S.me.sex).slice().sort((a, b) => liking(S, b) - liking(S, a)).slice(0, n).map(e => e.id);
  function makeRatings(r, sw, level) {
    const second = r.pick(ST.filter(x => x !== sw.main));
    for (const k of ST) sw[k] = sw.main === 'im' ? level + 1 + r.norm() * 1.5 : level + (k === sw.main ? 5 : k === second ? 0 : -7) + r.norm() * 1.5;
    const [a, b] = { sprint: [5, -5], allround: [0, 0], distance: [-6, 5] }[sw.build] || [0, 0];
    sw.speed = level + a + r.norm(); sw.endur = level + b + r.norm(); sw.tech = level + r.norm() * 2; for (const k of RATED) sw[k] = r2(clamp(sw[k], 5, 97)); return sw;
  }
  const capOf = (sw, k) => ST.includes(k) && sw.main !== 'im' && k !== sw.main ? GROW.cap - 6 : GROW.cap;
  function gain(S, k, w) { const x = Math.max(0, w * (capOf(S.me, k) - S.me[k]) * ageFactor(S.me.age)); S.me[k] = r2(Math.min(99, S.me[k] + x)); return x; }

  C.form = function (S) {
    const m = meetNow(S), mult = 1 - clamp((S.energy - 55) * 0.0002, -0.009, 0.008) - clamp((S.mood - 55) * 0.00008, -0.003, 0.003) - (m && m.big ? 0.002 : 0);
    return { mult, label: S.energy < 25 ? 'Exhausted' : S.energy < 45 ? 'Tired' : S.energy > 80 ? 'Fresh' : 'Ready', tone: S.energy < 45 ? 'bad' : S.energy > 70 ? 'good' : 'ok' };
  };
  C.expected = (S, id) => { const e = LC.EVENTS[id]; return r2(LC.ratingToTime(rated(S.me, e), e.wr) * C.form(S).mult); };
  const seedOf = (S, id) => S.me.pb[id] || r2(LC.ratingToTime(rated(S.me, LC.EVENTS[id]), LC.EVENTS[id].wr) * 1.008);
  const cutTime = (ev, stage) => r2(LC.ratingToTime(CUT[stage], ev.wr));
  const wrOf = (S, id) => S.wr[id] || LC.EVENTS[id].wr;
  const nextStage = S => S.stage < 3 ? S.stage + 1 : S.stage < 5 ? 5 : S.stage + 1;

  // ---------------------------------------------------------------- the calendar
  const m = (kind, name, level, o) => ({ kind, name, level, ...o });
  function plan(S) { // five meets for the current stage
    const s = S.stage, team = S.team.name, g1 = C.isGames(S.season), col = S.school != null && S.me.age >= 18;
    const league = i => m('dual', ['Cannonball Cup', 'Neighbors Meet', 'Pancake Invitational', 'Under the Lights'][i], 0, { relays: i === 3 });
    const club = i => m('invite', ['Fall Sprint Classic', 'Long Course Opener', 'Icebreaker Open', 'Mid-season Open'][i], Math.min(s, 3) - (i % 2 ? 0 : s > 1 ? 1 : 0));
    const uni = i => m('dual', [`${team} dual meet`, 'Rivalry Weekend', 'Winter Invitational', 'Conference championships'][i], 4, { relays: true, big: i === 3 });
    if (s === 0) return [league(0), league(1), league(2), league(3), m('champs', 'Summer league finals', 0, { big: true, relays: true })];
    if (s <= 3) return [club(0), club(1), club(2), club(3), m('champs', ['', 'Regional championships', 'Sectional championships', 'Junior national championships'][s], s, { big: true, relays: s === 1 })];
    if (s === 4) return [uni(0), uni(1), uni(2), uni(3), m('champs', 'College nationals', 4, { big: true, relays: true, hard: 4 })];
    const early = col ? [uni(0), uni(1), uni(3)] : [m('invite', 'Pro Series: Fairview', 5, { hard: -11 }), m('invite', 'Pro Series: Crescent Bay', 5, { hard: -8 }), m('invite', 'Pro Series: Greywater', 5, { hard: -5 })];
    const nat = name => m('nationals', name, 5, { big: true, heats: true });
    if (g1) return [...early, m('trials', 'Games Trials', 5, { big: true, heats: true, hard: -0.5 }), S.gamesTeam ? games(S) : nat('National championships')];
    if (s >= 6) return [...early, nat('National championships'), C.isWorlds(S.season) ? m('worlds', 'World championships', 6, { big: true, heats: true, relays: true }) : m('worlds', 'Continental championships', 6, { big: true, heats: true, relays: true, hard: -4 })];
    return [...early, m('invite', 'Last Chance Meet', 5, { hard: -4 }), nat('National championships')];
  }
  const games = S => m('games', 'The Games', 7, { big: true, heats: true, relays: true });
  function makeSchedule(S, keep) { // `keep`: meets already swum stay as they are
    const old = keep ? S.schedule : [];
    S.schedule = plan(S).map((x, i) => old[i] && old[i].done ? old[i] : { id: `s${S.season}w${MEETS[i]}`, week: MEETS[i], place: hashPick(x.big && x.level > 2 ? BIGPLACES : PLACES, S.seed, S.season, i), done: false, big: false, ...x });
  }
  const hashPick = (a, ...p) => a[hash(...p) % a.length];
  const meetNow = S => S.phase === 'week' || S.phase === 'meet' ? S.schedule.find(x => x.week === S.week && !x.done) || null : null;
  C.nextMeet = S => S.schedule.find(x => !x.done) || null;
  function range(S, meet) { const [a, b] = FIELD[meet.level], h = (HARDER[S.difficulty] || 0) + (meet.hard || 0); const top = meet.level >= 5 ? Math.max(b + h, Math.min(C.overall(S.me) + (KEEP[S.difficulty] ?? 1), b + h + 6)) : b + h; return [a + h + (top - b - h) * 0.6, Math.min(97.5, top)]; }
  function allowed(S, meet) {
    if (meet.kind === 'games') return (S.gamesTeam || []).slice();
    return events(S.me.sex).filter(e => meet.level === 0 ? e.dist <= 200 && !(e.dist === 200 && ['back', 'breast', 'fly'].includes(e.stroke)) : meet.level === 1 ? e.dist <= 400 && e.id.slice(1) !== '400im' : true).map(e => e.id);
  }
  function relaysFor(S, meet) {
    if (!meet.relays) return []; const x = S.me.sex, free = S.me.main === 'free' || (S.me.main === 'im' && S.me.free >= Math.max(S.me.back, S.me.breast, S.me.fly));
    if (meet.kind === 'games') return (S.gamesRelays || []).slice(0, 2);
    const id = free ? (S.me.build === 'distance' && meet.level >= 4 ? `${x}4x200free` : `${x}4x100free`) : `${x}4x100medley`;
    return meet.level >= 6 && Math.max(...ST.map(k => LC.eventRating(S.me, 100, k))) < 83 ? [] : [id];
  }
  const maxOf = (S, meet) => meet.kind === 'games' ? Math.min(3, (S.gamesTeam || []).length) : meet.level === 0 ? 2 : 3;
  C.currentMeet = function (S) {
    const x = meetNow(S); if (!x) return null; const [lo, hi] = range(S, x), next = nextStage(S), size = x.heats ? 24 : 8;
    const list = allowed(S, x).map(id => {
      const ev = LC.EVENTS[id], seed = seedOf(S, id), rate = 99 - (seed / ev.wr - 1) / 0.0042, o = { id, seed, nt: !S.me.pb[id], rank: clamp(1 + Math.round((size - 1) * clamp((hi - rate) / (hi - lo), 0, 1)), 1, size) };
      if (next <= 6 && !(S.me.pb[id] <= cutTime(ev, next))) { o.cutFor = C.stageName(next); o.cut = cutTime(ev, next); } return o;
    });
    const note = x.kind === 'trials' ? 'Top 2 in a final make the Games team' : x.kind === 'games' ? 'You earned these events at Trials' : x.heats ? 'Heats first. The fastest 8 swim the final' : x.big ? 'The big one this season' : '';
    return { id: x.id, name: x.name, place: x.place, level: x.level, week: x.week, big: x.big, kind: x.kind, max: maxOf(S, x), note, relays: relaysFor(S, x), events: list };
  };
  C.suggestEntries = function (S) {
    const c = C.currentMeet(S); if (!c) return []; const ids = c.events.map(e => e.id); if (c.kind === 'games') return ids.slice(0, c.max);
    const near = id => { const e = c.events.find(x => x.id === id); return liking(S, LC.EVENTS[id]) + (e.cutFor && e.seed / e.cut < 1.02 ? 1.5 : 0) + (S.me.pb[id] ? 0 : 0.8); };
    return ids.sort((a, b) => near(b) - near(a)).slice(0, Math.min(c.max, S.energy > 50 || c.big ? c.max : 2)).sort((a, b) => order(a) - order(b));
  };
  const order = id => LC.EVENT_LIST.findIndex(e => e.id === id);

  // ---------------------------------------------------------------- goals and cuts
  C.cuts = function (S) {
    const st = Math.min(8, nextStage(S)), next = st === 8 ? 'Games medal' : C.stageName(st);
    return C.topEvents(S, 8).map(id => { const cut = cutTime(LC.EVENTS[id], st), best = S.me.pb[id] || null; return { event: id, best, cut, next, hit: best != null && best <= cut }; })
      .sort((a, b) => (a.best || a.cut * 1.2) / a.cut - (b.best || b.cut * 1.2) / b.cut).slice(0, 5);
  };
  C.goals = function (S) {
    const out = [], c = C.cuts(S)[0], short = LC.EVENTS[c.event].short;
    if (S.stage < 7 || !C.isGames(S.season)) out.push({ text: `${LC.fmt(c.cut)} in the ${short}: ${c.next === 'The Games' ? 'Games team pace' : c.next === 'Games medal' ? 'Games medal pace' : c.next + ' cut'}`, progress: c.hit ? 1 : c.best ? clamp(1 - (c.best / c.cut - 1) / 0.12, 0.02, 0.99) : 0, done: c.hit });
    const big = S.schedule[S.schedule.length - 1], y = C.yearsToGames(S);
    if (C.isGames(S.season) && S.stage >= 5) out.push(S.gamesTeam ? { text: 'Win a medal at the Games', progress: big.result && sum(Object.values(big.result.medals)) ? 1 : 0.5, done: !!(big.result && sum(Object.values(big.result.medals))) } : { text: 'Top 2 at the Games Trials', progress: 0, done: false });
    else out.push({ text: `Reach the podium at the ${big.name}`.replace('the The', 'the'), progress: big.done ? (big.result.medals.g + big.result.medals.s + big.result.medals.b ? 1 : 0) : clamp((S.week - 1) / 10, 0, 0.9), done: !!big.done && sum(Object.values(big.result.medals)) > 0 });
    const rv = S.rivals.slice().sort((a, b) => (b.w + b.l) - (a.w + a.l) || (b.l - b.w) - (a.l - a.w))[0];
    if (rv) out.push({ text: `Lead the score against ${rv.first} ${rv.last} (${rv.w}-${rv.l})`, progress: rv.w > rv.l ? 1 : rv.w + rv.l ? rv.w / (rv.w + rv.l) : 0, done: rv.w > rv.l });
    if (out.length < 3 && y) out.push({ text: `${y} season${y > 1 ? 's' : ''} to the Games`, progress: 1 - y / 4, done: false });
    return out.slice(0, 3);
  };

  // ---------------------------------------------------------------- training weeks
  const TRAIN = [
    { id: 'sprint', label: 'Sprint', hint: 'Short, fast, long rests', up: ['speed'], energy: -13 }, { id: 'distance', label: 'Distance', hint: 'Many lengths, one song in your head', up: ['endur'], energy: -15 },
    { id: 'stroke', label: 'Stroke', hint: 'Your best stroke, over and over', up: [], energy: -12 }, { id: 'walls', label: 'Walls', hint: 'Dives, turns and dolphin kick', up: ['tech'], energy: -10 },
    { id: 'gym', label: 'Gym', hint: 'Strength for everything, sore tomorrow', up: ['speed', 'endur', 'tech'], energy: -17 }, { id: 'rest', label: 'Rest', hint: 'Sleep and homework', up: [], energy: 26 }
  ];
  const bestStrokes = sw => ST.slice().sort((a, b) => sw[b] - sw[a]);
  C.trainOptions = S => TRAIN.map(t => ({ ...t, hint: t.id === 'rest' && S.school == null ? 'Sleep, stretch, real food' : t.hint, up: t.id === 'stroke' ? (S.me.main === 'im' ? ST.slice() : [S.me.main, bestStrokes(S.me).find(k => k !== S.me.main)]) : t.up.slice() }));
  const WORDS = { sprint: ['Your arms are noodles. Fast noodles.', 'You beat the pace clock twice.', 'All out, all morning. The coach nods, which is a lot.'], distance: ['Lane 4, one hundred lengths, one song stuck in your head.', 'You stop counting at 5000 meters.', 'Long and steady. The black line is an old friend now.'], stroke: ['Drill, drill, swim. Something clicks on the last length.', 'The coach films it and says "that one".', 'Smoother. Even lane 5 noticed.'], walls: ['Twenty turns, two jammed toes, one perfect one.', 'You come up further out every time.', 'Tight streamline, like a pencil.'], gym: ['Pull-ups until they turn into hang-downs.', 'Stairs will be a problem tomorrow.', 'You carry the medicine ball like a baby, then drop it.'], rest: ['Ten hours of sleep and a proper breakfast.', 'You remember what weekends are for.', 'Nap, pasta, nap.'] };
  C.train = function (S, id) {
    const o = C.trainOptions(S).find(t => t.id === id); if (!o || S.phase !== 'week' || S.trained) return { ok: false, gains: [], text: S.trained ? 'You have trained this week.' : 'No practice now.' };
    const r = rnd(S), before = { ...S.me }; S.trained = true; S.lastTrain = id;
    if (id === 'rest') { S.energy = clamp(S.energy + o.energy, 0, 100); S.mood = clamp(S.mood + 4, 0, 100); if (S.school != null) S.school = clamp(S.school + 10, 0, 100); return { ok: true, gains: [], text: r.pick(WORDS.rest) }; }
    if (S.school != null && S.school < 40 && r() < 0.5) { S.school = clamp(S.school + 14, 0, 100); S.energy = clamp(S.energy + 6, 0, 100); return { ok: true, missed: true, gains: [], text: 'Your grades are slipping, so the coach sent you to the library instead of the pool.' }; }
    const k = GROW.train * (S.energy < 20 ? 0.45 : S.energy < 40 ? 0.75 : 1) * (0.85 + S.mood / 330) * (0.85 + r() * 0.3) * (S.perk === id ? 1.2 : 1) * (1 + 0.14 * deals(S, 'coach'));
    if (id === 'stroke') { if (S.me.main === 'im') for (const s of ST) gain(S, s, k * 0.75); else { gain(S, o.up[0], k * 1.5); gain(S, o.up[1], k * 0.6); } }
    else if (id === 'gym') { gain(S, 'speed', k * 1.05); gain(S, 'endur', k * 0.85); gain(S, 'tech', k * 0.6); }
    else { gain(S, o.up[0], k * 1.5); gain(S, S.me.main === 'im' ? r.pick(ST) : S.me.main, k * 0.35); }
    S.energy = clamp(S.energy + o.energy, 0, 100); if (S.school != null) S.school = clamp(S.school - 2.5, 0, 100);
    return { ok: true, gains: RATED.map(s => ({ stat: s, delta: r2(S.me[s] - before[s]) })).filter(x => x.delta >= 0.05), text: r.pick(WORDS[id]) };
  };
  C.advanceWeek = function (S) {
    if (S.phase !== 'week') return { ok: false, messages: [], why: 'Not now.' }; if (meetNow(S)) return { ok: false, messages: [], why: 'The meet is this week. Swim it first.' };
    const r = rnd(S), msg = []; if (!S.trained) { S.energy = clamp(S.energy + 12, 0, 100); msg.push('A light week. Your legs say thank you.'); }
    for (const k of RATED) gain(S, k, GROW.base); S.energy = clamp(S.energy + 9 + 4 * deals(S, 'rest'), 0, 100); S.mood = clamp(S.mood + (60 - S.mood) * 0.08, 0, 100);
    S.week = Math.min(LAST_WEEK, S.week + 1); S.trained = false; const now = S.season * 100 + S.week;
    S.inbox = S.inbox.filter(i => !i.done && /^deal/.test(i.key) || now - i.at < (i.done ? 2 : 3)); if (S.school != null && S.school < 40) msg.push('School is slipping. A rest week helps you catch up.'); if (S.energy < 25) msg.push('You are running on empty. Rest before the next meet.');
    const dl = addInbox(S, r, true); if (dl) msg.push(`New message: ${dl.title}`);
    if (!dl && r() < 0.62 && S.inbox.filter(i => !i.done).length < 3) { const it = addInbox(S, r); if (it) msg.push(`New message: ${it.title}`); }
    const x = meetNow(S); if (x) msg.push(`Meet week: ${x.name}`); return { ok: true, messages: msg };
  };

  // ---------------------------------------------------------------- meets
  C.startMeet = function (S, ids) {
    const c = C.currentMeet(S); if (!c || S.phase !== 'week') return { ok: false, why: 'There is no meet now.' };
    const ok = c.events.map(e => e.id), pick = [...new Set(Array.isArray(ids) ? ids : [])].filter(i => ok.includes(i));
    if (!pick.length && !(c.kind === 'games' && c.relays.length)) return { ok: false, why: 'Pick at least one event.' }; if (pick.length > c.max) return { ok: false, why: `Pick ${c.max} at most.` };
    const x = meetNow(S), queue = pick.sort((a, b) => order(a) - order(b)).map(ev => ({ ev, round: x.heats ? 'Heat' : 'Timed final', seed: hash(S.seed, x.id, ev) }));
    for (const ev of c.relays) queue.push({ ev, round: 'Final', relay: true, seed: hash(S.seed, x.id, ev) });
    S.meetRun = { id: x.id, queue, i: 0, races: [], pbs: 0, fame: 0, medals: { g: 0, s: 0, b: 0 }, cuts: [], form: r2(LC.rng(hash(S.seed, x.id, 'form')).norm() * 0.0018 * 1e4) / 1e4, made: [], relayMade: [] };
    S.phase = 'meet'; return { ok: true };
  };
  function teamsAt(meet) { return meet.level >= 6 ? NATIONS : meet.level >= 5 ? PRO.concat(COLLEGES) : meet.level === 4 ? COLLEGES : CLUBS; }
  const flag = (S, meet) => meet.level >= 6 ? HOME : S.team;
  const myTarget = (S, sw, dist, st, flying) => LC.targetTime(sw, dist, st, flying) * C.form(S).mult * (1 + S.meetRun.form) * (1 - 0.0022 * deals(S, 'suit'));
  const strokesOf = (rv, ev) => ev.stroke === 'im' ? rv.main === 'im' || LC.eventRating(rv, 200, 'im') > LC.eventRating(rv, 200, rv.main === 'im' ? 'free' : rv.main) - 4 : rv.strokes.includes(ev.stroke);
  // Everybody in the event except you: {id, n, t: today's time, w: team index, sp, en, te, sk, ha, rv?}
  function makeEntrants(S, meet, q, count) {
    const ev = LC.EVENTS[q.ev], r = LC.rng(q.seed), [lo, hi] = range(S, meet), list = [], used = new Set([S.me.last]);
    const near = S.rivals.map(v => ({ v, x: rated(v, ev) + (HARDER[S.difficulty] || 0) * 0.5 })).filter(o => strokesOf(o.v, ev) && o.x > lo - 6).sort((a, b) => hash(q.seed, a.v.id) - hash(q.seed, b.v.id)).slice(0, meet.level >= 6 ? 1 : 2);
    if (!near.length && meet.level < 6) { const v = S.rivals.slice().sort((a, b) => rated(b, ev) - rated(a, ev))[0]; if (v) near.push({ v, x: lo + 2 }); }
    for (const { v, x } of near) { used.add(v.last); list.push({ id: v.id, n: `${v.first} ${v.last}`, t: r2(LC.ratingToTime(clamp(x + r.norm() * 1.1, lo - 2, hi + 1.5), ev.wr)), w: -1, sp: Math.round(v.speed), en: Math.round(v.endur), te: Math.round(v.tech), sk: v.skin, ha: v.hair, rv: 1 }); }
    const left = count - 1 - list.length;
    for (let i = 0; i < left; i++) {
      const u = (i + 0.1 + r() * 0.8) / left, x = lo + (hi - lo) * (u < 0.5 ? u * 1.1 : 0.55 + (u - 0.5) * 0.9); let last = r.pick(LAST); for (let k = 0; k < 9 && used.has(last); k++) last = r.pick(LAST); used.add(last);
      list.push({ id: 'x' + i, n: `${r.pick(FIRST[S.me.sex])} ${last}`, t: r2(LC.ratingToTime(x, ev.wr)), w: r.int(0, teamsAt(meet).length - 1), sp: r.int(40, 80), en: r.int(40, 80), te: r.int(40, 85), sk: r.int(0, 5), ha: r.int(0, 5) });
    }
    return list;
  }
  function laneOf(S, meet, e) {
    const rv = e.rv && S.rivals.find(v => v.id === e.id), t = rv ? (meet.level >= 6 ? HOME : rv.team) : teamsAt(meet)[e.w];
    return { id: e.id, name: e.n, team: t.short, c1: t.c1, c2: t.c2, skin: e.sk, hair: e.ha, sex: S.me.sex, mine: false, player: false, target: e.t, tech: e.te, speed: e.sp, endur: e.en, plan: ['fast', 'even', 'even', 'negative'][hash(e.n) % 4], legs: null, seed: r2(e.t * 1.002) };
  }
  function myLane(S, meet, ev, seed) {
    const t = flag(S, meet), s = S.me; return { id: 'me', name: `${s.first} ${s.last}`, team: t.short, c1: t.c1, c2: t.c2, skin: s.skin, hair: s.hair, sex: s.sex, mine: true, player: true, target: r2(myTarget(S, s, ev.dist, ev.stroke)), tech: s.tech, speed: s.speed, endur: s.endur, plan: 'even', legs: null, seed };
  }
  function relayLanes(S, meet, q) {
    const ev = LC.EVENTS[q.ev], r = LC.rng(q.seed), [lo, hi] = range(S, meet), pool = teamsAt(meet).filter(t => t.short !== S.team.short), lanes = [], s = S.me, d = ev.legDist;
    const mineR = ev.legStrokes.map(st => LC.eventRating(s, d, st)), strong = lo + (hi - lo) * (0.5 + r() * 0.3);
    const leg = ev.stroke === 'medley' ? mineR.indexOf(Math.max(...mineR)) : mineR[0] > strong ? 3 : r.int(0, 2);
    const four = (mean, t, mine) => ev.legStrokes.map((st, i) => { const me = mine && i === leg, x = clamp(mean + r.norm() * 2.5, 5, 98); return me ? { id: 'me', name: `${s.first} ${s.last}`, stroke: st, sex: s.sex, skin: s.skin, hair: s.hair, target: r2(myTarget(S, s, d, st, i > 0)), tech: s.tech, speed: s.speed, endur: s.endur } : { id: `${t.short}${i}`, name: `${r.pick(FIRST[s.sex])} ${r.pick(LAST)}`, stroke: st, sex: s.sex, skin: r.int(0, 5), hair: r.int(0, 5), target: r2(LC.ratingToTime(x, LC.legRecord(s.sex, d, st)) - (i ? 0.5 : 0)), tech: r.int(45, 80), speed: r.int(45, 80), endur: r.int(45, 80) }; });
    const add = (t, legs, mine) => lanes.push({ id: mine ? 'me' : t.short, name: t.name, team: t.short, c1: t.c1, c2: t.c2, skin: legs[0].skin, hair: legs[0].hair, sex: s.sex, mine, player: mine, ...(mine ? { playerLeg: leg } : {}), target: r2(sum(legs.map(l => l.target))), tech: 60, speed: 60, endur: 60, plan: 'even', legs, seed: r2(sum(legs.map(l => l.target)) * 1.003) });
    add(flag(S, meet), four(strong, flag(S, meet), true), true); for (let i = 0; i < 7; i++) { const t = pool.splice(r.int(0, pool.length - 1), 1)[0]; if (t) add(t, four(lo + (hi - lo) * (0.25 + 0.6 * (i + r()) / 7), t, false), false); }
    return lanes;
  }
  C.nextRace = function (S) {
    const M = S.meetRun, meet = meetNow(S); if (S.phase !== 'meet' || !M || !meet || M.i >= M.queue.length) return null;
    const q = M.queue[M.i], ev = LC.EVENTS[q.ev]; let lanes;
    if (q.relay) lanes = relayLanes(S, meet, q);
    else {
      if (!q.field) q.field = makeEntrants(S, meet, q, q.round === 'Heat' ? 24 : 8);
      const seed = q.mySeed || seedOf(S, q.ev), all = q.field.map(e => ({ e, t: e.s || e.t })).concat({ e: null, t: seed }).sort((a, b) => a.t - b.t); let pick = all;
      if (q.round === 'Heat') { const at = all.findIndex(x => !x.e) % 3; pick = all.filter((x, i) => i % 3 === at); }
      lanes = pick.slice(0, 8).map(x => x.e ? laneOf(S, meet, x.e) : myLane(S, meet, ev, seed)); if (q.round === 'Final') for (const l of lanes) { const f = q.field.find(e => e.id === l.id); if (f && f.s) l.seed = f.s; }
    }
    lanes.sort((a, b) => a.seed - b.seed).forEach((l, i) => { l.lane = LC.LANE_ORDER[i]; }); const mine = lanes.find(l => l.player), rl = q.relay ? null : lanes.map(l => S.rivals.find(v => v.id === l.id)).find(Boolean);
    lanes.sort((a, b) => a.lane - b.lane);
    const sub = q.relay ? `You swim leg ${mine.playerLeg + 1}: ${LC.STROKES[ev.legStrokes[mine.playerLeg]].toLowerCase()}` : q.round === 'Heat' ? 'Heat: the fastest 8 of 24 swim the final' : rl ? `${rl.first} ${rl.last} is in lane ${lanes.find(l => l.id === rl.id).lane}` : meet.name;
    return { event: q.ev, round: q.round, relay: !!q.relay, simOpts: { event: q.ev, seed: q.seed, lanes, difficulty: S.difficulty }, subtitle: sub, records: { pb: q.relay ? null : S.me.pb[q.ev] || null, wr: wrOf(S, q.ev) }, index: M.i + 1, total: M.queue.length, lane: mine.lane, seed: mine.seed, ...(q.relay ? { playerLeg: mine.playerLeg } : {}), ...(rl ? { rival: { id: rl.id, name: `${rl.first} ${rl.last}`, w: rl.w, l: rl.l, line: rl.line } } : {}) };
  };
  C.quickRace = function (S) { const n = C.nextRace(S); return n ? C.finishRace(S, LC.Sim.quick({ ...n.simOpts, lanes: n.simOpts.lanes.map(l => ({ ...l, player: false })) })) : null; };
  const ORD = ['', '1st', '2nd', '3rd']; const nth = n => ORD[n] || n + 'th';
  C.finishRace = function (S, results) {
    const n = C.nextRace(S); if (!n || !Array.isArray(results)) return null; const M = S.meetRun, meet = meetNow(S), q = M.queue[M.i], ev = LC.EVENTS[q.ev], mine = results.find(x => x.id === 'me') || {}, notes = [], cuts = [], add = (kind, text) => notes.push({ kind, text });
    const time = mine.dq || !isFinite(mine.time) || mine.time == null ? null : mine.time, dq = time == null ? mine.dq || 'Did not finish' : null, heat = q.round === 'Heat', real = n.simOpts.lanes, nameOf = id => (real.find(l => l.id === id) || {}).name;
    let rows = results.map(x => ({ id: x.id, name: nameOf(x.id), time: x.dq ? null : x.time, me: x.id === 'me' })), made, before = null, pb = false, medal, split;
    if (heat) { const r = LC.rng(hash(q.seed, 'heat')); for (const e of q.field) if (!rows.some(x => x.id === e.id)) rows.push({ id: e.id, name: e.n, time: r2(e.t * (1 + r.norm() * 0.003)), me: false }); }
    rows.sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || (b.me ? 1 : 0) - (a.me ? 1 : 0)); rows.forEach((x, i) => { x.place = x.time == null ? null : i && rows[i - 1].time === x.time ? rows[i - 1].place : i + 1; });
    const place = rows.find(x => x.me)?.place ?? null; S.record.races++; S.energy = clamp(S.energy - (q.relay ? 3 : ev.dist >= 400 ? 6 : 4), 0, 100);
    if (dq) { add('dq', dq === 'False start' ? 'False start. Everyone has one. Not everyone has it at a meet.' : `Disqualified: ${dq}`); S.mood = clamp(S.mood - 5, 0, 100); }
    if (time != null && !q.relay) {
      before = S.me.pb[q.ev] || null; pb = before == null || time < before;
      if (pb) { S.me.pb[q.ev] = time; if (before) { M.pbs++; S.seasonPbs++; } S.mood = clamp(S.mood + 3, 0, 100); add('pb', before ? `Best time by ${(before - time).toFixed(2)}` : 'Your first official time in this event'); }
      const st = nextStage(S); if (st <= 6) { const cut = cutTime(ev, st); if (time <= cut && !(before && before <= cut)) { cuts.push({ event: q.ev, next: C.stageName(st), cut }); add('cut', `${C.stageName(st)} cut made: ${LC.fmt(cut)}`); } }
    }
    if (time != null && time < wrOf(S, q.ev)) { S.wr[q.ev] = time; S.records++; add('record', 'A new world record!'); S.fame = clamp(S.fame + 6, 0, 100); }
    if (heat) {
      made = place != null && place <= 8; add('final', made ? `${nth(place)} of 24. You are in the final` : dq ? 'No final this time' : `${nth(place)} of 24. The final takes 8`);
      if (made) { const r = LC.rng(hash(q.seed, 'final')), f = rows.filter(x => x.place != null && !x.me).slice(0, 7).map(x => { const e = q.field.find(y => y.id === x.id); return { ...e, s: x.time, t: r2(Math.min(e.t, x.time) * (0.9995 + r.norm() * 0.002)) }; }); let at = M.queue.findIndex(x => x.relay); if (at < 0) at = M.queue.length; M.queue.splice(at, 0, { ev: q.ev, round: 'Final', seed: hash(q.seed, 'f'), field: f, mySeed: time }); }
      delete q.field;
    } else {
      if (place != null && place <= 3) { medal = place; M.medals['gsb'[place - 1]]++; S.record['gsb'[place - 1]]++; add(place === 1 ? 'win' : 'medal', q.relay ? `${nth(place)} in the relay. Group hug, very wet` : place === 1 ? 'You won!' : `${nth(place)}: a medal`); if (place === 1) S.record.wins++;
        if (meet.kind === 'games') { S.record.gamesMedals++; if (place === 1) S.record.gamesGold++; }
        S.trophies.push({ season: S.season, meet: meet.name, big: meet.big, event: q.ev, place, time, ...(q.relay ? { relay: true } : {}) }); if (S.trophies.length > 150) { const k = S.trophies.findIndex(t => !t.big); S.trophies.splice(k < 0 ? 0 : k, 1); }
        M.fame += [3, 2, 1][place - 1] * [0.4, 0.7, 1, 1.4, 1.6, 3, 6, 16][meet.level] * (meet.big ? 1.6 : 1); S.mood = clamp(S.mood + 5 - place, 0, 100); }
      for (const l of q.relay ? [] : real) { const v = S.rivals.find(x => x.id === l.id), rt = v && rows.find(x => x.id === v.id); if (!v || time == null || !rt || rt.time == null) continue; const won = time < rt.time; v[won ? 'w' : 'l']++; v.met = { event: q.ev, won, season: S.season }; add('rival', won ? `You beat ${v.first} `.trim() + ` by ${(rt.time - time).toFixed(2)}. It is ${v.w}-${v.l}` : `${v.first} got you by ${(time - rt.time).toFixed(2)}. It is ${v.w}-${v.l}`); }
      if (meet.kind === 'trials') { made = place != null && place <= 2; if (made) { M.made.push(q.ev); add('team', 'Top 2. You are going to the Games!'); }
        const x = S.me.sex; if (place && ev.stroke === 'free' && ev.dist <= 200 && ev.dist >= 100 && place <= (ev.dist === 100 ? 5 : 4)) { M.relayMade.push(`${x}4x${ev.dist}free`); if (!made) add('team', `${nth(place)}: a relay place at the Games!`); } if (place === 1 && ev.dist === 100) M.relayMade.push(`${x}4x100medley`); }
      delete q.field;
    }
    if (q.relay && mine.legs) { split = mine.legs[n.playerLeg] && mine.legs[n.playerLeg].time; if (split) add('info', `Your leg: ${LC.fmt(split)}`); }
    M.cuts.push(...cuts); M.races.push({ event: q.ev, round: q.round, place, time, pb, ...(pb && before == null ? { first: true } : {}), ...(medal ? { medal } : {}) }); M.i++;
    return { event: q.ev, round: q.round, place, of: rows.length, time, dq, pb, before, ...(made !== undefined ? { made } : {}), relay: !!q.relay, ...(split ? { split } : {}), ...(medal ? { medal } : {}), notes, cuts, rows: rows.map(({ place, name, time, me }) => ({ place, name, time, me })) };
  };
  C.finishMeet = function (S) {
    if (S.phase !== 'meet') return null; for (let i = 0; i < 30 && C.quickRace(S); i++);
    const M = S.meetRun, x = meetNow(S), big = M.medals, total = big.g + big.s + big.b, finals = M.races.filter(a => a.round !== 'Heat' && a.place).map(a => a.place), best = finals.length ? Math.min(...finals) : null; let unlocked = null;
    const fame = Math.round((M.fame + M.pbs * 0.3 + (x.level >= 5 && best ? 2 : 0)) * 0.75 * (1 - S.fame / 118)); S.fame = clamp(S.fame + fame, 0, 100);
    if (x.kind === 'games') S.record.games++;
    const up = (st, name, text) => { S.stage = Math.max(S.stage, st); unlocked = { stage: S.stage, name, text }; };
    if (x.kind === 'trials' && (M.made.length || M.relayMade.length)) { S.gamesTeam = [...new Set(M.made)]; S.gamesRelays = [...new Set(M.relayMade)]; up(7, 'The Games', `You made the ${HOME.name} team for the Games.`); S.mood = 95; S.energy = clamp(S.energy + 20, 0, 100); }
    else {
      const st = nextStage(S);
      if (st <= 6 && Object.entries(S.me.pb).some(([id, t]) => t <= cutTime(LC.EVENTS[id], st))) up(st, C.stageName(st), ['', `Fast enough for ${S.team.name}'s race squad. Club season starts now.`, 'You have a Sectionals cut. Bigger pools, faster lanes.', 'Junior nationals! The best your age in the country.', '', 'A Nationals cut. You will race the grown-ups now.', 'The national team called. You get a jacket with a flag on it.'][st]);
      else if (S.stage === 5 && x.kind === 'nationals' && M.races.some(a => a.round === 'Final' && a.place && a.place <= 3 && !LC.EVENTS[a.event].relay)) up(6, 'National team', 'A national medal. The national team called, and you get a jacket with a flag on it.');
    }
    const text = total ? `${[[big.g, 'gold'], [big.s, 'silver'], [big.b, 'bronze']].filter(a => a[0]).map(a => a[0] + ' ' + a[1]).join(', ')}${M.pbs ? ` and ${M.pbs} best time${M.pbs > 1 ? 's' : ''}` : ''}.` : M.pbs ? `${M.pbs} best time${M.pbs > 1 ? 's' : ''}. The work is working.` : best ? `Best finish: ${nth(best)}. Some days the water is heavy.` : 'One to learn from.';
    x.done = true; x.result = { medals: big, pbs: M.pbs, text }; for (const k of 'gsb') S.seasonMedals[k] += big[k];
    const last = x.week === LAST_WEEK, out = { name: x.name, big: x.big, races: M.races, medals: big, pbs: M.pbs, fame, text, ...(unlocked ? { unlocked } : {}), last };
    S.meetRun = null; S.lastMeet = out; S.phase = last ? 'offseason' : 'week'; if (unlocked && !last) makeSchedule(S, true); return out;
  };

  // ---------------------------------------------------------------- seasons
  function startSeason(S) {
    S.week = S.season === 1 ? 2 : 1; S.trained = false; S.phase = 'week'; S.gamesTeam = null; S.gamesRelays = null; S.seasonPbs = 0; S.seasonMedals = { g: 0, s: 0, b: 0 }; S.energy = 85; S.mood = clamp(S.mood * 0.6 + 28, 0, 100); S.offers = []; S.start = Object.fromEntries(RATED.map(k => [k, S.me[k]])); makeSchedule(S);
    S.h2h = Object.fromEntries(S.rivals.map(v => [v.id, [v.w, v.l]])); const r = rnd(S); addInbox(S, r);
  }
  C.canRetire = S => S.phase !== 'over' && S.phase !== 'meet' && (S.record.gamesGold > 0 || S.me.age >= 30);
  C.endSeason = function (S) {
    if (S.phase !== 'offseason') return S.lastSeason; const r = rnd(S), md = S.seasonMedals, awards = [], a0 = S.me.age;
    const best = Object.entries(S.me.pb).map(([event, time]) => ({ event, time, x: time / LC.EVENTS[event].wr })).sort((a, b) => a.x - b.x)[0], improved = RATED.map(k => ({ stat: k, from: Math.round(S.start[k]), to: Math.round(S.me[k]), d: S.me[k] - S.start[k] })).filter(x => x.to > x.from).sort((a, b) => b.d - a.d).slice(0, 4).map(({ stat, from, to }) => ({ stat, from, to }));
    if (S.seasonPbs >= 6) awards.push({ title: 'Most improved', text: `${S.seasonPbs} best times this season` }); if (md.g >= 3) awards.push({ title: 'Swimmer of the season', text: `${md.g} wins` });
    const rv = S.rivals.find(v => { const h = (S.h2h || {})[v.id] || [0, 0]; return v.w - h[0] > v.l - h[1] && v.w - h[0] >= 2; }); if (rv) awards.push({ title: 'Bragging rights', text: `You had the better of ${rv.first} `.trim() + ' this season' });
    if (!awards.length) awards.push({ title: r.pick(['Loudest cheer from lane 8', 'Best towel fold', 'Golden pull buoy', 'Most snacks shared']), text: 'Voted by the team, almost seriously' });
    const text = `Season ${S.season}, age ${a0}. ${S.seasonPbs} best time${S.seasonPbs === 1 ? '' : 's'}, ${md.g + md.s + md.b} medal${md.g + md.s + md.b === 1 ? '' : 's'}. ${S.gamesTeam ? 'You swam at the Games.' : `Racing at ${C.stageName(S.stage)} level.`}`;
    S.history.push({ season: S.season, age: a0, stage: S.stage, stageName: C.stageName(S.stage), team: S.team.name, medals: { ...md }, pbs: S.seasonPbs, best: best ? { event: best.event, time: best.time } : null, text });
    // a year passes
    const top0 = C.overall(S.me), age = ++S.me.age; for (const v of S.rivals) { v.age++; growRival(v, r, top0); } if (age > 30) for (const k of RATED) S.me[k] = r2(Math.max(20, S.me[k] - (age - 30) * 0.35 * (k === 'speed' ? 1.3 : 1)));
    let graduated = false; S.offers = []; const top = C.overall(S.me);
    if (age === 18) S.offers = shuffle(r, COLLEGES).slice(0, top > 72 ? 4 : top > 58 ? 3 : 2).map((team, i) => ({ team, kind: 'college', stage: 4, ...PERKS[(i + (S.seed % 3)) % PERKS.length] }));
    else if (age === 22 && S.school != null) { graduated = true; S.school = null; S.offers = shuffle(r, PRO).slice(0, 3).map((team, i) => ({ team, kind: 'club', stage: S.stage, ...PERKS[(i + 1) % PERKS.length] })); }
    S.phase = 'offers'; return S.lastSeason = { season: S.season, summary: text, stage: S.stage, medals: { ...md }, pbs: S.seasonPbs, improved, awards, ...(graduated ? { graduated } : {}), canRetire: C.canRetire(S) };
  };
  const PERKS = [{ perk: 'sprint', blurb: 'Loud, fast, short sets. Their sprint group trains to music.' }, { perk: 'distance', blurb: 'They count in kilometers and smile about it.' }, { perk: 'walls', blurb: 'Underwater cameras on every wall and a coach who loves them.' }, { perk: 'gym', blurb: 'A weight room bigger than the pool. Bring a snack.' }, { perk: 'stroke', blurb: 'A stroke coach who can fix anything except their own car.' }];
  function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  C.offers = S => S.phase === 'offers' ? S.offers : [];
  C.takeOffer = function (S, i) {
    if (S.phase !== 'offers') return { ok: false, text: 'No offers now.' }; const o = i == null ? null : S.offers[i], walkOn = !o && S.me.age === 18 && S.offers.length; if (i != null && !o) return { ok: false, text: 'That offer is gone.' };
    let text = 'Same lane, same coach, new season.';
    if (o) { S.team = { ...o.team }; S.perk = o.perk; text = `Welcome to ${o.team.name}. The cap is a bit tight.`; } else if (walkOn) { S.team = T('Millbrook College', 'MBC', '#1e9be0', '#ffffff'); text = 'You walk on at Millbrook College. Nobody knows your name yet.'; }
    if ((o && o.kind === 'college') || walkOn) { S.stage = Math.max(S.stage, 4); S.school = 75; S.collegeYear = 1; } S.season++; startSeason(S); return { ok: true, text };
  };
  C.retire = function (S) {
    if (!C.canRetire(S)) return { ok: false, career: null }; const R = S.record, me = S.me, best = Object.entries(me.pb).map(([event, time]) => ({ event, time })).sort((a, b) => a.time / LC.EVENTS[a.event].wr - b.time / LC.EVENTS[b.event].wr).slice(0, 5);
    const title = R.gamesGold > 1 ? 'A legend of the sport' : R.gamesGold ? 'Games champion' : R.gamesMedals ? 'Games medalist' : R.games ? 'Went to the Games' : S.stage >= 6 ? 'National team swimmer' : S.stage >= 5 ? 'Nationals regular' : 'A swimmer for life';
    S.career = { title, text: `${me.first} ${me.last} swam ${R.races} races in ${S.history.length} seasons, won ${R.wins} of them and still cannot walk past a pool without checking the pace clock.`, seasons: S.history.length, age: me.age, best, medals: { g: R.g, s: R.s, b: R.b }, games: { swum: R.games, medals: R.gamesMedals, gold: R.gamesGold }, bestStage: C.stageName(Math.max(S.stage, ...S.history.map(h => h.stage))), rivals: S.rivals.map(v => ({ name: `${v.first} ${v.last}`, w: v.w, l: v.l })), fame: Math.round(S.fame) };
    S.phase = 'over'; return { ok: true, career: S.career };
  };
  // rivals push harder when you get away from them, so they keep turning up
  function growRival(v, r, mine) { const a = v.age, late = +v.id.slice(1) * 0.8, chase = clamp((mine + 5 - late - C.overall(v)) * 0.09, -0.45, 1.2), f = a <= 28 ? (a <= 20 ? 0.19 : a <= 25 ? 0.15 : 0.07) * (1 + chase) : -0.02; for (const k of RATED) { const cap = v.pot - (ST.includes(k) && v.main !== 'im' && k !== v.main ? 7 : 0); v[k] = r2(clamp(v[k] + Math.max(f < 0 ? -9 : 0, cap - v[k]) * f * (0.75 + r() * 0.5) - (f < 0 ? 0.8 : 0), 5, 97.5)); } }

  // ---------------------------------------------------------------- inbox. fx: e energy, m mood, s school, f fame, or a stat. A risk is [chance, reply, fx, other reply, other fx]
  const COACH = 'Coach', any = () => true, inSchool = S => S.school != null, young = S => S.me.age < 18, uni = S => S.me.age >= 18 && S.school != null;
  const Q = [
    ['five', any, COACH, 'Morning practice, 5:15', 'Pool is free at 5:15 on Tuesday. It will be dark and cold. It will also be fast.', ['Be there', 'Fitter, sleepier', 'You are in before your brain wakes up. It counts.', { endur: 0.5, e: -7 }], ['Sleep', 'Rested', 'The bed wins by a body length.', { e: 7 }], ['Go, then nap in class', 'A bit of both', 'You wake up with a keyboard printed on your face.', { endur: 0.5, s: -6 }]],
    ['exam', inSchool, 'Class rep', 'Exam on Monday', 'It covers chapters 4 to 9. You have read the word "chapter".', ['Study all weekend', 'School up, tired eyes', 'You know what mitochondria do now. Everyone does.', { s: 14, e: -4 }], ['Swim, then cram', 'Risky', [0.5, 'The only chapter you read is the only one that comes up.', { s: 8, tech: 0.3 }, 'It was chapters 4 to 19.', { s: -9 }]], ['Study on the pool deck', 'A little of everything', 'Your notes are wet, but they are yours.', { s: 6 }]],
    ['shave', S => S.week >= 7, 'Relay captain', 'Shaving party', 'Everyone at my place on Thursday. Bring a razor and a towel you do not love.', ['Go', 'Mood up, up late', 'Eleven swimmers, one shower, no hair. You feel like a dolphin.', { m: 9, e: -4 }], ['Do it at home', 'Quiet and quick', 'You miss a spot behind the knee, as always.', { m: 2, e: 2 }], ['Not this time', 'Save it for later', 'You keep the arm hair. It has earned it.', { e: 3, m: -2 }]],
    ['shoulder', any, 'Trainer', 'That sore shoulder', 'It is not broken, it is annoyed. What would you like to do about it?', ['Kick sets for a week', 'Heals, legs burn', 'Your legs have never been so popular.', { tech: 0.4, e: -3 }], ['Rest it', 'Energy back', 'Ice, films, ice. It forgives you.', { e: 12, m: -2 }], ['Ignore it', 'Risky', [0.45, 'It was just tight. Lucky you.', { endur: 0.4 }, 'It was not just tight.', { e: -18, m: -5 }]]],
    ['suit', any, 'Swim shop', 'The new race suit', 'It costs a lot, takes 25 minutes to put on and makes you feel like a torpedo.', ['Buy it with your savings', 'Mood up', 'You get it on with two helpers and a plastic bag.', { m: 9, e: -2 }], ['Borrow an old one', 'Free, mostly fits', 'It has somebody else\'s name in it. They were fast.', { m: 3 }], ['The training suit is fine', 'Humble', 'You save the money for snacks. Wise.', { e: 3 }]],
    ['birthday', any, 'Mom', 'Your little brother turns 8', 'The party is on Saturday, same time as the long practice. He has asked if you will do the cannonball contest.', ['Go to the party', 'Mood up', 'You judge the cannonballs. He gets a 10. He was always getting a 10.', { m: 11, endur: -0.1 }], ['Practice, then cake', 'Both, tired', 'You arrive with wet hair and eat two people\'s cake.', { m: 5, e: -6 }], ['Send a video', 'Fine, sort of', 'He watches it six times. He still asks where you were.', { m: -5, e: 3 }]],
    ['politics', S => S.stage >= 1, 'Relay captain', 'Who anchors?', 'Two of you want the last leg. The whole team is pretending not to listen.', ['Ask for it', 'Brave', [0.55, 'You get it. Now you have to be fast.', { m: 7, f: 1 }, 'You get the third leg and a long talk about teamwork.', { m: -4 }]], ['Offer to lead off', 'Kind', 'The captain hugs you. You also get the clean start.', { m: 4 }], ['Suggest a swim-off', 'Fair and tiring', 'You both swim out of your skin. Lane 6 sells tickets.', { speed: 0.4, e: -8 }]],
    ['coach', S => S.season > 1, 'Club office', 'A new assistant coach', 'She has a stopwatch in each hand and wants to change your turns.', ['Try her way', 'Technique up', 'You hit the wall twice. The third turn is magic.', { tech: 0.7, m: -2 }], ['Meet halfway', 'Polite', 'You trade one drill each, like trading cards.', { tech: 0.3, m: 2 }], ['Keep your turns', 'Comfort', 'She writes something down. You will never know what.', { m: 3 }]],
    ['social', any, 'Teammate', 'Post the video?', 'I filmed you falling off the kickboard. It is art. Can I post it?', ['Yes', 'Fame up, dignity down', 'Forty thousand views. A stranger calls you Kickboard.', { f: 3, m: 2 }], ['Only with my race after it', 'A bit of both', 'The race gets fewer likes. It was a better race.', { f: 2 }], ['Please no', 'Peace', 'It lives on in the group chat only.', { m: 2 }]],
    ['sponsor', S => S.fame >= 18, 'Goggle company', 'Would you wear our goggles?', 'They are orange. We would send you eleven pairs and put your face on a bus.', ['Say yes', 'Fame up, photo day', 'The bus goes past your school. Twice a day.', { f: 5, e: -6 }], ['Ask for a team pack', 'Mood up', 'Everyone looks like a surprised fish.', { m: 7, f: 2 }], ['Focus on swimming', 'Rested', 'They send you a pair anyway. They leak.', { e: 5 }]],
    ['homesick', S => uni(S) && S.me.age <= 20, 'Dad', 'How is college?', 'The dog sleeps outside your room. We are fine. The dog is not fine.', ['Go home for the weekend', 'Mood up, miss a practice', 'The dog knocks you over. You sleep eleven hours.', { m: 13, e: 5, endur: -0.1 }], ['Long video call', 'Good', 'The dog licks the screen. Mom pretends not to cry.', { m: 7 }], ['Say you are too busy', 'True, but', 'You look at a photo of the dog for a while.', { m: -6, s: 4 }]],
    ['goggles', any, 'You', 'The goggles leak', 'Left eye, every dive. You own one other pair, and it is from when you were nine.', ['Buy the good ones', 'No drama', 'Dry eyes. You had forgotten there was a black line.', { m: 4 }], ['Learn to dive chin down', 'Technique up', 'Forty dives later it stops leaking. It was your chin.', { tech: 0.5, e: -5 }], ['Wear the childhood pair', 'Bold', [0.5, 'They have cartoon frogs on them. You feel unbeatable.', { m: 8 }, 'The strap snaps on the block, in front of everyone.', { m: -4 }]]],
    ['prom', S => inSchool(S) && S.me.age >= 16 && young(S), 'Friend', 'School dance', 'It is the night before a big morning set. You have been asked to bring the playlist.', ['Dance until ten', 'Mood up, tired', 'You dance like a swimmer: all arms.', { m: 11, e: -8 }], ['One hour, then bed', 'Careful fun', 'You leave as the good song starts. Naturally.', { m: 5, e: -2 }], ['Stay home', 'Fresh', 'You send the playlist. It is all warm-up songs.', { e: 5, m: -3 }]],
    ['teach', any, 'Pool manager', 'Help with the little ones?', 'The Saturday beginners need a helper. They bite, but not hard.', ['Every Saturday', 'Mood up, less rest', 'A six-year-old floats for the first time and tells everyone it was you.', { m: 9, e: -6, f: 1 }], ['Just this once', 'Nice', 'You are now called "Coach Shark".', { m: 5, e: -2 }], ['Not this season', 'Rest', 'The manager understands. The little ones draw you anyway.', { e: 4 }]],
    ['pasta', any, 'Team parents', 'Pasta night', 'We have made nine kilos. It is not enough, is it?', ['Eat with the team', 'Mood and energy', 'It was not enough.', { m: 5, e: 6 }], ['Eat and help do dishes', 'Popular', 'The parents want to adopt you.', { m: 7, e: 1 }], ['Take a box home and study', 'School up', 'Tomato sauce on page 112 forever.', { s: 7, e: 3 }]],
    ['taper', S => S.week >= 8, COACH, 'Taper is a strange time', 'You are resting, so you feel terrible. This is normal. Do not try new sports.', ['Trust it', 'Energy up', 'You nap like a professional.', { e: 11 }], ['A few fast 25s', 'Sharp', 'The third one feels like flying.', { speed: 0.4, e: -2 }], ['Try skateboarding', 'Really?', [0.4, 'You are fine and very cool.', { m: 10 }, 'You are fine. Your knee has opinions.', { e: -12 }]]],
    ['hair', any, 'Teammate', 'Your hair is green', 'It is quite a nice green. Like a pond, but happy.', ['Special shampoo', 'Back to normal', 'You smell of oranges for a week.', { m: 3 }], ['Own it', 'Fame up', 'By Friday three others are green on purpose.', { f: 2, m: 3 }], ['Wear a hat', 'Hide', 'It is a very good hat.', { m: 1, e: 1 }]],
    ['pace', any, 'Lane mate', 'Someone keeps touching my feet', 'Not saying it is you. But it is you. Do you want to go ahead?', ['Lead the lane', 'Harder, fitter', 'No more drafting. Your lungs notice.', { endur: 0.5, e: -7 }], ['Leave five seconds', 'Peace', 'Lane harmony is restored.', { m: 4 }], ['Tap harder', 'Naughty', [0.5, 'You both laugh so much you swallow the pool.', { m: 6 }, 'You are sent to lane 8 with the breaststrokers.', { m: -3, breast: 0.3 }]]],
    ['swap', any, COACH, 'Swim something else', 'Your body is bored of the same stroke. Give me one week of all four.', ['All four', 'Weaker strokes up', 'Your breaststroke kick frightens a lifeguard.', { back: 0.4, breast: 0.4, fly: 0.4, free: 0.4, e: -8 }], ['Only backstroke', 'Look at the ceiling', 'There are 212 tiles up there.', { back: 0.8, e: -4 }], ['Stick to mine', 'Focus', 'The coach shrugs in medley.', { m: 2 }]],
    ['journal', any, 'Sports teacher', 'Write a training diary', 'Two lines a day. What you swam and how it felt. "Wet" does not count.', ['Do it properly', 'Technique, a bit of time', 'You spot that you always die on the third 50. Useful.', { tech: 0.5, s: 2 }], ['Do it for a week', 'A little', 'Day 6 is a drawing of a sandwich.', { m: 3 }], ['No thanks', 'Free time', 'You remember everything anyway. Mostly.', { e: 2 }]],
    ['rivalmsg', any, '{R}', 'See you in lane 5', 'Heard you have been training hard. Same. Loser buys the hot chocolate?', ['You are on', 'Mood up', 'You both train a little harder that week.', { m: 6, speed: 0.2, e: -3 }], ['Suggest training together', 'Good for both', 'You learn their turn. They learn your snacks.', { tech: 0.5, m: 3, e: -4 }], ['Leave it on read', 'Mysterious', 'Very cool. A bit rude.', { m: -1, f: 1 }]],
    ['rivalhurt', S => S.season > 2, '{R}', 'Missed the bus', 'My bus broke down and my kit is on it. Do you have a spare cap and goggles?', ['Lend your best pair', 'Kind', 'They swim well and post a thank you to everyone.', { m: 8, f: 2 }], ['Lend the leaky pair', 'Technically kind', 'They swim well with one eye shut.', { m: 2 }], ['You only have one', 'Awkward', 'You have three. You think about it all night.', { m: -6 }]],
    ['camp', S => S.stage >= 2, COACH, 'Altitude camp', 'One week up a mountain. No phone signal, thin air, a pool with a view of goats.', ['Go', 'Much fitter, tired, homework', 'You count goats instead of lengths.', { endur: 1, e: -12, s: -6 }], ['Go, take your books', 'Balanced', 'A goat eats chapter 7.', { endur: 0.6, e: -10 }], ['Train at home', 'Quiet pool', 'A lane to yourself for a week. Bliss.', { m: 5, e: 4 }]],
    ['film', S => S.stage >= 2, COACH, 'Video review', 'I have filmed your stroke from six angles. One of them is a duck.', ['Watch it twice', 'Technique up', 'Your left hand has been waving at people for years.', { tech: 0.6, e: -2 }], ['Watch the good bits', 'Confidence', 'You look fast. You are fast.', { m: 6 }], ['Watch the duck', 'Happy', 'Excellent body position. Great kick.', { m: 5, tech: 0.1 }]],
    ['cold', any, 'Your nose', 'A sniffle', 'It started on Wednesday. It runs faster than you do.', ['Three days in bed', 'Rested', 'Soup, blankets, a very bad film about sharks.', { e: 13, s: -3 }], ['Easy swimming only', 'Careful', 'You steam like a kettle, slowly.', { e: 3 }], ['Train as normal', 'Risky', [0.5, 'It was only chlorine.', { endur: 0.4 }, 'It was not only chlorine.', { e: -16 }]]],
    ['interview', S => S.fame >= 12, 'Local paper', 'Three quick questions', 'What do you think about when you swim? Do you like fish? Can we take a photo with a fish?', ['Yes to all', 'Fame up', 'The fish gets the bigger picture.', { f: 4, e: -2 }], ['Talk about the team', 'Mood up', 'The team cuts it out and puts it on the fridge.', { m: 6, f: 2 }], ['No time', 'Rest', 'They print "No comment, says fast swimmer".', { e: 3, f: 1 }]],
    ['kit', S => S.stage >= 1, 'Team manager', 'Kit bag chaos', 'All the bags look the same. You have somebody\'s left fin and a jar of peanut butter.', ['Sort it out for everyone', 'Popular', 'You find a sock from three seasons ago. It is moved with tongs.', { m: 6, e: -3 }], ['Paint your bag', 'Style', 'Flames. Obviously flames.', { m: 4, f: 1 }], ['Keep the peanut butter', 'Energy', 'Nobody ever asks about it.', { e: 6 }]],
    ['group', uni, 'Professor', 'Group project', 'Four people, one of them exists. That one is you.', ['Do the whole thing', 'School up, tired', 'Top marks. Three strangers thank you.', { s: 15, e: -8 }], ['Find the others', 'Takes charm', [0.6, 'They were in the library the whole time.', { s: 11, m: 3 }, 'One has moved abroad.', { s: 3, m: -3 }]], ['Hand in half', 'Easy', 'It is a very good half.', { s: -7, e: 3 }]],
    ['roommate', uni, 'Roommate', 'About the wet towels', 'There are nine. One has started to grow. Also your alarm is at 4.50.', ['Clean up and buy earplugs', 'Peace', 'You find the floor. It is blue.', { m: 5, e: -2 }], ['Bake something to say sorry', 'Mood up', 'It is flat, like a kickboard. It is eaten.', { m: 7, e: -3 }], ['Sleep at the pool', 'Extra rest', 'The lifeguard brings you a blanket.', { e: 5, m: -3 }]],
    ['kids', S => S.fame >= 30, 'A young fan', 'I want to be like you', 'I am 7 and I did 25 meters. My goggles are orange like yours. Do you get scared before races?', ['Write back: every time', 'Mood up', 'You get a drawing. You have six fingers and a cape.', { m: 11, f: 1 }], ['Invite them to practice', 'Fame and mood', 'They time your set and shout the splits. Very strict.', { m: 8, f: 3, e: -4 }], ['Send a signed cap', 'Kind', 'It is worn to bed, says the parent.', { m: 6, f: 2 }]],
    ['ice', S => S.stage >= 3, 'Trainer', 'Ice bath time', 'Four degrees, ten minutes. You may scream, but quietly.', ['Ten minutes', 'Energy up', 'You learn three new words.', { e: 9, m: -3 }], ['Two minutes', 'Some', 'You count them out loud. All 120.', { e: 5 }], ['Hot chocolate instead', 'Happy', 'The trainer pretends not to see the marshmallows.', { m: 6 }]],
    ['open', S => S.stage >= 1, 'Teammate', 'Lake swim on Sunday?', 'No walls, no line, possibly a pike. Great for the soul.', ['Swim across', 'Endurance and mood', 'You look up at halfway. The mountains do not have lane ropes.', { endur: 0.5, m: 5, e: -8 }], ['Paddle and picnic', 'Mood up', 'A pike looks at your sandwich with respect.', { m: 7 }], ['Homework day', 'School up', 'You can hear them having fun from here.', { s: 8, m: -2 }]],
    ['superstition', S => S.week >= 5, 'You', 'The lucky towel', 'It is in the wash. The big meet is soon. You have never raced without it.', ['Race with it wet', 'Loyal', 'It is a towel. Being wet is its job.', { m: 7 }], ['Choose a new one', 'Growing up', 'The new towel feels the pressure.', { m: 3, tech: 0.2 }], ['Decide luck is not real', 'Logical', [0.6, 'You feel free.', { m: 9 }, 'You knock on wood eleven times.', { m: -3 }]]],
    ['doubles', S => S.stage >= 2 && S.energy > 50, COACH, 'Double sessions', 'Twice a day for a week. I will bring bananas.', ['All of them', 'Speed and endurance, very tired', 'You ate fourteen bananas.', { speed: 0.6, endur: 0.7, e: -18, s: -4 }], ['Half of them', 'Some of it', 'Seven bananas.', { speed: 0.3, endur: 0.3, e: -8 }], ['Just the bananas', 'Energy', 'The coach is impressed by the honesty.', { e: 6 }]]
  ];
  // Sponsors: three deals in a career, each a real choice that lasts
  const DEAL = [['Fast suits', 'Faster in every race', 'It takes eleven minutes to put on. Worth it.', { deal: 'suit', m: 4 }], ['A stroke coach', 'Every practice counts more', 'She films you from below. Nobody looks good from below.', { deal: 'coach', m: 4 }], ['A recovery room', 'More energy every week', 'Giant socks full of air. You look ridiculous and feel wonderful.', { deal: 'rest', m: 4 }]];
  Q.push(...[[20, 'Your first sponsor', 'We make goggles and we like your chances. Pick what we pay for.'], [45, 'A bigger sponsor', 'Your face is going on a cereal box. What do you need to go faster?'], [75, 'The big deal', 'A whole campaign, a whole budget. One more thing to make you quicker?']].map(([n, t, x], i) => ['deal' + i, S => S.fame >= n && !(S.dealt || []).includes(i), 'Sponsor', t, x, ...DEAL]));
  function addInbox(S, r, only) {
    const pool = Q.filter(q => q[1](S) && !(S.seen || []).includes(q[0]) && /^deal/.test(q[0]) === !!only); if (!pool.length) { if (!only) S.seen = []; return null; }
    const q = only ? pool[0] : r.pick(pool), rv = r.pick(S.rivals), fill = t => t.replace('{R}', `${rv.first} ${rv.last}`).replace('{T}', S.team.name); S.seen = [...(S.seen || []), q[0]].slice(-20); if (only) (S.dealt = S.dealt || []).push(+q[0].slice(4));
    const it = { id: 'm' + (S.mail = (S.mail || 0) + 1), key: q[0], from: fill(q[2]), title: q[3], text: fill(q[4]), choices: q.slice(5).map(c => ({ label: c[0], hint: c[1] })), done: false, at: S.season * 100 + S.week }; S.inbox.unshift(it); S.inbox.length = Math.min(S.inbox.length, 8); return it;
  }
  C.answer = function (S, id, i) {
    const it = S.inbox.find(x => x.id === id), q = it && Q.find(x => x[0] === it.key), c = q && q[5 + i]; if (!c || it.done || S.phase === 'over') return { ok: false, text: '' };
    let text = c[2], fx = c[3]; if (Array.isArray(text)) { const [p, a, fa, b, fb] = text; if (rnd(S)() < p) { text = a; fx = fa; } else { text = b; fx = fb; } }
    for (const [k, v] of Object.entries(fx || {})) { if (k === 'e') S.energy = clamp(S.energy + v, 0, 100); else if (k === 'm') S.mood = clamp(S.mood + v, 0, 100); else if (k === 's') { if (S.school != null) S.school = clamp(S.school + v, 0, 100); } else if (k === 'deal') (S.deals = S.deals || []).push(v); else if (k === 'f') S.fame = clamp(S.fame + v, 0, 100); else S.me[k] = r2(clamp(S.me[k] + v * (v > 0 ? clamp((98 - S.me[k]) / 40, 0.05, 1) : 1), 5, 98)); }
    it.done = true; it.reply = text; it.choice = i; return { ok: true, text };
  };

  // ---------------------------------------------------------------- new career
  C.newCareer = function ({ first, last, sex, skin, hair, main, build, difficulty, seed } = {}) {
    seed = (seed ?? Math.floor(Math.random() * 4294967296)) >>> 0; sex = sex === 'M' ? 'M' : 'F';
    const S = { mode: 'swim', v: 1, difficulty: HARDER[difficulty] != null ? difficulty : 'normal', seed, rng: seed, season: 1, week: 2, phase: 'week', stage: 0, energy: 85, mood: 70, school: 78, fame: 0, trained: false, schedule: [], inbox: [], seen: [], mail: 0, rivals: [], trophies: [], history: [], record: { races: 0, wins: 0, g: 0, s: 0, b: 0, gamesGold: 0, gamesMedals: 0, games: 0 }, records: 0, wr: {}, gamesTeam: null, gamesRelays: null, meetRun: null, lastMeet: null, lastSeason: null, career: null, perk: null, offers: [] };
    const r = rnd(S); S.team = { ...CLUBS[seed % CLUBS.length] };
    main = [...ST, 'im'].includes(main) ? main : 'free'; build = ['sprint', 'allround', 'distance'].includes(build) ? build : 'allround';
    S.me = makeRatings(r, { id: 'me', first: String(first || r.pick(FIRST[sex])).slice(0, 14), last: String(last || r.pick(LAST)).slice(0, 16), sex, age: 14, skin: skin ?? r.int(0, 5), hair: hair ?? r.int(0, 5), main, build, pot: 97, pb: {} }, 37);
    const lines = shuffle(r, LINES), mains = shuffle(r, ['free', 'back', 'breast', 'fly', 'im']); mains[0] = main; mains[1] = main === 'im' ? r.pick(ST) : main; const used = new Set([S.me.last]), firsts = new Set([S.me.first]);
    for (let i = 0; i < 5; i++) {
      let f, l; do f = r.pick(FIRST[sex]); while (firsts.has(f)); do l = r.pick(LAST); while (used.has(l)); firsts.add(f); used.add(l);
      const v = makeRatings(r, { id: 'v' + i, first: f, last: l, sex, age: 14, skin: r.int(0, 5), hair: r.int(0, 5), main: mains[i], build: i < 2 ? build : r.pick(['sprint', 'allround', 'distance']), pot: r2(98 - i * 0.9 - r() * 1.5) }, 38 + r.norm() * 2.5 + (i === 0 ? 5 : 2));
      const rest = ST.filter(k => k !== v.main).sort((a, b) => v[b] - v[a]); v.strokes = v.main === 'im' ? ST.slice() : [v.main, i > 1 && main !== 'im' && main !== v.main ? main : rest[0]]; if (i > 1 && main !== 'im' && v.main !== 'im') v[main] = Math.max(v[main], r2(v[v.main] - 3)); Object.assign(v, { name: `${f} ${l}`, line: lines[i], team: { ...CLUBS[(seed + 1 + i * 2) % CLUBS.length] }, w: 0, l: 0 }); S.rivals.push(v);
    }
    startSeason(S); return S;
  };
  C.migrate = function (S) {
    if (!S || S.mode !== 'swim' || !S.me) return null; const D = C.newCareer({ seed: S.seed || 1, sex: S.me.sex, main: S.me.main, build: S.me.build }); for (const k in D) if (S[k] === undefined) S[k] = D[k];
    for (const k in D.me) if (S.me[k] === undefined) S.me[k] = D.me[k]; for (const k in D.record) if (S.record[k] == null) S.record[k] = 0; if (S.phase === 'meet' && !S.meetRun) S.phase = 'week'; if (!S.schedule.length) makeSchedule(S); S.v = 1; return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
