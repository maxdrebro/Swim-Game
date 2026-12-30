// LC.Field: made-up rivals for the test race, by level.
(function (g) {
  const LC = g.LC = g.LC || {};
  const NAMES = { M: ['Leo Varga', 'Mateo Kestrel', 'Jonah Pike', 'Dev Banerji', 'Anders Holt', 'Kofi Mensah', 'Rui Tanabe', 'Eli Marlowe', 'Marcus Fenn', 'Omar Haddix'], F: ['Naomi Kestrel', 'Ines Varga', 'Talia Holt', 'Ada Mensah', 'June Tanabe', 'Priya Marlowe', 'Clara Fenn', 'Rosa Haddix', 'Mei Pike', 'Lena Banerji'] };
  const TEAMS = [['Tadpoles', '#8d5bd1', '#ffd23f'], ['Barracudas', '#e8433f', '#ffffff'], ['Otters', '#8a5a2b', '#ffd23f'], ['Pikes', '#3fae5a', '#14213d'], ['Herons', '#1fa39a', '#ffffff'], ['Dolphins', '#ff8a3d', '#14213d'], ['Terns', '#f2fbff', '#e8433f']];
  LC.LEVELS = { easy: { name: 'Local meet', lo: 1.16, hi: 1.29 }, medium: { name: 'Sectionals', lo: 1.095, hi: 1.17 }, hard: { name: 'National final', lo: 1.057, hi: 1.105 } };
  // times are multiples of the world record
  LC.makeField = function (eventId, level, seed, who) { // who: a career swimmer to swim as
    const ev = LC.EVENTS[eventId], r = LC.rng(seed), L = LC.LEVELS[level], names = (NAMES[ev.sex] || NAMES.M.concat(NAMES.F)).slice(), teams = TEAMS.slice(), rivals = [];
    for (let i = 0; i < 7; i++) {
      const u = (i + 0.15 + r() * 0.7) / 7, c = teams.splice(r.int(0, teams.length - 1), 1)[0];
      rivals.push({ id: 'r' + i, name: names.splice(r.int(0, names.length - 1), 1)[0], team: c[0], c1: c[1], c2: c[2], skin: r.int(0, 5), hair: r.int(0, 5), sex: ev.sex, mine: false, player: false,
        target: ev.wr * (L.lo + (L.hi - L.lo) * u), tech: 60 + r.int(-15, 25), speed: 60 + r.int(-20, 20), endur: 60 + r.int(-20, 20), plan: r.pick(['fast', 'even', 'negative']), legs: null });
    }
    const me = { id: 'you', name: 'You', team: 'Your team', c1: '#ffd23f', c2: '#14213d', skin: 2, hair: 0, sex: ev.sex, mine: true, player: true, target: ev.wr * 1.08, tech: 60, speed: 60, endur: 60, plan: 'even', legs: null };
    if (who) Object.assign(me, { name: `${who.first} ${who.last}`, team: who.team.short, c1: who.team.c1, c2: who.team.c2, skin: who.skin, hair: who.hair, target: Math.round(LC.targetTime(who, ev.dist, ev.stroke) * 100) / 100, tech: who.tech, speed: who.speed, endur: who.endur });
    rivals.splice(level === 'hard' ? 3 : 2, 0, me);
    rivals.forEach((l, i) => { l.lane = LC.LANE_ORDER[i]; });
    return { event: eventId, seed, lanes: rivals.sort((a, b) => a.lane - b.lane) };
  };
})(typeof window !== 'undefined' ? window : globalThis);
