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
const store = {
  get(k, d) { try { const v = localStorage.getItem('cx.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cx.' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('cx.' + k); } catch (e) {} }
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
const TAB = 'out.' + uid();
let base = tidy(store.get(ONLINE ? 'base' : 'local', null) || freshState());
let outbox = [], rev = '', offset = ONLINE ? store.get('offset', 0) : 0, pin = store.get('pin', ''), busy = false, again = false, status = ONLINE ? 'wait' : 'local';
if (ONLINE) {                                       // pick up unsent changes left by a closed tab
  try { Object.keys(localStorage).filter(k => k.startsWith('cx.out.')).forEach(k => {
    outbox.push(...store.get(k.slice(3), [])); localStorage.removeItem(k); }); } catch (e) {}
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
      body: JSON.stringify({ pin, rev, ops: batch }), signal: ctl.signal });
    const d = await r.json();
    if (d.error === 'pin') { status = 'pin'; askPin(!!pin); }
    else if (d.error === 'setup') { status = 'bad'; toast(d.message); }
    else if (d.error) { status = 'bad'; }
    else {
      status = 'ok'; offset = d.now - Date.now(); store.set('offset', offset); store.set('pinOk', pin); rev = d.rev;
      if (d.state) { outbox = outbox.slice(batch.length); store.set(TAB, outbox); base = tidy(d.state); store.set('base', base); S = replay(); refresh(); }
      if (outbox.length) again = true;
    }
  } catch (e) { status = 'off'; }
  clearTimeout(timer); busy = false; showSync();
  if (again && status === 'ok') sync();
}
function showSync() {
  const el = $('#sync'), n = outbox.length;
  const m = { ok: ['#35c27c', 'Saved to Sheet'], wait: ['#e8bf57', 'Connecting'], off: ['#f0525f', 'Offline, still working'], bad: ['#f0525f', 'Sheet problem, retrying'], pin: ['#f0525f', 'PIN needed'], local: ['#e8bf57', 'This device only'] }[status];
  el.hidden = status === 'ok'; el.style.setProperty('--c', m[0]); el.textContent = m[1] + (n && status !== 'ok' ? ` (${n} waiting)` : '');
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
function confetti() {
  if (calm) return;
  const c = $('#confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = ['#d8323f', '#23935c', '#e8bf57', '#fffaf4'];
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
function program() {
  return S.settings.flow.map(l => { const p = l.split('|').map(x => x.trim()); return { at: hhmm(p[0]), title: p[1] || '', note: p[2] || '' }; })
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
  const links = [['welcome', 'Welcome Screen', 'Your title picture for the projector'], ['flow', 'Program Flow', 'The full schedule on one page'], ['register', 'Registration', 'For the laptop at the entrance'], ['raffle', 'Raffle', 'Spin for main and consolation prizes'], ['program', 'Now and Next', 'Current activity with countdown'], ['scores', 'Scoring', 'Points for each game'],
    ['judge', 'Judging', 'Performance scores by phone'], ['board', 'Scoreboard', 'Team standings for the screen'], ['photos', 'Family photos', 'Photo line for each family'], ['timer', 'Game timer', 'Big countdown for games'],
    ['bingo', 'Bingo', 'Draw numbers and check cards'], ['awards', 'Awarding', 'Reveal the winners'], ['tables', 'Tables', 'Seating for each table'], ['guests', 'Guest list', 'Add names, fix details, print'], ['setup', 'Setup', 'Teams, prizes, rules, backup']];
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
  el.innerHTML = `<div class="reg"><div class="script">Chiombon</div><span class="pill">CHRISTMAS THROUGH THE YEARS</span>
    <div id="regform"><input id="q" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Type your name" aria-label="Type your name">
    <div class="sugs" id="sugs"></div><p id="regnote" class="dim" style="margin-top:18px"></p></div><div id="regdone"></div></div>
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
  if (!words.length) { box.innerHTML = ''; return; }
  const hits = S.guests.map(g => { const parts = plain(g.name).split(/[\s,.\-"()]+/); if (!words.every(w => parts.some(p => p.startsWith(w)))) return null; return { g, s: (parts[0].startsWith(words[0]) ? 0 : 1) }; })
    .filter(Boolean).sort((a, b) => a.s - b.s || a.g.name.localeCompare(b.g.name)).slice(0, 7).map(h => h.g);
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
function welcome(id, fresh) {
  const g = S.guests.find(x => x.id === id); if (!g) return;
  regShown = id; $('#regform').hidden = true;
  const major = isMajorEligible(g, S.settings), pn = photoFamilies(S).indexOf(g.family) + 1;
  const last = n => plain(n).split(' ').pop();
  const rest = S.guests.filter(x => !x.at && x.id !== id && (g.family ? x.family === g.family : !x.family && x.group === g.group && last(x.name) === last(g.name))).slice(0, 14);
  $('#regdone').innerHTML = `<div class="welcome"><h1>${fresh ? 'Merry Christmas,' : 'Already registered:'} ${esc(g.name)}!</h1>
    <div class="facts"><div ${gc(g.group - 1)} style="border-left:10px solid var(--g${g.group - 1})"><span class="dim">Your team</span><b>${g.group ? G(g.group - 1) : 'Ask staff'}</b></div>
    <div><span class="dim">Your table</span><b>${g.table ? 'Table ' + g.table : 'Ask staff'}</b></div>
    ${inRaffle(g, S.settings) ? `<div><span class="dim">Raffle</span><b>${major ? 'Main + Consolation' : 'Consolation'}</b></div>` : ''}${pn ? `<div><span class="dim">Family photo number</span><b>${pn}</b></div>` : ''}</div>
    ${rest.length ? `<p style="margin-bottom:12px">Is your family here too? Tap each person who has arrived.</p><div class="row" style="justify-content:center">${rest.map(x => `<button class="ghost" data-f="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>` : ''}
    <div class="row" style="justify-content:center;margin-top:26px"><button class="go big" id="next">Done</button>${fresh ? '<button class="ghost" id="undo">Not me, undo</button>' : ''}</div></div>`;
  const reset = () => { if (location.hash === '#/register') P.register.render($('#page')); };
  const arm = () => { clearTimeout(regTimer); regTimer = setTimeout(reset, rest.length ? 20000 : 8000); }; arm();
  $('#next').onclick = reset; $('#next').focus();
  if ($('#undo')) $('#undo').onclick = () => { send(g.walkin ? 'removeGuest' : 'uncheckin', { id }); reset(); };
  $$('[data-f]').forEach(b => b.onclick = () => { const x = S.guests.find(y => y.id === b.dataset.f); if (x && !x.at) send('checkin', Object.assign({ id: x.id, at: now() }, place(x.group, x.type))); b.disabled = true; b.textContent = '✓ ' + b.textContent; beep(784, .15); arm(); });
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
let spinning = false, round = store.get('round', 'R1'), skipped = {};
P.raffle = { title: 'Raffle', render(el) {
  if (spinning) return;
  const rounds = S.settings.rounds; if (!rounds.some(r => r.id === round)) round = rounds[0].id;
  const mine = S.prizes.filter(z => z.round === round), next = mine.find(z => !z.guestId), type = (next || mine[0] || { type: 'minor' }).type;
  const over = manilaMinutes(now()) >= hhmm(S.settings.cutoff) + 1;
  const luck = type === 'minor' && S.settings.randomConsolation, left = S.prizes.filter(z => z.type === 'minor' && !z.guestId);
  let prize = next;                                  // the item being drawn
  if (next && luck) { prize = left.find(z => z.id === store.get('pick', '')) || left[rand(left.length)]; store.set('pick', prize.id); }
  const women = !!prize && S.settings.womenOnly.includes(prize.id);
  const skip = next ? skipped[next.id] || [] : [], pool = rafflePool(S, type, over, prize && prize.id).filter(g => !skip.includes(g.id)), names = pool.map(g => g.name);
  const mj = S.prizes.filter(z => z.type === 'major' && !z.guestId).length, mjPool = rafflePool(S, 'major').length, all = S.prizes.filter(z => !z.guestId).length, allPool = rafflePool(S, 'minor').length;
  const held = allPool - rafflePool(S, 'minor', over).length;
  const short = women && !pool.length ? 'No women are on this wheel yet. Mark them as Female in Guests.' : !over ? '' : type === 'major' && mjPool < mj ? `${mjPool} names are left for ${mj} main prizes.`
    : type === 'minor' && held ? `${held} early guests are saved for the ${mj} main prizes left.`
    : S.settings.onePrize && allPool < all ? `${allPool} adults have no prize yet, and ${all} prizes are left.` : '';
  const label = z => (z.type === 'major' ? ordinal(z.no) + ': ' : '') + z.name;
  const count = {}; left.forEach(z => { count[z.name] = (count[z.name] || 0) + 1; });
  const row = z => `<li class="${z === next ? 'next' : ''}"><span><b>${esc(label(z))}</b><br><span class="${z.guestId ? '' : 'dim'}">${z.guestId ? esc(z.winner) : z === next ? 'Drawing next' : 'Not drawn yet'}</span></span>${z.guestId ? `<button class="ghost small" data-un="${esc(z.id)}">Undo</button>` : ''}</li>`;
  const done = mine.filter(z => z.guestId).sort((a, b) => b.at - a.at);
  const st = $('.prizes', el) ? $('.prizes', el).scrollTop : 0;
  el.innerHTML = `<div class="raffle"><div class="wheelbox"><div class="wheelwrap"><canvas id="wheel" width="1100" height="1100" role="img" aria-label="Raffle wheel"></canvas></div>
    <div class="now" id="wname" aria-live="off">${next ? esc(label(prize)) : 'All prizes in this round are drawn'}</div>
    <button class="big" id="spin" ${next && pool.length ? '' : 'disabled'}>Spin</button>
    <p class="dim" style="margin-top:12px">${pool.length} ${pool.length === 1 ? 'name' : 'names'} on the ${type === 'major' ? 'main prize' : 'consolation'} wheel, ${women ? 'women only' : S.settings.raffleAdultsOnly ? 'adults only' : 'everyone'}${type === 'major' ? `, registered by ${clockText(hhmm(S.settings.cutoff))}` : ''}</p>${short ? `<p class="gold" style="margin-top:8px">${short}</p>` : ''}</div>
    <div class="stack"><label>Raffle round<select id="rsel">${rounds.map(r => { const a = S.prizes.filter(z => z.round === r.id), d = a.filter(z => z.guestId).length; return `<option value="${esc(r.id)}" ${r.id === round ? 'selected' : ''}>${esc(r.time)}  ${esc(r.name)} (${d}/${a.length} drawn)</option>`; }).join('')}</select></label>
    ${type === 'minor' ? `<label class="check"><input type="checkbox" id="fast" ${store.get('fast', true) ? 'checked' : ''}> Quick spin, 3 seconds</label>` : ''}
    <ul class="prizes" tabindex="0" aria-label="Prizes in this round">${luck ? (next ? `<li class="next"><span><b>${esc(prize.name)}</b><br><span class="dim">Drawing next, ${done.length + 1} of ${mine.length}</span></span></li>` : '') + done.map(row).join('') : mine.map(row).join('')}</ul>${luck && left.length ? `<details class="panel"><summary>${left.length} consolation prizes left</summary><p style="margin-top:10px">${Object.keys(count).map(n => esc(n) + (count[n] > 1 ? ' ×' + count[n] : '')).join('<br>')}</p></details>` : ''}</div></div>`;
  $('.prizes', el).scrollTop = st; drawWheel($('#wheel'), names, angle.v);
  $('#rsel').onchange = e => { round = e.target.value; store.set('round', round); this.render(el); };
  if ($('#fast')) $('#fast').onchange = e => store.set('fast', e.target.checked);
  $$('[data-un]').forEach(b => b.onclick = () => { const z = S.prizes.find(x => x.id === b.dataset.un); ask('Undo this winner?', `${z.winner} will lose ${z.name} and go back on the wheel.`, 'Undo winner', () => send('unaward', { prize: z.id })); });
  $('#spin').onclick = async () => {
    if (spinning) return; spinning = true; $('#spin').disabled = true; $('#rsel').disabled = true; $$('[data-un]').forEach(b => b.disabled = true);
    const i = rand(pool.length), g = pool[i], secs = type === 'minor' && store.get('fast', true) ? 3 : 8;
    await spinWheel($('#wheel'), names, i, secs, n => { if ($('#wname')) $('#wname').textContent = n; });
    if (current !== 'raffle' || !spinning) return;      // someone left the page during the spin
    fanfare(); confetti();
    const m = modal(`<p style="font-size:26px">${prize.type === 'major' ? ordinal(prize.no) + ' prize: ' : ''}${esc(prize.name)}</p><div class="winner">${esc(g.name)}</div><p style="font-size:22px">${esc(g.family)}${g.family && g.group ? ', ' : ''}${g.group ? G(g.group - 1) : ''}</p>
      <div class="row" style="justify-content:center;margin-top:28px"><button class="go big" id="ok">Save winner</button><button class="ghost" id="no">Not here, draw again</button></div>`);
    const end = () => { spinning = false; closeModal(); this.render($('#page')); };
    $('#ok', m).onclick = () => { spinning = false; closeModal(); delete skipped[next.id]; store.del('pick'); send('award', { prize: prize.id, id: g.id, name: g.name, at: now(), swap: prize.round !== next.round ? next.id : '' }); if (current === 'raffle') this.render($('#page')); };
    $('#no', m).onclick = () => { (skipped[next.id] = skipped[next.id] || []).push(g.id); end(); };
  };
}, update(el) { if (!spinning && $('#modal').hidden && !(document.activeElement && document.activeElement.id === 'rsel')) { const o = $('details', el) && $('details', el).open; this.render(el); if (o && $('details', el)) $('details', el).open = true; } } };

/* Scoring */
P.scores = { title: 'Scoring', render(el) {
  const st = standings(S), pl = S.settings.places;
  el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Scoring</h1><div class="row"><button class="ghost" id="hide">${S.settings.scoresHidden ? 'Show scores on the scoreboard' : 'Hide scores on the scoreboard'}</button></div></div>
  <div class="panel row" style="gap:12px 34px">${st.rows.map(r => `<span>${sw(r.group)} <b class="num gold">${r.total}</b>${S.settings.perfPoints === 'none' ? '' : ` <span class="dim num">(${r.games} games + ${r.perf} performance)</span>`}</span>`).join('')}</div>
  ${S.settings.perfPoints !== 'none' && !performanceResults(S).complete ? '<p>Performance points are added once every judge has scored all 4 teams.</p>' : ''}
  ${st.tie && S.games.some(g => g.pts.some(v => v !== null)) ? `<div class="panel stack"><h2>There is a tie</h2><p>${G(st.tie[0])} and ${G(st.tie[1])} have the same points and first places. Play jack-en-poy, then tap the winner.</p><div class="row">${st.tie.map(g => `<button data-tb="${g}">${G(g)} won</button>`).join('')}</div></div>` : ''}
  <p class="dim">Tap the finishing place, or type any points in the box.</p>
  <div class="cols">${S.games.map(gm => `<section class="panel game"><h2>${esc(gm.name)}${gm.mult > 1 ? ` <span class="gold">×${gm.mult} points</span>` : ''}</h2>${[0, 1, 2, 3].map(g => `<div class="srow"><b>${sw(g)}</b><span class="pl">${pl.map((p, i) => `<button data-g="${gm.id}" data-k="${g}" data-p="${p * gm.mult}" class="${gm.pts[g] === p * gm.mult ? 'on' : ''}" aria-label="${['1st', '2nd', '3rd', '4th'][i]}, ${G(g)}, ${esc(gm.name)}">${['1st', '2nd', '3rd', '4th'][i]}</button>`).join('')}</span><input type="number" inputmode="numeric" value="${gm.pts[g] === null ? '' : gm.pts[g]}" data-in="${gm.id}" data-k="${g}" aria-label="Points for ${G(g)}, ${esc(gm.name)}"></div>`).join('')}</section>`).join('')}</div></div>`;
  $$('[data-p]').forEach(b => b.onclick = () => { const on = b.classList.contains('on'); send('score', { game: b.dataset.g, group: +b.dataset.k, pts: on ? null : +b.dataset.p }); });
  $$('[data-in]').forEach(i => i.onchange = () => { const v = i.value; setTimeout(() => send('score', { game: i.dataset.in, group: +i.dataset.k, pts: v === '' ? null : +v })); }); $$('[data-in]').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') i.blur(); });
  $$('[data-tb]').forEach(b => b.onclick = () => { const w = +b.dataset.tb, l = st.tie.find(g => g !== w), t = S.settings.tiebreak.filter(g => g !== w && g !== l); send('set', { key: 'tiebreak', value: t.concat([w, l]) }); });
  $('#hide').onclick = () => send('set', { key: 'scoresHidden', value: !S.settings.scoresHidden });
} };

P.board = { title: 'Scoreboard', render(el) {
  if (S.settings.scoresHidden) { el.innerHTML = `<div class="reveal"><h1 style="font-size:clamp(44px,8vw,110px)">Scores are now secret</h1><p style="font-size:24px" class="dim">Find out who wins at the awarding.</p></div>`; return; }
  const r = standings(S, true).rows; let pos = 0;
  el.innerHTML = `<div class="stack wide"><h1 style="text-align:center">Scoreboard</h1><div class="lead">${r.map((x, i) => { if (!i || x.total !== r[i - 1].total) pos = i + 1; return `<div class="r" ${gc(x.group)}><span class="gold">${pos}</span><span>${G(x.group)}</span><b class="num">${x.total}</b></div>`; }).join('')}</div>${S.settings.perfPoints === 'none' ? '' : '<p class="dim" style="text-align:center;font-size:20px">Game points only. Performance points are added at the awarding.</p>'}</div>`;
} };

/* Judging */
let jname = store.get('judge', ''), jg = 0;
P.judge = { title: 'Judging', render(el) {
  const js = S.settings.judges; if (!js.includes(jname)) jname = '';
  const order = S.settings.perfOrder, res = performanceResults(S);
  const row = S.judging[cleanText(jname) + '|' + jg] || [null, null, null, null, null], tot = row.reduce((a, b) => a + (b || 0), 0);
  el.innerHTML = `<div class="stack wide" style="max-width:720px;margin:0 auto"><h1>Performance judging</h1>
  <div class="row between"><p>Order: ${order.map((g, i) => `${i + 1}. ${G(g)}`).join(' &nbsp; ')}</p><button class="ghost small" id="shuf">Draw order</button></div>
  <label>I am<select id="jn"><option value="">Choose your name</option>${js.map(j => `<option ${j === jname ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select></label>
  ${jname ? `<div class="tabs">${order.map(g => { const r = S.judging[cleanText(jname) + '|' + g]; return `<button data-j="${g}" class="${g === jg ? 'on' : ''}">${G(g)}${r && r.every(v => v !== null) ? ' ✓' : ''}</button>`; }).join('')}</div>
  <div class="panel stack">${CRITERIA.map((c, i) => `<div class="row between" style="flex-wrap:nowrap"><span><b>${c[0]}</b><br><span class="dim">0 to ${c[1]}</span></span><input type="number" inputmode="decimal" min="0" max="${c[1]}" step="any" data-c="${i}" value="${row[i] === null ? '' : row[i]}" style="width:110px;text-align:center;font-size:22px" aria-label="${c[0]}, 0 to ${c[1]}"></div>`).join('')}<div class="row between"><h2>Total</h2><h2 class="gold num" id="jt">${tot} / 100</h2></div></div>` : ''}
  <details class="panel"><summary>Results (for the scorer)</summary><div class="stack" style="margin-top:14px">${res.rows.map(r => `<div class="row between"><span>${sw(r.group)}</span><span class="num">${r.avg === null ? 'No complete scores' : r.avg} <span class="dim">(${r.judges} of ${js.length} judges)</span></span></div>`).join('')}</div></details></div>`;
  $('#jn').onchange = e => { jname = e.target.value; store.set('judge', jname); e.target.blur(); this.render(el); };
  $$('[data-j]').forEach(b => b.onclick = () => { jg = +b.dataset.j; this.render(el); });
  $('#shuf').onclick = () => ask('Draw a new order?', 'This picks a random performance order for the 4 teams.', 'Draw order', () => { const a = [0, 1, 2, 3]; for (let i = 3; i; i--) { const k = rand(i + 1); [a[i], a[k]] = [a[k], a[i]]; } send('set', { key: 'perfOrder', value: a }); });
  $$('[data-c]').forEach(i => i.onchange = () => { const max = CRITERIA[i.dataset.c][1]; let v = i.value === '' ? null : +i.value; if (v !== null && (v > max || v < 0)) { v = Math.max(0, Math.min(max, v)); toast(`The most for this is ${max}`); } i.value = v === null ? '' : v;
    send('judge', { judge: jname, group: jg, c: +i.dataset.c, v }); $('#jt').textContent = $$('[data-c]').reduce((a, x) => a + (+x.value || 0), 0) + ' / 100'; });
} };

/* Bingo */
const L = n => 'BINGO'[Math.floor((n - 1) / 15)];
let auto = null, checked = '';
function stopAuto() { clearInterval(auto); auto = null; if ($('#auto')) $('#auto').textContent = 'Auto draw'; }
function drawBall() {
  const d = S.settings.bingo, left = []; for (let i = 1; i <= 75; i++) if (!d.includes(i)) left.push(i);
  if (!left.length) { stopAuto(); return; }
  const n = left[rand(left.length)]; send('set', { key: 'bingo', value: d.concat(n) }); beep(660, .15, .15);
  if (store.get('voice', true) && window.speechSynthesis) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(`${L(n)}. ${n}.` + (n > 9 ? ` ${String(n).split('').join(' ')}.` : '')); u.rate = .85; u.lang = 'en-US'; speechSynthesis.speak(u); }
}
P.bingo = { title: 'Bingo', render(el) {
  const d = S.settings.bingo, last = d[d.length - 1], focus = document.activeElement && document.activeElement.id;
  el.innerHTML = `<div class="bingo"><div class="stack"><div class="ball">${last ? `${L(last)}<b>${last}</b>` : 'Ready'}</div>
    <div class="last">${d.slice(-5, -1).reverse().map(n => `<span>${L(n)} ${n}</span>`).join('')}</div>
    <button class="big" id="draw" ${d.length > 74 ? 'disabled' : ''}>Draw number</button>
    <div class="row"><button class="ghost" id="auto" style="flex:1">${auto ? 'Pause' : 'Auto draw'}</button><label style="display:flex;align-items:center;gap:8px"><input type="number" id="sec" min="4" max="60" value="${store.get('sec', 10)}" style="width:76px;margin:0"> sec</label></div>
    <label class="check"><input type="checkbox" id="voice" ${store.get('voice', true) ? 'checked' : ''}> Say the numbers out loud</label></div>
    <div class="stack"><div class="board">${[0, 1, 2, 3, 4].map(r => `<span class="l">${'BINGO'[r]}</span>` + Array.from({ length: 15 }, (_, i) => { const n = r * 15 + i + 1; return `<span class="${n === last ? 'new' : d.includes(n) ? 'hit' : ''}">${n}</span>`; }).join('')).join('')}</div>
    <div class="row between"><p class="dim">${d.length} of 75 drawn. Fill the whole card to win.</p><div class="row"><button class="go" id="chk">Check a card</button><button class="ghost" id="back" ${d.length ? '' : 'disabled'}>Undo last</button><button class="ghost" id="new" ${d.length ? '' : 'disabled'}>New game</button></div></div></div></div>`;
  $('#draw').onclick = drawBall;
  $('#auto').onclick = () => { if (auto) { stopAuto(); return; } const s = Math.max(4, +$('#sec').value || 10); drawBall(); auto = setInterval(drawBall, s * 1000); $('#auto').textContent = 'Pause'; };
  $('#sec').onchange = e => { const v = Math.max(4, Math.min(60, +e.target.value || 10)); e.target.value = v; store.set('sec', v); if (auto) { clearInterval(auto); auto = setInterval(drawBall, v * 1000); } };
  $('#voice').onchange = e => { store.set('voice', e.target.checked); if (!e.target.checked && window.speechSynthesis) speechSynthesis.cancel(); };
  $('#back').onclick = () => { stopAuto(); send('set', { key: 'bingo', value: S.settings.bingo.slice(0, -1) }); };
  $('#new').onclick = () => { stopAuto(); ask('Start a new game?', 'All drawn numbers will be cleared.', 'New game', () => send('set', { key: 'bingo', value: [] })); };
  $('#chk').onclick = () => { stopAuto(); checkCard(); };
  if (focus && $('#' + focus)) $('#' + focus).focus();
}, update(el) { this.render(el); }, leave: stopAuto };
function checkCard() {
  const m = modal(`<div class="stack"><h2>Check a card</h2><label>Card number, 1 to ${CARDS.length}<input id="cn" type="number" min="1" max="${CARDS.length}" inputmode="numeric"></label><div id="cres"></div>
    <details><summary>Using your own printed cards?</summary><label style="margin-top:10px">Type the 24 numbers with spaces<textarea id="own" rows="3" inputmode="numeric"></textarea></label></details><button class="ghost" id="cx">Close</button></div>`, true);
  const show = c => { const d = S.settings.bingo, miss = c.filter(n => n && !d.includes(n)), last = d[d.length - 1];
    $('#cres').innerHTML = `<div class="bcard">${c.map(n => `<span class="${!n || d.includes(n) ? 'ok' : ''}">${n || 'FREE'}</span>`).join('')}</div><h2 style="text-align:center" class="${miss.length ? '' : 'gold'}">${miss.length ? `Not yet. ${miss.length} still not drawn` : 'BINGO! This card wins'}</h2>${!miss.length && last && !c.includes(last) ? `<p style="text-align:center">This card was already full before ${L(last)} ${last} was called.</p>` : ''}`;
    if (!miss.length) { fanfare(); confetti(); } };
  $('#cn', m).oninput = e => { const n = +e.target.value; $('#cres').innerHTML = ''; clearTimeout(checked); checked = setTimeout(() => { if (CARDS[n - 1]) show(CARDS[n - 1]); else if (e.target.value) $('#cres').textContent = `Cards are numbered 1 to ${CARDS.length}.`; }, 450); };
  $('#own', m).oninput = e => { const a = [...new Set((e.target.value.match(/\d+/g) || []).map(Number).filter(n => n > 0 && n < 76))]; if (a.length === 24) show(a.slice(0, 12).concat(0, a.slice(12))); else $('#cres').textContent = `${a.length} of 24 numbers typed`; };
  $('#cx', m).onclick = closeModal;
}

/* Program */
let tick;
P.program = { title: 'Now and Next', render(el) {
  const { list, i, t } = programNow(), c = list[i], n = list[i + 1], left = n ? n.at - t : 0;
  const mm = Math.floor(left), ss = Math.floor((left - mm) * 60), late = S.settings.delay;
  el.innerHTML = `<div class="stack wide"><div class="nowbox"><div class="row between"><span class="pill">${c ? 'NOW' : 'STARTING SOON'}</span><span class="clock num">${timeText(now())}</span></div>
    <h1 style="margin:18px 0 10px">${c ? esc(c.title) : 'Welcome!'}</h1><p style="font-size:22px">${c ? esc(c.note) : ''}</p></div>
    ${n ? `<div class="panel row between"><div><span class="dim">Next at ${clockText(n.at + late)}</span><h2 style="font-size:32px">${esc(n.title)}</h2></div>${left < 100 ? `<div class="clock num">${mm}:${String(ss).padStart(2, '0')}</div>` : ''}</div>` : ''}
    <div class="row between"><p class="dim">${late ? `Running ${late > 0 ? late + ' minutes late' : -late + ' minutes early'}. Times below are adjusted.` : 'On schedule'}</p><div class="row noprint"><button class="ghost small" data-d="-5">5 min earlier</button><button class="ghost small" data-d="5">5 min later</button>${late ? '<button class="ghost small" data-d="0">Back on schedule</button>' : ''}</div></div>
    <ol class="plist">${list.map((p, k) => `<li class="${k < i ? 'past' : k === i ? 'cur' : ''}"><b class="num">${clockText(p.at + late)}</b><span><b>${esc(p.title)}</b><br><span class="dim">${esc(p.note)}</span></span></li>`).join('')}</ol></div>`;
  $$('[data-d]').forEach(b => b.onclick = () => send('set', { key: 'delay', value: +b.dataset.d ? late + +b.dataset.d : 0 }));
  clearInterval(tick); tick = setInterval(() => { if (!el.matches(':active') && $('#modal').hidden) this.render(el); }, 1000);
}, leave() { clearInterval(tick); } };

/* The whole program on one page, for the screen or for printing */
const KINDS = [[/raffle|main prize/i, 'raffle', 'Raffle'], [/bingo/i, 'bingo', 'Bingo'], [/award/i, 'awards', 'Awards'], [/kids/i, 'timer', 'Kids'], [/game/i, 'scores', 'Game'], [/performance/i, 'judge', 'Show'], [/dinner|photo/i, 'photos', 'Dinner'], [/regist/i, 'register', 'Arrival']];
P.flow = { title: 'Program Flow', render(el) {
  const { list, i } = programNow(), late = S.settings.delay, notes = store.get('notes', false);
  el.innerHTML = `<div class="flowhead"><div><div class="script">Chiombon</div><span class="pill">CHRISTMAS THROUGH THE YEARS</span></div><div><h1>Program Flow</h1><p class="dim">${late ? `Times adjusted, running ${Math.abs(late)} minutes ${late > 0 ? 'late' : 'early'}` : clockText(list[0] ? list[0].at : 0) + ' to ' + clockText(list.length ? list[list.length - 1].at : 0)}</p></div>
    <div class="row noprint"><button class="ghost small" id="fn">${notes ? 'Hide emcee notes' : 'Show emcee notes'}</button><button class="ghost small" id="fp">Print</button></div></div>
  <ol class="flow ${notes ? 'notes' : ''}">${list.map((p, k) => { const m = KINDS.find(x => x[0].test(p.title)); return `<li class="${k < i ? 'past' : k === i ? 'cur' : ''}"><span class="t num">${clockText(p.at + late)}</span><span class="b"><b>${m ? `<a href="#/${m[1]}">${esc(p.title)}</a>` : esc(p.title)}</b>${notes && p.note ? `<span class="n">${esc(p.note)}</span>` : ''}</span>${m ? `<span class="k k-${m[1]}">${m[2]}</span>` : ''}</li>`; }).join('')}</ol>`;
  $('#fn').onclick = () => { store.set('notes', !notes); this.render(el); }; $('#fp').onclick = () => print();
  clearInterval(tick); tick = setInterval(() => { if (programNow().i !== i && !el.matches(':active')) this.render(el); }, 2000);
}, leave() { clearInterval(tick); } };

/* Timer */
let tEnd = 0, tLeft = 60000, tInt;
P.timer = { title: 'Game timer', render(el) {
  el.innerHTML = `<div class="stack wide" style="text-align:center"><div class="timer" id="tt"></div><div class="row" style="justify-content:center"><button class="big go" id="tgo">Start</button><button class="big ghost" id="trs">Stop</button></div>
  <div class="row" style="justify-content:center">${[30, 60, 120, 180, 240, 300, 600].map(s => `<button class="ghost" data-s="${s}">${s < 60 ? s + ' sec' : s / 60 + ' min'}</button>`).join('')}</div><p class="dim">Performances are 4 minutes each.</p></div>`;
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
    const w = []; if (!pf.complete) w.push('Performance points are not included yet. Every judge must score all 4 teams. If a judge is absent, remove the name in Setup.'); if (pf.tie) w.push('Two teams are tied for Best Performance. Ask the judges to adjust a score.');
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

/* Tables */
P.tables = { title: 'Tables', render(el) {
  const st = S.settings, lost = S.guests.filter(g => !g.table);
  el.innerHTML = `<div class="stack wide"><div class="row between"><h1>Tables</h1><button class="ghost noprint" id="tp">Print</button></div>
  <div class="tables">${st.tables.map((t, i) => { const p = S.guests.filter(g => g.table === i + 1), free = st.seats - p.length; return `<section class="panel tbl" ${t ? gc(t - 1) : 'style="--gc:var(--gold)"'}><h2>Table ${i + 1}</h2><p><b>${t ? G(t - 1) : 'Host Family and Guests'}</b></p><ol>${p.map(g => `<li>${esc(g.name)}${isKid(g) ? ` <span class="dim">${g.type.toLowerCase()}</span>` : ''}</li>`).join('')}</ol><p class="${free < 0 ? 'gold' : 'dim'}">${free < 0 ? `${-free} too many` : free === 0 ? 'Full' : free === 1 ? '1 free chair' : free + ' free chairs'}</p></section>`; }).join('')}</div>
  ${lost.length ? `<p>No table yet: ${lost.map(g => esc(g.name)).join(', ')}. They get one when they register.</p>` : ''}<p class="dim noprint">To move someone, open Guests, tap Edit and change the table number.</p></div>`;
  $('#tp').onclick = () => print();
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
  <div class="cols"><section class="panel stack"><h2>Names</h2><label>4 teams, one per line<textarea id="s_groups" rows="4">${lines(s.groups)}</textarea></label><label>Team at each table: 1 to 4 in the order above, 0 for host family and guests<input id="s_tables" value="${esc(s.tables.join(', '))}"></label><label>Chairs per table<input type="number" id="s_seats" min="1" value="${s.seats}"></label><label>Families, one per line<textarea id="s_families" rows="6">${lines(s.families)}</textarea></label><p class="dim">If your guest list has family names, those are used instead.</p><label>Judges, one per line<textarea id="s_judges" rows="3">${lines(s.judges)}</textarea></label></section>
  <section class="panel stack"><h2>Rules</h2><label>Last minute to register for main prizes<input type="time" id="s_cutoff" value="${esc(s.cutoff)}" required></label>
    <label class="check"><input type="checkbox" id="s_raffleAdultsOnly" ${s.raffleAdultsOnly ? 'checked' : ''}> Adults only in the raffle. Kids and students are not included.</label><label class="check"><input type="checkbox" id="s_walkinsInRaffle" ${s.walkinsInRaffle ? 'checked' : ''}> Walk-ins join the raffle automatically. If off, staff can include a person in Guests.</label><label class="check"><input type="checkbox" id="s_randomConsolation" ${s.randomConsolation ? 'checked' : ''}> Give consolation prizes in random order</label><label class="check"><input type="checkbox" id="s_onePrize" ${s.onePrize ? 'checked' : ''}> One raffle prize per person</label>
    <label>Performance points added to the team total<select id="s_perfPoints">${[['score', "Judges' average score, up to 100"], ['place', 'Points by rank, same as a game'], ['none', 'Do not add']].map(o => `<option value="${o[0]}" ${s.perfPoints === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
    <label>Points for 1st, 2nd, 3rd and 4th<input id="s_places" value="${esc(s.places.join(', '))}"></label><label>Best Performance prize, if any<input id="s_performancePrize" value="${esc(s.performancePrize)}" placeholder="For example: ₱1,000"></label>
    <label>Team prizes, Champion first<textarea id="s_teamPrizes" rows="4">${lines(s.teamPrizes)}</textarea></label><label>Consequences for the 3rd Runner-Up<textarea id="s_consequences" rows="6">${lines(s.consequences)}</textarea></label></section>
  <section class="panel stack"><h2>Games</h2>${S.games.map(g => `<div class="row" style="flex-wrap:nowrap"><input data-gn="${g.id}" value="${esc(g.name)}" aria-label="Name of ${esc(g.name)}"><input data-gm="${g.id}" type="number" min="1" step="any" value="${g.mult}" style="width:76px" aria-label="Points multiplier for ${esc(g.name)}"></div>`).join('')}<p class="dim">The small box multiplies the points. 2 means double.</p></section>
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
    put('groups', gr); ['families', 'judges', 'teamPrizes', 'consequences'].forEach(k => put(k, L2(k))); put('flow', prog); put('places', pl); const tbs = $('#s_tables').value.split(',').map(Number); if (tbs.length && tbs.every(t => t >= 0 && t <= 4 && t % 1 === 0)) put('tables', tbs); else return toast('Tables: use only 0, 1, 2, 3 or 4, with commas'); put('seats', +$('#s_seats').value || 10); put('cutoff', $('#s_cutoff').value); put('performancePrize', cleanText($('#s_performancePrize').value)); ['raffleAdultsOnly', 'walkinsInRaffle', 'onePrize', 'randomConsolation'].forEach(k => put(k, $('#s_' + k).checked)); put('perfPoints', $('#s_perfPoints').value); put('theme', $('#s_theme').value); put('womenOnly', $$('[data-wo]').filter(c => c.checked).map(c => c.dataset.wo)); put('bgDim', +$('#s_bgDim').value);
    $$('[data-z]').forEach(i => { const z = S.prizes.find(x => x.id === i.dataset.z); if (z && z.name !== i.value) ops.push(['prize', { id: z.id, name: i.value }]); });
    S.games.forEach(g => { const n = $(`[data-gn="${g.id}"]`).value, x = +$(`[data-gm="${g.id}"]`).value; if (n !== g.name || x !== g.mult) ops.push(['game', { id: g.id, name: n, mult: x }]); });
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
  const id = location.hash.replace(/^#\/?/, '') || 'home';
  if (!P[id]) { location.hash = '#/'; return; }
  if (spinning) { spinning = false; }
  if (P[current] && P[current].leave) P[current].leave();
  clearTimeout(regTimer); regShown = null; if (!$('#pinf')) closeModal();
  current = id; document.title = P[id].title + ' | Chiombon Christmas Party';
  document.body.classList.toggle('kiosk', !!P[id].kiosk); document.body.classList.toggle('welcome-on', id === 'welcome');
  $('#nav').innerHTML = ['home', 'welcome', 'flow', 'program', 'register', 'raffle', 'scores', 'judge', 'board', 'photos', 'timer', 'bingo', 'awards', 'tables', 'guests', 'setup'].map(k => `<a href="#/${k}" class="${k === id ? 'on' : ''}">${{ photos: 'Photos', timer: 'Timer', guests: 'Guests', judge: 'Judges', board: 'Scoreboard', flow: 'Program', register: 'Register', awards: 'Awards' }[k] || P[k].title}</a>`).join('');
  openMenu(false);
  if (P[id].enter) P[id].enter(); P[id].render($('#page')); showSync(); scrollTo(0, 0);
}
applyTheme();
function openMenu(on) { $('#menu').hidden = !on; $('#burger').setAttribute('aria-expanded', on); }
$('#burger').onclick = () => { openMenu($('#menu').hidden); };
document.addEventListener('click', e => { if (!$('#menu').hidden && !e.target.closest('#menu,#burger')) openMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#menu').hidden) { openMenu(false); $('#burger').focus(); } });
document.addEventListener('fullscreenchange', () => { $('#full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
$('#full').onclick = () => { openMenu(false); const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().catch(() => {}); };
addEventListener('hashchange', route);
addEventListener('online', sync);
route();
if (document.fonts) document.fonts.load('650 20px Body').then(() => { if (current === 'raffle') P.raffle.update($('#page')); });
if (ONLINE) { if (!pin) { status = 'pin'; showSync(); askPin(false); } else sync(); setInterval(() => { if (pin && status !== 'pin') sync(); }, 6000); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
