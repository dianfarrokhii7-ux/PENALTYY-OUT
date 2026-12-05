// AUREX penalty cup – online duel: auth, matchmaking, roles, shootout flow, VAR, friendly vs league, forfeit, reconnect, single result write.
// Runs against a fake Socket.IO namespace (no network) with faster-than-real-time physics (timeScale) so a full match takes seconds.
const assert = require('assert');
const { createApi } = require('../aurex/api'); const mem = require('../aurex/store-mem');
const { attach } = require('../aurex/pen-room'); const Rules = require('../aurex/pen-rules');

class FakeSocket {
  constructor(nsp, headers, query) { this.nsp = nsp; this.id = 's' + Math.random().toString(36).slice(2); this.data = {}; this.handshake = { headers, query: query || {} }; this.h = {}; this.log = []; this.waiters = []; this.rooms = new Set(); this.listeners = {}; this.closed = false; }
  on(ev, fn) { this.h[ev] = fn; }                                   // server side handlers
  join(r) { this.rooms.add(r); (this.nsp.rooms.get(r) || this.nsp.rooms.set(r, new Set()).get(r)).add(this); }
  leave(r) { this.rooms.delete(r); const s = this.nsp.rooms.get(r); if (s) s.delete(this); }
  emit(ev, data) { this._recv(ev, data); }                           // server -> this client
  _recv(ev, data) {
    if (this.closed) return; this.log.push([ev, data]);
    (this.listeners[ev] || []).forEach(f => f(data));
    this.waiters = this.waiters.filter(w => { if (w.ev === ev && (!w.pred || w.pred(data))) { w.res(data); return false; } return true; });
  }
  onc(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  send(ev, data) { if (this.h[ev]) return this.h[ev](data); }       // client -> server
  wait(ev, pred, ms = 15000) { const hit = this.log.find(([e, d]) => e === ev && (!pred || pred(d))); if (hit) return Promise.resolve(hit[1]);
    return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout waiting for ' + ev + ' (' + this.log.slice(-6).map(l => l[0]).join(',') + ')')), ms); this.waiters.push({ ev, pred, res: d => { clearTimeout(t); res(d); } }); }); }
  disconnect() { this.closed = true; for (const r of [...this.rooms]) this.leave(r); if (this.h.disconnect) this.h.disconnect(); }
  count(ev) { return this.log.filter(l => l[0] === ev).length; }
}
class FakeNsp {
  constructor() { this.mw = []; this.conn = null; this.rooms = new Map(); }
  use(fn) { this.mw.push(fn); } on(ev, fn) { if (ev === 'connection') this.conn = fn; }
  to(room) { return { emit: (ev, d) => { for (const s of [...(this.rooms.get(room) || [])]) s._recv(ev, d); } }; }
  async connect(headers, query) {
    const s = new FakeSocket(this, headers, query);
    for (const m of this.mw) { const err = await new Promise(res => m(s, e => res(e))); if (err) return { error: err.message }; }
    this.conn(s); return { socket: s };
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));


(async () => {
  const store = mem.create(), env = { NODE_ENV: 'test', TRUST_PROXY: '0' }, api = createApi({ store, env }), core = api.core;
  const nsp = new FakeNsp(), io = { of: () => nsp }, FP_MS = 400;
  const T = { aimMs: 900, introMs: 30, fpIntroMs: FP_MS, openingExtraMs: 40, finalExtraMs: 30, whistleMs: 20, resultMs: 40, varExtraMs: 20, retakeMs: 40, reconnectMs: 350, tickMs: 10, streamMs: 10, runupMs: 60, feintDelayMs: 40, cleanupMs: 50 };
  attach(io, { store, api }, { timing: T, timeScale: 8, requireHost: false });
  const mk = async (name, ip) => { const s = await core.register(ip, 'ua', { username: name, password: 'Strong-Pass-1', confirmPassword: 'Strong-Pass-1' }); return { ...s.user, token: s.token }; };
  const [a1, a2, b1, b2, z] = [await mk('amir_a1', '10.0.0.1'), await mk('amir_a2', '10.0.0.2'), await mk('bita_b1', '10.0.0.3'), await mk('bita_b2', '10.0.0.4'), await mk('zed_z', '10.0.0.9')];
  const team = async (name, p1, p2) => { const t = await core.registerTeam(p1, { name, teamPassword: 'secret1', player1Username: p1.username, player2Username: p2.username }); await store.updateTeam(t.id, { status: 'active', teamCode: 'AX-' + String(t.id).padStart(4, '0') }); return t; };
  await team('Alpha FC', a1, a2); await team('Bravo FC', b1, b2);
  const conn = async (u, q) => (await nsp.connect({ host: 'x.test', origin: 'http://x.test', cookie: 'aurex_sid=' + u.token }, q)).socket;
  const ra = await conn(a1), rb = await conn(b1);
  ra.send('create'); const code = ra.log.find(l => l[0] === 'joined')[1].code; rb.send('join', { code });
  const t0 = Date.now(); ra.send('ready'); rb.send('ready');
  const ms = await ra.wait('match:start'), ms2 = await rb.wait('match:start');
  // one shared ceremony clock for everybody
  assert(ms.fp && ms.fp.v === 1 && ms.introMs === FP_MS && ms.fp.introMs === FP_MS, 'the ceremony has the configured length');
  assert.deepStrictEqual(ms.fp, ms2.fp, 'both players get the very same clock and openers'); assert(ms.fp.introAt >= t0 && ms.fp.introAt <= Date.now(), 'introAt is the server time of the start');
  assert.strictEqual(ms.ceremony, undefined, 'a friendly has no cup overlay');
  // reporter joining in the middle of the ceremony, and a player reconnecting: both land on the same clock
  const rep = await conn(z, { mode: 'reporter' }); rep.send('spec:watch', { code }); const sp = await rep.wait('spec:start');
  assert.strictEqual(sp.phase, 'intro'); assert.deepStrictEqual(sp.fp, ms.fp); assert(sp.introLeftMs > 0 && sp.introLeftMs <= FP_MS);
  const back = await conn(a1); const sy = await back.wait('sync'); assert.strictEqual(sy.phase, 'intro'); assert.deepStrictEqual(sy.fp, ms.fp); assert(sy.introLeftMs <= FP_MS && sy.introMs === FP_MS);
  // the first kick starts only when the ceremony is over, and the people who walk to the kick are the ones who take it
  const tu = await rb.wait('turn'); assert(Date.now() - ms.fp.introAt >= FP_MS - 20, 'kick 1 waits for the whole ceremony');
  assert.strictEqual(tu.shooterUser, ms.fp.openers.shooter); assert.strictEqual(tu.keeperUser, ms.fp.openers.keeper); assert.notStrictEqual(tu.shooterUser, tu.keeperUser);
  assert.strictEqual(tu.round.number, 1);
  // no new data of the penalty itself was touched: the turn carries the same fields as before
  ['k', 'shooter', 'keeper', 'whistleAt', 'deadline'].forEach(f => assert(tu[f] != null, f));
  console.log('fp-room ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
