/* Shared rules. The website and the Google Apps Script both run this same code,
   so every device always agrees. If you change it, change it in Code.gs too. */

const CODE_VERSION = 14;     // the website warns you if Apps Script is still running older code

const CRITERIA = [
  ['Creativity', 20], ['Audience Impact', 10], ['Costume and Props', 20],
  ['Overall Performance', 40], ['Full Participation', 10]
];

function defaultSettings() {
  return {
    v: 7,
    groups: ['Red Team', 'Green Team', 'Blue Team', 'Purple Team'],
    tables: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4],   // which team sits at table 1, 2, 3... 0 = host family and guests
    seats: 10,
    families: ['Family 1', 'Family 2', 'Family 3', 'Family 4', 'Family 5', 'Family 6',
      'Family 7', 'Family 8', 'Family 9', 'Family 10'],   // the guest list's own family names are used first
    cutoff: '17:30',          // registering during this minute still counts for major prizes
    raffleAdultsOnly: true,   // kids and students are never on the wheel
    randomConsolation: true,  // consolation prizes come up in random order
    womenOnly: ['MAIN-14'],   // prizes only women can win: 14th, Jovanni Bag
    slideFolder: '',          // Google Drive folder for the photo slideshow
    theme: 'black',
    bgDim: 45,                // how dark the background picture is, in percent
    walkinsInRaffle: false,   // people added at the door join the raffle only if staff include them
    onePrize: true,           // a winner is removed from BOTH wheels
    places: [40, 30, 20, 10],
    perfPoints: 'score',      // added to the team total: 'score' = judges' average out of 100, 'place' = 40/30/20/10, 'none'
    scoresHidden: false,
    tiebreak: [],
    judges: ['Judge 1', 'Judge 2', 'Judge 3'],
    judgeKeys: [],            // private link code for each judge
    perfOrder: [0, 1, 2, 3],
    teamPrizes: ['₱2,500', '₱1,500', '₱1,000', '₱500'],
    performancePrize: '',
    consequences: ['Sing a Christmas carol', 'Dance for one full minute', 'Group budots',
      'Serve drinks to the Champion', 'Do a runway walk', 'Clean up the confetti'],
    delay: 0,
    photoDone: {},
    photoOrder: [],
    bingo: [],
    rounds: [
      { id: 'R1', name: 'Raffle 1', time: '5:25 PM' },
      { id: 'R2', name: 'Raffle 2: First Main Prize', time: '5:31 PM' },
      { id: 'R3', name: 'Raffle 3', time: '5:47 PM' },
      { id: 'R4', name: 'Raffle 4', time: '6:40 PM' },
      { id: 'R5', name: 'Raffle 5: Dinner', time: '7:00 PM' },
      { id: 'R6', name: 'Raffle 6', time: '8:00 PM' },
      { id: 'R7', name: 'Grand Raffle', time: '8:25 PM' }
    ],
    flow: [
      '16:30 | Registration | Give the team, table and family photo number. Bingo cards are already on the tables.',
      '17:00 | Opening Prayer | Ask everyone to stand.',
      '17:05 | Opening Remarks | Remind adults: register by 5:30 for the main prizes. Everyone, keep your bingo card.',
      '17:15 | Kids\' Game 1 | Call all kids to the front.',
      '17:25 | Raffle 1: 3 Consolation Prizes | Adults only. Last call to register for the main prizes!',
      '17:30 | Main Prize Cut-off | Announce that the main prize list is now closed.',
      '17:31 | Raffle 2: First Main Prize | 14th prize, Jovanni Bag. Women only.',
      '17:33 | Meet the 4 Teams | Introduce the teams and explain the games.',
      '17:37 | Adult Game 1 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '17:47 | Raffle 3: 2 Main Prizes | 13th and 12th prizes.',
      '17:50 | Adult Game 2 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '18:00 | Adult Game 3 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '18:10 | Kids\' Game 2 | Teams get into costume while the kids play.',
      '18:20 | Team Performances | 4 teams, 4 minutes each plus 1 minute to change over. Judges score on their phones.',
      '18:40 | Raffle 4: 3 Main Prizes | 11th, 10th and 9th prizes.',
      '18:45 | Dinner and Family Photos | Prayer before meals and whole-clan photo first. Then 10 families by photo number, 5 minutes each, from 6:50.',
      '19:00 | Raffle 5: 23 Consolation Prizes | During dinner, about one every 90 seconds. Family photos continue.',
      '19:35 | Kids\' Game 3 | During dinner. Last family photos and retakes on the side.',
      '19:45 | Ice Breaker | Show the halftime scores.',
      '19:50 | Adult Game 4 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '20:00 | Raffle 6: 4 Main Prizes | 8th, 7th, 6th and 5th prizes.',
      '20:05 | Adult Game 5 | Hide the scores after this game.',
      '20:15 | Adult Game 6 | Final game.',
      '20:25 | Grand Raffle: Top 4 Prizes | 4th, 3rd, 2nd and 1st prize. Scorer checks the totals.',
      '20:30 | Team Awarding | Game points plus performance points. 3rd Runner-Up up to Champion.',
      '20:37 | Best Performance Award | Announce the winning cheer or dance.',
      '20:40 | One-Shot Bingo | Fill the whole card. One winner.',
      '20:55 | Closing Remarks | Thank the hosts, sponsors and helpers.',
      '21:01 | Party Time | Cheers! Until 10:00 PM.',
      '22:00 | Good Night | Get home safely.'
    ]
  };
}

