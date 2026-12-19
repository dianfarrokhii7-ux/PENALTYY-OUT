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
  assert.deepStrictEqual(first, { skipped: false, createdUsers: 6, createdTeams: 6, addedMembers: 0 });
  const teams = await store.listTeams();
  assert.strictEqual(teams.length, 6);
  for (const name of ['Frenchfries', 'Killerfrost', 'Terminal Tafrihi ALGDRZ', 'Dashagh Bashian']) {
    assert.strictEqual(teams.find(t => t.name === name).status, 'active');
  }
  for (const name of ['DESTORYS', 'STORMDIE']) {
    assert.strictEqual(teams.find(t => t.name === name).status, 'approved');
  }
  const second = await seedElite2026(store, env);
  assert.deepStrictEqual(second, { skipped: false, createdUsers: 0, createdTeams: 0, addedMembers: 0 });
  // A new player can be added to an existing (eliminated) team; a re-seed never demotes a team once the league runs.
  const ES = require('../aurex/elite-seed');
  await ES.finalizeEliteGroupStage(store);
  const add = { players: [{ username: 'Raman', password: 'raman13' }], teams: [{ name: 'STORMDIE', players: ['Raman'] }] };
  const third = await seedElite2026(store, { AUREX_ELITE_2026_SEED_JSON: JSON.stringify(add) });
  assert.deepStrictEqual(third, { skipped: false, createdUsers: 1, createdTeams: 0, addedMembers: 1 });
  const storm = (await store.listTeams()).find(x => x.name === 'STORMDIE');
  assert.deepStrictEqual(storm.members.map(m => m.username), ['Raman']);
  assert.strictEqual(storm.captainId, (await store.getUserByUsername('Raman')).id);
  assert.strictEqual((await store.getActiveTeamForUser(storm.captainId)).name, 'STORMDIE');
  assert.deepStrictEqual(await seedElite2026(store, { AUREX_ELITE_2026_SEED_JSON: JSON.stringify(add) }), { skipped: false, createdUsers: 0, createdTeams: 0, addedMembers: 0 });
  await seedElite2026(store, { AUREX_ELITE_2026_SEED_JSON: JSON.stringify({ players: cfg.players.slice(0, 1).concat([]), teams: [{ name: 'STORMDIE', players: [], qualified: false }] }) }).catch(() => {});
  assert.strictEqual((await store.listTeams()).find(x => x.name === 'STORMDIE').status, 'active');
  const store2 = storeFactory.create();
  await seedElite2026(store2, env); await ES.finalizeEliteGroupStage(store2);
  const b1 = await ES.seedBuiltinPlayers(store2), b2 = await ES.seedBuiltinPlayers(store2);
  assert.strictEqual(b1[0].addedMembers, 1); assert.strictEqual(b2[0].addedMembers, 0);
  const C = require('../aurex/crypto'), ra = await store2.getUserByUsername('Raman');
  assert.ok(await C.verifySecret('raman13', ra.passHash));
  assert.strictEqual((await store2.getActiveTeamForUser(ra.id)).name, 'STORMDIE');
  console.log('AUREX Elite 2026 seed tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
