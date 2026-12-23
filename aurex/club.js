'use strict';
/* Club management: kits + kick order (captain), private team chat (members). PostgreSQL when the store has q(), else memory. */
const E = require('./errors'), err = E.err || E;
const HEX = /^#[0-9a-f]{6}$/i, PAT = ['plain', 'stripes', 'hoops', 'band'];
function attachClub(store) {
  const mem = { club: new Map(), chat: new Map() }, last = new Map(); let ready;
  const sql = async (t, p) => {
    ready = ready || store.q('CREATE TABLE IF NOT EXISTS aurex_club(team_id int PRIMARY KEY, data jsonb NOT NULL); CREATE TABLE IF NOT EXISTS aurex_chat(id serial PRIMARY KEY, team_id int NOT NULL, user_id int NOT NULL, name text NOT NULL, body text NOT NULL, at timestamptz DEFAULT now())').catch(e => { ready = null; throw e; });
    await ready; return (await store.q(t, p)).rows;
  };
  const read = async id => store.q ? ((await sql('SELECT data FROM aurex_club WHERE team_id=$1', [id]))[0] || {}).data || {} : mem.club.get(id) || {};
  const team = async u => { const t = await store.getActiveTeamForUser(u.id); if (!t || t.status === 'rejected') throw err(404, 'NO_TEAM', 'You are not on a team.'); return t; };
  const chat = async id => store.q ? (await sql('SELECT id, user_id AS "userId", name, body, at FROM aurex_chat WHERE team_id=$1 ORDER BY id DESC LIMIT 60', [id])).reverse() : (mem.chat.get(id) || []).slice(-60);
  const kit = k => { const o = { shirt: PAT.includes(k && k.shirt) ? k.shirt : 'plain' }; for (const f of ['c1', 'c2', 'shorts', 'socks']) o[f] = HEX.test(k && k[f]) ? k[f] : '#15171d'; return o; };
  const img = v => typeof v === 'string' && v.length < 90000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '';
  const stadium = s => ({ seat: HEX.test(s && s.seat) ? s.seat : '', flag: ['stripes', 'halves', 'star'].includes(s && s.flag) ? s.flag : '', flagImg: img(s && s.flagImg), ad: img(s && s.ad) });
  store.club = {
    async get(u) { const t = await team(u); return { team: { id: t.id, name: t.name, captainId: t.captainId, members: t.members }, ...await read(t.id) }; },
    async save(u, b) {
      const t = await team(u); if (t.captainId !== u.id) throw err(403, 'NOT_CAPTAIN', 'Only the captain can change this.');
      const ids = t.members.map(m => m.userId), order = [...new Set((Array.isArray(b.order) ? b.order : []).map(Number))].filter(i => ids.includes(i));
      const data = { kit1: kit(b.kit1), kit2: kit(b.kit2), order, stad: stadium(b.stad) };
      if (store.q) await sql('INSERT INTO aurex_club VALUES($1,$2) ON CONFLICT(team_id) DO UPDATE SET data=$2', [t.id, data]); else mem.club.set(t.id, data);
      return { ok: true };
    },
    async messages(u) { return { messages: await chat((await team(u)).id) }; },
    async send(u, b) {
      const t = await team(u), body = String(b.body || '').trim().slice(0, 300);
      if (!body) throw err(400, 'EMPTY', 'Write a message first.');
      if (Date.now() - (last.get(u.id) || 0) < 800) throw err(429, 'SLOW_DOWN', 'Slow down a little.');
      last.set(u.id, Date.now());
      if (store.q) await sql('INSERT INTO aurex_chat(team_id,user_id,name,body) VALUES($1,$2,$3,$4)', [t.id, u.id, u.username, body]);
      else mem.chat.set(t.id, [...await chat(t.id), { id: Date.now(), userId: u.id, name: u.username, body, at: new Date() }]);
      return { messages: await chat(t.id) };
    },
    async remove(u, b) {
      const t = await team(u), id = +b.id || 0;
      if (store.q) await sql('DELETE FROM aurex_chat WHERE id=$1 AND team_id=$2 AND user_id=$3', [id, t.id, u.id]);
      else mem.chat.set(t.id, (mem.chat.get(t.id) || []).filter(m => m.id !== id || m.userId !== u.id));
      return { messages: await chat(t.id) };
    },
    /** What a match needs for one player: team kits and his place in the kick order. */
    async look(u) {
      const t = await store.getActiveTeamForUser(u.id); if (!t) return {};
      const d = await read(t.id), i = (d.order || []).indexOf(u.id);
      return { ...(d.kit1 ? { ...d.kit1, kit: '1', away: d.kit2 } : {}), ...(i >= 0 ? { ord: i } : {}), ...(d.stad ? { stad: d.stad } : {}) };
    }
  };
}
module.exports = { attachClub };
