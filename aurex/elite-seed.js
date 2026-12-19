'use strict';
// One-time/idempotent owner-provisioned 2026 player/team bootstrap.
// Credentials are supplied through Render's private Environment settings, never committed.
const C = require('./crypto');

async function seedElite2026(store, env = process.env) {
  const raw = env.AUREX_ELITE_2026_SEED_JSON;
  if (!raw) return { skipped: true };
  let cfg;
  try { cfg = JSON.parse(raw); } catch (_) { throw new Error('AUREX_ELITE_2026_SEED_JSON must contain valid JSON.'); }
  if (!cfg || !Array.isArray(cfg.players) || !Array.isArray(cfg.teams)) {
    throw new Error('AUREX_ELITE_2026_SEED_JSON must contain players[] and teams[].');
  }
  if (cfg.players.length > 30 || cfg.teams.length > 12) throw new Error('AUREX Elite seed is larger than allowed.');
  const users = new Map();
  let createdUsers = 0, createdTeams = 0;
  for (const p of cfg.players) {
    if (!p || typeof p.username !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(p.username) ||
        typeof p.password !== 'string' || p.password.length < 1 || p.password.length > 128) {
      throw new Error('Each seeded player needs a valid username and a password of 1–128 characters.');
    }
    let u = await store.getUserByUsername(p.username);
    if (!u) {
      const recovery = C.makeRecoveryCode();
      u = await store.createUser({
        username: p.username,
        passHash: await C.hashSecret(p.password),
        recoveryHash: await C.hashSecret(C.normRecovery(recovery))
      });
      createdUsers++;
    } else if (!(await C.verifySecret(p.password, u.passHash))) {
      // Never silently take over/reset a pre-existing account.
      throw new Error(`Account "${p.username}" already exists with a different password. Resolve it in the owner panel before seeding.`);
    }
    // RYVEN is the designated tournament owner for AUREX ELITE 2026.
    if (p.username.toLowerCase() === 'ryven' && u.role !== 'OWNER') u = await store.updateUser(u.id, { role: 'OWNER' });
    users.set(p.username.toLowerCase(), u);
  }

  for (const t of cfg.teams) {
    if (!t || typeof t.name !== 'string' || !Array.isArray(t.players) ||
        t.players.some(x => typeof x !== 'string')) throw new Error('Each team needs name and players[].');
    const members = t.players.map(n => users.get(n.toLowerCase())).filter(Boolean);
    if (members.length !== t.players.length) throw new Error(`A player listed for "${t.name}" is missing from players[].`);
    const desiredStatus = t.qualified === false ? 'approved' : 'active';
    let allTeams = await store.listTeams();
    let team = allTeams.find(x => x.name.toLowerCase() === t.name.toLowerCase());
    if (!team) {
      const available = [];
      for (const u of members) {
        const current = await store.getActiveTeamForUser(u.id);
        if (!current) available.push(u);
        else if (current.name.toLowerCase() !== t.name.toLowerCase()) {
          throw new Error(`Player "${u.username}" is already assigned to "${current.name}", not "${t.name}".`);
        }
      }
      const creator = available[0] || members[0] || users.values().next().value;
      if (!creator) throw new Error(`Cannot create "${t.name}" without at least one seeded account.`);
      team = await store.createTeam({
        name: t.name,
        passHash: await C.hashSecret(C.randomToken()),
        logo: null,
        createdBy: creator.id,
        memberIds: available.map(u => u.id)
      });
      createdTeams++;
    }
    if (team.status !== desiredStatus) team = await store.updateTeam(team.id, { status: desiredStatus });
  }
  return { skipped: false, createdUsers, createdTeams };
}
module.exports = { seedElite2026 };
