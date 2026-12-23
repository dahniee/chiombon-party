/* ---------- Helpers ---------- */
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const plain = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = v => JSON.parse(JSON.stringify(v));
function rand(n) {                                  // fair random whole number, 0 to n-1
  const lim = Math.floor(4294967296 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
}
const JM = /^#\/judge\/(\d+)\/(\w+)$/.exec(location.hash);   // opened from a judge's own link
const NS = JM ? 'cxj' + JM[1] + '.' : 'cx.';
const store = {
  get(k, d) { try { const v = localStorage.getItem(NS + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(NS + k); } catch (e) {} }
};
const clockText = min => { const m = ((Math.floor(min) % 1440) + 1440) % 1440, h = Math.floor(m / 60);
  return (h % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
const timeText = ms => clockText(manilaMinutes(ms));
const G = i => esc(S.settings.groups[i]);
const gc = i => `style="--gc:var(--g${i})"`;
const place = (group, type) => { const t = group || autoGroup(S, type); return { group: t, table: autoTable(S, t) }; };
const sw = i => `<i class="swatch" ${gc(i)}></i>${G(i)}`;
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

/* ---------- Saving and syncing ----------
   Every change is applied on this device at once, then sent to the Google Sheet.
   If the internet drops, changes wait here and are sent when it returns. */
const ONLINE = !!API_URL;
let codeOld = false;
const OLD_CODE = 'Apps Script is still running the older code. Paste the new Code.txt, run allowPhotos, then click Deploy, Manage deployments, the pencil, New version, Deploy.';
const TAB = 'out.' + uid();
let base = tidy(store.get(ONLINE ? 'base' : 'local', null) || freshState());
let outbox = [], rev = '', offset = ONLINE ? store.get('offset', 0) : 0, pin = store.get('pin', ''), busy = false, again = false, status = ONLINE ? 'wait' : 'local';
if (ONLINE) {                                       // pick up unsent changes left by a closed tab
  try { Object.keys(localStorage).filter(k => k.startsWith(NS + 'out.')).forEach(k => {
    outbox.push(...store.get(k.slice(NS.length), [])); localStorage.removeItem(k); }); } catch (e) {}
  const seen = {}; outbox = outbox.filter(o => !seen[o.id] && (seen[o.id] = 1)); store.set(TAB, outbox);
}
let S = replay();
function replay() { const s = clone(base); outbox.forEach(o => applyOp(s, o)); return s; }
const now = () => Date.now() + offset;

function send(t, p) { sendAll([[t, p]]); }
function sendAll(list) {
  const ops = list.map(([t, p]) => ({ id: uid(), t, p }));
  if (ONLINE) { outbox.push(...ops); store.set(TAB, outbox); ops.forEach(o => applyOp(S, o)); sync(); }
  else { base = tidy(store.get('local', base)); ops.forEach(o => applyOp(base, o)); store.set('local', base); S = clone(base); }
  refresh();
}
async function sync() {
  if (!ONLINE) return;
  if (busy) { again = true; return; }
  busy = true; again = false;
  const batch = outbox.slice(0, 60), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(JM ? { judge: { n: +JM[1], key: JM[2] }, rev, ops: batch } : { pin, rev, ops: batch }), signal: ctl.signal });
    const d = await r.json();
    if (JM && (d.error === 'judge' || d.error === 'pin')) { status = 'judge'; refresh(); }
    else if (d.error === 'pin') { status = 'pin'; askPin(!!pin); }
    else if (d.error === 'setup') { status = 'bad'; toast(d.message); }
    else if (d.error) { status = 'bad'; }
    else {
      status = 'ok'; offset = d.now - Date.now(); store.set('offset', offset); store.set('pinOk', pin); rev = d.rev; codeOld = d.code !== CODE_VERSION;
      if (d.state) { outbox = outbox.slice(batch.length); store.set(TAB, outbox); base = tidy(d.state); store.set('base', base); S = replay(); refresh(); }
      if (outbox.length) again = true;
    }
  } catch (e) { status = 'off'; }
  clearTimeout(timer); busy = false; showSync(); if (JM && P.judge.stat) P.judge.stat();
  if (again && status === 'ok') sync();
}
function showSync() {
  const el = $('#sync'), n = outbox.length;
  const m = { ok: ['#35c27c', 'Saved to Sheet'], wait: ['#e8bf57', 'Connecting'], off: ['#f0525f', 'Offline, still working'], bad: ['#f0525f', 'Sheet problem, retrying'], pin: ['#f0525f', 'PIN needed'], judge: ['#f0525f', 'Link not accepted'], local: ['#e8bf57', 'This device only'] }[status];
  if (status === 'ok' && codeOld && !JM) { m[0] = '#e8bf57'; m[1] = 'Apps Script needs the new code'; }
  el.hidden = status === 'ok' && (!codeOld || !!JM); el.title = codeOld ? OLD_CODE : ''; el.style.setProperty('--c', m[0]); el.textContent = m[1] + (n && status !== 'ok' ? ` (${n} waiting)` : '');
}
if (!ONLINE) addEventListener('storage', e => { if (e.key === 'cx.local') { base = tidy(store.get('local', base)); S = clone(base); refresh(); } });

/* ---------- Pop-ups ---------- */
function modal(html, small) { const m = $('#modal'); m.innerHTML = `<div class="box ${small ? 'sm stack' : ''}" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; const f = $('input,button', m); if (f) f.focus(); return m; }
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function ask(title, text, yes, fn) {
  const m = modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button id="y">${esc(yes)}</button><button id="n" class="ghost">Cancel</button></div>`, true);
  $('#y', m).onclick = () => { closeModal(); fn(); }; $('#n', m).onclick = closeModal;
}
function askPin(wrong) {
  if ($('#pinf')) return;
  const m = modal(`<form id="pinf" class="stack"><h2>Enter the party PIN</h2><p class="dim">${wrong ? 'That PIN did not match. Try again.' : 'Use the PIN set in the Apps Script.'}</p><input id="pinv" type="password" autocomplete="off" aria-label="PIN"><button>Continue</button></form>`, true);
  $('#pinf', m).onsubmit = e => { e.preventDefault(); pin = $('#pinv').value.trim(); store.set('pin', pin); closeModal(); status = 'wait'; showSync(); sync(); };
}

/* ---------- Sound and confetti ---------- */
let ac;
function beep(f, d = .05, v = .12, type = 'triangle', at = 0) {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); } catch (e) {}
}
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => beep(f, .5, .2, 'triangle', i * .13));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function confetti(bw) {
  if (calm) return;
  const c = $('#confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = bw ? ['#fff', '#bbb', '#777', '#fff'] : ['#d8323f', '#23935c', '#e8bf57', '#fffaf4'];
  const ps = Array.from({ length: 170 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height * .6, s: 6 + Math.random() * 8, v: 3 + Math.random() * 4, w: Math.random() * 6, c: cols[rand(4)] }));
  const t0 = performance.now();
  (function f(t) { x.clearRect(0, 0, c.width, c.height); if (t - t0 > 4500) return;
    ps.forEach(p => { p.y += p.v; p.w += .08; x.fillStyle = p.c; x.fillRect(p.x + Math.sin(p.w) * 20, p.y, p.s, p.s * Math.abs(Math.cos(p.w))); }); requestAnimationFrame(f); })(t0);
}

/* ---------- The wheel ---------- */
const COLS = ['#a81b28', '#15603b', '#fff6e6', '#7d1220', '#1d7a4c', '#e8bf57'];
function drawWheel(cv, names, rot) {
  const n = names.length, x = cv.getContext('2d'), R = cv.width / 2; x.clearRect(0, 0, R * 2, R * 2);
  if (!n) { x.fillStyle = '#1f1717'; x.beginPath(); x.arc(R, R, R - 4, 0, 7); x.fill(); return; }
  const a = Math.PI * 2 / n, size = Math.max(13, Math.min(46, R * a * .62));
  for (let i = 0; i < n; i++) {
    let k = i % COLS.length; if (n > 1 && i === n - 1 && k === 0) k = 1;
    x.beginPath(); x.moveTo(R, R); x.arc(R, R, R - 4, rot + i * a, rot + (i + 1) * a); x.fillStyle = COLS[k]; x.fill();
    x.save(); x.translate(R, R); x.rotate(rot + (i + .5) * a); x.fillStyle = k === 2 || k === 5 ? '#1c1414' : '#fff';
    x.font = `650 ${size}px Body,sans-serif`; x.textAlign = 'right'; x.textBaseline = 'middle';
    let t = names[i], z = size; while (z > size * .55 && x.measureText(t).width > R * .74) x.font = `650 ${--z}px Body,sans-serif`; while (t.length > 3 && x.measureText(t).width > R * .74) t = t.slice(0, -2) + '…';
    x.fillText(t, R - 22, 0); x.restore();
  }
  x.beginPath(); x.arc(R, R, R * .13, 0, 7); x.fillStyle = '#120d0d'; x.fill();
}
/* ---------- The slot machine ---------- */
/* Three reels stop one after another: team color, last name, first name.
   The winner is picked fairly before the reels move. */
function nameParts(g) {
  const w = g.name.split(' '), last = w.length > 1 ? w.pop() : '';
  return [{ t: g.group ? S.settings.groups[g.group - 1].replace(/ ?team ?/i, '') : 'Guest', c: g.group }, { t: last || '★' }, { t: w.join(' ') }];
}
function fillReel(reel, list) {
  const h = reel.clientHeight / 3, w = reel.clientWidth, s = reel.firstElementChild; reel._list = list; s.style.transform = '';
  s.innerHTML = list.map(x => `<div class="${x.c ? 'tc' : ''}" style="height:${h}px;font-size:${Math.min(h * .56, w * .86 / Math.max(4, x.t.length * .6))}px;${x.c ? `--gc:var(--g${x.c - 1})` : ''}">${esc(x.t)}</div>`).join('');
}
function reelPick(options, avoid) { let x = options[rand(options.length)]; for (let k = 0; k < 6 && avoid && x.t === avoid.t; k++) x = options[rand(options.length)]; return x; }
function idleSlot(pool) {
  const reels = $$('.reel'); if (!reels.length) return; const parts = pool.map(nameParts);
  reels.forEach((r, i) => { const o = parts.map(p => p[i]), a = []; for (let k = 0; k < 3; k++) a.push(o.length ? reelPick(o, a[k - 1]) : { t: k === 1 ? ['No', 'names', 'yet'][i] : '' }); fillReel(r, a); });
}
function spinSlot(pool, g, secs) {
  const T = (calm ? .4 : secs) * 1000, t0 = performance.now(), win = nameParts(g), parts = pool.map(nameParts), slot = $('#slot'), say = m => { const s = $('#say'); if (s) s.textContent = m; };
  const same = n => parts.filter(p => p.slice(0, n).every((x, i) => x.t === win[i].t)).length, left = n => n === 1 ? 'Only one name left!' : `${n} names left`;
  const plan = $$('.reel').map((r, i) => {
    const o = parts.map(p => p[i]), list = r._list.slice(0, 3), stop = [.33, .64, 1][i], n = Math.max(8, Math.round(secs * stop * 13));
    r.classList.remove('stop'); while (list.length < n) list.push(reelPick(o, list[list.length - 1]));
    list.push(win[i], reelPick(o, win[i])); fillReel(r, list);
    return { r, s: r.firstElementChild, h: r.clientHeight / 3, end: list.length - 3, T: T * stop, keep: list.slice(-3), at: -1 };
  });
  let last = 0, roll = 0; say('Which team?');
  return new Promise(done => {
    const frame = () => {
      const t = performance.now() - t0; let moving = 0;
      plan.forEach((p, i) => {
        if (p.over) return; const q = Math.min(1, t / p.T), y = p.end * (1 - Math.pow(1 - q, 3.2)), k = Math.round(y);
        p.s.style.transform = `translate3d(0,${-y * p.h}px,0)`;
        if (k !== p.at) { p.at = k; if (t - last > 42) { beep(560 + i * 170, .03, .05, 'square'); last = t; } }
        if (q < 1) { moving++; return; }
        p.over = true; fillReel(p.r, p.keep); p.r.classList.add('stop');
        beep(130, .22, .4, 'sawtooth'); beep([523, 659, 784][i], .35, .22);                 // each stop sounds higher
        if (slot) { slot.classList.remove('bump'); void slot.offsetWidth; slot.classList.add('bump'); }
        if (i === 0) say(`${win[0].t.toUpperCase()}! ${left(same(1))}`); else if (i === 1) say(`${win[0].t.toUpperCase()}, ${win[1].t.toUpperCase()}! ${left(same(2))}`); else say(g.name + '!');
      });
      if (moving === 1 && t - roll > 85) { beep(95 + rand(30), .07, .2, 'triangle'); roll = t; }        // drum roll for the last reel
      if (moving) (document.hidden ? setTimeout(frame, 50) : requestAnimationFrame(frame)); else done();
    }; frame();
  });
}

const angle = { v: 0 };
function spinWheel(cv, names, win, secs, onName) {
  return new Promise(done => {
    const n = names.length, a = Math.PI * 2 / n, TAU = Math.PI * 2;
    const land = -(win + .15 + rand(700) / 1000) * a, start = angle.v % TAU;
    const end = start + (((land - start) % TAU) + TAU) % TAU + TAU * Math.max(3, Math.round(secs * 1.2));
    const t0 = performance.now(), T = (calm ? .3 : secs) * 1000; let prev = -1, lastTick = 0;
    const frame = () => {
      const q = Math.min(1, (performance.now() - t0) / T), e = 1 - Math.pow(1 - q, 4);
      angle.v = start + (end - start) * e; drawWheel(cv, names, angle.v);
      const at = Math.floor((((-angle.v % TAU) + TAU) % TAU) / a) % n;
      if (at !== prev) { prev = at; onName(names[at]); if (performance.now() - lastTick > 45) { beep(900, .03, .06, 'square'); lastTick = performance.now(); } }
      if (q < 1) (document.hidden ? setTimeout(frame, 50) : requestAnimationFrame(frame)); else { onName(names[win]); done(); }
    }; frame();
  });
}

const ordinal = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

/* ---------- Program times ---------- */
const isShow = t => /perform/i.test(t) && !/award|best/i.test(t);
/* "Team Performances" is shown as one line per team, in the drawn order. program(true) gives the lines as saved. */
function program(saved) {
  const list = savedProgram(); if (saved) return list;
  return list.flatMap((p, i) => {
    const one = /^performance (\d)$/i.exec(p.title), who = one && S.settings.perfOrder[one[1] - 1];
    if (one && who !== undefined) return [Object.assign({}, p, { title: `${p.title}: ${S.settings.groups[who]}` })];
    if (!isShow(p.title) || !/performances/i.test(p.title)) return [p];
    const gap = Math.max(1, Math.min(10, Math.floor(((list[i + 1] ? list[i + 1].at : p.at + 20) - p.at) / 4)));
    return S.settings.perfOrder.map((g, k) => ({ at: p.at + k * gap, title: `Performance ${k + 1}: ${S.settings.groups[g]}`, note: p.note }));
  });
}
function savedProgram() {
  return S.settings.flow.map(l => { const p = l.split('|').map(x => x.trim()); return { at: hhmm(p[0]), title: p[1] || '', note: (p[2] || '').replace('Fill the whole card. One winner.', 'If your number is called, you are out! Last one standing wins.') }; })
    .filter(p => !isNaN(p.at) && p.title).sort((a, b) => a.at - b.at);
}
function programNow() {
  const list = program(), t = manilaMinutes(now()) - S.settings.delay; let i = -1;
  list.forEach((p, k) => { if (p.at <= t) i = k; });
  return { list, i, t };
}

/* ---------- Pages ---------- */
const P = {};

