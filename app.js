/* Clocktower Helper. Storyteller tablet hosts a PeerJS room; player phones connect to it.
   ponytail: host re-sends each player's full view on every change. Fine for ~20 players; diff if it ever lags. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DATA = 'https://raw.githubusercontent.com/ThePandemoniumInstitute/botc-release/main/resources/data/';
const PREFIX = 'botc-helper-';
const CORE = ['townsfolk', 'outsider', 'minion', 'demon'];
// Built-in scripts. Editions are read from the official data by edition id; FIXED holds scripts given as id lists.
const PRESETS = { tb: 'Trouble Brewing', snv: 'Sects & Violets', bmr: 'Bad Moon Rising', pot: 'The Passage of Time', agc: 'A Grimm Chorus', oio: 'One in one out' };
const FIXED = {
  pot: 'shugenja pixie general snakecharmer monk savant alsaahir engineer huntsman fisherman princess cannibal banshee plaguedoctor barber mutant damsel puzzlemaster psychopath wizard boomdandy organgrinder imp shabaloth fanggu harlot butcher gangster voudon sentinel'.split(' '),
  agc: 'general villageidiot towncrier innkeeper gambler exorcist amnesiac nightwatchman slayer fisherman soldier minstrel cannibal damsel drunk golem politician godfather summoner assassin scarletwoman yaggababble pukka ojo po thief harlot judge beggar scapegoat'.split(' '),
  oio: 'steward knight highpriestess villageidiot snakecharmer fortuneteller oracle monk amnesiac fisherman seamstress farmer cannibal ogre goon recluse drunk poisoner harpy spy mezepheles kazali imp ojo fanggu spiritofivory'.split(' '),
};
const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveller', 'fabled', 'loric', 'unknown'];
const app = $('#app'), dlg = $('#dlg');
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let mode = null, peer = null, status = '';
// Opened from a storyteller's join link (#j=KEY.PASSWORD)? Read it, then take it out of the address bar.
const invite = (() => {
  const m = location.hash.match(/^#j=(.+)$/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname);
  try { const s = decodeURIComponent(m[1]), i = s.indexOf('.'); return i > 0 ? { key: s.slice(0, i), pw: s.slice(i + 1) } : null; } catch { return null; }
})();
const T_ = (k, ...a) => esc(t(k, ...a)); // translated + escaped, for HTML
const langBtn = () => `<button data-act="lang" class="lang" aria-label="Language">${lang === 'en' ? 'RO' : 'EN'}</button>`;
const phaseLabel = (phase, n) => phase === 'lobby' ? T_('lobby') : `${T_(phase)} ${+n}`;

/* ───────── Storyteller (host) ───────── */
const hide = load('botc-hide') || {}; // side panels hidden on this device: {l, r}
let S = null, dlgPid = null, dlgStep = null, placing = null; // placing: reminder token waiting for a seat tap
const conns = new Map(); // player id -> connection
let fails = 0, lockedUntil = 0; // wrong-password throttle: 10 misses locks joins for a minute

const role = id => S.script?.roles.find(r => r.id === id);
const player = id => S.players.find(p => p.id === id);
const evilTeam = r => !!r && (r.team === 'minion' || r.team === 'demon');
const isEvil = p => p.evil ?? evilTeam(role(p.role));
// Role icon; evil picks the alignment variant (defaults to the role's own team).
const icon = (r, evil = evilTeam(r)) => r?.image ? `<img class="ico" src="${esc(r.image[evil ? 1 : 0])}" alt="" loading="lazy" onerror="this.remove()">` : '';
// Ability text in the device language; falls back to what the script / official data gave.
const abil = r => (lang === 'ro' && !r.custom && RO_ABILITY[r.id]) || r.ability;
const tidy = s => String(s || '').replace(/:reminder:/g, '●');
const seenEvil = p => p.shown ? evilTeam(role(p.shown)) : isEvil(p);

function startHost() {
  mode = 'host';
  status = 'connecting';
  wakeLock();
  peer = new Peer(PREFIX + S.key);
  peer.on('open', () => { status = 'online'; render(); });
  peer.on('connection', c => {
    c.on('data', m => hostMsg(c, m));
    c.on('close', () => { if (conns.get(c.pid) === c) { conns.delete(c.pid); render(); } });
  });
  peer.on('disconnected', () => { status = 'reconnecting'; render(); const me = peer; setTimeout(() => { if (!me.destroyed && me.disconnected) me.reconnect(); }, 2000); });
  peer.on('error', e => {
    status = e.type; render();
    // ponytail: retries forever if another room holds this key (1 in 900k); close room and make a new one.
    if (e.type === 'unavailable-id') setTimeout(() => { peer.destroy(); startHost(); }, 3000);
  });
  sync();
}

const newPlayer = (id, name) => ({ id, name, sawRole: null, role: null, shown: null, evil: null, dead: false, voteUsed: false, tags: '', marks: [], awake: false, msg: null, reply: null });
// Info cards the storyteller can show; each phone renders the card in its own language.
const CARDS = ['thisIsDemon', 'theseAreMinions', 'notInPlay', 'youAre', 'thisPlayerIs', 'selectedYou', 'useAbility', 'makeChoice', 'nominatedToday', 'votedToday', 'yes', 'no'];
// Demon bluffs: up to 3 good characters that are not in town.
const bluffPool = () => (S.script?.roles || []).filter(r => (r.team === 'townsfolk' || r.team === 'outsider') && !(S.bag || []).includes(r.id) && !S.players.some(p => p.role === r.id));
const bluffs = () => (S.bluffs || []).filter(id => bluffPool().some(r => r.id === id));
// Reminder token "roleId|text" on player pid -> chip; tapping the chip takes the token off.
const markChip = (v, pid) => { const i = v.indexOf('|'); return `<span class="mk tap" data-act="unmark" data-id="${esc(pid)}" data-v="${esc(v)}">${icon(role(v.slice(0, i)))}${esc(v.slice(i + 1))}</span>`; };

// What the storyteller last showed this player (characters / players), as a board chip.
const seen = p => {
  const e = p.log?.at(-1);
  const names = e ? [...e.roles.map(id => role(id)?.name).filter(Boolean), ...e.players] : [];
  return names.length ? `<span class="mk seen">👁 ${esc(names.join(', '))}${e.seen ? ' ✓' : ' …'}</span>` : '';
};

