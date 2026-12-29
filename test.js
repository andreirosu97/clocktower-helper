// node test.js
const assert = require('assert');
const { dist, deal, parseScript, nightSteps } = require('./logic.js');

for (let n = 5; n <= 15; n++) assert.equal(dist(n).reduce((a, b) => a + b), n, `dist ${n}`);

const official = {
  imp: { id: 'imp', name: 'Imp', team: 'demon', edition: 'tb', otherNightReminder: 'kill' },
  monk: { id: 'monk', name: 'Monk', team: 'townsfolk' },
};
const script = parseScript([{ id: '_meta', name: 'T' }, 'imp', 'Monk', 'snake_charmer',
  { id: 'brew', name: 'Brew', team: 'minion', firstNight: 3 },
  ...Array.from({ length: 12 }, (_, i) => ({ id: 't' + i, team: 'townsfolk' })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: 'o' + i, team: 'outsider' })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: 'm' + i, team: 'minion' }))], official);
assert.equal(script.name, 'T');
assert.equal(script.roles[1].id, 'monk');
assert.equal(script.roles[2].id, 'snakecharmer');
assert.equal(script.roles[2].team, 'unknown');

const team = id => script.roles.find(r => r.id === id).team;
for (let n = 1; n <= 15; n++) {
  const d = deal(script.roles, n);
  assert.equal(d.length, n);
  assert.equal(new Set(d).size, n);
  assert.equal(d.filter(id => team(id) === 'demon').length, 1);
  if (n >= 5) assert.equal(d.filter(id => team(id) === 'minion').length, dist(n)[2]);
}

const sheet = { firstNight: ['dusk', 'minioninfo', 'demoninfo', 'monk'], otherNight: ['dusk', 'monk', 'imp'] };
assert.deepEqual(nightSteps(script.roles, sheet, true).map(s => s.id), ['minioninfo', 'demoninfo', 'monk', 'brew']);
assert.deepEqual(nightSteps(script.roles, sheet, false).map(s => s.id), ['monk', 'imp']);
assert.deepEqual(script.roles[0].image, ['https://release.botc.app/resources/characters/tb/imp_g.webp', 'https://release.botc.app/resources/characters/tb/imp_e.webp']);
assert.equal(script.roles[2].image, null);
assert.deepEqual(parseScript([{ id: 'x', team: 'minion', image: ['https://a/e.png', 'https://a/g.png', 'javascript:1'] }]).roles[0].image, ['https://a/g.png', 'https://a/e.png']);
assert.equal(script.roles[0].custom, false);
assert.equal(parseScript([{ id: 'imp', ability: 'mine' }], official).roles[0].custom, true);
assert.deepEqual(parseScript([{ id: 'x', reminders: ['A', 'B'], remindersGlobal: ['B', 'C'] }]).roles[0].reminders, ['A', 'B', 'C']);
console.log('ok');