P.home = { title: 'Home', render(el) {
  const here = S.guests.filter(g => g.at).length, n = programNow(), cur = n.list[n.i], left = S.prizes.filter(z => !z.guestId).length;
  const links = [['welcome', 'Welcome Screen', 'Your title picture for the projector'], ['flow', 'Program Flow', 'The full schedule on one page'], ['videos', 'Game Videos', 'Show how each game is played'], ['quiz', 'Ice Breaker Quiz', 'Quiz bee with 4 mixed teams'], ['register', 'Registration', 'For the laptop at the entrance'], ['raffle', 'Raffle', 'Spin for main and consolation prizes'], ['program', 'Now and Next', 'Current activity with countdown'], ['scores', 'Scoring', 'Points for each game'],
    ['performance', 'Performance', 'Judges and scores for each team'], ['board', 'Scoreboard', 'Team standings for the screen'], ['photos', 'Family photos', 'Photo line for each family'], ['slides', 'Photo Slideshow', 'Play your Google Drive photos'], ['timer', 'Game timer', 'Big countdown for games'],
    ['bingo', 'Bingo', 'Last one standing wins'], ['awards', 'Awarding', 'Reveal the winners'], ['tables', 'Tables', 'Seating for each table'], ['guests', 'Guest list', 'Add names, fix details, print'], ['setup', 'Setup', 'Teams, prizes, rules, backup']];
  el.innerHTML = `<div class="hero"><div class="script">Chiombon</div><span class="pill">CHRISTMAS THROUGH THE YEARS</span></div>
  <div class="stats"><div><b class="num">${here} / ${S.guests.length}</b><span class="dim">guests registered</span></div><div><b class="num">${left}</b><span class="dim">raffle prizes left</span></div>${cur ? `<div><b>${esc(cur.title)}</b><span class="dim">scheduled now</span></div>` : ''}</div>
  <div class="tiles">${links.map(l => `<a href="#/${l[0]}"><b>${l[1]}</b><span class="dim">${l[2]}</span></a>`).join('')}</div>`;
} };

/* Title picture for the screen, before the program and between activities */
P.welcome = { title: 'Welcome Screen', render(el) {
  el.innerHTML = '<img class="cover" src="welcome.jpg" alt="Chiombon, Christmas Through The Years">';
}, update() {} };