// Game log: every storyteller action and every player response. k = kind, x = detail.
function logEv(p, k, x) {
  (S.log ||= []).push({ t: Date.now(), pid: p?.id || null, name: p?.name || null, k, x: x ?? null });
  if (S.log.length > 600) S.log.splice(0, 100);
}
const tokName = v => v.slice(v.indexOf('|') + 1);
const msgText = x => [CARDS.includes(x.card) ? t('card_' + x.card) : '', x.text, ...x.roles, ...x.players, x.ask ? t('choose', x.ask.n, x.ask.kind === 'players') : ''].filter(Boolean).join(' · ');
const logLine = (e, withName) => `<li><small>${new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small> ${withName && e.name ? `<b>${esc(e.name)}</b>: ` : ''}${esc(e.k === 'msg' ? t('lg_msg', msgText(e.x)) : t('lg_' + e.k, e.x))}</li>`;
// What the phone shows as "your role", and whether the player has opened it.
const phoneRole = p => p.shown || p.role;
const known = p => !!S.sent && !!p.sawRole && p.sawRole === phoneRole(p);
// The phone put the night message on screen.
function ackMsg(p) {
  p.msg.seen = true;
  const e = p.log?.at(-1);
  if (e && e.mid === p.msg.mid) e.seen = true;
  logEv(p, 'seenMsg');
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
      c.send({ t: 'no', why: locked ? 'noLocked' : badPw ? 'noPw' : 'noJoin' });
      setTimeout(() => c.close(), 500);
      return;
    }
    if (p) p.name = name;
    else { S.players.push(newPlayer(pid, name)); logEv(player(pid), 'joined'); }
    conns.get(pid)?.close();
    c.pid = pid;
    conns.set(pid, c);
    sync();
  } else if (m.t === 'pick' && c.pid) {
    const p = player(c.pid);
    if (p?.awake && Array.isArray(m.picks)) { p.reply = m.picks.slice(0, 10).map(x => String(x).slice(0, 40)); logEv(p, 'reply', p.reply.join(', ')); sync(); }
  } else if (m.t === 'saw' && c.pid) { // the player opened their role card
    const p = player(c.pid);
    if (p && S.sent && phoneRole(p) && p.sawRole !== phoneRole(p)) { p.sawRole = phoneRole(p); logEv(p, 'sawRole', role(p.sawRole)?.name); sync(); }
  } else if (m.t === 'ack' && c.pid) { // the phone displayed the night message
    const p = player(c.pid);
    if (p?.msg && p.msg.mid === m.mid && !p.msg.seen) { ackMsg(p); sync(); }
  }
}

const view = p => ({
  t: 'state', key: S.key, scriptName: S.script?.name, n: S.n,
  phase: S.phase === "lobby" && S.n ? S.prev || "day" : S.phase, // a mid-game visit to setup is invisible to phones
  roles: (S.script?.roles || []).map(({ id, name, team, ability, image, custom }) => ({ id, name, team, ability, image, custom })),
  town: S.players.map(q => ({ name: q.name, dead: q.dead, voteUsed: q.voteUsed, me: q === p })),
  role: S.sent ? p.shown || p.role : null, evil: S.sent ? seenEvil(p) : null, awake: p.awake, msg: p.msg,
});

function sync() {
  localStorage.setItem('botc-host', JSON.stringify(S));
  for (const [pid, c] of conns) { const p = player(pid); if (p && c.open) c.send(view(p)); }
  render();
}

// src: a File (custom script JSON) or a PRESETS key.
async function loadScript(src) {
  try {
    const [roles, sheet] = await Promise.all(['roles.json', 'nightsheet.json'].map(f => fetch(DATA + f).then(r => r.json())))
      .catch(() => { alert(t('dataFail')); return [[], {}]; });
    const json = src instanceof File ? JSON.parse(await src.text())
      : [{ id: '_meta', name: PRESETS[src] }, ...(FIXED[src] || roles.filter(r => r.edition === src && CORE.includes(r.team)).map(r => r.id))];
    if (!Array.isArray(json)) throw new Error(t('notArray'));
    S.sheet = sheet;
    S.script = parseScript(json, Object.fromEntries(roles.map(r => [r.id, r])));
    S.bag = [];
    S.bluffs = [];
    sync();
  } catch (e) { alert(t('scriptFail', e.message)); }
}

function setAwake(p, msg) {
  p.awake = !!msg;
  p.msg = msg || null;
  p.reply = null;
  if (p.bot && msg) setTimeout(() => { if (p.msg === msg && !msg.seen) { ackMsg(p); sync(); } }, 400);
  // Test bots answer a "choose" request on their own, at random, so the flow can be tried solo.
  if (p.bot && msg?.ask) setTimeout(() => {
    if (p.msg !== msg) return;
    const opts = msg.ask.kind === 'players' ? S.players.map(q => q.name) : S.script?.roles.map(r => r.name) || [];
    p.reply = shuffle(opts).slice(0, msg.ask.n);
    logEv(p, 'reply', p.reply.join(', '));
    sync();
  }, 1200);
}