const MAIN_PRIZES = ['50kgs of Jasmine Rice', 'Simplus Air Fryer', 'Simplus Iron Steamer', 'Young Living Dew Drop Diffuser',
  'Young Living Dew Drop Diffuser', 'Young Living Dew Drop Diffuser', 'Young Living Dew Drop Diffuser', 'Orashare Wireless Karaoke',
  '25kgs of Jasmine Rice', 'Mikata 16" Stand Fan', 'Standard Oven Toaster', 'Asahi Electric Kettle', 'Belkin Wireless Charger', 'Jovanni Bag'];
const CONSOLATION_PRIZES = Array(5).fill('Grocery Gift').concat(Array(11).fill('5kgs of Jasmine Rice'), Array(2).fill('Orashare Powerbank'),
  Array(2).fill('Bath Towel'), ['Gap Stackable Mug Set', 'Ikea Svallet Work Lamp', 'In Between Vacuum Insulated Tumbler', 'Branch Jewelry Rack'],
  Array(2).fill('"Chiombon Through The Years" Limited Tshirt'));

function defaultPrizes() {
  const blank = { guestId: '', winner: '', at: 0 };
  const round = n => n === 14 ? 'R2' : n >= 12 ? 'R3' : n >= 9 ? 'R4' : n >= 5 ? 'R6' : 'R7';
  const main = MAIN_PRIZES.map((name, i) => Object.assign({ id: 'MAIN-' + (i + 1), type: 'major', no: i + 1, name, round: round(i + 1) }, blank));
  const cons = CONSOLATION_PRIZES.map((name, i) => Object.assign({ id: 'CONS-' + (i + 1), type: 'minor', no: i + 1, name, round: i < 3 ? 'R1' : 'R5' }, blank));
  return main.reverse().concat(cons);       // main prizes are drawn from 14th up to 1st
}

function defaultGames() {
  const out = [];
  for (let n = 1; n <= 6; n++) {
    out.push({ id: 'G' + n, name: 'Adult Game ' + n, mult: 1, pts: [null, null, null, null] });
  }
  return out;
}

function freshState() {
  return { guests: [], prizes: defaultPrizes(), games: defaultGames(), judging: {}, settings: defaultSettings() };
}

function cleanText(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/^[=+@\-]+/, '').slice(0, 120);
}

/* Reads Adult, Kid or Student from whatever was typed. Returns '' if it is none of these. */
function typeOf(v) {
  const t = String(v == null ? '' : v).trim();
  if (/^(stud|pupil|college|high ?school|elementary|school)/i.test(t)) return 'Student';
  if (/^(kids?$|k$|child|bata|teen|toddler|baby|infant|minor$)/i.test(t)) return 'Kid';
  if (/^(adults?$|a$|senior|parent|matanda)/i.test(t)) return 'Adult';
  return '';
}
function isFemale(v) { return /^(f|female|woman|babae|yes|y)$/i.test(String(v == null ? '' : v).trim()); }
function isKid(g) { return g.type === 'Kid' || g.type === 'Student'; }

