/* Shared rules. The website and the Google Apps Script both run this same code,
   so every device always agrees. If you change it, change it in Code.gs too. */

const CODE_VERSION = 18;     // the website warns you if Apps Script is still running older code

const CRITERIA = [
  ['Creativity', 20], ['Audience Impact', 10], ['Costume and Props', 20],
  ['Overall Performance', 40], ['Full Participation', 10]
];

/* Every raffle in the program: time, main prizes (by rank) and how many consolation prizes. */
const RAFFLES = [
  ['17:13', [], 1], ['17:25', [], 2], ['17:31', [14], 0], ['17:43', [13], 0], ['17:50', [], 1], ['18:01', [12], 0], ['18:08', [], 1],
  ['18:18', [11], 0], ['18:29', [10], 0], ['18:36', [9], 0], ['19:00', [], 19], ['19:40', [8], 0], ['20:00', [7], 0], ['20:11', [6], 0],
  ['20:18', [5], 0], ['20:29', [], 2], ['20:42', [4, 3, 2, 1], 0]
];
const raffleName = i => i === RAFFLES.length - 1 ? 'Grand Raffle' : 'Raffle ' + (i + 1);
const raffleId = i => i === RAFFLES.length - 1 ? 'RG' : 'R' + (i + 1);
const nth = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
function defaultRounds() {
  return RAFFLES.map((r, i) => { const h = Number(r[0].slice(0, 2)); return { id: raffleId(i), name: raffleName(i), time: (h > 12 ? h - 12 : h) + r[0].slice(2) + ' PM' }; });
}
/* Puts every prize in its raffle, following the list above. */
function placePrizes(prizes) {
  RAFFLES.forEach((r, i) => r[1].forEach(n => { const z = prizes.find(x => x.id === 'MAIN-' + n); if (z) z.round = raffleId(i); }));
  const order = RAFFLES.reduce((a, r, i) => a.concat(Array(r[2]).fill(raffleId(i))), []);
  prizes.filter(z => z.type === 'minor').forEach((z, k) => { z.round = order[k] || 'R11'; });
  return prizes;
}

/* Ice breaker quiz: question, then answer */
const QUIZ = {
  s1: [
    ['Which animal has poop shaped like a cube?', 'Wombat'],
    ['Bugtong: Isang prinsesa, nakaupo sa tasa.', 'Kasoy (cashew)'],
    ['What do you call a group of flamingos?', 'A flamboyance'],
    ['How many times does the letter M appear in MERRY CHRISTMAS?', '2'],
    ['Strawberry or banana: which one is a true berry?', 'Banana'],
    ['What is the only mammal that can truly fly?', 'Bat'],
    ['Finish the saying: Ang hindi marunong lumingon sa pinanggalingan...', '...ay hindi makararating sa paroroonan'],
    ['How many legs does a lobster have?', '10']
  ],
  s2: [
    ['How many hearts does an octopus have?', '3'],
    ['Bugtong: Hindi hayop, hindi tao, pumupulupot sa tiyan mo.', 'Sinturon (belt)'],
    ['In which country was Hawaiian pizza invented?', 'Canada'],
    ['Under the white fur, what color is the skin of a polar bear?', 'Black'],
    ['Before burgers, what did Jollibee first sell?', 'Ice cream'],
    ['Bugtong: Dalawang batong itim, malayo ang nararating.', 'Mata (eyes)'],
    ['Which bird can fly backwards?', 'Hummingbird'],
    ['Which planet is so light that it could float on water?', 'Saturn']
  ],
  f: [
    ['Spell PASKO backwards in 5 seconds!', 'O - K - S - A - P'],
    ['On which planet is one day longer than one year?', 'Venus'],
    ['How many bones does a shark have?', 'Zero. Its skeleton is cartilage'],
    ['Add up every gift in the song The Twelve Days of Christmas. How many gifts in all?', '364'],
    ['Which Filipina scientist is known for inventing banana ketchup?', 'Maria Orosa'],
    ['Bugtong: Maliit na bahay, puno ng mga patay.', 'Posporo (matches)'],
    ['Counting Rudolph, how many reindeer does Santa have?', '9'],
    ['Which fruit wears its seeds on the outside?', 'Strawberry']
  ],
  tie: [
    ['Which months have 28 days?', 'All 12 of them'],
    ['What is the national animal of Scotland?', 'The unicorn'],
    ['What do you call the plastic tip of a shoelace?', 'Aglet'],
    ['Which part of its body does a butterfly taste with?', 'Its feet'],
    ['How many time zones does China officially use?', 'One'],
    ['What do you call the dot on top of the letter i?', 'Tittle'],
    ['Mas mabigat: isang kilong bigas o isang kilong bulak?', 'Pareho lang'],
    ['Which is the only letter that is not in the name of any US state?', 'Q'],
    ['Ang tatay ni Pedro ay may limang anak: Nana, Nene, Nini, Nono at sino?', 'Pedro'],
    ['What color is the black box of an airplane?', 'Orange'],
    ['Bugtong: May puno, walang bunga. May dahon, walang sanga.', 'Sandok (ladle)'],
    ['How many sides does a snowflake have?', '6'],
    ['Which taste can cats not taste?', 'Sweet'],
    ['What does the word pandesal mean?', 'Bread of salt'],
    ['How many strings does a ukulele have?', '4']
  ]
};
function freshQuiz() {
  return { teams: ['Team Bibingka', 'Team Puto Bumbong', 'Team Parol', 'Team Queso de Bola'].map(name => ({ name, members: [] })),
    score: { s1: [0, 0], s2: [0, 0], f: [0, 0] }, win: { s1: null, s2: null, f: null }, set: '', q: 0, open: false, tie: 0, inTie: false };
}