/* Registration */
let regTimer, regShown = null;
P.register = { title: 'Registration', kiosk: true, render(el) {
  regShown = null; clearTimeout(regTimer);
  el.innerHTML = `<div class="reg"><div class="reghead"><div class="script">Chiombon</div><span class="pill">CHRISTMAS THROUGH THE YEARS</span></div>
    <div id="regform"><input id="q" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Type your name" aria-label="Type your name"></div>
    <div id="below"><div class="sugs" id="sugs"></div><p id="regnote"></p></div><div id="regdone"></div></div>
    <button class="ghost small lock" id="unlock">Staff</button>`;
  const q = $('#q'); let cur = 0;
  q.oninput = () => { cur = 0; this.update(el); };
  q.onkeydown = e => {
    const b = $$('#sugs button[data-id]');
    if (e.key === 'ArrowDown') { cur = Math.min(cur + 1, b.length - 1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cur = Math.max(cur - 1, 0); e.preventDefault(); }
    else if (e.key === 'Enter' && b[cur]) { e.preventDefault(); b[cur].click(); return; } else return;
    b.forEach((x, i) => x.classList.toggle('cur', i === cur));
  };
  $('#unlock').onclick = () => {
    if (!ONLINE) { location.hash = '#/'; return; }
    const m = modal(`<form id="uf" class="stack"><h2>Staff only</h2><p class="dim" id="um">Enter the party PIN to leave registration.</p><input type="password" id="uv" autocomplete="off" aria-label="PIN"><div class="row"><button>Open menu</button><button type="button" class="ghost" id="uc">Cancel</button></div></form>`, true);
    $('#uf', m).onsubmit = e => { e.preventDefault(); if ($('#uv').value.trim() === String(store.get('pinOk', pin))) { closeModal(); location.hash = '#/'; } else $('#um').textContent = 'That PIN did not match. Try again.'; };
    $('#uc', m).onclick = closeModal;
  };
  this.update(el); q.focus();
}, update(el) {
  if (regShown) return;
  const box = $('#sugs'), q = $('#q'); if (!box) return;
  const words = plain(q.value).split(/[\s,]+/).filter(Boolean);
  const open = manilaMinutes(now()) < hhmm(S.settings.cutoff) + 1;
  $('#regnote').textContent = open ? `Adults: register by ${clockText(hhmm(S.settings.cutoff))} to join the main prize raffle.` : 'Welcome to the party!';
  $('#regnote').hidden = !!words.length;
  if (!words.length) { box.innerHTML = ''; return; }
  const hits = S.guests.map(g => { const parts = plain(g.name).split(/[\s,.\-"()]+/); if (!words.every(w => parts.some(p => p.startsWith(w)))) return null; return { g, s: (parts[0].startsWith(words[0]) ? 0 : 1) }; })
    .filter(Boolean).sort((a, b) => a.s - b.s || a.g.name.localeCompare(b.g.name)).slice(0, 4).map(h => h.g);
  box.innerHTML = hits.map((g, i) => `<button data-id="${esc(g.id)}" class="${i ? '' : 'cur'}"><span>${esc(g.name)}</span><small>${g.at ? '✓ Registered' : g.group ? sw(g.group - 1) : esc(g.family)}</small></button>`).join('') +
    (plain(q.value).length > 1 ? `<button id="walk" class="ghost"><span>${hits.length ? 'My name is not here' : 'No match. Add my name'}</span></button>` : '');
  $$('button[data-id]', box).forEach(b => b.onclick = () => checkIn(b.dataset.id));
  if ($('#walk')) $('#walk').onclick = () => walkIn(q.value);
} };
function checkIn(id) {
  const g = S.guests.find(x => x.id === id); if (!g) return;
  const fresh = !g.at;
  if (fresh) { send('checkin', Object.assign({ id, at: now() }, place(g.group, g.type))); beep(784, .2, .15); beep(1047, .35, .15, 'triangle', .12); }
  welcome(id, fresh);
}
function familyOf(g) {
  const last = n => plain(n).split(' ').pop();
  return S.guests.filter(x => x.id !== g.id && (g.family ? x.family === g.family : !x.family && x.group === g.group && last(x.name) === last(g.name)));
}
const regReset = () => { clearTimeout(regTimer); if (location.hash === '#/register') P.register.render($('#page')); };
function regDone(html, ms) {                     // the thank-you screen, which closes by itself
  $('.reg').classList.add('done');
  $('#regdone').innerHTML = `<div class="welcome">${html}<div class="count" style="animation-duration:${ms}ms"></div></div>`;
  clearTimeout(regTimer); regTimer = setTimeout(regReset, ms); $('#next').onclick = regReset; $('#next').focus();
}
function welcome(id, fresh) {
  const g = S.guests.find(x => x.id === id); if (!g) return; regShown = id;
  const rest = familyOf(g).filter(x => !x.at);
  regDone(`<h1>${fresh ? 'You are now registered!' : 'You are already registered'}</h1><p class="who">${esc(g.name)}</p>
    <div class="mytable" ${g.group ? gc(g.group - 1) : ''}><b>${g.table ? 'Table ' + g.table : 'Please ask our staff for your table'}</b>${g.group ? `<span>${G(g.group - 1)}</span>` : ''}</div>
    <div class="row" style="justify-content:center"><button class="go big" id="next">Done</button>${rest.length ? '<button class="big ghost" id="fam">Register all family</button>' : ''}</div>
    ${fresh ? '<button class="plain" id="undo">Not me, undo</button>' : ''}`, 3000);
  if ($('#undo')) $('#undo').onclick = () => { send(g.walkin ? 'removeGuest' : 'uncheckin', { id }); regReset(); };
  if ($('#fam')) $('#fam').onclick = () => familyPicker(g);
}
function familyPicker(g) {
  clearTimeout(regTimer);
  const list = familyOf(g).sort((a, b) => !!a.at - !!b.at);
  const m = modal(`<h2>Who is with you?</h2><p>Check everyone in your family who is here now.</p><div class="famlist">${list.map(x => `<label class="check"><input type="checkbox" value="${esc(x.id)}" ${x.at ? 'checked disabled' : ''}><span>${esc(x.name)}${x.at ? ' <small class="dim">already registered</small>' : ''}</span></label>`).join('')}</div>
    <div class="row"><button class="go" id="fok" disabled>Register</button><button class="ghost" id="fall">Check all</button><button class="ghost" id="fno">Cancel</button></div>`, true);
  const open = () => $$('.famlist input:not(:disabled)', m), picked = () => open().filter(c => c.checked);
  const count = () => { const n = picked().length; $('#fok').disabled = !n; $('#fok').textContent = n ? `Register ${n} ${n === 1 ? 'person' : 'people'}` : 'Register'; $('#fall').textContent = n === open().length ? 'Uncheck all' : 'Check all'; };
  open().forEach(c => c.onchange = count);
  $('#fall').onclick = () => { const on = picked().length < open().length; open().forEach(c => { c.checked = on; }); count(); };
  $('#fno').onclick = () => { closeModal(); regReset(); };
  $('#fok').onclick = () => {
    const ids = picked().map(c => c.value);
    ids.forEach(id => { const x = S.guests.find(y => y.id === id); if (x && !x.at) send('checkin', Object.assign({ id, at: now() }, place(x.group, x.type))); });
    closeModal(); beep(784, .2, .15); beep(1047, .35, .15, 'triangle', .12);
    const all = [g.id].concat(ids).map(id => S.guests.find(y => y.id === id)).filter(Boolean), tables = [...new Set(all.map(x => x.table))].sort((a, b) => a - b);
    regDone(`<h1>You are all registered!</h1>${tables.map(t => `<div class="mytable grp"><b>${t ? 'Table ' + t : 'Ask our staff'}</b><span>${all.filter(x => x.table === t).map(x => esc(x.name)).join(', ')}</span></div>`).join('')}
      <div class="row" style="justify-content:center"><button class="go big" id="next">Done</button></div>`, all.length > 3 || tables.length > 1 ? 6000 : 3000);
  };
}
function walkIn(typed) {
  const m = modal(`<form id="wf" class="stack"><h2>Add my name</h2><label>Full name<input id="wn" required maxlength="80" value="${esc(typed.trim())}"></label>
    <label ${photoFamilies(S).every(f => /^Family \d+$/.test(f)) ? 'hidden' : ''}>Family<select id="wfam"><option value="">Choose your family</option>${photoFamilies(S).map(f => `<option>${esc(f)}</option>`).join('')}<option value="Guest">Guest / not in the list</option></select></label>
    <label>I am<select id="wk" required><option value="">Choose one</option><option>Adult</option><option>Student</option><option>Kid</option></select></label><div class="row"><button class="go">Register</button><button type="button" class="ghost" id="wc">Cancel</button></div></form>`, true);
  $('#wc', m).onclick = closeModal;
  $('#wf', m).onsubmit = e => { e.preventDefault(); const name = cleanText($('#wn').value); if (!name) return; const type = $('#wk').value, id = 'W' + uid(), fam = $('#wfam').value;
    closeModal(); send('addGuest', { id, name, family: fam === 'Guest' ? '' : fam, type, at: now(), walkin: true, ...place(0, type) }); beep(784, .2); welcome(id, true); };
}

/* Raffle */
const spinLength = type => store.get('spin.' + type, type === 'major' ? 20 : 10);
let spinning = false, round = store.get('round', 'R1'), skipped = {};
let wantRound = '';
const nextRound = () => S.settings.rounds.find(r => S.prizes.some(z => z.round === r.id && !z.guestId));
P.raffle = { title: 'Raffle', enter() { const r = wantRound || (nextRound() || {}).id; wantRound = ''; if (r) { round = r; store.set('round', r); } }, render(el) {
  if (spinning) return;
  const rounds = S.settings.rounds; if (!rounds.some(r => r.id === round)) round = rounds[0].id;
  const mine = S.prizes.filter(z => z.round === round), next = mine.find(z => !z.guestId), type = (next || mine[0] || { type: 'minor' }).type;
  const over = manilaMinutes(now()) >= hhmm(S.settings.cutoff) + 1;
  const luck = type === 'minor' && S.settings.randomConsolation, left = S.prizes.filter(z => z.type === 'minor' && !z.guestId);
  let prize = next;                                  // the item being drawn
  if (next && luck) { prize = left.find(z => z.id === store.get('pick', '')) || left[rand(left.length)]; store.set('pick', prize.id); }
  const women = !!prize && S.settings.womenOnly.includes(prize.id);
  const skip = next ? skipped[next.id] || [] : [], pool = rafflePool(S, type, over, prize && prize.id).filter(g => !skip.includes(g.id));
  const mj = S.prizes.filter(z => z.type === 'major' && !z.guestId).length, mjPool = rafflePool(S, 'major').length, all = S.prizes.filter(z => !z.guestId).length, allPool = rafflePool(S, 'minor').length;
  const held = allPool - rafflePool(S, 'minor', over).length;
  const short = women && !pool.length ? 'No women are in this draw yet. Mark them as Female in Guests.' : !over ? '' : type === 'major' && mjPool < mj ? `${mjPool} names are left for ${mj} main prizes.`
    : type === 'minor' && held ? `${held} early guests are saved for the ${mj} main prizes left.`
    : S.settings.onePrize && allPool < all ? `${allPool} adults have no prize yet, and ${all} prizes are left.` : '';
  const label = z => (z.type === 'major' ? ordinal(z.no) + ': ' : '') + z.name;
  const count = {}; left.forEach(z => { count[z.name] = (count[z.name] || 0) + 1; });
  const row = z => `<li class="${z === next ? 'next' : ''}"><span><b>${esc(label(z))}</b><br><span class="${z.guestId ? '' : 'dim'}">${z.guestId ? esc(z.winner) : z === next ? 'Drawing next' : 'Not drawn yet'}</span></span>${z.guestId ? `<button class="ghost small" data-un="${esc(z.id)}">Undo</button>` : ''}</li>`;
  const done = mine.filter(z => z.guestId).sort((a, b) => b.at - a.at);
  const st = $('.prizes', el) ? $('.prizes', el).scrollTop : 0;
  el.innerHTML = `<div class="raffle"><div class="wheelbox"><div class="slot" id="slot"><div class="bulbs"></div><div class="marquee">${next ? esc(label(prize)) : 'All prizes in this round are drawn'}</div>
      <div class="heads"><span>Team</span><span>Last name</span><span>First name</span></div>
      <div class="win" role="img" aria-label="Raffle slot machine"><div class="reel"><div></div></div><div class="reel"><div></div></div><div class="reel"><div></div></div></div>
      <div class="say" id="say">${next && pool.length ? 'Pull the lever!' : ''}</div>
      <button class="big" id="spin" ${next && pool.length ? '' : 'disabled'}>Spin</button>${!next && nextRound() ? `<button class="big" id="nround">Go to ${esc(nextRound().name)}</button>` : ''}<button class="lever" id="lever" tabindex="-1" aria-hidden="true" ${next && pool.length ? '' : 'disabled'}><i></i></button></div>
    <p style="margin-top:18px">${pool.length} ${pool.length === 1 ? 'name' : 'names'} in this draw, ${women ? 'women only' : S.settings.raffleAdultsOnly ? 'adults only' : 'everyone'}${type === 'major' ? `, registered by ${clockText(hhmm(S.settings.cutoff))}` : ''}</p>${short ? `<p class="gold" style="margin-top:8px">${short}</p>` : ''}</div>
    <div class="stack"><label>Raffle round<select id="rsel">${rounds.map(r => { const a = S.prizes.filter(z => z.round === r.id), d = a.filter(z => z.guestId).length; return `<option value="${esc(r.id)}" ${r.id === round ? 'selected' : ''}>${esc(r.time)}  ${esc(r.name)} (${d}/${a.length} drawn)</option>`; }).join('')}</select></label>
    <ul class="prizes" tabindex="0" aria-label="Prizes in this round">${luck ? (next ? `<li class="next"><span><b>${esc(prize.name)}</b><br><span class="dim">Drawing next, ${done.length + 1} of ${mine.length}</span></span></li>` : '') + done.map(row).join('') : mine.map(row).join('')}</ul>${luck && left.length ? `<details class="panel"><summary>${left.length} consolation prizes left</summary><p style="margin-top:10px">${Object.keys(count).map(n => esc(n) + (count[n] > 1 ? ' ×' + count[n] : '')).join('<br>')}</p></details>` : ''}
    <details class="panel"><summary>Raffle options</summary><div class="stack" style="margin-top:12px"><label>Spin time for ${type === 'major' ? 'main' : 'consolation'} prizes<select id="slen">${[5, 10, 15, 20, 30, 45].map(n => `<option value="${n}" ${spinLength(type) === n ? 'selected' : ''}>${n} seconds</option>`).join('')}</select></label><button class="ghost" id="rreset" ${S.prizes.some(z => z.guestId) ? '' : 'disabled'}>Reset the raffle</button></div></details></div></div>`;
  $('.prizes', el).scrollTop = st; idleSlot(pool);
  if ($('#nround')) { $('#spin').hidden = true; $('#nround').onclick = () => { round = nextRound().id; store.set('round', round); this.render(el); }; }
  $('#lever').onclick = () => $('#spin').click();
  $('#rsel').onchange = e => { round = e.target.value; store.set('round', round); this.render(el); };
  $('#slen').onchange = e => { store.set('spin.' + type, +e.target.value); e.target.blur(); };
  $('#rreset').onclick = () => ask('Reset the raffle?', 'All raffle winners on every device will be removed and all prizes can be drawn again. Registrations and scores stay. Do not do this during the party.', 'Reset raffle', () => { skipped = {}; store.del('pick'); round = S.settings.rounds[0].id; store.set('round', round); send('resetRaffle', {}); toast('The raffle is ready to start again'); });
  $$('[data-un]').forEach(b => b.onclick = () => { const z = S.prizes.find(x => x.id === b.dataset.un); ask('Undo this winner?', `${z.winner} will lose ${z.name} and go back into the raffle.`, 'Undo winner', () => send('unaward', { prize: z.id })); });
  $('#spin').onclick = async () => {
    if (spinning) return; spinning = true; $('#spin').disabled = true; $('#rsel').disabled = true; $$('[data-un]').forEach(b => b.disabled = true);
    const i = rand(pool.length), g = pool[i], secs = spinLength(type);
    $('#lever').disabled = true; $('#slot').classList.add('on');
    await spinSlot(pool, g, secs);
    if ($('#slot')) { $('#slot').classList.remove('on'); $('#slot').classList.add('hit'); }
    await new Promise(r => setTimeout(r, calm ? 100 : 2000));               // let everyone see the name land
    if (current !== 'raffle' || !spinning) return;      // someone left the page during the spin
    fanfare(); confetti(true);
    const m = modal(`<p style="font-size:26px">${prize.type === 'major' ? ordinal(prize.no) + ' prize: ' : ''}${esc(prize.name)}</p><div class="winner">${esc(g.name)}</div><p style="font-size:22px">${esc(g.family)}${g.family && g.group ? ', ' : ''}${g.group ? G(g.group - 1) : ''}</p>
      <div class="row" style="justify-content:center;margin-top:28px"><button class="go big" id="ok">Save winner</button><button class="ghost" id="no">Not here, draw again</button></div>`); $('.box', m).classList.add('bw');
    const end = () => { spinning = false; closeModal(); this.render($('#page')); };
    $('#ok', m).onclick = () => { spinning = false; closeModal(); delete skipped[next.id]; store.del('pick'); send('award', { prize: prize.id, id: g.id, name: g.name, at: now(), swap: prize.round !== next.round ? next.id : '' }); if (current === 'raffle') this.render($('#page')); };
    $('#no', m).onclick = () => { (skipped[next.id] = skipped[next.id] || []).push(g.id); end(); };
  };
}, update(el) { if (!spinning && $('#modal').hidden && !(document.activeElement && /^(rsel|slen)$/.test(document.activeElement.id))) { const o = $$('details', el).map(d => [d.textContent.slice(0, 6), d.open]); this.render(el); $$('details', el).forEach(d => { if (o.some(x => x[1] && x[0].slice(-4) === d.textContent.slice(2, 6))) d.open = true; }); } } };

/* Scoring */
P.scores = { title: 'Scoring', render(el) {
  const st = standings(S), pl = S.settings.places;
  el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Scoring</h1><div class="row"><button class="ghost" id="hide">${S.settings.scoresHidden ? 'Show scores on the scoreboard' : 'Hide scores on the scoreboard'}</button></div></div>
  <div class="panel row" style="gap:12px 34px">${st.rows.map(r => `<span>${sw(r.group)} <b class="num gold">${r.total}</b>${S.settings.perfPoints === 'none' ? '' : ` <span class="dim num">(${r.games} games + ${r.perf} performance)</span>`}</span>`).join('')}</div>
  ${S.settings.perfPoints !== 'none' && !performanceResults(S).complete ? '<p>Performance points are added once every judge has scored all 4 teams.</p>' : ''}
  ${st.tie && S.games.some(g => g.pts.some(v => v !== null)) ? `<div class="panel stack"><h2>There is a tie</h2><p>${G(st.tie[0])} and ${G(st.tie[1])} have the same points and first places. Play jack-en-poy, then tap the winner.</p><div class="row">${st.tie.map(g => `<button data-tb="${g}">${G(g)} won</button>`).join('')}</div></div>` : ''}
  <p class="dim">Tap who finished 1st, 2nd, 3rd and 4th. Tap again to clear. The totals update by themselves.</p>
  <div class="cols">${S.games.map(gm => `<section class="panel game"><h2>${esc(gm.name)}${gm.mult > 1 ? ` <span class="gold">counts ×${gm.mult}</span>` : ''}</h2>${[0, 1, 2, 3].map(g => `<div class="srow"><b>${sw(g)}</b><span class="pl">${pl.map((p, i) => `<button data-g="${gm.id}" data-k="${g}" data-p="${p * gm.mult}" class="${gm.pts[g] === p * gm.mult ? 'on' : ''}" aria-label="${['1st', '2nd', '3rd', '4th'][i]}, ${G(g)}, ${esc(gm.name)}">${['1st', '2nd', '3rd', '4th'][i]}</button>`).join('')}</span></div>`).join('')}</section>`).join('')}</div></div>`;
  $$('[data-p]').forEach(b => b.onclick = () => {
    const on = b.classList.contains('on'), k = +b.dataset.k, v = +b.dataset.p, gm = S.games.find(x => x.id === b.dataset.g), ops = [];
    if (!on) gm.pts.forEach((x, g) => { if (g !== k && x === v) ops.push(['score', { game: gm.id, group: g, pts: null }]); });   // one team per place
    sendAll(ops.concat([['score', { game: gm.id, group: k, pts: on ? null : v }]]));
  });
  $$('[data-tb]').forEach(b => b.onclick = () => { const w = +b.dataset.tb, l = st.tie.find(g => g !== w), t = S.settings.tiebreak.filter(g => g !== w && g !== l); send('set', { key: 'tiebreak', value: t.concat([w, l]) }); });
  $('#hide').onclick = () => send('set', { key: 'scoresHidden', value: !S.settings.scoresHidden });
} };

P.board = { title: 'Scoreboard', render(el) {
  if (S.settings.scoresHidden) { el.innerHTML = `<div class="reveal"><h1 style="font-size:clamp(44px,8vw,110px)">Scores are now secret</h1><p style="font-size:24px" class="dim">Find out who wins at the awarding.</p></div>`; return; }
  const r = standings(S, true).rows; let pos = 0;
  el.innerHTML = `<div class="stack wide"><h1 style="text-align:center">Scoreboard</h1><div class="lead">${r.map((x, i) => { if (!i || x.total !== r[i - 1].total) pos = i + 1; return `<div class="r" ${gc(x.group)}><span class="gold">${pos}</span><span>${G(x.group)}</span><b class="num">${x.total}</b></div>`; }).join('')}</div>${S.settings.perfPoints === 'none' ? '' : '<p class="dim" style="text-align:center;font-size:20px">Game points only. Performance points are added at the awarding.</p>'}</div>`;
} };

/* Performance: scores for each team, and a private link for each judge */
let jsel = 0, scoreT = {};
const jrow = (name, g) => S.judging[cleanText(name) + '|' + g] || [null, null, null, null, null];
const jsum = r => Math.round(r.reduce((a, b) => a + (b || 0), 0) * 100) / 100;
const typing = el => { const a = document.activeElement; return a && el.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName); };
function scoreCards(name) {
  return `<div class="jcards">${S.settings.perfOrder.map(g => { const r = jrow(name, g); return `<section class="panel jcard" ${gc(g)}><h2>${G(g)}</h2>${CRITERIA.map((c, i) => `<label class="crit"><span>${c[0]}<small>${c[1]}%</small></span><input type="number" inputmode="decimal" min="0" max="${c[1]}" step="any" placeholder="0-${c[1]}" data-jg="${g}" data-c="${i}" value="${r[i] === null ? '' : r[i]}" aria-label="${G(g)}, ${c[0]}, 0 to ${c[1]}"></label>`).join('')}<div class="crit tot"><b>Total</b><b class="num"><span data-tot="${g}">${jsum(r)}</span> / 100</b></div></section>`; }).join('')}</div>`;
}
function bindScores(name) {
  const save = i => {
    const max = CRITERIA[i.dataset.c][1], g = +i.dataset.jg, c = +i.dataset.c; let v = i.value === '' ? null : +i.value;
    if (v !== null && (v > max || v < 0)) { v = Math.max(0, Math.min(max, v)); i.value = v; toast(`The most for ${CRITERIA[c][0]} is ${max}`); }
    if (jrow(name, g)[c] !== v) send('judge', { judge: name, group: g, c, v });
    $(`[data-tot="${g}"]`).textContent = jsum(jrow(name, g));
  };
  $$('[data-jg]').forEach(i => {
    const key = i.dataset.jg + '.' + i.dataset.c;
    i.oninput = () => { clearTimeout(scoreT[key]); scoreT[key] = setTimeout(() => save(i), 700); };
    i.onchange = () => { clearTimeout(scoreT[key]); save(i); };
    i.onkeydown = e => { if (e.key === 'Enter') { const a = $$('[data-jg]'), n = a[a.indexOf(i) + 1]; if (n) n.focus(); else i.blur(); } };
  });
}
function tally() {
  const js = S.settings.judges, res = performanceResults(S), pos = {}; res.ranked.forEach((r, i) => { pos[r.group] = i && r.avg === res.ranked[i - 1].avg ? pos[res.ranked[i - 1].group] : i + 1; });
  return `<div class="scroll"><table class="tally"><thead><tr><th>Team</th>${js.map(j => `<th>${esc(j)}</th>`).join('')}<th>Final score</th><th>Rank</th></tr></thead><tbody>${S.settings.perfOrder.map(g => { const r = res.rows[g]; return `<tr><td><b>${sw(g)}</b></td>${js.map(j => { const x = jrow(j, g), n = x.filter(v => v !== null).length; return `<td class="num">${n === 5 ? jsum(x) : `<span class="dim">${n ? jsum(x) + ' (' + n + ' of 5)' : 'Waiting'}</span>`}</td>`; }).join('')}<td class="num"><b class="gold big2">${r.avg === null ? '' : r.avg}</b></td><td class="num">${res.complete ? ordinal(pos[g]) : ''}</td></tr>`; }).join('')}</tbody></table></div>
  <p class="dim" style="margin-top:10px">${res.complete ? "All scores are in. The final score is the average of all judges, and it is added to each team's total." : 'The final score is the average of the judges. Ranks appear when every judge has scored all 4 teams.'}</p>`;
}
P.performance = { title: 'Performance', render(el) {
  const js = S.settings.judges; if (jsel >= js.length) jsel = 0;
  const name = js[jsel], order = S.settings.perfOrder;
  el.innerHTML = `<div class="stack wide"><div class="row between"><div><h1>Performance</h1><p class="dim">Order: ${order.map((g, i) => `${i + 1}. ${G(g)}`).join(', ')}</p></div><button class="ghost" id="shuf">Draw the order</button></div>
  <section class="panel stack"><div class="row between"><h2>Judges</h2><div class="row"><button class="ghost small" id="jadd" ${js.length > 6 ? 'disabled' : ''}>Add a judge</button><button class="ghost small" id="jdel" ${js.length < 2 ? 'disabled' : ''}>Remove ${esc(js[js.length - 1])}</button></div></div>
    <p>Tap a judge, then ask that person to scan the code with their phone. Only their score sheet will open.</p>
    <div class="row">${js.map((j, i) => `<button class="jbtn" data-link="${i}">${esc(j)}<small>${[0, 1, 2, 3].filter(g => jrow(j, g).every(v => v !== null)).length} of 4 teams scored</small></button>`).join('')}</div></section>
  <div class="stack"><div class="row between"><h2>Score sheet</h2><div class="tabs">${js.map((j, i) => `<button data-js="${i}" class="${i === jsel ? 'on' : ''}">${esc(j)}</button>`).join('')}</div></div>
    <p class="dim">Judges fill this in on their phones. You can also type or fix ${esc(name)}'s scores here.</p>${scoreCards(name)}</div>
  <section class="panel"><h2 style="margin-bottom:12px">Total tally</h2><div id="tally">${tally()}</div></section></div>`;
  bindScores(name);
  $$('[data-js]').forEach(b => b.onclick = () => { jsel = +b.dataset.js; this.render(el); });
  $$('[data-link]').forEach(b => b.onclick = () => judgeLink(+b.dataset.link));
  $('#jadd').onclick = () => { let n = js.length + 1; while (js.includes('Judge ' + n)) n++; send('set', { key: 'judges', value: js.concat('Judge ' + n) }); };
  $('#jdel').onclick = () => { const last = js[js.length - 1], go = () => sendAll([['set', { key: 'judges', value: js.slice(0, -1) }], ['set', { key: 'judgeKeys', value: S.settings.judgeKeys.slice(0, js.length - 1) }]]);
    if ([0, 1, 2, 3].some(g => jrow(last, g).some(v => v !== null))) ask(`Remove ${last}?`, 'Their scores will no longer count in the average.', 'Remove judge', go); else go(); };
  $('#shuf').onclick = () => ask('Draw a new order?', 'This picks a random performance order for the 4 teams.', 'Draw order', () => { const a = [0, 1, 2, 3]; for (let i = 3; i; i--) { const k = rand(i + 1); [a[i], a[k]] = [a[k], a[i]]; } send('set', { key: 'perfOrder', value: a }); });
}, update(el) { if (typing(el)) $('#tally').innerHTML = tally(); else this.render(el); } };
function judgeLink(i) {
  const name = S.settings.judges[i], keys = S.settings.judgeKeys.slice();
  if (!ONLINE) { modal(`<h2>Connect the Google Sheet first</h2><p>Judges can use their own phones only when the website is connected to your Sheet.</p><button id="jc">Close</button>`, true); $('#jc').onclick = closeModal; return; }
  if (!keys[i]) { while (keys.length < i) keys.push(''); const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; keys[i] = Array.from({ length: 12 }, () => abc[rand(abc.length)]).join(''); send('set', { key: 'judgeKeys', value: keys.map(k => k || '') }); }
  const url = location.origin + location.pathname + `#/judge/${i + 1}/${keys[i]}`, qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  const m = modal(`<h1>${esc(name)}</h1><p style="font-size:20px;margin:8px 0 18px">Scan this with your phone camera</p><div class="qr">${qr.createSvgTag({ cellSize: 6, margin: 12, scalable: true })}</div>
    <p class="dim" style="margin:16px 0">This opens the score sheet for ${esc(name)} only. No PIN is needed.</p><div class="row" style="justify-content:center"><button id="jc">Done</button><button class="ghost" id="jcopy">Copy link to send</button></div>`);
  $('#jc', m).onclick = closeModal;
  $('#jcopy', m).onclick = () => { const no = () => { $('#jcopy').outerHTML = `<input readonly value="${esc(url)}" aria-label="Judge link">`; }; if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('Link copied'), no); else no(); };
}

/* The page a judge sees on their own phone */
P.judge = { title: 'Score sheet', kiosk: true, render(el) {
  const name = S.settings.judges[+JM[1] - 1];
  if (status === 'judge') { el.innerHTML = `<div class="reveal"><h1>This link is not working yet</h1><p>Please ask the host to show your code again. This page keeps trying by itself.</p></div>`; return; }
  if (!name || !rev && !store.get('base', null)) { el.innerHTML = '<div class="reveal"><h1>Opening your score sheet…</h1></div>'; return; }
  el.innerHTML = `<div class="stack wide"><div style="text-align:center"><div class="script jlogo">Chiombon</div><h1>${esc(name)}</h1><p style="margin-top:6px">Score each team's performance. Your scores save by themselves.</p></div>${scoreCards(name)}<p id="jstat" style="text-align:center;font-size:19px" role="status"></p></div>`;
  bindScores(name); this.stat();
}, stat() {
  const el = $('#jstat'); if (!el) return; const name = S.settings.judges[+JM[1] - 1], left = [0, 1, 2, 3].filter(g => jrow(name, g).some(v => v === null));
  el.textContent = outbox.length ? (status === 'off' ? 'No internet. Keep this page open and your scores will be sent later.' : 'Saving…') : left.length ? `Saved. Still to finish: ${left.map(g => S.settings.groups[g]).join(', ')}` : 'All done and saved. Thank you!';
}, update(el) { if ($('#jstat') && (typing(el) || status === 'off')) this.stat(); else this.render(el); } };

/* Bingo */
const L = n => 'BINGO'[Math.floor((n - 1) / 15)];
let auto = null, checked = '';
/* The game is shared by every device: d = numbers called, row = top row only, cards = how many were given out, show = winner revealed. */
const bg = () => { const b = S.settings.bingo; return Array.isArray(b) ? { d: b, row: false, cards: 80, show: false } : Object.assign({ d: [], row: false, cards: 80, show: false }, b); };
const setBg = o => send('set', { key: 'bingo', value: Object.assign(bg(), o) });
/* Last one standing: a card is out as soon as one of its numbers is called. */
const inPlay = c => (bg().row ? c.slice(0, 5) : c).filter(Boolean);
const givenOut = () => Math.max(2, Math.min(CARDS.length, bg().cards));
const outAt = (c, d) => d.findIndex(n => c.includes(n));          // which call knocked the card out, or -1
function standing(d) { const a = []; for (let i = 0; i < givenOut(); i++) if (outAt(inPlay(CARDS[i]), d) < 0) a.push(i + 1); return a; }
const cardList = a => (a.length > 1 ? 'Cards ' + a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : 'Card ' + a[0]);
function bingoState(d) {
  const now2 = standing(d), before = d.length ? standing(d.slice(0, -1)) : now2;
  if (now2.length === 1 && d.length) return { left: 1, end: true, big: `${cardList(now2)} is the last one standing!`, small: 'Check the card before announcing the winner.' };
  if (!now2.length) { let k = d.length; while (k && !standing(d.slice(0, k)).length) k--; const last = standing(d.slice(0, k)); return { left: 0, end: true, big: last.length === 1 ? `${cardList(last)} is the last one standing!` : `It is a tie! ${cardList(last)}`, small: last.length === 1 ? '' : 'They went out on the same number. Settle it with jack-en-poy.' }; }
  const gone = before.length - now2.length;
  return { left: now2.length, big: `${now2.length} still standing`, small: !d.length ? 'Everyone, please stand up!' : now2.length <= 6 ? `Still in: ${cardList(now2)}` : gone ? `${gone} out on this number` : 'Nobody is out on this number' };
}
function stopAuto() { clearInterval(auto); auto = null; if ($('#auto')) $('#auto').textContent = 'Auto draw'; }
function drawBall() {
  const d = bg().d, left = []; for (let i = 1; i <= 75; i++) if (!d.includes(i)) left.push(i);
  if (!left.length || bingoState(d).end) { stopAuto(); return; }
  const n = left[rand(left.length)]; setBg({ d: d.concat(n), show: false }); beep(660, .15, .15);
  if (bingoState(d.concat(n)).end) { stopAuto(); if (current === 'bingostaff') P.bingostaff.render($('#page')); }
  if (store.get('voiceStaff', false)) sayBall(n);
}
function sayBall(n) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(`${L(n)}. ${n}.` + (n > 9 ? ` ${String(n).split('').join(' ')}.` : '')); u.rate = .85; u.lang = 'en-US'; speechSynthesis.speak(u);
}
P.bingo = { title: 'Bingo', render(el) {
  el.innerHTML = `<div class="stack wide" style="max-width:980px;margin:0 auto;text-align:center"><div><h1>Bingo</h1><p>Which screen is this?</p></div>
    <div class="cols pickview"><a href="#/bingomain"><b>Main screen</b><span>For the TV or projector. Shows only the number that is drawn.</span></a><a href="#/bingostaff"><b>Staff view</b><span>For a phone or laptop backstage. Draw numbers, see who is still standing and which card wins.</span></a></div></div>`;
}, update() {} };
/* What the guests see. It follows the staff view and never shows how many are left. */
P.bingomain = { title: 'Bingo Main Screen', enter() { this.key = ''; this.n = bg().d.length; this.shown = bg().show; }, render(el) {
  const b = bg(), d = b.d, last = d[d.length - 1], st = bingoState(d), win = b.show && st.end; this.key = JSON.stringify(b);
  el.innerHTML = win ? `<div class="reveal"><p style="font-size:32px">Bingo</p><div class="winner">${st.big}</div></div>`
    : `<div class="bmain"><div class="brule"><h1>If your number is called, you're out!</h1>${b.row ? '<p>Use only the TOP ROW of your card.</p>' : ''}</div>
      <div class="ball huge" role="status">${last ? `${L(last)}<b>${last}</b>` : '<span>Please stand up!</span>'}</div>
      <label class="check quietc"><input type="checkbox" id="voice" ${store.get('voice', true) ? 'checked' : ''}> Say the numbers out loud</label></div>`;
  if ($('#voice')) $('#voice').onchange = e => { store.set('voice', e.target.checked); if (!e.target.checked && window.speechSynthesis) speechSynthesis.cancel(); e.target.blur(); };
  if (d.length > this.n) { beep(660, .2, .2); if (store.get('voice', true)) sayBall(last); const x = $('.ball'); if (x) x.classList.add('pop'); }
  if (win && !this.shown) { fanfare(); confetti(); }
  this.n = d.length; this.shown = !!win;
}, update(el) { if (this.key !== JSON.stringify(bg())) this.render(el); } };
P.bingostaff = { title: 'Bingo Staff View', render(el) {
  const b = bg(), d = b.d, last = d[d.length - 1], focus = document.activeElement && document.activeElement.id, st = bingoState(d), row = b.row, open = $('#bopt') && $('#bopt').open;
  el.innerHTML = `<div class="row between" style="margin-bottom:18px"><div><h1>Bingo staff view</h1><p>Keep this off the big screen. The main screen shows each number within a few seconds.</p></div><a class="btn" href="#/bingo">Change view</a></div><div class="bingo"><div class="stack"><div class="ball">${last ? `${L(last)}<b>${last}</b>` : 'Ready'}</div>
    <div class="last">${d.slice(-5, -1).reverse().map(n => `<span>${L(n)} ${n}</span>`).join('')}</div>
    <button class="big" id="draw" ${st.end ? 'disabled' : ''}>Draw number</button>
    <div class="row"><button class="ghost" id="auto" style="flex:1" ${st.end ? 'disabled' : ''}>${auto ? 'Pause' : 'Auto draw'}</button><label style="display:flex;align-items:center;gap:8px"><input type="number" id="sec" min="4" max="60" value="${store.get('sec', 10)}" style="width:76px;margin:0"> sec</label></div>
    <label class="check"><input type="checkbox" id="voice" ${store.get('voiceStaff', false) ? 'checked' : ''}> Say the numbers on this device too</label></div>
    <div class="stack"><div class="stand ${st.end ? 'end' : ''}" role="status"><b>${st.big}</b><span>${st.small}</span></div>${st.end ? `<button class="big go" id="bshow">${b.show ? 'Hide the winner from the main screen' : 'Show the winner on the main screen'}</button>` : ''}<div class="board">${[0, 1, 2, 3, 4].map(r => `<span class="l">${'BINGO'[r]}</span>` + Array.from({ length: 15 }, (_, i) => { const n = r * 15 + i + 1; return `<span class="${n === last ? 'new' : d.includes(n) ? 'hit' : ''}">${n}</span>`; }).join('')).join('')}</div>
    <div class="row between"><p class="dim">${d.length} ${d.length === 1 ? 'number' : 'numbers'} called</p><div class="row"><button class="go" id="chk">Check a card</button><button class="ghost" id="back" ${d.length ? '' : 'disabled'}>Undo last</button><button class="ghost" id="new" ${d.length ? '' : 'disabled'}>New game</button></div></div>
    <details class="panel" id="bopt" ${open ? 'open' : ''}><summary>Game options</summary><div class="stack" style="margin-top:12px"><label>Cards given out: card 1 up to card<input type="number" id="bn" min="2" max="${CARDS.length}" value="${givenOut()}" style="max-width:140px;display:block"></label>
      <label>Numbers that count<select id="brow" ${d.length ? 'disabled' : ''}><option value="">Whole card (fast game, about 10 calls)</option><option value="1" ${row ? 'selected' : ''}>Top row only (longer game, about 40 calls)</option></select></label></div></details></div></div>`;
  if ($('#bshow')) $('#bshow').onclick = () => setBg({ show: !bg().show });
  $('#bn').onchange = e => { const v = Math.max(2, Math.min(CARDS.length, Math.round(+e.target.value) || 80)); e.target.blur(); setBg({ cards: v }); };
  $('#brow').onchange = e => { const v = !!e.target.value; e.target.blur(); setBg({ row: v }); };
  $('#draw').onclick = drawBall;
  $('#auto').onclick = () => { if (auto) { stopAuto(); return; } const s = Math.max(4, +$('#sec').value || 10); drawBall(); auto = setInterval(drawBall, s * 1000); $('#auto').textContent = 'Pause'; };
  $('#sec').onchange = e => { const v = Math.max(4, Math.min(60, +e.target.value || 10)); e.target.value = v; store.set('sec', v); if (auto) { clearInterval(auto); auto = setInterval(drawBall, v * 1000); } };
  $('#voice').onchange = e => { store.set('voiceStaff', e.target.checked); if (!e.target.checked && window.speechSynthesis) speechSynthesis.cancel(); };
  $('#back').onclick = () => { stopAuto(); setBg({ d: bg().d.slice(0, -1), show: false }); };
  $('#new').onclick = () => { stopAuto(); ask('Start a new game?', 'All drawn numbers will be cleared.', 'New game', () => setBg({ d: [], show: false })); };
  $('#chk').onclick = () => { stopAuto(); checkCard(); };
  if (focus && $('#' + focus)) $('#' + focus).focus();
}, update(el) { if (!(document.activeElement && /^(bn|sec|brow)$/.test(document.activeElement.id))) this.render(el); }, leave: stopAuto };
function checkCard() {
  const m = modal(`<div class="stack"><h2>Check a card</h2><label>Card number, 1 to ${CARDS.length}<input id="cn" type="number" min="1" max="${CARDS.length}" inputmode="numeric"></label><div id="cres"></div>
    <details><summary>Using your own printed cards?</summary><label style="margin-top:10px">Type the 24 numbers with spaces<textarea id="own" rows="3" inputmode="numeric"></textarea></label></details><button class="ghost" id="cx">Close</button></div>`, true);
  const show = c => { const d = bg().d, use = inPlay(c), k = outAt(use, d);
    $('#cres').innerHTML = `<div class="bcard">${c.map(n => `<span class="${n && use.includes(n) ? d.includes(n) ? 'bad' : 'ok' : 'off'}">${n || 'FREE'}</span>`).join('')}</div><h2 style="text-align:center">${k < 0 ? 'Still standing! No number on this card was called' : `Out on ${L(d[k])} ${d[k]}, call number ${k + 1}`}</h2>`; };
  $('#cn', m).oninput = e => { const n = +e.target.value; $('#cres').innerHTML = ''; clearTimeout(checked); checked = setTimeout(() => { if (CARDS[n - 1]) show(CARDS[n - 1]); else if (e.target.value) $('#cres').textContent = `Cards are numbered 1 to ${CARDS.length}.`; }, 450); };
  $('#own', m).oninput = e => { const a = [...new Set((e.target.value.match(/\d+/g) || []).map(Number).filter(n => n > 0 && n < 76))]; if (a.length === 24) show(a.slice(0, 12).concat(0, a.slice(12))); else $('#cres').textContent = `${a.length} of 24 numbers typed`; };
  $('#cx', m).onclick = closeModal;
}

/* Program */
let tick, ed = null, wantEdit = false, edUndo = null, edShift = true;
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function startEdit(list) { ed = list.map(p => ({ at: p.at, title: p.title, note: p.note })); edUndo = null; }
const rows = flow => flow.map(l => { const p = l.split('|').map(x => x.trim()); return { at: hhmm(p[0]), title: p[1], note: p[2] || '' }; });
function renderEdit(el) {
  clearInterval(tick);
  el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Edit program</h1><div class="row"><button class="go" data-save>Save program</button><button class="ghost" data-cancel>Cancel</button></div></div>
  <div class="row between"><label class="check"><input type="checkbox" id="esh" ${edShift ? 'checked' : ''}> When I change a time, move everything after it too</label><div class="row">${edUndo ? '<button class="ghost small" id="eun">Undo remove</button>' : ''}${S.settings.oldFlow.length ? '<button class="ghost small" id="eold">Bring back my earlier program</button>' : ''}<button class="ghost small" id="eor">Use the standard program</button></div></div>
  <div class="elist">${ed.map((r, i) => `<div class="erow"><input type="time" data-et="${i}" value="${hm(r.at)}" aria-label="Time"><input data-en="${i}" value="${esc(r.title)}" placeholder="Activity" aria-label="Activity"><input data-eo="${i}" value="${esc(r.note)}" placeholder="Emcee note" aria-label="Emcee note"><button class="ghost small" data-ea="${i}">Add below</button><button class="small" data-ex="${i}">Remove</button></div>`).join('')}</div>
  ${ed.length ? '' : '<p>The program is empty.</p>'}<div class="row"><button class="ghost" id="eadd">Add activity at the end</button><button class="go" data-save>Save program</button></div></div>`;
  const again = f => { const y = scrollY; renderEdit(el); scrollTo(0, y); if (f && $(f)) { $(f).focus(); } };
  $$('[data-en]').forEach(x => x.oninput = () => { ed[x.dataset.en].title = x.value; }); $$('[data-eo]').forEach(x => x.oninput = () => { ed[x.dataset.eo].note = x.value; });
  $$('[data-et]').forEach(x => x.onchange = () => { if (!x.value) { x.value = hm(ed[x.dataset.et].at); return; } const i = +x.dataset.et, d = hhmm(x.value) - ed[i].at;
    ed.forEach((r, k) => { if (k === i || (edShift && k > i)) { r.at = Math.max(0, Math.min(1439, r.at + d)); $(`[data-et="${k}"]`).value = hm(r.at); } }); });
  $('#esh').onchange = e => { edShift = e.target.checked; };
  const add = i => { ed.splice(i + 1, 0, { at: Math.min(1439, ed[i] ? (ed[i + 1] ? Math.min(ed[i].at + 5, ed[i + 1].at) : ed[i].at + 5) : 1020), title: '', note: '' }); again(`[data-en="${i + 1}"]`); };
  $$('[data-ea]').forEach(b => b.onclick = () => add(+b.dataset.ea)); $('#eadd').onclick = () => add(ed.length - 1);
  $$('[data-ex]').forEach(b => b.onclick = () => { const i = +b.dataset.ex; edUndo = { i, r: ed.splice(i, 1)[0] }; again(); toast(`${edUndo.r.title || 'Activity'} removed`); });
  if ($('#eun')) $('#eun').onclick = () => { ed.splice(edUndo.i, 0, edUndo.r); edUndo = null; again(); };
  $('#eor').onclick = () => ask('Use the standard program?', 'Your changes to the schedule will be replaced. You can still tap Cancel afterwards.', 'Use standard', () => { startEdit(rows(defaultSettings().flow)); again(); });
  if ($('#eold')) $('#eold').onclick = () => ask('Bring back your earlier program?', 'This is your schedule from before the raffles were added between activities. The raffle rounds will not match it. You can still tap Cancel afterwards.', 'Bring it back', () => { startEdit(rows(S.settings.oldFlow)); again(); });
  $$('[data-cancel]').forEach(b => b.onclick = () => { ed = null; P.program.render(el); });
  $$('[data-save]').forEach(b => b.onclick = () => { const c = v => cleanText(v.replace(/\|/g, '/')), v = ed.filter(r => c(r.title)).sort((a, b) => a.at - b.at).map(r => `${hm(r.at)} | ${c(r.title)} | ${c(r.note)}`);
    if (!v.length) return toast('Add at least one activity'); ed = null; send('set', { key: 'flow', value: v }); toast('Program saved'); P.program.render(el); scrollTo(0, 0); });
}
P.program = { title: 'Now and Next', enter() { if (wantEdit) { wantEdit = false; startEdit(program(true)); } }, update(el) { if (!ed) this.render(el); }, render(el) {
  if (ed) return renderEdit(el);
  const { list, i, t } = programNow(), c = list[i], n = list[i + 1], left = n ? n.at - t : 0;
  const mm = Math.floor(left), ss = Math.floor((left - mm) * 60), late = S.settings.delay;
  el.innerHTML = `<div class="stack wide"><div class="nowbox"><div class="row between"><span class="pill">${c ? 'NOW' : 'STARTING SOON'}</span><span class="clock num">${timeText(now())}</span></div>
    <h1 style="margin:18px 0 10px">${c ? esc(c.title) : 'Welcome!'}</h1><p style="font-size:22px">${c ? esc(c.note) : ''}</p></div>
    ${n ? `<div class="panel row between"><div><span class="dim">Next at ${clockText(n.at + late)}</span><h2 style="font-size:32px">${esc(n.title)}</h2></div>${left < 100 ? `<div class="clock num">${mm}:${String(ss).padStart(2, '0')}</div>` : ''}</div>` : ''}
    <div class="row between"><p class="dim">${late ? `Running ${late > 0 ? late + ' minutes late' : -late + ' minutes early'}. Times below are adjusted.` : 'On schedule'}</p><div class="row noprint"><button class="small go" id="edit">Edit program</button><button class="ghost small" data-d="-5">5 min earlier</button><button class="ghost small" data-d="5">5 min later</button>${late ? '<button class="ghost small" data-d="0">Back on schedule</button>' : ''}</div></div>
    <ol class="plist">${list.map((p, k) => `<li class="${k < i ? 'past' : k === i ? 'cur' : ''}"><b class="num">${clockText(p.at + late)}</b><span><b>${esc(p.title)}</b><br><span class="dim">${esc(p.note)}</span></span></li>`).join('')}</ol></div>`;
  $('#edit').onclick = () => { startEdit(program(true)); renderEdit(el); scrollTo(0, 0); };
  $$('[data-d]').forEach(b => b.onclick = () => send('set', { key: 'delay', value: +b.dataset.d ? late + +b.dataset.d : 0 }));
  clearInterval(tick); tick = setInterval(() => { if (!ed && !el.matches(':active') && $('#modal').hidden) this.render(el); }, 1000);
}, leave() { clearInterval(tick); ed = null; } };

/* The whole program on one page, for the screen or for printing */
const KINDS = [[/ice breaker|quiz/i, 'quiz', 'Quiz'], [/raffle|main prize/i, 'raffle', 'Raffle'], [/bingo/i, 'bingo', 'Bingo'], [/award/i, 'awards', 'Awards'], [/kids/i, 'videos', 'Kids'], [/game/i, 'videos', 'Game'], [/performance/i, 'performance', 'Show'], [/dinner|photo/i, 'photos', 'Dinner'], [/regist/i, 'register', 'Arrival']];
P.flow = { title: 'Program Flow', render(el) {
  const { list, i } = programNow(), late = S.settings.delay, notes = store.get('notes', false);
  el.innerHTML = `<div class="flowhead"><div><h1>Program Flow</h1><p class="dim">${late ? `Times adjusted, running ${Math.abs(late)} minutes ${late > 0 ? 'late' : 'early'}` : clockText(list[0] ? list[0].at : 0) + ' to ' + clockText(list.length ? list[list.length - 1].at : 0)}</p></div>
    <div class="row noprint"><button class="ghost small" id="fn">${notes ? 'Hide emcee notes' : 'Show emcee notes'}</button><button class="ghost small" id="fe">Edit program</button><button class="ghost small" id="fp">Print</button></div></div>
  ${list.some(p => isShow(p.title)) ? '' : '<div class="panel row between noprint" style="margin-bottom:16px"><p>The team performances are not in your program.</p><button class="go" id="fadd">Add them</button></div>'}
  <ol class="flow ${notes ? 'notes' : ''}">${list.map((p, k) => { const m = KINDS.find(x => x[0].test(p.title)); return `<li class="${k < i ? 'past' : k === i ? 'cur' : ''} ${m && m[1] === 'raffle' ? 'thin' : ''}"><span class="t num">${clockText(p.at + late)}</span><span class="b"><b>${m ? `<a href="#/${m[1]}" data-go="${esc(p.title)}">${esc(p.title)}</a>` : esc(p.title)}</b>${notes && p.note ? `<span class="n">${esc(p.note)}</span>` : ''}</span>${m ? `<span class="k k-${m[1]}">${m[2]}</span>` : ''}</li>`; }).join('')}</ol>`;
  $$('[data-go]').forEach(a => a.onclick = () => { const t = plain(a.dataset.go), r = S.settings.rounds.find(x => t === plain(x.name) || t.startsWith(plain(x.name) + ':')); if (r) wantRound = r.id; const v = gameList().find(x => plain(x.name) === t); if (v) vsel = v.id; });
  $('#fn').onclick = () => { store.set('notes', !notes); this.render(el); }; $('#fp').onclick = () => print(); if ($('#fadd')) $('#fadd').onclick = () => { send('set', { key: 'flow', value: S.settings.flow.concat(defaultSettings().flow.filter(l => /\| Performance \d/.test(l))).sort((a, b) => hhmm(a) - hhmm(b)) }); toast('Team performances added'); this.render(el); }; $('#fe').onclick = () => { wantEdit = true; location.hash = '#/program'; };
  clearInterval(tick); tick = setInterval(() => { if (programNow().i !== i && !el.matches(':active')) this.render(el); }, 2000);
}, leave() { clearInterval(tick); } };

/* Game videos: show everyone how a game is played */
let vsel = '', vedit = false, vdraft = null;
function gameList() {
  const v = S.settings.videos, base2 = S.games.map(g => ({ id: g.id, name: g.name })).concat([1, 2].map(n => ({ id: 'K' + n, name: `Kids' Game ${n}` })));
  const out = base2.map(b => Object.assign({ url: '', how: '' }, v.find(x => x.id === b.id), /^G/.test(b.id) ? { name: b.name } : {}, { id: b.id })).map(x => Object.assign({}, x, { name: x.name || base2.find(b => b.id === x.id).name }));
  return out.concat(v.filter(x => !base2.some(b => b.id === x.id)));
}
const looksTall = url => /\/(reel|reels|shorts)\/|\/share\/r\/|tiktok\.com/i.test(url);
const isTall = g => typeof g.tall === 'boolean' ? g.tall : looksTall(g.url);
/* The video is laid out at its real shape, then scaled so that all of it fits. */
function fitVideo() {
  const box = $('.screen'), f = box && $('iframe', box); if (!f) return;
  const w = +f.dataset.w, h = +f.dataset.h, k = Math.min(box.clientWidth / w, box.clientHeight / h);
  f.style.cssText = `width:${w}px;height:${h}px;left:${(box.clientWidth - w * k) / 2}px;top:${(box.clientHeight - h * k) / 2}px;transform:scale(${k})`;
}
addEventListener('resize', fitVideo); document.addEventListener('fullscreenchange', () => setTimeout(fitVideo, 60));
function player(url, tall) {
  let u; try { u = new URL(url.trim()); } catch (e) { return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  const h = u.hostname.replace(/^(www|m|web)\./, ''), vw = tall ? 450 : 1280, vh = tall ? 800 : 720, frame = (s, extra) => `<iframe data-w="${vw}" data-h="${vh + (extra || 0)}" src="${esc(s)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="Game video"></iframe>`; let m;
  if (h === 'youtu.be') m = /^\/([\w-]{11})/.exec(u.pathname); else if (/(^|\.)youtube(-nocookie)?\.com$/.test(h)) m = /^\/(?:shorts|embed|live)\/([\w-]{11})/.exec(u.pathname) || /^([\w-]{11})/.exec(u.searchParams.get('v') || '');
  if (m) return frame(`https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&playsinline=1`);
  if (h === 'drive.google.com') { m = /\/file\/d\/([\w-]{15,})/.exec(u.pathname) || /^([\w-]{15,})$/.exec(u.searchParams.get('id') || ''); if (m) return frame(`https://drive.google.com/file/d/${m[1]}/preview`); }
  if (h === 'tiktok.com') { m = /\/video\/(\d+)/.exec(u.pathname); if (m) return frame(`https://www.tiktok.com/player/v1/${m[1]}`); }
  if (h === 'facebook.com' || h === 'fb.watch') return frame(`https://www.facebook.com/plugins/video.php?show_text=false&width=${vw}&height=${vh}&href=` + encodeURIComponent(u.href));
  if (h === 'instagram.com') { m = /\/(?:reel|reels|p|tv)\/([\w-]+)/.exec(u.pathname); if (m) return frame(`https://www.instagram.com/reel/${m[1]}/embed/`, tall ? 180 : 0); }
  if (h === 'vimeo.com') { m = /^\/(\d+)/.exec(u.pathname); if (m) return frame(`https://player.vimeo.com/video/${m[1]}`); }
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return `<video src="${esc(u.href)}" controls playsinline></video>`;
  return '';
}
P.videos = { title: 'Game Videos', render(el) {
  const list = gameList(); if (!list.some(x => x.id === vsel)) vsel = list[0].id; const g = list.find(x => x.id === vsel), at = list.indexOf(g);
  if (vedit) {
    if (vdraft) list.splice(0, list.length, ...vdraft);
    el.innerHTML = `<form id="vf" class="stack wide"><div class="row between"><h1>Edit game videos</h1><div class="row"><button class="go">Save</button><button type="button" class="ghost" id="vc">Cancel</button></div></div>
      <p>Paste a link from YouTube, Google Drive, TikTok, Facebook or Instagram. For Google Drive, share the video as Anyone with the link.</p>
      <div class="elist">${list.map(x => `<div class="vrow"><input data-vn="${esc(x.id)}" value="${esc(x.name)}" aria-label="Game name"><input data-vu="${esc(x.id)}" value="${esc(x.url)}" placeholder="Video link" aria-label="Video link"><textarea data-vh="${esc(x.id)}" rows="2" placeholder="How to play (optional)" aria-label="How to play">${esc(x.how)}</textarea></div>`).join('')}</div>
      <div class="row"><button type="button" class="ghost" id="va">Add another game</button><button class="go">Save</button></div></form>`;
    const read = () => list.map(x => ({ id: x.id, name: cleanText($(`[data-vn="${x.id}"]`).value), url: $(`[data-vu="${x.id}"]`).value.trim().slice(0, 500), how: $(`[data-vh="${x.id}"]`).value.trim().slice(0, 600) })).map((n, i) => typeof list[i].tall === 'boolean' && list[i].url === n.url ? Object.assign(n, { tall: list[i].tall }) : n);
    const save = () => { const v = read().filter(x => /^[GK]\d$/.test(x.id) || x.name), ops = [['set', { key: 'videos', value: v }]]; S.games.forEach(y => { const n = v.find(x => x.id === y.id); if (n && n.name && n.name !== y.name) ops.push(['game', { id: y.id, name: n.name }]); }); sendAll(ops); };
    $('#vf').onsubmit = e => { e.preventDefault(); vedit = false; save(); toast('Game videos saved'); this.render(el); };
    $('#vc').onclick = () => { vedit = false; this.render(el); };
    $('#va').onclick = () => { const id = 'X' + uid(), v = read().concat({ id, name: '', url: '', how: '' }); vdraft = v; this.render(el); $(`[data-vn="${id}"]`).focus(); };
    return;
  }
  const tall = isTall(g), p = g.url ? player(g.url, tall) : '';
  el.innerHTML = `<div class="vids"><div class="stack"><button class="ghost" id="ve">Edit videos</button><div class="vlist">${list.map(x => `<button data-v="${esc(x.id)}" class="${x.id === vsel ? 'on' : ''}">${esc(x.name)}${x.url ? '' : '<small>No video yet</small>'}</button>`).join('')}</div></div>
    <div class="vmain ${tall && p ? 'tall' : ''}"><div class="vtext"><h1>${esc(g.name)}</h1>${g.how ? `<p class="how">${esc(g.how).replace(/\n/g, '<br>')}</p>` : ''}</div>
    ${p ? `<div class="screen">${p}</div>` : `<div class="screen none"><p>${g.url ? 'This link cannot play inside the page.' : 'No video yet. Tap Edit videos and paste a link.'}</p></div>`}
    <div class="row between vbtn">${p ? `<button id="vbig">Full screen video</button><button class="ghost" id="vshape">${tall ? 'Use wide player' : 'Use tall player'}</button>` : ''}${/^https?:/i.test(g.url) ? `<a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">Open video in a new tab</a>` : '<span></span>'}<div class="row"><button class="ghost" id="vp" ${at ? '' : 'disabled'}>Previous game</button><button class="ghost" id="vx" ${at < list.length - 1 ? '' : 'disabled'}>Next game</button></div></div></div></div>`;
  fitVideo();
  if (p) { $('#vbig').onclick = () => { const b = $('.screen'); if (b.requestFullscreen) b.requestFullscreen().catch(() => {}); };
    $('#vshape').onclick = () => { const v = gameList().map(x => x.id === vsel ? Object.assign({}, x, { tall: !tall }) : x); send('set', { key: 'videos', value: v }); this.render(el); }; }
  this.key = vsel + g.url + g.how + g.name + tall;
  $$('[data-v]').forEach(b => b.onclick = () => { vsel = b.dataset.v; this.render(el); }); $('#ve').onclick = () => { vedit = true; vdraft = null; this.render(el); };
  $('#vp').onclick = () => { vsel = list[at - 1].id; this.render(el); }; $('#vx').onclick = () => { vsel = list[at + 1].id; this.render(el); };
}, update(el) { if (vedit) return; const g = gameList().find(x => x.id === vsel); if (!g || this.key !== vsel + g.url + g.how + g.name + isTall(g)) this.render(el); }, leave() { vedit = false; vdraft = null; } };

/* Ice breaker quiz: Set 1 and Set 2, then the two winners meet in the final */
let qview = '', qdraft = null, qpart = 's1', qEnd = 0, qInt = 0;
const SETS = { s1: 'Set 1', s2: 'Set 2', f: 'Final Round' };
P.quiz = { title: 'Ice Breaker Quiz', render(el) {
  const z = clone(S.settings.quiz), Q = S.settings.quizQs, put = () => send('set', { key: 'quiz', value: z });
  const sides = k => k === 's1' ? [0, 1] : k === 's2' ? [2, 3] : [z.win.s1, z.win.s2], nm = i => i === null || i === undefined ? '?' : esc(z.teams[i].name);
  clearInterval(qInt);
  if (qview === 'edit') {
    const D = qdraft || (qdraft = clone(Q)), parts = [['s1', 'Set 1'], ['s2', 'Set 2'], ['f', 'Final Round'], ['tie', 'Tie-breakers']], cur = D[qpart];
    el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Edit questions</h1><div class="row"><button class="go" data-qsave>Save questions</button><button class="ghost" id="qc">Cancel</button></div></div>
      <div class="tabs">${parts.map(p => `<button data-qp="${p[0]}" class="${p[0] === qpart ? 'on' : ''}">${p[1]} (${D[p[0]].length})</button>`).join('')}</div>
      <p>${qpart === 'tie' ? 'These are used only when two teams have the same score.' : 'Every question here is asked, from top to bottom.'} The answers show on this page, so keep it off the big screen.</p>
      <div class="elist">${cur.map((x, i) => `<div class="qrow"><b class="num">${i + 1}</b><input data-qq="${i}" value="${esc(x[0])}" placeholder="Question" aria-label="Question ${i + 1}"><input data-qan="${i}" value="${esc(x[1])}" placeholder="Answer" aria-label="Answer ${i + 1}"><button class="ghost small" data-qu="${i}" ${i ? '' : 'disabled'}>Move up</button><button class="small" data-qd="${i}">Remove</button></div>`).join('')}</div>
      <div class="row"><button class="ghost" id="qadd">Add a question</button><button class="go" data-qsave>Save questions</button></div></div>`;
    const again = f => { const y = scrollY; this.render(el); scrollTo(0, y); if (f && $(f)) $(f).focus(); };
    $$('[data-qp]').forEach(b => b.onclick = () => { qpart = b.dataset.qp; this.render(el); });
    $$('[data-qq]').forEach(x => x.oninput = () => { cur[x.dataset.qq][0] = x.value; }); $$('[data-qan]').forEach(x => x.oninput = () => { cur[x.dataset.qan][1] = x.value; });
    $$('[data-qd]').forEach(b => b.onclick = () => { cur.splice(+b.dataset.qd, 1); again(); }); $$('[data-qu]').forEach(b => b.onclick = () => { const i = +b.dataset.qu; [cur[i - 1], cur[i]] = [cur[i], cur[i - 1]]; again(); });
    $('#qadd').onclick = () => { cur.push(['', '']); again(`[data-qq="${cur.length - 1}"]`); };
    $('#qc').onclick = () => { qview = ''; qdraft = null; this.render(el); };
    $$('[data-qsave]').forEach(b => b.onclick = () => {
      const v = {}; for (const p of parts) { v[p[0]] = D[p[0]].map(x => [x[0].trim(), x[1].trim()]).filter(x => x[0] || x[1]); const i = v[p[0]].findIndex(x => !x[0] || !x[1]);
        if (i >= 0) { D[p[0]] = v[p[0]]; qpart = p[0]; this.render(el); return toast(`${p[1]}, number ${i + 1} needs ${v[p[0]][i][0] ? 'an answer' : 'a question'}`); } if (!v[p[0]].length) { qpart = p[0]; this.render(el); return toast(`${p[1]} needs at least one question`); } }
      qview = ''; qdraft = null; send('set', { key: 'quizQs', value: v }); toast('Questions saved'); this.render(el); scrollTo(0, 0); });
    return;
  }
  if (qview === 'teams') {
    const here = S.guests.filter(g => g.at && g.type !== 'Kid'), n = store.get('qsize', 5);
    el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Quiz teams</h1><div class="row"><button class="go" id="qs">Save teams</button><button class="ghost" id="qc">Cancel</button></div></div>
      <div class="panel row"><label style="display:flex;gap:10px;align-items:center">Members per team<select id="qn" style="margin:0;width:90px">${[4, 5, 6].map(k => `<option ${k === n ? 'selected' : ''}>${k}</option>`).join('')}</select></label><button id="qr" ${here.length < 4 ? 'disabled' : ''}>Pick members at random</button><p class="dim">${here.length < 4 ? 'Available when guests have registered.' : `Picks from ${here.length} registered adults and students, mixing the 4 color teams.`}</p></div>
      <div class="cols">${z.teams.map((t, i) => `<section class="panel stack"><label>Team name<input data-qt="${i}" value="${esc(t.name)}"></label><label>Members, one per line<textarea data-qm="${i}" rows="6">${esc(t.members.join('\n'))}</textarea></label></section>`).join('')}</div></div>`;
    $('#qc').onclick = () => { qview = ''; this.render(el); }; $('#qn').onchange = e => { store.set('qsize', +e.target.value); };
    $('#qr').onclick = () => { const size = +$('#qn').value, by = [0, 1, 2, 3, 4].map(g => mix(here.filter(x => x.group === g))), out = [[], [], [], []]; let k = 0;      // deal like cards, color by color
      const deck = by.flat(); const want = Math.min(size * 4, deck.length), pickd = []; while (pickd.length < want) { for (const b of by) if (b.length && pickd.length < want) pickd.push(b.pop()); }
      pickd.sort((a, b) => a.group - b.group).forEach(p => out[k++ % 4].push(p.name)); $$('[data-qm]').forEach(t => { t.value = out[t.dataset.qm].join('\n'); }); };
    $('#qs').onclick = () => { $$('[data-qt]').forEach(x => { z.teams[x.dataset.qt] = { name: cleanText(x.value) || 'Team ' + (+x.dataset.qt + 1), members: $(`[data-qm="${x.dataset.qt}"]`).value.split('\n').map(cleanText).filter(Boolean) }; }); qview = ''; put(); this.render(el); };
    return;
  }
  if (z.set) {
    const k = z.set, pair = sides(k), list = z.inTie ? Q.tie : Q[k], item = list[(z.inTie ? z.tie : z.q) % list.length], sc = z.score[k], last = z.inTie || z.q >= Q[k].length - 1, done = z.win[k] !== null;
    if (done) {
      el.innerHTML = `<div class="reveal"><p style="font-size:28px">${k === 'f' ? 'Ice Breaker Champion' : `${SETS[k]} winner`}</p><div class="winner">${nm(z.win[k])}</div><p style="font-size:26px">${nm(pair[0])} ${sc[0]}, ${nm(pair[1])} ${sc[1]}</p>${z.teams[z.win[k]].members.length ? `<p style="font-size:21px;max-width:900px">${z.teams[z.win[k]].members.map(esc).join(', ')}</p>` : ''}</div><div class="row" style="justify-content:center"><button class="big" id="qhome">${k === 'f' ? 'Finish' : 'Continue'}</button><button class="ghost" id="qund">Back to the last question</button></div>`;
      $('#qhome').onclick = () => { z.set = ''; put(); }; $('#qund').onclick = () => { z.win[k] = null; put(); }; return;
    }
    el.innerHTML = `<div class="quiz"><div class="row between"><span class="pill">${SETS[k]}</span><b style="font-size:22px">${z.inTie ? 'Tie-breaker' : `Question ${z.q + 1} of ${Q[k].length}`}</b><button class="ghost small" id="qx">All sets</button></div>
      <div class="ques"><h1>${esc(item[0])}</h1><div class="ans">${z.open ? esc(item[1]) : `<span id="qsec">&nbsp;</span>`}</div></div>
      <div class="vs">${[0, 1].map(i => `<div class="qteam"><h2>${nm(pair[i])}</h2><b class="num">${sc[i]}</b><div class="row" style="justify-content:center"><button class="go" data-up="${i}">Correct +1</button><button class="ghost" data-dn="${i}" ${sc[i] ? '' : 'disabled'} aria-label="Take one point from ${nm(pair[i])}">−1</button></div></div>`).join('')}</div>
      <div class="row" style="justify-content:center"><button class="ghost" id="qt">Start 10-second timer</button><button class="big" id="qa">${z.open ? 'Hide answer' : 'Show answer'}</button><button class="big ghost" id="qnx">${last ? (sc[0] === sc[1] ? 'Tie-breaker question' : 'Show winner') : 'Next question'}</button></div></div>`;
    $$('[data-up]').forEach(b => b.onclick = () => { sc[b.dataset.up]++; z.open = true; qEnd = 0; beep(784, .2, .2); beep(1047, .3, .2, 'triangle', .12); put(); }); $$('[data-dn]').forEach(b => b.onclick = () => { sc[b.dataset.dn]--; put(); });
    $('#qa').onclick = () => { z.open = !z.open; qEnd = 0; put(); }; $('#qx').onclick = () => { z.set = ''; qEnd = 0; put(); };
    $('#qnx').onclick = () => { qEnd = 0; if (!last) z.q++; else if (sc[0] === sc[1]) { if (z.inTie) z.tie++; z.inTie = true; } else { if (z.inTie) z.tie++; z.win[k] = pair[sc[0] > sc[1] ? 0 : 1]; if (k !== 'f' && z.win.f === null) z.score.f = [0, 0]; } z.open = false; const w = z.win[k] !== null; put(); if (w) { fanfare(); confetti(); } };
    const show2 = () => { const s = $('#qsec'); if (!s || !qEnd) return; const left = Math.ceil((qEnd - Date.now()) / 1000); if (left !== show2.p && left > 0) beep(left < 4 ? 900 : 600, .08, .15, 'square'); show2.p = left; s.textContent = left > 0 ? left : 'Time is up!'; if (left <= 0) { qEnd = 0; beep(200, .5, .3, 'sawtooth'); clearInterval(qInt); } };
    $('#qt').onclick = () => { qEnd = Date.now() + 10000; show2.p = 0; clearInterval(qInt); qInt = setInterval(show2, 120); show2(); }; if (qEnd) qInt = setInterval(show2, 120);
    return;
  }
  const card = (k, ok) => { const p = sides(k), w = z.win[k]; return `<section class="panel stack qset ${k}"><h2>${SETS[k]}</h2><div class="qlines">${p.map((t, i) => `<div class="qline ${w !== null && w === t ? 'won' : ''}"><div><b>${t === null ? `Winner of Set ${i + 1}` : nm(t)}</b>${t !== null && z.teams[t].members.length && k !== 'f' ? `<small>${z.teams[t].members.map(esc).join(', ')}</small>` : ''}</div><span class="num">${w !== null || z.score[k].some(Boolean) ? z.score[k][i] : ''}</span></div>`).join('')}</div><button class="${w === null ? 'big' : 'ghost'}" data-set="${k}" ${ok ? '' : 'disabled'}>${w === null ? 'Start' : 'Play again'}</button></section>`; };
  el.innerHTML = `<div class="stack wide"><div class="row between"><div><h1>Ice Breaker Quiz</h1><p>The winners of Set 1 and Set 2 meet in the final round.</p></div><div class="row"><button class="ghost" id="qte">Teams</button><button class="go" id="qed">Edit questions</button><button class="ghost" id="qre">Start over</button></div></div>
    <div class="bracket">${card('s1', true)}${card('s2', true)}${card('f', z.win.s1 !== null && z.win.s2 !== null)}</div></div>`;
  $$('[data-set]').forEach(b => b.onclick = () => { const k = b.dataset.set, go = () => { z.set = k; z.q = 0; z.open = false; z.inTie = false; z.score[k] = [0, 0]; z.win[k] = null; if (k !== 'f') { z.win.f = null; z.score.f = [0, 0]; } put(); }; if (z.win[k] !== null || z.score[k].some(Boolean)) ask(`Play ${SETS[k]} again?`, 'Its score will start from zero.', 'Play again', go); else go(); });
  $('#qte').onclick = () => { qview = 'teams'; this.render(el); }; $('#qed').onclick = () => ask('Open the questions?', 'The answers will show on this screen.', 'Open', () => { qview = 'edit'; this.render(el); });
  $('#qre').onclick = () => ask('Start the quiz over?', 'All quiz scores will be cleared. Teams and questions stay.', 'Start over', () => send('set', { key: 'quiz', value: Object.assign(freshQuiz(), { teams: z.teams }) }));
}, update(el) { if (qview) return; const k = JSON.stringify([S.settings.quiz, S.settings.quizQs]); if (k === this.key) return; this.key = k; this.render(el); }, enter() { qview = ''; qdraft = null; this.key = ''; }, leave() { clearInterval(qInt); qEnd = 0; qview = ''; qdraft = null; } };

/* Timer */
let tEnd = 0, tLeft = 60000, tInt;
P.timer = { title: 'Game timer', render(el) {
  el.innerHTML = `<div class="stack wide" style="text-align:center"><div class="timer" id="tt"></div><div class="row" style="justify-content:center"><button class="big go" id="tgo">Start</button><button class="big ghost" id="trs">Stop</button></div>
  <div class="row" style="justify-content:center">${[30, 60, 120, 180, 240, 300, 600].map(s => `<button class="ghost" data-s="${s}">${s < 60 ? s + ' sec' : s / 60 + ' min'}</button>`).join('')}</div><p class="dim">Performances are up to 5 minutes each.</p></div>`;
  const show = () => { const ms = tEnd ? Math.max(0, tEnd - Date.now()) : tLeft, s = Math.ceil(ms / 1000); $('#tt').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); $('#tgo').textContent = tEnd ? 'Pause' : 'Start';
    if (tEnd && s <= 5 && s !== show.p && s > 0) beep(880, .12, .2, 'square'); show.p = s; if (tEnd && !ms) { tEnd = 0; tLeft = store.get('tset', 60) * 1000; [0, .25, .5].forEach(a => beep(440, .22, .3, 'sawtooth', a)); $('#tgo').textContent = 'Start'; } };
  $$('[data-s]').forEach(b => b.onclick = () => { store.set('tset', +b.dataset.s); tEnd = 0; tLeft = b.dataset.s * 1000; show(); });
  $('#tgo').onclick = () => { beep(600, .05); if (tEnd) { tLeft = Math.max(0, tEnd - Date.now()); tEnd = 0; } else tEnd = Date.now() + tLeft; show(); };
  $('#trs').onclick = () => { tEnd = 0; tLeft = store.get('tset', 60) * 1000; show(); };
  clearInterval(tInt); tInt = setInterval(show, 100); show();
}, update() {}, leave() { clearInterval(tInt); } };

/* Photos */
P.photos = { title: 'Family photos', render(el) {
  const f = photoFamilies(S), done = S.settings.photoDone, next = f.filter(x => !done[x]);
  el.innerHTML = `<div class="stack wide"><div class="nowbox"><span class="pill">NOW POSING</span><h1 style="margin-top:14px">${next[0] ? esc(next[0]) : 'All families are done'}</h1>${next[0] ? `<p style="font-size:20px;margin-top:10px">${S.guests.filter(g => g.family === next[0]).map(g => esc(g.name)).join(', ')}</p>` : ''}${next[1] ? `<p style="font-size:24px;margin-top:10px">Please get ready: ${esc(next[1])}</p>` : ''}</div>
  <div class="stack" style="gap:8px">${f.map((x, i) => `<div class="fam ${done[x] ? 'done' : ''}"><h2>${i + 1}</h2><span><b>${esc(x)}</b> <span class="dim">${S.guests.filter(g => g.family === x).length || ''}</span></span><span class="row"><button class="ghost small" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move ${esc(x)} up">Move up</button><button class="small ${done[x] ? 'ghost' : 'go'}" data-ok="${i}">${done[x] ? 'Not done' : 'Done'}</button></span></div>`).join('')}</div></div>`;
  $$('[data-ok]').forEach(b => b.onclick = () => { const x = f[b.dataset.ok]; send('photo', { family: x, done: !done[x] }); });
  $$('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up, a = f.slice(); [a[i - 1], a[i]] = [a[i], a[i - 1]]; send('set', { key: 'photoOrder', value: a }); });
} };

/* Awarding */
let step = 0, cons = false;
const TITLES = ['Champion', '1st Runner-Up', '2nd Runner-Up', '3rd Runner-Up'];
P.awards = { title: 'Awarding', render(el) {
  if (spinning) return;
  const st = standings(S), pf = performanceResults(S), set = S.settings; let h, btn = 'Next', prev = step > 0;
  if (cons) {
    const c = set.consequences;
    h = `<div class="wheelbox" style="width:min(50vh,86vw);min-width:270px"><div class="wheelwrap"><canvas id="cw" width="900" height="900" role="img" aria-label="Consequence wheel"></canvas></div><div class="now" id="cn">Consequence for ${G(st.rows[3].group)}</div></div>`; btn = 'Spin';
  } else if (step === 0) {
    const w = []; if (!pf.complete) w.push('Performance points are not included yet. Every judge must score all 4 teams. If a judge is absent, remove one on the Performance page.'); if (pf.tie) w.push('Two teams are tied for Best Performance. Ask the judges to adjust a score.');
    if (st.missing.length) w.push('Missing points: ' + st.missing.join(', ') + '.'); if (st.tie) w.push('There is a tie to settle in Scoring first.');
    h = `<h1 style="font-size:clamp(50px,9vw,120px)">Awarding</h1><p style="font-size:24px" class="dim">Team awards, then Best Performance</p>${w.length ? `<div class="panel stack" style="text-align:left"><h3>Check before you start</h3>${w.map(x => `<p>${esc(x)}</p>`).join('')}</div>` : ''}`; btn = 'Start awarding';
  } else if (step === 9) { h = `<p style="font-size:32px">And the Best Performance goes to…</p>`; btn = 'Reveal'; }
  else if (step === 10) { const w = pf.ranked[0]; h = `<p style="font-size:28px">Best Performance</p><div class="winner" style="font-size:clamp(60px,12vw,170px)">${w ? G(w.group) : 'No scores yet'}</div>${w ? `<p style="font-size:24px">Judges' average: ${w.avg} out of 100${set.performancePrize ? '. Prize: ' + esc(set.performancePrize) : ''}</p>` : ''}`; }
  else { const k = 3 - Math.floor((step - 1) / 2), open = step % 2 === 0, r = st.rows[k];
    if (!open) { h = `<p style="font-size:30px">Our</p><h1 style="font-size:clamp(46px,8vw,104px)">${TITLES[k]}</h1><p style="font-size:30px">is…</p>`; btn = 'Reveal'; }
    else h = `<p style="font-size:30px">${TITLES[k]}</p><div class="winner" ${k ? '' : 'style="font-size:clamp(60px,12vw,170px)"'}>${G(r.group)}</div><p style="font-size:26px">${r.perf ? `${r.games} game points + ${r.perf} performance points = <b>${r.total}</b>` : `${r.total} points`}</p><p style="font-size:26px">Prize: ${esc(set.teamPrizes[k])}</p>${k === 3 ? '<button class="ghost" id="cons">Spin their consequence 🤣</button>' : ''}`; }
  el.innerHTML = `<div class="reveal">${h}</div><div class="row" style="justify-content:center;margin-top:20px">${cons ? '<button class="ghost" id="cb">Back to awarding</button>' : prev ? '<button class="ghost" id="pv">Back</button>' : ''}${step < 10 || cons ? `<button class="big" id="nx">${btn}</button>` : ''}</div>`;
  if (cons) { const cv = $('#cw'), c = set.consequences; drawWheel(cv, c, angle.v); $('#cb').onclick = () => { cons = false; this.render(el); };
    $('#nx').onclick = async () => { if (spinning || !c.length) return; spinning = true; $('#nx').disabled = $('#cb').disabled = true; const i = rand(c.length); await spinWheel(cv, c, i, 6, n => { if ($('#cn')) $('#cn').textContent = n; }); if (current !== 'awards') return; spinning = false; if ($('#cb')) $('#nx').disabled = $('#cb').disabled = false; fanfare(); confetti(); }; return; }
  if ($('#pv')) $('#pv').onclick = () => { step--; this.render(el); };
  if ($('#cons')) $('#cons').onclick = () => { cons = true; this.render(el); };
  if ($('#nx')) $('#nx').onclick = () => { step++; this.render(el); if (step > 1 && step % 2 === 0) { fanfare(); confetti(); } if ($('#nx')) $('#nx').focus(); };
}, update(el) { if (!cons) this.render(el); }, enter() { step = 0; cons = false; } };

/* Photo slideshow, from a Google Drive folder or from this computer */
const show = { ids: [], at: -1, url: {}, on: false, own: [], run: 0, t: 0, poll: 0, idle: 0 };
async function askSheet(body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
  try { const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ pin }, body)), signal: ctl.signal }); return await r.json(); }
  finally { clearTimeout(t); }
}
const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const k = rand(i + 1); [a[i], a[k]] = [a[k], a[i]]; } return a; };
async function photoUrl(id) {
  if (show.url[id]) return show.url[id];
  if (id.startsWith('own')) return show.own[+id.slice(3)];
  const key = 'photo-cache/' + id; let blob = null, box = null;
  try { box = await caches.open('chiombon-photos'); const hit = await box.match(key); if (hit) blob = await hit.blob(); } catch (e) {}
  if (!blob) {
    const d = await askSheet({ photo: id }); if (!d.ok) throw new Error(d.message || d.error);
    const raw = atob(d.data), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    blob = new Blob([b], { type: d.type }); try { if (box) await box.put(key, new Response(blob)); } catch (e) {}
  }
  return show.url[id] = URL.createObjectURL(blob);
}
async function photoList(fresh) {
  try { const d = await askSheet({ photos: fresh ? 'fresh' : 'list' }); if (d.ok) { store.set('photoIds', d.photos); return d.photos; } if (d.error === 'photos') throw new Error(d.message);
    throw new Error('The photo list could not be loaded. Update Code.txt in Apps Script, run setup again and deploy a new version.'); }
  catch (e) { const old = store.get('photoIds', []); if (old.length && status === 'off') return old; throw e; }
}
const folderId = v => { const m = /folders\/([\w-]{15,})/.exec(v) || /[?&]id=([\w-]{15,})/.exec(v) || /^([\w-]{15,})$/.exec(v.trim()); const k = /[?&]resourcekey=([\w-]+)/.exec(v); return m ? m[1] + (k ? '|' + k[1] : '') : ''; };
function stopShow() { show.on = false; show.run++; clearTimeout(show.t); clearInterval(show.poll); clearTimeout(show.idle); document.body.classList.remove('showing', 'quiet-ui'); if (show.lock) { show.lock.release().catch(() => {}); show.lock = null; } }
P.slides = { title: 'Photo Slideshow', render(el) {
  if (show.on) return; const f = S.settings.slideFolder;
  el.innerHTML = `<div class="stack wide" style="max-width:760px;margin:0 auto"><h1>Photo slideshow</h1>
  <section class="panel stack"><h2>From Google Drive</h2><p>Open your photo folder in Google Drive, copy its link from the address bar, and paste it here.</p>
    <label>Folder link<input id="sl" value="${f ? 'https://drive.google.com/drive/folders/' + esc(f.replace('|', '?resourcekey=')) : ''}" placeholder="https://drive.google.com/drive/folders/..."></label>
    <div class="row"><button class="big go" id="sgo">Start slideshow</button></div><p id="smsg" class="gold" role="status">${codeOld ? OLD_CODE : ''}</p>
    <p class="dim">The folder can stay private. New photos added during the party appear within a few minutes.</p></section>
  <section class="panel stack"><h2>From this computer</h2><p>Use this if the internet is slow. The photos stay on this device.</p><label>Choose photos<input type="file" id="sown" accept="image/*" multiple></label></section>
  <div class="row"><label style="display:flex;gap:10px;align-items:center">Seconds per photo<input type="number" id="ssec" min="3" max="60" value="${store.get('slideSec', 6)}" style="width:86px;margin:0"></label><label class="check"><input type="checkbox" id="smix" ${store.get('slideMix', true) ? 'checked' : ''}> Mixed order</label></div></div>`;
  $('#ssec').onchange = e => { const v = Math.max(3, Math.min(60, +e.target.value || 6)); e.target.value = v; store.set('slideSec', v); }; $('#smix').onchange = e => store.set('slideMix', e.target.checked);
  const msg = m => { if ($('#smsg')) $('#smsg').textContent = m; };
  $('#sgo').onclick = async () => {
    if (!ONLINE) return msg('Connect the Google Sheet first, or choose photos from this computer.');
    const id = folderId($('#sl').value); if (/photos\.(google|app)/.test($('#sl').value)) return msg('That is a Google Photos link. Please put the photos in a Google Drive folder and use that link.'); if (/\/file\/d\//.test($('#sl').value)) return msg('That link is for one photo. Please open the folder and copy its link.'); if (!id) return msg('That does not look like a Google Drive folder link.'); if (codeOld) return msg(OLD_CODE);
    const b = $('#sgo'); b.disabled = true; msg('Looking for photos. This can take a minute the first time.');
    try {
      if (id !== S.settings.slideFolder) { send('set', { key: 'slideFolder', value: id }); for (let k = 0; k < 60 && outbox.length; k++) await new Promise(r => setTimeout(r, 400)); if (outbox.length) throw new Error('The folder link could not be saved. Check the internet and try again.'); }
      const ids = await photoList(true); if (current !== 'slides') return; if (!ids.length) throw new Error('No photos were found in that folder.'); startShow(ids, true);
    } catch (e) { msg(e.name === 'AbortError' || e instanceof TypeError ? 'No answer from the Sheet. Check the internet and try again.' : e.message); } if ($('#sgo')) $('#sgo').disabled = false;
  };
  $('#sown').onchange = e => { const files = [...e.target.files]; if (!files.length) return; show.own.forEach(u => URL.revokeObjectURL(u)); show.own = files.map(x => URL.createObjectURL(x)); startShow(files.map((_, i) => 'own' + i), false); };
}, update(el) { if (!show.on && !typing(el) && !($('#sgo') && $('#sgo').disabled)) this.render(el); }, leave: stopShow };
function startShow(ids, drive) {
  const el = $('#page'), run = ++show.run; show.on = true; show.ids = store.get('slideMix', true) ? mix(ids) : ids.slice(); show.at = -1; let paused = false, fails = 0, moving = false;
  document.body.classList.add('showing');
  el.innerHTML = `<div class="show" id="show"><div class="slide"></div><div class="slide"></div><div class="stamp">Chiombon</div><p class="load" id="sload">Loading photos…</p>
    <div class="ctl"><button class="ghost" id="sp">Previous</button><button class="ghost" id="ss">Pause</button><button class="ghost" id="sn">Next</button><button class="ghost" id="sf">Full screen</button><button class="ghost" id="sx">Close</button></div></div>`;
  const live = () => show.on && show.run === run;
  const go = async d => {
    if (moving || !live()) return; moving = true; clearTimeout(show.t);
    const n = show.ids.length; show.at = (show.at + d + n) % n; const id = show.ids[show.at];
    try {
      const u = await photoUrl(id), im = new Image(); im.src = u; await im.decode(); if (!live()) return; fails = 0;
      const [a, b] = $$('.slide'), next = a.classList.contains('on') ? b : a, prev = next === a ? b : a;
      next.innerHTML = `<div class="blur" style="background-image:url('${u}')"></div><img src="${u}" alt="" style="--z:${rand(2) ? 1 : 0}">`; next.classList.add('on'); prev.classList.remove('on'); $('#sload').hidden = true;
      Object.keys(show.url).forEach(k => { const g = Math.abs(show.ids.indexOf(k) - show.at); if (g > 4 && g < n - 4) { const old = show.url[k]; delete show.url[k]; setTimeout(() => URL.revokeObjectURL(old), 5000); } });
      for (const k of [1, 2]) if (n > k) photoUrl(show.ids[(show.at + k) % n]).catch(() => {});
    } catch (e) {
      if (!live()) return; if (++fails >= Math.min(8, n)) { $('#sload').hidden = false; $('#sload').textContent = 'Photos cannot be loaded right now. Trying again…'; fails = 0; moving = false; show.t = setTimeout(() => go(1), 10000); return; }
      moving = false; show.t = setTimeout(() => go(1), 200); return;
    }
    moving = false; if (!paused) show.t = setTimeout(() => go(1), store.get('slideSec', 6) * 1000);
  };
  const wake = () => { document.body.classList.remove('quiet-ui'); clearTimeout(show.idle); show.idle = setTimeout(() => { if (live() && $('#menu').hidden) document.body.classList.add('quiet-ui'); }, 3500); };
  $('#show').onmousemove = wake; $('#show').ontouchstart = wake; wake();
  const pause = () => { paused = !paused; $('#ss').textContent = paused ? 'Play' : 'Pause'; clearTimeout(show.t); if (!paused) go(1); };
  $('#sp').onclick = () => go(-1); $('#sn').onclick = () => go(1); $('#ss').onclick = pause; $('#sf').onclick = () => $('#full').click();
  $('#sx').onclick = () => { stopShow(); P.slides.render(el); };
  document.onkeydown = e => { if (!live() || /INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); pause(); } };
  if (drive) show.poll = setInterval(async () => { try { const all = await photoList(true); if (!live() || !all.length) return; const now2 = show.ids[show.at], add = all.filter(x => !show.ids.includes(x)), keep = show.ids.filter(x => all.includes(x) || x === now2);
    show.at = keep.indexOf(now2); keep.splice(show.at + 1, 0, ...add); show.ids = keep; } catch (e) {} }, 180000);      // new photos play next
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (live()) show.lock = l; else l.release(); }).catch(() => {});
  go(1);
}

