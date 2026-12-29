/* Clocktower Helper. Storyteller tablet hosts a PeerJS room; player phones connect to it.
   ponytail: host re-sends each player's full view on every change. Fine for ~20 players; diff if it ever lags. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DATA = 'https://raw.githubusercontent.com/ThePandemoniumInstitute/botc-release/main/resources/data/';
const PREFIX = 'botc-helper-';
const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveller', 'fabled', 'loric', 'unknown'];
const app = $('#app'), dlg = $('#dlg');
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let mode = null, peer = null, status = '';

/* ───────── Storyteller (host) ───────── */
let S = null, dlgPid = null, setupOpen = true;
const conns = new Map(); // player id -> connection
let fails = 0, lockedUntil = 0; // wrong-password throttle: 10 misses locks joins for a minute

const role = id => S.script?.roles.find(r => r.id === id);
const player = id => S.players.find(p => p.id === id);
const evilTeam = r => !!r && (r.team === 'minion' || r.team === 'demon');
const isEvil = p => p.evil ?? evilTeam(role(p.role));
// Role icon; evil picks the alignment variant (defaults to the role's own team).
const icon = (r, evil = evilTeam(r)) => r?.image ? `<img class="ico" src="${esc(r.image[evil ? 1 : 0])}" alt="" loading="lazy" onerror="this.remove()">` : '';
const tidy = s => String(s || '').replace(/:reminder:/g, '●');
const seenEvil = p => p.shown ? evilTeam(role(p.shown)) : isEvil(p);

function startHost() {
  mode = 'host';
  status = 'connecting';
  peer = new Peer(PREFIX + S.key);
  peer.on('open', () => { status = 'online'; render(); });
  peer.on('connection', c => {
    c.on('data', m => hostMsg(c, m));
    c.on('close', () => { if (conns.get(c.pid) === c) { conns.delete(c.pid); render(); } });
  });
  peer.on('disconnected', () => { status = 'reconnecting'; render(); setTimeout(() => peer.destroyed || peer.reconnect(), 2000); });
  peer.on('error', e => {
    status = e.type; render();
    // ponytail: retries forever if another room holds this key (1 in 900k); close room and make a new one.
    if (e.type === 'unavailable-id') setTimeout(() => { peer.destroy(); startHost(); }, 3000);
  });
  sync();
}

function hostMsg(c, m) {
  if (!m || typeof m !== 'object' || c.rejected) return;
  if (m.t === 'join') {
    const name = String(m.name || '').trim().slice(0, 24), pid = String(m.pid || '').slice(0, 40);
    let p = player(pid);
    const badPw = m.pw !== S.pw;
    // Lock never blocks a known player with the right password, so a guesser cannot kick reconnecting players out.
    const locked = Date.now() < lockedUntil && !(p && !badPw);
    if (locked || badPw || !name || !pid || S.banned?.includes(pid) || (!p && S.players.length >= 20)) {
      if (!locked && badPw && ++fails >= 10) { fails = 0; lockedUntil = Date.now() + 60000; }
      c.rejected = true;
      c.send({ t: 'no', why: locked ? 'Too many wrong passwords. Try again in a minute.' : badPw ? 'Wrong password' : 'Cannot join this room' });
      setTimeout(() => c.close(), 500);
      return;
    }
    if (p) p.name = name;
    else S.players.push({ id: pid, name, role: null, shown: null, evil: null, dead: false, voteUsed: false, tags: '', awake: false, msg: null, reply: null });
    conns.get(pid)?.close();
    c.pid = pid;
    conns.set(pid, c);
    sync();
  } else if (m.t === 'pick' && c.pid) {
    const p = player(c.pid);
    if (p?.awake && Array.isArray(m.picks)) { p.reply = m.picks.slice(0, 10).map(x => String(x).slice(0, 40)); sync(); }
  }
}

const view = p => ({
  t: 'state', key: S.key, scriptName: S.script?.name, phase: S.phase, n: S.n,
  roles: (S.script?.roles || []).map(({ id, name, team, ability, image }) => ({ id, name, team, ability, image })),
  town: S.players.map(q => ({ name: q.name, dead: q.dead, voteUsed: q.voteUsed, me: q === p })),
  role: S.sent ? p.shown || p.role : null, evil: S.sent ? seenEvil(p) : null, awake: p.awake, msg: p.msg,
});

