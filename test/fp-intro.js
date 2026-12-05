// AUREX FIRST PERSON INTRO – the choreography (pure module): same show for everybody, bodies only move by script, the head is limited and local.
const assert = require('assert'); const F = require('../aurex-fp-intro.js');
const list = [{ side: 0, userId: 1 }, { side: 0, userId: 3 }, { side: 1, userId: 2 }, { side: 1, userId: 4 }], op = { shooter: 1, keeper: 2 };
const L = F.layout(list, op), L2 = F.layout(list, op);

// deterministic: two clients (or a reconnect) compute exactly the same world for the same second
for (let ts = 0; ts <= 100; ts += 0.7) { L.humans.forEach((h, i) => assert.deepStrictEqual(F.humanAt(L, i, ts), F.humanAt(L2, i, ts))); assert.deepStrictEqual(F.refAt(L, ts), F.refAt(L2, ts)); }
// clock: 90–120 s ceremony is the same show scaled; clamped
assert.strictEqual(F.tsOf(0, 100000), 0); assert.strictEqual(F.tsOf(50000, 100000), 50); assert.strictEqual(F.tsOf(1e9, 100000), 100); assert.strictEqual(F.tsOf(-5, 100000), 0); assert(Math.abs(F.tsOf(60000, 120000) - 50) < 1e-9);
// all nine steps are there, in order, covering 0…100 without gaps
const want = ['stadium', 'crowd', 'tunnel', 'walkout', 'teams', 'referee', 'aurex', 'positions', 'ready']; assert.deepStrictEqual(F.PHASES.map(p => p.id), want);
F.PHASES.forEach((p, k) => { assert.strictEqual(p.t0, k ? F.PHASES[k - 1].t1 : 0); assert(p.t1 > p.t0); }); assert.strictEqual(F.PHASES[8].t1, F.REF);
// start: everybody stands inside the tunnel, facing the pitch; nobody overlaps
const T = F.TUNNEL, inside = s => s.x < T.mouthX && s.x > T.endX && Math.abs(s.z - T.z) < T.hw;
L.humans.forEach((h, i) => { const s = F.humanAt(L, i, 0); assert(inside(s), 'in the tunnel at the start'); assert(Math.abs(F.wrap(s.yaw - Math.PI / 2)) < 1e-6); assert.strictEqual(s.speed, 0); });
// speed, smoothness, spacing and walls for the whole ceremony
let maxV = 0; const prev = L.humans.map((h, i) => F.humanAt(L, i, 0));
for (let ts = 0.05; ts <= 100; ts += 0.05) {
  const cur = L.humans.map((h, i) => F.humanAt(L, i, ts));
  cur.forEach((s, i) => { const p = prev[i], d = Math.hypot(s.x - p.x, s.z - p.z); assert(d < 0.2, `no teleport (${i} @${ts})`); assert(Math.abs(F.wrap(s.yaw - p.yaw)) < 0.25, `no yaw snap (${i} @${ts}) ${F.wrap(s.yaw - p.yaw)}`); maxV = Math.max(maxV, d / 0.05); assert(s.dist >= p.dist - 1e-9, 'distance only grows'); });
  for (let a = 0; a < cur.length; a++) for (let b = a + 1; b < cur.length; b++) assert(Math.hypot(cur[a].x - cur[b].x, cur[a].z - cur[b].z) > 0.7, `bodies do not overlap (${a},${b} @${ts})`);
  cur.forEach(s => { if (s.x < T.mouthX && s.x > T.endX) assert(Math.abs(s.z - T.z) < T.hw - 0.2, 'inside the tunnel walls'); assert(Math.abs(s.x) < 34 || inside(s) || s.x < -34, 'stays in the stadium'); });
  prev.splice(0, prev.length, ...cur);
}
assert(maxV < 3.6, 'walking/jogging speed only: ' + maxV);
// end positions: line-up in front of the penalty area, first shooter at the run-up start, first keeper on his line – exactly the match scene's places
const e = L.humans.map((h, i) => F.humanAt(L, i, 100));
assert(Math.hypot(e[0].x - F.SHOOTER_START.x, e[0].z - F.SHOOTER_START.z) < 1e-6 && Math.abs(F.wrap(e[0].yaw - F.SHOOTER_YAW)) < 1e-6 && e[0].pose === 'stand', 'shooter at the run-up start');
assert(Math.abs(e[2].x) < 1e-6 && e[2].z < 1 && Math.abs(e[2].yaw) < 1e-6 && e[2].pose === 'ready' && e[2].kit === 'gk', 'keeper on the goal line, goalkeeper kit');
[1, 3].forEach(i => { assert.strictEqual(e[i].z, 21.5); assert(Math.abs(F.wrap(e[i].yaw - Math.PI)) < 1e-6); assert.strictEqual(e[i].pose, 'attention'); });
const r = F.refAt(L, 100); assert(Math.hypot(r.x - F.REF_STATION.x, r.z - F.REF_STATION.z) < 1e-6, 'referee on his place of the match');
const b = F.ballAt(L, 100); assert.deepStrictEqual([b.x, b.z, b.held], [F.SPOT.x, F.SPOT.z, false], 'ball on the mark'); assert(F.ballAt(L, 10).held, 'referee carries the ball');
// teams are introduced in turn; the referee shows up and whistles
assert(F.introduced(0, 55) && !F.introduced(1, 55) && F.introduced(1, 63)); assert.strictEqual(F.refAt(L, 74.5).pose, 'whistle');
assert.strictEqual(F.screenAt(55).side, 0); assert.strictEqual(F.screenAt(63).side, 1);
// teams of one player and no openers still lay out
{ const l1 = F.layout([{ side: 0, userId: 9 }, { side: 1, userId: 8 }], null); assert.strictEqual(F.humanAt(l1, 0, 100).pose, 'attention'); const l0 = F.layout([], null); assert.strictEqual(l0.humans.length, 0); }

