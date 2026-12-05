'use strict';
/*
 * AUREX FIRST PERSON INTRO – the choreography of the entrance ceremony of the AUREX Penalty Cup.
 *
 * PURE and DETERMINISTIC (no DOM, no three.js, no Date, no Math.random): everything below is a function of
 *   (the players of the match, who takes the first kick, the ceremony time).
 * The ceremony time comes from the SERVER clock (`introAt` of match:start) – so every client, a reconnecting player and a late
 * joiner compute the very same world for the same moment. Nobody sends head or body data: the bodies walk by script, the only thing a
 * player controls is the angle of his OWN head (see lookStep), and that never touches the body or the other players' views.
 *
 * Runs in Node (tests) and in the browser (window.AurexFpIntro).
 *
 * World (same as aurex-pen-3d.js): goal line = plane z = 0, goal opens to +z, penalty mark (0, 11), y up, metres.
 * Yaw: the facing direction of a body is (sin yaw, cos yaw) on the (x, z) plane (yaw 0 = +z, PI/2 = +x, PI = -z).
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.AurexFpIntro = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const soft = u => { u = clamp(u, 0, 1); return u * 0.6 + smooth(u) * 0.4; };          // gentle start and stop, but mostly a steady walk
  const wrap = a => { a %= TAU; if (a > PI) a -= TAU; if (a < -PI) a += TAU; return a; };
  const lerpAng = (a, b, t) => a + wrap(b - a) * t;

  const REF = 100;                       // the choreography is written for 100 s; the real ceremony (90–120 s) is the same show scaled in time
  const MIN_MS = 90000, MAX_MS = 120000;

  /** Where the pieces of the stadium are (aurex-pen-3d.js builds the stadium from these numbers). */
  const TUNNEL = { mouthX: -34.6, endX: -44.2, z: 26, hw: 2.6, h: 3.4 };
  const SPOT = { x: 0, z: 11 };
  const REF_STATION = { x: 8.5, z: 6.5 };                                                   // where the referee stands during the kicks (same as the match scene)
  const SHOOTER_START = { x: -3.0, z: 15.2 };                                               // run-up start of the match scene (placeActors)
  const SHOOTER_YAW = Math.atan2(-0.22 - -3.0, 11.25 - 15.2);                               // …and the way he faces there
  const KEEPER_POST = { x: 0, z: 0, yaw: 0 };
  const LIM = { yaw: 1.9, up: 1.1, down: 1.2 };                                              // head limits (rad): ±109° sideways, 63° up, 69° down
  const EYE_H = 1.78, STRIDE = 0.78;                                                        // eye height and the length of one step

  const PHASES = [
    { id: 'stadium', t0: 0, t1: 12 }, { id: 'crowd', t0: 12, t1: 24 }, { id: 'tunnel', t0: 24, t1: 36 }, { id: 'walkout', t0: 36, t1: 52 },
    { id: 'teams', t0: 52, t1: 68 }, { id: 'referee', t0: 68, t1: 78 }, { id: 'aurex', t0: 78, t1: 88 }, { id: 'positions', t0: 88, t1: 96 }, { id: 'ready', t0: 96, t1: 100 },
  ];
  const phaseAt = ts => { for (let i = PHASES.length - 1; i >= 0; i--) if (ts >= PHASES[i].t0) return PHASES[i]; return PHASES[0]; };

  /** What is printed on screen (title, Persian line) for each part of the ceremony. */
  const CAPTIONS = [
    { t0: 0.5, t1: 11.5, a: 'AUREX ELITE', b: 'THE STADIUM', fa: 'ورزشگاه' },
    { t0: 12.5, t1: 23.5, a: 'FLOODLIGHTS ON', b: 'THE CROWD IS READY', fa: 'تماشاگران آماده‌اند' },
    { t0: 24.5, t1: 35.5, a: 'THE PLAYERS’ TUNNEL', b: 'THE TEAMS ARE ABOUT TO WALK OUT', fa: 'تونل ورود بازیکنان' },
    { t0: 36.5, t1: 51.5, a: 'WALK-OUT', b: 'THE PLAYERS ENTER THE PITCH', fa: 'ورود بازیکنان به زمین' },
    { t0: 52.5, t1: 59.5, a: 'TEAM A', b: '', fa: 'معرفی تیم اول', team: 0 },
    { t0: 60.5, t1: 67.5, a: 'TEAM B', b: '', fa: 'معرفی تیم دوم', team: 1 },
    { t0: 68.5, t1: 77.5, a: 'THE REFEREE', b: 'AI REFEREE + VAR', fa: 'داور مسابقه', coin: true },
    { t0: 78.5, t1: 87.5, a: 'AUREX ELITE', b: 'PENALTY CUP · OFFICIAL MATCH', fa: 'مسابقات رسمی آورکس الیت' },
    { t0: 88.5, t1: 95.5, a: 'TAKE YOUR POSITIONS', b: '', fa: 'در موقعیت‌ها' },
    { t0: 96.2, t1: 99.8, a: 'PENALTY SHOOTOUT', b: 'FIVE KICKS EACH', fa: 'آماده‌ی شروع پنالتی' },
  ];

  /** One-shot events (sound, crowd, fire) at ceremony seconds. `ev` is interpreted by the client. */
  const EVENTS = [
    { t: 0.2, ev: 'ambience' }, { t: 0.3, ev: 'crowd', v: 0.18 }, { t: 6, ev: 'crowd', v: 0.28 }, { t: 12, ev: 'floods' }, { t: 14, ev: 'roar', big: false }, { t: 20, ev: 'crowd', v: 0.4 },
    { t: 24, ev: 'crowd', v: 0.22 }, { t: 33.2, ev: 'chime' }, { t: 35.6, ev: 'flames' }, { t: 36.2, ev: 'roar', big: true }, { t: 36.2, ev: 'crowd', v: 0.5 },
    { t: 52.4, ev: 'burst', team: 0 }, { t: 52.6, ev: 'roar', big: true }, { t: 60.4, ev: 'burst', team: 1 }, { t: 60.6, ev: 'roar', big: true },
    { t: 68.4, ev: 'crowd', v: 0.3 }, { t: 74.0, ev: 'whistle' }, { t: 76.0, ev: 'coin' }, { t: 78.0, ev: 'boom' }, { t: 78.0, ev: 'burst', team: -1 }, { t: 78.2, ev: 'fanfare' }, { t: 78.4, ev: 'roar', big: true },
    { t: 81.5, ev: 'burst', team: -1 }, { t: 85, ev: 'burst', team: -1 }, { t: 88, ev: 'crowd', v: 0.3 }, { t: 94.5, ev: 'whistle' }, { t: 95.2, ev: 'hush' }, { t: 96, ev: 'heart' },
  ];

  /* ---------------------------------------------------------------- paths */
  function chaikin(pts, n) {
    for (let k = 0; k < n; k++) {
      const out = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      out.push(pts[pts.length - 1]); pts = out;
    }
    return pts;
  }
  function mkPath(pts, round) {
    pts = round ? chaikin(pts, 2) : pts; const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, L, len: L[L.length - 1] };
  }
  function pathPoint(p, s) {
    s = clamp(s, 0, p.len); let i = 1; while (i < p.pts.length - 1 && p.L[i] < s) i++;
    if (p.pts.length < 2) return [p.pts[0][0], p.pts[0][1]];
    const a = p.pts[i - 1], b = p.pts[i], seg = p.L[i] - p.L[i - 1] || 1, k = clamp((s - p.L[i - 1]) / seg, 0, 1);
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  }
  function pathYaw(p, s) { const a = pathPoint(p, s - 0.9), b = pathPoint(p, s + 0.9); return Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6 ? null : Math.atan2(b[0] - a[0], b[1] - a[1]); }

  /* ---------------------------------------------------------------- layout */
  /**
   * list = [{ side: 0|1, userId }] in the order of the actors of the scene; openers = { shooter: userId, keeper: userId } (the two who take kick 1).
   * Returns the script of every human, of the referee and of the two assistant referees.
   */
  function layout(list, openers) {
    const slotOf = [0, 0], op = openers || {};
    const humans = list.map((a, i) => {
      const side = a.side === 1 ? 1 : 0, slot = slotOf[side]++, userId = a.userId;
      const role = userId != null && userId === op.shooter ? 'shooter' : userId != null && userId === op.keeper ? 'keeper' : 'other';
      const L = { x: -37.0 - slot * 1.6, z: side ? TUNNEL.z + 1.15 : TUNNEL.z - 1.15 };         // the two columns of the tunnel, team A on the left of the exit
      const F = { x: (side ? 1 : -1) * (4.5 + slot * 1.7), z: 21.5 };                           // the line-up in front of the penalty area, both teams face the goal
      const legs = [];
      const w0 = (side ? 34.8 : 34.4) + slot * 0.8, w1 = (side ? 54.4 : 52.0) + slot * 1.6;
      const out = side ? [[L.x, L.z], [-34.8, TUNNEL.z + 0.9], [-30, 26.8], [-8, 25.0], [F.x + 1.4, 23.0], [F.x, F.z]] : [[L.x, L.z], [-34.8, TUNNEL.z - 0.9], [-30, 24.8], [-16, 23.6], [F.x - 3, 22.4], [F.x, F.z]];
      legs.push({ t0: w0, t1: w1, path: mkPath(out, true), yawEnd: PI, turn: 3.2 });
      if (role === 'shooter') legs.push({ t0: 88.6, t1: 94.2, path: mkPath([[F.x, F.z], [lerp(F.x, SHOOTER_START.x, 0.5), 17.6], [SHOOTER_START.x, SHOOTER_START.z]], true), yawEnd: SHOOTER_YAW, turn: 1.8 });
      if (role === 'keeper') legs.push({ t0: 88.0, t1: 96.0, path: mkPath([[F.x, F.z], [F.x * 0.45, 12], [0.5, 4.5], [KEEPER_POST.x, KEEPER_POST.z + 0.6]], true), yawEnd: KEEPER_POST.yaw, turn: 2.2 });
      return { i, side, slot, userId, role, kit: role === 'keeper' ? 'gk' : 'out', start: { x: L.x, z: L.z, yaw: PI / 2 }, F, legs };
    });
    // referee: carries the ball, leads the teams out, stands in front of them, puts the ball on the mark, blows, tosses the coin, goes to his place
    const ref = {
      id: 'ref', start: { x: -35.6, z: TUNNEL.z, yaw: PI / 2 },
      legs: [
        { t0: 33.5, t1: 46.0, path: mkPath([[-35.6, TUNNEL.z], [-31, 25.6], [-20, 22], [-6, 17.6], [0, 15.8]], true), yawEnd: 0, turn: 2.4 },
        { t0: 68.2, t1: 71.0, path: mkPath([[0, 15.8], [0, 12.9]], false), yawEnd: PI, turn: 1.2 },          // to the mark, facing it
        { t0: 72.6, t1: 73.4, path: mkPath([[0, 12.9], [0, 12.9]], false), yawEnd: 0, turn: 0.8 },           // turns round to the teams to whistle
        { t0: 79.5, t1: 87.5, path: mkPath([[0, 12.9], [4.6, 9.8], [REF_STATION.x, REF_STATION.z]], true), yawEnd: Math.atan2(0 - REF_STATION.x, SPOT.z - REF_STATION.z), turn: 2.4 },
      ],
    };
    const ars = [{ id: 'ar1', start: { x: -33.1, z: TUNNEL.z - 3.7, yaw: PI / 2 }, legs: [] }, { id: 'ar2', start: { x: -33.1, z: TUNNEL.z + 3.7, yaw: PI / 2 }, legs: [] }];
    return { humans, ref, ars };
  }

  /** Position, heading and distance walked of a scripted body at ceremony second ts. */
  function bodyAt(b, ts) {
    let x = b.start.x, z = b.start.z, yaw = b.start.yaw, dist = 0, speed = 0, last = null;
    for (const lg of b.legs) {
      if (ts >= lg.t1) { const e = lg.path.pts[lg.path.pts.length - 1]; x = e[0]; z = e[1]; yaw = lg.yawEnd; dist += lg.path.len; last = lg; continue; }
      if (ts > lg.t0) {
        const u = (ts - lg.t0) / (lg.t1 - lg.t0), s = lg.path.len * soft(u), p = pathPoint(lg.path, s); x = p[0]; z = p[1];
        const py = pathYaw(lg.path, s), prevYaw = yaw; let from = py == null ? yaw : lerpAng(prevYaw, py, smooth((ts - lg.t0) / 0.9));          // turns into the walking direction instead of snapping
        yaw = lerpAng(from, lg.yawEnd, smooth(1 - (lg.t1 - ts) / lg.turn));
        if (lg.t1 - ts > lg.turn) yaw = from;
        dist += s; speed = lg.path.len * (0.6 + 0.4 * 6 * u * (1 - u)) / (lg.t1 - lg.t0); last = lg;
      }
      break;
    }
    return { x, z, yaw: wrap(yaw), dist, speed, leg: last };
  }

  /* ---------------------------------------------------------------- what everybody does */
  const introduced = (side, ts) => (side === 0 ? ts >= 54 && ts < 59.5 : ts >= 61.5 && ts < 67);   // the team that is being presented waves to the crowd
  /** State of human i: { x, z, yaw, dist, speed, pose, kit }. pose: idle | walk | attention | wave | stand | ready. */
  function humanAt(L, i, ts) {
    const h = L.humans[i], b = bodyAt(h, ts); let pose;
    if (b.speed > 0.05) pose = 'walk';
    else if (ts < 34.4) pose = 'idle';
    else if (h.role === 'keeper' && ts >= 95.6) pose = 'ready';
    else if (h.role === 'shooter' && ts >= 94.4) pose = 'stand';
    else if (ts >= 52 && ts < 68) pose = introduced(h.side, ts) ? 'wave' : 'attention';
    else pose = 'attention';
    return { x: b.x, z: b.z, yaw: b.yaw, dist: b.dist, speed: b.speed, pose, kit: h.kit, role: h.role, side: h.side };
  }
  function refAt(L, ts) {
    const b = bodyAt(L.ref, ts); let pose = b.speed > 0.05 ? 'walk' : 'idle';
    if (!b.speed) { if (ts >= 71.4 && ts < 72.6) pose = 'place'; else if (ts >= 73.6 && ts < 75.2) pose = 'whistle'; else if (ts >= 75.4 && ts < 78.0) pose = 'toss'; else if (ts >= 33 && ts < 79.5) pose = 'hold'; }
    return { x: b.x, z: b.z, yaw: b.yaw, dist: b.dist, speed: b.speed, pose };
  }
  const arAt = (L, k, ts) => { const a = L.ars[k], b = bodyAt(a, ts); return { x: b.x, z: b.z, yaw: b.yaw, dist: 0, speed: 0, pose: 'attention' }; };
  /** The ball: in the referee's hands until he puts it on the mark (71.4–72.2 s), then on the mark. */
  function ballAt(L, ts) {
    if (ts < 71.4) return { held: true, x: 0, y: 1, z: 0 };
    const u = smooth((ts - 71.4) / 0.8);
    if (u < 1) return { held: false, arc: true, x: 0, y: lerp(0.95, 0.11, u) + Math.sin(u * PI) * 0.12, z: lerp(12.2, SPOT.z, u) };
    return { held: false, x: SPOT.x, y: 0.11, z: SPOT.z };
  }

  /* ---------------------------------------------------------------- where each head looks while the show is on (the "auto look") */
  const P3 = (x, y, z) => [x, y, z];
  /** World point the head looks at (a guide only: the player may look anywhere within the limits and the view returns after a few idle seconds). */
  function gazeTarget(L, i, ts) {
    const h = L.humans[i], me = humanAt(L, i, ts), opp = L.humans.findIndex(o => o.side !== h.side);
    const ahead = d => P3(me.x + Math.sin(me.yaw) * d, 1.6, me.z + Math.cos(me.yaw) * d);
    const at = j => { const s = humanAt(L, j, ts); return P3(s.x, 1.65, s.z); };
    if (ts < 4) return P3(30, 5, 26); if (ts < 8) return P3(18, 24, 12); if (ts < 12) return P3(0, 15, -27.6);       // the far stand, the roof, the giant screen
    if (ts < 16) return P3(0, 6, 62); if (ts < 20) return P3(46, 35, -22); if (ts < 24) return P3(46, 35, 70);        // the crowd behind the goal, the floodlights
    if (ts < 28) return opp >= 0 ? at(opp) : P3(-30, 1.7, 26); if (ts < 32) return P3(TUNNEL.endX, 2.2, TUNNEL.z); if (ts < 36) return P3(-20, 1.6, TUNNEL.z);   // the other team, the logo on the wall, the light at the end
    if (ts < 44) return ahead(12); if (ts < 52) return P3(30, 10, 26);
    if (ts < 68) {                                                                                                      // everybody looks at the screen, then the team that is not on it looks at the one that is
      const sc = ts < 60 ? 0 : 1, scr = P3(0, 14, -27.6), j = L.humans.findIndex(o => o.side === sc);
      return ts < 54 || (ts >= 60 && ts < 61.5) || h.side === sc || j < 0 ? scr : at(j);
    }
    if (ts < 78) { const r = refAt(L, ts); return P3(r.x, ts >= 71.4 && ts < 73 ? 0.4 : 1.55, r.z); }
    if (ts < 88) return ts < 83 ? P3(0, 14, -27.6) : P3(0, 28, 0);
    if (ts < 96) { if (h.role === 'shooter') return P3(SPOT.x, 0.3, SPOT.z); if (h.role === 'keeper') return P3(SPOT.x, 1.0, SPOT.z); return P3(0, 1.4, 0); }
    return h.role === 'shooter' ? P3(0, 0.45, SPOT.z) : h.role === 'keeper' ? P3(-1.2, 0.9, 13) : P3(0, 1.4, 0);
  }
  /** World point → head angles relative to the body (yaw: + = to the left of the body, pitch: + = up), clamped to the head limits. */
  function lookAngles(eye, bodyYaw, target) {
    const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2], world = Math.atan2(dx, dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    return { yaw: clamp(wrap(world - bodyYaw), -LIM.yaw, LIM.yaw), pitch: clamp(pitch, -LIM.down, LIM.up) };
  }

  /**
   * The head of the local player. Pure: the same inputs always give the same angles. The body is NOT part of this and is never changed by it.
   *   s     = { yaw, pitch, ty, tp, idle } (current angles, targets the stick/mouse moves, seconds without input)
   *   input = { dx, dy } radians to add this frame (positive dx = look right on screen), or null
   *   guide = { yaw, pitch } the auto-look target, or null     locked = the ceremony is over: input is ignored and the head returns to the guide
   */
  function lookNew() { return { yaw: 0, pitch: 0, ty: 0, tp: 0, idle: 99 }; }
  function lookStep(s, dt, input, guide, locked, autoLook) {
    dt = clamp(dt, 0, 0.1);
    if (!locked && input && (input.dx || input.dy)) { s.ty = clamp(s.ty - input.dx, -LIM.yaw, LIM.yaw); s.tp = clamp(s.tp - input.dy, -LIM.down, LIM.up); s.idle = 0; }
    else s.idle += dt;
    if (guide && (locked || (autoLook !== false && s.idle > 3.5))) { const k = 1 - Math.exp(-(locked ? 3.4 : 1.6) * dt); s.ty += (clamp(guide.yaw, -LIM.yaw, LIM.yaw) - s.ty) * k; s.tp += (clamp(guide.pitch, -LIM.down, LIM.up) - s.tp) * k; }
    const f = 1 - Math.exp(-16 * dt); s.yaw += (s.ty - s.yaw) * f; s.pitch += (s.tp - s.pitch) * f;
    s.yaw = clamp(s.yaw, -LIM.yaw, LIM.yaw); s.pitch = clamp(s.pitch, -LIM.down, LIM.up);
    return s;
  }

  /* ---------------------------------------------------------------- what the stadium shows */
  /** The giant screen behind the goal. */
  function screenAt(ts) {
    if (ts < 24) return { kind: 'logo' }; if (ts < 36) return { kind: 'ready' }; if (ts < 52) return { kind: 'welcome' };
    if (ts < 60) return { kind: 'team', side: 0 }; if (ts < 68) return { kind: 'team', side: 1 }; if (ts < 78) return { kind: 'officials' }; if (ts < 88) return { kind: 'logo', big: true };
    if (ts < 96) return { kind: 'vs' }; return { kind: 'penalty' };
  }
  /** 0..1 brightness of floodlight number i (0..3): they come on one after the other from second 12. */
  const floodLevel = (i, ts) => (ts < 12 + i * 2.2 ? 0.12 : lerp(0.12, 1, smooth((ts - 12 - i * 2.2) / 2.2)) * (ts < 14 + i * 2.2 ? 0.8 + 0.2 * Math.sin(ts * 47 + i) : 1));
  /** Overall light of the stadium (dusk → full light). */
  const stadiumLight = ts => lerp(0.42, 1, smooth((ts - 10) / 14));
  /** Crowd excitement 0..1 (drives the jumping of the spectators and the camera flashes). */
  function crowdLevel(ts) {
    if (ts < 12) return 0.25; if (ts < 24) return 0.5; if (ts < 36) return 0.35; if (ts < 56) return 1; if (ts < 62) return 0.55; if (ts < 68) return 1; if (ts < 78) return 0.45; if (ts < 90) return 1; if (ts < 95) return 0.4; return 0.1;
  }
  /** Active flame jets at the tunnel mouth (the walk-out) – 0..1. */
  const flameLevel = ts => (ts < 35.6 ? 0 : ts < 36.4 ? (ts - 35.6) / 0.8 : ts < 45 ? 1 : ts < 47 ? 1 - (ts - 45) / 2 : 0);

  /* ---------------------------------------------------------------- the director camera (reporters and anybody without a body in the scene) */
  function directorCam(L, ts) {
    const ref = refAt(L, ts), all = L.humans.map((h, i) => humanAt(L, i, ts)), cx = all.length ? all.reduce((a, s) => a + s.x, 0) / all.length : 0, cz = all.length ? all.reduce((a, s) => a + s.z, 0) / all.length : 20;
    if (ts < 12) { const k = ts / 12, a = lerp(-0.7, 0.9, smooth(k)), r = lerp(78, 52, smooth(k)); return { pos: [Math.sin(a) * r, lerp(46, 22, smooth(k)), 24 + Math.cos(a) * r * 0.9], look: [0, 3, 18], fov: 52 }; }
    if (ts < 24) { const k = (ts - 12) / 12; return { pos: [lerp(-22, 22, smooth(k)), lerp(3.2, 5.5, k), lerp(44, 40, k)], look: [lerp(14, -14, smooth(k)), lerp(3, 14, k), lerp(60, 54, k)], fov: 56 }; }
    if (ts < 36) { const k = (ts - 24) / 12; return { pos: [lerp(-44, -39.4, smooth(k)), 1.55, TUNNEL.z - 0.2], look: [-24, 1.7, TUNNEL.z], fov: 50 }; }
    if (ts < 52) { const k = (ts - 36) / 16, tx = ref.x, tz = ref.z; return { pos: [tx + 7, lerp(1.5, 3.5, smooth(k)), tz + 11 - k * 4], look: [tx - 2, 1.2, tz - 1], fov: 48 }; }
    if (ts < 68) { const k = (ts - 52) / 16; return { pos: [lerp(-7, 8, k), lerp(2.6, 3.4, k), -7.5], look: [0, 1.5, 20.5], fov: 44 }; }
    if (ts < 78) return { pos: [lerp(-6, 5, (ts - 68) / 10), 1.8, 7], look: [ref.x, 1.3, ref.z], fov: 38 };
    if (ts < 88) { const k = (ts - 78) / 10; return { pos: [Math.sin(k * 1.4 - 0.7) * 26, lerp(3, 17, smooth(k)), lerp(8, 36, k)], look: [0, lerp(3, 1, k), 12], fov: 50 }; }
    return { pos: [0, lerp(4.6, 4.6, 0), 23.5], look: [0, 1.0, 4], fov: 44 };
  }

  /* ---------------------------------------------------------------- the clock */
  /** Ceremony time in REF seconds from the milliseconds since the start (clamped to the show). */
  const tsOf = (elapsedMs, introMs) => clamp(elapsedMs / Math.max(1, introMs), 0, 1) * REF;
  /** Server side: the length of the ceremony from the configuration (90–120 s unless a test says otherwise). */
  const lengthMs = ms => (ms >= MIN_MS ? Math.min(ms, MAX_MS) : ms);
  /** Step sounds: how many footfalls happen between two walked distances. */
  const stepsBetween = (d0, d1) => Math.max(0, Math.floor(d1 / STRIDE) - Math.floor(d0 / STRIDE));

  /* ---------------------------------------------------------------- the score (synthesised by the client) */
  function score() {
    const ev = [], add = (t, kind, o) => ev.push({ t, kind, ...o });
    const chords = [[146.8, 174.6, 220], [116.5, 146.8, 174.6], [174.6, 220, 261.6], [130.8, 164.8, 196], [146.8, 174.6, 220], [110, 138.6, 164.8]];
    add(0, 'drone', { f: [73.4, 110], d: 36, v: 0.07 }); add(34, 'drone', { f: [73.4, 110, 146.8], d: 44, v: 0.09 });
    for (let k = 0, t = 8; t < 78; k++, t += 6) add(t, 'pad', { f: chords[k % chords.length], d: 7.5, v: 0.05 + Math.min(0.04, k * 0.004) });
    add(78, 'pad', { f: [146.8, 185, 220, 293.7], d: 10, v: 0.09 }); add(88, 'pad', { f: [130.8, 164.8, 196, 261.6], d: 8, v: 0.06 });
    for (let t = 26; t < 36; t += 2) add(t, 'timp', { f: 73.4, v: 0.3 });
    for (let t = 36; t < 70; t += 1) add(t, 'timp', { f: t % 4 ? 73.4 : 55, v: t % 4 ? 0.2 : 0.34 });
    for (let t = 70; t < 78; t += 0.25) add(t, 'timp', { f: 73.4, v: 0.1 + (t - 70) * 0.04 });
    add(78, 'hit', { v: 0.5 }); add(78, 'timp', { f: 55, v: 0.5 });
    add(66, 'riser', { d: 12, v: 0.12 });
    const motif = [[0, 293.7, 0.9], [0.9, 440, 0.9], [1.8, 392, 0.6], [2.4, 349.2, 0.6], [3, 293.7, 1.8]], up = [[0, 587.3, 0.7], [0.7, 880, 0.7], [1.4, 784, 0.5], [1.9, 698.5, 0.5], [2.4, 587.3, 0.8], [3.2, 740, 0.6], [3.8, 880, 2.2]];
    motif.forEach(([dt, f, d]) => { add(36.4 + dt, 'brass', { f, d, v: 0.09 }); });
    [[0, 392, 0.6], [0.6, 523.3, 0.6], [1.2, 587.3, 1.6]].forEach(([dt, f, d]) => { add(52.6 + dt, 'brass', { f, d, v: 0.08 }); add(60.6 + dt, 'brass', { f: f * 1.122, d, v: 0.08 }); });
    up.forEach(([dt, f, d]) => add(78.2 + dt, 'brass', { f, d, v: 0.1 }));
    add(88, 'strings', { f: [293.7, 440], d: 8, v: 0.04 });
    return ev.sort((a, b) => a.t - b.t);
  }

  return { REF, MIN_MS, MAX_MS, TUNNEL, SPOT, REF_STATION, SHOOTER_START, SHOOTER_YAW, KEEPER_POST, LIM, EYE_H, STRIDE, PHASES, CAPTIONS, EVENTS,
    phaseAt, layout, bodyAt, humanAt, refAt, arAt, ballAt, gazeTarget, lookAngles, lookNew, lookStep, screenAt, floodLevel, stadiumLight, crowdLevel, flameLevel, directorCam, tsOf, lengthMs, stepsBetween, score, introduced, soft, smooth, wrap };
});
