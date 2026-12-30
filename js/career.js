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
     inbox:[{id,from,title,text,choices:[{label,hint,fx:[{k,v,risk?}],risk?,later?}],done,reply?,choice?,did?:[{k,v}]}]   newest first; unanswered ones expire after 3 weeks,
           fx is exactly what happens: k is Energy|Mood|School|Fame|Free|Back|Breast|Fly|Speed|Stamina|Turns|Walls|Strength. risk: the fx shown are the good ending. later: a follow-up message comes in some weeks or next season. did: what really happened
     rivals:[{id,first,last,name,sex,skin,hair,age,main,build,strokes:[..],line,team:{name,short,c1,c2},w,l,last?:{event,won,season}, ...ratings}]   w = times YOU beat them
     me also has wall and gym (0-100): starts and turns, strength. Both make you faster on top of the ratings; walls fade slowly without practice, strength never does.
     trophies:[{season,meet,big,event,place,time,relay?}] (top 3s), history:[{season,age,stage,stageName,level,team,wins,events,medals:{g,s,b} (championships only),pbs,best:{event,time},text}]   level = stageName = the honest label,
     mrec:{'meet|event':[time,season,name|0]} (meet records broken so far, 120 at most), dare (see challenge), past:[{name,w,l}] rivals who moved on,
     record:{races,wins (every win),g,s,b (championships only: meet.big),gamesGold,gamesMedals,games (number of Games swum)}, gamesTeam:[eventIds]|null, meetRun, lastMeet (finishMeet result), lastSeason, career}

stageName(i)              -> 'Summer league','Club','Sectionals','Junior nationals','College','Nationals','National team','The Games'      STAGES = that list
level(S), levelName(S)    -> the honest stage now: 6 'National team' for a stage 7 swimmer outside a Games they qualified for
path(S)                   -> [{name, state:'done'|'now'|'next'}] for the season-end strip. College only if they went or have an offer
goals(S)                  -> up to 3 {text, progress 0-1, done}; the coach's challenge is one of them, with kind:'challenge' and reward
challenge(S)              -> null | {kind:'challenge', text, progress, done, reward (text), by (week), events:[ids that count]}
cuts(S)                   -> up to 5 {event, best|null, cut, next:'Sectionals', hit} for your best events, best chance first. One cut hit = you move up after the meet.
                             At stage 3 and 4 next is 'Nationals'. At stage 6-7 it is the time that should make the Games team / win a medal.
trainOptions(S)           -> [{id:'sprint'|'distance'|'stroke'|'walls'|'gym'|'rest', label, hint, up:[stat], energy:-n|+n, power (percent: how much a practice gives today, from mood, energy and repeating yourself)}]
train(S,id)               -> {ok, missed?:bool, gains:[{stat,delta}], text}    ok:false when already trained. missed: low School cost you the practice
                             stat is one of free back breast fly speed endur tech.   STATS {key:label}
advanceWeek(S)            -> {ok, messages:[text], why?}   ok:false when this week's meet is still waiting. Not trained yet = a light week
currentMeet(S)            -> null | {id,name,place,level (stage number),week,big,kind,max,note?,relays:[eventIds], events:[{id,seed,rank,cutFor?,cut?}]}   the meet of THIS week if not done
                             seed = your entry time (best time, or an estimate when S.me.pb has none), rank = expected place on paper, cutFor + cut = stage and time of a cut you do not have yet
nextMeet(S)               -> the next meet still to come this season (same shape as schedule items) or null
suggestEntries(S)         -> [ids]
startMeet(S, ids)         -> {ok, why}      1 to max individual events; relays are added by the coach
nextRace(S)               -> null | {event, round:'Heat'|'Final'|'Timed final', relay:bool, simOpts:{event,seed,lanes,difficulty}, subtitle, records:{pb,wr},
                             index (1..), total, lane, seed, playerLeg?, rival?:{id,name,w,l,line},
                             goal:{time,label}|null (the cut you chase here), meetRecord:{time,name,season|null (old record)}|null}   records also has mr (null for relays)      same answer until the race is finished
                             (Final rounds are added to total only when you get through)
finishRace(S,results)     -> {event, round, place, of, time, dq, pb:bool, before:previous best|null, made?:bool (through to the final / top 2 at Trials), relay,
                             split? (your relay leg), medal?:1|2|3, notes:[{kind:'pb'|'cut'|'win'|'medal'|'rival'|'final'|'team'|'record'|'meetrec'|'dare'|'dq'|'info',text}], cuts:[{event,next,cut}], rows:[{place,name,time,me}]}
                             place in a heat is the place over all heats
