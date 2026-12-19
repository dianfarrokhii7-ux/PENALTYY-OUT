'use strict';
const assert = require('assert');
const { createCore } = require('../aurex/core');
const storeFactory = require('../aurex/store-mem');
(async () => {
  const store = storeFactory.create(), core = createCore({ store, env: {} });
  assert.strictEqual(await core.getTheme(), 'christmas');                       // default
  const owner = { id: 1, role: 'OWNER', status: 'active' }, player = { id: 2, role: 'PLAYER', status: 'active' };
  await assert.rejects(() => core.admin.setTheme(player, { theme: 'classic' }), /Owner access/);
  await assert.rejects(() => core.admin.setTheme(owner, { theme: 'neon' }), /Christmas or the Simple/);
  await core.admin.setTheme(owner, { theme: 'classic' });
  assert.strictEqual(await core.getTheme(), 'classic');
  await core.admin.setTheme(owner, { theme: 'christmas' });
  assert.strictEqual(await core.getTheme(), 'christmas');
  console.log('AUREX theme tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