// inTown: offer only characters picked for this town (plus Travellers, which are always set by hand,
// and the player's current role). With no town picked yet, the whole script is offered.
function roleOptions(sel, inTown) {
  const bag = S.bag || [], limit = inTown && bag.length;
  return TEAMS.map(tm => {
    const rs = S.script?.roles.filter(r => r.team === tm && tm !== 'fabled' && tm !== 'loric' && (!limit || bag.includes(r.id) || r.id === sel || tm === 'traveller')) || [];
    return rs.length ? `<optgroup label="${T_('team_' + tm)}">${rs.map(r => `<option value="${esc(r.id)}"${r.id === sel ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
}

// One dialog, three views: 'set' = the player's grimoire entry; 'msg' = what to show them tonight
// (only while they are awake at night); 'log' = everything that happened with this player.
function openDlg(pid, step, tab) {
  const p = player(pid);
  if (!p) return;
  dlgPid = pid;
  dlgStep = step || null;
  const canMsg = S.phase === 'night' && p.awake;
  tab = tab === 'log' ? 'log' : canMsg ? tab || (step ? 'msg' : 'set') : 'set';
  const tabBtn = (k, label) => `<button type="button" data-act="tab" data-tab="${k}" class="${tab === k ? 'primary' : ''}">${label}</button>`;
  const head = `<h2>${icon(role(p.role), isEvil(p))} ${esc(p.name)} <small>${esc(role(p.role)?.name || '')}${p.dead ? ' 💀' : ''}</small></h2>
    <div class="tabs">${tabBtn('set', T_('tabPlayer'))}${canMsg ? tabBtn('msg', T_('nightMsg')) : ''}${tabBtn('log', T_('logT'))}</div>`;
  const closeBtn = `<button value="ok">${T_('close')}</button>`;
  let body;
  if (tab === 'log') {
    const mine = (S.log || []).filter(e => e.pid === p.id).reverse();
    body = `<ul class="log">${mine.map(e => logLine(e)).join('') || `<li><small>${T_('logEmpty')}</small></li>`}</ul><p class="row"><span class="grow"></span>${closeBtn}</p>`;
  } else if (tab === 'set') {
    const town = (S.script?.roles || []).filter(r => (S.bag || []).includes(r.id) || S.players.some(q => q.role === r.id) || r.team === 'fabled');
    const marks = p.marks || [];
    const onPhone = role(phoneRole(p));
    body = `<p class="phone"><small>${T_('phoneRole')}:</small> ${onPhone && S.sent ? `${icon(onPhone, seenEvil(p))}<b>${esc(onPhone.name)}</b> · ` : ''}<span class="${known(p) ? 'ok' : 'warn'}">${!S.sent || !onPhone ? T_('rsNotSent') : known(p) ? T_('rsSeen') : T_('rsSent')}</span></p>
    <div class="grid2">
      <label>${T_('role')} <select name="role"><option value="">${T_('none')}</option>${roleOptions(p.role, S.phase === 'lobby')}</select></label>
      <label>${T_('playerSees')} <select name="shown"><option value="">${T_('sameAsRole')}</option>${roleOptions(p.shown)}</select></label>
      <label>${T_('alignment')} <select name="evil">
        <option value="">${T_('byRole')}</option><option value="0"${p.evil === false ? ' selected' : ''}>${T_('good')}</option><option value="1"${p.evil === true ? ' selected' : ''}>${T_('evil')}</option>
      </select></label>
      <label>${T_('reminders')} <input name="tags" value="${esc(p.tags)}" placeholder="${T_('tagsPh')}"></label>
    </div>
    <p class="row">
      <label class="chk"><input type="checkbox" name="dead"${p.dead ? ' checked' : ''}> ${T_('dead')}</label>
      <label class="chk"><input type="checkbox" name="voteUsed"${p.voteUsed ? ' checked' : ''}> ${T_('ghostVote')}</label>
    </p>
    <h3>${T_('markers')}</h3>
    <div class="chips">${town.flatMap(r => (r.reminders || []).map(x => {
      const v = r.id + '|' + x;
      return `<label><input type="checkbox" name="mk" value="${esc(v)}"${marks.includes(v) ? ' checked' : ''}>${icon(r)}${esc(x)}</label>`;
    })).join('') || `<small>${T_('noMarkers')}</small>`}</div>
    <p class="row">
      <button type="button" data-act="move" data-d="-1">${T_('seatL')}</button>
      <button type="button" data-act="move" data-d="1">${T_('seatR')}</button>
      <button type="button" data-act="kick" class="danger">${T_('remove')}</button>
      <span class="grow"></span>${closeBtn}
    </p>`;
  } else {
    const names = f => S.players.filter(f).map(q => q.name).join(', ') || t('nobody');
    const isTeam = tm => q => role(q.role)?.team === tm;
    const pre = step === 'minioninfo' ? t('minionPre', names(isTeam('demon')), names(isTeam('minion')))
      : step === 'demoninfo' ? t('demonPre', names(isTeam('minion'))) : '';
    // Info steps arrive with the right card and picks already ticked.
    const preCard = step === 'minioninfo' ? 'thisIsDemon' : step === 'demoninfo' ? 'notInPlay' : '';
    const preRoles = step === 'demoninfo' ? bluffs() : [];
    const prePlayers = step === 'minioninfo' ? S.players.filter(isTeam('demon')).map(q => q.name) : [];
    body = `<p class="row"><label>${T_('card')} <select name="card"><option value="">—</option>${CARDS.map(k => `<option value="${k}"${k === preCard ? ' selected' : ''}>${T_('card_' + k)}</option>`).join('')}</select></label></p>
    <textarea name="text" rows="2" placeholder="${T_('textPh')}">${esc(pre)}</textarea>
    <h3>${T_('showPlayers')}</h3>
    <div class="chips">${S.players.map(q =>
      `<label><input type="checkbox" name="mp" value="${esc(q.name)}"${prePlayers.includes(q.name) ? ' checked' : ''}>${esc(q.name)}</label>`).join('')}</div>
    <h3>${T_('showChars')}</h3>
    <div class="chips">${(S.script?.roles || []).map(r =>
      `<label><input type="checkbox" name="mr" value="${esc(r.id)}"${preRoles.includes(r.id) ? ' checked' : ''}>${icon(r)}${esc(r.name)}</label>`).join('')}</div>
    <p class="row">${T_('askChoose')}
      <input type="number" name="askN" value="1" min="1" max="5">
      <select name="askKind"><option value="">${T_('nothing')}</option><option value="players">${T_('askPlayers')}</option><option value="roles">${T_('askRoles')}</option></select>
    </p>
    <p class="row sticky">
      <button type="button" data-act="send" class="primary">${T_('send')}</button>
      <button type="button" data-act="sleep">${T_('putSleep')}</button>
      <b id="reply"></b><span class="grow"></span>${closeBtn}
    </p>`;
  }
  dlg.innerHTML = `<form method="dialog">${head}${body}</form>`;
  if (!dlg.open) dlg.showModal();
  render();
}

// Whole-game log, newest first.
function openLog() {
  dlgPid = null;
  dlg.innerHTML = `<form method="dialog"><h2>${T_('logT')}</h2>
    <ul class="log">${(S.log || []).slice().reverse().map(e => logLine(e, true)).join('') || `<li><small>${T_('logEmpty')}</small></li>`}</ul>
    <p class="row"><span class="grow"></span><button value="ok">${T_('close')}</button></p></form>`;
  if (!dlg.open) dlg.showModal();
}

dlg.addEventListener('change', e => {
  const p = player(dlgPid), f = dlg.querySelector('form');
  if (!p || !['role', 'shown', 'evil', 'dead', 'voteUsed', 'tags', 'mk'].includes(e.target.name)) return;
  const nm = id => role(id)?.name || t('none');
  const set = (k, v, kind, x) => { if (p[k] !== v) { p[k] = v; logEv(p, kind, x); } };
  set('role', f.role.value || null, 'role', nm(f.role.value));
  set('shown', f.shown.value || null, 'sees', f.shown.value ? nm(f.shown.value) : t('sameAsRole'));
  const ev = f.evil.value === '' ? null : f.evil.value === '1';
  set('evil', ev, 'align', ev === null ? t('byRole') : t(ev ? 'evil' : 'good'));
  set('dead', f.dead.checked, f.dead.checked ? 'dead' : 'alive');
  set('voteUsed', f.voteUsed.checked, f.voteUsed.checked ? 'voteUsed' : 'voteBack');
  p.tags = f.tags.value.slice(0, 80);
  const marks = [...f.querySelectorAll('[name=mk]:checked')].map(i => i.value), old = p.marks || [];
  marks.filter(v => !old.includes(v)).forEach(v => logEv(p, 'tokAdd', tokName(v)));
  old.filter(v => !marks.includes(v)).forEach(v => logEv(p, 'tokDel', tokName(v)));
  p.marks = marks;
  sync();
});

// Bots have no phone: count their role as opened once roles are out.
function botsOpenRoles() {
  if (S.sent) S.players.forEach(p => { if (p.bot && phoneRole(p) && !known(p)) { p.sawRole = phoneRole(p); logEv(p, 'sawRole', role(p.sawRole)?.name); } });
}

const hostActs = {
  night() {
    if (S.phase === 'lobby' && (!S.sent || S.players.some(p => !p.role)) && !confirm(t('startAnyway'))) return;
    S.phase = 'night'; S.n++; S.done = {}; S.players.forEach(p => setAwake(p)); logEv(null, 'night', S.n); sync(); },
  // New game in the same room: players, seats, script, key and password stay; everything about the old game goes.
  reset() {
    if (!confirm(t('confirmReset'))) return;
    S.players = S.players.map(p => ({ ...newPlayer(p.id, p.name), ...(p.bot ? { bot: true } : {}) }));
    Object.assign(S, { phase: 'lobby', n: 0, sent: false, done: {}, bag: [], bluffs: [], log: [] });
    logEv(null, 'reset');
    placing = null;
    sync();
  },
  toGame() { S.phase = S.prev || 'day'; sync(); },
  toSetup() { S.prev = S.phase; S.phase = 'lobby'; S.players.forEach(p => setAwake(p)); sync(); },
  day() { S.phase = 'day'; S.players.forEach(p => setAwake(p)); logEv(null, 'day'); sync(); },
  deal() {
    if (!S.script) return alert(t('loadFirst'));
    if (S.players.some(p => p.role) && !confirm(t('replaceRoles'))) return;
    // Bag = characters the storyteller picked for this town; empty bag means a fully random deal.
    const n = S.players.length, bag = (S.bag || []).filter(role);
    if (bag.length && bag.length !== n && !confirm(t('bagMismatch', bag.length, n))) return;
    const ids = bag.length ? shuffle(bag).slice(0, n) : deal(S.script.roles, n);
    if (!bag.length) S.bag = ids.filter(Boolean); // a random deal defines the town
    logEv(null, 'deal');
    S.players.forEach((p, i) => { p.role = ids[i] || null; p.shown = null; p.evil = null; p.marks = []; p.log = []; p.sawRole = null; if (p.role) logEv(p, 'role', role(p.role).name); });
    botsOpenRoles();
    if (bluffs().length < 3) S.bluffs = shuffle(bluffPool()).slice(0, 3).map(r => r.id);
    sync();
  },
  sendRoles() { S.sent = true; logEv(null, 'sent'); botsOpenRoles(); sync(); },
  log() { openLog(); },
  async share() {
    const url = location.origin + location.pathname + '#j=' + encodeURIComponent(S.key + '.' + S.pw);
    try {
      if (navigator.share) await navigator.share({ title: 'Clocktower Helper', url });
      else { await navigator.clipboard.writeText(url); status = 'linkCopied'; render(); setTimeout(() => { if (status === 'linkCopied') { status = 'online'; render(); } }, 2500); }
    } catch (e) { if (e.name !== 'AbortError') prompt(t('shareLink'), url); } // no share sheet / clipboard: show it to copy by hand
  },
  close() {
    if (!confirm(t('confirmClose'))) return;
    localStorage.removeItem('botc-host');
    peer.destroy();
    location.reload();
  },
  bot() {
    if (S.players.length >= 20) return;
    const n = S.players.filter(p => p.bot).length + 1;
    S.players.push({ ...newPlayer('bot-' + crypto.randomUUID(), '🤖 Bot ' + n), bot: true });
    sync();
  },
  bluff(d) { const b = S.bluffs = bluffs(), i = b.indexOf(d.id); if (i >= 0) b.splice(i, 1); else if (b.length < 3) b.push(d.id); sync(); },
  bluffRandom() { S.bluffs = shuffle(bluffPool()).slice(0, 3).map(r => r.id); sync(); },
  bag(d) { const b = S.bag ||= [], i = b.indexOf(d.id); if (i >= 0) b.splice(i, 1); else b.push(d.id); sync(); },
  p(d) {
    if (placing) { // a token is in hand: this tap places or removes it
      const q = player(d.id), m = q.marks ||= [], i = m.indexOf(placing);
      if (i >= 0) m.splice(i, 1); else m.push(placing);
      logEv(q, i >= 0 ? 'tokDel' : 'tokAdd', tokName(placing));
      placing = null;
      return sync();
    }
    openDlg(d.id, d.step);
  },
  side(d) { hide[d.s] = !hide[d.s]; localStorage.setItem('botc-hide', JSON.stringify(hide)); render(); },
  unmark(d) { const p = player(d.id); p.marks = (p.marks || []).filter(v => v !== d.v); logEv(p, 'tokDel', tokName(d.v)); sync(); },
  place(d) { placing = placing === d.v ? null : d.v; render(); },
  tab(d) { openDlg(dlgPid, dlgStep, d.tab); },
  tog(d) {
    const p = player(d.id);
    if (p.dead && !p.awake && !confirm(t('wakeDead', p.name))) return; // some dead characters do act, so ask rather than block
    setAwake(p, p.awake ? null : { mid: Date.now(), text: '' });
    logEv(p, p.awake ? 'wake' : 'sleep');
    sync();
    if (p.awake && S.phase === 'night') openDlg(p.id, d.step, 'msg'); // woken: go straight to what to show them
  },
  done(d) { S.done[d.id] = !S.done[d.id]; sync(); },
  move(d) {
    const i = S.players.findIndex(p => p.id === dlgPid), j = i + +d.d;
    if (j < 0 || j >= S.players.length) return;
    [S.players[i], S.players[j]] = [S.players[j], S.players[i]];
    sync();
  },
  kick() {
    if (!confirm(t('confirmKick'))) return;
    const c = conns.get(dlgPid);
    if (c) { c.rejected = true; conns.delete(dlgPid); c.send({ t: 'no', why: 'noKicked' }); setTimeout(() => c.close(), 500); }
    // ponytail: ban is by client-chosen id; a removed player who still knows the password can rejoin as a new, visible player. Close the room and make a new password if that matters.
    (S.banned ||= []).push(dlgPid);
    S.players = S.players.filter(p => p.id !== dlgPid);
    dlg.close();
    sync();
  },
  send() {
    const f = dlg.querySelector('form'), vals = n => [...f.querySelectorAll(`[name=${n}]:checked`)].map(i => i.value);
    const p = player(dlgPid), msg = {
      mid: Date.now(), card: CARDS.includes(f.card.value) ? f.card.value : null,
      text: f.text.value.slice(0, 500), roles: vals('mr'), players: vals('mp'),
      ask: f.askKind.value ? { kind: f.askKind.value, n: Math.max(1, Math.min(5, +f.askN.value || 1)) } : null,
    };
    setAwake(p, msg);
    // Remember what was shown, so the board can remind the storyteller later (Pixie, Washerwoman, ...).
    if (msg.card || msg.text || msg.roles.length || msg.players.length)
      p.log = [...(p.log || []), { mid: msg.mid, n: S.n, card: msg.card, text: msg.text, roles: msg.roles, players: msg.players }].slice(-10);
    logEv(p, 'msg', { card: msg.card, text: msg.text, roles: msg.roles.map(id => role(id)?.name).filter(Boolean), players: msg.players, ask: msg.ask });
    sync();
  },
  sleep() { const p = player(dlgPid); setAwake(p); logEv(p, 'sleep'); dlg.close(); sync(); },
};

// Has this player opened the role that is on their phone? Shown once roles are sent.
const knowBadge = p => S.sent && phoneRole(p) ? `<i class="know${known(p) ? ' ok' : ''}">${known(p) ? '✓' : '?'}</i>` : '';

function renderHost() {
  const inPlay = id => S.players.filter(p => p.role === id || p.shown === id);
  const setup = S.players.map(p => role(p.role)).filter(r => r?.setup).map(r => r.name);
  // Seat circle, in % of the box: square cards of side w on radius R, sized so neighbours never overlap.
  const N = S.players.length, side = r => Math.min(20, 1.4 * r * Math.sin(Math.PI / Math.max(N, 2)));
  const R = 49 - side(49 - side(40) / 2) / 2, w = side(R);
  const card = (p, i) => `<button class="card${p.dead ? ' dead' : ''}${p.awake ? ' awake' : ''}${isEvil(p) ? ' evil' : ''}" data-act="p" data-id="${esc(p.id)}"
      style="left:${(50 + R * Math.sin(2 * Math.PI * i / N)).toFixed(2)}%;top:${(50 - R * Math.cos(2 * Math.PI * i / N)).toFixed(2)}%">
      <i class="dot${conns.get(p.id)?.open ? ' on' : ''}"></i>${knowBadge(p)}${icon(role(p.role), isEvil(p))}<b>${esc(p.name)}</b>
      <span>${esc(role(p.role)?.name || '—')}${p.shown ? ` <small>${T_('sees', role(p.shown)?.name)}</small>` : ''}</span>
      <small>${p.dead ? '💀 ' : ''}${p.voteUsed ? T_('voteUsed') + ' ' : ''}${esc(p.tags)}</small>
      ${p.marks?.length || seen(p) ? `<span class="mks">${(p.marks || []).map(v => markChip(v, p.id)).join('')}${seen(p)}</span>` : ''}
      ${p.reply ? `<em>${T_('chose', p.reply.join(', '))}</em>` : ''}</button>`;
  const night = S.phase === 'night' ? S.n : S.n + 1; // by day, preview the coming night
  const steps = S.script ? nightSteps(S.script.roles, S.sheet || {}, night === 1) : [];
  const lobby = S.phase === 'lobby', bag = S.bag || [];
  // Chosen characters: the bag while setting up, the roles actually in play once the game runs.
  const chosen = lobby && bag.length ? bag.map(role).filter(Boolean) : S.players.map(p => role(p.role)).filter(Boolean);
  const need = dist(N);
  const spread = CORE.map((tm, i) => { const have = chosen.filter(r => r.team === tm).length;
    return `<span class="${have === need[i] ? 'ok' : ''}">${T_('team_' + tm)} <b>${have}/${need[i]}</b></span>`; }).join('');
  // A character's reminder tokens as buttons: tap one, then tap a seat. Shows who holds it.
  const toks = r => (r.reminders || []).length ? `<div class="toks">${r.reminders.map(x => {
    const v = r.id + '|' + x, on = S.players.filter(p => p.marks?.includes(v)).map(p => p.name);
    return `<button data-act="place" data-v="${esc(v)}" class="${placing === v ? 'primary' : ''}">${esc(x)}${on.length ? ' → ' + esc(on.join(', ')) : ''}</button>`;
  }).join('')}</div>` : '';
  const roleRow = r => `<li class="${inPlay(r.id).length || (lobby && bag.includes(r.id)) ? 'in' : ''}"${lobby && CORE.includes(r.team) ? ` data-act="bag" data-id="${esc(r.id)}"` : ''}>${icon(r)}<b>${lobby && bag.includes(r.id) ? '✓ ' : ''}${esc(r.name)}</b><small>${esc(abil(r))}</small>${!lobby && inPlay(r.id).length ? toks(r) : ''}</li>`;
  const scroll = {};
  app.querySelectorAll('aside').forEach(e => { scroll[e.className] = e.scrollTop; });
  const step = s => {
    const who = s.id === 'minioninfo' ? S.players.filter(p => role(p.role)?.team === 'minion')
      : s.id === 'demoninfo' ? S.players.filter(p => role(p.role)?.team === 'demon') : inPlay(s.id);
    return `<li class="${who.length ? '' : 'off '}${S.done[s.id] ? 'done' : ''}">
      <label class="chk"><input type="checkbox" data-act="done" data-id="${esc(s.id)}"${S.done[s.id] ? ' checked' : ''}> ${icon(role(s.id))}<b>${esc(role(s.id) ? s.name : t(s.id))}</b></label>
      <small>${esc(role(s.id) ? tidy(s.reminder) : t(s.id + 'R'))}</small>${who.length && role(s.id) ? toks(role(s.id)) : ''}
      <div class="row">${who.map(p => `<span class="who${p.dead ? ' dead' : ''}">
        <button data-act="p" data-id="${esc(p.id)}" data-step="${esc(s.id)}">${p.dead ? `💀 ${T_('dead')} · ` : ''}${esc(p.name)}${role(s.id) && p.role !== s.id ? ' ' + T_('thinks') : ''}</button>
        <button data-act="tog" data-id="${esc(p.id)}" data-step="${esc(s.id)}" class="${p.awake ? 'primary' : ''}">${p.awake ? T_('sleep') : T_('wake')}</button>
        ${p.awake ? `<small class="${p.msg?.seen ? 'ok' : 'warn'}">${p.msg?.seen ? T_('msgSeen') : T_('msgWait')}</small>` : ''}
        ${p.reply ? `<em>${T_('chose', p.reply.join(', '))}</em>` : ''}</span>`).join('')}</div></li>`;
  };
  const head = right => `<header>
      <h1>${T_('room')} <b>${esc(S.key)}</b></h1><span>${T_('password')} <b>${esc(S.pw)}</b></span><span class="st">${T_(status)}</span>
      <span class="grow"></span>${right}<button data-act="log" aria-label="${T_('logT')}">📜</button>${langBtn()}
    </header>`;
  const teams = cls => TEAMS.map(tm => { const rs = S.script?.roles.filter(r => r.team === tm) || [];
    return rs.length ? `<h3>${T_('team_' + tm)}</h3><ul class="${cls}">${rs.map(roleRow).join('')}</ul>` : ''; }).join('');
  const spreadLine = S.script ? `<p class="spread"><small>${T_('spread', N)}</small>${spread}</p>` : '';
  const bl = bluffs();
  const bluffLine = bl.length ? `<p class="bluffs"><small>${T_('bluffsT')}:</small> ${bl.map(id => `<span class="mk">${icon(role(id))}${esc(role(id).name)}</span>`).join(' ')}</p>` : '';
  // Characters who must not learn what they really are: the storyteller has to choose what they see.
  const blind = S.players.filter(p => ['drunk', 'lunatic', 'marionette'].includes(p.role) && !p.shown);
  if (lobby) {
    // ── Setup stage: script, seats, town, deal. No night tools here.
    const seat = p => `<button class="seat" data-act="p" data-id="${esc(p.id)}"><i class="dot${conns.get(p.id)?.open ? ' on' : ''}"></i>${knowBadge(p)}${icon(role(p.role), isEvil(p))}<b>${esc(p.name)}</b><small>${esc(role(p.role)?.name || '—')}</small></button>`;
    app.innerHTML = `${head(`<b>${T_('setup')}</b>${S.n ? `<button data-act="toGame" class="primary">${T_('backGame')} ▶</button>` : ''}<button data-act="reset">${T_('newGame')}</button><button data-act="close" class="danger">${T_('closeRoom')}</button>`)}
      <div class="setup">
        <section><h2>1. ${T_('s1')}</h2>
          <p class="row"><select id="preset"><option value="">${T_('preset')}</option>${Object.entries(PRESETS).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></p>
          <p class="row"><label>${T_('scriptFile')} <input type="file" id="file" accept=".json,application/json"></label></p>
          <p><b>${esc(S.script?.name || t('noScript'))}</b></p></section>
        <section><h2>2. ${T_('s2', N)}</h2>
          <div class="seats">${S.players.map(seat).join('') || `<p><small>${T_('waiting')}</small></p>`}</div>
          <p><small>${T_('playersHint')}</small></p>
          <p class="row"><button data-act="share" class="primary">🔗 ${T_('shareLink')}</button><button data-act="bot">+ ${T_('addBot')}</button></p></section>
        <section class="wide"><h2>3. ${T_('s3')}</h2>
          ${S.script ? `${spreadLine}<p><small>${T_('pickHint')}</small></p>${teams('roles pick')}` : `<p><small>${T_('loadHint')}</small></p>`}</section>
        <section class="wide"><h2>4. ${T_('bluffsT')} <small>${bl.length}/3</small></h2>
          <p><small>${T_('bluffsHint')}</small></p>
          <div class="chips">${bluffPool().map(r => `<button data-act="bluff" data-id="${esc(r.id)}" class="${bl.includes(r.id) ? 'primary' : ''}">${icon(r)} ${esc(r.name)}</button>`).join('')}</div>
          <p><button data-act="bluffRandom">${T_('random')}</button></p></section>
        <section class="wide"><h2>5. ${T_('s4')}</h2>
          ${setup.length ? `<p class="warn">${T_('setupWarn', setup.join(', '))}</p>` : ''}
          ${blind.length ? `<p class="warn">${T_('seesWarn', blind.map(p => `${p.name} (${role(p.role).name})`).join(', '))}</p>` : ''}
          <p class="row">
            <button data-act="deal">${T_('deal')}</button>
            <button data-act="sendRoles"${S.sent ? ' disabled' : ''}>${S.sent ? T_('rolesSent') : T_('sendRoles')}</button>
            <span class="grow"></span>
            ${S.n ? `<button data-act="toGame" class="primary big">${T_('backGame')} ▶</button>` : `<button data-act="night" class="primary big">${T_('startGame')} ▶</button>`}
          </p><p><small>${T_('hint')}</small></p></section>
      </div>`;
    $('#file').onchange = e => e.target.files[0] && loadScript(e.target.files[0]);
    $('#preset').onchange = e => e.target.value && loadScript(e.target.value);
  } else {
    // ── Game stage: board only.
    app.innerHTML = `${head(`<b>${phaseLabel(S.phase, S.n)}</b>
      ${S.phase === 'night' ? `<button data-act="day" class="primary">${T_('startDay')}</button>` : `<button data-act="night" class="primary">${T_('startNight', S.n + 1)}</button>`}
      <button data-act="toSetup">◀ ${T_('setup')}</button>
      <button data-act="side" data-s="l" class="sideb${hide.l ? '' : ' on'}" aria-label="${T_('characters')}" aria-pressed="${!hide.l}">◧</button>
      <button data-act="side" data-s="r" class="sideb${hide.r ? '' : ' on'}" aria-label="${T_('nightOrder', night)}" aria-pressed="${!hide.r}">◨</button>
      <details class="menu"><summary aria-label="${T_('menu')}">⚙</summary><div>
        <button data-act="share">🔗 ${T_('shareLink')}</button>
        <button data-act="reset">${T_('newGame')}</button>
        <button data-act="close" class="danger">${T_('closeRoom')}</button></div></details>`)}
      <div class="board${hide.l ? ' nol' : ''}${hide.r ? ' nor' : ''}">
        ${hide.l ? '' : `<aside class="al"><h2>${T_('characters')}</h2>${spreadLine}${bluffLine}${teams('roles')}</aside>`}
        <section class="circle" style="--w:${w.toFixed(2)}">${S.players.map(card).join('') || `<p class="empty">${T_('waiting')}</p>`}${placing ? `<p class="empty hint">${T_('placeHint', placing.slice(placing.indexOf('|') + 1))}</p>` : ''}</section>
        ${hide.r ? '' : `<aside class="ar"><h2>${T_('nightOrder', night)}</h2><ol class="steps">${steps.map(step).join('') || `<li><small>${T_('noScriptLoaded')}</small></li>`}</ol></aside>`}
      </div>`;
    app.querySelectorAll('aside').forEach(e => { e.scrollTop = scroll[e.className] || 0; });
  }
  if (dlg.open) {
    const p = player(dlgPid);
    const out = $('#reply');
    if (out) out.textContent = !p ? '' : p.reply ? t('chose', p.reply.join(', ')) : p.awake ? t(p.msg?.seen ? 'msgSeen' : 'msgWait') : t('asleep');
  }
}

/* ───────── Player ───────── */
let P = null, V = null, conn = null, retryT = 0, ackMid = null, sawSent = null, wasStale = false, lastPhase = null;
// The role (or alignment) on this phone differs from the one this player last opened.
const roleStale = () => !!V?.role && !!P?.sig && P.sig !== V.role + '|' + V.evil;
let picks = [], sentMid = null, reveal = false, wasAwake = false, lastMid = null, flash = false;

function wakeLock() { navigator.wakeLock?.request('screen').catch(() => {}); }
document.addEventListener('visibilitychange', () => { if (mode && !document.hidden) { wakeLock(); ack(); saw(); } });
// Tell the storyteller the role card is open on this phone (also when the role changes while it is open).
function saw() {
  if (mode === 'player' && reveal && V?.role && sawSent !== V.role && !document.hidden && conn?.open) { sawSent = V.role; conn.send({ t: 'saw' }); }
}
// Tell the storyteller the night message is actually on screen (not just delivered).
function ack() {
  if (mode === 'player' && V?.awake && V.msg && !document.hidden && ackMid !== V.msg.mid && conn?.open) { ackMid = V.msg.mid; conn.send({ t: 'ack', mid: ackMid }); }
}

function join() {
  mode = 'player';
  localStorage.setItem('botc-player', JSON.stringify(P));
  clearTimeout(retryT);
  status = 'connecting';
  peer?.destroy();
  const me = peer = new Peer();
  const retry = () => { if (mode === 'player' && peer === me) { clearTimeout(retryT); retryT = setTimeout(join, 3000); } };
  me.on('open', () => {
    conn = me.connect(PREFIX + P.key, { serialization: 'json', reliable: true });
    conn.on('open', () => conn.send({ t: 'join', pw: P.pw, name: P.name, pid: P.pid }));
    conn.on('data', playerMsg);
    conn.on('close', () => { if (mode !== 'player' || peer !== me) return; status = 'lost'; render(); retry(); });
  });
  me.on('error', e => { status = e.type === 'peer-unavailable' ? 'notFound' : e.type; render(); retry(); });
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
  // Changed role: close the card so they must open it again, and nudge them once it is day
  // (never at night: eyes are closed, and a buzz would give them away).
  const stale = roleStale();
  if (stale && !wasStale) reveal = false;
  if (stale && V.phase === 'day' && !V.awake && (!wasStale || lastPhase === 'night')) navigator.vibrate?.([200, 100, 200]);
  wasStale = stale; lastPhase = V.phase;
  status = '';
  const mid = V.msg?.mid ?? null;
  if (V.awake && (!wasAwake || mid !== lastMid)) {
    picks = []; sentMid = null; flash = true;
    navigator.vibrate?.([400, 150, 400, 150, 400]); // Android only; iOS has no vibration API
  }
  wasAwake = V.awake; lastMid = mid;
  render();
  ack();
  saw();
}

const playerActs = {
  reveal() {
    reveal = !reveal;
    if (reveal && V.role) { P.sig = V.role + '|' + V.evil; localStorage.setItem('botc-player', JSON.stringify(P)); wasStale = false; }
    render(); saw();
  },
  leave() { if (confirm(t('confirmLeave'))) leave(); },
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
    app.innerHTML = `<div class="center"><h1>${T_('room')} ${esc(P.key)}</h1><p>${T_(status)}</p><button data-act="leave">${T_('cancel')}</button></div>`;
    return;
  }
  const r = id => V.roles.find(x => x.id === id);
  const mine = r(V.role), m = V.msg || {};
  const roleLine = x => `<li>${icon(x)}<b>${esc(x.name)}</b> <small>${T_('team_' + x.team)}</small><br>${esc(abil(x))}</li>`;
  let overlay = '';
  if (V.awake) {
    const ask = m.ask, opts = !ask ? [] : ask.kind === 'players' ? V.town.map(q => q.name) : V.roles.map(x => x.name);
    overlay = `<div class="overlay wake${flash ? ' flash' : ''}">
      <h1>${T_('openEyes')}</h1>
      ${CARDS.includes(m.card) ? `<h2 class="cardt">${T_('card_' + m.card)}</h2>` : ''}
      ${m.text ? `<p class="big">${esc(m.text)}</p>` : ''}
      ${m.players?.length ? `<p class="big">${m.players.map(esc).join(' · ')}</p>` : ''}
      ${m.roles?.length ? `<ul class="sheet">${m.roles.map(r).filter(Boolean).map(roleLine).join('')}</ul>` : ''}
      ${ask ? `<h2>${T_('choose', ask.n, ask.kind === 'players')}</h2>
        <div class="chips">${opts.map(o => `<button data-act="pick" data-v="${esc(o)}" class="${picks.includes(o) ? 'primary' : ''}">${esc(o)}</button>`).join('')}</div>
        <button data-act="submit" class="primary"${picks.length === ask.n ? '' : ' disabled'}>${sentMid === m.mid ? T_('sent') : T_('confirm')}</button>` : ''}
    </div>`;
    flash = false;
  } else if (V.phase === 'night') {
    overlay = `<div class="overlay sleep"><p>${T_('night')} ${V.n}<br>${T_('closeEyes')}<br><small>${T_('keepOn')}</small></p></div>`;
  }
  app.innerHTML = `
    <header><h1>${T_('room')} <b>${esc(V.key)}</b></h1><span class="grow"></span>
      <b>${phaseLabel(V.phase === 'night' || V.phase === 'day' ? V.phase : 'lobby', V.n)}</b>${langBtn()}</header>
    <button class="mine${reveal && mine ? (V.evil ? ' evil' : ' good') : ''}${roleStale() ? ' changed' : ''}" data-act="reveal">${
      !mine ? T_('noRole')
      : !reveal ? T_(roleStale() ? 'tapNewRole' : 'tapShow')
      : `${icon(mine, V.evil)}<b>${esc(mine.name)}</b><small>${T_('team_' + mine.team)} · ${T_('youAre', V.evil)}</small><span>${esc(abil(mine))}</span><small>${T_('tapHide')}</small>`}</button>
    <h2>${T_('town')}</h2>
    <ol class="town">${V.town.map(q => `<li class="${q.dead ? 'dead' : ''}">${esc(q.name)}${q.me ? ' ' + T_('you') : ''}${q.dead ? ' 💀' : ''}${q.voteUsed ? ` <small>${T_('voteUsed')}</small>` : ''}</li>`).join('')}</ol>
    <h2>${esc(V.scriptName || t('script'))}</h2>
    ${TEAMS.map(tm => { const rs = V.roles.filter(x => x.team === tm); return rs.length ? `<details><summary>${T_('team_' + tm)} (${rs.length})</summary><ul class="sheet">${rs.map(roleLine).join('')}</ul></details>` : ''; }).join('')}
    <p><button data-act="leave">${T_('leaveRoom')}</button></p>${overlay}`;
}

/* ───────── Home + wiring ───────── */
// Creating a room needs the storyteller password. Only a slow, salted PBKDF2 verifier is stored here.
// ponytail: a deterrent, not security. This is a static page: the check runs in the browser and can be
// skipped by anyone who edits the code, and the verifier is public. Real protection needs a server.
const HOST_SALT = '43e4350ea18c94054480029bd2cda0b4', HOST_HASH = 'e1d92a6932a9e418c572cb938a2d7b1056dc9c70e84a5713b41eccbde7d4e2c4';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function isHostPw(pw) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(HOST_SALT.match(/../g), h => parseInt(h, 16));
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, key, 256)) === HOST_HASH;
}
function renderHome() {
  app.innerHTML = `<div class="center">
    <p>${langBtn()}</p>
    <h1>Clocktower Helper</h1>
    <p>${T_('tagline')}</p>
    <img class="ccc" src="https://release.botc.app/resources/community/ccc-parchment.png" alt="Community Created Content" onerror="this.remove()">
    ${status ? `<p class="warn">${T_(status)}</p>` : ''}
    <form id="join"><h2>${T_('joinRoom')}</h2>
      ${invite ? `<p>${T_('invited', invite.key)}</p><input type="hidden" name="key" value="${esc(invite.key)}"><input type="hidden" name="pw" value="${esc(invite.pw)}">`
        : `<input name="key" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="${T_('roomKey')}" required>
      <input name="pw" placeholder="${T_('pwPh')}" autocomplete="off" required>`}
      <input name="name" placeholder="${T_('namePh')}" maxlength="24" required>
      <button class="primary">${T_('join')}</button></form>
    <form id="host"${invite ? ' hidden' : ''}><h2>${T_('storyteller')}</h2>
      <input name="hostpw" type="password" placeholder="${T_('hostPw')}" autocomplete="off" required>
      <input name="pw" placeholder="${T_('choosePw')}" autocomplete="off" required>
      <button>${T_('createRoom')}</button></form>
  </div>`;
  if (invite) $('#join [name=name]').focus();
  $('#join').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    P = { key: f.key.value, pw: f.pw.value, name: f.name.value.trim(), pid: crypto.randomUUID() };
    wakeLock();
    join();
  };
  $('#host').onsubmit = async e => {
    e.preventDefault();
    const roomPw = e.target.pw.value;
    if (!await isHostPw(e.target.hostpw.value)) { status = 'badHostPw'; return render(); }
    status = '';
    S = { key: String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000), pw: roomPw,
      script: null, sheet: null, players: [], phase: 'lobby', n: 0, sent: false, done: {} };
    startHost();
  };
}

function render() { document.documentElement.lang = lang; app.className = mode || ''; (mode === 'host' ? renderHost : mode === 'player' ? renderPlayer : renderHome)(); }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b?.dataset.act === 'lang') { lang = lang === 'en' ? 'ro' : 'en'; localStorage.setItem('botc-lang', lang); return render(); }
  const fn = b && (mode === 'host' ? hostActs : playerActs)[b.dataset.act];
  if (fn) fn(b.dataset);
});

if (typeof Peer === 'undefined') app.textContent = t('libFail');
else if ((S = load('botc-host'))) startHost();
else if ((P = load('botc-player')) && (!invite || P.key === invite.key)) join(); // a link to another room wins over an old session
else { P = null; render(); }

// Tap outside the dialog box (on the backdrop) closes it, same as the Close button.
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