/* Fill in anything missing, for example after an update. */
function tidySettings(old) {
  const keep = Object.assign({}, old);
  if (!(keep.v >= 6)) delete keep.bgDim;                    // the wallpaper needs a lighter shade
  if (!(keep.v >= 5)) ['groups', 'flow', 'rounds', 'families', 'tables'].forEach(k => delete keep[k]);   // first versions used placeholders
  return Object.assign(defaultSettings(), keep, { v: 7 });
}
/* Changes made in version 7: host family at Tables 1 and 2, and Game 6 no longer counts double. */
function upgrade7(s, old) {
  const v = old.v || 0;
  if (v >= 7) return false;
  if (v < 5 || JSON.stringify(old.tables) === '[1,1,2,2,3,3,4,4,0,0]') {
    s.settings.tables = defaultSettings().tables;
    s.guests.forEach(g => { if (g.table >= 1 && g.table <= 10) g.table = g.table <= 8 ? g.table + 2 : g.table - 8; });
  }
  s.games.forEach(g => { if (g.id === 'G6' && g.mult === 2) { g.mult = 1; g.pts = g.pts.map(p => p === null ? null : p / 2); } });
  s.settings.flow = s.settings.flow.map(l => l.replace('Adult Game 6: Double Points', 'Adult Game 6').replace('Final game. Points: 80, 60, 40, 20.', 'Final game.')
    .replace('Points: 40, 30, 20, 10.', 'Note who finishes 1st, 2nd, 3rd and 4th.').replace('explain the points.', 'explain the games.'));
  return true;
}
function tidy(s) {
  const old = s.settings;
  s.settings = tidySettings(old);
  upgrade7(s, old);
  if (!s.prizes.some(z => z.id === 'MAIN-1')) s.prizes = defaultPrizes();
  s.guests.forEach(g => { if (!g.type) g.type = g.kid ? 'Kid' : 'Adult'; if (!g.table) g.table = 0; });
  return s;
}

/* 'RED', 'Red Team', 'Team Red', 'Group 1' or '1' all give 1. Returns 0 if not a team. */
function teamOf(s, v) {
  const k = t => String(t).toLowerCase().replace(/team|group/g, '').trim();
  if (!k(v)) return 0;
  const i = s.settings.groups.findIndex(n => k(n) === k(v));
  return i >= 0 ? i + 1 : /^[1-4]$/.test(k(v)) ? Number(k(v)) : 0;
}