// head: only a limited head angle; input of the player never touches the body; locked at the end; smooth
{
  const s = F.lookNew(); let maxStep = 0, last = 0;
  for (let k = 0; k < 400; k++) { F.lookStep(s, 1 / 60, { dx: -0.05, dy: 0.03 }, null, false, true); maxStep = Math.max(maxStep, Math.abs(s.yaw - last)); last = s.yaw; assert(Math.abs(s.yaw) <= F.LIM.yaw + 1e-9 && s.pitch >= -F.LIM.down - 1e-9 && s.pitch <= F.LIM.up + 1e-9); }
  assert(Math.abs(s.yaw - F.LIM.yaw) < 0.01, 'reaches the limit and stays there'); assert(maxStep < 0.12, 'smooth: no jumps');
  const g = { yaw: 0.2, pitch: -0.1 }; for (let k = 0; k < 300; k++) F.lookStep(s, 1 / 60, { dx: 0.5, dy: 0.5 }, g, true, true);
  assert(Math.abs(s.yaw - 0.2) < 0.01 && Math.abs(s.pitch + 0.1) < 0.01, 'locked: input ignored, head returns to the spot');
  const a = F.lookNew(); for (let k = 0; k < 60; k++) F.lookStep(a, 1 / 60, { dx: -0.02, dy: 0 }, g, false, true); const y1 = a.yaw; for (let k = 0; k < 400; k++) F.lookStep(a, 1 / 60, null, g, false, true); assert(Math.abs(a.yaw - 0.2) < 0.02 && y1 > 0.5, 'auto-look takes over only after a few idle seconds');
  const m = F.lookNew(); for (let k = 0; k < 400; k++) F.lookStep(m, 1 / 60, null, g, false, false); assert.strictEqual(m.yaw, 0, 'auto-look can be switched off');
  const la = F.lookAngles([0, 1.7, 0], 0, [0, 1.7, -10]); assert(Math.abs(Math.abs(la.yaw) - Math.PI) < 1e-6 || Math.abs(la.yaw) === F.LIM.yaw, 'targets behind are clamped to the neck limit');
}
// score and events are sorted and inside the show; footsteps follow the distance walked
const sc = F.score(); assert(sc.length > 40 && sc.every((x, i) => x.t >= 0 && x.t <= 100 && (!i || sc[i - 1].t <= x.t)));
assert(F.EVENTS.every((x, i) => x.t >= 0 && x.t <= 100 && (!i || F.EVENTS[i - 1].t <= x.t))); assert.strictEqual(F.stepsBetween(0, 0.5), 0); assert.strictEqual(F.stepsBetween(0, 1.6), 2);
F.CAPTIONS.forEach(c => assert(c.t1 > c.t0 && c.fa));
// director camera (reporters) is finite everywhere
for (let ts = 0; ts <= 100; ts += 0.5) { const c = F.directorCam(L, ts); assert([...c.pos, ...c.look, c.fov].every(Number.isFinite)); const g = F.gazeTarget(L, 0, ts); assert(g.every(Number.isFinite)); }
console.log('fp-intro ok (max walking speed ' + maxV.toFixed(2) + ' m/s)');