function defaultSettings() {
  return {
    v: 9,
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
    videos: [],               // how-to videos: { id, name, url, how }
    quiz: freshQuiz(),
    quizQs: JSON.parse(JSON.stringify(QUIZ)),
    oldFlow: [],              // the program from before the last big update
    rounds: defaultRounds(),
    flow: [
      '16:30 | Registration | Give the team and table. Bingo cards are already on the tables.',
      '17:00 | Opening Prayer | Ask everyone to stand.',
      '17:05 | Opening Remarks and Meet the Teams | Introduce the 4 teams. Remind adults to register by 5:30 for the main prizes.',
      '17:13 | Raffle 1: 1 Consolation Prize | Adults only.',
      '17:15 | Kids\' Game 1 | Call all kids to the front.',
      '17:25 | Raffle 2: 2 Consolation Prizes | Last call to register for the main prizes!',
      '17:30 | Main Prize Cut-off | Announce that the main prize list is now closed.',
      '17:31 | Raffle 3: 14th Prize | Jovanni Bag. Women only.',
      '17:34 | Adult Game 1 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '17:43 | Raffle 4: 13th Prize | Performance 1, please get ready.',
      '17:45 | Performance 1 | Up to 5 minutes. Judges score on their phones.',
      '17:50 | Raffle 5: 1 Consolation Prize | Players for Adult Game 2, please come up.',
      '17:52 | Adult Game 2 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '18:01 | Raffle 6: 12th Prize | Performance 2, please get ready.',
      '18:03 | Performance 2 | Up to 5 minutes. Judges score on their phones.',
      '18:08 | Raffle 7: 1 Consolation Prize | Kids, please get ready.',
      '18:10 | Kids\' Game 2 | Call all kids to the front.',
      '18:18 | Raffle 8: 11th Prize | Players for Adult Game 3, please come up.',
      '18:20 | Adult Game 3 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '18:29 | Raffle 9: 10th Prize | Performance 3, please get ready.',
      '18:31 | Performance 3 | Up to 5 minutes. Judges score on their phones.',
      '18:36 | Raffle 10: 9th Prize | Dinner is next.',
      '18:40 | Dinner and Family Photos | Prayer before meals and whole-clan photo, then each family by photo number, 5 minutes each.',
      '19:00 | Raffle 11: 19 Consolation Prizes | During dinner, about one every 90 seconds. Family photos continue.',
      '19:40 | Raffle 12: 8th Prize | Call the ice breaker players.',
      '19:42 | Ice Breaker Quiz | Set 1, Set 2, then the final round.',
      '20:00 | Raffle 13: 7th Prize | Show the halftime scores. Players for Adult Game 4, please come up.',
      '20:02 | Adult Game 4 | Note who finishes 1st, 2nd, 3rd and 4th.',
      '20:11 | Raffle 14: 6th Prize | Performance 4, please get ready.',
      '20:13 | Performance 4 | Up to 5 minutes. Judges score on their phones.',
      '20:18 | Raffle 15: 5th Prize | Players for Adult Game 5, please come up.',
      '20:20 | Adult Game 5 | Final game. Hide the scores after this.',
      '20:29 | Raffle 16: 2 Consolation Prizes | Scorer checks the totals.',
      '20:32 | Team Awarding | 3rd Runner-Up up to Champion.',
      '20:39 | Best Performance Award | Announce the winning cheer or dance.',
      '20:42 | Grand Raffle: Top 4 Prizes | 4th, 3rd, 2nd, then the 50kgs of rice.',
      '20:49 | One-Shot Bingo | If your number is called, you are out! Last one standing wins.',
      '20:56 | Closing Remarks | Thank the hosts, sponsors and helpers.',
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
  const main = MAIN_PRIZES.map((name, i) => Object.assign({ id: 'MAIN-' + (i + 1), type: 'major', no: i + 1, name, round: '' }, blank));
  const cons = CONSOLATION_PRIZES.map((name, i) => Object.assign({ id: 'CONS-' + (i + 1), type: 'minor', no: i + 1, name, round: '' }, blank));
  return placePrizes(main.reverse().concat(cons));       // main prizes are drawn from 14th up to 1st
}

function defaultGames() {
  const out = [];
  for (let n = 1; n <= 5; n++) {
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
  return Object.assign(defaultSettings(), keep, { v: 9 });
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
/* Version 9: a raffle at every change, 5 adult games, 2 kids' games, 8 questions in each quiz set. */
function upgrade9(s, old) {
  if ((old.v || 0) >= 9) return false;
  const d = defaultSettings();
  if (old.flow && old.flow.length) s.settings.oldFlow = old.flow;
  s.settings.flow = d.flow; s.settings.rounds = d.rounds;
  placePrizes(s.prizes);
  s.games = s.games.filter(g => g.id !== 'G6');
  s.settings.videos = s.settings.videos.filter(v => v.id !== 'G6' && v.id !== 'K3');
  Object.keys(QUIZ).forEach(k => {                 // keep your own questions, then add new ones
    const l = s.settings.quizQs[k] || (s.settings.quizQs[k] = []);
    QUIZ[k].forEach(q => { if (l.length < QUIZ[k].length && !l.some(x => x[0] === q[0])) l.push(q.slice()); });
  });
  return true;
}
function tidy(s) {
  const old = s.settings;
  s.settings = tidySettings(old);
  if (!s.prizes.some(z => z.id === 'MAIN-1')) s.prizes = defaultPrizes();
  upgrade7(s, old); upgrade9(s, old);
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
      Object.assign(s.settings, { bingo: [], photoDone: {}, tiebreak: [], delay: 0, scoresHidden: false, quiz: Object.assign(freshQuiz(), { teams: s.settings.quiz.teams }) });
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