/* Apply one change to the state. Safe to run twice with the same change. */
function applyOp(s, op) {
  const p = op.p || {};
  const guest = id => s.guests.find(g => g.id === id);
  switch (op.t) {
    case 'checkin': {
      const g = guest(p.id);
      if (!g) break;
      if (!g.at) g.at = p.at;                 // first registration time always wins
      if (!g.group && p.group) g.group = p.group;
      if (!g.table && p.table) g.table = p.table;
      break;
    }
    case 'uncheckin': { const g = guest(p.id); if (g) g.at = 0; break; }
    case 'addGuest': {
      if (!p.id || guest(p.id) || !cleanText(p.name)) break;
      s.guests.push({ id: p.id, name: cleanText(p.name), family: cleanText(p.family), group: p.group || 0, table: p.table || 0,
        type: typeOf(p.type) || 'Adult', female: !!p.female, at: p.at || 0, major: '', walkin: !!p.walkin });
      break;
    }
    case 'editGuest': {
      const g = guest(p.id);
      if (!g) break;
      if ('name' in p && cleanText(p.name)) g.name = cleanText(p.name);
      if ('family' in p) g.family = cleanText(p.family);
      if ('group' in p) g.group = Number(p.group) || 0;
      if ('female' in p) g.female = !!p.female;
      if ('table' in p) g.table = Number(p.table) || 0;
      if ('type' in p) g.type = typeOf(p.type) || 'Adult';
      if ('major' in p) g.major = p.major;
      break;
    }
    case 'removeGuest': s.guests = s.guests.filter(g => g.id !== p.id); break;
    case 'award': {
      const z = s.prizes.find(x => x.id === p.prize);
      const already = s.settings.onePrize && s.prizes.some(x => x.guestId === p.id);   // one prize per person
      const who = guest(p.id), allowed = s.settings.womenOnly.indexOf(p.prize) < 0 || (who && who.female);
      if (z && !z.guestId && !already && allowed) {
        const w = p.swap && s.prizes.find(x => x.id === p.swap);   // a random prize trades rounds with the one it replaces
        if (w && !w.guestId && w.type === z.type) { const r = z.round; z.round = w.round; w.round = r; } z.guestId = p.id; z.winner = cleanText(p.name); z.at = p.at; }
      break;
    }
    case 'unaward': {
      const z = s.prizes.find(x => x.id === p.prize);
      if (z) { z.guestId = ''; z.winner = ''; z.at = 0; }
      break;
    }
    case 'prize': {
      const z = s.prizes.find(x => x.id === p.id);
      if (z && cleanText(p.name)) z.name = cleanText(p.name);
      break;
    }
    case 'game': {
      const g = s.games.find(x => x.id === p.id);
      if (!g) break;
      if (cleanText(p.name)) g.name = cleanText(p.name);
      if (Number(p.mult) > 0) g.mult = Number(p.mult);
      break;
    }
    case 'score': {
      const g = s.games.find(x => x.id === p.game);
      if (g && p.group >= 0 && p.group < 4) {
        g.pts[p.group] = p.pts === null || p.pts === '' || isNaN(p.pts) ? null : Number(p.pts);
      }
      break;
    }
    case 'judge': {
      if (!cleanText(p.judge) || !(p.group >= 0 && p.group < 4)) break;
      const key = cleanText(p.judge) + '|' + p.group;
      const row = s.judging[key] || [null, null, null, null, null];
      const max = CRITERIA[p.c] && CRITERIA[p.c][1];
      if (max) row[p.c] = p.v === null || p.v === '' || isNaN(p.v) ? null : Math.max(0, Math.min(max, Number(p.v)));
      s.judging[key] = row;
      break;
    }
    case 'set': if (p.key in defaultSettings()) s.settings[p.key] = p.value; break;
    case 'photo': s.settings.photoDone = Object.assign({}, s.settings.photoDone, { [p.family]: !!p.done }); break;
    case 'resetRaffle': s.prizes.forEach(z => { z.guestId = ''; z.winner = ''; z.at = 0; }); break;
    case 'reset': {
      // Clears test activity. Keeps your guest list, prize names, games and settings.
      s.guests = s.guests.filter(g => !g.walkin);
      s.guests.forEach(g => { g.at = 0; g.major = ''; });
      s.prizes.forEach(z => { z.guestId = ''; z.winner = ''; z.at = 0; });
      s.games.forEach(g => { g.pts = [null, null, null, null]; });
      s.judging = {};
      Object.assign(s.settings, { bingo: [], photoDone: {}, tiebreak: [], delay: 0, scoresHidden: false });
      break;
    }
  }
  return s;
}

/* ---- Reading the state ---- */

function manilaMinutes(ms) {               // minutes since midnight, Philippine time, with fraction
  return ((ms + 8 * 3600000) % 86400000) / 60000;
}
function hhmm(t) { const m = String(t).split(':'); return Number(m[0]) * 60 + Number(m[1] || 0); }

function inRaffle(g, st) {
  if (!g.at || (st.raffleAdultsOnly && isKid(g))) return false;
  return !g.walkin || st.walkinsInRaffle || g.major === 'yes';
}

function isMajorEligible(g, st) {
  if (!inRaffle(g, st) || g.major === 'no') return false;
  if (g.major === 'yes') return true;
  return manilaMinutes(g.at) < hhmm(st.cutoff) + 1;
}

/* reserve = true (used after the cut-off) stops consolation draws from using up the
   early guests needed for the main prizes that are still to be drawn. */
function rafflePool(s, type, reserve, prizeId) {
  if (prizeId && s.settings.womenOnly.indexOf(prizeId) >= 0) return rafflePool(s, type, reserve).filter(g => g.female);
  if (type === 'minor' && reserve && s.settings.onePrize) {
    const main = rafflePool(s, 'major'), left = s.prizes.filter(z => z.type === 'major' && !z.guestId).length;
    const all = rafflePool(s, 'minor');
    return main.length <= left ? all.filter(g => main.indexOf(g) < 0) : all;
  }
  const won = {};
  s.prizes.forEach(z => { if (z.guestId && (s.settings.onePrize || z.type === type)) won[z.guestId] = 1; });
  return s.guests.filter(g => inRaffle(g, s.settings) && !won[g.id] && (type === 'minor' || isMajorEligible(g, s.settings)));
}

