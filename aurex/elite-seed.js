'use strict';
// One-time/idempotent owner-provisioned 2026 player/team bootstrap.
// Credentials are supplied through Render's private Environment settings, never committed.
const fs = require('fs');
const path = require('path');
const C = require('./crypto');
const Rules = require('./pen-rules');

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
  let createdUsers = 0, createdTeams = 0, addedMembers = 0;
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
    // Once the league is running, a re-run of the seed must never demote a team that is already in it.
    const L = await store.getPenLeague();
    if (!L.started && team.status !== desiredStatus) team = await store.updateTeam(team.id, { status: desiredStatus });
    // Players listed for an EXISTING team are added to it (e.g. a new player for an eliminated team).
    const have = new Set((team.members || []).map(m => m.userId));
    for (const u of members) {
      if (have.has(u.id)) continue;
      const r = await store.addTeamMember(team.id, u.id);
      if (r.kind === 'BUSY') throw new Error(`Player "${u.username}" is already in another team and cannot join "${t.name}".`);
      if (r.kind === 'FULL') throw new Error(`Team "${t.name}" already has two players.`);
      if (r.kind === 'OK') { addedMembers++; if (!team.members || !team.members.length) team = await store.updateTeam(team.id, { captainId: u.id }); }
    }
  }
  return { skipped: false, createdUsers, createdTeams, addedMembers };
}

// ---------------------------------------------------------------------------------------------
// AUREX ELITE 2026: official logos, finished group stage and the knock-out draw.
// The final group table is the one supplied by the tournament organizer (the group matches were
// played outside this database, so the table is stored as-is instead of inventing 15 scores).
const ELITE_TABLE = [
  { key: 'dashagh bashian',         logo: 'dashagh-bashian',         played: 5, won: 3, drawn: 0, lost: 2, gf: 28, ga: 25, points: 9 },
  { key: 'frenchfries',             logo: 'frenchfries',             played: 5, won: 2, drawn: 2, lost: 1, gf: 39, ga: 39, points: 8 },
  { key: 'killerfrost',             logo: 'killerfrost',             played: 5, won: 2, drawn: 1, lost: 2, gf: 29, ga: 29, points: 7 },
  { key: 'terminal tafrihi algdrz', logo: 'terminal-tafrihi-algdrz', played: 5, won: 2, drawn: 1, lost: 2, gf: 29, ga: 29, points: 7 },
  { key: 'stormdie',                logo: 'stormdie',                played: 5, won: 2, drawn: 0, lost: 3, gf: 28, ga: 28, points: 6 },
  { key: 'destorys',                logo: 'destorys',                played: 5, won: 1, drawn: 2, lost: 2, gf: 33, ga: 36, points: 5 }
];

/** If `rows` (computed standings) are exactly the six Elite 2026 teams, returns the official final table; otherwise null. */
function applyEliteTable(rows) {
  if (!Array.isArray(rows) || rows.length !== ELITE_TABLE.length) return null;
  const byKey = new Map(rows.map(r => [String(r.name).toLowerCase(), r]));
  if (!ELITE_TABLE.every(e => byKey.has(e.key))) return null;
  return ELITE_TABLE.map((e, i) => {
    const r = byKey.get(e.key);
    return { ...r, played: e.played, won: e.won, drawn: e.drawn, lost: e.lost, gf: e.gf, ga: e.ga, gd: e.gf - e.ga, points: e.points, form: [], rank: i + 1 };
  });
}

/** Stores the official logo of each Elite team in the database, so it shows everywhere (profile, match, cards, ceremony). */
async function applyEliteLogos(store, dir = path.join(__dirname, '..', 'team-logos')) {
  if (typeof store.setTeamLogo !== 'function') return 0;
  const teams = await store.listTeams();
  let n = 0;
  for (const e of ELITE_TABLE) {
    const t = teams.find(x => x.name.toLowerCase() === e.key);
    if (!t) continue;
    let data; try { data = fs.readFileSync(path.join(dir, e.logo + '.png')); } catch (_) { continue; }
    await store.setTeamLogo(t.id, { mime: 'image/png', data });
    n++;
  }
  return n;
}

/**
 * Marks the league as started with the group stage finished and draws the two-legged semi-finals:
 * 1st v 4th and 2nd v 3rd (home and away). Idempotent; never touches a league that is already running.
 */
async function finalizeEliteGroupStage(store) {
  const teams = await store.listTeams();
  const found = ELITE_TABLE.map(e => teams.find(t => t.name.toLowerCase() === e.key));
  if (found.some(t => !t)) return { skipped: true, reason: 'teams missing' };
  const L = await store.getPenLeague();
  if (L.started && L.phase !== 'idle') return { skipped: true, reason: 'league already running', phase: L.phase };
  for (const t of found) if (t.status !== 'active') await store.updateTeam(t.id, { status: 'active' });
  const owner = await store.getUserByUsername('ryven');
  const starter = owner ? owner.id : found[0].createdBy;
  const ids = found.map(t => t.id).sort((a, b) => a - b);
  const started = await store.startPenLeague(starter, ids);
  if (started.kind !== 'OK') return { skipped: true, reason: 'could not start' };
  const ranked = found.map(t => t.id);                       // already in final-table order
  const addFixture = async (stage, a, b) => {
    for (let i = 0; i < 25; i++) {
      const r = await store.createPenFixture({ stage, teamA: a, teamB: b, scheduledAt: null, roomCode: Rules.makeFixtureCode() });
      if (r.kind !== 'DUP_CODE') return r;
    }
    throw new Error('Could not pick a free room code.');
  };
  for (const [i, [a, b]] of Rules.semiPairs(ranked).entries()) {
    await addFixture(`semi${i + 1}a`, a, b); await addFixture(`semi${i + 1}b`, b, a);
  }
  await store.setPenLeaguePhase('playoffs', null);
  return { skipped: false };
}

// Accounts the owner asked to have built in (created at every start-up if missing; an existing account is never changed).
const BUILTIN_PLAYERS = [
  { username: 'Raman', password: 'raman13', team: 'STORMDIE' }
];
async function seedBuiltinPlayers(store, list = BUILTIN_PLAYERS) {
  const teams = await store.listTeams(), out = [];
  for (const p of list) {
    if (!teams.some(t => t.name.toLowerCase() === p.team.toLowerCase())) { out.push({ username: p.username, skipped: 'team missing' }); continue; }
    try {
      const r = await seedElite2026(store, { AUREX_ELITE_2026_SEED_JSON: JSON.stringify({ players: [{ username: p.username, password: p.password }], teams: [{ name: p.team, players: [p.username] }] }) });
      out.push({ username: p.username, ...r });
    } catch (e) { out.push({ username: p.username, skipped: e.message }); }
  }
  return out;
}

module.exports = { seedBuiltinPlayers, BUILTIN_PLAYERS, seedElite2026, ELITE_TABLE, applyEliteTable, applyEliteLogos, finalizeEliteGroupStage };
