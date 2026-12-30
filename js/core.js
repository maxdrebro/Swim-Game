// LC.Core: career logic. Pure functions over a plain JSON state S. No DOM. All randomness comes from S.rng.
/* ------------------------------------------------------------------------------------------------------------
API (everything takes S first; functions that change S mutate it and return a result object)

FLOW  phase 'week' : answer inbox, sign, rest, train(S,focus,effort) once, then the meet if currentMeet(S), then advanceWeek(S)
      phase 'meet' : loop { r = nextRace(S); if(!r) break; finishRace(S, results) }  then finishMeet(S) -> phase 'week'
      phase 'offseason' : (set by finishMeet of the championship) endSeason(S) -> phase 'offers'
      phase 'offers' : offers(S), takeOffer(S, i or null) -> phase 'week' of the next season
      Weeks 1-6 have a meet, week 7 has none, week 8 is the championship.
      phase 'over' : after retire(S). Show S.career; nothing else to do.

newCareer({coach, seed?, teamIndex, difficulty}) -> S
starterTeams [{name,short,c1,c2,blurb}]
currentMeet(S)            -> meet of this week if not yet done, else null
nextMeet(S)               -> next meet not done this season (may be in a later week), else null
   meet = {id, week, name, kind, place: venue name (string), rivals:[{name,short,c1,c2,strength}], events, done, result}
   result (after the meet) = {place, table, credits, pbs}
entryLimit(S)             -> {individual, perEvent, relay:4}. perEvent: dual 4, quad 2, champs 1. Relays: one team of 4 ids, do not count
                             towards the individual limit. (B relays are filled by Core and score no points.)
autoLineup(S)             -> {[eventId]:[ids]}   relays: 4 ids in leg order
validateLineup(S, lineup) -> [problem strings]   empty = fine. Empty events are allowed and are not problems.
seedTime(S, swimmer, eventId) -> seconds (best time, or an estimate when never swum)
expectedTime(S, swimmer, eventId) -> seconds the swimmer should do this week, with fatigue, taper and morale
condition(sw)             -> {mult, label, tone}  mult multiplies the time (below 1 = fast). label: Injured, Exhausted, Tired, Tapered, Fresh, Training
                             tone 'good'|'ok'|'bad'
startMeet(S, lineup?)     -> {ok, problems}  invalid entries are dropped; no lineup = autoLineup
nextRace(S)               -> null | {event, simOpts, subtitle, records:{wr,mr?,tr?,pb?}, hasMine, index, total, playerId, plan,
                             mine:[{id,name,lane,seed}]}  Safe to call again and again (same result until something changes).
                             lanes have extra fields seed (entry time), star:true for a rival star, exhibition:true for B relays
                             relay lane ids are 'SHORT-A' / 'SHORT-B', legs[].id are swimmer ids
setPlayer(S, id)          -> {ok}     individual events only; resets to the best seed after each race
setPlan(S, plan)          -> {ok}     plan = effort 0-3 for each LC.Sim.planParts(event), or 'safe'|'normal'|'risky' relay exchanges. Resets after each race
                             nextRace().plan is what will be used; the player's lane carries efforts, exchange, tank, trust, strokes for LC.Sim
finishRace(S, results)    -> {rows:[{lane,id,name,team,time,place,dq,pts,mine,player,splits,legs,tags:['PB','TR','MR','WR'],exhibition}],
                             points:{[short]:pts in this race}, notes:[{text,kind:'pb'|'record'|'win'|'dq'|'rival'}], scores, done}
quickRace(S)              -> finishRace(S, LC.Sim.quick(...)) in one call ("Quick result")
finishMeet(S)             -> {place, table:[{name,short,pts,mine}], credits, xp, rep, pbs, wins, mvp:{id,name,text}|null, text, levelUps:[text],
                             trophy|null, meet, coachLevelUp}   Any races left are quick-simmed first ("Sim the rest").
train(S, focus, effort)   -> {ok, gains:[{id,name,stat,delta}], fatigue (new team average), news:[text]}  ok:false if already trained
advanceWeek(S)            -> {messages:[text], ok, funding (credits this week, may be negative)}  ok:false when a meet is still waiting. Trains with S.weekPlan if you did not train.
   inbox item = {id, from, title, text, choices:[{label,hint,cost?}], done, reply?, ids:[swimmer ids mentioned]}
answer(S, id, choice)     -> {ok, text}
refreshProspects(S)       -> {ok, why, cost}  new list comes free every week; asking again costs credits
   prospect = swimmer + {cost, blurb}
sign(S, prospectId)       -> {ok, why}        release(S, id) -> {ok, why}
rest(S, id, cost?)        -> {ok, why, cost}  massage and a day off, once a week per swimmer (sw.rested). restCost(S) = usual price
upgradeCost(S, key)       -> credits or null at level 5    upgrade(S, key) -> {ok, why}
rosterCap(S)              -> 12..16
endSeason(S)              -> {summary:{season,team,tier,record,champPlace,champName,pbs,credits,goalMet,text}, graduated:[{id,name,text}],
                             retired:[same], (graduated and retired rows also have look:{skin,hair,sex}, seasons, line) improved:[{id,name,from,to,delta}], awards:[{title,name,text}]}   (kept in S.lastSeason)
canRetire(S)              -> bool: from season 5, in phase 'offseason' or 'offers'
retire(S)                 -> {ok, career}  phase 'over', S.career = {title, text, seasons, wins, losses (teams beaten, teams lost to), titles, games (Games coached),
                             gamesMedals, records (world records), best:[{name, line}] up to 6}
leaving(S)                -> [{id, why:'Senior year'|'Last season'}]  known from week 1. Everyone on it (and nobody else) leaves in endSeason. Empty in 'offers' and 'over'
projects(S)               -> [{id, name, text, cost, owned, level?, max?, ok, why}]  owned: nothing left to buy (this season, or ever when there is a level)
buyProject(S, id)         -> {ok, why, text}
longGoals(S)              -> [{id, text, progress 0-1, done, reward (credits, a number)}]  checked and paid in finishMeet, which lists new ones in .goals and .levelUps
offers(S)                 -> [{team, tier, blurb, credits}]     may be empty; staying is always possible
takeOffer(S, i|null)      -> {ok, text}
migrate(S)                -> S with missing fields filled in

HELPERS  tierRating(t), tierName(t), knownFor(sw) -> [eventId,eventId], rating(sw) -> 0-99 overall, potLabel(sw), teamAverages(S) -> {morale,fatigue,taper}
         reputationNeeded(tier), FOCUS / FACILITIES {key:{name,blurb}}, STATS {key:label}
EXTRA STATE  S.goal {text,place,credits}, S.record {w,l} (teams beaten, teams lost to), S.lastSeason, S.lastMeet (finishMeet result),
         S.bestEver {[eventId]:{time,name,team,season}}, S.worldRecords (only those broken in this career, same shape), S.rivalries {[id]:{name,team,w,l}}
         S.proj {s:{id: times bought this season}, l:{id: level at this team}}, S.tally (career counts), S.goalsDone {id: season},
         S.alumni (old swimmers who may turn up as recruits), S.hall (the best who left), S.heat 0-7 (how hard rivals push back after your titles)
         swimmer extras: since = first season with you, cw = race wins before this season, j0 = rating when they came, club0 = from your first club, fin = retires this season (tier 5)
         salary is the weekly support cost in credits, star is relative to the tier (3 = typical), work 0-100 = hard training banked for a taper,
         yr 0-3 in college with year 'FR'.. 'SR'. Ratings carry decimals: round them for display.
------------------------------------------------------------------------------------------------------------ */
(function (g) {
  const LC = g.LC = g.LC || {};
  const C = LC.Core = {};
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const r2 = x => Math.round(x * 100) / 100;
  const sum = a => a.reduce((x, y) => x + y, 0);
  const avg = a => a.length ? sum(a) / a.length : 0;
  const ST = ['free', 'back', 'breast', 'fly'];
  const INDIV = LC.EVENT_LIST.filter(e => !e.relay);
  const fullName = s => `${s.first} ${s.last}`;
  const ord = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');

  // ---------- random ----------
  function rnd(S) { // same interface as LC.rng but the state lives in S
    const r = () => { const q = LC.rng(S.rng), v = q(); S.rng = q.state(); return v; };
    r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    r.pick = a => a[Math.floor(r() * a.length)];
    r.norm = () => { let t = -3; for (let i = 0; i < 6; i++) t += r(); return t / 0.7071; };
    return r;
  }
  function hash(...parts) {
    let h = 2166136261; const s = parts.join('|');
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507); return (h ^ (h >>> 13)) >>> 0;
  }
  function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---------- words ----------
  // Surnames are chosen so none belongs to a famous swimmer, which makes every combination safe.
  const FIRST = {
    M: 'Theo Mateo Kofi Ravi Jonah Emeka Luca Tariq Anders Diego Kenji Malik Owen Bao Nikhil Silas Ezra Tomasz Hugo Idris Felix Kai Rohan Marcus Eli Joaquin Dev Bashir Leon Wyatt Yusuf Callum Andre Tevita Omar Sven Pablo Jin Amari Gus Rafael Milo Isaac Koa Desmond Stefan Arlo Hassan Quinn Bruno'.split(' '),
    F: 'Maya Ines Zadie Priya Noor Astrid Lucia Amara Hana Freya Imani Sofia Mei Tessa Leila Greta Naomi Ruby Anika Camila Yara Ivy Chidi Elsie Rosa Kiri Simone Talia Wren Bianca Ada Farah Juno Mina Clara Zuri Paloma Signe Adaeze Beatriz Lani Odette Sana Vera Marisol Thandi Esme Yuki Dalia Nell'.split(' ')
  };
  const LAST = 'Abernight Adeyinka Alcazar Amundrud Arkwell Asante Bakshi Banerji Barrowby Bexfield Boateng Brightwater Calloway Castellan Chanda Cordero Dahlgren Dankworth Delacourt Dunmore Eastlake Ekwueme Escarra Farrow Fennimore Ferreiro Finch Fonoti Galloway Ghorbani Gorse Hadley Halloran Hartigan Hoshino Ibekwe Iversby Jamison Kapule Karim Kestrel Kowalik Larkspur Leclair Lindqvist Locke Mbeki Merriweather Moreau Mukherji Nakagawa Nilsen Oduya Okafor Ortega Osterhaus Pemberley Penhale Pham Quill Quintero Rahimi Ravenel Rosales Sandoval Seabright Sefton Shah Solano Stroud Tamura Thackeray Tran Tuilagi Underhill Valdivia Varga Venter Wainwright Whitlock Winslow Yamane Yilmaz Zabala Zielin'.split(' ');
  const QUIRKS = [ // fx is read by raceMult and train
    ['Big-meet swimmer: always a bit faster at the championship', 'big'],
    ['Nerves of steel, wakes up five minutes before warm-up', 'big'],
    ['Loves a morning practice, which worries everyone', 'work'],
    ['First in the water, last out of the hot shower', 'work'],
    ['Counts every lap out loud. Wrongly', ''],
    ['Has worn the same lucky cap since age nine', ''],
    ['Always asks how many are left in the set', ''],
    ['Eats a banana behind the blocks. Every time', ''],
    ['Owns eleven pairs of goggles and can find none', ''],
    ['Pulls on the lane line in backstroke, denies it', ''],
    ['Swims to one song stuck in their head', ''],
    ['Permanently hungry', ''],
    ['Draws the pace clock on every notebook', ''],
    ['Slaps their shoulders before every start. Loudly', ''],
    ['Goes to the bathroom during every kick set', ''],
    ['Leaves five seconds apart, exactly, and will tell you if you do not', ''],
    ['Writes thank-you notes to the timers', ''],
    ['Recovers fast: ready to go again by dinner', 'rec']
  ];
  const QFX = Object.fromEntries(QUIRKS);

  const T = (name, short, c1, c2, blurb) => ({ name, short, c1, c2, blurb });
  const TEAMS = {
    1: [
      T('Puddle Creek Otters', 'OTT', '#8a5a2b', '#ffd23f', 'Small pool, big hearts. Good sprinters, one working pace clock.'),
      T('Saltmarsh Herons', 'HER', '#2f7f86', '#f2fbff', 'Quiet, tidy and stubborn. Strong at distance, weak at being loud.'),
      T('Brickyard Barracudas', 'BAR', '#b8322e', '#14213d', 'Six lanes in an old brick hall. Fine strokes, terrible heating.'),
      T('Lakeside Ducklings', 'DUK', '#ffd23f', '#e8433f', ''), T('Foghorn Bay Seals', 'SEA', '#5b6b7a', '#6fd3f5', ''),
      T('Mill Pond Pikes', 'PIK', '#3fae5a', '#14213d', ''), T('Cannonball Swim Club', 'CAN', '#14213d', '#e8433f', ''),
      T('Turnip Town Tadpoles', 'TAD', '#7b3f8f', '#9fe06f', ''), T('Sandbar Snappers', 'SNP', '#e07b2f', '#e9d3a3', ''),
      T('Deep End Dippers', 'DIP', '#0b3a6e', '#6fd3f5', '')],
    2: [
      T('Three Rivers Aquatics', 'TRA', '#1e9be0', '#ffd23f', 'A proper regional club with a proper fifty-meter pool.'),
      T('Copper Coast Swim Union', 'CCU', '#b5652b', '#f2fbff', 'Beach kids who treat a flat pool as a holiday.'),
      T('Northgate Narwhals', 'NAR', '#4d5fb0', '#f2fbff', 'Cold town, warm pool, very pointy mascot.'),
      T('Harbor Lights SC', 'HAR', '#ffd23f', '#0b3a6e', 'Known for relays and for selling very good cookies.'),
      T('Kingfisher Racing', 'KNG', '#1e8fa8', '#e07b2f', 'Fast off the blocks, faster to the snack table.'),
      T('Granite Valley Marlins', 'GVM', '#59636e', '#e8433f', 'Hard sets, hard deck, soft-hearted parents.'),
      T('Tidewater Torpedoes', 'TOR', '#e8433f', '#f2fbff', 'Underwater kick is the house religion.'),
      T('Moonpool Manta Rays', 'MAN', '#3b2f6b', '#6fd3f5', 'They practice at night. Nobody knows why.'),
      T('Cedar Falls Flyers', 'CFF', '#2f7d4a', '#ffd23f', 'A butterfly club that tolerates other strokes.'),
      T('Longshore Lightning', 'LSL', '#14213d', '#ffd23f', 'Sprinters. Do not mention the 1500.')],
    3: [
      T('Bramblewood College', 'BRA', '#7a2f4f', '#e9d3a3', 'Friendly college, old pool, a team ready to climb.'),
      T('Tern Island State', 'TIS', '#1e9be0', '#f2fbff', 'You take a ferry to practice.'),
      T('Quarry Hill College', 'QHC', '#59636e', '#ffd23f', 'The pool is outdoors. So is the winter.'),
      T('Port Meridian Tech', 'PMT', '#0b3a6e', '#3fae5a', 'They measure stroke rate to four decimals.'),
      T('Appleford University', 'APU', '#c2402f', '#9fe06f', 'Big crowd, small egos, endless fruit.'),
      T('Sundial College', 'SUN', '#e0a52f', '#14213d', 'Always on time for warm-up.'),
      T('Fernbridge University', 'FER', '#2f7d4a', '#f2fbff', 'Breaststroke country.'),
      T('Kettle Lake College', 'KLC', '#2f9c95', '#e8433f', 'A distance group with frightening appetites.'),
      T('Old Lantern University', 'OLU', '#4a3a6b', '#ffd23f', 'Two hundred years old. So are the starting blocks.'),
      T('Windmill Plains State', 'WPS', '#6fa8d0', '#14213d', 'Flat land, flat water, fast swimmers.')],
    4: [
      T('Stormcrest University', 'STO', '#14213d', '#6fd3f5', 'Title contenders every year, and they remind you.'),
      T('Golden Strait University', 'GSU', '#d99a1c', '#0b3a6e', 'Two pools, three gyms, no excuses.'),
      T('Redwater State', 'RWS', '#b3202c', '#f2fbff', 'The loudest deck in the country.'),
      T('Cape Halcyon', 'HAL', '#2aa0a0', '#f2fbff', 'Calm outside, killers in the last fifty.'),
      T('Ironbridge Tech', 'IRN', '#4b545e', '#e07b2f', 'Built on weights and wall work.'),
      T('Summerhaven University', 'SMR', '#f08a3c', '#e8433f', 'Everybody has a tan and a sub-elite 200 fly.'),
      T('Whitecap University', 'WHI', '#f2fbff', '#1e9be0', 'Relay royalty.'),
      T('Emerald Coast State', 'ECS', '#1f8f55', '#ffd23f', 'A recruiting machine with nice towels.'),
      T('Northern Lights University', 'NLU', '#4a2f8a', '#6fe0b0', 'Dark winters, fast summers.'),
      T('Bluestone A and M', 'BLU', '#2f5fae', '#e9d3a3', 'Farm kids with lungs like barns.')],
    5: [
      T('Lagunia', 'LAG', '#1e9be0', '#ffd23f', 'A small island nation where swimming is front-page news.'),
      T('Chlorinia', 'CHL', '#3fae5a', '#f2fbff', 'The national anthem mentions goggles twice.'),
      T('Medlemark', 'MED', '#e8433f', '#f2fbff', 'Good at everything, and modest about it. Mostly.'),
      T('Tidalgo', 'TID', '#e07b2f', '#0b3a6e', 'Sprint nation. The 50 free is a public holiday.'),
      T('Wavaria', 'WAV', '#0b3a6e', '#e9d3a3', ''), T('Republic of Kickland', 'KIK', '#7b3f8f', '#ffd23f', ''),
      T('Glissandia', 'GLI', '#2aa0a0', '#f2fbff', ''), T('Norrfathom', 'NOR', '#14213d', '#6fd3f5', ''),
      T('Turnovia', 'TUR', '#b3202c', '#ffd23f', ''), T('Breakwater Isles', 'BWI', '#59636e', '#6fd3f5', '')]
  };
  C.starterTeams = TEAMS[1].slice(0, 3);
  const VENUES = {
    1: ['Brickyard Baths', 'Saltmarsh Lido', 'Puddle Creek Pool', 'Old Mill Baths', 'Foghorn Rec Center'],
    2: ['Three Rivers Aquatic Center', 'Harbor Lights Pool', 'Granite Valley Natatorium', 'Northgate Pool'],
    3: ['Bramblewood Natatorium', 'Quarry Hill Outdoor Pool', 'Meridian Tech Pool', 'Appleford Aquatic Hall'],
    4: ['Stormcrest Aquadome', 'Golden Strait Natatorium', 'Redwater Tank', 'Halcyon Water Hall'],
    5: ['Lagunia National Pool', 'Tidalgo Water Palace', 'Medlemark Arena', 'Norrfathom Ice Hall Pool']
  };
  const QUADS = ['Rubber Duck Invitational', 'Pancake Breakfast Classic', 'Lost Goggles Invitational', 'Golden Kickboard Cup', 'Early Bird Invitational', 'Soggy Towel Classic', 'Lane Four Invitational', 'Wet Paint Open', 'Cold Showers Cup', 'Midnight Oil Classic'];

  C.STATS = { free: 'Freestyle', back: 'Backstroke', breast: 'Breaststroke', fly: 'Butterfly', speed: 'Speed', endur: 'Endurance', tech: 'Starts and turns' };
  C.FOCUS = {
    sprint: { name: 'Sprint', blurb: 'Speed and power. Best for 50s and 100s.' },
    distance: { name: 'Distance', blurb: 'Endurance. Best for 200s and up.' },
    technique: { name: 'Technique', blurb: 'All strokes, starts and turns.' },
    recovery: { name: 'Recovery', blurb: 'Sheds fatigue and builds the taper. Effort does not matter.' }
  };
  C.EFFORT = { 1: { name: 'Easy', blurb: 'Rest up and sharpen.' }, 2: { name: 'Steady', blurb: 'Good work, some fatigue.' }, 3: { name: 'Hard', blurb: 'Big gains, tired swimmers.' } };
  C.FACILITIES = {
    pool: { name: 'Pool', blurb: 'Better distance and technique training.' },
    gym: { name: 'Gym', blurb: 'Better sprint training, fewer injuries.' },
    recovery: { name: 'Recovery room', blurb: 'Fatigue fades faster every week.' },
    dorm: { name: 'Team house', blurb: 'One more roster spot, happier team, better recruits.' }
  };

  // ---------- tuning ----------
  const TIER_R = [0, 48, 58, 70, 82, 92];
  const SPREAD = [0, 1, 1, 0.95, 0.75, 0.5];     // how different swimmers are from each other
  const REP_NEED = [0, 0, 25, 48, 71, 90];
  const CHAMP_REP = [0, 13, 10, 8, 6, 4, 2, 0, -2];
  const RIVAL_EXTRA = [0, 0, 0.2, -0.2, 0.3, 1.1]; // deeper benches at the top
  // S.heat goes up with a title and down without one; rivals get stronger with it, and rest better for the championship
  const HEAT = { win: { easy: 0.8, normal: 1.15, hard: 1.4 }, lose: -0.7, max: 7, up: 0.45, mult: 0.0011 };
  const DIFF = { easy: -1.8, normal: 0, hard: 1.3 };
  C.tierRating = t => TIER_R[clamp(t, 1, 5)];
  C.tierName = t => ['', 'Small club', 'Regional club', 'College', 'Powerhouse college', 'National team'][t];
  C.reputationNeeded = t => REP_NEED[t] || 0;
  C.rosterCap = S => 11 + S.facilities.dorm;

  // ---------- swimmers ----------
  const YEARS = ['FR', 'SO', 'JR', 'SR'];
  // level = about the rating of an average race this swimmer enters. kind = [stroke, 'sprint'|'mid'|'distance'|'im']
  const KINDS = [['free', 'sprint'], ['back', 'mid'], ['breast', 'mid'], ['fly', 'sprint'], ['free', 'distance'], ['free', 'im'], ['back', 'sprint'], ['breast', 'sprint'], ['fly', 'mid']];
  const soft = x => x > 91 ? 91 + (x - 91) * 0.5 : x; // the last few points are the hardest
  function makeSwimmer(r, { id, tier, level, sex, kind, age, yr, q }) {
    const k = SPREAD[tier], n = sd => r.norm() * sd * k, [main, type] = kind;
    const L = level + (q || 0);
    const s = { id, first: r.pick(FIRST[sex]), last: r.pick(LAST), sex, age, skin: r.int(0, 5), hair: r.int(0, 5) };
    const second = r.pick(ST.filter(x => x !== main));
    for (const st of ST) s[st] = L + (st === main ? 5.5 + n(1.3) : st === second ? -2.5 * k + n(2) : -10 * k - Math.abs(n(4)));
    if (type === 'im') for (const st of ST) s[st] = L + (st === main ? 3 : 0) + n(1.5);
    const [sp, en] = { sprint: [6, -11], mid: [2, -1], distance: [-10, 6], im: [-1, 2] }[type];
    s.speed = L + sp * k + n(2.5); s.endur = L + en * k + n(2.5); s.tech = L + n(6);
    for (const x of [...ST, 'speed', 'endur', 'tech']) s[x] = r2(clamp(soft(s[x]), 8, x === 'speed' || x === 'endur' ? 95 : 96.5));
    if (yr != null) { s.yr = yr; s.year = YEARS[yr]; }
    return s;
  }
  function ratingIn(sw, ev) { return LC.eventRating(sw, ev.legDist, ev.stroke); }
  function topEvents(sw, n) {
    return INDIV.filter(e => e.sex === sw.sex).map(e => [ratingIn(sw, e), e.id]).sort((a, b) => b[0] - a[0]).slice(0, n);
  }
  C.rating = sw => Math.round(rate(sw) * 10) / 10;
  const rate = sw => avg(topEvents(sw, 3).map(x => x[0]));
  C.knownFor = sw => topEvents(sw, 2).map(x => x[1]);
  C.potLabel = sw => { const d = sw.pot - rate(sw); return d > 14 ? 'Huge upside' : d > 8 ? 'Lots to come' : d > 3 ? 'Some to come' : 'Near their peak'; };
  // How far a rating can still grow. Speed and endurance pull against each other: nobody is a pure sprinter and a pure miler.
  // Every swimmer has a best stroke: the others stop growing a little (the second) or a lot (the last two) below their potential.
  const strokeGap = (s, k) => { if (!ST.includes(k)) return 0; let n = 0; for (const o of ST) if (o !== k && (s[o] > s[k] || (s[o] === s[k] && o < k))) n++; return [0, 3, 8, 10][n] * clamp((105 - s.pot) / 35, 0.25, 1); };
  const room = (s, k) => s.pot - strokeGap(s, k) - s[k] - (k === 'speed' ? Math.max(0, s.endur - s.pot + 11) : k === 'endur' ? Math.max(0, s.speed - s.pot + 11) : 0);
  function setStar(sw, tier) {
    sw.star = clamp(Math.round((3 + (rate(sw) - (TIER_R[tier] + 2.5)) / (4.5 * SPREAD[tier])) * 2) / 2, 0.5, 5);
    sw.salary = Math.round((2 + sw.star * 1.3) * (0.8 + tier * 0.25));
  }
  function ageFor(r, tier, rookie) {
    if (tier <= 2) return { age: rookie ? r.int(15, 16) : r.int(15, 18) };
    if (tier <= 4) { const yr = rookie ? (r() < 0.75 ? 0 : 1) : r.int(0, 3); return { age: 18 + yr, yr }; }
    return { age: rookie ? r.int(19, 22) : r.int(20, 29) };
  }
  function ownSwimmer(S, r, { level, sex, kind, rookie, q, tier }) {
    tier = tier || S.team.tier;
    const s = makeSwimmer(r, { id: 's' + (S.nextId++), tier, level, sex, kind: kind || r.pick(KINDS), q, ...ageFor(r, tier, rookie) });
    for (let i = 0; i < 5 && S.roster.concat(S.prospects).some(o => o.last === s.last || o.first === s.first); i++) { s.first = r.pick(FIRST[sex]); s.last = r.pick(LAST); }
    const older = tier <= 2 ? s.age - 15 : tier <= 4 ? s.yr : 4;
    s.pot = Math.round(clamp(Math.max(s.free, s.back, s.breast, s.fly) + 4 + (4 - older) * 1.5 + Math.abs(r.norm()) * 6 * (tier === 5 ? 0.4 : 1), 20, 99));
    if (tier === 5) s.pot = Math.min(95, Math.round(Math.max(s.free, s.back, s.breast, s.fly) + 0.5 + Math.abs(r.norm())));
    Object.assign(s, { fatigue: r.int(10, 22), morale: r.int(58, 74), taper: 0, work: 25, injured: 0, xp: r.int(0, 40), best: {} });
    if (r() < 0.75) s.quirk = r.pick(QUIRKS)[0];
    // Best times: ability plus up to about 1.6%, so they are beaten now and then in season and often at the taper meet
    for (const e of INDIV) if (e.sex === sex)
      s.best[e.id] = r2(LC.targetTime(s, e.dist, e.stroke) * (1.001 + r() * 0.012));
    setStar(s, tier);
    return s;
  }
  function newRoster(S, r, level, n) {
    S.roster = [];
    const starSex = r() < 0.5 ? 'M' : 'F';
    for (const sex of ['F', 'M']) {
      const kinds = shuffle(r, KINDS.slice(0, 5)).concat(KINDS.slice(5));
      const q = shuffle(r, [sex === starSex ? 4.5 : 3.5, 2.5, 1.8, 1, 0, -1.5]);
      for (let i = 0; i < n / 2; i++) S.roster.push(ownSwimmer(S, r, { level, sex, kind: kinds[i], q: q[i % 6] * SPREAD[S.team.tier] }));
    }
    for (const s of S.roster.slice().sort((a, b) => rate(b) - rate(a)).slice(0, 2)) if (S.team.tier <= 4 && isLast(S, s)) { s.age--; if (s.yr != null) { s.yr--; s.year = YEARS[s.yr]; } } // you get to keep the stars for a while
  }
  // Who swims their last season. Clubs keep swimmers to 18, colleges until senior year, the national team until their bodies say so (decided in week 1).
  const isLast = (S, s) => S.team.tier <= 2 ? s.age >= 18 : S.team.tier <= 4 ? s.yr >= 3 : !!s.fin;
  function markLast(S) {
    let n = 0;
    for (const s of S.roster.slice().sort((a, b) => b.age - a.age)) {
      delete s.fin; if (S.team.tier !== 5) continue;
      const p = s.age >= 34 ? 1 : s.age >= 31 ? 0.5 : s.age >= 28 ? 0.2 : 0;
      if (n < 4 && hash(s.id, s.first, S.season, 'last') % 1000 < p * 1000) { s.fin = true; n++; }
    }
  }
  C.leaving = S => ['week', 'meet', 'offseason'].includes(S.phase) ? S.roster.filter(s => isLast(S, s)).map(s => ({ id: s.id, why: S.team.tier === 3 || S.team.tier === 4 ? 'Senior year' : 'Last season' })) : [];
  const joined = (S, s) => { s.since = S.season; s.cw = 0; s.j0 = r2(rate(s)); };
  // A team record is never slower than the best time of anyone on the team
  function syncRecords(S, season) {
    for (const s of S.roster) for (const id in s.best) if (LC.EVENTS[id] && (!S.teamRecords[id] || s.best[id] < S.teamRecords[id].time)) S.teamRecords[id] = { time: s.best[id], name: fullName(s), season };
  }

  // ---------- people who have left ----------
  const nice = ids => ids.length === 1 ? `the ${LC.EVENTS[ids[0]].short}` : `${ids.length} events`;
  function farewell(S, s, now) { // now: include this season's wins
    const n = fullName(s), wins = (s.cw || 0) + (now ? s.wins || 0 : 0), seasons = Math.max(1, S.season - (s.since || S.season) + 1), ids = Object.keys(LC.EVENTS).filter(id => LC.EVENTS[id].sex === s.sex && !LC.EVENTS[id].relay);
    const wr = ids.filter(id => S.worldRecords[id] && S.worldRecords[id].name === n && S.worldRecords[id].time >= (s.best[id] || 0)), tr = ids.filter(id => S.teamRecords[id] && S.teamRecords[id].name === n), top = C.knownFor(s)[0];
    const rec = wr.length ? `world ${wr.length > 1 ? 'records' : 'record'} in ${nice(wr)}` : tr.length ? `team ${tr.length > 1 ? 'records' : 'record'} in ${nice(tr)}` : s.best[top] ? `${LC.fmt(s.best[top])} in the ${LC.EVENTS[top].short}` : 'always on time';
    return { id: s.id, name: n, look: { skin: s.skin, hair: s.hair, sex: s.sex }, seasons, line: wins ? `${wins} ${wins > 1 ? 'wins' : 'win'}, ${rec}` : rec[0].toUpperCase() + rec.slice(1), score: wins + wr.length * 40 + tr.length * 6 + seasons * 2 };
  }
  const hallOf = (S, rows) => S.hall.concat(rows.map(({ id, name, line, score }) => ({ id, name, line, score }))).sort((a, b) => b.score - a.score).filter((x, i, a) => a.findIndex(y => y.id === x.id) === i).slice(0, 6);
  function remember(S, list) { // the most promising of those who leave may turn up again further up
    const kind = s => { const k = ST.slice().sort((a, b) => s[b] - s[a])[0], d = s.speed - s.endur; return [k, d > 8 ? 'sprint' : d < -8 ? 'distance' : 'mid']; };
    const add = list.filter(s => s.age <= 23).sort((a, b) => (b.club0 ? 1 : 0) - (a.club0 ? 1 : 0) || b.pot - a.pot || a.age - b.age).slice(0, 4)
      .map(s => ({ id: s.id, first: s.first, last: s.last, sex: s.sex, skin: s.skin, hair: s.hair, quirk: s.quirk || null, kind: kind(s), born: S.season - s.age, team: S.team.name, club0: !!s.club0 }));
    S.alumni = add.concat(S.alumni.filter(a => S.season - a.born <= 26 && !add.some(x => x.id === a.id))).sort((a, b) => (b.club0 ? 1 : 0) - (a.club0 ? 1 : 0)).slice(0, 8);
  }
  function alumniFor(S) {
    const [lo, hi] = [0, [15, 17], [15, 17], [18, 20], [18, 20], [19, 26]][S.team.tier];
    return S.alumni.filter(a => S.season - a.born >= lo && S.season - a.born <= hi && !S.roster.some(s => s.id === a.id));
  }
  const count = (S, sex) => S.roster.filter(s => s.sex === sex).length;
  function fillRoster(S, r, target, rookieLevel) {
    const added = [];
    const need = () => count(S, 'M') < 5 ? 'M' : count(S, 'F') < 5 ? 'F' : S.roster.length < target ? (count(S, 'M') <= count(S, 'F') ? 'M' : 'F') : null;
    for (let sex; (sex = need());) {
      // pick a specialist the team is missing
      const have = S.roster.filter(s => s.sex === sex).map(s => ST.slice().sort((a, b) => s[b] - s[a])[0]);
      const kinds = KINDS.slice().sort((a, b) => have.filter(x => x === a[0]).length - have.filter(x => x === b[0]).length);
      const s = ownSwimmer(S, r, { level: rookieLevel, sex, kind: r.pick(kinds.slice(0, 3)), rookie: true, q: r.norm() * 3 * SPREAD[S.team.tier] });
      joined(S, s); S.roster.push(s); added.push(s);
    }
    return added;
  }

  // ---------- condition ----------
  C.condition = function (sw) {
    const f = sw.fatigue, m = 1.0085 + 0.02 * Math.pow(f / 100, 1.3) - 0.0125 * sw.taper / 100 - 0.004 * (sw.morale - 60) / 40 + (sw.injured ? 0.05 : 0);
    const label = sw.injured ? 'Injured' : f > 75 ? 'Exhausted' : f > 55 ? 'Tired' : sw.taper >= 50 && f < 40 ? 'Tapered' : f < 30 ? 'Fresh' : 'Training';
    return { mult: m, label, tone: { Injured: 'bad', Exhausted: 'bad', Tired: 'bad', Tapered: 'good', Fresh: 'good', Training: 'ok' }[label] };
  };
  const raceMult = (S, sw, champs) => C.condition(sw).mult - (champs && QFX[sw.quirk] === 'big' ? 0.003 : 0) - (champs && S.proj.s.suits ? 0.0013 : 0);
  C.teamAverages = S => ({ morale: Math.round(avg(S.roster.map(s => s.morale))), fatigue: Math.round(avg(S.roster.map(s => s.fatigue))), taper: Math.round(avg(S.roster.map(s => s.taper))) });
  const legEvent = (ev, i, sex) => LC.EVENTS[sex + ev.legDist + ev.legStrokes[i]];
  // Real relay records are slower than four individual records added up, so relay legs give a little back near the top of the scale.
  // At 97 rated legs, tapered, a relay lands just about on the world record; below 80 nothing changes.
  const relayDrag = {};
  for (const e of LC.EVENT_LIST) if (e.relay) {
    const legs = sum(e.legStrokes.map((st, i) => LC.ratingToTime(97, LC.legRecord(e.legSex[i], e.legDist, st))));
    relayDrag[e.id] = Math.max(0, (e.wr * 1.001 + 1.5) / (legs * 0.992) - 1);
  }
  const legTarget = (s, ev, i) => LC.targetTime(s, ev.legDist, ev.legStrokes[i]) * (1 + relayDrag[ev.id] * clamp((LC.eventRating(s, ev.legDist, ev.legStrokes[i]) - 80) / 17, 0, 1.1)) - (i ? 0.5 : 0);
  // What the coach's swimmer brings on the day: rest, taper and mood fill the tank or drain it
  const tankOf = s => r2(0.03 + 0.09 * s.taper / 100 - 0.24 * s.fatigue / 100 + 0.05 * (s.morale - 60) / 40);
  const trustOf = s => s.trust == null ? 55 : s.trust;
  C.trustWord = s => { const t = trustOf(s); return t >= 80 ? 'Trusts you fully' : t >= 60 ? 'Trusts you' : t >= 40 ? 'Listens to you' : 'Not sure about you'; };
  const HABITS = ['fast', 'negative', 'even', 'even']; // how a swimmer likes to race when nobody plans it for them
  const defaultPlan = ev => ev.relay ? 'normal' : LC.Sim && LC.Sim.planParts ? LC.Sim.planParts(ev).map((x, i, a) => i === a.length - 1 ? 2 : 1) : [1];
  const planOk = (ev, p) => ev.relay ? ['safe', 'normal', 'risky'].includes(p) : Array.isArray(p) && p.length === defaultPlan(ev).length && p.every(x => x === 0 || x === 1 || x === 2 || x === 3);
  C.seedTime = function (S, sw, evId) {
    const ev = LC.EVENTS[evId];
    if (ev.relay) return Math.min(...ev.legStrokes.map((st, i) => C.seedTime(S, sw, legEvent(ev, i, sw.sex).id)));
    return sw.best[evId] || r2(LC.targetTime(sw, ev.dist, ev.stroke) * 1.01);
  };
  C.expectedTime = function (S, sw, evId) {
    const ev = LC.EVENTS[evId], m = currentAny(S), k = raceMult(S, sw, m && m.kind === 'champs');
    if (ev.relay) return Math.min(...ev.legStrokes.map(st => LC.targetTime(sw, ev.legDist, st))) * k;
    return LC.targetTime(sw, ev.dist, ev.stroke) * k;
  };

  // ---------- rivals: rosters are derived from a seed, so names come back year after year without being saved ----------
  const memo = {}; let memoN = 0;
  function rivalRoster(S, short) {
    const t = S.league.find(x => x.short === short), tier = S.team.tier;
    const key = [t.seed, t.strength, S.season, tier].join('|');
    if (memo[key]) return memo[key];
    if (++memoN > 60) { for (const k in memo) delete memo[k]; memoN = 1; }
    const out = [], used = {};
    for (const sex of ['F', 'M']) for (let k = 0; k < 6; k++) {
      const off = hash(t.seed, sex, k) % 4, cohort = Math.floor((S.season + off) / 4), yr = (S.season + off) % 4;
      const r = LC.rng(hash(t.seed, sex, k, cohort));
      const q = k === 0 ? 4.5 : [0, 2.5, 1, -0.5, -1.5, -3][k];
      const s = makeSwimmer(r, { id: `r-${short}-${sex}${k}-${cohort}`, tier, level: t.strength + RIVAL_EXTRA[tier] + (yr - 1.5) * 1.2 * SPREAD[tier], sex, q: (q + r.norm() * 1.5) * SPREAD[tier],
        kind: k < 5 ? KINDS[(k + t.seed % 5) % 5] : KINDS[5 + (t.seed >>> 3) % 4], age: (tier <= 2 ? 15 : tier <= 4 ? 18 : 22) + yr });
      while (used[s.first + s.last]) s.last = r.pick(LAST);
      used[s.first + s.last] = 1;
      if (k === 0) s.isStar = true;
      out.push(s);
    }
    return memo[key] = out;
  }
  // Out of season everybody is about 1.4% off; at the championship rivals are rested, and a well tapered team beats that by a little.
  const rivalMult = (kind, tier) => kind === 'champs' ? [0, 1, 0.9985, 0.9975, 0.997, 0.997][tier] : 1.0145;

  // ---------- lineups ----------
  const perEvent = kind => ({ dual: 4, quad: 2, champs: 1 })[kind];
  const perSwimmer = kind => kind === 'champs' ? 4 : 3;
  // pool: swimmers, val(sw, ev) higher is better
  function buildLineup(pool, eventIds, kind, val, legTime) {
    const out = {}, per = perEvent(kind), lim = perSwimmer(kind);
    for (const id of eventIds) out[id] = [];
    for (const sex of ['F', 'M']) {
      const evs = eventIds.map(id => LC.EVENTS[id]).filter(e => !e.relay && e.sex === sex), sws = pool.filter(s => s.sex === sex);
      const V = {}, cand = [], used = {};
      for (const s of sws) for (const e of evs) { const v = val(s, e); V[s.id + e.id] = v; cand.push([v, s.id, e.id]); }
      cand.sort((a, b) => b[0] - a[0]);
      for (const [, s, e] of cand) if (out[e].length < per && (used[s] || 0) < lim) { out[e].push(s); used[s] = (used[s] || 0) + 1; }
      for (let pass = 0, moved = true; moved && pass < 5; pass++) { // swap pairs while it helps
        moved = false;
        for (const a of evs) for (const b of evs) if (a.id < b.id) for (let i = 0; i < out[a.id].length; i++) for (let j = 0; j < out[b.id].length; j++) {
          const x = out[a.id][i], y = out[b.id][j];
          if (x === y || out[a.id].includes(y) || out[b.id].includes(x)) continue;
          if (V[y + a.id] + V[x + b.id] > V[x + a.id] + V[y + b.id] + 0.01) { out[a.id][i] = y; out[b.id][j] = x; moved = true; }
        }
      }
      for (const e of evs) out[e.id].sort((x, y) => V[y + e.id] - V[x + e.id]);
    }
    for (const id of eventIds) if (LC.EVENTS[id].relay) out[id] = bestRelay(pool, LC.EVENTS[id], legTime) || [];
    return out;
  }
  function bestRelay(pool, ev, legTime) {
    const near = ev.legStrokes.map((st, i) => pool.filter(s => s.sex === ev.legSex[i]).map(s => [legTime(s, ev.legDist, st), s.id]).sort((a, b) => a[0] - b[0]).slice(0, 5));
    let best = null, bt = Infinity;
    if (ev.stroke === 'free') { // take the fastest, second fastest leads off, fastest anchors (mixed keeps its M M F F order)
      const need = { M: ev.legSex.filter(x => x === 'M').length, F: ev.legSex.filter(x => x === 'F').length }, pick = {};
      for (const sex of ['M', 'F']) {
        const i = ev.legSex.indexOf(sex); if (i < 0) continue;
        const l = near[i].slice(0, need[sex]).map(x => x[1]);
        if (l.length < need[sex]) return null;
        pick[sex] = l.length === 4 ? [l[1], l[2], l[3], l[0]] : [l[1], l[0]];
      }
      return ev.legSex.map(sex => pick[sex].shift());
    }
    const walk = (i, ids, t) => {
      if (t >= bt) return;
      if (i === 4) { bt = t; best = ids; return; }
      for (const [x, id] of near[i]) if (!ids.includes(id)) walk(i + 1, ids.concat(id), t + x);
    };
    walk(0, [], 0);
    return best;
  }
  const healthy = S => S.roster.filter(s => !s.injured);
  const currentAny = S => S.schedule.find(m => m.week === S.week) || null;
  C.currentMeet = S => S.schedule.find(m => m.week === S.week && !m.done) || null;
  C.nextMeet = S => S.schedule.find(m => !m.done && m.week >= S.week) || null;
  C.entryLimit = function (S) { const m = C.nextMeet(S) || { kind: 'dual' }; return { individual: perSwimmer(m.kind), perEvent: perEvent(m.kind), relay: 4 }; };
  C.autoLineup = function (S) {
    const m = C.nextMeet(S); if (!m) return {};
    const ch = m.kind === 'champs';
    return buildLineup(healthy(S), m.events, m.kind,
      (s, e) => ratingIn(s, e) - (raceMult(S, s, ch) - 1) / 0.0042, (s, d, st) => LC.targetTime(s, d, st) * raceMult(S, s, ch));
  };
  function checkLineup(S, m, lineup) { // -> {problems, clean}
    const problems = [], clean = {}, n = {}, lim = perSwimmer(m.kind), per = perEvent(m.kind);
    for (const id in lineup) if (!m.events.includes(id) && (lineup[id] || []).length) problems.push(`${LC.EVENTS[id] ? LC.EVENTS[id].name : id} is not in this meet.`);
    for (const id of m.events) {
      const ev = LC.EVENTS[id], list = (lineup[id] || []).filter(x => x != null); clean[id] = [];
      const seen = {};
      const ok = list.map((sid, i) => {
        const s = S.roster.find(x => x.id === sid);
        let bad = null;
        if (!s) bad = `${ev.name}: that swimmer has left the team.`;
        else if (s.injured) bad = `${ev.name}: ${fullName(s)} is injured.`;
        else if (seen[sid]) bad = `${ev.name}: ${fullName(s)} is entered twice.`;
        else if (s.sex !== (ev.relay ? ev.legSex[i] : ev.sex)) bad = ev.relay ? `${ev.name}: leg ${i + 1} is a ${ev.legSex[i] === 'M' ? "men's" : "women's"} leg.` : `${ev.name}: ${fullName(s)} cannot enter this one.`;
        seen[sid] = 1;
        if (!bad && !ev.relay) { if (clean[id].length >= per) bad = `${ev.name}: only ${per} ${per > 1 ? 'entries' : 'entry'} per team.`; }
        if (!bad && !ev.relay) {
          if ((n[sid] || 0) >= lim) bad = `${fullName(s)} has more than ${lim} individual events.`;
          else { n[sid] = (n[sid] || 0) + 1; clean[id].push(sid); }
        }
        if (bad && !problems.includes(bad)) problems.push(bad);
        return !bad;
      });
      if (ev.relay && list.length) {
        if (list.length !== 4) problems.push(`${ev.name}: a relay needs 4 swimmers.`);
        else if (ok.every(Boolean)) clean[id] = list.slice();
      }
    }
    return { problems, clean };
  }
  C.validateLineup = function (S, lineup) { const m = C.nextMeet(S); return m ? checkLineup(S, m, lineup || {}).problems : ['There is no meet to enter.']; };

  // ---------- meets ----------
  C.startMeet = function (S, lineup) {
    const m = C.currentMeet(S);
    if (S.phase !== 'week' || !m) return { ok: false, problems: ['There is no meet to start this week.'] };
    const { problems, clean } = checkLineup(S, m, lineup || C.autoLineup(S));
    const rl = {}, scores = { [S.team.short]: 0 };
    for (const t of m.rivals) {
      scores[t.short] = 0;
      const pool = rivalRoster(S, t.short), at = Object.fromEntries(pool.map((s, i) => [s.id, i]));
      const L = buildLineup(pool, m.events, m.kind, ratingIn, (s, d, st) => LC.targetTime(s, d, st));
      for (const id in L) L[id] = L[id].map(x => at[x]);
      rl[t.short] = L;
    }
    S.meetRun = { i: 0, lineup: clean, scores, results: [], seed: Math.floor(rnd(S)() * 4294967296), rivals: rl, player: null, plan: null, pbs: 0, wins: 0, medals: 0, swims: {} };
    S.phase = 'meet';
    return { ok: true, problems };
  };
  const wrOf = (S, id) => (S.worldRecords[id] || { time: LC.EVENTS[id].wr }).time;
  const mrOf = (S, id) => (S.meetRecords[S.team.tier + id] || { time: r2(Math.max(wrOf(S, id) * 1.002, LC.ratingToTime(Math.min(98, TIER_R[S.team.tier] + 8), LC.EVENTS[id].wr))) }).time;
  C.nextRace = function (S) {
    const M = S.meetRun, m = currentAny(S);
    if (!M || !m || M.i >= m.events.length) return null;
    const ev = LC.EVENTS[m.events[M.i]], champs = m.kind === 'champs', seed = hash(M.seed, M.i), r = LC.rng(seed);
    const form = id => 1 + clamp(LC.rng(hash(M.seed, id)).norm(), -2.2, 2.2) * 0.0025 + r.norm() * 0.0025; // day form + race form
    const lanes = [], me = S.team;
    const dress = (t, s, mine) => ({ name: fullName(s), team: t.short, c1: t.c1, c2: t.c2, skin: s.skin, hair: s.hair, sex: s.sex, mine, player: false });
    const teams = [{ t: me, mine: true }, ...m.rivals.map(t => ({ t, mine: false }))];
    for (const { t, mine } of teams) {
      const pool = mine ? S.roster : rivalRoster(S, t.short);
      const get = x => mine ? pool.find(s => s.id === x) : pool[x];
      const mult = s => mine ? raceMult(S, s, champs) : rivalMult(m.kind, me.tier) - (champs ? HEAT.mult * S.heat : 0);
      const ids = (mine ? M.lineup : M.rivals[t.short])[ev.id] || [];
      if (!ev.relay) {
        for (const x of ids) {
          const s = get(x); if (!s) continue;
          const tgt = LC.targetTime(s, ev.dist, ev.stroke);
          lanes.push({ ...dress(t, s, mine), id: s.id, target: r2(tgt * mult(s) * form(s.id)), tech: s.tech, speed: s.speed, endur: s.endur, plan: HABITS[hash(s.id, 'habit') % 4], legs: null, ...(mine ? { pb: s.best[ev.id] || null } : {}),
            seed: mine ? C.seedTime(S, s, ev.id) : r2(tgt * (0.997 + (hash(s.id, ev.id) % 100) / 100 * 0.012)), ...(s.isStar ? { star: true } : {}) });
        }
        continue;
      }
      const addRelay = (four, tag) => {
        const legs = four.map((s, i) => ({ id: s.id, name: fullName(s), stroke: ev.legStrokes[i], target: r2(legTarget(s, ev, i) * mult(s) * form(s.id)),
          tech: s.tech, speed: s.speed, endur: s.endur, skin: s.skin, hair: s.hair, sex: s.sex, ...(mine ? { tank: tankOf(s) } : {}) }));
        lanes.push({ ...dress(t, four[0], mine), name: tag === 'A' ? t.name : t.name + ' B', id: `${t.short}-${tag}`, target: r2(sum(legs.map(l => l.target))),
          tech: avg(four.map(s => s.tech)), speed: avg(four.map(s => s.speed)), endur: avg(four.map(s => s.endur)), plan: 'even', legs,
          seed: r2(sum(four.map((s, i) => legTarget(s, ev, i))) * 1.005), ...(tag === 'B' ? { exhibition: true } : {}) });
      };
      const a = ids.map(get).filter(Boolean);
      if (a.length === 4) addRelay(a, 'A');
      if (!champs && a.length === 4) { // B relay for company, no points
        const b = bestRelay(pool.filter(s => !a.includes(s) && !s.injured), ev, (s, d, st) => LC.targetTime(s, d, st));
        if (b) addRelay(b.map(id => pool.find(s => s.id === id)), 'B');
      }
    }
    lanes.sort((a, b) => a.seed - b.seed);
    lanes.splice(8);
    lanes.forEach((l, i) => { l.lane = LC.LANE_ORDER[i]; });
    const mine = lanes.filter(l => l.mine && !l.exhibition), pl = mine.find(l => l.id === M.player) || mine[0];
    const plan = planOk(ev, M.plan) ? M.plan : defaultPlan(ev);
    if (pl) {
      pl.player = true; pl.plan = 'even';
      const who = (ev.relay ? pl.legs.map(l => l.id) : [pl.id]).map(id => S.roster.find(s => s.id === id)).filter(Boolean);
      pl.trust = Math.round(avg(who.map(trustOf)));
      if (ev.relay) pl.exchange = plan; else { pl.efforts = plan.slice(); pl.tank = tankOf(who[0]); pl.strokes = Object.fromEntries(ST.map(k => [k, who[0][k]])); }
    }
    const top = lanes.filter(l => !l.mine && l.star)[0];
    const h = top && S.rivalries[top.id];
    let sub = `Event ${M.i + 1} of ${m.events.length}`;
    if (champs) sub += ' - final';
    if (top) sub += h && h.w + h.l > 1 ? `. ${top.name} again: ${h.w}-${h.l} against you` : lanes[0] === top ? `. Lane 4, ${top.name}, is the one to beat` : `. Watch ${top.name} in lane ${top.lane}`;
    const records = { wr: wrOf(S, ev.id) };
    if (champs) records.mr = mrOf(S, ev.id);
    if (S.teamRecords[ev.id]) records.tr = S.teamRecords[ev.id].time;
    if (pl && !ev.relay) { const s = S.roster.find(x => x.id === pl.id); if (s && s.best[ev.id]) records.pb = s.best[ev.id]; }
    lanes.sort((a, b) => a.lane - b.lane);
    return { event: ev.id, simOpts: { event: ev.id, seed, lanes, calls: { easy: 3, normal: 2, hard: 1 }[S.difficulty] || 2 }, subtitle: sub, records, hasMine: !!pl, index: M.i, total: m.events.length,
      playerId: pl ? pl.id : null, plan, mine: mine.map(l => ({ id: l.id, name: l.name, lane: l.lane, seed: l.seed })) };
  };
  C.setPlayer = function (S, id) {
    const n = C.nextRace(S); if (!n || !n.mine.some(x => x.id === id)) return { ok: false };
    if (id !== n.playerId) S.meetRun.plan = null; // a new swimmer needs a new plan
    S.meetRun.player = id; return { ok: true };
  };
  C.setPlan = function (S, plan) { const n = C.nextRace(S); if (!n || !planOk(LC.EVENTS[n.event], plan)) return { ok: false }; S.meetRun.plan = Array.isArray(plan) ? plan.slice() : plan; return { ok: true }; };

  C.finishRace = function (S, results) {
    const M = S.meetRun, n = C.nextRace(S);
    if (!n) return { rows: [], points: {}, notes: [], scores: M ? { ...M.scores } : {}, done: true };
    const m = currentAny(S), ev = LC.EVENTS[n.event], champs = m.kind === 'champs', notes = [], points = {};
    const byLane = Object.fromEntries(n.simOpts.lanes.map(l => [l.lane, l]));
    for (const s in M.scores) points[s] = 0;
    let list = (results || []).filter(x => byLane[x.lane]).map(x => ({ ...x, time: isFinite(x.time) && x.time > 0 ? r2(x.time) : null, dq: x.dq || null }));
    for (const l of n.simOpts.lanes) if (!list.some(x => x.lane === l.lane)) list.push({ lane: l.lane, id: l.id, time: l.target, dq: null }); // a lane the sim lost swims to its target
    for (const x of list) if (x.time == null && !x.dq) x.dq = 'Did not finish';
    list.sort((a, b) => (a.dq ? 1 : 0) - (b.dq ? 1 : 0) || (a.time || 0) - (b.time || 0));
    let scorePlace = 0, prev = null;
    const rows = list.map((x, i) => {
      const l = byLane[x.lane], tie = prev && !x.dq && prev.time === x.time;
      const place = x.dq ? null : tie ? prev.place : i + 1;
      let pts = 0;
      if (!x.dq && !l.exhibition) { pts = (LC.POINTS[scorePlace++] || 0) * (ev.relay ? 2 : 1); if (tie && prev.pts) pts = prev.pts; }
      points[l.team] += pts; M.scores[l.team] += pts;
      const row = { lane: x.lane, id: l.id, name: l.name, team: l.team, time: x.dq ? null : x.time, place, dq: x.dq, pts, mine: l.mine, player: l.player, splits: x.splits || [], legs: x.legs || null, tags: [], ...(l.exhibition ? { exhibition: true } : {}) };
      prev = row; return row;
    });
    const pb = (s, id, t, lead) => {
      if (s.best[id] && t >= s.best[id]) return false;
      const drop = s.best[id] ? s.best[id] - t : 0; s.best[id] = t; M.pbs++; s.xp += 10; s.morale = clamp(s.morale + 3, 0, 100);
      s.pbs = (s.pbs || 0) + 1;
      if (lead && t < (S.teamRecords[id] || { time: Infinity }).time) { S.teamRecords[id] = { time: t, name: fullName(s), season: S.season }; M.recs = (M.recs || 0) + 1; S.tally.tr++; notes.push({ kind: 'record', text: `Team record in the ${LC.EVENTS[id].short}, leading off: ${LC.fmt(t)}` }); }
      notes.push({ kind: 'pb', text: `${fullName(s)}: best time${lead ? ' leading off' : ''}, ${LC.fmt(t)}${drop >= 0.01 ? ` (${LC.fmt(drop)} faster)` : ''}` });
      return true;
    };
    for (const row of rows) {
      const own = row.mine;
      if (own) for (const id of ev.relay ? byLane[row.lane].legs.map(l => l.id) : [row.id]) {
        const w = M.swims[id] = M.swims[id] || { n: 0, load: 0, pts: 0, wins: 0 };
        w.n++; w.load += ev.legDist <= 100 ? 1.6 : ev.legDist <= 200 ? 2.2 : 3; w.pts += ev.relay ? row.pts / 4 : row.pts; if (row.place === 1 && !ev.relay) w.wins++;
      }
      if (row.dq) { if (own) notes.push({ kind: 'dq', text: `${row.name} was disqualified: ${String(row.dq).toLowerCase()}` }); continue; }
      const rec = { time: row.time, name: row.name, team: row.team, season: S.season };
      if (own) {
        if (!ev.relay) { const s = S.roster.find(x => x.id === row.id); s.xp += 6 + (row.place === 1 ? 6 : 0); if (pb(s, ev.id, row.time)) row.tags.push('PB'); }
        else {
          const legs = byLane[row.lane].legs; legs.forEach(l => { S.roster.find(x => x.id === l.id).xp += 4; });
          const lead = row.legs && row.legs[0]; // a relay leadoff is a legal time
          if (lead && isFinite(lead.time)) { const s = S.roster.find(x => x.id === legs[0].id); pb(s, legEvent(ev, 0, s.sex).id, r2(lead.time), true); }
        }
        if (!row.exhibition && row.place === 1) { M.wins++; notes.push({ kind: 'win', text: `${row.name} ${ev.relay ? 'win' : 'wins'} the ${ev.short}` }); }
        if (champs && row.place <= 3) M.medals++;
        if (!S.teamRecords[ev.id] || row.time < S.teamRecords[ev.id].time) { S.teamRecords[ev.id] = { time: row.time, name: row.name, season: S.season }; row.tags.push('TR'); notes.push({ kind: 'record', text: `Team record in the ${ev.short}: ${LC.fmt(row.time)}` }); M.recs = (M.recs || 0) + 1; S.tally.tr++; }
        if (!S.bestEver[ev.id] || row.time < S.bestEver[ev.id].time) S.bestEver[ev.id] = rec;
      }
      if (champs && row.time < mrOf(S, ev.id)) { S.meetRecords[S.team.tier + ev.id] = rec; row.tags.push('MR'); if (own) notes.push({ kind: 'record', text: `Championship record: ${LC.fmt(row.time)}` }); }
      if (row.time < wrOf(S, ev.id)) { S.worldRecords[ev.id] = rec; row.tags.push('WR'); if (own) S.tally.wr++; notes.push({ kind: 'record', text: `World record! ${row.name}, ${LC.fmt(row.time)}` }); }
    }
    if (!ev.relay) { // head to head with rival stars
      const best = rows.find(x => x.mine && x.place);
      for (const row of rows) if (byLane[row.lane].star && best && row.place) {
        const h = S.rivalries[row.id] = S.rivalries[row.id] || { name: row.name, team: row.team, w: 0, l: 0 }; h.s = S.season;
        const won = best.place < row.place; won ? h.w++ : h.l++;
        if (won && (h.l >= 2 && h.w === 1)) notes.push({ kind: 'rival', text: `At last: ${best.name} beats ${row.name} of ${row.team}` });
        else if (won && h.w === 1) notes.push({ kind: 'rival', text: `${best.name} takes down ${row.name}, the ${row.team} star` });
      }
    }
    if (M.results.length) { const o = M.results[M.results.length - 1]; o.rows = o.rows.filter(x => x.place === 1 || x.mine).slice(0, 3); } // only the latest race is kept in full
    M.results.push({ event: ev.id, rows: rows.slice(0, 8).map(x => ({ place: x.place, name: x.name, team: x.team, time: x.time, pts: x.pts, mine: x.mine, dq: x.dq, tags: x.tags })) });
    // a coach who gets it right is believed next time
    const mineRow = (results || []).find(x => x.coach), pl = n.simOpts.lanes.find(l => l.player);
    if (mineRow && pl) {
      const c = mineRow.coach, blew = c.dryAt != null && c.dryAt < ev.dist * 0.93, bad = c.calls.filter(k => k.type === 'go' && k.tired).length, got = rows.find(x => x.player);
      const d = (blew ? -5 : 1) - bad * 4 + (c.calls.some(k => k.gain >= 0.1) ? 2 : 0) + (got && got.tags.includes('PB') ? 3 : 0) + (got && got.place === 1 ? 2 : 0) - (got && got.dq ? 6 : 0);
      for (const id of ev.relay ? pl.legs.map(l => l.id) : [pl.id]) { const s = S.roster.find(x => x.id === id); if (s) s.trust = clamp(trustOf(s) + (ev.relay ? Math.round(d / 2) : d), 5, 100); }
    }
    M.i++; M.player = null; M.plan = null;
    return { rows, points, notes, scores: { ...M.scores }, done: M.i >= m.events.length };
  };
  C.quickRace = function (S) { const n = C.nextRace(S); return n ? C.finishRace(S, LC.Sim.quick(n.simOpts)) : null; };

  C.finishMeet = function (S) {
    if (!S.meetRun) return S.lastMeet || null;
    while (C.nextRace(S)) C.quickRace(S);
    const M = S.meetRun, m = currentAny(S), champs = m.kind === 'champs', tier = S.team.tier, r = rnd(S), me = S.team.short;
    const table = [S.team, ...m.rivals].map(t => ({ name: t.name, short: t.short, pts: M.scores[t.short], mine: t.short === me })).sort((a, b) => b.pts - a.pts || (b.mine ? 1 : 0) - (a.mine ? 1 : 0));
    const place = table.findIndex(t => t.mine) + 1, n = table.length;
    S.record.w += n - place; S.record.l += place - 1;
    const good = 1 - (place - 1) / (n - 1);
    const pay = [0, 1, 1.2, 1.35, 1.5, 1.6][tier], goalMet = champs && place <= S.goal.place;
    let credits = Math.round(((champs ? 140 + 260 * good : 45 + 55 * good) + M.wins * 5 + M.pbs * 4) * pay * (1 + 0.07 * (S.proj.l.stand || 0)));
    if (goalMet) credits += S.goal.credits;
    let rep = champs ? CHAMP_REP[place] + (goalMet ? 2 : 0) : place === 1 ? 1 : place === n ? -0.5 : 0.3;
    rep += (M.recs || 0) && !champs ? 0.2 : 0;
    const before = S.coach.rep; S.coach.rep = r2(clamp(before + rep, 0, 100));
    const xp = Math.round((champs ? 40 : 15) + 25 * good + M.pbs * 2); const up = addXp(S, xp);
    S.credits += credits; S.seasonPbs += M.pbs;
    let mvp = null; const levelUps = [];
    for (const s of S.roster) {
      const w = M.swims[s.id];
      if (!w) { if (!s.injured) s.morale = clamp(s.morale - 1, 0, 100); continue; }
      s.fatigue = r2(clamp(s.fatigue + w.load, 0, 100));
      s.points = r2((s.points || 0) + w.pts); s.wins = (s.wins || 0) + w.wins;
      if (!mvp || w.pts > mvp.pts) mvp = { id: s.id, name: fullName(s), pts: w.pts, text: `${Math.round(w.pts)} points${w.wins ? `, ${w.wins} ${w.wins > 1 ? 'wins' : 'win'}` : ''}` };
    }
    for (const s of S.roster) {
      s.morale = clamp(s.morale + (place === 1 ? 3 : place === n ? -2 : 0), 0, 100);
      while (s.xp >= 150) { // race experience turns into skill
        s.xp -= 150;
        const st = LC.EVENTS[C.knownFor(s)[0]].stroke, k = st === 'im' ? 'free' : st;
        if (s[k] < s.pot) { s[k] = r2(Math.min(s.pot, s[k] + 1)); levelUps.push(`${fullName(s)} learned from racing: ${C.STATS[k].toLowerCase()} +1`); }
      }
      setStar(s, tier);
    }
    if (m.kind === 'dual' && place === 1 && !S.tally.duals.includes(tier)) S.tally.duals.push(tier);
    if (mvp) S.roster.find(s => s.id === mvp.id).morale = clamp(S.roster.find(s => s.id === mvp.id).morale + 3, 0, 100);
    let trophy = null;
    if (champs) {
      S.champ = { place, name: m.name, medals: M.medals, wins: M.wins }; S.team.prestige = clamp(S.team.prestige + [0, 12, 8, 6, 3, 1, -1, -3, -5][place], 0, 100);
      if (place <= 3) { trophy = { season: S.season, team: S.team.name, tier, name: m.name, place }; S.coach.trophies.push(trophy); }
      if (tier === 5 && S.season % 4 === 0) S.tally.gm += M.medals;
      if (!S.record.l) S.tally.clean++;
    }
    const goals = checkGoals(S); for (const x of goals.slice().reverse()) levelUps.unshift(`Career goal: ${x.text}. +${x.reward} credits.`);
    const margin = place === 1 ? table[0].pts - table[1].pts : table[0].pts - M.scores[me];
    const text = champs ? (place === 1 ? `Champions of the ${m.name}. You are thrown in the pool with your phone in your pocket.` : place <= 3 ? `${ord(place)} at the ${m.name}. The medal table photo is slightly out of focus and perfect.` : place <= 5 ? `${ord(place)} at the ${m.name}. Solid. The bus ride home is loud.` : `${ord(place)} at the ${m.name}. A long, quiet bus ride and a lot of pizza.`)
      : place === 1 ? r.pick([margin < 12 ? 'Won it by a fingernail. Your voice is gone.' : 'A win that never looked in doubt.', 'First place, and only two towels lost.', 'A win. The team sings on the bus. Badly.', 'Job done. Somebody has already eaten the victory cake.', 'A win, and the timers said thank you.', 'You win. The mascot attempts a cartwheel.'])
        : place === n ? r.pick([margin < 12 ? 'So close. A few hundredths here and there.' : 'A tough one. Back to work on Monday.', 'They were better today. Not by much, and not for long.', 'A loss, but the times are moving the right way.'])
          : r.pick(['A decent day in a busy pool.', 'Middle of the pack, with something to build on.', 'Four teams, one warm-down pool, no serious collisions.', 'Good swims in there if you know where to look.']);
    const res = { place, table, credits, xp, rep: r2(S.coach.rep - before), pbs: M.pbs, wins: M.wins, mvp, text, levelUps, goals, trophy, goalMet: champs ? goalMet : null, coachLevelUp: up, meet: { name: m.name, kind: m.kind, week: m.week } };
    m.done = true; m.result = { place, table: table.map(t => ({ short: t.short, pts: t.pts })), credits, pbs: M.pbs };
    S.lastMeet = res; S.meetRun = null; S.phase = champs ? 'offseason' : 'week';
    return res;
  };
  function addXp(S, xp) {
    const c = S.coach; let up = false; c.xp += xp;
    while (c.level < 20 && c.xp >= 80 + c.level * 40) { c.xp -= 80 + c.level * 40; c.level++; up = true; }
    return up;
  }

  // ---------- training and weeks ----------
  const GAIN = { // weights for [speed, endur, tech, best stroke, second stroke, other strokes]
    sprint: [1, 0, 0.2, 0.7, 0.35, 0.1], distance: [0, 1, 0.2, 0.6, 0.4, 0.1], technique: [0.1, 0.1, 1.2, 0.65, 0.65, 0.5], recovery: [0, 0, 0.1, 0, 0, 0]
  };
  C.train = function (S, focus, effort) {
    if (S.phase !== 'week') return { ok: false, gains: [], fatigue: C.teamAverages(S).fatigue, news: ['No practice right now.'] };
    if (S.trained) return { ok: false, gains: [], fatigue: C.teamAverages(S).fatigue, news: ['The team has already trained this week.'] };
    if (!GAIN[focus]) focus = 'technique'; effort = clamp(Math.round(effort) || 2, 1, 3);
    const r = rnd(S), F = S.facilities, easy = focus === 'recovery' || effort === 1, W = GAIN[focus], gains = [], news = [];
    S.weekPlan = { focus, effort };
    const fac = 1 + 0.2 * ((focus === 'sprint' ? F.gym : F.pool) - 1), coach = 1 + 0.015 * (S.coach.level - 1);
    const load = focus === 'recovery' ? -4 : [0, 6, 15, 24][effort];
    for (const s of S.roster) {
      const q = QFX[s.quirk], wasTired = s.fatigue > 78;
      if (s.injured) { s.fatigue = r2(Math.max(0, s.fatigue * 0.7 - 6)); s.taper = r2(s.taper * 0.8); continue; }
      const age = S.team.tier === 5 ? (s.age < 24 ? 1 : s.age < 28 ? 0.7 : 0.35) : s.age < 17 ? 1.15 : 1;
      const k = 0.3 * [0, 0.45, 1, 1.4][effort] * fac * coach * age * (0.8 + s.morale / 300) * (wasTired ? 0.5 : 1) * (q === 'work' ? 1.12 : 1) * (S.proj.s.lab ? 1.12 : 1);
      const order = ST.slice().sort((a, b) => s[b] - s[a]);
      const keys = [['speed', W[0]], ['endur', W[1]], ['tech', W[2]], [order[0], W[3]], [order[1], W[4]], [order[2], W[5]], [order[3], W[5]]];
      let best = null;
      for (const [st, w] of keys) if (w) {
        const d = k * w * clamp(room(s, st) / 14, 0, 1.2) * (0.5 + r());
        if (d < 0.005) continue;
        s[st] = r2(Math.min(99, s[st] + d)); gains.push({ id: s.id, name: fullName(s), stat: st, delta: r2(d) });
        if (!best || d > best) best = d;
      }
      s.fatigue = r2(clamp(s.fatigue * 0.75 + load - 5 - 2 * F.recovery - (q === 'rec' ? 3 : 0) + r() * 3, 0, 100));
      if (easy) { s.taper = r2(clamp(s.taper + (focus === 'recovery' ? 42 : 34) * clamp(s.work / 80, 0, 1.1), 0, 100)); s.work = clamp(s.work - 9, 0, 100); }
      else { s.taper = r2(s.taper * (effort === 3 ? 0.3 : 0.55)); s.work = clamp(s.work + (effort === 3 ? 20 : 13), 0, 100); }
      s.morale = r2(clamp(s.morale + (focus === 'recovery' ? 2 : effort === 3 ? (q === 'work' ? 0 : -2) : effort === 1 ? 1 : 0) - (s.fatigue > 75 ? 2 : 0), 0, 100));
      const fit = S.roster.filter(o => o.sex === s.sex && !o.injured).length;
      if (!easy && s.fatigue > 68 && fit > 5 && r() < (effort === 3 ? 0.07 : 0.03) * (1.2 - 0.1 * F.gym)) {
        s.injured = r.int(1, 2); news.push(`${fullName(s)} has a ${r.pick(['sore shoulder', 'tight back', 'grumpy knee from breaststroke kick', 'jammed finger from a bad finish'])} and is out for ${s.injured} ${s.injured > 1 ? 'weeks' : 'week'}.`);
      }
      setStar(s, S.team.tier);
    }
    const f = C.teamAverages(S).fatigue, work = avg(S.roster.map(s => s.work)), tap = C.teamAverages(S).taper;
    if (f > 65) news.push('The team is very tired. Races will be slow until you ease off.');
    if (easy && work < 35 && S.week > 3) news.push('There is not much hard work to taper from yet.');
    else if (easy && tap > 55) news.push('The taper is working. Everyone is bouncing off the walls, sometimes literally.');
    if (S.week === 5 && !easy) news.push('The championship is 3 weeks away. Think about easing off from next week.');
    if (S.week === 7 && !easy) news.push('Hard work this close to the championship leaves heavy arms.');
    S.trained = true;
    return { ok: true, gains, fatigue: f, news };
  };
  const GRANT = [0, 85, 115, 150, 185, 220];
  C.advanceWeek = function (S) {
    if (S.phase !== 'week') return { ok: false, messages: S.phase === 'meet' ? ['Finish the meet first.'] : ['The season is over.'] };
    const m = C.currentMeet(S);
    if (m) return { ok: false, messages: [`${m.name} is this week. Race it first.`] };
    const messages = [], r = rnd(S);
    if (!S.trained) messages.push(...C.train(S, S.weekPlan.focus, S.weekPlan.effort).news);
    if (S.week >= 8) { S.phase = 'offseason'; return { ok: true, messages }; }
    const cost = sum(S.roster.map(s => s.salary)), net = GRANT[S.team.tier] - cost, was = S.credits;
    S.credits = Math.max(0, S.credits + net);
    if (net < 0 && was + net < 0) messages.push('Money ran out, so the parents ran a bake sale. The week is covered.');
    for (const s of S.roster) {
      if (s.injured && --s.injured === 0) messages.push(`${fullName(s)} is back in the water.`);
      s.morale = r2(clamp(s.morale + (62 + S.facilities.dorm * 2 - s.morale) * 0.12, 0, 100)); s.rested = false;
    }
    S.week++; S.trained = false;
    makeProspects(S, r);
    S.inbox = S.inbox.filter(x => !x.done && S.week - x.week <= 2).slice(-6);
    addInbox(S, r); if (r() < 0.3) addInbox(S, r);
    if (S.week === 7) messages.push('No meet this week. The championship is next.');
    return { ok: true, messages, funding: net };
  };
  C.restCost = S => 10 + 5 * S.team.tier;
  C.rest = function (S, id, cost) {
    const s = S.roster.find(x => x.id === id), c = cost == null ? C.restCost(S) : Math.max(0, cost);
    if (S.phase !== 'week') return { ok: false, why: 'Not during a meet.', cost: c };
    if (!s) return { ok: false, why: 'That swimmer is not on the team.', cost: c };
    if (s.rested) return { ok: false, why: 'Already had a rest day this week.', cost: c };
    if (S.credits < c) return { ok: false, why: 'Not enough credits.', cost: c };
    S.credits -= c; s.rested = true; s.fatigue = r2(Math.max(0, s.fatigue - 18)); s.morale = clamp(s.morale + 3, 0, 100);
    return { ok: true, why: '', cost: c };
  };

  // ---------- recruiting and facilities ----------
  const BLURBS = ['Shows up early. Suspiciously early.', 'Raw, but the feel for the water is real.', 'Coach at the old team cried when we called.', 'Great underwaters, questionable open turns.', 'Asked about the snack budget first.',
    'Races better than they train.', 'Never misses a session.', 'Taught themselves from old race videos.', 'Whole family swims. Even the dog.', 'Has a finish worth copying.', 'Hates losing, even at cards.', 'Quiet on deck, loud in the last 15 meters.'];
  function makeProspects(S, r, { boost = 0, alum = false } = {}) {
    const tier = S.team.tier; S.prospects = [];
    const sexes = count(S, 'M') < count(S, 'F') ? ['M', 'M', 'F', 'M'] : ['F', 'F', 'M', r() < 0.5 ? 'M' : 'F'];
    const levelNow = TIER_R[tier] - 1.5 + S.team.prestige / 40 + S.facilities.dorm * 0.4 + (S.proj.l.academy || 0) * 0.8 * SPREAD[tier];
    const price = p => Math.round((25 + p.star * 26 + Math.max(0, p.pot - rate(p) - 5) * 4) * (0.6 + tier * 0.4) / 5) * 5;
    for (const sex of shuffle(r, sexes)) {
      const p = ownSwimmer(S, r, { level: levelNow, sex, rookie: true, q: (clamp(r.norm(), -1.6, 2.4) * 4 + boost) * SPREAD[tier] });
      p.cost = price(p);
      p.blurb = r.pick(BLURBS); S.prospects.push(p);
    }
    const old = alumniFor(S), again = r(); // somebody who swam for you before
    if (old.length && (alum || again < 0.2)) {
      const a = old.find(x => x.club0) || r.pick(old), age = S.season - a.born;
      const p = ownSwimmer(S, r, { level: levelNow, sex: a.sex, kind: a.kind, rookie: true, q: (2.5 + 2 * r()) * SPREAD[tier] });
      Object.assign(p, { id: a.id, first: a.first, last: a.last, skin: a.skin, hair: a.hair, age, trust: 75, club0: a.club0 }); if (a.quirk) p.quirk = a.quirk; else delete p.quirk;
      if (p.yr != null) { p.yr = clamp(age - 18, 0, 2); p.year = YEARS[p.yr]; }
      p.cost = Math.round(price(p) * 0.8 / 5) * 5; p.blurb = `Swam for you at ${a.team}. Still has the cap.`;
      S.prospects[Math.max(0, S.prospects.findIndex(x => x.sex === a.sex))] = p;
    }
  }
  C.refreshProspects = function (S) {
    const cost = S.prospects.length ? 15 + 10 * S.team.tier : 0;
    if (S.phase !== 'week') return { ok: false, why: 'Not right now.', cost };
    if (S.credits < cost) return { ok: false, why: 'Not enough credits.', cost };
    S.credits -= cost; makeProspects(S, rnd(S)); return { ok: true, why: '', cost };
  };
  C.sign = function (S, id) {
    const p = S.prospects.find(x => x.id === id);
    if (S.phase !== 'week') return { ok: false, why: 'Not during a meet.' };
    if (!p) return { ok: false, why: 'That swimmer has signed elsewhere.' };
    if (S.roster.length >= C.rosterCap(S)) return { ok: false, why: 'The roster is full. Release someone or improve the team house.' };
    if (S.credits < p.cost) return { ok: false, why: `You need ${p.cost} credits.` };
    S.credits -= p.cost; S.prospects = S.prospects.filter(x => x !== p); delete p.cost; delete p.blurb; p.r0 = r2(rate(p)); joined(S, p); S.roster.push(p); syncRecords(S, S.season);
    S.alumni = S.alumni.filter(a => a.id !== p.id); if (p.club0 && S.team.tier === 5) S.tally.loyal = 1;
    return { ok: true, why: '' };
  };
  C.release = function (S, id) {
    const s = S.roster.find(x => x.id === id);
    if (S.phase !== 'week') return { ok: false, why: 'Not during a meet.' };
    if (!s) return { ok: false, why: 'That swimmer is not on the team.' };
    if (count(S, s.sex) <= 5) return { ok: false, why: `The ${s.sex === 'M' ? "men's" : "women's"} side needs at least 5 swimmers.` };
    if (!s.injured && S.roster.filter(x => x.sex === s.sex && !x.injured).length <= 5) return { ok: false, why: 'Too many injuries to let anyone go.' };
    S.roster = S.roster.filter(x => x !== s);
    for (const o of S.roster) o.morale = clamp(o.morale - 1, 0, 100);
    return { ok: true, why: '' };
  };
  C.upgradeCost = (S, key) => S.facilities[key] >= 5 ? null : [0, 280, 560, 1000, 1700][S.facilities[key]];
  C.upgrade = function (S, key) {
    if (!(key in C.FACILITIES)) return { ok: false, why: 'Unknown facility.' };
    const c = C.upgradeCost(S, key);
    if (S.phase === 'over') return { ok: false, why: 'You have retired.' };
    if (c == null) return { ok: false, why: 'Already the best it can be.' };
    if (S.credits < c) return { ok: false, why: `You need ${c} credits.` };
    S.credits -= c; S.facilities[key]++; return { ok: true, why: '' };
  };

  // ---------- projects: things to spend on. Some last a season, some stay with the team ----------
  const PRICE = [0, 0.5, 0.7, 1.05, 1.6, 2.3];
  const lift = (S, d, stats) => { for (const s of S.roster) if (!s.injured) for (const k of stats) { const key = k === 'main' ? ST.slice().sort((a, b) => s[b] - s[a])[0] : k; s[key] = r2(s[key] + d * clamp(room(s, key) / 10, 0, 1)); } };
  const tire = (S, f, w, m) => { for (const s of S.roster) { s.fatigue = r2(clamp(s.fatigue + f, 0, 100)); s.work = clamp(s.work + w, 0, 100); s.morale = r2(clamp(s.morale + m, 0, 100)); } };
  // w: [first, last week], n: times a season, levels: price steps of something that stays, t: lowest tier
  const PROJECTS = [
    { id: 'camp', name: 'Training camp', text: 'Better turns and best strokes now. Very tired after. Weeks 1 to 5.', cost: 180, w: [1, 5], n: 1, done: 'Three practices a day and one shower. Better, and barely awake.', run: S => { lift(S, 1, ['tech', 'main']); tire(S, 14, 14, 2); } },
    { id: 'altitude', name: 'Altitude camp', text: 'Stamina, and a bigger taper later. Tired for weeks. Weeks 3 to 5.', cost: 260, w: [3, 5], n: 1, t: 3, done: 'Thin air, thick soup. Everyone is slow now and dangerous later.', run: S => { lift(S, 1.2, ['endur']); tire(S, 18, 24, -2); } },
    { id: 'lab', name: 'Sports scientist', text: 'Training works 12% better until the season ends. Hire early.', cost: 240, w: [1, 5], n: 1, done: 'A stranger with a laptop is filming everybody\'s elbows.' },
    { id: 'scout', name: 'Scouting trip', text: 'A better list of recruits, today. They still want paying. Twice a season.', cost: 130, w: [1, 8], n: 2, done: 'You saw nine pools and ate nine hot dogs. The new list is better.', run: S => makeProspects(S, rnd(S), { boost: 5 }) },
    { id: 'suits', name: 'Fast suits', text: 'A little faster at the championship. Worn out after. Weeks 6 to 8.', cost: 220, w: [6, 8], n: 1, done: 'They take 20 minutes to put on. Nobody can sit down.' },
    { id: 'alumni', name: 'Alumni night', text: 'Good mood, and an old swimmer may want back in. A late night.', cost: 80, w: [1, 7], n: 1, done: '', run: S => { tire(S, 4, 0, 6); if (!alumniFor(S).length) return 'Lovely evening. Everyone who ever swam here was faster back then.'; makeProspects(S, rnd(S), { alum: true }); return 'Lovely evening. One of your old swimmers is on the recruit list.'; } },
    { id: 'stand', name: 'New stand', text: 'Meets pay 7% more per level. Gone if you change jobs.', cost: 320, levels: [1, 1.6, 2.4, 3.4], done: 'More seats. The front row gets wet and loves it.' },
    { id: 'academy', name: 'Junior program', text: 'Better recruits and newcomers per level. Gone if you change jobs.', cost: 300, levels: [1, 1.8, 3], done: 'Forty small swimmers, thirty-eight goggles.' },
    { id: 'statue', name: 'A statue of you', text: 'Does nothing at all. Needs a title here.', cost: 1600, levels: [1], t: 5, done: 'Bronze, twice your size, holding a stopwatch. The pigeons approve.' }
  ];
  C.projects = function (S) {
    const tier = S.team.tier, champ = S.coach.trophies.some(t => t.place === 1 && t.team === S.team.name);
    return PROJECTS.filter(p => tier >= (p.t || 1)).map(p => {
      const level = p.levels ? S.proj.l[p.id] || 0 : 0, max = p.levels ? p.levels.length : 0, bought = S.proj.s[p.id] || 0, owned = p.levels ? level >= max : bought >= p.n;
      const cost = Math.round(p.cost * PRICE[tier] * (p.levels ? p.levels[Math.min(level, max - 1)] : 1) / 10) * 10;
      const why = S.phase !== 'week' ? 'Not right now.' : owned ? (p.levels ? 'Already as good as it gets.' : 'Done for this season.') : p.id === 'statue' && !champ ? 'Win a title here first.' : p.w && S.week < p.w[0] ? `Opens in week ${p.w[0]}.` : p.w && S.week > p.w[1] ? 'Too late this season.' : S.credits < cost ? `You need ${cost} credits.` : '';
      return { id: p.id, name: p.name, text: p.text, cost, owned, ...(p.levels ? { level, max } : {}), ok: !why, why };
    });
  };
  C.buyProject = function (S, id) {
    const p = C.projects(S).find(x => x.id === id), P = PROJECTS.find(x => x.id === id);
    if (!p) return { ok: false, why: 'There is no such project.', text: '' };
    if (!p.ok) return { ok: false, why: p.why, text: '' };
    S.credits -= p.cost; if (P.levels) S.proj.l[id] = p.level + 1; else S.proj.s[id] = (S.proj.s[id] || 0) + 1;
    return { ok: true, why: '', text: (P.run && P.run(S)) || P.done };
  };

  // ---------- career goals ----------
  const golds = S => S.coach.trophies.filter(t => t.place === 1);
  const beaten = S => sum(S.coach.history.map(h => +String(h.record).split('-')[0] || 0)) + (S.phase === 'offers' || S.phase === 'over' ? 0 : S.record.w);
  const worldsRun = S => { const w = golds(S).filter(t => t.name === 'World Championships').map(t => t.season); return w.some(x => w.includes(x + 2)) ? 1 : w.some(x => x + 2 >= S.season) ? 0.5 : 0; };
  const GOALS = [
    ['title1', 'Win a championship', 150, S => golds(S).length],
    ['dual5', 'Win a dual at all five levels', 400, S => S.tally.duals.length / 5],
    ['grow', 'Raise one swimmer by 5 overall', 250, S => Math.max(0, ...S.roster.map(s => (rate(s) - (s.j0 || rate(s))) / 5))],
    ['clean', 'Lose to nobody for a whole season', 400, S => S.tally.clean || (S.record.l || S.phase === 'offers' ? 0 : S.record.w / 17)],
    ['titles3', 'Win titles at three levels', 400, S => new Set(golds(S).map(t => t.tier)).size / 3],
    ['tr120', 'Break 120 team records', 300, S => S.tally.tr / 120],
    ['beat150', 'Beat 150 teams', 400, S => beaten(S) / 150],
    ['top', 'Coach a national team', 200, S => S.team.tier / 5],
    ['loyal', 'Take a swimmer from your first club to the national team', 500, S => S.tally.loyal || (S.roster.some(s => s.club0) || S.alumni.some(a => a.club0) ? S.team.tier / 6 : 0)],
    ['medal', 'Coach a Games medalist', 300, S => S.tally.gm],
    ['wr1', 'Coach a world record', 300, S => S.tally.wr],
    ['wr10', 'Coach ten world records', 700, S => S.tally.wr / 10],
    ['worlds2', 'Win two World Championships in a row', 700, worldsRun],
    ['games', 'Win the Games', 800, S => golds(S).some(t => t.name === 'The Games') ? 1 : 0]
  ];
  C.longGoals = S => GOALS.map(([id, text, reward, f]) => { const done = S.goalsDone[id] != null; return { id, text, progress: done ? 1 : r2(clamp(f(S), 0, 1)), done, reward }; });
  function checkGoals(S) {
    const got = C.longGoals(S).filter(x => !x.done && x.progress >= 1).map(({ id, text, reward }) => ({ id, text, reward }));
    for (const x of got) { S.goalsDone[x.id] = S.season; S.credits += x.reward; }
    return got;
  }

  // ---------- inbox ----------
  // One situation: key, {t:[min,max tier], w:[min,max week]}, from, title, text, choices.
  // Choice: [label, hint, outcome] or [label, hint, chance of first outcome, outcome, other outcome]. Outcome: [text, effects].
  // Effects: m/f/t team morale, fatigue, taper; c credits; r reputation; x coach xp; sm/sf/sx/si first swimmer's morale, fatigue, xp, weeks out; bm second swimmer's morale; tech etc. for the first swimmer
  // {A} and {B} are first names of two swimmers. A negative c is the cost of that choice. Every situation has a free choice.
  const Q = [
    ['goggles', {}, '{A}', 'Goggles full of water', 'My goggles came off on the dive again. I swam the whole 100 with one eye shut and hit the wall with my face.',
      ['Practice dives, chin down', 'Better starts, a bit tired', ['Forty dives later the goggles stay put. So does the chin.', { tech: 1, sf: 4 }]],
      ['Buy new goggles', 'Costs 15 credits', ['The new pair fits. {A} looks like a very fast insect.', { c: -15, sm: 6 }]],
      ['Tell a story about your own goggles', 'Free laugh', ['You once swam a 1500 with goggles round your mouth. Everyone feels better.', { m: 2 }]]],
    ['laneline', {}, '{A}', 'Lane line versus arm', '{B} and I both swim fly in lane 3. I now have lane-line rash from wrist to elbow and a grudge.',
      ['Split the fly swimmers up', 'Calm lanes', ['Peace returns. The lane line misses the attention.', { sm: 5, bm: 3 }]],
      ['Teach them to share', 'Better timing if it works', 0.6, ['They learn to breathe away and pass right. It is almost ballet.', { tech: 0.8, sm: 3, bm: 3 }], ['There is another collision. A kickboard is thrown.', { sm: -4, bm: -4 }]]],
    ['fiveam', {}, 'Pool manager', 'The 5 a.m. slot', 'The badminton club gave up their 5 a.m. booking. Fifty meters, all yours, very dark.',
      ['Take it', 'Fitter, sleepier, grumpier', ['Everybody comes. Nobody speaks until 6.15.', { sx: 10, x: 12, f: 6, m: -3, endur: 0.8 }]],
      ['Let them sleep', 'Happier, fresher', ['You are briefly the most popular coach in the world.', { m: 4, f: -3 }]],
      ['Take it, with pancakes', 'Costs 30 credits', ['Pancakes on deck is against nine rules. Worth it.', { c: -30, f: 4, m: 3, x: 12 }]]],
    ['parent', { t: [1, 2] }, 'A parent', 'A few thoughts on your sets', 'I timed every length from the balcony and made a spreadsheet. {A} should clearly swim more 200 fly. I have charts.',
      ['Read the spreadsheet', 'Takes an evening, might help', 0.5, ['Hidden on tab 9 is a really good point about {A}\'s turns.', { tech: 1, x: 8 }], ['It is 40 tabs of nothing. You now know a lot about fonts.', { x: 3 }]],
      ['Offer a job as a timer', 'Meets run better', ['Best timer you ever had. Hundredths matter to this one.', { r: 0.5, c: 15 }]],
      ['Parents stay off the deck', 'Firm but fair', ['Calm on deck. A little frost in the parking lot.', { m: 2, r: -0.3 }]]],
    ['scoreboard', {}, 'Meet director', 'The scoreboard has a view', 'Our scoreboard shows every time as 88:88.88. We need hand timers, or we could rent one.',
      ['Volunteer your swimmers as timers', 'Kind, a bit tiring', ['Three stopwatches a lane, like the old days. The hosts are grateful.', { r: 0.8, f: 2 }]],
      ['Chip in for the rental', 'Costs 40 credits', ['Bright, correct and visible from space.', { c: -40, r: 1, m: 2 }]],
      ['Claim the 88:88 as a record', 'Slowest ever', ['The certificate goes on the clubhouse wall.', { m: 3 }]]],
    ['suit', { t: [2, 5] }, '{A}', 'I left my tech suit at home', 'It is on my bed. I can see it in my mind. It is dry and smug.',
      ['Lend the spare', 'It almost fits', ['Twenty-five minutes and two helpers to get it on. Fast suit, purple swimmer.', { sm: 4, sf: 2 }]],
      ['Send someone to fetch it', 'Costs 20 credits in petrol', ['It arrives with four minutes to spare. {A} hugs a towel in relief.', { c: -20, sm: 7 }]],
      ['Suits do not swim, swimmers do', 'Could inspire, could not', 0.5, ['{A} races in a training suit and grins for a week.', { sm: 8, sx: 15 }], ['The training suit fills up like a parachute.', { sm: -6 }]]],
    ['caps', { t: [1, 2], w: [6, 8] }, 'The whole team', 'Cap decorating night', 'It is championship tradition. We need permanent markers, a table nobody loves, and you to look away.',
      ['Host it with pizza', 'Costs 25 credits', ['Sharks, flames and one very detailed potato. Team spirit is sky high.', { c: -25, m: 7 }]],
      ['Yes, one hour, then bed', 'Free, fresh legs', ['Finished by nine. The markers have not come off the table.', { m: 4, t: 3 }]]],
    ['shave', { t: [3, 5], w: [6, 8] }, 'Team captains', 'Shave-down tonight', 'Legs, arms, the usual. The hotel has asked us not to block the drains like last year.',
      ['Book the pool showers', 'Costs 30 credits, no drama', ['Everyone feels like a dolphin at warm-up tomorrow.', { c: -30, t: 7, m: 4 }]],
      ['Bring a bucket and sweep up', 'Free, a bit risky', 0.7, ['Smooth swimmers, clean drains. A miracle.', { t: 5, m: 4 }], ['The drain did not make it. The bill did.', { c: -35, t: 5 }]],
      ['Skip it, save the energy', 'No fuss', ['They nod politely, then do it anyway.', { m: -2, t: 3 }]]],
    ['taper', { w: [6, 8] }, '{A}', 'I feel terrible', 'We are resting but my arms feel like bread. Also I cried at a cereal advert and {B} is breathing too loudly.',
      ['Explain taper crankiness', 'Trust the plan', ['It is normal. It passes. {A} apologizes to the cereal.', { sm: 6, t: 3 }]],
      ['A few fast 25s to wake up', 'Sharp, a little work', ['The third one feels like flying.', { sm: 4, speed: 0.6, sf: 2 }]],
      ['Give them a big set to calm down', 'Tiring', ['They are calm now. Also tired, which was the opposite of the idea.', { sm: 2, sf: 12, t: -4 }]]],
    ['chlorine', {}, '{A}', 'My hair has gone green', 'It is not subtle. {B} called me a mermaid and then a houseplant.',
      ['Fund proper swim shampoo', 'Costs 15 credits', ['Order restored. The showers smell of oranges.', { c: -15, m: 3 }]],
      ['Declare green the team color', 'Free solidarity', ['By Friday three more are green on purpose.', { m: 4, r: -0.2 }]]],
    ['fever', {}, '{A}', 'Sniffles before the meet', 'I feel mostly fine. My nose is running faster than my 50.',
      ['Stay home and rest', 'Lighter week', ['Soup and films. Back in three days, bored and fresh.', { sf: -14, sm: 1 }]],
      ['Train if you feel up to it', 'Maybe fine, maybe a lost week', 0.55, ['It was just pollen.', { sx: 12 }], ['It was not just pollen.', { si: 1, sf: 10, sm: -3 }]]],
    ['burger', {}, 'Local diner', 'Free food for the team', 'We have seen how your swimmers eat. We would like to sponsor one dinner before we think better of it.',
      ['Dinner on them', 'Happy, full', ['They run out of pasta, then bread, then chairs.', { m: 6, f: -2 }]],
      ['Ask for a sponsor banner instead', 'Money', ['A giant pancake now hangs over lane 1.', { c: 60 }]]],
    ['relay', {}, '{A}', 'I want to anchor', 'I have dreamed about it. {B} anchors now and always looks calm. I would not look calm, but I would look fast.',
      ['Hold a swim-off', 'Fair and exciting', ['The whole team lines the pool. Both swim out of their skin.', { sx: 18, sm: 4, bm: 2, sf: 5 }]],
      ['Explain why {B} anchors', 'Honest', 0.6, ['{A} listens, nods, and asks for the leadoff leg.', { sm: 2, bm: 4 }], ['{A} says fine in a way that is not fine.', { sm: -6, bm: 3 }]]],
    ['exchange', {}, 'Relay captain', 'We nearly left early', 'Our takeover was so close the official stared at us for a full minute.',
      ['Drill relay starts', 'Sharper, safer', ['Arms swinging, toes on the edge, nobody early.', { tech: 1, x: 8, f: 3 }]],
      ['Tell them to stay bold', 'Good for the mood', ['They are thrilled. The official is not.', { m: 3, r: -0.3 }]]],
    ['paceclock', {}, 'Assistant coach', 'The pace clock died', 'It stopped at 14 past. Three swimmers have been on the same rest interval since Tuesday.',
      ['Buy a new one', 'Costs 35 credits', ['Four colorful hands. It is beautiful. Practice is on time.', { c: -35, x: 15, m: 2 }]],
      ['Shout the seconds yourself', 'Free, hard on the voice', ['You lose your voice by Thursday. Some call it a peaceful week.', { x: 6, m: 1 }]]],
    ['kickboard', {}, 'Pool manager', 'Kickboard tower', 'Somebody stacked 41 kickboards on the diving tower. It is impressive. It is also over the baby class.',
      ['Everyone puts them back', 'Clean slate', ['Done in four minutes. There is a photo, which you frame.', { m: 2, r: 0.2 }]],
      ['Make it a kick set', 'Tough and fitting', ['Forty-one lengths of kick. The tower is not rebuilt.', { endur: 0.8, f: 5, m: -1, x: 8 }]]],
    ['sponsor', {}, 'Goggle company', 'Would you wear our goggles?', 'They are bright orange, slightly wrong and we would pay you.',
      ['Take the deal', 'Good money, some grumbling', ['Everyone looks like a surprised fish. The money is real.', { c: 90, m: -3 }]],
      ['Politely decline', 'Keep the team happy', ['The team votes you coach of the week. You are the only candidate.', { m: 3 }]]],
    ['streamer', { t: [2, 5] }, '{A}', 'My underwater video went viral', 'I did 25 meters underwater with a jam sandwich. It has two million views.',
      ['Film a proper team video', 'Fame', ['The team page gains thousands of fans and one jam company.', { r: 1.2, c: 25, f: 2 }]],
      ['Back to work, superstar', 'Focus', ['{A} grins and gets back in. The sandwich is retired.', { sx: 15, sm: -1 }]]],
    ['lostbus', {}, 'Bus driver', 'I think this is the wrong pool', 'It is a car wash. Warm-up starts in 20 minutes and it is 15 away.',
      ['Stretch on the bus', 'Make the best of it', 0.65, ['Dynamic warm-up in the aisle. You arrive warm, late and laughing.', { m: 4 }], ['Someone gets bus sick in a swim cap.', { m: -3, f: 3 }]],
      ['Pay for taxis', 'Costs 35 credits, calm arrival', ['Four taxis, twelve swimmers, one mascot head.', { c: -35, m: 2, f: -2 }]]],
    ['exam', { t: [1, 4] }, '{A}', 'Exams this week', 'Three exams, two essays, and I dreamed that the history paper was in butterfly.',
      ['Take two days off', 'Fresh mind', ['{A} passes everything and comes back smiling.', { sm: 7, sf: -8 }]],
      ['Study group on deck', 'Everybody helps', ['Flash cards in plastic bags between sets. It somehow works.', { m: 3, x: 6 }]]],
    ['showers', {}, 'The whole team', 'Cold showers again', 'Day four. We have made a chart of who screams highest.',
      ['Fix the boiler', 'Costs 45 credits', ['Hot water. Someone kisses the pipe.', { c: -45, m: 7 }]],
      ['Call it an ice bath', 'Free, technically recovery', 0.6, ['They believe you. Their legs do feel better.', { f: -6, m: -1 }], ['Nobody believes you.', { m: -4, f: -3 }]]],
    ['nemesis', {}, '{A}', 'They stared at me in the ready room', 'The favorite sat opposite and did not blink for ten minutes. I ate a whole orange, peel and all.',
      ['Teach the headphone trick', 'Calm nerves', ['Music on, eyes closed. {A} hums all the way to the blocks.', { sm: 6 }]],
      ['Stare back', 'All or nothing', 0.5, ['The favorite blinked first. Nobody will forget it.', { sm: 10, sx: 10 }], ['It turned into a friendly chat. The psych-out has failed.', { sm: 1 }]]],
    ['masters', {}, 'Masters team', 'Race us', 'We are all over 60 and we challenge your team to a 10x50. Loser brings cake.',
      ['Accept', 'Fun, some effort', 0.5, ['You win by a hair. They bring cake anyway.', { m: 6, f: 3 }], ['An 81-year-old anchors them home. You bake.', { m: 4, f: 3, x: 15 }]],
      ['Ask for coaching tips instead', 'Wise heads', ['One of them fixes {A}\'s breaststroke timing in ten minutes.', { breast: 1.2, x: 10 }]]],
    ['bellyflop', {}, 'Town council', 'Charity belly flop', 'We are raising money for swim lessons. Would the coach open the show?',
      ['Do it', 'It will sting', ['The sound echoes for a full second. The town adores you.', { r: 1.5, m: 5 }]],
      ['Send the team to teach lessons', 'Good cause, a bit tiring', ['Thirty new kids can float. {A} cries a little.', { r: 1.2, f: 3, sm: 5 }]],
      ['Donate quietly', 'Costs 30 credits', ['A warm letter arrives.', { c: -30, r: 1 }]]],
    ['backwall', {}, '{A}', 'I counted wrong', 'Five strokes from the flags. I took six. My head found the wall and the wall won.',
      ['Flag-count drills', 'Better finishes', ['{A} hits it perfectly nineteen times out of twenty. We do not discuss the other one.', { back: 0.8, tech: 0.6, sf: 3 }]],
      ['Pad the wall with a kickboard', 'Free and cuddly', ['Confidence is back. So is the headache, but less.', { sm: 5 }]]],
    ['breastkick', {}, 'Stroke judge', 'A word about that kick', 'I let it go today, but {A}\'s breaststroke kick is starting to look a lot like a dolphin.',
      ['Rebuild the kick', 'Slow, worth it', ['A week of kick on the back. It is now legal and quicker.', { breast: 1.5, sf: 5, sm: -2 }]],
      ['Thank the judge and carry on', 'No fuss', ['The judge appreciates good manners.', { r: 0.4 }]]],
    ['flyset', {}, 'Assistant coach', '10 x 200 fly?', 'The team wrote it on the board as a joke. I think we should do it.',
      ['Do it', 'Legendary and exhausting', ['Every one of them finishes. There will be T-shirts.', { fly: 1, endur: 0.8, f: 12, m: 2, x: 15 }]],
      ['Do 10 x 25 fly instead', 'Good form, gentle', ['Crisp, tall and over in time for breakfast.', { fly: 0.6, f: 2, m: 2 }]],
      ['Rub it out', 'Mercy', ['A cheer goes up that can be heard in the parking lot.', { m: 4 }]]],
    ['mascot', {}, 'Fan club', 'We found the mascot', 'It was in a cupboard, damp. The smell has a personality. May we use it on Saturday?',
      ['Wash it first', 'Costs 20 credits', ['It shrank a bit. It is adorable now.', { c: -20, m: 5, r: 0.4 }]],
      ['As it is', 'Bold', 0.5, ['The rival team gives it plenty of room. So does everyone.', { m: 5 }], ['The first two rows leave. It is a quiet meet.', { m: 1, r: -0.5 }]]],
    ['reporter', {}, 'Local paper', 'A quick interview', 'Our readers want to know the secret of your team. Also, is it true that swimmers wee in the pool?',
      ['Praise the swimmers', 'Team first', ['A lovely half page. {A} buys nine copies.', { m: 4, r: 0.6 }]],
      ['Promise a title', 'Big talk', 0.45, ['The town buys in. Tickets sell out.', { r: 2, c: 30 }], ['The rival coach has pinned it to a wall.', { r: -1, m: 1 }]],
      ['No comment on the second question', 'Classy', ['It is the headline anyway.', { r: 0.4, m: 2 }]]],
    ['lanefour', {}, '{A} and {B}', 'We both want lane 4', 'It is the best lane. It has the good flags and fewer waves. We have not spoken since breakfast.',
      ['Swap every week', 'Fair', ['A rota goes up. Peace, laminated.', { sm: 4, bm: 4 }]],
      ['Race for it', 'Loud', ['The race is so good that nobody remembers who won.', { sx: 14, sf: 4, bm: 2 }]],
      ['You both get lane 8', 'Builds character', ['United at last, against you.', { sm: -2, bm: -2, tech: 0.8 }]]],
    ['scientist', { t: [3, 5] }, 'Sports lab', 'Free testing day', 'We would like to film your swimmers with 14 cameras and tell them their hips are low.',
      ['Go', 'Better technique, a long day', ['Hips are up. Everyone says "drag coefficient" now.', { tech: 1.5, f: 4, x: 15 }]],
      ['Send just {A}', 'Focused', ['{A} comes back with a folder and a new pull.', { free: 1, sf: 3 }]],
      ['Not this week', 'Rest instead', ['The hips stay where they are. So do the swimmers, in bed.', { f: -4 }]]],
    ['altitude', { t: [4, 5], w: [1, 5] }, 'Federation', 'Mountain camp', 'One week at 2,000 meters. Thin air, thick soup.',
      ['Everybody goes', 'Costs 120 credits, fitter and tired', ['They come back with big lungs and beards, including some who left without one.', { c: -120, endur: 1.2, f: 8, x: 25, m: 3 }]],
      ['Stay at sea level', 'Free', ['More oxygen, less soup.', { m: 1 }]]],
    ['towel', {}, 'Team manager', 'The towel situation', 'We left with 14 towels and came home with 9, plus a sock from the other team.',
      ['Buy a stack', 'Costs 20 credits', ['Dry swimmers are happy swimmers.', { c: -20, m: 4 }]],
      ['Trade the sock', 'Diplomacy', 0.5, ['Hostage exchange at dawn. All towels returned.', { m: 4, r: 0.3 }], ['They deny everything. It was a nice sock.', { m: 1 }]]],
    ['dive', {}, '{A}', 'Belly first', 'My start today sounded like a dropped lasagne. Can we fix it before anyone else hears?',
      ['Stay late together', 'Better starts', ['By the end it sounds like a knife going into water.', { tech: 1.4, sf: 3 }]],
      ['It is a power start', 'Confidence', ['{A} walks a little taller. The sound does not improve.', { sm: 6 }]]],
    ['distance', {}, 'The distance group', 'The sprinters are resting again', 'We did 6 kilometers. They did four 25s and lay down. One of them had a pillow.',
      ['Sprinters do a distance day', 'Funny and fair', ['The word "kilometer" makes a sprinter faint.', { endur: 0.8, f: 4, m: 2 }]],
      ['Distance group gets a rest day', 'Fresh', ['They do not know what to do with it, so they go for a run.', { f: -3, m: 3 }]],
      ['Explain energy systems', 'Educational', ['You draw a diagram. The pillow stays.', { x: 12 }]]],
    ['oldcoach', {}, 'Your first coach', 'A letter', 'I watched your last meet. Your turns are lovely. Your clipboard is upside down.',
      ['Ask for advice', 'Learn something', ['Eight pages, all of it useful, one page about soup.', { x: 30 }]],
      ['Invite them to speak', 'Costs 15 credits in tea', ['The team hears about cotton suits and no goggles. They train like demons.', { c: -15, m: 6, x: 10 }]]],
    ['hotel', { t: [2, 5] }, 'Hotel desk', 'Noise on floor 3', 'Your swimmers are racing luggage trolleys. One of them has excellent form.',
      ['Lights out at nine', 'Sleep', ['Silence. Then giggling. Then silence.', { f: -4, m: -1 }]],
      ['Cards in the lobby instead', 'Good spirits', ['A tournament begins. {A} cheats beautifully.', { m: 4 }]]],
    ['openwater', { w: [1, 5] }, 'Lake festival', 'Open water swim', 'Three kilometers, 17 degrees, one swan. We have space for your team.',
      ['Sign up', 'Endurance, tiring', 0.75, ['The swan finishes fourth. Your team loved it.', { endur: 1.2, f: 7, m: 4 }], ['The swan was in a mood. Everybody sprinted.', { speed: 1, f: 8, m: 1 }]],
      ['Watch from the shore', 'Rest day', ['Ice cream, shade, a swan with a medal.', { m: 3, f: -3 }]]],
    ['falsestart', {}, '{A}', 'I keep twitching', 'Every time I hear "take your marks" my left foot goes on holiday without me.',
      ['Practice holding still', 'Steadier starts', ['You say "marks" at random all week, including at lunch. Cured.', { tech: 1.2, sm: 1 }]],
      ['Work on being quick instead', 'Speed', ['Quick, and still slightly twitchy.', { speed: 1, sf: 2 }]]],
    ['bake', { t: [1, 3] }, 'Parents group', 'Bake sale', 'We can raise money or feed the team. We cannot do both. We have seen them eat.',
      ['Sell the cakes', 'Money', ['Sold out by ten. A lemon cake went for a scandalous sum.', { c: 70 }]],
      ['Feed the team', 'Morale', ['Eleven cakes, nine minutes.', { m: 7, f: -2 }]]],
    ['cramp', {}, '{A}', 'Cramp in the kick set', 'My calf folded itself in half. I was brave until I was not.',
      ['Stretch and hydrate plan', 'Sensible', ['A bigger water bottle now goes everywhere, like a pet.', { sf: -8, sm: 2 }]],
      ['Buy a foam roller for the team', 'Costs 25 credits', ['The noises are terrible. The legs are great.', { c: -25, f: -6 }]]],
    ['backstart', {}, '{A}', 'I slipped on the backstroke start', 'My feet left. I did not. I just sort of sat down in the water.',
      ['Practice with the wedge', 'Better backstroke', ['Up, over and in through one hole. Mostly.', { back: 1.2, sf: 3 }]],
      ['Laugh it off together', 'Free', ['The slow-motion replay is now the team greeting.', { m: 3, sm: 3 }]]]
  ];
  C.situationCount = Q.length;
  C._situations = Q; // for tests
  function outcomes(ch) { return typeof ch[2] === 'number' ? [ch[3], ch[4]] : [ch[2]]; }
  const choiceCost = ch => Math.max(0, ...(typeof ch[2] === 'number' ? [0] : [-(ch[2][1].c || 0)]));
  function addInbox(S, r, key) {
    const tier = S.team.tier, all = Q.filter(q => { const o = q[1]; return (!o.t || (tier >= o.t[0] && tier <= o.t[1])) && (!o.w || (S.week >= o.w[0] && S.week <= o.w[1])); });
    const pool = all.filter(q => !S.seen.includes(q[0])), q = Q.find(x => x[0] === key) || r.pick(pool.length ? pool : all);
    const [a, b] = shuffle(r, healthy(S)), put = s => s.replace(/\{A\}/g, a.first).replace(/\{B\}/g, b.first);
    S.seen = S.seen.filter(x => x !== q[0]).concat(q[0]).slice(-24);
    S.inbox.push({ id: 'm' + (S.nextId++), key: q[0], week: S.week, from: put(q[2]), title: q[3], text: put(q[4]), ids: [a.id, b.id], nameA: a.first, nameB: b.first, done: false,
      choices: q.slice(5).map(ch => ({ label: put(ch[0]), hint: ch[1], ...(choiceCost(ch) ? { cost: choiceCost(ch) } : {}) })) });
  }
  function applyFx(S, fx, a, b) {
    const c1 = x => r2(clamp(x, 0, 100));
    for (const s of S.roster) { if (fx.m) s.morale = c1(s.morale + fx.m); if (fx.f) s.fatigue = c1(s.fatigue + fx.f); if (fx.t) s.taper = c1(s.taper + fx.t); }
    if (fx.c) S.credits = Math.max(0, S.credits + fx.c);
    if (fx.r) S.coach.rep = c1(S.coach.rep + fx.r);
    if (fx.x) addXp(S, fx.x);
    if (a) {
      if (fx.sm) a.morale = c1(a.morale + fx.sm); if (fx.sf) a.fatigue = c1(a.fatigue + fx.sf); if (fx.sx) a.xp += fx.sx;
      if (fx.si && healthy(S).filter(s => s.sex === a.sex).length > 5) a.injured = Math.max(a.injured, fx.si);
      for (const k in C.STATS) if (fx[k]) a[k] = r2(clamp(Math.min(a[k] + fx[k], Math.max(a[k], a.pot)), 0, 99));
    }
    if (b && fx.bm) b.morale = c1(b.morale + fx.bm);
  }
  C.answer = function (S, id, i) {
    const it = S.inbox.find(x => x.id === id);
    if (!it || it.done) return { ok: false, text: 'That message is already dealt with.' };
    if (S.phase === 'meet') return { ok: false, text: 'Finish the meet first.' };
    const q = Q.find(x => x[0] === it.key), ch = q && q[5 + i];
    if (!ch) return { ok: false, text: 'Pick one of the choices.' };
    if (choiceCost(ch) > S.credits) return { ok: false, text: 'Not enough credits for that.' };
    const r = rnd(S), a = S.roster.find(s => s.id === it.ids[0]), b = S.roster.find(s => s.id === it.ids[1]);
    const o = outcomes(ch), out = o.length > 1 && r() >= ch[2] ? o[1] : o[0];
    applyFx(S, out[1], a, b);
    it.done = true; it.choice = i;
    it.reply = out[0].replace(/\{A\}/g, it.nameA).replace(/\{B\}/g, it.nameB);
    return { ok: true, text: it.reply };
  };

  // ---------- schedule ----------
  // Order of events: medley relays open, free relays close, and events that hurt in the same way are kept apart
  const MEET_ORDER = '1500free 800free 200free 100back 100breast 200fly 50free 400im 50back 100free 50breast 200back 100fly 200breast 400free 50fly 200im'.split(' ');
  const CHAMP_ORDER = '1500free 50breast 200back 100fly 200free X4x100medley 100breast 400im 50back 50free 200fly 4x200free 800free 100back 200breast 50fly 100free X4x100free 200im 400free'.split(' ');
  const champsOrder = () => ['4x100medley', ...CHAMP_ORDER, '4x100free'].flatMap(x => x[0] === 'X' ? [x] : ['F' + x, 'M' + x]).filter(id => LC.EVENTS[id]);
  function orderEvents(ids) {
    const at = id => MEET_ORDER.indexOf(id.slice(1)), side = sex => ids.filter(id => LC.EVENTS[id].sex === sex && !LC.EVENTS[id].relay).sort((a, b) => at(a) - at(b));
    const rel = k => ids.filter(id => LC.EVENTS[id].relay && LC.EVENTS[id].stroke === k), W = side('F'), M = side('M'), out = [];
    const first = W.length >= M.length ? [W, M] : [M, W];
    for (let i = 0; i < first[0].length; i++) { out.push(first[0][i]); if (first[1][i]) out.push(first[1][i]); }
    return [...rel('medley'), ...out, ...rel('free')];
  }
  C._orderEvents = orderEvents; // for tests
  C.champsName = S => ['', 'County Championships', 'Regional Championships', 'Collegiate Cup', 'Grand Collegiate Championships', S.season % 4 === 0 ? 'The Games' : S.season % 2 ? 'World Championships' : 'Continental Championships'][S.team.tier];
  function pickEvents(r, used, first) {
    const n = r.int(6, 8), two = n === 8 && !first, out = []; // the longest meets have a relay at both ends
    let sex = r() < 0.5 ? 'F' : 'M';
    while (out.length < n - (two ? 2 : 1)) {
      const pool = INDIV.filter(e => e.sex === sex && !out.includes(e.id) && !(first && e.dist > 200) && !(e.dist >= 800 && out.some(x => LC.EVENTS[x].dist >= 400)));
      const all = out.map(x => LC.EVENTS[x].stroke), own = out.filter(x => LC.EVENTS[x].sex === sex).map(x => LC.EVENTS[x].stroke);
      const w = pool.map(e => ({ 50: 3, 100: 3, 200: 2, 400: 1.1, 800: 0.35, 1500: 0.3 })[e.dist] / (1 + 2 * (used[e.id] || 0)) / (1 + all.filter(x => x === e.stroke).length) / (own.includes(e.stroke) ? 25 : 1)); // spread the strokes so everyone gets a turn
      let x = r() * sum(w), i = 0; while (i < w.length - 1 && (x -= w[i]) > 0) i++;
      out.push(pool[i].id); used[pool[i].id] = (used[pool[i].id] || 0) + 1; sex = sex === 'F' ? 'M' : 'F';
    }
    const relay = kind => {
      const rel = LC.EVENT_LIST.filter(e => e.relay && !(first && e.legDist > 100) && (!kind || e.stroke === kind)).map(e => e.id).sort((a, b) => (used[a] || 0) - (used[b] || 0));
      const id = r.pick(rel.filter(x => (used[x] || 0) === (used[rel[0]] || 0))); used[id] = (used[id] || 0) + 1; out.push(id);
    };
    if (two) { relay('medley'); relay('free'); } else relay();
    return orderEvents(out);
  }
  function newLeague(S, r) {
    const tier = S.team.tier, list = shuffle(r, TEAMS[tier].filter(t => t.short !== S.team.short)).slice(0, 9);
    const off = [-5, -3.5, -2, -1, 0, 1, 2, 3.5, 5];
    S.league = list.map((t, i) => ({ name: t.name, short: t.short, c1: t.c1, c2: t.c2, seed: Math.floor(r() * 4294967296), strength: r2(TIER_R[tier] + DIFF[S.difficulty] + off[i] * SPREAD[tier]) }));
  }
  function startSeason(S, r) {
    const tier = S.team.tier;
    for (const t of S.league) t.strength = r2(clamp(t.strength + r.norm() * 0.8 * SPREAD[tier] - (t.heat || 0), TIER_R[tier] + DIFF[S.difficulty] - 6 * SPREAD[tier], TIER_R[tier] + DIFF[S.difficulty] + 7 * SPREAD[tier]));
    // The better you do, the harder they work: the strongest teams react most
    S.league.slice().sort((a, b) => b.strength - a.strength).forEach((t, i) => { t.heat = r2(HEAT.up * S.heat * SPREAD[tier] * (i < 3 ? 1.2 : 0.8)); t.strength = r2(t.strength + t.heat); });
    const order = S.league.slice().sort((a, b) => a.strength - b.strength), used = {}, first = S.season === 1;
    const four = shuffle(r, [order[1 + r.int(0, 2)], order[4], order[6], order[r.int(7, 8)]]);
    if (first) four.splice(0, 4, order[4], order[2], order[6], order[7]); // the first dual is an even match
    const names = shuffle(r, QUADS), pub = t => ({ name: t.name, short: t.short, c1: t.c1, c2: t.c2, strength: t.strength });
    S.schedule = ['dual', 'dual', 'quad', 'dual', 'quad', 'dual'].map((kind, i) => {
      const rivals = kind === 'dual' ? [four.shift()] : shuffle(r, S.league).slice(0, 3);
      return { id: `s${S.season}w${i + 1}`, week: i + 1, name: kind === 'dual' ? `Dual v ${rivals[0].name}` : names.pop(), kind, place: r.pick(VENUES[tier]), rivals: rivals.map(pub), events: pickEvents(r, used, first && i === 0), done: false, result: null };
    });
    const top = shuffle(r, order.slice(0, 8)).slice(0, 6).concat(order[8]).map(pub);
    S.schedule.push({ id: `s${S.season}w8`, week: 8, name: C.champsName(S), kind: 'champs', place: r.pick(VENUES[tier]), rivals: top, events: champsOrder(), done: false, result: null });
    const mine = avg(S.roster.map(rate)) - 2.5, better = top.filter(t => t.strength > mine).length, place = clamp(better + 1, 2, 6);
    S.goal = { place, credits: 60 + 40 * tier, text: `Finish in the top ${place} at the ${C.champsName(S)}` };
    Object.assign(S, { week: 1, trained: false, phase: 'week', meetRun: null, record: { w: 0, l: 0 }, seasonPbs: 0, champ: null, offers: null, weekPlan: { focus: 'technique', effort: 2 } });
    S.proj.s = {}; markLast(S);
    for (const s of S.roster) Object.assign(s, { r0: r2(rate(s)), points: 0, wins: 0, pbs: 0, rested: false });
    makeProspects(S, r, { alum: S.season > 1 && !S.coach.history.some(h => h.team === S.team.name) }); S.inbox = S.inbox.filter(x => !x.done && x.keep);
    addInbox(S, r);
    for (const id in S.rivalries) if (S.season - S.rivalries[id].s > 1 || S.rivalries[id].w + S.rivalries[id].l < 2) delete S.rivalries[id];
  }
  function oldRecords(S, r) { // what the team had done before you came
    S.teamRecords = {};
    for (const e of LC.EVENT_LIST) S.teamRecords[e.id] = { time: r2(LC.ratingToTime(Math.min(97, TIER_R[S.team.tier] + 5 + r() * 5) - (e.relay ? 4 : 0), e.wr)), name: e.relay ? S.team.name : `${r.pick(FIRST[e.sex])} ${r.pick(LAST)}`, season: 0 };
  }
  C.newCareer = function ({ coach, seed, teamIndex, difficulty } = {}) {
    const t = C.starterTeams[clamp(teamIndex | 0, 0, 2)];
    const S = { v: 1, coach: { name: String(coach || '').trim().slice(0, 24) || 'Coach', xp: 0, level: 1, rep: 8, trophies: [], history: [] },
      team: { name: t.name, short: t.short, c1: t.c1, c2: t.c2, tier: 1, prestige: 20 }, credits: { easy: 300, normal: 200, hard: 120 }[difficulty] || 200,
      roster: [], facilities: { pool: 1, gym: 1, recovery: 1, dorm: 1 }, season: 1, week: 1, schedule: [], weekPlan: { focus: 'technique', effort: 2 }, trained: false,
      prospects: [], inbox: [], teamRecords: {}, rng: (seed == null ? Date.now() ^ Math.floor(Math.random() * 1e9) : seed) >>> 0, settings: { sound: true, autoSlow: true, strictStarts: false },
      difficulty: DIFF[difficulty] == null ? 'normal' : difficulty, phase: 'week', meetRun: null, nextId: 1, seen: [], bestEver: {}, worldRecords: {}, meetRecords: {}, rivalries: {}, league: [], lastSeason: null, lastMeet: null, offers: null, ...FRESH() };
    const r = rnd(S); for (let i = 0; i < 3; i++) r();
    newRoster(S, r, TIER_R[1] - 2.3, 12);
    // each starter club has a flavour
    for (const s of S.roster) { const i = teamIndex | 0; if (i === 0) s.speed = r2(s.speed + 2.5); else if (i === 1) s.endur = r2(s.endur + 2.5); else s.tech = r2(s.tech + 6); setStar(s, 1); joined(S, s); s.club0 = true; }
    newLeague(S, r); for (const t of S.league) t.strength = r2(t.strength - 0.5); // a kind first season
    oldRecords(S, r); syncRecords(S, 0); startSeason(S, r);
    return S;
  };

  // ---------- end of season ----------
  C.endSeason = function (S) {
    if (S.phase === 'offers') return S.lastSeason;
    if (S.phase !== 'offseason') return null;
    const r = rnd(S), tier = S.team.tier, champ = S.champ || { place: 8, name: C.champsName(S), medals: 0 };
    const person = (s, text) => { const { score, ...f } = farewell(S, s, true); return { ...f, text }; };
    const improved = S.roster.map(s => ({ id: s.id, name: fullName(s), from: Math.round(s.r0 || rate(s)), to: Math.round(rate(s)), delta: Math.round((rate(s) - (s.r0 || rate(s))) * 10) / 10 })).filter(x => x.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5);
    const awards = [], by = f => S.roster.slice().sort((a, b) => f(b) - f(a))[0];
    const top = by(s => s.points || 0), pbs = by(s => s.pbs || 0), happy = by(s => s.morale);
    awards.push({ title: 'Swimmer of the season', name: fullName(top), text: `${Math.round(top.points || 0)} points and ${top.wins || 0} race wins` });
    if (improved[0]) awards.push({ title: 'Most improved', name: improved[0].name, text: `Overall ${improved[0].from} to ${improved[0].to}` });
    if (pbs.pbs) awards.push({ title: 'Best-time machine', name: fullName(pbs), text: `${pbs.pbs} best times` });
    awards.push({ title: r.pick(['Golden kickboard', 'Dry towel award', 'Loudest on deck', 'Last out of the shower']), name: fullName(happy), text: 'Voted by the team' });
    const graduated = [], retired = [], stay = [], gone = new Set(C.leaving(S).map(x => x.id));
    for (const s of S.roster) {
      if (gone.has(s.id)) { (tier === 5 ? retired : graduated).push(s); continue; }
      stay.push(s); s.age++; s.cw = (s.cw || 0) + (s.wins || 0); s.wins = 0;
      if (s.yr != null) { s.yr++; s.year = YEARS[s.yr]; }
      for (const k in C.STATS) { // a summer of growing, or of getting older
        if (tier === 5 && s.age >= 30) s[k] = r2(s[k] - 0.5 - r() * 0.5); else s[k] = r2(Math.min(99, s[k] + clamp(room(s, k) / 14, 0, 1) * (s.age < 18 ? 1 : 0.6) * r()));
      }
    }
    const GO = tier <= 2 ? ['off to college with a bag full of odd goggles', 'has aged out of the club and promises to visit', 'is moving on, and leaves you a lucky cap'] : ['graduated, and will miss the pool but not the alarm', 'graduated with honors in chlorine', 'graduated and is already asking about masters swimming'];
    const RE = ['retired to a warm lake', 'retired and has discovered sleeping in', 'retired, and now coaches the under-tens'];
    const left = graduated.concat(retired); S.hall = hallOf(S, left.map(s => farewell(S, s, true))); remember(S, graduated);
    const rows = [graduated.map((s, i) => person(s, GO[(S.season + i) % GO.length])), retired.map((s, i) => person(s, RE[(S.season + i) % RE.length]))];
    S.roster = stay; S.heat = r2(clamp(S.heat + (champ.place === 1 ? HEAT.win[S.difficulty] || 1 : champ.place === 2 ? HEAT.lose / 2 : HEAT.lose), 0, HEAT.max));
    const record = `${S.record.w}-${S.record.l}`;
    S.coach.history.push({ season: S.season, team: S.team.name, tier, record, champPlace: champ.place });
    const text = champ.place === 1 ? 'A title season. The trophy does not fit on the shelf, so you moved the shelf.' : champ.place <= 3 ? 'A podium season. People are starting to learn your name.' : champ.place <= 5 ? 'A solid season with room to drop time.' : 'A learning season. The kind you laugh about later.';
    S.lastSeason = { summary: { season: S.season, team: S.team.name, tier, record, champPlace: champ.place, champName: champ.name, medals: champ.medals, pbs: S.seasonPbs, credits: S.credits, goalMet: champ.place <= S.goal.place, goal: S.goal.text, rep: Math.round(S.coach.rep), text },
      graduated: rows[0], retired: rows[1], improved, awards };
    S.phase = 'offers'; S.inbox = []; S.offers = makeOffers(S, r);
    return S.lastSeason;
  };
  function makeOffers(S, r) {
    const tier = S.team.tier, out = [], champ = S.champ ? S.champ.place : 8;
    const add = (t, n) => { for (const x of shuffle(r, TEAMS[t].filter(q => q.short !== S.team.short && q.blurb)).slice(0, n)) if (out.length < 3)
      out.push({ team: { name: x.name, short: x.short, c1: x.c1, c2: x.c2, tier: t, prestige: 25 + r.int(0, 20) }, tier: t, blurb: x.blurb, credits: Math.round((60 + 70 * t + r.int(0, 60)) / 10) * 10 }); };
    if (tier < 5 && S.coach.rep >= REP_NEED[tier + 1] && champ <= 5) add(tier + 1, champ <= 2 ? 3 : 2);
    if (tier < 5 && tier > 1 && r() < 0.35) add(tier, 1);
    return out;
  }
  C.canRetire = S => S.season >= 5 && (S.phase === 'offseason' || S.phase === 'offers');
  C.retire = function (S) {
    if (!C.canRetire(S)) return { ok: false, career: null };
    if (S.phase === 'offseason') C.endSeason(S);
    const H = S.coach.history, gold = S.coach.trophies.filter(t => t.place === 1), games = H.filter(h => h.tier === 5 && h.season % 4 === 0), T = S.tally, n = f => sum(H.map(h => +String(h.record).split('-')[f] || 0));
    const top = gold.filter(t => t.tier === 5), won = x => top.some(t => t.name === x), level = Math.max(S.team.tier, ...H.map(h => h.tier));
    const title = won('The Games') && top.length >= 4 ? 'A legend on deck' : won('The Games') ? 'Coach of the Games champions' : won('World Championships') ? 'Coach of the world champions' : T.gm ? 'Maker of Games medalists' : T.wr ? 'World record coach' : top.length ? 'Champions of the continent' : level === 5 ? 'National coach'
      : gold.some(t => t.tier >= 3) ? 'College champion' : gold.length ? 'The coach with the trophy' : level >= 3 ? 'College coach' : 'A coach for life';
    const wins = n(0), losses = n(1), best = hallOf(S, S.roster.map(s => farewell(S, s, false)));
    S.career = { title, text: `${S.coach.name} coached ${H.length} seasons, beat ${wins} teams and went into the pool fully dressed ${gold.length === 1 ? 'once' : gold.length ? gold.length + ' times' : 'only by accident'}. The whistle is on its hook. The wet socks are for the next coach.`,
      seasons: H.length, wins, losses, titles: gold.length, games: games.length, gamesMedals: T.gm, records: T.wr, best: best.map(({ name, line }) => ({ name, line })) };
    S.phase = 'over'; S.offers = []; S.inbox = []; S.prospects = [];
    return { ok: true, career: S.career };
  };
  C.offers = function (S) { if (S.phase === 'offseason') C.endSeason(S); return S.phase === 'offers' ? S.offers : []; };
  C.takeOffer = function (S, i) {
    if (S.phase === 'offseason') C.endSeason(S);
    if (S.phase !== 'offers') return { ok: false, text: 'No offers right now.' };
    const o = i == null ? null : S.offers[i], r = rnd(S);
    if (i != null && !o) return { ok: false, text: 'That offer is gone.' };
    S.season++;
    let text;
    if (o) {
      const old = S.team.name, t = o.tier; S.season--; S.hall = hallOf(S, S.roster.map(s => farewell(S, s, false))); remember(S, S.roster); S.season++;
      if (t > S.team.tier) for (const k in S.meetRecords) if (k[0] !== String(t)) delete S.meetRecords[k]; // you never go back down
      S.heat = r2(S.heat * 0.4 + (t === 5 ? 0.8 : 0)); S.proj = { s: {}, l: {} }; S.team = { ...o.team }; S.credits += o.credits;
      const lv = [0, 1, 1, 2, 3, 3][t]; S.facilities = { pool: lv + (t === 2 ? 1 : 0), gym: lv, recovery: lv, dorm: Math.max(1, lv) }; S.prospects = [];
      newRoster(S, r, TIER_R[t] - 2.5 * SPREAD[t] + S.team.prestige / 60, 12); for (const s of S.roster) joined(S, s); newLeague(S, r); oldRecords(S, r); syncRecords(S, 0); S.rivalries = {};
      text = `Welcome to ${S.team.name}. ${old} send a card signed by everyone, slightly damp.`;
    } else {
      for (const s of S.roster) { s.fatigue = r.int(8, 18); s.taper = 0; s.work = 25; s.injured = 0; s.morale = r2((s.morale + 68) / 2); }
      S.prospects = []; const added = fillRoster(S, r, 12, TIER_R[S.team.tier] - 2.5 + S.team.prestige / 30 + (S.proj.l.academy || 0) * 0.8 * SPREAD[S.team.tier]); syncRecords(S, S.season);
      for (const s of S.roster) setStar(s, S.team.tier);
      const foe = S.league.slice().sort((a, b) => b.strength - a.strength)[0];
      text = added.length ? `Another season with ${S.team.name}. New faces: ${added.map(fullName).join(', ')}.` : `Another season with ${S.team.name}.`;
      if (S.champ && S.champ.place === 1) text += ` ${foe.name} ${['have hired two more coaches to catch you.', 'have your team photo on their dartboard.', 'now train at 4:30. You did this.'][S.season % 3]}`;
    }
    startSeason(S, r);
    return { ok: true, text };
  };

  C._rivalRoster = rivalRoster; // for tests

  const FRESH = () => ({ tally: { duals: [], wr: 0, tr: 0, gm: 0, clean: 0, loyal: 0 }, goalsDone: {}, proj: { s: {}, l: {} }, alumni: [], hall: [], heat: 0 });
  function upgradeSave(S) { // a save from the first release: work out what can still be told
    Object.assign(S, FRESH()); S.league = S.league || []; S.schedule = S.schedule || []; S.coach.history = S.coach.history || []; S.coach.trophies = S.coach.trophies || [];
    const H = S.coach.history, T = S.tally, tier = S.team.tier, gone = S.phase === 'offers', shorts = {}, season0 = gone ? S.season + 1 : S.season;
    for (const t in TEAMS) for (const x of TEAMS[t]) shorts[x.name] = x.short;
    const mine = new Set([S.team.short, ...H.map(h => shorts[h.team])]);
    T.wr = Object.values(S.worldRecords).filter(x => mine.has(x.team)).length; T.tr = Object.values(S.teamRecords).filter(x => x.season > 0).length;
    T.duals = [...new Set([...H.filter(h => parseInt(h.record, 10) > 2).map(h => h.tier), ...S.schedule.filter(m => m.kind === 'dual' && m.result && m.result.place === 1).map(() => tier)])];
    T.clean = H.filter(h => /^\d+-0$/.test(h.record)).length;
    T.gm = S.coach.trophies.filter(t => t.tier === 5 && t.season % 4 === 0).length;
    for (let i = H.length - 1; i >= 0 && H[i].team === S.team.name && H[i].champPlace === 1 && S.heat < 3; i--) S.heat++;
    let came = season0; for (let i = H.length - 1; i >= 0 && H[i].team === S.team.name; i--) came = H[i].season;
    for (const s of S.roster) { // how long they have been here is a fair guess
      s.since = Math.max(came, season0 - (tier <= 2 ? Math.max(0, s.age - 15) : tier <= 4 ? s.yr || 0 : Math.max(0, s.age - 21)));
      if (gone) s.since = Math.min(s.since, S.season); s.cw = gone ? s.wins || 0 : 0; if (gone) s.wins = 0; s.j0 = s.r0 || r2(rate(s)); s.club0 = came === 1 && tier === 1;
    }
    const F = new Set(FIRST.F), L = S.lastSeason;
    if (L) for (const p of (L.graduated || []).concat(L.retired || [])) if (!p.look) Object.assign(p, { look: { skin: hash(p.id, 'skin') % 6, hair: hash(p.id, 'hair') % 6, sex: F.has(String(p.name).split(' ')[0]) ? 'F' : 'M' }, seasons: 1, line: String(p.text || '').replace(/^./, c => c.toUpperCase()) });
    for (const m of S.schedule) if (!m.done && !(S.phase === 'meet' && m.week === S.week)) m.events = m.kind === 'champs' ? champsOrder() : orderEvents(m.events); // a meet under way keeps its order
    if (S.phase !== 'offers') markLast(S);
    for (const g of C.longGoals(S)) if (g.progress >= 1) S.goalsDone[g.id] = S.season; // done before anyone was counting
  }

  C.migrate = function (S) {
    if (!S || typeof S !== 'object' || !S.team || !S.roster) return null;
    const d = { v: 1, inbox: [], prospects: [], seen: [], bestEver: {}, worldRecords: {}, meetRecords: {}, teamRecords: {}, rivalries: {}, record: { w: 0, l: 0 }, seasonPbs: 0, credits: 0, difficulty: 'normal', phase: 'week', meetRun: null, lastSeason: null, lastMeet: null, offers: null, trained: false, weekPlan: { focus: 'technique', effort: 2 }, goal: { place: 5, credits: 100, text: 'Finish in the top 5 at the championship' } };
    for (const k in d) if (S[k] === undefined) S[k] = d[k];
    S.settings = { sound: true, autoSlow: true, strictStarts: false, ...S.settings };
    S.nextId = S.nextId || 100000;
    if (!S.tally) upgradeSave(S);
    if (S.phase === 'offers' && !S.offers) S.offers = [];
    if (S.phase === 'meet' && !S.meetRun) S.phase = 'week';
    for (const s of S.roster) { if (s.work == null) s.work = 25; if (!s.best) s.best = {}; if (s.xp == null) s.xp = 0; if (s.trust == null) s.trust = 55; }
    syncRecords(S, S.season);
    return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