function performanceResults(s) {
  const rows = [0, 1, 2, 3].map(g => {
    const cards = s.settings.judges.map(j => s.judging[cleanText(j) + '|' + g])
      .filter(r => r && r.every(v => v !== null));
    const sum = i => cards.reduce((a, r) => a + r[i], 0);
    const total = cards.length ? cards.reduce((a, r) => a + r.reduce((x, y) => x + y, 0), 0) / cards.length : null;
    return { group: g, judges: cards.length, avg: total === null ? null : Math.round(total * 100) / 100,
      main: cards.length ? sum(3) / cards.length : 0 };
  });
  const ranked = rows.filter(r => r.avg !== null).sort((a, b) => b.avg - a.avg || b.main - a.main);
  const complete = s.settings.judges.length > 0 && rows.every(r => r.judges === s.settings.judges.length);
  const tie = ranked.length > 1 && ranked[0].avg === ranked[1].avg && ranked[0].main === ranked[1].main;
  return { rows, ranked, complete, tie };
}

function standings(s, gamesOnly) {
  const rows = [0, 1, 2, 3].map(g => ({ group: g, total: 0, games: 0, perf: 0, firsts: 0 }));
  s.games.forEach(gm => {
    const best = Math.max.apply(null, gm.pts.map(v => v === null ? -Infinity : v));
    gm.pts.forEach((v, g) => {
      if (v === null) return;
      rows[g].games += v;
      if (v === best && v > 0) rows[g].firsts++;
    });
  });
  const mode = s.settings.perfPoints;
  if (!gamesOnly && mode !== 'none') {
    const perf = performanceResults(s);
    if (perf.complete) perf.ranked.forEach((r, i) => { rows[r.group].perf = mode === 'place' ? s.settings.places[i] || 0 : r.avg; });
  }
  rows.forEach(r => { r.total = Math.round((r.games + r.perf) * 100) / 100; });
  const tb = g => { const i = s.settings.tiebreak.indexOf(g); return i < 0 ? 99 : i; };
  rows.sort((a, b) => b.total - a.total || b.firsts - a.firsts || tb(a.group) - tb(b.group) || a.group - b.group);
  let tie = null;
  for (let i = 0; i < 3; i++) {
    const a = rows[i], b = rows[i + 1];
    if (a.total === b.total && a.firsts === b.firsts && tb(a.group) === tb(b.group)) { tie = [a.group, b.group]; break; }
  }
  const missing = s.games.filter(g => g.pts.some(v => v === null)).map(g => g.name);
  return { rows, tie, missing };
}

function autoGroup(s, type) {               // smallest group, keeping kids and adults balanced
  const all = [0, 0, 0, 0], same = [0, 0, 0, 0];
  s.guests.forEach(g => { if (g.group) { all[g.group - 1]++; if ((g.type === 'Adult') === (type === 'Adult')) same[g.group - 1]++; } });
  return [0, 1, 2, 3].sort((a, b) => all[a] - all[b] || same[a] - same[b] || a - b)[0] + 1;
}

function autoTable(s, team) {              // the team's table with the most free chairs
  const used = {};
  s.guests.forEach(g => { if (g.table) used[g.table] = (used[g.table] || 0) + 1; });
  const free = s.settings.tables.map((t, i) => ({ n: i + 1, t, left: s.settings.seats - (used[i + 1] || 0) })).filter(x => x.left > 0);
  const mine = free.filter(x => x.t === team).sort((a, b) => b.left - a.left || a.n - b.n);
  const best = mine[0] || free.filter(x => x.t === 0).pop() || free[0];   // then the last guest table, then any free chair
  return best ? best.n : 0;
}

function photoFamilies(s) {
  const pick = list => list.map(g => g.family).filter((f, i, a) => f && a.indexOf(f) === i);
  const listed = pick(s.guests.filter(g => !g.walkin)), base = listed.length ? listed : s.settings.families.slice();
  pick(s.guests).forEach(f => { if (base.indexOf(f) < 0) base.push(f); });
  const first = s.settings.photoOrder.filter(f => base.indexOf(f) >= 0);
  return first.concat(base.filter(f => first.indexOf(f) < 0));
}