quickRace(S)              -> finishRace with an instant result at your own level
finishMeet(S)             -> {name, big, races:[{event,round,place,time,pb,medal}], medals:{g,s,b}, ribbons?:true (a small meet: top 3s, not medals), pbs, fame (gained), text, unlocked?:{stage,name,text}, last:bool}   quick-races whatever is left
answer(S,id,choice)       -> {ok, text, fx:[{k,v}] what really happened}
endSeason(S)              -> {season, summary (text), stage, medals:{g,s,b}, pbs, improved:[{stat,from,to}], awards:[{title,text}], rivals?:[text] (who moved on and who is new), graduated?:bool, canRetire}
offers(S)                 -> [{team:{name,short,c1,c2}, kind:'college'|'club', stage, blurb, perk}]   [] most seasons
takeOffer(S,i|null)       -> {ok, text}     null = stay (or, at 18, walk on at the local college)
canRetire(S)              -> bool (Games gold, or 30+)       retire(S) -> {ok, career:{title,text,seasons,age,best:[{event,time}],medals,games,bestStage,rivals:[{name,w,l}],fame}}
migrate(S)                -> S with missing fields filled in
HELPERS  overall(S.me) -> 0-99, topEvents(S,n) -> [eventIds], expected(S,eventId) -> seconds you should swim this week, form(S) -> {mult,label,tone:'good'|'ok'|'bad', parts:{energy,mood} (seconds in a one-minute race, minus is faster), text:'Energy -0.3 s, Mood +0.1 s'},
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
  const CUT = { 1: 46.5, 2: 56.5, 3: 65.5, 5: 75, 6: 84, 7: 90.5, 8: 94 };   // event rating whose time opens each stage (7: makes the Games team, 8: medals)
  const FIELD = [[27, 49], [36, 57], [45, 65.5], [54, 73], [61, 78.5], [68, 86], [80, 93], [83, 95.5]]; // rival ratings by level
  const HARDER = { easy: -3.6, normal: 0, hard: 2.2 }, KEEP = { easy: -0.4, normal: 0.9, hard: 1.8 }; // KEEP: how far above you the best of a field likes to be. The level decides most of it
  const deals = (S, k) => (S.deals || []).filter(x => x === k).length;
  const GROW = { train: 0.0102, base: 0.003, cap: 91 };
  // Race skills: `wall` (starts, turns, underwaters) and `gym` (strength), 0-100 on S.me. Worth rating points on top of the stroke and body ratings
  const SKILL = { wall: 5, gym: 4 }, WALLY = { free: 0.9, back: 1.12, breast: 1, fly: 1.1, im: 1.05 };
  const bonus = (sw, dist, st) => (sw.wall || 0) / 100 * SKILL.wall * (WALLY[st] || 1) * (dist >= 400 ? 0.75 : dist === 50 ? 1.12 : 1) + (sw.gym || 0) / 100 * SKILL.gym * (dist <= 100 ? 1.1 : dist <= 200 ? 1 : 0.85);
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
  const PLACES = [
    ['Kettle Road Pool', 'Sunset Outdoor Pool', 'Birchwood Rec Center', 'Duck Pond Lido', 'Elm Street Pool', 'Campground Pool', 'Snack Bar Six Lanes', 'Willow Park Baths'],
    ['Harbor Natatorium', 'Quarry Lake Aquatic Center', 'Mason Street Baths', 'Beacon Hill Pool', 'The Glasshouse', 'Railway Baths', 'Fairview Fifty', 'North Shore Natatorium', 'Old Cannery Pool'],
    ['Greywater Arena', 'University Natatorium', 'Fieldhouse Fifty', 'Copper Roof Pool', 'Alumni Aquatic Hall', 'The Echo Chamber']
  ], BIGPLACES = ['Capital Aquatic Center', 'Riverside Fifty Hall', 'Blue Dome', 'Crescent Bay Arena', 'Skyline Pool', 'The Wavehouse', 'Granite Hall', 'Lighthouse Arena'];
  const LINES = ['Hums the whole way to the blocks and never the same song', 'Shakes your hand too hard, then swims just as hard', 'Eats exactly four crackers before every race', 'Says "good luck" and somehow means it', 'Always asks what your taper is like', 'Slaps their arms so loudly the timers jump', 'Wears odd socks on deck and claims they are fast', 'Never looks at the scoreboard, always asks you instead', 'Writes race plans on their hand and washes them off', 'Has read every stroke manual twice', 'Falls asleep between heats and still makes the final', 'Brings a tiny plastic shark to every meet'];

  // ---------------------------------------------------------------- swimmers
  const rate = (sw, dist, st) => Math.min(99, LC.eventRating(sw, dist, st) + bonus(sw, dist, st)), rated = (sw, ev) => rate(sw, ev.legDist, ev.stroke);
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

  const energyPart = S => -clamp((S.energy - 55) * 0.0002, -0.009, 0.008), moodPart = S => -clamp((S.mood - 60) * 0.0002, -0.008, 0.007);
  C.form = function (S) {
    const m = meetNow(S), e = energyPart(S), o = moodPart(S), mult = 1 + e + o - (m && m.big ? 0.002 : 0);
    const label = S.energy < 25 ? 'Exhausted' : S.energy < 45 ? 'Tired' : S.mood < 40 ? 'Flat' : S.mood >= 75 && S.energy > 65 ? 'Flying' : S.energy > 80 ? 'Fresh' : 'Ready';
    const say = (x, n) => Math.abs(x) < 0.001 ? '' : `${n} ${x < 0 ? '-' : '+'}${Math.abs(x * 60).toFixed(1)} s`;
    return { mult, label, tone: S.energy < 45 || S.mood < 40 ? 'bad' : S.energy > 70 || S.mood > 75 ? 'good' : 'ok', parts: { energy: r2(e * 60), mood: r2(o * 60) }, text: [say(e, 'Energy'), say(o, 'Mood')].filter(Boolean).join(', ') };
  };
  const cheer = (S, v) => { S.mood = clamp(r2(S.mood + v), 0, 100); };
  C.expected = (S, id) => { const e = LC.EVENTS[id]; return r2(LC.ratingToTime(rated(S.me, e), e.wr) * C.form(S).mult); };
  C.level = S => S.stage < 7 ? S.stage : S.gamesTeam ? 7 : 6; C.levelName = S => C.stageName(C.level(S)); // honest: The Games only in a season you are on that team
  const seedOf = (S, id) => S.me.pb[id] || r2(LC.ratingToTime(rated(S.me, LC.EVENTS[id]), LC.EVENTS[id].wr) * 1.008);
  const cutTime = (ev, stage) => r2(LC.ratingToTime(CUT[stage], ev.wr));
  const wrOf = (S, id) => S.wr[id] || LC.EVENTS[id].wr;
  const nextStage = S => S.stage < 3 ? S.stage + 1 : S.stage < 5 ? 5 : S.stage + 1;

  // ---------------------------------------------------------------- the calendar
  const m = (kind, name, level, o) => ({ kind, name, level, ...o });
  // Several names for each place in the calendar, so seasons differ but meets come round again (their records matter)
  const NAMES = {
    league: [['Cannonball Cup', 'First Splash', 'Popsicle Open'], ['Neighbors Meet', 'Two Pools, One Trophy', 'Garden Hose Classic'], ['Pancake Invitational', 'Sunscreen Sprints', 'Thunderstorm Delay Cup'], ['Under the Lights', 'Firefly Relays', 'Last Week of Summer']],
    club: [['Fall Sprint Classic', 'Leaf Pile Open', 'Wet Sock Invitational'], ['Long Course Opener', 'Cold Tile Classic', 'Foghorn Fifty'], ['Icebreaker Open', 'Snow Boot Meet', 'New Year Splash'], ['Mid-season Open', 'Mud Season Meet', 'Last Tune-up']],
    uni: [['Rivalry Weekend', 'The Bell Game', 'Bridge Cup'], ['Winter Invitational', 'Frost Relays', 'Finals Week Classic']],
    pro: [['Pro Series: Fairview', 'Pro Series: Old Harbor', 'Pro Series: Saltmarsh'], ['Pro Series: Crescent Bay', 'Pro Series: High Desert', 'Pro Series: Stonebridge'], ['Pro Series: Greywater', 'Pro Series: Blue Dome', 'Pro Series: Lakeside']],
    last: [['Last Chance Meet', 'The Final Call', 'One More Try Open']]
  };
  const nameOf = (S, k, i) => { const a = NAMES[k][i]; return a[(hash(S.seed, k, i) + S.season) % a.length]; };
  function plan(S) { // five meets for the current stage
    const s = S.stage, g1 = C.isGames(S.season), col = S.school != null && S.me.age >= 18;
    const league = i => m('dual', nameOf(S, 'league', i), 0, { relays: i === 1 || i === 3 });
    const club = i => m('invite', nameOf(S, 'club', i), Math.min(s, 3) - (i % 2 ? 0 : s > 1 ? 1 : 0), { relays: i === 2 });
    const uni = i => m('dual', [`${S.team.name} dual meet`, nameOf(S, 'uni', 0), nameOf(S, 'uni', 1), 'Conference championships'][i], 4, { relays: true, big: i === 3 });
    if (s === 0) return [league(0), league(1), league(2), league(3), m('champs', 'Summer league finals', 0, { big: true, relays: true })];
    if (s <= 3) return [club(0), club(1), club(2), club(3), m('champs', ['', 'Regional championships', 'Sectional championships', 'Junior national championships'][s], s, { big: true, relays: true })];
    if (s === 4) return [uni(0), uni(1), uni(2), uni(3), m('champs', 'College nationals', 4, { big: true, relays: true, hard: 3 })];
    const pro = (i, hard) => m('invite', nameOf(S, 'pro', i), 5, { hard }), early = col ? [uni(0), uni(1), uni(3)] : [pro(0, -4.5), pro(1, -3), pro(2, -2)];
    const nat = name => m('nationals', name, 5, { big: true, heats: true });
    if (g1) return [...early, m('trials', 'Games Trials', 5, { big: true, heats: true, hard: S.difficulty === 'hard' ? -2 : -1 }), S.gamesTeam ? games(S) : nat('National championships')];
    if (s >= 6) return [...early, nat('National championships'), C.isWorlds(S.season) ? m('worlds', 'World championships', 6, { big: true, heats: true, relays: true }) : m('worlds', 'Continental championships', 6, { big: true, heats: true, relays: true, hard: -2 })];
    return [...early, m('invite', nameOf(S, 'last', 0), 5, { hard: -2 }), nat('National championships')];
  }
  const games = S => m('games', 'The Games', 7, { big: true, heats: true, relays: true });
  function makeSchedule(S, keep) { // `keep`: meets already swum stay as they are
    const old = keep ? S.schedule : [];
    S.schedule = plan(S).map((x, i) => old[i] && old[i].done ? old[i] : { id: `s${S.season}w${MEETS[i]}`, week: MEETS[i], place: placeOf(S, x, i), done: false, big: false, ...x });
  }
  const placeOf = (S, x, i) => { const a = x.big && x.level > 2 ? BIGPLACES : PLACES[x.level < 1 ? 0 : x.level < 4 ? 1 : 2]; return a[(hash(S.seed, 'place') + S.season * 5 + i) % a.length]; };
  const meetNow = S => S.phase === 'week' || S.phase === 'meet' ? S.schedule.find(x => x.week === S.week && !x.done) || null : null;
  C.nextMeet = S => S.schedule.find(x => !x.done) || null;
  // The level sets the field. It leans towards what a swimmer in this season of a career usually does (and a little towards you. S.hand: how many rating points slower than your ratings you race): a level never turns into a parade, and better work still wins more
  const USUAL = [47.5, 56.5, 65, 71.5, 73.6, 78.9, 83.3, 87.2, 89, 90.8, 92.5, 93.8, 94.7, 95.3, 95.8];
  function range(S, meet) {
    const [a, b] = FIELD[meet.level], h = (HARDER[S.difficulty] || 0) + (meet.hard || 0), k = KEEP[S.difficulty] ?? 1, me = sum(C.topEvents(S, 3).map(id => rated(S.me, LC.EVENTS[id]))) / 3, usual = Math.min(me + 6, USUAL[Math.min(USUAL.length, S.season) - 1]), hand = S.hand * (S.hand > 0 ? 0.95 : 0.35), lean = clamp((-hand + usual * 0.5 + me * 0.5 + k + (meet.hard || 0) * 0.7 - (b + h)) * 0.85, -4, 9);
    return [a + h + lean * 0.8, Math.min(97.5, b + h + lean)];
  }
  // Meet records: a made-up old one until somebody breaks it (S.mrec: 'meet|event' -> [time, season, name or 0 for you])
  function meetRec(S, meet, id) {
    const ev = LC.EVENTS[id]; if (ev.relay) return null; const k = S.mrec[`${meet.name}|${id.slice(1)}`]; if (k) return { time: k[0], name: k[2] || `${S.me.first} ${S.me.last}`, season: k[1] };
    const r = LC.rng(hash(S.seed, meet.name, id)), top = FIELD[meet.level][1] + (HARDER[S.difficulty] || 0) + (meet.hard || 0) + 5.5 + r() * 4;
    return { time: r2(LC.ratingToTime(Math.min(98.6, top), ev.wr)), name: `${r.pick(FIRST[S.me.sex])} ${r.pick(LAST)}`, season: null };
  }
  function allowed(S, meet) {
    if (meet.kind === 'games') return (S.gamesTeam || []).slice();
    return events(S.me.sex).filter(e => meet.level === 0 ? e.dist <= 200 && !(e.dist === 200 && ['back', 'breast', 'fly'].includes(e.stroke)) : meet.level === 1 ? e.dist <= 400 && e.id.slice(1) !== '400im' : true).map(e => e.id);
  }
  function relaysFor(S, meet) {
    if (!meet.relays) return []; const x = S.me.sex; if (S.relayLeg && meet.level < 6) return [`${x}4x100medley`]; const free = S.me.main === 'free' || (S.me.main === 'im' && S.me.free >= Math.max(S.me.back, S.me.breast, S.me.fly));
    if (meet.kind === 'games') return (S.gamesRelays || []).slice(0, 2);
    const id = free ? (S.me.build === 'distance' && meet.level >= 4 ? `${x}4x200free` : `${x}4x100free`) : `${x}4x100medley`;
    return meet.level >= 6 && Math.max(...ST.map(k => rate(S.me, 100, k))) < 83 ? [] : [id];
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
    ids.sort((a, b) => near(b) - near(a)); const n = Math.min(c.max, S.energy > 50 || c.big ? c.max : 2), pick = ids.slice(0, n);
    // the last place at a small meet goes to the coach's challenge, or to something you have not raced this season
    if (!c.big && n > 1) { const d = dareIds(S).filter(id => ids.includes(id)).sort((a, b) => near(b) - near(a)); const x = d.find(id => !pick.includes(id)), y = ids.find(id => !S.evs.includes(id) && near(id) > near(ids[0]) - 7); if (!d.some(id => pick.includes(id)) && (x || y)) pick[n - 1] = x || (pick.includes(y) ? pick[n - 1] : y); }
    return [...new Set(pick)].sort((a, b) => order(a) - order(b));
  };
  const order = id => LC.EVENT_LIST.findIndex(e => e.id === id);

  // ---------------------------------------------------------------- goals and cuts
  const cutLabel = st => st === 7 ? 'Games team pace' : st === 8 ? 'Games medal pace' : `${C.stageName(st)} cut`;
  C.cuts = function (S) {
    const st = Math.min(8, nextStage(S)), next = st === 8 ? 'Games medal' : C.stageName(st);
    return C.topEvents(S, 8).map(id => { const cut = cutTime(LC.EVENTS[id], st), best = S.me.pb[id] || null; return { event: id, best, cut, next, hit: best != null && best <= cut }; })
      .sort((a, b) => (a.best || a.cut * 1.2) / a.cut - (b.best || b.cut * 1.2) / b.cut).slice(0, 5);
  };
  // ---------------------------------------------------------------- the coach's challenge: a reason to try other events. One at a time, S.dare
  const events17 = S => S.evs.length;
  function dareIds(S) { const d = S.dare; if (!d || d.done) return []; const a = events(S.me.sex).filter(e => e.dist <= 400); return d.ev ? [d.ev] : (d.st ? a.filter(e => e.stroke === d.st) : a.filter(e => !S.evs.includes(e.id))).map(e => e.id); }
  function newDare(S, r) {
    if (S.stage >= 7 && S.gamesTeam) return; const small = S.schedule.filter(x => !x.done && !x.big), next = small[0]; if (!next) return;
    const by = small[Math.min(1, small.length - 1)].week, can = allowed(S, next), me = S.me, best = C.overall(me), mainName = me.main, W = id => LC.EVENTS[id].short, last = S.dared || [];
    const fresh = can.filter(id => { const e = LC.EVENTS[id]; return !S.evs.includes(id) && !last.includes(id) && e.dist <= 400 && e.stroke !== (mainName === 'im' ? 'none' : mainName) && rated(me, e) > best - 16; });
    const other = can.filter(id => !S.evs.includes(id) && !last.includes(id) && LC.EVENTS[id].dist <= 800 && rated(me, LC.EVENTS[id]) > best - 12), again = can.filter(id => me.pb[id] && !last.includes(id) && LC.EVENTS[id].dist <= 400 && id !== C.topEvents(S, 1)[0]);
    const spare = ST.filter(k => k !== me.main && k !== 'free' && rate(me, 100, k) > best - 14 && !last.includes('leg' + k)), relay = S.schedule.some(x => !x.done && x.relays && x.week > next.week && x.level < 6) && !S.relayLeg && spare.length, u = r(); let d = null;
    const st = id => LC.EVENTS[id].stroke === 'im' ? 'tech' : LC.EVENTS[id].stroke, amount = k => r2(clamp((99 - me[k]) / 22, 0.4, 2.2));
    if (relay && u < 0.3) { const k = r.pick(spare); d = { k: 'relay', st: k, by, text: `The medley relay needs a ${LC.STROKES[k].toLowerCase()} leg. Race any ${k} event by week ${by}`, fx: { [k]: amount(k), m: 6 }, plus: 'The relay spot' }; last.push('leg' + k); }
    else if (S.week <= 3 && u < 0.5) { const n = S.stage === 0 ? 5 : 6; d = { k: 'season', n, by: LAST_WEEK, text: `Race ${n} different events this season`, fx: { wall: 4, f: 2, m: 6 } }; }
    else if (again.length && u < 0.65) { const id = r.pick(again); d = { k: 'time', ev: id, t: me.pb[id], by, text: `Beat your best in the ${W(id)} by week ${by}`, fx: { gym: 3, m: 6 } }; last.push(id); }
    else if (fresh.length || other.length) { const id = r.pick(fresh.length ? fresh : other), k = st(id); d = { k: 'race', ev: id, by, text: `Coach dare: swim the ${W(id)} by week ${by}`, fx: { [k]: amount(k), m: 5, f: 1 } }; last.push(id); }
    if (d) { S.dare = { ...d, season: S.season, at: 0, done: false }; S.dared = last.slice(-10); }
  }
  function dareStep(S, ev, before, time) { // after an individual race. The note when it is done
    const d = S.dare; if (!d || d.done || time == null) return null; const e = LC.EVENTS[ev];
    if (d.k === 'season') d.at = events17(S); if (!(d.k === 'season' ? d.at >= d.n : d.k === 'relay' ? e.stroke === d.st : d.ev === ev && (d.k !== 'time' || time < d.t))) return null;
    d.done = true; if (d.k === 'relay') S.relayLeg = d.st; const won = fxList(S, d.fx); applyFx(S, won); d.won = [d.plus, ...won.map(fxWord)].filter(Boolean).join(', '); return `Challenge done! ${d.won}`;
  }
  C.challenge = function (S) {
    const d = S.dare; if (!d || d.season !== S.season) return null;
    return { kind: 'challenge', text: d.text, progress: d.done ? 1 : d.k === 'season' ? clamp(events17(S) / d.n, 0, 0.99) : 0, done: !!d.done, reward: d.won || [d.plus, ...fxList(S, d.fx).map(fxWord)].filter(Boolean).join(', '), by: d.by, events: dareIds(S) };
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
    const ch = C.challenge(S); if (ch) { if (C.isGames(S.season) && S.stage >= 5 && out.length > 2) out.unshift(...out.splice(1, 1)); out.splice(1, 0, ch); }
    return out.slice(0, 3);
  };

  // ---------------------------------------------------------------- training weeks
  const TRAIN = [
    { id: 'sprint', label: 'Sprint', hint: 'Short, fast, long rests. For the 50 and 100', up: ['speed'], energy: -13 }, { id: 'distance', label: 'Distance', hint: 'Many lengths, one song. For the 200 and up', up: ['endur'], energy: -15 },
    { id: 'stroke', label: 'Stroke', hint: 'Your best stroke, over and over', up: [], energy: -12 }, { id: 'walls', label: 'Walls', hint: 'Time off every start and turn. Fades if you stop', up: ['tech'], energy: -10 },
    { id: 'gym', label: 'Gym', hint: 'Slow to build, never lost', up: ['speed', 'endur'], energy: -17 }, { id: 'rest', label: 'Rest', hint: 'Sleep and homework', up: [], energy: 26 }
  ];
  // The same practice again and again teaches less: by how often it is in your last four
  const STALE = [1, 1, 0.96, 0.92, 0.88], stale = (S, id) => S.recent.filter(x => x === id).length;
  const spirit = S => clamp(0.52 + S.mood / 135, 0.65, 1.2), fuel = S => S.energy < 20 ? 0.45 : S.energy < 40 ? 0.75 : 1;
  const bestStrokes = sw => ST.slice().sort((a, b) => sw[b] - sw[a]);
  C.trainOptions = S => TRAIN.map(t => ({ ...t, power: t.id === 'rest' ? 100 : Math.round(100 * spirit(S) * fuel(S) * STALE[stale(S, t.id)]), hint: t.id === 'rest' && S.school == null ? 'Sleep, stretch, real food' : t.id !== 'rest' && stale(S, t.id) > 2 ? 'Again? Your body is bored. Mix it up' : t.hint, up: t.id === 'stroke' ? (S.me.main === 'im' ? ST.slice() : [S.me.main, bestStrokes(S.me).find(k => k !== S.me.main)]) : t.up.slice() }));
  const WORDS = { sprint: ['Your arms are noodles. Fast noodles.', 'You beat the pace clock twice.', 'All out, all morning. The coach nods, which is a lot.'], distance: ['Lane 4, one hundred lengths, one song stuck in your head.', 'You stop counting at 5000 meters.', 'Long and steady. The black line is an old friend now.'], stroke: ['Drill, drill, swim. Something clicks on the last length.', 'The coach films it and says "that one".', 'Smoother. Even lane 5 noticed.'], walls: ['Twenty turns, two jammed toes, one perfect one.', 'You come up further out every time.', 'Tight streamline, like a pencil.'], gym: ['Pull-ups until they turn into hang-downs.', 'Stairs will be a problem tomorrow.', 'You carry the medicine ball like a baby, then drop it.'], rest: ['Ten hours of sleep and a proper breakfast.', 'You remember what weekends are for.', 'Nap, pasta, nap.'] };
  C.train = function (S, id) {
    const o = C.trainOptions(S).find(t => t.id === id); if (!o || S.phase !== 'week' || S.trained) return { ok: false, gains: [], text: S.trained ? 'You have trained this week.' : 'No practice now.' };
    const r = rnd(S), before = { ...S.me }; S.trained = true; S.lastTrain = id;
    if (id === 'rest') { S.grind = 0; S.energy = clamp(S.energy + o.energy, 0, 100); cheer(S, 2); if (S.school != null) S.school = clamp(S.school + 10, 0, 100); return { ok: true, gains: [], text: r.pick(WORDS.rest) }; }
    if (S.school != null && S.school < 40 && r() < 0.5) { S.school = clamp(S.school + 14, 0, 100); S.energy = clamp(S.energy + 6, 0, 100); return { ok: true, missed: true, gains: [], text: 'Your grades are slipping, so the coach sent you to the library instead of the pool.' }; }
    const k = GROW.train * fuel(S) * spirit(S) * STALE[stale(S, id)] * (0.85 + r() * 0.3) * (S.perk === id ? 1.2 : 1) * (1 + 0.14 * deals(S, 'coach')), main = q => { if (S.me.main === 'im') for (const s of ST) gain(S, s, k * q * 0.62); else gain(S, S.me.main, k * q); };
    const skill = (key, x) => { const a = S.me[key]; S.me[key] = r2(Math.min(100, a + x * (1 - a / 100) * k / GROW.train)); return S.me[key] - a; }; let text = r.pick(WORDS[id]); S.recent = [id, ...S.recent].slice(0, 4); S.grind++;
    const top = LC.EVENTS[C.topEvents(S, 1)[0]], sec = (d0) => Math.max(0.01, LC.ratingToTime(d0, top.wr) - LC.ratingToTime(rated(S.me, top), top.wr)).toFixed(2), was = rated(S.me, top);
    main(0.5); for (const x of ['speed', 'endur', 'tech']) gain(S, x, k * 0.6); skill('wall', 2.4); skill('gym', 1.5); // any swimming is swimming
    if (id === 'stroke') { if (S.me.main === 'im') for (const s of ST) gain(S, s, k * 1); else { gain(S, o.up[0], k * 1.8); gain(S, o.up[1], k * 0.6); } }
    else if (id === 'sprint') { gain(S, 'speed', k * 2); main(0.65); }
    else if (id === 'distance') { gain(S, 'endur', k * 2.4); main(1.15); }
    else if (id === 'walls') { gain(S, 'tech', k * 1.3); main(0.5); skill('wall', 5.6); }
    else { gain(S, 'speed', k * 0.8); gain(S, 'endur', k * 0.8); main(0.8); skill('gym', 4); }
    if (id === 'walls' || id === 'gym') text += ` ${sec(was)} s faster in the ${top.short}.`;
    S.energy = clamp(S.energy + o.energy, 0, 100); if (S.school != null) S.school = clamp(S.school - 2.5, 0, 100);
    return { ok: true, gains: RATED.map(s => ({ stat: s, delta: r2(S.me[s] - before[s]) })).filter(x => x.delta >= 0.05), text };
  };
  // Where mood settles: rested, on top of school and with some fun in the last weeks it is around 68. All work and no fun pulls it down
  function weekMood(S, msg) {
    const dull = Math.max(0, S.grind - 3) * 2.5, base = 51 - (S.energy < 30 ? 14 : S.energy < 50 ? 6 : 0) - (S.school != null && S.school < 40 ? 9 : 0) - Math.min(15, dull); S.mood = clamp(r2(S.mood + (base - S.mood) * 0.2), 0, 100);
    if (S.mood < 45) msg.push(dull > 4 ? 'All work, no fun. Mood is low, so practice sticks less. Rest or do something silly.' : 'Mood is low. You race slower and practice sticks less.');
  }
  C.advanceWeek = function (S) {
    if (S.phase !== 'week') return { ok: false, messages: [], why: 'Not now.' }; if (meetNow(S)) return { ok: false, messages: [], why: 'The meet is this week. Swim it first.' };
    const r = rnd(S), msg = []; if (!S.trained) { S.energy = clamp(S.energy + 12, 0, 100); msg.push('A light week. Your legs say thank you.'); }
    for (const k of RATED) gain(S, k, GROW.base); S.energy = clamp(S.energy + 9 + 4 * deals(S, 'rest'), 0, 100); weekMood(S, msg); S.me.wall = r2(S.me.wall * 0.992);
    S.week = Math.min(LAST_WEEK, S.week + 1); S.trained = false; const now = S.season * 100 + S.week;
    if (S.dare && !S.dare.done && S.week > S.dare.by) S.dare = null; if ((!S.dare || S.dare.done && S.week > S.dare.by) && S.week < 8) { newDare(S, r); if (S.dare && !S.dare.done) msg.push(`New challenge: ${S.dare.text}`); }
    S.inbox = S.inbox.filter(i => !i.done && /^deal/.test(i.key) || now - i.at < (i.done ? 2 : 3)); if (S.school != null && S.school < 40) msg.push('School is slipping. A rest week helps you catch up.'); if (S.energy < 25) msg.push('You are running on empty. Rest before the next meet.');
    const dl = addInbox(S, r, true) || comeBack(S, r); if (dl) msg.push(`New message: ${dl.title}`);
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
  const myTarget = (S, sw, dist, st, flying) => (LC.ratingToTime(rate(sw, dist, st), LC.legRecord(sw.sex, dist, st)) - (flying ? 0.5 : 0)) * C.form(S).mult * (1 + S.meetRun.form) * (1 - 0.0022 * deals(S, 'suit'));
  const strokesOf = (rv, ev) => ev.stroke === 'im' ? rv.main === 'im' || LC.eventRating(rv, 200, 'im') > LC.eventRating(rv, 200, rv.main === 'im' ? 'free' : rv.main) - 4 : rv.strokes.includes(ev.stroke);
  // Everybody in the event except you: {id, n, t: today's time, w: team index, sp, en, te, sk, ha, rv?}
  function makeEntrants(S, meet, q, count) {
    const ev = LC.EVENTS[q.ev], r = LC.rng(q.seed), [lo, hi] = range(S, meet), list = [], used = new Set([S.me.last]);
    const near = S.rivals.map(v => ({ v, x: rated(v, ev) + (HARDER[S.difficulty] || 0) * 0.3 })).filter(o => strokesOf(o.v, ev) && o.x > lo - 5 && o.x < hi + 3.5).sort((a, b) => hash(q.seed, a.v.id) - hash(q.seed, b.v.id)).slice(0, meet.heats ? 1 : 2);
    for (const { v, x } of near) { used.add(v.last); list.push({ id: v.id, n: `${v.first} ${v.last}`, t: r2(LC.ratingToTime(Math.min(98, x + r.norm() * 0.9), ev.wr)), w: -1, sp: Math.round(v.speed), en: Math.round(v.endur), te: Math.round(v.tech), sk: v.skin, ha: v.hair, rv: 1 }); }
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
    const mineR = ev.legStrokes.map(st => rate(s, d, st)), strong = lo + (hi - lo) * (0.5 + r() * 0.3);
    const leg = ev.stroke === 'medley' && S.relayLeg && meet.level < 6 ? ev.legStrokes.indexOf(S.relayLeg) : ev.stroke === 'medley' ? mineR.indexOf(Math.max(...mineR)) : mineR[0] > strong ? 3 : r.int(0, 2);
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
    { const me = lanes.find(l => l.player), used = new Set([Math.round(me.seed * 100)]); for (const l of lanes.sort((a, b) => a.seed - b.seed || (a.id < b.id ? -1 : 1))) if (l !== me) { let c = Math.round(l.seed * 100); while (used.has(c)) c++; used.add(c); l.seed = c / 100; } } // no two equal entry times
    lanes.sort((a, b) => a.seed - b.seed).forEach((l, i) => { l.lane = LC.LANE_ORDER[i]; }); const mine = lanes.find(l => l.player), rl = q.relay ? null : lanes.map(l => S.rivals.find(v => v.id === l.id)).find(Boolean);
    lanes.sort((a, b) => a.lane - b.lane);
    const sub = q.relay ? `${LC.STROKES[ev.legStrokes[mine.playerLeg]]}, ${['off the gun', 'with a flying start', 'the leg nobody remembers and everybody needs', 'bring it home'][mine.playerLeg]}` : q.round === 'Heat' ? 'Heat: the fastest 8 of 24 swim the final' : rl ? `${rl.first} ${rl.last} is in lane ${lanes.find(l => l.id === rl.id).lane}` : meet.name;
    const mr = meetRec(S, meet, q.ev), st = Math.min(8, nextStage(S)), want = q.relay ? 0 : cutTime(ev, st), goal = q.relay || S.me.pb[q.ev] <= want ? null : { time: want, label: cutLabel(st) };
    return { event: q.ev, round: q.round, relay: !!q.relay, simOpts: { event: q.ev, seed: q.seed, lanes, difficulty: S.difficulty }, subtitle: sub, records: { pb: q.relay ? null : S.me.pb[q.ev] || null, wr: wrOf(S, q.ev), mr: mr ? mr.time : null }, meetRecord: mr, goal, index: M.i + 1, total: M.queue.length, lane: mine.lane, seed: mine.seed, ...(q.relay ? { playerLeg: mine.playerLeg } : {}), ...(rl ? { rival: { id: rl.id, name: `${rl.first} ${rl.last}`, w: rl.w, l: rl.l, line: rl.line } } : {}) };
  };
  C.quickRace = function (S) { const n = C.nextRace(S); return n ? C.finishRace(S, LC.Sim.quick({ ...n.simOpts, lanes: n.simOpts.lanes.map(l => ({ ...l, player: false })) })) : null; };
  const ORD = ['', '1st', '2nd', '3rd']; const nth = n => ORD[n] || n + 'th';
  C.finishRace = function (S, results) {
    const n = C.nextRace(S); if (!n || !Array.isArray(results)) return null; const M = S.meetRun, meet = meetNow(S), q = M.queue[M.i], ev = LC.EVENTS[q.ev], mine = results.find(x => x.id === 'me') || {}, notes = [], cuts = [], add = (kind, text) => notes.push({ kind, text });
    const time = mine.dq || !isFinite(mine.time) || mine.time == null ? null : mine.time, dq = time == null ? mine.dq || 'Did not finish' : null, heat = q.round === 'Heat', real = n.simOpts.lanes, mine0 = real.find(l => l.player), nameOf = id => (real.find(l => l.id === id) || {}).name;
    let rows = results.map(x => ({ id: x.id, name: nameOf(x.id), time: x.dq ? null : x.time, me: x.id === 'me' })), made, before = null, pb = false, medal, split;
    if (heat) { const r = LC.rng(hash(q.seed, 'heat')); for (const e of q.field) if (!rows.some(x => x.id === e.id)) rows.push({ id: e.id, name: e.n, time: r2(e.t * (1 + r.norm() * 0.003)), me: false }); }
    rows.sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || (b.me ? 1 : 0) - (a.me ? 1 : 0)); rows.forEach((x, i) => { x.place = x.time == null ? null : i && rows[i - 1].time === x.time ? rows[i - 1].place : i + 1; });
    const place = rows.find(x => x.me)?.place ?? null, paper = 1 + real.filter(l => l.seed < n.seed).length, seen = real.filter(l => { const t = rows.find(x => x.id === l.id)?.time; return l.id !== 'me' && t != null && time != null && t < time; }).length + 1; S.record.races++; S.energy = clamp(S.energy - (q.relay ? 3 : ev.dist >= 400 ? 6 : 4), 0, 100);
    if (dq) { add('dq', dq === 'False start' ? 'False start. Everyone has one. Not everyone has it at a meet.' : `Disqualified: ${dq}`); cheer(S, -8); }
    if (time != null && !q.relay) {
      before = S.me.pb[q.ev] || null; pb = before == null || time < before;
      if (pb) { S.me.pb[q.ev] = time; if (before) { M.pbs++; S.seasonPbs++; } cheer(S, before ? 0.8 : 0); add('pb', before ? `Best time by ${(before - time).toFixed(2)}` : 'Your first official time in this event'); }
      const st = nextStage(S); if (st <= 6) { const cut = cutTime(ev, st); if (time <= cut && !(before && before <= cut)) { cuts.push({ event: q.ev, next: C.stageName(st), cut }); add('cut', `${C.stageName(st)} cut made: ${LC.fmt(cut)}`); } }
    }
    if (!q.relay) { // mood follows the result against what the entry list promised
      if (time != null) S.hand = r2(S.hand * 0.88 + 0.12 * clamp((time / mine0.target - 1) / 0.0042, -6, 12)); if (time != null) cheer(S, clamp((paper - seen) * 1.1, -6, 3) + (time > n.seed * 1.01 ? -4 : time > n.seed * 1.002 ? -2.5 : 0) - (seen >= real.length - 1 ? 1.5 : 0)); if (!S.evs.includes(q.ev)) S.evs.push(q.ev);
      if (time != null) { const e0 = ev.stroke === 'im' ? ST.slice().sort((a, b) => S.me[a] - S.me[b])[0] : ev.stroke; gain(S, e0, heat ? 0.002 : e0 === S.me.main ? 0.003 : 0.006); gain(S, ev.dist >= 200 ? 'endur' : 'speed', 0.0015); } // racing teaches, most of all in a stroke you rarely swim
      const best = rows.find(x => x.place === 1); if (best && best.time < n.records.mr) { const key = `${meet.name}|${q.ev.slice(1)}`; delete S.mrec[key]; S.mrec[key] = best.me ? [best.time, S.season, 0] : [best.time, S.season, best.name]; const ks = Object.keys(S.mrec); if (ks.length > 120) delete S.mrec[ks.find(k => S.mrec[k][2]) || ks[0]]; if (best.me) { add('meetrec', `Meet record! ${n.meetRecord.season != null && n.meetRecord.name === `${S.me.first} ${S.me.last}` ? `Yours was ${LC.fmt(n.records.mr)}` : `${n.meetRecord.name} had ${LC.fmt(n.records.mr)}`}`); cheer(S, 3); M.fame += meet.level >= 5 ? 1.5 : 0.6; } }
      const dn = dareStep(S, q.ev, before, time); if (dn) add('dare', dn);
    }
    if (time != null && time < wrOf(S, q.ev)) { S.wr[q.ev] = time; S.records++; add('record', 'A new world record!'); S.fame = clamp(S.fame + 6, 0, 100); }
    if (heat) {
      made = place != null && place <= 8; add('final', made ? `${nth(place)} of 24. You are in the final` : dq ? 'No final this time' : `${nth(place)} of 24. The final takes 8`);
      if (made) { const r = LC.rng(hash(q.seed, 'final')), f = rows.filter(x => x.place != null && !x.me).slice(0, 7).map(x => { const e = q.field.find(y => y.id === x.id); return { ...e, s: x.time, t: r2(Math.min(e.t, x.time) * (0.9995 + r.norm() * 0.002)) }; }); let at = M.queue.findIndex(x => x.relay); if (at < 0) at = M.queue.length; M.queue.splice(at, 0, { ev: q.ev, round: 'Final', seed: hash(q.seed, 'f'), field: f, mySeed: time }); }
      if (!made) cheer(S, -3); delete q.field;
    } else {
      if (place != null && place <= 3) { medal = place; M.medals['gsb'[place - 1]]++; if (meet.big) S.record['gsb'[place - 1]]++; add(place === 1 ? 'win' : 'medal', q.relay ? `${nth(place)} in the relay. Group hug, very wet` : place === 1 ? 'You won!' : `${nth(place)}: a ${meet.big ? 'medal' : 'ribbon'}`); if (place === 1) S.record.wins++;
        if (meet.kind === 'games') { S.record.gamesMedals++; if (place === 1) S.record.gamesGold++; }
        S.trophies.push({ season: S.season, meet: meet.name, big: meet.big, event: q.ev, place, time, ...(q.relay ? { relay: true } : {}) }); if (S.trophies.length > 150) { const k = S.trophies.findIndex(t => !t.big); S.trophies.splice(k < 0 ? 0 : k, 1); }
        M.fame += [3, 2, 1][place - 1] * [0.4, 0.7, 1, 1.4, 1.6, 3, 6, 16][meet.level] * (meet.big ? 1.6 : 1); cheer(S, meet.big ? 4 - place : 0.5); }
      for (const l of q.relay ? [] : real) { const v = S.rivals.find(x => x.id === l.id), rt = v && rows.find(x => x.id === v.id); if (!v || time == null || !rt || rt.time == null) continue; const won = time < rt.time; v[won ? 'w' : 'l']++; v.met = { event: q.ev, won, season: S.season }; add('rival', won ? `You beat ${v.first} `.trim() + ` by ${(rt.time - time).toFixed(2)}. It is ${v.w}-${v.l}` : `${v.first} got you by ${(time - rt.time).toFixed(2)}. It is ${v.w}-${v.l}`); }
      if (meet.kind === 'trials') { made = place != null && place <= 2; if (made) { M.made.push(q.ev); add('team', 'Top 2. You are going to the Games!'); }
        const x = S.me.sex; if (place && ev.stroke === 'free' && ev.dist <= 200 && ev.dist >= 100 && place <= (ev.dist === 100 ? 5 : 4)) { M.relayMade.push(`${x}4x${ev.dist}free`); if (!made) add('team', `${nth(place)}: a relay place at the Games!`); } if (place === 1 && ev.dist === 100) M.relayMade.push(`${x}4x100medley`); }
      delete q.field;
    }
    if (q.relay && mine.legs) { split = mine.legs[n.playerLeg] && mine.legs[n.playerLeg].time; if (split) add('info', `Your leg: ${LC.fmt(split)}`); }
    M.cuts.push(...cuts.map(c => c.event)); M.races.push({ event: q.ev, round: q.round, place, time, pb, ...(pb && before == null ? { first: true } : {}), ...(medal ? { medal } : {}) }); M.i++;
    return { event: q.ev, round: q.round, place, of: rows.length, time, dq, pb, before, ...(made !== undefined ? { made } : {}), relay: !!q.relay, ...(split ? { split } : {}), ...(medal ? { medal } : {}), notes, cuts, rows: rows.map(({ place, name, time, me }) => ({ place, name, time, me })) };
  };
  C.finishMeet = function (S) {
    if (S.phase !== 'meet') return null; for (let i = 0; i < 30 && C.quickRace(S); i++);
    const M = S.meetRun, x = meetNow(S), big = M.medals, total = big.g + big.s + big.b, finals = M.races.filter(a => a.round !== 'Heat' && a.place).map(a => a.place), best = finals.length ? Math.min(...finals) : null; let unlocked = null, wait = false;
    const fame = Math.round((M.fame + M.pbs * 0.3 + (x.level >= 5 && best ? 2 : 0)) * 0.42 * (1 - S.fame / 118)); S.fame = clamp(S.fame + fame, 0, 100);
    if (x.kind === 'games') S.record.games++;
    const up = (st, name, text) => { S.stage = Math.max(S.stage, st); unlocked = { stage: S.stage, name, text }; };
    if (x.kind === 'trials' && (M.made.length || M.relayMade.length)) { S.gamesTeam = [...new Set(M.made)]; S.gamesRelays = [...new Set(M.relayMade)]; up(7, 'The Games', `You made the ${HOME.name} team for the Games.`); cheer(S, 14); S.energy = clamp(S.energy + 20, 0, 100); }
    else {
      const st = nextStage(S);
      if (S.stage === 0 && S.season === 1 && x.week < 4) wait = M.cuts.length > 0; // one fast day is not enough: they come and watch you once more
      else if (S.stage === 0 && x.big && total && !Object.entries(S.me.pb).some(([id, t]) => t <= cutTime(LC.EVENTS[id], 1))) up(1, 'Club', `A medal at the finals. ${S.team.name} would like you all year round, even in the cold.`);
      else if (st <= 6 && Object.entries(S.me.pb).some(([id, t]) => t <= cutTime(LC.EVENTS[id], st))) up(st, C.stageName(st), ['', `Fast enough for ${S.team.name}'s race squad. Club season starts now.`, 'You have a Sectionals cut. Bigger pools, faster lanes.', 'Junior nationals! The best your age in the country.', '', 'A Nationals cut. You will race the grown-ups now.', 'The national team called. You get a jacket with a flag on it.'][st]);
      else if (S.stage === 5 && x.kind === 'nationals' && M.races.some(a => a.round === 'Final' && a.place && a.place <= 3 && !LC.EVENTS[a.event].relay)) up(6, 'National team', 'A national medal. The national team called, and you get a jacket with a flag on it.');
    }
    const text = total && !x.big ? `${[[big.g, 'win', 'wins'], [big.s + big.b, 'ribbon', 'ribbons']].filter(a => a[0]).map(a => `${a[0]} ${a[0] > 1 ? a[2] : a[1]}`).join(' and ')}${M.pbs ? `, ${M.pbs} best time${M.pbs > 1 ? 's' : ''}` : ''}.` : total ? `${[[big.g, 'gold'], [big.s, 'silver'], [big.b, 'bronze']].filter(a => a[0]).map(a => a[0] + ' ' + a[1]).join(', ')}${M.pbs ? ` and ${M.pbs} best time${M.pbs > 1 ? 's' : ''}` : ''}.` : M.pbs ? `${M.pbs} best time${M.pbs > 1 ? 's' : ''}. The work is working.` : best ? `Best finish: ${nth(best)}. Some days the water is heavy.` : 'One to learn from.', said = wait ? text + ' A Club cut! They want to watch you once more before they call.' : text;
    x.done = true; x.result = { medals: big, pbs: M.pbs, text: said }; S.seasonWins += big.g; if (x.big) for (const k of 'gsb') S.seasonMedals[k] += big[k];
    const last = x.week === LAST_WEEK, out = { name: x.name, big: x.big, races: M.races, medals: big, ...(x.big ? {} : { ribbons: true }), pbs: M.pbs, fame, text: said, ...(unlocked ? { unlocked } : {}), last };
    S.meetRun = null; S.lastMeet = out; S.phase = last ? 'offseason' : 'week'; if (unlocked && !last) makeSchedule(S, true); return out;
  };

  // ---------------------------------------------------------------- seasons
  function startSeason(S) {
    S.week = S.season === 1 ? 2 : 1; S.trained = false; S.phase = 'week'; S.gamesTeam = null; S.gamesRelays = null; S.seasonPbs = 0; S.seasonMedals = { g: 0, s: 0, b: 0 }; S.energy = 85; S.mood = r2(clamp(S.mood * 0.5 + 31, 0, 100)); S.grind = 0; S.recent = []; S.evs = []; S.seasonWins = 0; S.relayLeg = null; S.dare = null; S.offers = []; S.start = Object.fromEntries(RATED.map(k => [k, S.me[k]])); makeSchedule(S);
    S.h2h = Object.fromEntries(S.rivals.map(v => [v.id, [v.w, v.l]])); const r = rnd(S); newDare(S, r); const nf = S.newFace; S.newFace = null; if (nf && S.rivals.some(v => v.id === nf.id)) S.pend.push({ key: ['newface', 'newface1', 'newface2'][S.season % 3], at: 0, rv: nf.id, o: nf.o }); if (!comeBack(S, r)) addInbox(S, r);
  }
  // The strip at the end of a season. College only for people who went (or have an offer now), the Games only done when they swam there
  C.path = function (S) {
    const now = C.level(S), offer = !S.college && S.phase === 'offers' && S.offers.some(o => o.kind === 'college');
    const out = C.STAGES.map((name, i) => ({ i, name, state: i === now ? 'now' : i === 4 ? (S.college ? 'done' : 'next') : i === 7 ? (S.record.games > 0 ? 'done' : 'next') : i < now ? 'done' : 'next' })).filter(x => x.i !== 4 || S.college || offer || now === 4);
    if (offer && now > 4) { const c = out.splice(out.findIndex(x => x.i === 4), 1)[0]; out.splice(out.findIndex(x => x.i === now) + 1, 0, c); } return out.map(({ name, state }) => ({ name, state }));
  };
  C.canRetire = S => S.phase !== 'over' && S.phase !== 'meet' && (S.record.gamesGold > 0 || S.me.age >= 30);
  C.endSeason = function (S) {
    if (S.phase !== 'offseason') return S.lastSeason; const r = rnd(S), md = S.seasonMedals, awards = [], a0 = S.me.age;
    const best = Object.entries(S.me.pb).map(([event, time]) => ({ event, time, x: time / LC.EVENTS[event].wr })).sort((a, b) => a.x - b.x)[0], improved = RATED.map(k => ({ stat: k, from: Math.round(S.start[k]), to: Math.round(S.me[k]), d: S.me[k] - S.start[k] })).filter(x => x.to > x.from).sort((a, b) => b.d - a.d).slice(0, 4).map(({ stat, from, to }) => ({ stat, from, to }));
    if (S.seasonPbs >= 6) awards.push({ title: 'Most improved', text: `${S.seasonPbs} best times this season` }); if (S.seasonWins >= 5) awards.push({ title: 'Swimmer of the season', text: `${S.seasonWins} wins` }); if (S.evs.length >= 8) awards.push({ title: 'Swiss army swimmer', text: `Raced ${S.evs.length} different events` });
    const rv = S.rivals.find(v => { const h = (S.h2h || {})[v.id] || [0, 0]; return v.w - h[0] > v.l - h[1] && v.w - h[0] >= 2; }); if (rv) awards.push({ title: 'Bragging rights', text: `You had the better of ${rv.first} `.trim() + ' this season' });
    if (!awards.length) awards.push({ title: r.pick(['Loudest cheer from lane 8', 'Best towel fold', 'Golden pull buoy', 'Most snacks shared']), text: 'Voted by the team, almost seriously' });
    const text = `Season ${S.season}, age ${a0}. ${S.seasonPbs} best time${S.seasonPbs === 1 ? '' : 's'}, ${md.g + md.s + md.b || 'no'} championship medal${md.g + md.s + md.b === 1 ? '' : 's'}. ${S.gamesTeam ? 'You swam at the Games.' : `Racing at ${C.levelName(S)} level.`}`, lv = C.level(S);
    S.history.push({ season: S.season, age: a0, stage: lv, stageName: C.stageName(lv), level: C.stageName(lv), team: S.team.name, wins: S.seasonWins, events: S.evs.length, medals: { ...md }, pbs: S.seasonPbs, best: best ? { event: best.event, time: best.time } : null, text });
    // a year passes
    const age = ++S.me.age, moved = turnRivals(S, r); S.me.wall = r2(S.me.wall * 0.92); if (age > 30) for (const k of RATED) S.me[k] = r2(Math.max(20, S.me[k] - (age - 30) * 0.35 * (k === 'speed' ? 1.3 : 1)));
    let graduated = false; S.offers = []; const top = C.overall(S.me);
    if (age === 18) S.offers = shuffle(r, COLLEGES).slice(0, top > 72 ? 4 : top > 58 ? 3 : 2).map((team, i) => ({ team, kind: 'college', stage: 4, ...PERKS[(i + (S.seed % 3)) % PERKS.length] }));
    else if (age === 22 && S.school != null) { graduated = true; S.school = null; S.offers = shuffle(r, PRO).slice(0, 3).map((team, i) => ({ team, kind: 'club', stage: S.stage, ...PERKS[(i + 1) % PERKS.length] })); }
    S.phase = 'offers'; return S.lastSeason = { season: S.season, summary: text, stage: S.stage, medals: { ...md }, pbs: S.seasonPbs, improved, awards, ...(moved.length ? { rivals: moved } : {}), ...(graduated ? { graduated } : {}), canRetire: C.canRetire(S) };
  };
  const PERKS = [{ perk: 'sprint', blurb: 'Loud, fast, short sets. Their sprint group trains to music.' }, { perk: 'distance', blurb: 'They count in kilometers and smile about it.' }, { perk: 'walls', blurb: 'Underwater cameras on every wall and a coach who loves them.' }, { perk: 'gym', blurb: 'A weight room bigger than the pool. Bring a snack.' }, { perk: 'stroke', blurb: 'A stroke coach who can fix anything except their own car.' }];
  function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  C.offers = S => S.phase === 'offers' ? S.offers : [];
  C.takeOffer = function (S, i) {
    if (S.phase !== 'offers') return { ok: false, text: 'No offers now.' }; const o = i == null ? null : S.offers[i], walkOn = !o && S.me.age === 18 && S.offers.length; if (i != null && !o) return { ok: false, text: 'That offer is gone.' };
    let text = 'Same lane, same coach, new season.';
    if (o) { S.team = { ...o.team }; S.perk = o.perk; text = `Welcome to ${o.team.name}. The cap is a bit tight.`; } else if (walkOn) { S.team = T('Millbrook College', 'MBC', '#1e9be0', '#ffffff'); text = 'You walk on at Millbrook College. Nobody knows your name yet.'; }
    if ((o && o.kind === 'college') || walkOn) { S.stage = Math.max(S.stage, 4); S.school = 75; S.collegeYear = 1; S.college = true; } S.season++; startSeason(S); return { ok: true, text };
  };
  C.retire = function (S) {
    if (!C.canRetire(S)) return { ok: false, career: null }; const R = S.record, me = S.me, best = Object.entries(me.pb).map(([event, time]) => ({ event, time })).sort((a, b) => a.time / LC.EVENTS[a.event].wr - b.time / LC.EVENTS[b.event].wr).slice(0, 5);
    const title = R.gamesGold > 1 ? 'A legend of the sport' : R.gamesGold ? 'Games champion' : R.gamesMedals ? 'Games medalist' : R.games ? 'Went to the Games' : S.stage >= 6 ? 'National team swimmer' : S.stage >= 5 ? 'Nationals regular' : 'A swimmer for life';
    S.career = { title, text: `${me.first} ${me.last} swam ${R.races} races in ${S.history.length} seasons, won ${R.wins} of them and still cannot walk past a pool without checking the pace clock.`, seasons: S.history.length, age: me.age, best, medals: { g: R.g, s: R.s, b: R.b }, games: { swum: R.games, medals: R.gamesMedals, gold: R.gamesGold }, bestStage: C.stageName(Math.max(C.level(S), ...S.history.map(h => h.stage))), rivals: S.rivals.map(v => ({ name: `${v.first} ${v.last}`, w: v.w, l: v.l })).concat(S.past).sort((a, b) => b.w + b.l - a.w - a.l).slice(0, 5), fame: Math.round(S.fame) };
    S.phase = 'over'; return { ok: true, career: S.career };
  };
  // A year of growing up: usually 0 to 1.5% faster for a teenager, less later. Talent (tal, 0-1) decides who keeps up with you
  function growRival(v, r) {
    const pct = (0.25 + 1.05 * v.tal + r.norm() * 0.16) * (v.age <= 18 ? 1 : v.age <= 21 ? 0.62 : v.age <= 24 ? 0.42 : v.age <= 27 ? 0.2 : 0) - (v.age > 28 ? 0.25 * (v.age - 28) : 0), room = clamp((98 - C.overall(v)) / 9, 0, 1), up = pct > 0 ? clamp(pct, 0, 1.5) / 0.42 * room : Math.max(-3, pct / 0.42);
    for (const k of RATED) v[k] = r2(clamp(v[k] + up + r.norm() * 0.25, 5, 98));
  }
  function newRival(S, r, level, main, build) {
    const sex = S.me.sex, known = S.rivals.concat(S.me), id = 'v' + (S.rid = (S.rid || 0) + 1); let f, l; do f = r.pick(FIRST[sex]); while (known.some(v => v.first === f)); do l = r.pick(LAST); while (known.some(v => v.last === l) || S.past.some(v => v.name.endsWith(l)));
    const mine = S.me.main, free = LINES.filter(x => !known.some(v => v.line === x)), v = makeRatings(r, { id, first: f, last: l, sex, age: S.me.age + r.int(0, 1), skin: r.int(0, 5), hair: r.int(0, 5), main, build: build || r.pick(['sprint', 'allround', 'distance']), pot: 97, tal: r2(0.35 + r() * 0.65) }, level - 3.5);
    const rest = ST.filter(k => k !== v.main).sort((a, b) => v[b] - v[a]); v.strokes = v.main === 'im' ? ST.slice() : [v.main, mine !== 'im' && mine !== v.main ? mine : rest[0]]; if (mine !== 'im' && v.main !== 'im') v[mine] = Math.max(v[mine], r2(v[v.main] - 2));
    const shift = level - C.overall(v); for (const k of RATED) v[k] = r2(clamp(v[k] + shift, 5, 98)); const teams = S.stage >= 5 && S.me.age >= 22 ? PRO : S.me.age >= 18 ? COLLEGES : CLUBS, t = r.pick(teams.filter(x => x.short !== S.team.short));
    return Object.assign(v, { name: `${f} ${l}`, line: r.pick(free.length ? free : LINES), team: { ...t }, w: 0, l: 0 });
  }
  // Everybody is a year older. Up to two rivals you have left behind (or who have stopped) make room for new faces near your level
  function turnRivals(S, r) {
    const out = [], me = C.overall(S.me); for (const v of S.rivals) { v.age++; growRival(v, r); }
    const gap = v => me - C.overall(v), busy = v => S.pend.some(p => p.rv === v.id), gone = S.rivals.filter(v => !busy(v) || v.age > 31).filter(v => gap(v) > 6 || v.age > 31 || gap(v) < -14).sort((a, b) => gap(b) - gap(a)).slice(0, 2);
    for (const v of gone) {
      const at = S.rivals.indexOf(v), mains = S.rivals.filter(x => x !== v).map(x => x.main), main = mains.filter(x => x === S.me.main).length < 2 ? S.me.main : r.pick([...ST, 'im'].filter(x => !mains.includes(x)).concat(ST.filter(x => x !== S.me.main)));
      const star = !S.rivals.some(x => x !== v && gap(x) < -4) && me < 88, n = newRival(S, r, clamp(me + (star ? 7 + r() * 3 : 0.5 + r() * 5) * clamp((99 - me) / 25, 0.25, 1), 30, 96), main); if (star) n.tal = r2(0.9 + r() * 0.1); const old = `${v.first} ${v.last}`; S.past = S.past.concat({ name: old, w: v.w, l: v.l }).sort((a, b) => b.w + b.l - a.w - a.l).slice(0, 8);
      if (S.college === undefined) S.college = false; S.rivals[at] = n; const why = v.age > 31 ? `${old} has hung up the goggles.` : gap(v) < 0 ? `${old} has moved to a faster league.` : r.pick([`${old} has switched to water polo.`, `${old} is racing closer to home this year.`, `${old} swims for fun now and looks very happy.`]);
      out.push(`${why} New rival: ${n.first} ${n.last}.`); S.newFace = { id: n.id, o: out.length > 1 ? 'Two new names this year.' : why };
    }
    return out;
  }

  // ---------------------------------------------------------------- inbox
  // [key, when, from, title, text, ...choices]. choice = [label, hint, reply, fx]. A risk is [chance, reply, fx, other reply, other fx] in place of the reply.
  // fx: e energy, m mood, s school, f fame, main your best stroke, wall, gym or a stat. next: [key, weeks] a message that comes back later (99 = next season)
  const COACH = 'Coach', any = () => true, inSchool = S => S.school != null, young = S => S.me.age < 18, uni = S => S.me.age >= 18 && S.school != null, later = () => false;
  const Q = [
    ['five', any, COACH, 'Morning practice, 5:15', 'Pool is free at 5:15 on Tuesday. It will be dark and cold. It will also be fast.', ['Be there', 'Fitter, sleepier', 'You are in before your brain wakes up. It counts.', { endur: 1.8, e: -11, m: -3 }], ['Sleep', 'Rested', 'The bed wins by a body length.', { e: 12, m: 2 }], ['Go, then nap in class', 'Fit and fresh, bad notes', 'You wake up with a keyboard printed on your face.', { endur: 1.8, s: -14 }]],
    ['exam', inSchool, 'Class rep', 'Exam on Monday', 'It covers chapters 4 to 9. You have read the word "chapter".', ['Study all weekend', 'School up, tired eyes', 'You know what mitochondria do now. Everyone does.', { s: 18, e: -6, m: -3 }], ['Swim, then cram', 'Risky', [0.5, 'The only chapter you read is the only one that comes up.', { s: 8, main: 1.4 }, 'It was chapters 4 to 19.', { s: -16, m: -6 }]], ['Study on the pool deck', 'A little of everything', 'Your notes are wet, but they are yours.', { s: 9, e: -2 }]],
    ['shave', S => S.week >= 7, 'Relay captain', 'Shaving party', 'Everyone at my place on Thursday. Bring a razor and a towel you do not love.', ['Go', 'Mood up, up late', 'Eleven swimmers, one shower, no hair. You feel like a dolphin.', { m: 14, e: -8 }], ['Do it at home', 'Quiet and quick', 'You miss a spot behind the knee, as always.', { m: 4, e: 3 }], ['Not this time', 'Early night', 'You keep the arm hair. It has earned it.', { e: 10, m: -6 }]],
    ['shoulder', any, 'Trainer', 'That sore shoulder', 'It is not broken, it is annoyed. What would you like to do about it?', ['Kick sets for a week', 'Heals, legs burn', 'Your legs have never been so popular.', { wall: 4, e: -6, m: -4 }], ['Rest it', 'Energy back', 'Ice, films, ice. It forgives you.', { e: 14, endur: -0.4 }], ['Ignore it', 'Risky', [0.45, 'It was just tight. Lucky you.', { main: 2 }, 'It was not just tight. It says it will be in touch.', { e: -18, m: -8, next: ['shoulder2', 3] }]]],
    ['suit', any, 'Swim shop', 'The new race suit', 'It costs a lot, takes 25 minutes to put on and makes you feel like a torpedo.', ['Pay with a weekend job', 'Mood up, tired', 'You get it on with two helpers and a plastic bag.', { m: 13, e: -9 }], ['Borrow an old one', 'Free, mostly fits', 'It has somebody else\'s name in it. They were fast.', { m: 4 }], ['The training suit is fine', 'Drag is a gym', 'You save the money for snacks. Wise.', { gym: 2, m: -3 }]],
    ['birthday', young, 'Mom', 'Your little brother turns 8', 'The party is on Saturday, same time as the long practice. He has asked if you will do the cannonball contest.', ['Go to the party', 'Mood up, practice missed', 'You judge the cannonballs. He gets a 10. He was always getting a 10.', { m: 15, endur: -0.6 }], ['Practice, then cake', 'Both, tired', 'You arrive with wet hair and eat two people\'s cake.', { m: 6, endur: 0.8, e: -11 }], ['Send a video', 'More practice, less cake', 'He watches it six times. He still asks where you were.', { endur: 1.6, m: -10 }]],
    ['politics', S => S.stage >= 1, 'Relay captain', 'Who anchors?', 'Two of you want the last leg. The whole team is pretending not to listen.', ['Ask for it', 'Brave', [0.55, 'You get it. Now you have to be fast.', { m: 12, f: 2 }, 'You get the third leg and a long talk about teamwork.', { m: -9 }]], ['Offer to lead off', 'Kind', 'The captain hugs you. You also get the clean start.', { m: 4, wall: 1.5 }], ['Suggest a swim-off', 'Fair and tiring', 'You both swim out of your skin. Lane 6 sells tickets.', { speed: 1.8, e: -12 }]],
    ['coach', S => S.season > 1, 'Club office', 'A new assistant coach', 'She has a stopwatch in each hand and wants to change your turns.', ['Try her way', 'Better walls, odd week', 'You hit the wall twice. The third turn is magic.', { wall: 6, m: -7 }], ['Meet halfway', 'Polite', 'You trade one drill each, like trading cards.', { wall: 2.5, m: 1 }], ['Keep your turns', 'Comfort', 'She writes something down. You will never know what.', { m: 7 }]],
    ['social', any, 'Teammate', 'Post the video?', 'I filmed you falling off the kickboard. It is art. Can I post it?', ['Yes', 'Fame up, dignity down', 'Forty thousand views. A stranger calls you Kickboard.', { f: 5, m: -5 }], ['Only with my race after it', 'A bit of both', 'The race gets fewer likes. It was a better race.', { f: 2, m: 1 }], ['Please no', 'Peace', 'It lives on in the group chat only.', { m: 6 }]],
    ['sponsor', S => S.fame >= 18, 'Goggle company', 'Would you wear our goggles?', 'They are orange. We would send you eleven pairs and put your face on a bus.', ['Say yes', 'Fame up, photo day', 'The bus goes past your school. Twice a day.', { f: 7, e: -12 }], ['Ask for a team pack', 'Mood up', 'Everyone looks like a surprised fish.', { m: 10, f: 1, e: -3 }], ['Focus on swimming', 'An extra session', 'They send you a pair anyway. They leak.', { main: 1.2, e: -4 }]],
    ['homesick', S => uni(S) && S.me.age <= 20, 'Dad', 'How is college?', 'The dog sleeps outside your room. We are fine. The dog is not fine.', ['Go home for the weekend', 'Mood up, practice missed', 'The dog knocks you over. You sleep eleven hours.', { m: 16, e: 6, main: -0.6 }], ['Long video call', 'Good', 'The dog licks the screen. Mom pretends not to cry.', { m: 8, s: -5 }], ['Say you are too busy', 'True, but', 'You look at a photo of the dog for a while.', { s: 10, main: 0.8, m: -10 }]],
    ['goggles', any, 'You', 'The goggles leak', 'Left eye, every dive. You own one other pair, and it is from when you were nine.', ['Buy the good ones', 'No drama', 'Dry eyes. You had forgotten there was a black line.', { m: 6 }], ['Learn to dive chin down', 'Better starts, tired', 'Forty dives later it stops leaking. It was your chin.', { wall: 5, e: -10 }], ['Wear the childhood pair', 'Bold', [0.5, 'They have cartoon frogs on them. You feel unbeatable.', { m: 16 }, 'The strap snaps on the block, in front of everyone.', { m: -8 }]]],
    ['prom', S => inSchool(S) && S.me.age >= 16 && young(S), 'Friend', 'School dance', 'It is the night before a big morning set. You have been asked to bring the playlist.', ['Dance until ten', 'Mood up, tired', 'You dance like a swimmer: all arms.', { m: 16, e: -12 }], ['One hour, then bed', 'Careful fun', 'You leave as the good song starts. Naturally.', { m: 6, e: -2 }], ['Stay home', 'A great morning set', 'You send the playlist. It is all warm-up songs.', { endur: 1.8, m: -8 }]],
    ['teach', any, 'Pool manager', 'Help with the little ones?', 'The Saturday beginners need a helper. They bite, but not hard.', ['Every Saturday', 'Less rest, long memory', 'A six-year-old floats for the first time and tells everyone it was you.', { m: 9, e: -10, f: 1, next: ['teach2', 99] }], ['Just this once', 'Nice', 'You are now called "Coach Shark".', { m: 6, e: -4 }], ['Not this season', 'Rest', 'The manager understands. The little ones draw you anyway.', { e: 9, m: -2 }]],
    ['pasta', any, 'Team parents', 'Pasta night', 'We have made nine kilos. It is not enough, is it?', ['Eat until it is gone', 'Energy', 'It was not enough.', { e: 11, m: 2 }], ['Eat, talk, do the dishes', 'Popular', 'The parents want to adopt you.', { m: 11, e: 2, s: -4 }], ['Take a box home', 'School up', 'Tomato sauce on page 112 forever.', { s: 11, e: 4 }]],
    ['taper', S => S.week >= 8, COACH, 'Taper is a strange time', 'You are resting, so you feel terrible. This is normal. Do not try new sports.', ['Trust it', 'Energy up, restless', 'You nap like a professional.', { e: 16, m: -4 }], ['A few fast 25s', 'Sharp', 'The third one feels like flying.', { speed: 1.4, wall: 1, e: -5 }], ['Try skateboarding', 'Really?', [0.55, 'You are fine and very cool.', { m: 17, f: 1 }, 'You are fine. Your knee has opinions.', { e: -16, m: -3 }]]],
    ['hair', any, 'Teammate', 'Your hair is green', 'It is quite a nice green. Like a pond, but happy.', ['Special shampoo', 'Back to normal', 'You smell of oranges for a week.', { m: 6 }], ['Own it', 'Fame up, some staring', 'By Friday three others are green on purpose.', { f: 4, m: -2 }], ['Swim more, notice less', 'Work', 'Nobody sees your hair under water.', { main: 1, e: -5 }]],
    ['pace', any, 'Lane mate', 'Someone keeps touching my feet', 'Not saying it is you. But it is you. Do you want to go ahead?', ['Lead the lane', 'Harder, fitter', 'No more drafting. Your lungs notice.', { endur: 1.8, e: -11 }], ['Leave five seconds', 'Peace', 'Lane harmony is restored.', { m: 6 }], ['Tap harder', 'Naughty', [0.5, 'You both laugh so much you swallow the pool.', { m: 13 }, 'You are sent to lane 8 with the breaststrokers.', { m: -7, breast: 1.5 }]]],
    ['swap', any, COACH, 'Swim something else', 'Your body is bored of the same stroke. Give me one week of all four.', ['All four', 'Every stroke up, tired', 'Your breaststroke kick frightens a lifeguard.', { free: 1, back: 1, breast: 1, fly: 1, e: -13 }], ['Only backstroke', 'Look at the ceiling', 'There are 212 tiles up there.', { back: 2.5, e: -6 }], ['Stick to mine', 'Focus', 'The coach shrugs in medley.', { main: 1, m: 1 }]],
    ['journal', any, 'Sports teacher', 'Write a training diary', 'Two lines a day. What you swam and how it felt. "Wet" does not count.', ['Do it properly', 'Pays off next season', 'You spot that you always die on the third 50. Useful.', { m: -4, e: -3, next: ['journal2', 99] }], ['Do it for a week', 'A little', 'Day 6 is a drawing of a sandwich.', { m: 5 }], ['Turn it in as homework', 'School up', 'You get a B plus and a comment about spelling.', { s: 9 }]],
    ['rivalmsg', any, '{R}', 'See you in lane 5', 'Heard you have been training hard. Same. Loser buys the hot chocolate?', ['You are on', 'Comes back in two weeks', 'You both train a little harder that week.', { speed: 0.8, e: -5, next: ['bet2', 2] }], ['Suggest training together', 'Work and company', 'You learn their turn. They learn your snacks.', { wall: 3, m: 3, e: -9 }], ['Leave it on read', 'Mysterious', 'Very cool. A bit rude.', { f: 2, e: 3, m: -3 }]],
    ['rivalhurt', S => S.season > 1, '{R}', 'Missed the bus', 'My bus broke down and my kit is on it. Do you have a spare cap and goggles?', ['Lend your best pair', 'Kind. They will remember', 'They swim well. You swim with one eye full of pool.', { m: -4, f: 1, next: ['favor', 4] }], ['Lend the leaky pair', 'Technically kind', 'They swim well with one eye shut.', { m: 3 }], ['You only have one', 'Awkward', 'You have three. You use the quiet to do extra dives.', { wall: 2, m: -8 }]],
    ['camp', S => S.stage >= 2, COACH, 'Altitude camp', 'One week up a mountain. No phone signal, thin air, a pool with a view of goats.', ['Go', 'Much fitter, tired, homework', 'You count goats instead of lengths.', { endur: 3, e: -16, s: -12 }], ['Go, take your books', 'Balanced', 'A goat eats chapter 7.', { endur: 1.6, e: -12, m: -3 }], ['Train at home', 'Quiet pool', 'A lane to yourself for a week. Bliss.', { m: 8, e: 6 }]],
    ['film', S => S.stage >= 2, COACH, 'Video review', 'I have filmed your stroke from six angles. One of them is a duck.', ['Watch it twice', 'Better, and humbler', 'Your left hand has been waving at people for years.', { main: 1.8, m: -7 }], ['Watch the good bits', 'Confidence', 'You look fast. You are fast.', { m: 9 }], ['Watch the duck', 'Kick like a duck', 'Excellent body position. Great kick.', { wall: 2, m: 3, s: -4 }]],
    ['cold', any, 'Your nose', 'A sniffle', 'It started on Wednesday. It runs faster than you do.', ['Three days in bed', 'Rested, behind', 'Soup, blankets, a very bad film about sharks.', { e: 15, s: -8 }], ['Easy swimming only', 'Careful', 'You steam like a kettle, slowly.', { e: 4, wall: 1 }], ['Train as normal', 'Risky', [0.5, 'It was only chlorine.', { main: 1.6, endur: 1 }, 'It was not only chlorine.', { e: -20, m: -5 }]]],
    ['interview', S => S.fame >= 12, 'Local paper', 'Three quick questions', 'What do you think about when you swim? Do you like fish? Can we take a photo with a fish?', ['Yes to all', 'Fame up, smells of fish', 'The fish gets the bigger picture.', { f: 6, e: -5, m: -3 }], ['Talk about the team', 'Mood up', 'The team cuts it out and puts it on the fridge.', { m: 9, f: 1 }], ['No time', 'Rest', 'They print "No comment, says fast swimmer".', { e: 8 }]],
    ['kit', S => S.stage >= 1, 'Team manager', 'Kit bag chaos', 'All the bags look the same. You have somebody\'s left fin and a jar of peanut butter.', ['Sort it out for everyone', 'Popular, slow', 'You find a sock from three seasons ago. It is moved with tongs.', { m: 10, e: -6 }], ['Paint your bag', 'Style', 'Flames. Obviously flames.', { m: 3, f: 2 }], ['Keep the peanut butter', 'Energy', 'Nobody ever asks about it. You do think about it.', { e: 10, m: -3 }]],
    ['group', uni, 'Professor', 'Group project', 'Four people, one of them exists. That one is you.', ['Do the whole thing', 'School up, tired', 'Top marks. Three strangers thank you.', { s: 20, e: -12 }], ['Find the others', 'Takes charm', [0.6, 'They were in the library the whole time.', { s: 14, m: 5 }, 'One has moved abroad.', { s: -4, m: -6 }]], ['Hand in half', 'More pool time', 'It is a very good half.', { s: -12, main: 1.4 }]],
    ['roommate', uni, 'Roommate', 'About the wet towels', 'There are nine. One has started to grow. Also your alarm is at 4.50.', ['Clean up and buy earplugs', 'Peace', 'You find the floor. It is blue.', { m: 7, e: -4 }], ['Bake something to say sorry', 'Mood up, no homework', 'It is flat, like a kickboard. It is eaten.', { m: 12, s: -7 }], ['Sleep at the pool', 'First one in', 'The lifeguard brings you a blanket.', { endur: 1.4, m: -8 }]],
    ['kids', S => S.fame >= 30, 'A young fan', 'I want to be like you', 'I am 7 and I did 25 meters. My goggles are orange like yours. Do you get scared before races?', ['Write back: every time', 'Mood up', 'You get a drawing. You have six fingers and a cape.', { m: 10 }], ['Invite them to practice', 'Fame up, long day', 'They time your set and shout the splits. Very strict.', { f: 5, speed: 0.8, e: -9 }], ['Send a signed cap', 'Quick', 'It is worn to bed, says the parent.', { f: 2, m: 3 }]],
    ['ice', S => S.stage >= 3, 'Trainer', 'Ice bath time', 'Four degrees, ten minutes. You may scream, but quietly.', ['Ten minutes', 'Energy up, joy down', 'You learn three new words.', { e: 16, m: -7 }], ['Two minutes', 'Some', 'You count them out loud. All 120.', { e: 6 }], ['Hot chocolate instead', 'Happy', 'The trainer pretends not to see the marshmallows.', { m: 9, e: -2 }]],
    ['open', S => S.stage >= 1, 'Teammate', 'Lake swim on Sunday?', 'No walls, no line, possibly a pike. Great for the soul.', ['Swim across', 'Stamina, very tired', 'You look up at halfway. The mountains do not have lane ropes.', { endur: 2, m: 3, e: -14 }], ['Paddle and picnic', 'Mood up', 'A pike looks at your sandwich with respect.', { m: 11, s: -4 }], ['Homework day', 'School up', 'You can hear them having fun from here.', { s: 13, m: -4 }]],
    ['superstition', S => S.week >= 5, 'You', 'The lucky towel', 'It is in the wash. The big meet is soon. You have never raced without it.', ['Race with it wet', 'Loyal', 'It is a towel. Being wet is its job.', { m: 9, e: -3 }], ['Choose a new one', 'Growing up', 'The new towel feels the pressure.', { m: 3 }], ['Decide luck is not real', 'Logical', [0.6, 'You feel free.', { m: 15 }, 'You knock on wood eleven times.', { m: -7 }]]],
    ['doubles', S => S.stage >= 2 && S.energy > 50, COACH, 'Double sessions', 'Twice a day for a week. I will bring bananas.', ['All of them', 'Much fitter, very tired', 'You ate fourteen bananas.', { speed: 2, endur: 2, e: -24, m: -6 }], ['Half of them', 'Some of it', 'Seven bananas.', { speed: 1, endur: 1, e: -11 }], ['Just the bananas', 'Energy', 'The coach is impressed by the honesty.', { e: 9, m: 2 }]],
    // round 3
    ['counter', S => S.stage >= 1, 'Teammate', 'Count for me?', 'I have the 1500 on Sunday and I always lose count around 900. Will you hold the numbers?', ['Count every length', 'They will owe you', 'You dip the board in the water and shout. They hear nothing and love it.', { m: 3, e: -6, next: ['counter2', 3] }], ['Swim it with them', 'Stamina', 'You lose count around 900.', { endur: 2, e: -12 }], ['You have homework', 'School up', 'They do 1600 to be safe.', { s: 10, m: -4 }]],
    ['quit', S => S.season > 1, 'Lane mate', 'Thinking of stopping', 'I have not dropped time in a year. Is it still worth getting up for?', ['Talk for an hour after practice', 'Late home, matters', 'You mostly listen. They come on Monday.', { e: -7, s: -4, next: ['quit2', 99] }], ['Race them for fun', 'Good for both', 'They win by a fingertip. They have not smiled like that since May.', { speed: 0.8, m: 5, e: -7 }], ['Say it is their choice', 'Honest', 'It is. The lane feels wide on Tuesday.', { m: -6, endur: 1 }]],
    ['bus', S => S.stage >= 1, 'Team manager', 'Four hours on the bus', 'The film player is broken. It is stuck on a cooking show. Where do you want to sit?', ['At the back, playing cards', 'Mood up', 'You lose eleven granola bars and win a friend.', { m: 12, e: -5 }], ['In front, with your books', 'School up', 'You learn about rivers. You feel a little sick.', { s: 12, m: -3 }], ['By the window, asleep', 'Rested', 'You wake up with a pattern of the seat on your cheek.', { e: 11 }]],
    ['grandma', any, 'Grandma', 'Which one is you?', 'I found the live stream. Everyone has a cap on. Could you do something so I know which one is you?', ['Wave behind the block', 'Mood up', 'Three swimmers wave back. She claps for all of you.', { m: 11 }], ['Win, so the camera finds you', 'Pressure', [0.45, 'The camera finds you. So does she.', { m: 14, f: 3 }, 'She cheers for lane 6 all the way. Lane 6 is touched.', { m: -5 }]], ['Teach her to read a heat sheet', 'A long call', 'She now knows your splits. She has notes on the third 50.', { main: 1, s: -6 }]],
    ['heatsheet', any, 'Meet office', 'About your name', 'There is a small mistake on the heat sheet. You are down as "Milk". Shall we fix it?', ['Yes please', 'Calm', 'It now says "Milkk". You let it go.', { m: 4, e: 2 }], ['Keep it', 'Fame up, forever', 'The whole stand shouts for Milk. It will never stop.', { f: 5, m: -3 }], ['Swim angry', 'Fast and tired', 'You are the fastest dairy product in the building.', { speed: 1.4, e: -8 }]],
    ['cap', any, 'You', 'Your cap just ripped', 'Two minutes to go, and it has made the sound. The only spare in reach belongs to another team.', ['Wear the other team\'s cap', 'Funny', 'Your coach cheers for the wrong lane for 50 meters.', { m: 7, f: 1 }], ['No cap', 'Hair everywhere', 'You feel fast. You see nothing.', { speed: 1, m: -4 }], ['Tape it', 'Engineering', [0.5, 'It holds. The team calls you the mechanic.', { m: 12 }, 'It leaves with the first turn. Somebody in lane 2 screams.', { m: -6 }]]],
    ['swimathon', S => S.stage >= 1, 'Club office', 'Swim-a-thon', 'Two hundred lengths to pay for new backstroke flags. The old ones are mostly string.', ['All two hundred', 'Stamina, fame, very tired', 'You see colors at 170. The flags are lovely.', { endur: 2, f: 2, e: -17 }], ['Fifty, and sell cookies', 'A good day', 'The cookies raise more than you do.', { m: 8, e: -5 }], ['Sponsor somebody else', 'Keep your legs', 'You pay by the length. They will not stop.', { e: 5, m: -2 }]],
    ['fees', S => S.stage >= 1 && young(S), 'Dad', 'The car is making a noise', 'It is a swimming noise. It only does it at five in the morning. Can you find another way to practice this month?', ['Bike', 'Strong legs, tired', 'Uphill both ways. You check on a map. It is.', { gym: 4, e: -9 }], ['Ask for a lift', 'Company', 'Five swimmers, one small car, one wet dog.', { m: 9, s: -5 }], ['Skip the mornings', 'Sleep', 'The car rests. So do you.', { e: 12, endur: -0.8 }]],
    ['science', S => inSchool(S) && young(S), 'Science teacher', 'Science fair', 'You could do volcanoes again. Or something you know about.', ['Test drag on the whole team', 'School up, pays off later', 'You tow them all with a rope. One of them is a much worse shape than he thinks.', { s: 8, e: -10, next: ['science2', 2] }], ['Volcano', 'Easy', 'It is a good volcano. It is always a good volcano.', { s: 7, m: 3 }], ['Skip the fair', 'Pool time', 'You get a letter home and a very clean catch.', { main: 1.4, s: -11 }]],
    ['tutor', inSchool, 'Math teacher', 'You are good at dividing by 50', 'Would you help two younger students? They think fractions are personal.', ['Every Wednesday', 'School and mood, less pool', 'You explain splits. They get it at once.', { s: 11, m: 6, main: -0.6 }], ['Once', 'A little', 'They draw you a graph. It is of you.', { s: 5, m: 2 }], ['Say you have practice', 'True', 'You divide 1500 by 50 all evening.', { endur: 1.4, m: -3 }]],
    ['snow', S => young(S), 'School office', 'Snow day', 'The school is closed. The pool, for reasons nobody will explain, is open.', ['Walk to the pool', 'Whole pool, frozen hair', 'Your hair snaps. It is worth it.', { main: 2, e: -11 }], ['Sled with the neighbors', 'Mood up', 'You keep a streamline all the way into a bush.', { m: 13, e: -6 }], ['Catch up on everything', 'School up', 'You are now ahead. It feels illegal.', { s: 13, e: 3 }]],
    ['pullups', S => S.stage >= 1, 'Strength coach', 'Pull-up contest', 'Friday, last one hanging wins. The breaststrokers have been training in secret.', ['Go for it', 'Strength, sore', 'You come second to someone called Tiny.', { gym: 6, e: -13 }], ['Be the judge', 'Mood up', 'You give out sevens. There is a complaint.', { m: 9 }], ['Stretch instead', 'Loose', 'You can touch your toes. Yours, not someone else\'s.', { wall: 1.5, e: 5 }]],
    ['dolphin', S => S.stage >= 2, COACH, 'Underwater camera day', 'I have rented it until six. Nobody goes home until somebody looks like a dolphin.', ['Stay until six', 'Great walls, tired', 'At 5:58 you look like a dolphin. A tired one.', { wall: 8, e: -14 }], ['Do your ten and go', 'Some', 'You look like a fast sofa. Better than last year.', { wall: 3, e: -4 }], ['Make faces at the camera', 'Mood up', 'The coach plays it at the team dinner. In slow motion.', { m: 10, f: 1, wall: -1 }]],
    ['noodles', any, 'Pool manager', 'Lane 4 is taken', 'Aqua aerobics has moved to Thursday. They have noodles and they outnumber you.', ['Join in', 'Mood up', 'It is harder than it looks. Doris, 81, corrects your posture.', { m: 11, e: -4 }], ['Swim around them', 'Speed, bruises', 'You learn to change lanes under water. Nobody else can do that.', { speed: 1.6, e: -6, m: -4 }], ['Go to the gym', 'Strength', 'You can hear the disco through the wall.', { gym: 4, e: -9 }]],
    ['shirt', S => S.stage >= 1, 'Relay captain', 'Team shirt', 'We need a design by tonight. So far we have a fish with arms and it is upsetting people.', ['Draw all night', 'Mood and fame, tired', 'It is a fish without arms. Everybody cheers.', { m: 9, f: 2, e: -11 }], ['Vote for the fish', 'Quick', 'You wear it. Strangers cross the street.', { m: 5 }], ['Plain and fast', 'Focus', 'The shirt says "swim". It cannot be argued with.', { main: 0.8, m: -2 }]],
    ['relayoff', S => S.stage >= 1, 'Relay captain', 'You left early', 'Three hundredths. The computer says you left before the touch. Everyone is very nice about it, which is worse.', ['Practice takeovers all week', 'Better starts', 'Forty takeovers. You could do it in the dark. You did, twice.', { wall: 6, e: -10 }], ['Buy everyone pancakes', 'Mood up', 'You are forgiven at pancake four.', { m: 12, e: 2, s: -4 }], ['Say sorry and go home', 'Rest, not much sleep', 'You leave the block early in your dreams as well.', { e: 7, m: -6 }]],
    ['breakfast', any, 'Mom', 'You cannot live on cereal', 'I counted. Four bowls. That is a box a day. Shall we learn to cook something?', ['Learn three real meals', 'Pays off all season', 'You can make eggs, rice and a mistake.', { s: -5, m: -2, next: ['breakfast2', 3] }], ['Cook for the whole family', 'Mood up', 'The smoke alarm sings along.', { m: 10, e: -4 }], ['Five bowls', 'Energy now', 'You are eighty percent milk.', { e: 10, m: -2 }]],
    ['taperfail', S => S.stage >= 2 && S.mood < 60, COACH, 'The clock is not talking to you', 'You have been slower than you want. It happens to everybody who has ever been fast.', ['Go back to basics', 'Better stroke, dull week', 'One length at a time, slowly, perfectly. It hurts your pride only.', { main: 2.2, m: -5 }], ['Take the weekend off', 'Mood and energy', 'You go outside. It is dry there. Interesting.', { m: 12, e: 8, endur: -0.8 }], ['Race the coach', 'Silly', [0.6, 'You win. The coach is 58, but still.', { m: 16 }, 'You lose. The coach is 58.', { m: -8, main: 1 }]]],
    ['host', uni, 'Head coach', 'Host a visitor', 'A high school senior is coming to look at the team. They need a floor to sleep on and a reason to choose us.', ['Show them everything', 'Long day, may pay off', 'You show them the good showers. Nobody else gets shown the good showers.', { m: 4, e: -11, s: -5, next: ['host2', 99] }], ['Lunch and a tour', 'Fine', 'They like the soup. Nobody likes the soup.', { m: 4, e: -2 }], ['Send them to the library', 'You need to go as well', 'You both get a lot done.', { s: 11 }]],
    ['lateclass', uni, 'Advisor', 'Your 8 a.m. class', 'You have been marked as "present, asleep" six times. Shall we move it?', ['Move it to the evening', 'Rest, less fun', 'You learn statistics in the dark with nine other athletes.', { e: 13, m: -6 }], ['Sit in the front row', 'School up', 'You answer a question. It is about swimming. It was a trick.', { s: 15, e: -6 }], ['Drop it', 'More pool, less school', 'Mornings are yours. They are also cold.', { main: 1.6, s: -13 }]],
    ['tv', S => S.fame >= 25, 'TV reporter', 'Two minutes after your race?', 'We go live as you climb out. You will be out of breath, which people love.', ['Do it', 'Fame up, legs stiff', 'You say "I am just happy" five times.', { f: 7, e: -9 }], ['Warm down first', 'Sensible', 'They interview your cap instead.', { e: 9 }], ['Bring the whole team', 'Mood up', 'Nobody can hear a word. It is the best interview of the year.', { m: 12, f: 2, e: -4 }]],
    // these only come back because of something you did
    ['shoulder2', later, 'Trainer', 'The shoulder is in touch', 'It has asked for a proper week off. I would do as it says.', ['Take the week', 'Heals', 'It clicks once, politely, and is quiet.', { e: 12, m: 2, endur: -0.8 }], ['Kick only', 'Slow and safe', 'You know every tile by name now.', { wall: 3, e: -5 }], ['Do the boring exercises', 'Never again', 'A rubber band, a door, three weeks. It works.', { gym: 5, s: -5, m: -3 }]],
    ['teach2', later, 'Pool manager', 'They can all swim', 'All nine passed their 25 meters. They made you a trophy. It is a cup with a cup on it.', ['Put it on the shelf', 'Mood up', 'It is the only one you ever show people.', { m: 14 }], ['Teach the next group', 'Fame up, less rest', 'The town paper calls you "the shark with patience".', { f: 5, e: -6 }], ['Learn from them', 'Better kick', 'They kick without thinking. You try it. Oh.', { wall: 5 }]],
    ['journal2', later, 'You', 'Last year\'s diary', 'It fell out of the bag. Page after page, the same thing: you sleep badly, then you swim badly. And the third 50.', ['Fix the third 50', 'Much better stroke', 'It takes a month. The diary knew all along.', { main: 3 }], ['Fix the sleep', 'Energy', 'Phone in the kitchen. Who knew.', { e: 18 }], ['Read the funny bits aloud', 'Mood up', 'The sandwich drawing gets a round of applause.', { m: 15 }]],
    ['bet2', later, '{R}', 'Hot chocolate', 'So. About our bet. I have looked at the times and I have an argument ready.', ['Pay up', 'Good company', 'They order the big one. You talk for two hours, mostly about turns.', { m: 9, wall: 2 }], ['Double or nothing', 'Risky', [0.5, 'You win a 25 in the warm-down lane. It counts.', { m: 15, speed: 1 }, 'You now owe four hot chocolates.', { m: -7 }]], ['Say you were busy', 'Training', 'You were. They nod. They were as well.', { main: 1.2, m: -4 }]],
    ['favor', later, '{R}', 'I owe you one', 'Those goggles saved my season. Our club has a coach who only does starts. Want to come for a day?', ['Yes, starts', 'Great walls', 'You leave the block like something was behind you.', { wall: 9, e: -6 }], ['Ask for the goggles back', 'Fair', 'They come back cleaner than they left, with a bar of chocolate.', { m: 8, e: 3 }], ['Bring the team too', 'Popular', 'Fourteen of you turn up. Their coach needs a sit-down.', { m: 12, wall: 3, e: -8 }]],
    ['counter2', later, 'Teammate', 'Your turn to be counted', 'Best time by nine seconds, thanks to you. I have a free Saturday and a stopwatch.', ['A proper timed set', 'Fitter and faster', 'They shout splits like an auctioneer. You find another gear.', { endur: 2, speed: 1.4, e: -9 }], ['Film my turns', 'Better walls', 'Your left foot has been late since you were nine.', { wall: 6 }], ['Just get lunch', 'Mood up', 'You talk about everything except swimming. Nearly.', { m: 13 }]],
    ['quit2', later, 'Lane mate', 'Still here', 'I dropped two seconds this summer. I would have been at home. Lane 4 on Monday?', ['Push each other', 'Faster', 'Nobody has ever been so happy to be annoyed.', { main: 2, speed: 1.6, e: -5 }], ['Put them in the relay', 'Mood up', 'They cry a little in the goggles. So that is what the seal is for.', { m: 15 }], ['Let them lead the lane', 'Rest in the draft', 'You touch their feet once. They let it go.', { e: 14, m: 3 }]],
    ['science2', later, 'Science teacher', 'First prize', '"Why Tobias is slow" won the fair. There is a voucher. Also Tobias would like a word.', ['Fix your own shape first', 'Better stroke', 'Chin down, ribs in. The rope was right about you too.', { main: 1.6, wall: 3 }], ['Fix Tobias', 'Mood up', 'He drops a second and forgives you.', { m: 12 }], ['Write it up for class', 'School up', 'Your teacher uses the word "publish". You use the word "nap".', { s: 14 }]],
    ['breakfast2', later, 'Mom', 'Who made this?', 'I came down and there was dinner. It had a vegetable in it. I sat down for a minute.', ['Make it a habit', 'Energy', 'You stop falling asleep on the bus.', { e: 16 }], ['Cook for the team', 'Mood up, big pan', 'Eggs for sixteen. You are never allowed to leave.', { m: 13, e: 2 }], ['Eat like an athlete', 'Strength', 'The gym is suddenly less heavy.', { gym: 6 }]],
    ['host2', later, 'Head coach', 'They said yes', 'That visitor of yours has joined the team. They asked for the lane next to you. And about the soup.', ['Train together', 'Faster', 'They are quick and they never stop talking. Somehow it helps.', { main: 1.8, endur: 1.4 }], ['Show them around', 'Mood up', 'You realize you know where everything is now.', { m: 13 }], ['Study group', 'School up', 'They are very good at statistics. You are not. It works.', { s: 15 }]]
  ];
  // A rival moved on over the winter and somebody new turned up
  Q.push(['newface', later, '{R}', 'New in lane 5', '{O} I just joined {RT}, and people say you are the one to watch. So I am watching.', ['Say hello', 'Friendly', 'They already know your best times. All of them.', { m: 6 }], ['Watch their warm-up', 'Learn something', 'Their streamline is better than yours. Not for long.', { wall: 2.5, m: -2 }], ['Do one more set than they do', 'Work', 'You both count. Nobody admits it.', { endur: 1.2, e: -6 }]],
    ['newface1', later, '{R}', 'Is this lane free?', '{O} I moved here from three towns over and now swim for {RT}. I do not know anybody. I am, however, quite fast.', ['Show them around', 'Friendly', 'You point out the warm shower. That is a friend for life.', { m: 7, e: -3 }], ['Race them to the wall', 'Speed', 'It was a tie. You both say you were not trying.', { speed: 1.4, e: -7 }], ['Nod, mysteriously', 'Study time', 'They nod back. It goes on for a while. You leave to do homework.', { s: 7, m: -1 }]],
    ['newface2', later, '{R}', 'I have your poster', '{O} Well, not a poster. A heat sheet with your name circled. I swim for {RT} now, and I am coming for you, politely.', ['Sign the heat sheet', 'Fame up', 'They frame it. They also beat your turn in warm-up.', { f: 3, m: 2 }], ['Circle their name on yours', 'Work', 'You think about them on every last repeat.', { main: 1.2, e: -7 }], ['Swap a training secret', 'Fair trade', 'Yours is sleep. Theirs is ankles.', { wall: 2, e: 4, m: -2 }]]);
  // Sponsors: three deals in a career, each a real choice that lasts
  const DEAL = [['Fast suits', 'Faster in every race', 'It takes eleven minutes to put on. Worth it.', { deal: 'suit', m: 4 }], ['A stroke coach', 'Every practice counts more', 'She films you from below. Nobody looks good from below.', { deal: 'coach', m: 4 }], ['A recovery room', 'More energy every week', 'Giant socks full of air. You look ridiculous and feel wonderful.', { deal: 'rest', m: 4 }]];
  Q.push(...[[20, 'Your first sponsor', 'We make goggles and we like your chances. Pick what we pay for.'], [45, 'A bigger sponsor', 'Your face is going on a cereal box. What do you need to go faster?'], [75, 'The big deal', 'A whole campaign, a whole budget. One more thing to make you quicker?']].map(([n, t, x], i) => ['deal' + i, S => S.fame >= n && !(S.dealt || []).includes(i), 'Sponsor', t, x, ...DEAL]));
  function addInbox(S, r, only) {
    const pool = Q.filter(q => q[1](S) && !(S.seen || []).includes(q[0]) && q[1] !== later && /^deal/.test(q[0]) === !!only); if (!pool.length) { if (!only) S.seen = []; return null; }
    const q = only ? pool[0] : r.pick(pool), rv = r.pick(S.rivals); S.seen = [...(S.seen || []), q[0]].slice(-34); if (only) (S.dealt = S.dealt || []).push(+q[0].slice(4)); return post(S, q, rv);
  }
  function post(S, q, rv, o) {
    const fill = t => t.replace('{R}', `${rv.first} ${rv.last}`).replace('{T}', S.team.name).replace('{RT}', rv.team.name).replace('{O}', o || '').trim();
    const it = { id: 'm' + (S.mail = (S.mail || 0) + 1), key: q[0], from: fill(q[2]), title: q[3], text: fill(q[4]), choices: showChoices(S, q), done: false, at: S.season * 100 + S.week, ...(q[2] === '{R}' ? { rv: rv.id } : {}) }; S.inbox.unshift(it); S.inbox.length = Math.min(S.inbox.length, 8); return it;
  }
  // Something you did earlier has a sequel. S.pend: [{key, at: season * 100 + week, rv, o}]
  function comeBack(S, r) {
    const now = S.season * 100 + S.week, i = S.pend.findIndex(p => p.at <= now); if (i < 0 || S.inbox.filter(x => !x.done).length > 2) return null;
    const p = S.pend.splice(i, 1)[0], q = Q.find(x => x[0] === p.key), rv = S.rivals.find(v => v.id === p.rv); if (!q || (q[2] === '{R}' && !rv)) return null; return post(S, q, rv || S.rivals[0], p.o);
  }
  // What a choice does, as the menu shows it and as it is applied. Gains in a rating get smaller near the top
  const FXN = { e: 'Energy', m: 'Mood', s: 'School', f: 'Fame', free: 'Free', back: 'Back', breast: 'Breast', fly: 'Fly', speed: 'Speed', endur: 'Stamina', tech: 'Turns', wall: 'Walls', gym: 'Strength' };
  const fxWord = x => `${x.k} ${x.v > 0 ? '+' : ''}${x.v}`;
  function fxKeys(S, fx) {
    const out = {}; for (const [k, v] of Object.entries(fx || {})) {
      if (k === 'next' || k === 'deal' || (k === 's' && S.school == null)) continue; if (!FXN[k] && k !== 'main') continue; const ks = k !== 'main' ? [k] : S.me.main === 'im' ? ST : [S.me.main];
      for (const x of ks) out[x] = Math.round(10 * (out[x] || 0) + 10 * v * (RATED.includes(x) && v > 0 ? 0.75 : 1) * (k === 'main' && ks.length > 1 ? 0.7 : 1) * (v < 0 ? 1 : RATED.includes(x) ? clamp((99 - S.me[x]) / 42, 0.12, 1) : x === 'm' ? clamp((105 - S.mood) / 45, 0.25, 1) : 1)) / 10;
    } return Object.entries(out).filter(x => x[1]);
  }
  const fxList = (S, fx) => fxKeys(S, fx).map(([k, v]) => ({ k: FXN[k], v }));
  const FXID = Object.fromEntries(Object.entries(FXN).map(([k, v]) => [v, k]));
  function applyFx(S, list) { // [{k, v}] as shown
    for (const { k: name, v } of list) { const k = FXID[name]; if (k === 's' && S.school == null) continue; if (k === 'e') S.energy = clamp(S.energy + v, 0, 100); else if (k === 'm') { cheer(S, v); if (v >= 6) S.grind = Math.max(0, S.grind - 3); } else if (k === 's') S.school = clamp(S.school + v, 0, 100); else if (k === 'f') S.fame = clamp(S.fame + v, 0, 100); else S.me[k] = r2(clamp(S.me[k] + v, 0, k === 'wall' || k === 'gym' ? 100 : 98)); }
  }
  const showChoices = (S, q) => q.slice(5).map(c => { const risk = Array.isArray(c[2]), fx = risk ? c[2][2] : c[3]; return { label: c[0], hint: c[1], fx: fxList(S, fx).map(x => risk ? { ...x, risk: true } : x), ...(risk ? { risk: true } : {}), ...(fx.next ? { later: true } : {}) }; });
  C.answer = function (S, id, i) {
    const it = S.inbox.find(x => x.id === id), q = it && Q.find(x => x[0] === it.key), c = q && q[5 + i]; if (!c || it.done || S.phase === 'over') return { ok: false, text: '' };
    let text = c[2], fx = c[3], shown = it.choices[i].fx; if (Array.isArray(text)) { const [p, a, fa, b, fb] = text; if (rnd(S)() < p) { text = a; fx = fa; } else { text = b; fx = fb; shown = null; } }
    const did = (shown || fxList(S, fx)).map(({ k, v }) => ({ k, v })); applyFx(S, did); if (fx.deal) (S.deals = S.deals || []).push(fx.deal);
    if (fx.next) { const [key, w] = fx.next, now = S.season * 100 + S.week; S.pend = S.pend.filter(p => p.key !== key).concat({ key, at: w === 99 ? (S.season + 1) * 100 + 3 : now + w, ...(it.rv ? { rv: it.rv } : {}) }).slice(-8); }
    it.done = true; it.reply = text; it.choice = i; it.did = did; return { ok: true, text, fx: did };
  };

  // ---------------------------------------------------------------- new career
  C.newCareer = function ({ first, last, sex, skin, hair, main, build, difficulty, seed } = {}) {
    seed = (seed ?? Math.floor(Math.random() * 4294967296)) >>> 0; sex = sex === 'M' ? 'M' : 'F';
    const S = { mode: 'swim', v: 2, difficulty: HARDER[difficulty] != null ? difficulty : 'normal', seed, rng: seed, season: 1, week: 2, phase: 'week', stage: 0, energy: 85, mood: 66, school: 78, fame: 0, trained: false, schedule: [], inbox: [], seen: [], mail: 0, rivals: [], past: [], pend: [], recent: [], grind: 0, hand: 0, evs: [], dare: null, dared: [], relayLeg: null, mrec: {}, college: false, newFace: null, rid: 0, seasonWins: 0, trophies: [], history: [], record: { races: 0, wins: 0, g: 0, s: 0, b: 0, gamesGold: 0, gamesMedals: 0, games: 0 }, records: 0, wr: {}, gamesTeam: null, gamesRelays: null, meetRun: null, lastMeet: null, lastSeason: null, career: null, perk: null, offers: [] };
    const r = rnd(S); S.team = { ...CLUBS[seed % CLUBS.length] };
    main = [...ST, 'im'].includes(main) ? main : 'free'; build = ['sprint', 'allround', 'distance'].includes(build) ? build : 'allround';
    S.me = makeRatings(r, { id: 'me', first: String(first || r.pick(FIRST[sex])).slice(0, 14), last: String(last || r.pick(LAST)).slice(0, 16), sex, age: 14, skin: skin ?? r.int(0, 5), hair: hair ?? r.int(0, 5), main, build, pot: 97, wall: 0, gym: 0, pb: {} }, 37);
    // one kid who is much faster than you, and four near you
    const mains = shuffle(r, ['free', 'back', 'breast', 'fly', 'im']); mains[0] = main; mains[1] = main === 'im' ? r.pick(ST) : main;
    for (let i = 0; i < 5; i++) { const v = newRival(S, r, C.overall(S.me) + [7.5, 3, 5, 1, 2][i] + r.norm() * 0.8, mains[i], i < 2 ? build : null); if (!i) v.tal = Math.max(v.tal, 0.92); S.rivals.push(v); }
    startSeason(S); return S;
  };
  // Fills in what older saves lack. Safe to call on any save, any number of times
  C.migrate = function (S) {
    if (!S || S.mode !== 'swim' || !S.me) return null; const old = !(S.v >= 2), bare = S.college === undefined, D = C.newCareer({ seed: S.seed || 1, sex: S.me.sex, main: S.me.main, build: S.me.build });
    for (const k of ['past', 'pend', 'recent', 'evs', 'dared', 'mrec', 'rid', 'dare', 'newFace', 'seasonWins', 'grind', 'hand', 'relayLeg']) if (S[k] === undefined) S[k] = Array.isArray(D[k]) ? [] : k === 'mrec' ? {} : k === 'rid' ? 100 : k === 'seasonWins' || k === 'grind' || k === 'hand' ? 0 : null;
    if (bare) S.college = S.me.age > 18 || (S.me.age === 18 && S.phase !== 'offers' && S.phase !== 'offseason') || (S.history || []).some(h => h.stage === 4);
    if (S.me.wall === undefined) S.me.wall = 0; if (S.me.gym === undefined) S.me.gym = 0; // ratings of older saves already sit where these would lift them, so nobody's times jump
    for (const k in D) if (S[k] === undefined) S[k] = D[k]; for (const k in D.me) if (S.me[k] === undefined) S.me[k] = D.me[k]; for (const k in D.record) if (S.record[k] == null) S.record[k] = 0;
    for (const v of S.rivals) if (v.tal === undefined) v.tal = r2(0.45 + hash(S.seed, v.id) % 55 / 100);
    if (old) { // medals used to count every small meet; the Games used to be on the label for ever
      const big = S.trophies.filter(t => t.big), n = (p, s) => big.filter(t => t.place === p && (s == null || t.season === s)).length; S.record.g = n(1); S.record.s = n(2); S.record.b = n(3);
      if (S.trophies.length < 150) { S.seasonMedals = { g: n(1, S.season), s: n(2, S.season), b: n(3, S.season) }; S.seasonWins = S.trophies.filter(t => t.season === S.season && t.place === 1).length;
        const M = S.phase === 'meet' && S.meetRun, x = M && S.schedule.find(q => q.id === M.id); if (M) { S.seasonWins -= M.medals.g; if (x && x.big) for (const k of 'gsb') S.seasonMedals[k] -= M.medals[k]; } } // finishMeet adds the meet in progress
      if (S.phase === 'offers' && S.seasonMedals && S.lastSeason) S.lastSeason.medals = { ...S.seasonMedals };
      for (const h of S.history) { if (h.stage === 7 && !(C.isGames(h.season) && /at the Games/.test(h.text || ''))) { h.stage = 6; h.text = (h.text || '').replace('The Games level', 'National team level'); } h.stageName = h.level = C.stageName(h.stage); if (S.trophies.length < 150) h.medals = { g: n(1, h.season), s: n(2, h.season), b: n(3, h.season) }; }
      for (const [id] of Object.entries(S.me.pb)) if (S.meetRun ? S.meetRun.races.some(a => a.event === id) : false) S.evs.push(id);
    }
    for (const h of S.history) if (h.level === undefined) h.level = h.stageName; for (const it of S.inbox) if (it.choices.some(c => !c.fx)) { const q = Q.find(x => x[0] === it.key); if (q) it.choices = showChoices(S, q); else it.done = true; }
    if (S.phase === 'meet' && !S.meetRun) S.phase = 'week'; if (!S.schedule.length) makeSchedule(S); S.v = 2; return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
