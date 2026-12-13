'use strict';
const assert = require('assert');
const storeFactory = require('../aurex/store-mem');
const { seedElite2026 } = require('../aurex/elite-seed');

(async () => {
  const store = storeFactory.create();
  const cfg = {
    players: [
      { username: 'bx1', password: 'testpass1' },
      { username: 'GUDMAN', password: 'testpass2' },
      { username: 'RYVEN', password: 'testpass3' },
      { username: 'AMIRKAIRO', password: 'testpass4' },
      { username: 'ishin', password: 'testpass5' },
      { username: 'Armin', password: 'testpass6' }
    ],
    teams: [
      { name: 'Frenchfries', players: ['bx1', 'GUDMAN'], qualified: true },
      { name: 'Killerfrost', players: ['RYVEN', 'AMIRKAIRO'], qualified: true },
      { name: 'Terminal Tafrihi ALGDRZ', players: ['ishin'], qualified: true },
      { name: 'Dashagh Bashian', players: ['Armin'], qualified: true },
      { name: 'DESTORYS', players: [], qualified: false },
      { name: 'STORMDIE', players: [], qualified: false }
    ]
  };
  const env = { AUREX_ELITE_2026_SEED_JSON: JSON.stringify(cfg) };
  const first = await seedElite2026(store, env);
  assert.deepStrictEqual(first, { skipped: false, createdUsers: 6, createdTeams: 6 });
  const teams = await store.listTeams();
  assert.strictEqual(teams.length, 6);
  for (const name of ['Frenchfries', 'Killerfrost', 'Terminal Tafrihi ALGDRZ', 'Dashagh Bashian']) {
    assert.strictEqual(teams.find(t => t.name === name).status, 'active');
  }
  for (const name of ['DESTORYS', 'STORMDIE']) {
    assert.strictEqual(teams.find(t => t.name === name).status, 'approved');
  }
  const second = await seedElite2026(store, env);
  assert.deepStrictEqual(second, { skipped: false, createdUsers: 0, createdTeams: 0 });
  console.log('AUREX Elite 2026 seed tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
