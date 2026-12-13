'use strict';
// Run once after deployment: AUREX_SEED_PLAYERS_JSON='[...]' DATABASE_URL=... node scripts/seed-aurex-2026.js
// Passwords are read from the environment, hashed with the app's scrypt scheme, and never written to disk.
const { Pool } = require('pg');
const crypto = require('crypto');
const { hashSecret } = require('../aurex/crypto');
const Rules = require('../aurex/pen-rules');

const teamsWanted = [
  { key: 'dashaghbashian', name: 'Dashagh Bashian' },
  { key: 'frenchfries', name: 'French Fries' },
  { key: 'killerfrost', name: 'Killer Frost' },
  { key: 'terminaltafrihialgdrz', name: 'Terminal Tafrihi ALGDRZ' },
  { key: 'destorys', name: 'DESTORYS' },
  { key: 'stormdie', name: 'STORMDIE' }
];
const standingsTemplate = [
  { rank:1, played:5, won:3, drawn:0, lost:2, gf:28, ga:25, gd:3, points:9 },
  { rank:2, played:5, won:2, drawn:2, lost:1, gf:39, ga:39, gd:0, points:8 },
  { rank:3, played:5, won:2, drawn:1, lost:2, gf:29, ga:29, gd:0, points:7 },
  { rank:4, played:5, won:2, drawn:1, lost:2, gf:29, ga:29, gd:0, points:7 },
  { rank:5, played:5, won:2, drawn:0, lost:3, gf:28, ga:28, gd:0, points:6 },
  { rank:6, played:5, won:1, drawn:2, lost:2, gf:33, ga:36, gd:-3, points:5 }
];
const normalize = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const rawPlayers = process.env.AUREX_SEED_PLAYERS_JSON;
if (!process.env.DATABASE_URL || !rawPlayers) {
  console.error('Set DATABASE_URL and AUREX_SEED_PLAYERS_JSON. See docs/AUREX-2026-IMPORT.md');
  process.exit(1);
}
let players;
try { players = JSON.parse(rawPlayers); } catch { throw new Error('AUREX_SEED_PLAYERS_JSON must be valid JSON.'); }
const expectedPlayers = [
  ['Armin','Dashagh Bashian',1], ['bx1','French Fries',1], ['GUDMAN','French Fries',2],
  ['RYVEN','Killer Frost',1], ['AMIRKAIRO','Killer Frost',2], ['ishin','Terminal Tafrihi ALGDRZ',1]
];
for (const [username, team, slot] of expectedPlayers) {
  const p = players.find(x => String(x.username).toLowerCase() === username.toLowerCase());
  if (!p || typeof p.password !== 'string' || !p.password.length || normalize(p.team) !== normalize(team)) {
    throw new Error(`Missing password or incorrect team for ${username}.`);
  }
}
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false } });
(async () => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const all = (await c.query('SELECT id,name FROM teams WHERE status <> $1', ['rejected'])).rows;
    const byKey = new Map(all.map(t => [normalize(t.name), t]));
    const chosen = teamsWanted.map(t => {
      const row = byKey.get(t.key);
      if (!row) throw new Error(`Team not found in the database: ${t.name}`);
      return { ...t, id: row.id };
    });
    const ids = chosen.map(t => t.id);
    const playerRows = [];
    for (const [username, teamName, slot] of expectedPlayers) {
      const p = players.find(x => String(x.username).toLowerCase() === username.toLowerCase());
      const passHash = await hashSecret(p.password);
      const recoveryHash = await hashSecret(crypto.randomBytes(24).toString('hex'));
      const r = await c.query(
        `INSERT INTO users(username,username_lower,pass_hash,recovery_hash,status,role)
         VALUES($1,$2,$3,$4,'active','PLAYER')
         ON CONFLICT(username_lower) DO UPDATE SET pass_hash=EXCLUDED.pass_hash,status='active'
         RETURNING id,username`,
        [username, username.toLowerCase(), passHash, recoveryHash]
      );
      playerRows.push({ id:r.rows[0].id, username, teamId:chosen.find(t=>normalize(t.name)===normalize(teamName)).id, slot });
    }
    await c.query('DELETE FROM team_members WHERE team_id = ANY($1::int[]) OR user_id = ANY($2::int[])',
      [ids, playerRows.map(p=>p.id)]);
    for (const t of chosen) await c.query("UPDATE teams SET status='active' WHERE id=$1",[t.id]);
    for (const t of chosen.slice(0,4)) {
      const members = playerRows.filter(p=>p.teamId===t.id).sort((a,b)=>a.slot-b.slot);
      for (const m of members) await c.query(
        'INSERT INTO team_members(team_id,user_id,slot,active) VALUES($1,$2,$3,true)',[t.id,m.id,m.slot]);
      await c.query('UPDATE teams SET captain_id=$2 WHERE id=$1',[t.id,members[0].id]);
    }
    const snapshot = standingsTemplate.map((r,i) => {
      const t = chosen[i];
      return { teamId:t.id, name:t.name, teamCode:null, hasLogo:false, ...r, form:[] };
    });
    await c.query(
      `UPDATE aurex_pen_league SET started_at=COALESCE(started_at,now()), phase='playoffs',
       teams=$1::jsonb, champion_team=NULL, standings_snapshot=$2::jsonb WHERE id=1`,
      [JSON.stringify(ids),JSON.stringify(snapshot)]
    );
    // Remove only unplayed obsolete knockout fixtures; historical group results are retained.
    await c.query(`DELETE FROM aurex_pen_fixtures WHERE stage IN ('semi','final','semi1a','semi1b','semi2a','semi2b','finala','finalb','thirda','thirdb') AND match_id IS NULL`);
    const pairs = [
      ['semi1a',chosen[0].id,chosen[3].id], ['semi1b',chosen[3].id,chosen[0].id],
      ['semi2a',chosen[1].id,chosen[2].id], ['semi2b',chosen[2].id,chosen[1].id]
    ];
    for (const [stage,a,b] of pairs) {
      let inserted = false;
      for (let attempt=0; attempt<25 && !inserted; attempt++) {
        const r = await c.query(
          `INSERT INTO aurex_pen_fixtures(stage,team_a,team_b,room_code)
           VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,
          [stage,a,b,Rules.makeFixtureCode()]);
        inserted = r.rowCount === 1;
        if (!inserted) {
          const existing = await c.query('SELECT 1 FROM aurex_pen_fixtures WHERE stage=$1 AND LEAST(team_a,team_b)=LEAST($2,$3) AND GREATEST(team_a,team_b)=GREATEST($2,$3)',[stage,a,b]);
          if (existing.rowCount) break;
        }
      }
      if (!inserted) {
        const existing = await c.query('SELECT 1 FROM aurex_pen_fixtures WHERE stage=$1 AND LEAST(team_a,team_b)=LEAST($2,$3) AND GREATEST(team_a,team_b)=GREATEST($2,$3)',[stage,a,b]);
        if (!existing.rowCount) throw new Error(`Could not create fixture ${stage}.`);
      }
    }
    await c.query('COMMIT');
    console.log('AUREX 2026 imported: 6 teams, 6 player accounts, completed group table, two-legged semi-finals.');
    console.log('Seeded logins: Armin, bx1, GUDMAN, RYVEN, AMIRKAIRO, ishin.');
  } catch (e) {
    await c.query('ROLLBACK').catch(()=>{});
    throw e;
  } finally { c.release(); await pool.end(); }
})().catch(async e => { console.error(e.message); await pool.end(); process.exit(1); });