function sync() {
  localStorage.setItem('botc-host', JSON.stringify(S));
  for (const [pid, c] of conns) { const p = player(pid); if (p && c.open) c.send(view(p)); }
  render();
}

async function loadScript(file) {
  try {
    const json = JSON.parse(await file.text());
    if (!Array.isArray(json)) throw new Error('script must be a JSON array');
    const [roles, sheet] = await Promise.all(['roles.json', 'nightsheet.json'].map(f => fetch(DATA + f).then(r => r.json())))
      .catch(() => { alert('Official role data unavailable. Only roles fully defined in the script will have text.'); return [[], {}]; });
    S.sheet = sheet;
    S.script = parseScript(json, Object.fromEntries(roles.map(r => [r.id, r])));
    sync();
  } catch (e) { alert('Could not load script: ' + e.message); }
}

function setAwake(p, msg) {
  p.awake = !!msg;
  p.msg = msg || null;
  p.reply = null;
}

function roleOptions(sel) {
  return TEAMS.map(t => {
    const rs = S.script?.roles.filter(r => r.team === t) || [];
    return rs.length ? `<optgroup label="${t}">${rs.map(r => `<option value="${esc(r.id)}"${r.id === sel ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
}

function openDlg(pid, step) {
  const p = player(pid);
  if (!p) return;
  dlgPid = pid;
  const names = f => S.players.filter(f).map(q => q.name).join(', ') || 'none';
  const isTeam = t => q => role(q.role)?.team === t;
  const pre = step === 'minioninfo' ? `Your Demon: ${names(isTeam('demon'))}. Minions: ${names(isTeam('minion'))}.`
    : step === 'demoninfo' ? `Your Minions: ${names(isTeam('minion'))}. These characters are not in play:` : '';
  dlg.innerHTML = `<form method="dialog">
    <h2>${esc(p.name)}</h2>
    <div class="grid2">
      <label>Role <select name="role"><option value="">none</option>${roleOptions(p.role)}</select></label>
      <label>Player sees <select name="shown"><option value="">same as role</option>${roleOptions(p.shown)}</select></label>
      <label>Alignment <select name="evil">
        <option value="">by role</option><option value="0"${p.evil === false ? ' selected' : ''}>good</option><option value="1"${p.evil === true ? ' selected' : ''}>evil</option>
      </select></label>
      <label>Reminders <input name="tags" value="${esc(p.tags)}" placeholder="poisoned, drunk"></label>
    </div>
    <p class="row">
      <label class="chk"><input type="checkbox" name="dead"${p.dead ? ' checked' : ''}> Dead</label>
      <label class="chk"><input type="checkbox" name="voteUsed"${p.voteUsed ? ' checked' : ''}> Ghost vote used</label>
      <span class="grow"></span>
      <button type="button" data-act="move" data-d="-1">◀ seat</button>
      <button type="button" data-act="move" data-d="1">seat ▶</button>
      <button type="button" data-act="kick" class="danger">Remove</button>
    </p>
    <h3>Night message</h3>
    <textarea name="text" rows="2" placeholder="Text shown to this player">${esc(pre)}</textarea>
    <details><summary>Show characters</summary><div class="chips">${(S.script?.roles || []).map(r =>
      `<label><input type="checkbox" name="mr" value="${esc(r.id)}">${esc(r.name)}</label>`).join('')}</div></details>
    <details><summary>Show players</summary><div class="chips">${S.players.map(q =>
      `<label><input type="checkbox" name="mp" value="${esc(q.name)}">${esc(q.name)}</label>`).join('')}</div></details>
    <p class="row">Ask to choose
      <input type="number" name="askN" value="1" min="1" max="5">
      <select name="askKind"><option value="">nothing</option><option value="players">player(s)</option><option value="roles">character(s)</option></select>
    </p>
    <p class="row">
      <button type="button" data-act="send" class="primary">Wake &amp; send</button>
      <button type="button" data-act="sleep">Put to sleep</button>
      <b id="reply"></b><span class="grow"></span>
      <button value="ok">Close</button>
    </p>
  </form>`;
  dlg.showModal();
  render();
}

dlg.addEventListener('change', e => {
  const p = player(dlgPid), f = dlg.querySelector('form');
  if (!p || !['role', 'shown', 'evil', 'dead', 'voteUsed', 'tags'].includes(e.target.name)) return;
  p.role = f.role.value || null;
  p.shown = f.shown.value || null;
  p.evil = f.evil.value === '' ? null : f.evil.value === '1';
  p.dead = f.dead.checked;
  p.voteUsed = f.voteUsed.checked;
  p.tags = f.tags.value.slice(0, 80);
  sync();
});

const hostActs = {
  night() { S.phase = 'night'; S.n++; S.done = {}; S.players.forEach(p => setAwake(p)); sync(); },
  day() { S.phase = 'day'; S.players.forEach(p => setAwake(p)); sync(); },
  deal() {
    if (!S.script) return alert('Load a script first.');
    if (S.players.some(p => p.role) && !confirm('Replace the roles already assigned?')) return;
    const ids = deal(S.script.roles, S.players.length);
    S.players.forEach((p, i) => { p.role = ids[i] || null; p.shown = null; p.evil = null; });
    sync();
  },
  sendRoles() { S.sent = true; sync(); },
  close() {
    if (!confirm('Close this room? The game is lost.')) return;
    localStorage.removeItem('botc-host');
    peer.destroy();
    location.reload();
  },
  p(d) { openDlg(d.id, d.step); },
  tog(d) { const p = player(d.id); setAwake(p, p.awake ? null : { mid: Date.now(), text: '' }); sync(); },
  done(d) { S.done[d.id] = !S.done[d.id]; sync(); },
  move(d) {
    const i = S.players.findIndex(p => p.id === dlgPid), j = i + +d.d;
    if (j < 0 || j >= S.players.length) return;
    [S.players[i], S.players[j]] = [S.players[j], S.players[i]];
    sync();
  },
  kick() {
    if (!confirm('Remove this player?')) return;
    const c = conns.get(dlgPid);
    if (c) { c.rejected = true; conns.delete(dlgPid); c.send({ t: 'no', why: 'Removed by the storyteller' }); setTimeout(() => c.close(), 500); }
    // ponytail: ban is by client-chosen id; a removed player who still knows the password can rejoin as a new, visible player. Close the room and make a new password if that matters.
    (S.banned ||= []).push(dlgPid);
    S.players = S.players.filter(p => p.id !== dlgPid);
    dlg.close();
    sync();
  },
  send() {
    const f = dlg.querySelector('form'), vals = n => [...f.querySelectorAll(`[name=${n}]:checked`)].map(i => i.value);
    setAwake(player(dlgPid), {
      mid: Date.now(), text: f.text.value.slice(0, 500), roles: vals('mr'), players: vals('mp'),
      ask: f.askKind.value ? { kind: f.askKind.value, n: Math.max(1, Math.min(5, +f.askN.value || 1)) } : null,
    });
    sync();
  },
  sleep() { setAwake(player(dlgPid)); sync(); },
};

function renderHost() {
  const inPlay = id => S.players.filter(p => p.role === id || p.shown === id);
  const setup = S.players.map(p => role(p.role)).filter(r => r?.setup).map(r => r.name);
  const N = S.players.length, R = N > 10 ? 44 : 40; // seat circle radius, % of the box
  const card = (p, i) => `<button class="card${p.dead ? ' dead' : ''}${p.awake ? ' awake' : ''}${isEvil(p) ? ' evil' : ''}" data-act="p" data-id="${esc(p.id)}"
      style="left:${(50 + R * Math.sin(2 * Math.PI * i / N)).toFixed(2)}%;top:${(50 - R * Math.cos(2 * Math.PI * i / N)).toFixed(2)}%">
      <i class="dot${conns.get(p.id)?.open ? ' on' : ''}"></i>${icon(role(p.role), isEvil(p))}<b>${esc(p.name)}</b>
      <span>${esc(role(p.role)?.name || '—')}${p.shown ? ` <small>(sees ${esc(role(p.shown)?.name)})</small>` : ''}</span>
      <small>${p.dead ? '💀 ' : ''}${p.voteUsed ? 'vote used ' : ''}${esc(p.tags)}</small>
      ${p.reply ? `<em>chose: ${esc(p.reply.join(', '))}</em>` : ''}</button>`;
  const night = S.phase === 'night' ? S.n : S.n + 1; // by day, preview the coming night
  const steps = S.script ? nightSteps(S.script.roles, S.sheet || {}, night === 1) : [];
  const roleRow = r => `<li class="${inPlay(r.id).length ? 'in' : ''}">${icon(r)}<b>${esc(r.name)}</b><small>${esc(r.ability)}</small></li>`;
  const scroll = [...app.querySelectorAll('aside')].map(e => e.scrollTop);
  const step = s => {
    const who = s.id === 'minioninfo' ? S.players.filter(p => role(p.role)?.team === 'minion')
      : s.id === 'demoninfo' ? S.players.filter(p => role(p.role)?.team === 'demon') : inPlay(s.id);
    return `<li class="${who.length ? '' : 'off '}${S.done[s.id] ? 'done' : ''}">
      <label class="chk"><input type="checkbox" data-act="done" data-id="${esc(s.id)}"${S.done[s.id] ? ' checked' : ''}> ${icon(role(s.id))}<b>${esc(s.name)}</b></label>
      <small>${esc(tidy(s.reminder))}</small>
      <div class="row">${who.map(p => `<span class="who">
        <button data-act="p" data-id="${esc(p.id)}" data-step="${esc(s.id)}">${p.dead ? '💀 ' : ''}${esc(p.name)}${role(s.id) && p.role !== s.id ? ' (thinks)' : ''}</button>
        <button data-act="tog" data-id="${esc(p.id)}" class="${p.awake ? 'primary' : ''}">${p.awake ? 'Sleep' : 'Wake'}</button>
        ${p.reply ? `<em>chose: ${esc(p.reply.join(', '))}</em>` : ''}</span>`).join('')}</div></li>`;
  };
  app.innerHTML = `
    <header>
      <h1>Room <b>${S.key}</b></h1><span>password <b>${esc(S.pw)}</b></span><span class="st">${esc(status)}</span>
      <span class="grow"></span>
      <b>${S.phase === 'lobby' ? 'Lobby' : `${S.phase === 'night' ? 'Night' : 'Day'} ${S.n}`}</b>
      ${S.phase === 'night' ? '<button data-act="day" class="primary">Start day</button>' : `<button data-act="night" class="primary">Start night ${S.n + 1}</button>`}
    </header>
    <details id="setup"${setupOpen ? ' open' : ''}><summary>Setup — ${esc(S.script?.name || 'no script loaded')}</summary>
      <p class="row">
        <label>Script JSON <input type="file" id="file" accept=".json,application/json"></label>
        <button data-act="deal">Deal roles at random</button>
        <button data-act="sendRoles"${S.sent ? ' disabled' : ''}>${S.sent ? 'Roles sent ✓' : 'Send roles to players'}</button>
        <span class="grow"></span><button data-act="close" class="danger">Close room</button>
      </p>
      ${setup.length ? `<p class="warn">Setup-changing characters in play: ${esc(setup.join(', '))}. Adjust roles by hand.</p>` : ''}
      <p><small>Keep this screen hidden from players. Tap a player to edit, reorder seats, or message them.</small></p>
    </details>
    <div class="board">
      <aside><h2>Characters</h2>${TEAMS.map(t => { const rs = S.script?.roles.filter(r => r.team === t) || []; return rs.length ? `<h3>${t}</h3><ul class="roles">${rs.map(roleRow).join('')}</ul>` : ''; }).join('') || '<p><small>Load a script in Setup.</small></p>'}</aside>
      <section class="circle">${S.players.map(card).join('') || '<p class="empty">Waiting for players to join…</p>'}</section>
      <aside><h2>Night ${night} order</h2><ol class="steps">${steps.map(step).join('') || '<li><small>No script loaded.</small></li>'}</ol></aside>
    </div>`;
  app.querySelectorAll('aside').forEach((e, i) => { e.scrollTop = scroll[i] || 0; });
  $('#setup').ontoggle = e => { setupOpen = e.target.open; };
  $('#file').onchange = e => e.target.files[0] && loadScript(e.target.files[0]);
  if (dlg.open) {
    const p = player(dlgPid);
    $('#reply').textContent = !p ? '' : p.reply ? 'Chose: ' + p.reply.join(', ') : p.awake ? 'Awake' : 'Asleep';
  }
}

/* ───────── Player ───────── */
let P = null, V = null, conn = null, retryT = 0;
let picks = [], sentMid = null, reveal = false, wasAwake = false, lastMid = null, flash = false;

const wakeLock = () => navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => { if (mode === 'player' && !document.hidden) wakeLock(); });

function join() {
  mode = 'player';
  localStorage.setItem('botc-player', JSON.stringify(P));
  clearTimeout(retryT);
  status = 'connecting…';
  peer?.destroy();
  const me = peer = new Peer();
  const retry = () => { if (mode === 'player' && peer === me) { clearTimeout(retryT); retryT = setTimeout(join, 3000); } };
  me.on('open', () => {
    conn = me.connect(PREFIX + P.key, { serialization: 'json', reliable: true });
    conn.on('open', () => conn.send({ t: 'join', pw: P.pw, name: P.name, pid: P.pid }));
    conn.on('data', playerMsg);
    conn.on('close', () => { if (mode !== 'player' || peer !== me) return; status = 'connection lost — retrying'; render(); retry(); });
  });
  me.on('error', e => { status = e.type === 'peer-unavailable' ? 'room not found — retrying' : e.type + ' — retrying'; render(); retry(); });
  render();
}

function leave(why) {
  mode = null; V = null; status = why || '';
  clearTimeout(retryT);
  localStorage.removeItem('botc-player');
  peer?.destroy();
  render();
}

function playerMsg(m) {
  if (m?.t === 'no') return leave(m.why);
  if (m?.t !== 'state') return;
  V = m;
  V.n = +V.n || 0;
  if (V.msg?.ask) V.msg.ask.n = +V.msg.ask.n || 1;
  status = '';
  const mid = V.msg?.mid ?? null;
  if (V.awake && (!wasAwake || mid !== lastMid)) {
    picks = []; sentMid = null; flash = true;
    navigator.vibrate?.([400, 150, 400, 150, 400]); // Android only; iOS has no vibration API
  }
  wasAwake = V.awake; lastMid = mid;
  render();
}

const playerActs = {
  reveal() { reveal = !reveal; render(); },
  leave() { if (confirm('Leave this room?')) leave(); },
  pick(d) {
    const i = picks.indexOf(d.v);
    if (i >= 0) picks.splice(i, 1);
    else { picks.push(d.v); if (picks.length > V.msg.ask.n) picks.shift(); }
    sentMid = null;
    render();
  },
  submit() { conn.send({ t: 'pick', picks }); sentMid = V.msg.mid; render(); },
};

function renderPlayer() {
  if (!V) {
    app.innerHTML = `<div class="center"><h1>Room ${esc(P.key)}</h1><p>${esc(status)}</p><button data-act="leave">Cancel</button></div>`;
    return;
  }
  const r = id => V.roles.find(x => x.id === id);
  const mine = r(V.role), m = V.msg || {};
  const roleLine = x => `<li>${icon(x)}<b>${esc(x.name)}</b> <small>${esc(x.team)}</small><br>${esc(x.ability)}</li>`;
  let overlay = '';
  if (V.awake) {
    const ask = m.ask, opts = !ask ? [] : ask.kind === 'players' ? V.town.map(t => t.name) : V.roles.map(x => x.name);
    overlay = `<div class="overlay wake${flash ? ' flash' : ''}">
      <h1>Open your eyes</h1>
      ${m.text ? `<p class="big">${esc(m.text)}</p>` : ''}
      ${m.players?.length ? `<p class="big">${m.players.map(esc).join(' · ')}</p>` : ''}
      ${m.roles?.length ? `<ul class="sheet">${m.roles.map(r).filter(Boolean).map(roleLine).join('')}</ul>` : ''}
      ${ask ? `<h2>Choose ${ask.n} ${ask.kind === 'players' ? 'player' : 'character'}${ask.n > 1 ? 's' : ''}</h2>
        <div class="chips">${opts.map(o => `<button data-act="pick" data-v="${esc(o)}" class="${picks.includes(o) ? 'primary' : ''}">${esc(o)}</button>`).join('')}</div>
        <button data-act="submit" class="primary"${picks.length === ask.n ? '' : ' disabled'}>${sentMid === m.mid ? 'Sent ✓' : 'Confirm'}</button>` : ''}
    </div>`;
    flash = false;
  } else if (V.phase === 'night') {
    overlay = `<div class="overlay sleep"><p>Night ${V.n}<br>Close your eyes.<br><small>Keep this screen on. Your phone buzzes when you are woken.</small></p></div>`;
  }
  app.innerHTML = `
    <header><h1>Room <b>${esc(V.key)}</b></h1><span class="grow"></span>
      <b>${V.phase === 'lobby' ? 'Lobby' : `${V.phase === 'night' ? 'Night' : 'Day'} ${V.n}`}</b></header>
    <button class="mine${reveal && mine ? (V.evil ? ' evil' : ' good') : ''}" data-act="reveal">${
      !mine ? 'No role yet — wait for the storyteller'
      : !reveal ? 'Tap to show your role'
      : `${icon(mine, V.evil)}<b>${esc(mine.name)}</b><small>${esc(mine.team)} · you are ${V.evil ? 'evil' : 'good'}</small><span>${esc(mine.ability)}</span><small>tap to hide</small>`}</button>
    <h2>Town</h2>
    <ol class="town">${V.town.map(t => `<li class="${t.dead ? 'dead' : ''}">${esc(t.name)}${t.me ? ' (you)' : ''}${t.dead ? ' 💀' : ''}${t.voteUsed ? ' <small>vote used</small>' : ''}</li>`).join('')}</ol>
    <h2>${esc(V.scriptName || 'Script')}</h2>
    ${TEAMS.map(t => { const rs = V.roles.filter(x => x.team === t); return rs.length ? `<details><summary>${t} (${rs.length})</summary><ul class="sheet">${rs.map(roleLine).join('')}</ul></details>` : ''; }).join('')}
    <p><button data-act="leave">Leave room</button></p>${overlay}`;
}

/* ───────── Home + wiring ───────── */
function renderHome() {
  app.innerHTML = `<div class="center">
    <h1>Clocktower Helper</h1>
    <p>Companion for the physical game. Not affiliated with The Pandemonium Institute.</p>
    ${status ? `<p class="warn">${esc(status)}</p>` : ''}
    <form id="join"><h2>Join a room</h2>
      <input name="key" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="Room key" required>
      <input name="pw" placeholder="Password" autocomplete="off" required>
      <input name="name" placeholder="Your name" maxlength="24" required>
      <button class="primary">Join</button></form>
    <form id="host"><h2>Storyteller</h2>
      <input name="pw" placeholder="Choose a room password" autocomplete="off" required>
      <button>Create room</button></form>
  </div>`;
  $('#join').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    P = { key: f.key.value, pw: f.pw.value, name: f.name.value.trim(), pid: crypto.randomUUID() };
    wakeLock();
    join();
  };
  $('#host').onsubmit = e => {
    e.preventDefault();
    S = { key: String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000), pw: e.target.pw.value,
      script: null, sheet: null, players: [], phase: 'lobby', n: 0, sent: false, done: {} };
    startHost();
  };
}

function render() { app.className = mode || ''; (mode === 'host' ? renderHost : mode === 'player' ? renderPlayer : renderHome)(); }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  const fn = b && (mode === 'host' ? hostActs : playerActs)[b.dataset.act];
  if (fn) fn(b.dataset);
});

if (typeof Peer === 'undefined') app.textContent = 'Could not load the connection library. Check your internet and reload.';
else if ((S = load('botc-host'))) startHost();
else if ((P = load('botc-player'))) join();
else render();