/* Tables */
P.tables = { title: 'Tables', render(el) {
  const st = S.settings, ok = g => g.table >= 1 && g.table <= st.tables.length, lost = S.guests.filter(g => !ok(g)), walk = S.guests.filter(g => g.walkin);
  el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Tables</h1><button class="ghost noprint" id="tp">Print</button></div>
  <div class="tables">${st.tables.map((t, i) => { const p = S.guests.filter(g => g.table === i + 1), free = st.seats - p.length; return `<section class="panel tbl" ${t ? gc(t - 1) : 'style="--gc:var(--gold)"'}><h2>Table ${i + 1}</h2><p><b>${t ? G(t - 1) : 'Host Family and Guests'}</b></p><ol>${p.map(g => `<li>${esc(g.name)}</li>`).join('')}</ol><p class="${free < 0 ? 'gold' : 'dim'}">${free < 0 ? `${-free} too many` : free === 0 ? 'Full' : free === 1 ? '1 free chair' : free + ' free chairs'}</p></section>`; }).join('')}</div>
  <div class="tables noprint">${walk.length ? `<section class="panel tbl"><h2>Walk-ins</h2><p>${walk.length} added after the list was final</p><ol>${walk.map(g => `<li><button class="nm" data-ge="${esc(g.id)}">${esc(g.name)}</button> <b>${ok(g) ? 'Table ' + g.table : 'No table yet'}</b></li>`).join('')}</ol></section>` : ''}
  ${lost.length ? `<section class="panel tbl"><h2>No table yet</h2><p>They get a table when they register. To choose one now, tap a name.</p><ol>${lost.map(g => `<li><button class="nm" data-ge="${esc(g.id)}">${esc(g.name)}</button></li>`).join('')}</ol></section>` : ''}</div><p class="dim noprint">To move someone, open Guests, tap Edit and change the table number.</p></div>`;
  $('#tp').onclick = () => print(); $$('[data-ge]').forEach(b => b.onclick = () => editGuest(b.dataset.ge));
} };

/* Guests */
let gf = '';
P.guests = { title: 'Guest list', render(el) {
  const list = S.guests.filter(g => !gf || plain(g.name + ' ' + g.family).includes(plain(gf))).sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name));
  const here = S.guests.filter(g => g.at), maj = here.filter(g => isMajorEligible(g, S.settings)).length;
  el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Guest list</h1><div class="row noprint"><button id="imp">Add names</button><button class="ghost" id="prn">Print</button><button class="ghost" id="csv">Download CSV</button></div></div>
  <p>${S.guests.length} names (${S.guests.filter(g => !isKid(g)).length} adults, ${S.guests.filter(isKid).length} kids and students), ${here.length} registered, ${maj} in the main prize raffle. ${S.settings.groups.map((n, i) => `${esc(n)}: ${S.guests.filter(g => g.group === i + 1).length}`).join(', ')}.</p>
  <input id="gq" class="noprint" placeholder="Find a name or family" aria-label="Find a name or family" value="${esc(gf)}">
  ${S.guests.length ? `<div class="scroll"><table><thead><tr><th>Name</th><th>Type</th><th>Female</th><th>Family</th><th>Team</th><th>Table</th><th>Registered</th><th>Raffle</th><th class="noprint"></th></tr></thead><tbody>${list.map(g => `<tr><td><b>${esc(g.name)}</b>${g.walkin ? ' <span class="dim">walk-in</span>' : ''}</td><td>${g.type}</td><td><input type="checkbox" data-fe="${esc(g.id)}" ${g.female ? 'checked' : ''} aria-label="${esc(g.name)} is female"></td><td>${esc(g.family)}</td><td>${g.group ? sw(g.group - 1) : '<span class="dim">At the door</span>'}</td><td class="num">${g.table || ''}</td><td class="num">${g.at ? timeText(g.at) : '<span class="dim">Not yet</span>'}</td><td>${g.at ? !inRaffle(g, S.settings) ? '<span class="dim">Not included</span>' : isMajorEligible(g, S.settings) ? 'Main + Consolation' : 'Consolation' : ''}</td><td class="noprint"><button class="ghost small" data-e="${esc(g.id)}">Edit</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="panel stack"><h2>No names yet</h2><p>Tap Add names and paste your list, or fill in the Guests tab of the Google Sheet.</p></div>`}</div>`;
  $('#gq').oninput = e => { gf = e.target.value; const p = e.target.selectionStart; this.render(el); $('#gq').focus(); $('#gq').setSelectionRange(p, p); };
  $('#prn').onclick = () => print();
  $('#csv').onclick = () => download('chiombon-guests.csv', '\ufeff' + [['Name', 'Family', 'Team', 'Table', 'Type', 'Female', 'Registered', 'Main prize raffle']].concat(S.guests.map(g => [g.name, g.family, g.group ? S.settings.groups[g.group - 1] : '', g.table || '', g.type, g.female ? 'yes' : '', g.at ? timeText(g.at) : '', isMajorEligible(g, S.settings) ? 'yes' : 'no'])).map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n'), 'text/csv');
  $('#imp').onclick = importNames; $$('[data-fe]').forEach(c => c.onchange = () => { const v = c.checked; c.blur(); send('editGuest', { id: c.dataset.fe, female: v }); }); $$('[data-e]').forEach(b => b.onclick = () => editGuest(b.dataset.e));
} };
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function parseNames(text) {
  const out = [], bad = []; let blank = 0;
  text.split(/\r?\n/).forEach(l => { if (!l.trim()) return; const c = l.split(l.includes('\t') ? '\t' : ',').map(cleanText); if (!c[0] || /^(full )?name$/i.test(c[0])) return;
    const g = { name: c[0], family: '', group: 0, table: 0, type: '', female: false };      // the other columns can be in any order
    c.slice(1).filter(Boolean).forEach(v => {
      if (/^(f|female|babae)$/i.test(v)) { g.female = true; return; } if (/^(m|male|lalaki)$/i.test(v)) return;
      const tb = /^(?:table|t)\s*#?\s*(\d+)$/i.exec(v) || (g.group && /^(\d+)$/.exec(v));
      if (!g.type && typeOf(v)) g.type = typeOf(v); else if (!g.table && tb) g.table = +tb[1]; else if (!g.group && teamOf(S, v)) g.group = teamOf(S, v);
      else if (!g.family) g.family = v; else bad.push(`${c[0]}: "${v}"`); });
    if (!g.type) { const had = S.guests.find(x => plain(x.name) === plain(g.name)); g.type = had ? had.type : 'Adult'; if (!had) blank++; }
    out.push(g); });
  return { out, bad, blank };
}
function importNames() {
  const m = modal(`<div class="stack"><h2>Add names</h2><p>One person per line: <b>Name, Team, Table, Adult or Student or Kid, Family, Female</b><br><span class="dim">Only the name is required, but please include the type because only adults join the raffle. You can also paste columns straight from Excel or Google Sheets.</span></p>
    <textarea id="it" rows="9" placeholder="Juan Dela Cruz, RED, Table 1, Adult&#10;Mia Dela Cruz, RED, Table 1, Student" aria-label="Names"></textarea><p id="im" class="dim"></p><div class="row"><button class="go" id="ig">Add to list</button><button class="ghost" id="ic">Cancel</button></div></div>`, true);
  $('#it', m).oninput = e => { const r = parseNames(e.target.value); $('#im').textContent = `${r.out.length} names found: ${r.out.filter(g => !isKid(g)).length} adults, ${r.out.filter(isKid).length} kids and students.` + (r.blank ? ` ${r.blank} have no type and will count as adults.` : '') + (r.bad.length ? ` Not recognized: ${r.bad.slice(0, 3).join('; ')}.` : ''); };
  $('#ic', m).onclick = closeModal;
  $('#ig', m).onclick = () => { const ops = []; let added = 0, changed = 0; const seen = S.guests.slice();
    parseNames($('#it').value).out.forEach(g => {
      const same = seen.filter(x => plain(x.name) === plain(g.name)), old = same.find(x => x.family === g.family) || same.find(x => !x.family || !g.family);
      if (!old) { const n = Object.assign({ id: 'P' + uid() }, g); ops.push(['addGuest', n]); seen.push(n); added++; return; }
      const p = {}; ['family', 'group', 'table', 'type', 'female'].forEach(k => { if (g[k] && g[k] !== old[k]) p[k] = g[k]; });
      if (Object.keys(p).length) { ops.push(['editGuest', Object.assign({ id: old.id }, p)]); changed++; } });
    closeModal(); if (ops.length) sendAll(ops); toast(ops.length ? `${added} names added, ${changed} updated` : 'Nothing new to add'); };
}
function editGuest(id) {
  const g = S.guests.find(x => x.id === id); if (!g) return;
  const m = modal(`<form id="ef" class="stack"><h2>Edit guest</h2><label>Name<input id="en" value="${esc(g.name)}" required></label><label>Family<input id="ef2" list="fl" value="${esc(g.family)}"><datalist id="fl">${photoFamilies(S).map(f => `<option value="${esc(f)}">`).join('')}</datalist></label>
    <label>Table<input type="number" id="etb" min="0" value="${g.table || ''}"></label><label>Team<select id="eg"><option value="0">Give one at the door</option>${S.settings.groups.map((n, i) => `<option value="${i + 1}" ${g.group === i + 1 ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label>Raffle<select id="em"><option value="">Automatic</option><option value="yes" ${g.major === 'yes' ? 'selected' : ''}>Include in both raffles, even if late or a walk-in</option><option value="no" ${g.major === 'no' ? 'selected' : ''}>Not in the main prize raffle</option></select></label>
    <label class="check"><input type="checkbox" id="efe" ${g.female ? 'checked' : ''}> Female</label><label>Type<select id="ek">${['Adult', 'Student', 'Kid'].map(t => `<option ${g.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="row"><button class="go">Save</button><button type="button" class="ghost" id="er">${g.at ? 'Undo registration' : 'Register now'}</button><button type="button" class="ghost" id="ed">Delete</button><button type="button" class="ghost" id="ec">Cancel</button></div></form>`, true);
  $('#ef', m).onsubmit = e => { e.preventDefault(); const p = { id, name: $('#en').value, family: $('#ef2').value, group: +$('#eg').value, table: +$('#etb').value, major: $('#em').value, type: $('#ek').value, female: $('#efe').checked }; closeModal(); send('editGuest', p); };
  $('#er', m).onclick = () => { closeModal(); send(g.at ? 'uncheckin' : 'checkin', Object.assign({ id, at: now() }, place(g.group, g.type))); };
  $('#ed', m).onclick = () => ask('Delete this guest?', `${g.name} will be removed from the list.`, 'Delete', () => send('removeGuest', { id })); $('#ec', m).onclick = closeModal;
}

/* Setup */
P.setup = { title: 'Setup', render(el) {
  const s = S.settings, lines = a => esc(a.join('\n'));
  el.innerHTML = `<form id="sf" class="stack wide"><div class="row between"><h1>Setup</h1><button class="go">Save changes</button></div>
  <div class="cols"><section class="panel stack"><h2>Names</h2><label>4 teams, one per line<textarea id="s_groups" rows="4">${lines(s.groups)}</textarea></label><label>Team at each table: 1 to 4 in the order above, 0 for host family and guests<input id="s_tables" value="${esc(s.tables.join(', '))}"></label><label>Chairs per table<input type="number" id="s_seats" min="1" value="${s.seats}"></label><label>Families, one per line<textarea id="s_families" rows="6">${lines(s.families)}</textarea></label><p class="dim">If your guest list has family names, those are used instead.</p></section>
  <section class="panel stack"><h2>Rules</h2><label>Last minute to register for main prizes<input type="time" id="s_cutoff" value="${esc(s.cutoff)}" required></label>
    <label class="check"><input type="checkbox" id="s_raffleAdultsOnly" ${s.raffleAdultsOnly ? 'checked' : ''}> Adults only in the raffle. Kids and students are not included.</label><label class="check"><input type="checkbox" id="s_walkinsInRaffle" ${s.walkinsInRaffle ? 'checked' : ''}> Walk-ins join the raffle automatically. If off, staff can include a person in Guests.</label><label class="check"><input type="checkbox" id="s_randomConsolation" ${s.randomConsolation ? 'checked' : ''}> Give consolation prizes in random order</label><label class="check"><input type="checkbox" id="s_onePrize" ${s.onePrize ? 'checked' : ''}> One raffle prize per person</label>
    <label>Performance points added to the team total<select id="s_perfPoints">${[['score', "Judges' average score, up to 100"], ['place', 'Points by rank, same as a game'], ['none', 'Do not add']].map(o => `<option value="${o[0]}" ${s.perfPoints === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
    <label>Points for 1st, 2nd, 3rd and 4th<input id="s_places" value="${esc(s.places.join(', '))}"></label><label>Best Performance prize, if any<input id="s_performancePrize" value="${esc(s.performancePrize)}" placeholder="For example: ₱1,000"></label>
    <label>Team prizes, Champion first<textarea id="s_teamPrizes" rows="4">${lines(s.teamPrizes)}</textarea></label><label>Consequences for the 3rd Runner-Up<textarea id="s_consequences" rows="6">${lines(s.consequences)}</textarea></label></section>
  <section class="panel stack"><h2>Games</h2>${S.games.map(g => `<input data-gn="${g.id}" value="${esc(g.name)}" aria-label="Name of ${esc(g.name)}">`).join('')}</section>
  <section class="panel stack"><h2>Main prizes</h2>${S.prizes.filter(z => z.type === 'major').map(z => `<label>${ordinal(z.no)}<input data-z="${esc(z.id)}" value="${esc(z.name)}"></label><label class="check"><input type="checkbox" data-wo="${esc(z.id)}" ${s.womenOnly.includes(z.id) ? 'checked' : ''}> Women only</label>`).join('')}</section>
  <section class="panel stack"><h2>Consolation prizes</h2>${S.prizes.filter(z => z.type === 'minor').map(z => `<input data-z="${esc(z.id)}" value="${esc(z.name)}" aria-label="Consolation prize ${z.no}">`).join('')}</section>
  <section class="panel stack"><h2>Program</h2><label>Time | Activity | Emcee note<textarea id="s_flow" rows="29" style="font-size:15px">${lines(s.flow)}</textarea></label><p class="dim">Use 24-hour time. 17:00 is 5:00 PM.</p></section>
  <section class="panel stack"><h2>Background</h2><label>Color<select id="s_theme">${Object.keys(THEMES).map(k => `<option value="${k}" ${s.theme === k ? 'selected' : ''}>${THEMES[k][0]}</option>`).join('')}</select></label>
    <label>Darken the picture<input type="range" id="s_bgDim" min="0" max="95" value="${s.bgDim}"></label><p class="dim">Darker is easier to read on a projector.</p>
    <label>Picture for this device<input type="file" id="bgf" accept="image/*"></label>${store.get('bgpic', '') ? '<button type="button" class="ghost" id="bgx">Remove picture</button>' : ''}<p class="dim">Your collage is already the background on every device. To replace it, upload a new background.jpg to GitHub.</p></section>
  <section class="panel stack"><h2>Backup and reset</h2><button type="button" class="ghost" id="bk">Download a backup</button><button type="button" class="ghost" id="rs">Clear test activity</button><p class="dim">Clearing removes registrations, walk-ins, winners, scores and bingo numbers. Your guest list, prizes and settings stay.</p></section></div>
  <div><button class="go big">Save changes</button></div></form>`;
  $('#sf').onsubmit = e => { e.preventDefault(); const L2 = id => $('#s_' + id).value.split('\n').map(cleanText).filter(Boolean), ops = [], put = (k, v) => { if (JSON.stringify(v) !== JSON.stringify(s[k])) ops.push(['set', { key: k, value: v }]); };
    const gr = L2('groups'), pl = $('#s_places').value.split(',').map(Number); if (gr.length !== 4) return toast('Please enter exactly 4 team names'); if (pl.length !== 4 || pl.some(isNaN)) return toast('Please enter 4 numbers for the points');
    const prog = $('#s_flow').value.split('\n').map(x => x.trim()).filter(Boolean), badp = prog.find(l => !/^\d{1,2}:\d{2}\s*\|\s*\S/.test(l)); if (badp) return toast('Check this program line: ' + badp.slice(0, 40));
    put('groups', gr); ['families', 'teamPrizes', 'consequences'].forEach(k => put(k, L2(k))); put('flow', prog); put('places', pl); const tbs = $('#s_tables').value.split(',').map(Number); if (tbs.length && tbs.every(t => t >= 0 && t <= 4 && t % 1 === 0)) put('tables', tbs); else return toast('Tables: use only 0, 1, 2, 3 or 4, with commas'); put('seats', +$('#s_seats').value || 10); put('cutoff', $('#s_cutoff').value); put('performancePrize', cleanText($('#s_performancePrize').value)); ['raffleAdultsOnly', 'walkinsInRaffle', 'onePrize', 'randomConsolation'].forEach(k => put(k, $('#s_' + k).checked)); put('perfPoints', $('#s_perfPoints').value); put('theme', $('#s_theme').value); put('womenOnly', $$('[data-wo]').filter(c => c.checked).map(c => c.dataset.wo)); put('bgDim', +$('#s_bgDim').value);
    $$('[data-z]').forEach(i => { const z = S.prizes.find(x => x.id === i.dataset.z); if (z && z.name !== i.value) ops.push(['prize', { id: z.id, name: i.value }]); });
    S.games.forEach(g => { const n = $(`[data-gn="${g.id}"]`).value; if (n !== g.name) ops.push(['game', { id: g.id, name: n }]); });
    dirty = false; if (ops.length) sendAll(ops); toast(ops.length ? 'Changes saved' : 'Nothing to save'); };
  $('#sf').oninput = e => { if (e.target.id === 'bgf') return; dirty = true; if (e.target.id === 's_bgDim') $('#bgpic').style.setProperty('--dim-by', e.target.value / 100); };
  $('#bgf').onchange = e => { if (e.target.files[0]) loadPicture(e.target.files[0], () => { applyTheme(); if (!dirty) this.render(el); toast('Background changed on this device'); }); };
  if ($('#bgx')) $('#bgx').onclick = () => { store.del('bgpic'); applyTheme(); if (!dirty) this.render(el); };
  $('#bk').onclick = () => download('chiombon-backup.json', JSON.stringify(S, null, 1), 'application/json');
  $('#rs').onclick = () => ask('Clear test activity?', 'Registrations, walk-ins, winners, scores and bingo numbers will be removed on every device. Do not do this during the party.', 'Clear everything', () => { skipped = {}; send('reset', {}); toast('Test activity cleared'); });
}, update(el) { if (!dirty) this.render(el); }, leave() { dirty = false; } };
let dirty = false;

/* ---------- Background ---------- */
const THEMES = { black: ['Black', '#120d0d', '#1f1717', '#2c2121', '#443434'], green: ['Christmas green', '#0a2118', '#12301f', '#1d4630', '#315f46'],
  red: ['Deep red', '#2b0a0f', '#3f1218', '#581d25', '#75333c'], blue: ['Night blue', '#0c1528', '#16213c', '#243354', '#37486e'], purple: ['Purple', '#1c1029', '#2a1a3c', '#3c2854', '#543c70'] };
let sitePic = '';                                    // background.jpg on GitHub, if there is one
function applyTheme() {
  const t = THEMES[S.settings.theme] || THEMES.black, st = document.documentElement.style;
  ['--bg', '--panel', '--raise', '--line'].forEach((k, i) => st.setProperty(k, t[i + 1]));
  const pic = store.get('bgpic', '') || sitePic, el = $('#bgpic');
  if (el.dataset.src !== pic.length + pic.slice(-40)) { el.dataset.src = pic.length + pic.slice(-40); el.style.backgroundImage = pic ? `url("${pic}")` : ''; }
  el.hidden = !pic; el.style.setProperty('--dim-by', S.settings.bgDim / 100);
}
function loadPicture(file, done) {
  const im = new Image(), url = URL.createObjectURL(file);
  im.onerror = () => { URL.revokeObjectURL(url); toast('That file could not be opened as a picture. Try a JPG or PNG.'); };
  im.onload = () => { const k = Math.min(1, 1920 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    store.set('bgpic', c.toDataURL('image/jpeg', .8)); if (!store.get('bgpic', '')) toast('This picture is too large to keep. Try a smaller one.'); done(); };
  im.src = url;
}
{ const im = new Image(); im.onload = () => { sitePic = 'background.jpg'; applyTheme(); }; im.src = 'background.jpg'; }

/* ---------- Moving between pages ---------- */
let current = '';
function refresh() {
  showSync(); applyTheme(); const p = P[current], el = $('#page'); if (!p) return;
  if (p.update) return p.update(el);
  const a = document.activeElement;
  if (a && el.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { a.addEventListener('blur', () => setTimeout(refresh, 400), { once: true }); return; }
  const open = $$('details', el).map(d => d.open); p.render(el); $$('details', el).forEach((d, i) => { d.open = !!open[i]; });
}
function route() {
  const jm = /^#\/judge\/(\d+)\/(\w+)$/.exec(location.hash);
  if ((jm && jm[0]) !== (JM && JM[0])) { location.reload(); return; }
  const id = JM ? 'judge' : location.hash.replace(/^#\/?/, '') || 'home';
  if (id === 'judge' && !JM) { location.hash = '#/performance'; return; }
  if (!P[id]) { location.hash = '#/'; return; }
  if (spinning) { spinning = false; }
  if (P[current] && P[current].leave) P[current].leave();
  clearTimeout(regTimer); regShown = null; if (!$('#pinf')) closeModal();
  current = id; document.title = P[id].title + ' | Chiombon Christmas Party';
  document.body.classList.toggle('kiosk', !!P[id].kiosk); document.body.classList.toggle('welcome-on', id === 'welcome');
  $('#nav').innerHTML = ['home', 'welcome', 'flow', 'program', 'videos', 'quiz', 'register', 'raffle', 'scores', 'performance', 'board', 'photos', 'slides', 'timer', 'bingo', 'awards', 'tables', 'guests', 'setup'].map(k => `<a href="#/${k}" class="${k === id || (k === 'bingo' && /^bingo/.test(id)) ? 'on' : ''}">${{ photos: 'Family Photos', slides: 'Slideshow', timer: 'Timer', guests: 'Guests', board: 'Scoreboard', flow: 'Program', register: 'Register', awards: 'Awards' }[k] || P[k].title}</a>`).join('');
  openMenu(false);
  if (P[id].enter) P[id].enter(); P[id].render($('#page')); showSync(); scrollTo(0, 0);
}
applyTheme();
function openMenu(on) { $('#menu').hidden = !on; $('#burger').setAttribute('aria-expanded', on); }
$('#burger').onclick = () => { openMenu($('#menu').hidden); };
document.addEventListener('click', e => { if ($('#menu').hidden || e.target.closest('#burger')) return; if (e.target.closest('#nav a')) openMenu(false); else if (!e.target.closest('#menu')) { e.preventDefault(); e.stopPropagation(); openMenu(false); } }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#menu').hidden) { openMenu(false); $('#burger').focus(); } });
document.addEventListener('fullscreenchange', () => { $('#full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
$('#full').onclick = () => { openMenu(false); const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().catch(() => {}); };
addEventListener('hashchange', route);
addEventListener('online', sync);
setInterval(() => { if (ONLINE && !JM && pin && status !== 'pin' && /^bingo(main|staff)$/.test(current)) sync(); }, 2000);     // the two bingo screens stay close together
route();
if (document.fonts) document.fonts.load('650 20px Body').then(() => { if (current === 'raffle') P.raffle.update($('#page')); });
addEventListener('resize', () => { if (current === 'raffle') P.raffle.update($('#page')); });
if (JM) { sync(); setInterval(sync, 6000); }
else if (ONLINE) { if (!pin) { status = 'pin'; showSync(); askPin(false); } else sync(); setInterval(() => { if (pin && status !== 'pin') sync(); }, 6000); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
