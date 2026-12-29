// Pure game logic. Loaded by index.html and by test.js (node).

// players -> [townsfolk, outsiders, minions, demons]
const DIST = {
  5: [3, 0, 1, 1], 6: [3, 1, 1, 1], 7: [5, 0, 1, 1], 8: [5, 1, 1, 1], 9: [5, 2, 1, 1],
  10: [7, 0, 2, 1], 11: [7, 1, 2, 1], 12: [7, 2, 2, 1], 13: [9, 0, 3, 1], 14: [9, 1, 3, 1], 15: [9, 2, 3, 1],
};
const dist = n => DIST[Math.max(5, Math.min(15, n))];

function shuffle(a, rnd = Math.random) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Random role ids for n players. Under 5 players (testing) the list is cut short, demon first.
// ponytail: setup-changing roles (e.g. +1 Outsider) are not applied; storyteller adjusts by hand.
function deal(roles, n, rnd = Math.random) {
  const [t, o, m, d] = dist(n);
  const pick = (team, k) => shuffle(roles.filter(r => r.team === team), rnd).slice(0, k).map(r => r.id);
  return shuffle([...pick('demon', d), ...pick('minion', m), ...pick('townsfolk', t), ...pick('outsider', o)].slice(0, n), rnd);
}

// Official art is hot-linked from TPI’s toolmaker resources, never copied into this repo.
const ART = 'https://release.botc.app/resources/characters/';
// -> [good-alignment url, evil-alignment url] or null. Homebrew: "image" is a url or [default, alternate].
function images(r, id) {
  const own = [].concat(r.image || []).filter(u => /^https:\/\//.test(u));
  if (own.length) {
    const alt = own[1] || own[0], bad = r.team === 'minion' || r.team === 'demon';
    return bad ? [alt, own[0]] : [own[0], alt];
  }
  if (!r.edition || /[^a-z0-9]/.test(r.edition)) return null;
  const base = ART + r.edition + '/' + id;
  return r.team === 'fabled' || r.team === 'loric' ? [base + '.webp', base + '.webp'] : [base + '_g.webp', base + '_e.webp'];
}

const norm = id => String(id).toLowerCase().replace(/[^a-z0-9]/g, '');

// Script JSON (array of ids and/or full role objects) -> {name, roles}. official: {id: role}.
function parseScript(json, official = {}) {
  let name = 'Custom script';
  const roles = [];
  for (const e of json) {
    const o = typeof e === 'string' ? { id: e } : e;
    if (!o || !o.id) continue;
    if (o.id === '_meta') { name = String(o.name || name); continue; }
    const id = norm(o.id);
    const r = { ...official[id], ...o };
    const custom = typeof o.ability === 'string'; // script wrote its own text: never swap in a translation
    roles.push({
      id, name: String(r.name || o.id), team: String(r.team || 'unknown'), ability: String(r.ability || ''),
      image: images(r, id), custom,
      reminders: [...new Set([].concat(r.reminders || [], r.remindersGlobal || []).map(String))].slice(0, 12),
      setup: !!r.setup, firstNight: +r.firstNight || 0, otherNight: +r.otherNight || 0,
      firstNightReminder: String(r.firstNightReminder || ''), otherNightReminder: String(r.otherNightReminder || ''),
    });
  }
  return { name, roles };
}

// Ordered night steps for the script. sheet: {firstNight: [ids], otherNight: [ids]}.
// ponytail: homebrew roles (numeric firstNight/otherNight) sort after official ones, by their own number.
function nightSteps(roles, sheet, first) {
  const key = first ? 'firstNight' : 'otherNight';
  const order = sheet[key] || [];
  const pos = r => { const i = order.indexOf(r.id); return i >= 0 ? i : r[key] > 0 ? order.length + r[key] : -1; };
  const steps = roles.map(r => ({ id: r.id, name: r.name, pos: pos(r), reminder: r[key + 'Reminder'] })).filter(s => s.pos >= 0);
  if (first) {
    steps.push({ id: 'minioninfo', name: 'Minion info', pos: order.indexOf('minioninfo'), reminder: 'Minions learn each other and the Demon (7+ players).' });
    steps.push({ id: 'demoninfo', name: 'Demon info', pos: order.indexOf('demoninfo'), reminder: 'Demon learns the Minions and 3 not-in-play good characters (7+ players).' });
  }
  return steps.sort((a, b) => a.pos - b.pos);
}

if (typeof module !== 'undefined') module.exports = { dist, deal, parseScript, nightSteps };
