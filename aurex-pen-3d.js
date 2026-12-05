/* AUREX PENALTY CUP – 3D scene (three.js r128). Pure presentation: the server decides every result.
 * World: goal line = plane z = 0, goal opens to +z, penalty mark at z = 11, y up (same numbers as aurex/pen-physics.js). */
(function () {
'use strict';
const P = window.AurexPenPhysics, C = P.C, PI = Math.PI, FP = window.AurexFpIntro || null;      // FP = AUREX FIRST PERSON INTRO choreography (pure, shared with the tests)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const rnd = (() => { let s = 1234567; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();   // fixed seed: the stadium looks the same every time
const Gfx = {};
let R, scene, cam, canvas, ballMesh, ballShadow, reticle, trail, trailPts = [], sun, clock0 = performance.now();
let actors = [], ref = null, ars = [], crowd = [], netBack, netBase, netHits = [], boards = [], flashes, floodSprites = [], shake = 0;
let lights = null, screenTex = null, screenKey = '', tunnelLight = null, fxPts = null, coinMesh = null;      // ceremony: light rig, giant screen, tunnel light, particles, referee's coin
const S = { mode: 'menu', role: 'shooter', shooter: 0, keeper: 1, aim: { ax: 0, ay: 0.4, curve: 0, show: false, power: 0 }, keeperTarget: { x: 0, kz: 0 }, keeperPos: { x: 0, kz: 0 }, dive: null, run: null,
  ball: { x: 0, y: C.BR, z: C.SPOT_Z, vx: 0, vy: 0, vz: 0, hidden: false }, ballBuf: [], strikeAt: 0, now: () => Date.now(), pose: [{}, {}], intro: null, replay: null, camT: 0, celebrate: null, refState: 'idle', cardShow: 0, cardColor: 0xffd23f, camBlend: null, lastShot: null };

/* ----------------------------------------------------------------------------- textures */
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = Gfx.aniso || 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t;
}
function pitchTexture() {
  const W = 2048, H = 2048, mx = 68, mz = 66, sx = W / mx, sz = H / mz, X = m => (m + 34) * sx, Z = m => (m + 6) * sz;
  return canvasTex(W, H, (g) => {
    for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#2f8a3a' : '#38983f'; g.fillRect(0, i * H / 14, W, H / 14 + 1); }
    // mown blades: tiny strokes in two greens
    g.lineWidth = 1;
    for (let i = 0; i < 90000; i++) { const x = rnd() * W, y = rnd() * H; g.strokeStyle = rnd() < 0.5 ? 'rgba(20,70,22,.10)' : 'rgba(120,200,90,.07)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - .5) * 3, y + 5 + rnd() * 5); g.stroke(); }
    // wear around the penalty mark and the goalmouth
    for (const [cx, cz, r, a] of [[0, 11, 1.6, .30], [0, 11, 3.4, .12], [0, 1.2, 4.8, .22], [0, 4.2, 5, .10]]) { const gr = g.createRadialGradient(X(cx), Z(cz), 0, X(cx), Z(cz), r * sx); gr.addColorStop(0, `rgba(104,92,52,${a})`); gr.addColorStop(1, 'rgba(104,92,52,0)'); g.fillStyle = gr; g.fillRect(X(cx) - r * sx, Z(cz) - r * sz, r * 2 * sx, r * 2 * sz); }
    g.strokeStyle = 'rgba(255,255,255,.93)'; g.lineWidth = 0.12 * sx; g.lineCap = 'butt';
    const line = (x1, z1, x2, z2) => { g.beginPath(); g.moveTo(X(x1), Z(z1)); g.lineTo(X(x2), Z(z2)); g.stroke(); };
    line(-34, 0, 34, 0); line(-34, 0, -34, 60); line(34, 0, 34, 60);                                   // goal line + touchlines
    line(-20.16, 0, -20.16, 16.5); line(20.16, 0, 20.16, 16.5); line(-20.16, 16.5, 20.16, 16.5);     // penalty area
    line(-9.16, 0, -9.16, 5.5); line(9.16, 0, 9.16, 5.5); line(-9.16, 5.5, 9.16, 5.5);               // goal area
    g.beginPath(); const a0 = Math.acos((16.5 - 11) / 9.15); g.arc(X(0), Z(11), 9.15 * sx, a0, PI - a0); g.stroke();   // penalty arc
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(0), Z(11), 0.2 * sx, 0, 7); g.fill();               // penalty mark
    g.beginPath(); g.arc(X(-34), Z(0), 1 * sx, 0, PI / 2); g.stroke(); g.beginPath(); g.arc(X(34), Z(0), 1 * sx, PI / 2, PI); g.stroke();
    // film grain over everything so the grass never looks flat
    const id = g.getImageData(0, 0, W, H), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (rnd() - .5) * 14; d[i] += n; d[i + 1] += n * 1.1; d[i + 2] += n * .6; } g.putImageData(id, 0, 0);
  });
}
function netTexture() { return canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.moveTo(0, 0); g.lineTo(0, h); g.stroke(); }, [30, 12]); }
function boardTexture() {
  return canvasTex(1024, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#04123a'); gr.addColorStop(.5, '#0a2a7a'); gr.addColorStop(1, '#04123a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.font = '700 38px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    ['AUREX ELITE', '★', 'PENALTY CUP', '★', 'AUREX ELITE', '★'].forEach((t, i) => { g.fillStyle = i % 2 ? '#f5c84a' : '#ffffff'; g.fillText(t, 85 + i * 170, 34); });
    g.fillStyle = 'rgba(255,255,255,.08)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  }, [1, 1]);
}
function glowTexture(color) { return canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, color); gr.addColorStop(.25, color.replace(/[\d.]+\)$/, '.35)')); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }); }
function skyTexture() { return canvasTex(16, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#020716'); gr.addColorStop(.55, '#0a1c46'); gr.addColorStop(1, '#27407a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }); }

/* ----------------------------------------------------------------------------- stadium */
function buildStadium() {
  scene.background = skyTexture(); scene.fog = new THREE.Fog(0x0b1636, 60, 190);
  const hemi = new THREE.HemisphereLight(0xb8ccff, 0x2a4a2c, 0.85); scene.add(hemi); lights = { hemi, spots: [], hemiI: 0.85, sunI: 0.9, spotI: 0.9 };
  sun = new THREE.DirectionalLight(0xfff3e0, 0.9); sun.position.set(-14, 34, 26); sun.target.position.set(0, 0, 8);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 20; sc.bottom = -12; sc.near = 5; sc.far = 90; sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x7fa0ff, 0.28); fill.position.set(20, 18, -10); scene.add(fill);

  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(68, 66), new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.95, metalness: 0 }));
  pitch.rotation.x = -PI / 2; pitch.position.set(0, 0, 27); pitch.receiveShadow = true; scene.add(pitch);   // x -34..34, z -6..60
  const run = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ color: 0x1f5a2c, roughness: 1 })); run.rotation.x = -PI / 2; run.position.set(0, -0.02, 20); run.receiveShadow = true; scene.add(run);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(92, 98), new THREE.MeshStandardMaterial({ color: 0x24703a, roughness: 1 })); track.rotation.x = -PI / 2; track.position.set(0, -0.01, 25); scene.add(track);

  // LED advertising boards (scrolling)
  const bt = boardTexture(); const bm = new THREE.MeshBasicMaterial({ map: bt }); boards.push(bt);
  const mkBoard = (w, x, y, z, ry) => { bt.repeat.set(Math.max(1, Math.round(w / 12)), 1); const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.12), bm); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  mkBoard(76, 0, 0.45, -6.2, 0); mkBoard(27.4, -37.5, 0.45, 9.7, PI / 2); mkBoard(27.4, -37.5, 0.45, 42.3, PI / 2); mkBoard(60, 37.5, 0.45, 26, -PI / 2);      // the left board is split: the players' tunnel opens between the two halves
  // stands
  const concrete = new THREE.MeshStandardMaterial({ color: 0x2b3142, roughness: 0.9 });
  const GAP = [FP ? FP.TUNNEL.z - 3.15 : 22.85, FP ? FP.TUNNEL.z + 3.15 : 29.15];                                   // z range of the tunnel through the left stand
  const tier = (cx, cz, w, d, steps, dx, dz, gap) => {
    for (let k = 0; k < steps; k++) {
      const h = 1.1 * (k + 1), px = cx + dx * k * 1.7, pz = cz + dz * k * 1.7;
      if (gap && k < 3) { for (const [a, b] of [[cz - d / 2, gap[0]], [gap[1], cz + d / 2]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.7, h, b - a), concrete); m.position.set(px, h / 2, (a + b) / 2); scene.add(m); } continue; }
      const b = new THREE.Mesh(new THREE.BoxGeometry(dx ? 1.7 : w, h, dz ? 1.7 : d), concrete); b.position.set(px, h / 2, pz); scene.add(b);
    }
  };
  const inGap = (x, z) => x < -33 && x > -44.6 && z > GAP[0] && z < GAP[1];
  tier(0, -9, 80, 1.7, 11, 0, -1); tier(-40, 26, 1.7, 76, 9, -1, 0, GAP); tier(40, 26, 1.7, 76, 9, 1, 0); tier(0, 64, 80, 1.7, 8, 0, 1);
  // spectators (instanced)
  const pal = [0x1e3fae, 0x2b5cff, 0xf5c84a, 0xffffff, 0xdfe6f5, 0x0f1b4c, 0xc23a3a, 0x20262f, 0x35c486], skin = [0xd9a77a, 0xf1c7a0, 0x8d5a3b, 0xc68642, 0x6b4430];
  const spots = [];
  const rows = (cx, cz, w, d, steps, dx, dz, step) => { for (let k = 0; k < steps; k++) { const h = 1.1 * (k + 1), px = cx + dx * k * 1.7, pz = cz + dz * k * 1.7, len = dx ? d : w; for (let i = 0; i < len / step; i++) { if (rnd() < 0.08) continue; const o = -len / 2 + i * step + rnd() * 0.18; const sp = dx ? [px, h + 0.5, cz + o] : [cx + o, h + 0.5, pz]; if (k < 3 && inGap(sp[0], sp[2])) continue; spots.push(sp); } } };
  rows(0, -9, 80, 1.7, 11, 0, -1, 0.85); rows(-40, 26, 1.7, 76, 9, -1, 0, 0.85); rows(40, 26, 1.7, 76, 9, 1, 0, 0.85); rows(0, 64, 80, 1.7, 8, 0, 1, 0.9);
  const NG = 4, dm = new THREE.Object3D();
  for (let q = 0; q < NG; q++) {
    const pts = spots.filter((_, i) => i % NG === q), grp = new THREE.Group();
    const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.7, 0.34), new THREE.MeshLambertMaterial(), pts.length), heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshLambertMaterial(), pts.length);
    pts.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.rotation.set(0, 0, 0); dm.updateMatrix(); bodies.setMatrixAt(i, dm.matrix); dm.position.y += 0.55; dm.updateMatrix(); heads.setMatrixAt(i, dm.matrix); bodies.setColorAt(i, new THREE.Color(pal[Math.floor(rnd() * pal.length)])); heads.setColorAt(i, new THREE.Color(skin[Math.floor(rnd() * skin.length)])); });
    grp.add(bodies, heads); scene.add(grp); crowd.push(grp);
  }
  buildTunnel();
  // roof rim + giant screen behind the goal
  screenTex = canvasTex(1024, 256, (g, w, h) => screenDraw(g, w, h, { kind: 'idle' }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), new THREE.MeshBasicMaterial({ map: screenTex })); screen.position.set(0, 16.5, -27.6); scene.add(screen);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(84, 0.6, 1), new THREE.MeshBasicMaterial({ color: 0x5b95ff })); rim.position.set(0, 22, -28); scene.add(rim);
  // floodlight towers (glare sprites + a spot that lights the penalty area)
  const glow = glowTexture('rgba(255,248,224,1)');
  [[-46, -22], [46, -22], [-46, 70], [46, 70]].forEach(([x, z], i) => {
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 34, 8), new THREE.MeshStandardMaterial({ color: 0x4a5163, roughness: .8 })); tw.position.set(x, 17, z); scene.add(tw);
    const head = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 1.2), new THREE.MeshBasicMaterial({ color: 0xfff6d8 })); head.position.set(x, 35, z); head.lookAt(0, 8, 14); scene.add(head);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); sp.scale.set(26, 26, 1); sp.position.set(x, 35, z); scene.add(sp); floodSprites.push(sp);
    if (i < 2) { const s = new THREE.SpotLight(0xfff0d8, 0.9, 140, 0.55, 0.6, 1.2); s.position.set(x, 35, z); s.target.position.set(0, 0, 8); scene.add(s, s.target); lights.spots.push(s); }
  });
  // camera flashes in the crowd
  const fg = new THREE.BufferGeometry(), N = 90, fp = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const s = spots[Math.floor(rnd() * spots.length)]; fp[i * 3] = s[0]; fp[i * 3 + 1] = s[1] + 0.9; fp[i * 3 + 2] = s[2]; }
  fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); flashes = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(flashes);
}

/* ----------------------------------------------------------------------------- players' tunnel, giant screen, fire & fireworks (AUREX FIRST PERSON INTRO) */
function buildTunnel() {
  const T = FP ? FP.TUNNEL : { mouthX: -34.6, endX: -44.2, z: 26, hw: 2.6, h: 3.4 }, len = T.mouthX - T.endX, cx = (T.mouthX + T.endX) / 2;
  const wall = new THREE.MeshStandardMaterial({ color: 0x1b2d63, roughness: 0.7, metalness: 0.1 }), roof = new THREE.MeshStandardMaterial({ color: 0x0f1834, roughness: 0.8 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(len + 2, T.hw * 2), new THREE.MeshStandardMaterial({ color: 0x0d1220, roughness: 0.5, metalness: 0.25 }));
  floor.rotation.x = -PI / 2; floor.position.set(cx + 1, 0.012, T.z); floor.receiveShadow = true; scene.add(floor);
  for (const sz of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(len, T.h + 0.5, 0.35), wall); w.position.set(cx, (T.h + 0.5) / 2, T.z + sz * (T.hw + 0.175)); scene.add(w);
    const led = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.03), new THREE.MeshBasicMaterial({ color: 0x4d86ff })); led.position.set(cx, 0.35, T.z + sz * (T.hw - 0.01)); scene.add(led);
    const led2 = led.clone(); led2.position.y = 2.95; scene.add(led2);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0x8a93a8, metalness: 0.7, roughness: 0.35 })); post.position.set(T.mouthX + 1.4, 0.35, T.z + sz * (T.hw + 1.25)); scene.add(post);   // fire posts at the mouth
  }
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, T.hw * 2 + 0.7), roof); ceil.position.set(cx, T.h + 0.15, T.z); scene.add(ceil);
  for (let i = 0; i < 5; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, T.hw * 2 - 0.7), new THREE.MeshBasicMaterial({ color: 0xfff3d6 })); st.position.set(T.mouthX - 1.2 - i * 1.9, T.h - 0.02, T.z); scene.add(st); }
  for (let i = 0; i < 6; i++) { const mk = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.05), new THREE.MeshBasicMaterial({ color: 0xf5c84a })); mk.rotation.x = -PI / 2; mk.position.set(T.mouthX - 0.4 - i * 1.6, 0.02, T.z); scene.add(mk); }   // gold arrows on the floor
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, T.hw * 2 + 1.5), roof); canopy.position.set(T.mouthX + 0.2, T.h + 0.6, T.z); scene.add(canopy);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(T.hw * 2 + 1.2, 1.0), new THREE.MeshBasicMaterial({ map: canvasTex(512, 96, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#04123a'); gr.addColorStop(.5, '#0b2f86'); gr.addColorStop(1, '#04123a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f5c84a'; g.font = '700 40px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★ PLAYERS’ TUNNEL ★', w / 2, h / 2 + 2);
  }) })); sign.rotation.y = PI / 2; sign.position.set(T.mouthX + 1.015, T.h + 0.6, T.z); scene.add(sign);
  const endWall = new THREE.Mesh(new THREE.PlaneGeometry(T.hw * 2, T.h), new THREE.MeshBasicMaterial({ map: canvasTex(512, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .6); gr.addColorStop(0, '#16358f'); gr.addColorStop(1, '#050c26'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f5c84a'; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, h / 2 - 14, 56, 0, 7); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 62px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.fillText('AUREX', w / 2, h / 2 - 14); g.fillStyle = '#f5c84a'; g.font = '600 30px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.fillText('ELITE · PENALTY CUP', w / 2, h / 2 + 62);
  }) })); endWall.rotation.y = PI / 2; endWall.position.set(T.endX + 0.03, T.h / 2, T.z); scene.add(endWall);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(190,215,255,1)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.3 })); glow.scale.set(9, 9, 1); glow.position.set(T.mouthX + 0.6, 1.9, T.z); scene.add(glow);
  tunnelLight = new THREE.PointLight(0xdfe8ff, 0, 20, 1.4); tunnelLight.position.set(cx + 1.5, T.h - 0.6, T.z); scene.add(tunnelLight);   // always in the scene (intensity 0 outside the ceremony): the light count never changes, so no shader recompiles
}
const SCR_FONT = '"Bahnschrift","Arial Narrow",system-ui,sans-serif';
/** The giant screen behind the goal. spec = { kind, team?, big? } – drawn only when it changes. */
function screenDraw(g, w, h, sp) {
  const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#04123a'); bg.addColorStop(.5, '#0b2f86'); bg.addColorStop(1, '#04123a'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const T = (txt, x, y, size, col, wt, maxW) => { g.fillStyle = col; g.font = `${wt || 700} ${size}px ${SCR_FONT}`; if (maxW) { const m = g.measureText(txt).width; if (m > maxW) g.font = `${wt || 700} ${Math.floor(size * maxW / m)}px ${SCR_FONT}`; } g.fillText(txt, x, y); };
  const crest = (img, x, y, r) => { g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = '#0a1638'; g.fillRect(x - r, y - r, r * 2, r * 2); if (img && img.complete && img.naturalWidth) g.drawImage(img, x - r, y - r, r * 2, r * 2); g.restore(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
  const kind = sp.kind;
  if (kind === 'team') {
    const tm = sp.team || {}, c = tm.colors && tm.colors.length >= 2 ? tm.colors : ['#1d4ed8', '#f5c84a'], gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, c[0]); gr.addColorStop(.6, '#06122c'); gr.addColorStop(1, '#04123a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    crest(tm.crest, 150, 128, 96); T(sp.tag || '', 640, 36, 30, '#f5c84a', 700); T(String(tm.name || '').toUpperCase(), 640, 112, 84, '#fff', 800, 760); T((tm.members || []).join('  ·  '), 640, 188, 38, '#cfe0ff', 600, 760);
  } else if (kind === 'vs') {
    crest(sp.a && sp.a.crest, 230, 128, 96); crest(sp.b && sp.b.crest, 794, 128, 96); T('VS', w / 2, 120, 120, '#f5c84a', 800);
    T(String((sp.a && sp.a.name) || '').toUpperCase(), 230, 238, 28, '#fff', 700, 300); T(String((sp.b && sp.b.name) || '').toUpperCase(), 794, 238, 28, '#fff', 700, 300);
  } else if (kind === 'ready') { T('PLAYERS READY', w / 2, 112, 104, '#fff', 800); T('WALK-OUT IN A MOMENT', w / 2, 192, 40, '#f5c84a', 600);
  } else if (kind === 'welcome') { T('WELCOME', w / 2, 100, 112, '#fff', 800); T('AUREX PENALTY CUP', w / 2, 188, 52, '#f5c84a', 700);
  } else if (kind === 'officials') { T('MATCH OFFICIALS', w / 2, 90, 92, '#fff', 800); T('AI REFEREE + VAR', w / 2, 178, 56, '#f5c84a', 700); T('IFAB LAW 14', w / 2, 226, 28, '#9fb4e6', 600);
  } else if (kind === 'penalty') { T('PENALTY SHOOTOUT', w / 2, 100, 100, '#fff', 800); T('FIVE KICKS EACH · THEN SUDDEN DEATH', w / 2, 188, 40, '#f5c84a', 700);
  } else if (kind === 'logo') { T('AUREX ELITE', w / 2, sp.big ? 98 : 108, sp.big ? 138 : 110, '#fff', 700); T(sp.big ? 'OFFICIAL MATCH · PENALTY CUP' : 'PENALTY CUP', w / 2, sp.big ? 204 : 200, sp.big ? 46 : 44, '#f5c84a', 600);
  } else { T('AUREX ELITE', w / 2, h * .42, 110, '#fff', 700); T('PENALTY CUP', w / 2, h * .78, 44, '#f5c84a', 600); }    // 'idle' = the normal look of the screen during the matches
}

/* particles: stadium fireworks and the flame jets at the tunnel mouth (one Points object, only moves while something is alive) */
const FXN = 1500; const fx = { cur: 0, alive: 0, p: new Float32Array(FXN * 3), c: new Float32Array(FXN * 3), b: new Float32Array(FXN * 3), v: new Float32Array(FXN * 3), life: new Float32Array(FXN), dec: new Float32Array(FXN), g: new Float32Array(FXN) };
function buildFx() {
  fx.p.fill(0); for (let i = 0; i < FXN; i++) fx.p[i * 3 + 1] = -200;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(fx.p, 3)); g.setAttribute('color', new THREE.BufferAttribute(fx.c, 3));
  fxPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.7, map: glowTexture('rgba(255,255,255,1)'), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); fxPts.frustumCulled = false; fxPts.visible = false; scene.add(fxPts);
  coinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 16), new THREE.MeshStandardMaterial({ color: 0xf5c84a, metalness: 0.9, roughness: 0.25, emissive: 0x7a5a08, emissiveIntensity: 0.6 })); coinMesh.visible = false; scene.add(coinMesh);
}
function fxSpawn(x, y, z, vx, vy, vz, rgb, life, grav) {
  const i = fx.cur; fx.cur = (fx.cur + 1) % FXN; const k = i * 3;
  fx.p[k] = x; fx.p[k + 1] = y; fx.p[k + 2] = z; fx.v[k] = vx; fx.v[k + 1] = vy; fx.v[k + 2] = vz; fx.b[k] = rgb[0]; fx.b[k + 1] = rgb[1]; fx.b[k + 2] = rgb[2];
  fx.life[i] = 1; fx.dec[i] = 1 / life; fx.g[i] = grav; fx.alive++;
}
const hexRgb = h => { const n = typeof h === 'string' ? parseInt(h.replace('#', ''), 16) : h; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
function fxBurst(team, colors) {
  const pal = (team >= 0 && colors && colors[team] ? colors[team].map(hexRgb).concat([[1, 1, 1]]) : [[1, 0.8, 0.29], [1, 1, 1], [0.35, 0.58, 1], [1, 0.4, 0.45]]);
  for (let b = 0; b < 3; b++) {
    const cx = (rnd() - 0.5) * 70, cy = 26 + rnd() * 14, cz = 4 + rnd() * 40, col = pal[Math.floor(rnd() * pal.length)];
    for (let i = 0; i < 90; i++) { const a = rnd() * PI * 2, e = Math.acos(rnd() * 2 - 1), sp = 7 + rnd() * 9; fxSpawn(cx, cy, cz, Math.sin(e) * Math.cos(a) * sp, Math.cos(e) * sp * 0.9, Math.sin(e) * Math.sin(a) * sp, col, 1.5 + rnd() * 1.2, 5); }
  }
}
function fxFlames(level, dt) {
  const T = FP ? FP.TUNNEL : { mouthX: -34.6, z: 26, hw: 2.6 };
  for (const sz of [-1, 1]) for (let i = 0; i < Math.round(26 * level * dt * 60 / 60 * 3); i++) fxSpawn(T.mouthX + 1.4 + (rnd() - .5) * 0.25, 0.75, T.z + sz * (T.hw + 1.25) + (rnd() - .5) * 0.25, (rnd() - .5) * 0.7, 5.5 + rnd() * 3.5, (rnd() - .5) * 0.7, [1, 0.45 + rnd() * 0.3, 0.1], 0.5 + rnd() * 0.5, -1.5);
}
function fxUpdate(dt) {
  if (!fx.alive) { fxPts.visible = false; return; } fxPts.visible = true; let alive = 0;
  for (let i = 0; i < FXN; i++) {
    if (fx.life[i] <= 0) continue; const k = i * 3; fx.life[i] -= fx.dec[i] * dt;
    if (fx.life[i] <= 0) { fx.p[k + 1] = -200; fx.c[k] = fx.c[k + 1] = fx.c[k + 2] = 0; continue; }
    fx.v[k + 1] -= fx.g[i] * dt; const drag = Math.exp(-0.7 * dt); fx.v[k] *= drag; fx.v[k + 2] *= drag; fx.p[k] += fx.v[k] * dt; fx.p[k + 1] += fx.v[k + 1] * dt; fx.p[k + 2] += fx.v[k + 2] * dt;
    const l = fx.life[i]; fx.c[k] = fx.b[k] * l; fx.c[k + 1] = fx.b[k + 1] * l; fx.c[k + 2] = fx.b[k + 2] * l; alive++;
  }
  fx.alive = alive; fxPts.geometry.attributes.position.needsUpdate = true; fxPts.geometry.attributes.color.needsUpdate = true;
}

/* ----------------------------------------------------------------------------- goal */
function buildGoal() {
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 0.35, metalness: 0.35 });
  const post = (x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(C.POST_R, C.POST_R, C.BAR_H + C.POST_R, 16), white); m.position.set(x, (C.BAR_H + C.POST_R) / 2, 0); m.castShadow = true; scene.add(m); };
  post(-C.HALF_W); post(C.HALF_W);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(C.POST_R, C.POST_R, C.HALF_W * 2 + C.POST_R * 2, 16), white); bar.rotation.z = PI / 2; bar.position.set(0, C.BAR_H, 0); bar.castShadow = true; scene.add(bar);
  const fr = new THREE.MeshStandardMaterial({ color: 0xdfe5ee, roughness: .5, metalness: .3 });
  const rod = (x1, y1, z1, x2, y2, z2) => { const a = new THREE.Vector3(x1, y1, z1), b = new THREE.Vector3(x2, y2, z2), m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, a.distanceTo(b), 8), fr); m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); scene.add(m); };
  for (const sx of [-1, 1]) { rod(sx * C.HALF_W, C.BAR_H, 0, sx * C.HALF_W, C.BAR_H, -C.NET_D); rod(sx * C.HALF_W, C.BAR_H, -C.NET_D, sx * C.HALF_W, 0, -C.NET_D); rod(sx * C.HALF_W, 0, 0, sx * C.HALF_W, 0, -C.NET_D); }
  rod(-C.HALF_W, C.BAR_H, -C.NET_D, C.HALF_W, C.BAR_H, -C.NET_D);
  const nt = netTexture(), nm = new THREE.MeshBasicMaterial({ map: nt, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false });
  netBack = new THREE.Mesh(new THREE.PlaneGeometry(C.HALF_W * 2, C.BAR_H, 28, 12), nm); netBack.position.set(0, C.BAR_H / 2, -C.NET_D); scene.add(netBack); netBase = netBack.geometry.attributes.position.array.slice();
  const side = (sx) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(C.NET_D, C.BAR_H), nm); m.rotation.y = PI / 2; m.position.set(sx * C.HALF_W, C.BAR_H / 2, -C.NET_D / 2); scene.add(m); };
  side(-1); side(1);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(C.HALF_W * 2, C.NET_D), nm); top.rotation.x = PI / 2; top.position.set(0, C.BAR_H, -C.NET_D / 2); scene.add(top);
}
Gfx.netImpact = function (x, y, speed) { netHits.push({ x, y, a: clamp(speed / 25, 0.25, 1) * 0.55, t0: performance.now() }); if (netHits.length > 4) netHits.shift(); };
function updateNet(nowMs) {
  const pos = netBack.geometry.attributes.position, arr = pos.array; let any = false;
  for (let i = 0; i < arr.length; i += 3) {
    let dz = 0; const vx = netBase[i] , vy = netBase[i + 1] + C.BAR_H / 2;
    for (const h of netHits) { const t = (nowMs - h.t0) / 1000; if (t > 3) continue; const d2 = (vx - h.x) * (vx - h.x) + (vy - h.y) * (vy - h.y); dz -= h.a * Math.exp(-d2 / 0.9) * Math.exp(-2.6 * t) * Math.cos(11 * t); }
    arr[i] = netBase[i]; arr[i + 1] = netBase[i + 1]; arr[i + 2] = netBase[i + 2] + dz; if (dz) any = true;
  }
  if (any || netHits.length) { pos.needsUpdate = true; netHits = netHits.filter(h => nowMs - h.t0 < 3000); }
}

/* ----------------------------------------------------------------------------- people */
const KITS = {
  barcelona: { shirt: 'stripes', c: ['#a50044', '#004d98'], shorts: 0x0a2a6a, socks: 0xa50044 },
  realmadrid: { shirt: 'plain', c: ['#f4f4f6', '#e6e6ee'], shorts: 0xf4f4f6, socks: 0xf4f4f6, trim: '#e5b85a' },
  psg: { shirt: 'band', c: ['#0b2a5c', '#d8213a'], shorts: 0x0b2a5c, socks: 0x0b2a5c },
  atletico: { shirt: 'stripes', c: ['#cb3524', '#f4f4f4'], shorts: 0x1b2a6b, socks: 0xcb3524 },
};
const KEEPER_COLORS = ['#b8ff1a', '#ff8a00', '#ff3d8b', '#00d8ff', '#a66bff'];
const hex = s => parseInt(s.replace('#', ''), 16);
function lum(h) { const r = (h >> 16) & 255, g = (h >> 8) & 255, b = h & 255; return 0.3 * r + 0.59 * g + 0.11 * b; }
function kitFor(team) {
  const club = team && team.club, base = club && KITS[club.id];
  if (base) return base;
  const cs = club && club.colors && club.colors.length >= 2 ? club.colors : ['#1d4ed8', '#f5c84a'];
  return { shirt: 'hoops', c: cs, shorts: hex(cs[1]) === hex(cs[0]) ? 0x10204a : hex(cs[1]), socks: hex(cs[0]) };
}
function shirtTexture(kit) {
  return canvasTex(256, 128, (g, w, h) => {
    const [a, b] = kit.c;
    if (kit.shirt === 'stripes') { const n = 10; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * w / n, 0, w / n + 1, h); } }
    else if (kit.shirt === 'band') { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(w * .42, 0, w * .16, h); g.fillRect(w * -.08, 0, w * .16, h); g.fillRect(w * .92, 0, w * .16, h); }
    else if (kit.shirt === 'hoops') { const n = 6; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(0, i * h / n, w, h / n + 1); } }
    else { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = kit.trim || b; g.fillRect(0, 0, w, 6); }
    // fabric weave
    g.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  });
}
function backTexture(name, num, fg) {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 38px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.fillText(name.toUpperCase().slice(0, 12), w / 2, 40);
    g.font = '700 150px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.fillText(String(num), w / 2, 150);
  });
}
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const SKINS = [0xf1c7a0, 0xd9a77a, 0xc68642, 0x8d5a3b, 0x6b4430, 0xe8b894], HAIRS = [0x17120d, 0x2c1b10, 0x4a3320, 0x0c0c0c, 0x6b4a2a, 0x8a6a3a];

/** Builds an articulated person. Origin = between the feet on the ground, front = +z. */
function makePerson(o) {
  const hs = hash(o.name || 'x'), skin = SKINS[hs % SKINS.length], hair = HAIRS[(hs >> 4) % HAIRS.length];
  const std = (c, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
  const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner);
  const hips = new THREE.Group(); hips.position.y = 0.98; inner.add(hips);
  const chest = new THREE.Group(); hips.add(chest);      // upper body leans independently of the legs
  const shirtMat = new THREE.MeshStandardMaterial({ map: shirtTexture(o.kit), roughness: 0.78 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.165, 0.6, 24), shirtMat); torso.scale.z = 0.62; torso.position.y = 0.32; torso.castShadow = true; chest.add(torso);
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.2, 20), std(o.kit.shorts, 0.8)); pelvis.scale.z = 0.66; pelvis.position.y = -0.04; hips.add(pelvis);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: backTexture(o.name, o.num, o.numColor || '#ffffff'), transparent: true, depthWrite: false })); back.position.set(0, 0.33, -0.127); back.rotation.y = PI; chest.add(back);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10), std(skin)); neck.position.y = 0.66; neck.userData.isHead = true; chest.add(neck);
  const head = new THREE.Group(); head.position.y = 0.8; chest.add(head); head.userData.isHead = true;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), std(skin, 0.6)); skull.scale.set(0.92, 1.08, 1); skull.castShadow = true; head.add(skull);
  const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.122, 20, 12, 0, PI * 2, 0, PI * 0.55), std(hair, 0.9)); hairM.scale.set(0.95, 1.08, 1.03); hairM.position.set(0, 0.012, -0.008); head.add(hairM);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0x15110f })); eye.position.set(sx * 0.042, 0.018, 0.108); head.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.007, 0.006), new THREE.MeshBasicMaterial({ color: hair })); brow.position.set(sx * 0.042, 0.048, 0.108); head.add(brow);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), std(skin)); ear.position.set(sx * 0.108, -0.005, 0); ear.scale.set(0.5, 1, 0.8); head.add(ear);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), std(skin)); nose.position.set(0, -0.012, 0.115); head.add(nose);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.005), new THREE.MeshBasicMaterial({ color: 0x5a2c2c })); mouth.position.set(0, -0.058, 0.104); head.add(mouth);
  // arms
  const armMat = o.keeper ? std(o.keeperShirt, 0.8) : std(hex(o.kit.c[0]), 0.8);
  function arm(sx) {
    const up = new THREE.Group(); up.position.set(sx * 0.255, 0.56, 0); chest.add(up);
    const u = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.3, 10), armMat); u.position.y = -0.15; u.castShadow = true; up.add(u);
    const el = new THREE.Group(); el.position.y = -0.3; up.add(el);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.036, 0.28, 10), o.keeper ? armMat : std(skin)); f.position.y = -0.14; el.add(f);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(o.keeper ? 0.07 : 0.04, 10, 8), o.keeper ? std(o.glove, 0.6) : std(skin)); hand.position.y = -0.3; if (o.keeper) hand.scale.set(1, 1.15, 0.8); el.add(hand);
    return { up, el };
  }
  head.traverse(m => { m.userData.isHead = true; });
  const aL = arm(-1), aR = arm(1);
  // legs
  const sockMat = std(o.keeper ? o.keeperShirt : o.kit.socks, 0.85), bootMat = new THREE.MeshStandardMaterial({ color: o.boot || 0x15171d, roughness: 0.4, metalness: 0.2 });
  function leg(sx) {
    const th = new THREE.Group(); th.position.set(sx * 0.098, -0.09, 0); hips.add(th);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.44, 12), std(o.kit.shorts, 0.8)); t.position.y = -0.2; t.castShadow = true; th.add(t);
    const kn = new THREE.Group(); kn.position.y = -0.42; th.add(kn);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.42, 12), sockMat); s.position.y = -0.21; s.castShadow = true; kn.add(s);
    const ft = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.07, 0.25), bootMat); ft.position.set(0, -0.44, 0.06); ft.castShadow = true; kn.add(ft);
    return { th, kn };
  }
  const lL = leg(-1), lR = leg(1);
  root.userData = { inner, hips, chest, head, aL, aR, lL, lR, skin, name: o.name, keeper: !!o.keeper };
  root.traverse(m => { if (m.isMesh) m.frustumCulled = true; });
  return root;
}
function setPose(p, o) {
  const u = p.userData, d = o || {};
  u.hips.position.y = d.hipY == null ? 0.98 : d.hipY; u.hips.rotation.set(0, d.ty || 0, 0); u.chest.rotation.set(d.tx || 0, 0, d.tz || 0); u.head.rotation.set(d.hx || 0, d.hy || 0, 0);
  u.aL.up.rotation.set(d.aLx || 0, 0, -(d.aLz || 0.08)); u.aR.up.rotation.set(d.aRx || 0, 0, d.aRz == null ? 0.08 : d.aRz);
  u.aL.el.rotation.x = -(d.eL || 0.25); u.aR.el.rotation.x = -(d.eR || 0.25);
  u.lL.th.rotation.set(d.lLx || 0, 0, 0); u.lR.th.rotation.set(d.lRx || 0, 0, 0); u.lL.kn.rotation.x = d.kLx || 0; u.lR.kn.rotation.x = d.kRx || 0;
}
const poses = {
  idle: (t) => ({ hipY: 0.98 + Math.sin(t * 1.8) * 0.004, aLx: Math.sin(t * 1.5) * 0.03, aRx: -Math.sin(t * 1.5) * 0.03 }),
  jog: (t, k = 1) => { const s = Math.sin(t * 9), c = Math.cos(t * 9); return { hipY: 0.96 + Math.abs(c) * 0.03 * k, tx: 0.12 * k, lLx: s * 0.7 * k, lRx: -s * 0.7 * k, kLx: (0.15 + Math.max(0, s) * 1.0) * k, kRx: (0.15 + Math.max(0, -s) * 1.0) * k, aLx: -s * 0.8 * k, aRx: s * 0.8 * k, eL: 1.0, eR: 1.0 }; },
  stand: (t) => ({ hipY: 0.98 + Math.sin(t * 1.6) * 0.004, tx: 0.06, hx: 0.22, aLz: 0.14, aRz: 0.14, aLx: 0.05, aRx: 0.05, eL: 0.35, eR: 0.35, lLx: -0.03, lRx: 0.03 }),
  celebrate: (t) => ({ hipY: 0.98 + Math.abs(Math.sin(t * 8)) * 0.18, aLz: 2.5, aRz: 2.5, aLx: 0, aRx: 0, eL: 0.2, eR: 0.2, lLx: 0.1, lRx: -0.1, hx: -0.25 }),
  dejected: () => ({ hipY: 0.94, tx: 0.32, hx: 0.5, aLz: 0.05, aRz: 0.05, eL: 0.1, eR: 0.1 }),
  ready: (t) => ({ hipY: 0.84 + Math.sin(t * 3) * 0.008, tx: 0.2, aLz: 0.9 + Math.sin(t * 2) * 0.05, aRz: 0.9 + Math.sin(t * 2) * 0.05, eL: 0.7, eR: 0.7, lLx: -0.45, lRx: -0.45, kLx: 0.9, kRx: 0.9, aLx: 0.35, aRx: 0.35 }),
  roar: (t) => ({ hipY: 0.98, aLz: 2.2, aRz: 2.2, eL: 0.4, eR: 0.4, hx: -0.3 + Math.sin(t * 12) * 0.05 }),
  whistle: () => ({ aRx: -1.9, aRz: 0.3, eR: 2.2, hx: 0.05 }),
  card: () => ({ aRx: 0, aRz: 2.9, eR: 0.1 }),
  varSign: () => ({ aLx: -1.3, aRx: -1.3, aLz: 0.5, aRz: 0.5, eL: 1.9, eR: 1.9 }),
};
/* Kick animation. Angles: thigh/arm x < 0 swings FORWARD, > 0 BACKWARD; knee > 0 bends the shin backwards.
 * The kicking leg is the player's `L` leg (the one on the camera's right when seen from behind), the plant leg is `R`.
 * p = run-up progress 0…1 (1 = the instant of contact, = server strike time), s = seconds after contact. */
const mixv = (a, b, t) => a + (b - a) * t, c01 = t => clamp(t, 0, 1);
function kickPose(p, s) {
  if (s > 0) {                                                // follow-through, then settle
    const f = c01(s / 0.16), r = ease(c01((s - 0.2) / 0.8));
    return { hipY: mixv(0.9, 0.98, r), tx: mixv(0.24, 0.05, r), ty: mixv(-0.22, 0, r), hx: mixv(0.3, 0.2, r),
      lLx: mixv(mixv(-0.55, -1.5, f), -0.03, r), kLx: mixv(mixv(0.5, 0.15, f), 0.05, r), lRx: mixv(-0.5, 0.03, r), kRx: mixv(0.9, 0.05, r),
      aLx: mixv(mixv(-0.5, 0.4, f), 0.05, r), aRx: mixv(mixv(0.5, -0.6, f), 0.05, r), aLz: mixv(1.0, 0.14, r), aRz: mixv(1.1, 0.14, r), eL: 0.5, eR: 0.5 };
  }
  if (p < 0.78) {                                             // approach: a natural jog that shortens as the player nears the ball
    const ph = p * Math.PI * 2 * 2.2, sn = Math.sin(ph), amp = mixv(0.72, 0.5, c01((p - 0.5) / 0.28));
    return { hipY: 0.955 + Math.abs(Math.cos(ph)) * 0.03, tx: 0.14 + p * 0.1, ty: sn * 0.08, hx: 0.2, lLx: sn * amp, lRx: -sn * amp, kLx: 0.15 + Math.max(0, sn) * 1.0, kRx: 0.15 + Math.max(0, -sn) * 1.0,
      aLx: -sn * 0.75, aRx: sn * 0.75, eL: 1.0, eR: 1.0 };
  }
  if (p < 0.9) {                                              // last stride: plant the standing foot next to the ball, kicking leg goes back
    const u = ease(c01((p - 0.78) / 0.12));
    return { hipY: mixv(0.95, 0.9, u), tx: mixv(0.2, 0.04, u), ty: mixv(0, -0.12, u), hx: 0.3, lRx: mixv(-0.4, -0.5, u), kRx: mixv(0.3, 0.9, u),
      lLx: mixv(0.1, 0.95, u), kLx: mixv(0.5, 1.5, u), aLx: mixv(-0.4, -0.1, u), aRx: mixv(0.4, 0.1, u), aLz: mixv(0.3, 1.0, u), aRz: mixv(0.3, 1.1, u), eL: 0.5, eR: 0.5 };
  }
  const q = c01((p - 0.9) / 0.1), w = q * q;                  // forward swing: the knee snaps straight late, like a real strike
  return { hipY: 0.9, tx: mixv(0.04, 0.24, q), ty: mixv(-0.12, -0.22, q), hx: 0.3, lRx: -0.5, kRx: 0.9, lLx: mixv(0.95, -0.55, ease(q)), kLx: mixv(1.5, 0.5, w),
    aLx: mixv(-0.1, -0.5, q), aRx: mixv(0.1, 0.5, q), aLz: 1.0, aRz: 1.1, eL: 0.5, eR: 0.5 };
}
const applyKick = (person, d) => setPose(person, d);

/* ----------------------------------------------------------------------------- actors */
/** list = [{ username, team, side }] – every human taking part (1 or 2 per team). Two bodies per person: outfield kit and goalkeeper kit. */
Gfx.setActors = function (list) {
  actors.forEach(a => scene.remove(a)); if (ref) scene.remove(ref); actors = [];
  const kits = list.map(i => kitFor(i.team));
  list.forEach((info, i) => {
    const kit = kits[i], oi = list.findIndex(x => x.side !== info.side), other = kits[oi < 0 ? i : oi];
    const prim = hex(other.c[0]);
    const kc = KEEPER_COLORS.map(hex).find(c => Math.abs(lum(c) - lum(prim)) > 60 && Math.abs(lum(c) - lum(hex(kit.c[0]))) > 40) || hex(KEEPER_COLORS[0]);
    const out = makePerson({ name: info.username, num: 10 - (i % 2) * 1, kit, numColor: lum(hex(kit.c[0])) > 150 ? '#10204a' : '#ffffff' });
    const gk = makePerson({ name: info.username, num: 1, kit: { ...kit, shirt: 'plain', trim: '#222222', shorts: 0x15171d, socks: kc, c: [`#${kc.toString(16).padStart(6, '0')}`, '#222222'] }, keeper: true, keeperShirt: kc, glove: 0xf3f5f8, numColor: '#101010', boot: 0xeeeeee });
    const g = new THREE.Group(); g.add(out, gk); g.userData = { out, gk, info }; g.visible = false; scene.add(g); actors.push(g);
  });
  ref = makePerson({ name: 'REF', num: 0, kit: { shirt: 'plain', c: ['#141414', '#f5d000'], shorts: 0x141414, socks: 0x141414 }, numColor: '#f5d000', boot: 0x222222 });
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.006), new THREE.MeshBasicMaterial({ color: 0xffd23f })); card.visible = false; card.position.set(0, -0.36, 0.03); ref.userData.aR.el.add(card); ref.userData.card = card;
  ref.position.set(8.5, 0, 6.5); ref.rotation.y = -PI * 0.62; scene.add(ref);
  ars.forEach(a => scene.remove(a)); ars = [0, 1].map(k => { const a = makePerson({ name: 'AR' + k, num: 0, kit: { shirt: 'plain', c: ['#e8590c', '#ffffff'], shorts: 0x141414, socks: 0x141414 }, numColor: '#ffffff', boot: 0x222222 }); a.visible = false; scene.add(a); return a; });
};

/* ----------------------------------------------------------------------------- cameras */
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmpV = new THREE.Vector3();
function camTarget(mode, t) {
  const spot = S.ball;
  switch (mode) {
    case 'shooter': return [[Math.sin(t * 0.4) * 0.12, 1.85, 17.4], [0, 1.2, 0.5], 42];
    case 'keeper': return [[S.keeperPos.x * 0.6, 2.1, -3.6], [0, 1.0, 11.5], 50];
    case 'flightS': return [[-0.3, 1.8, 17.4], [S.ball.x * 0.45, Math.min(S.ball.y, 1.8) + 0.2, Math.max(S.ball.z - 5, -1.5)], 42];
    case 'flightK': return [[S.keeperPos.x * 0.6, 2.0, -3.6], [S.ball.x * 0.6, Math.min(S.ball.y + 0.2, 1.8), Math.max(S.ball.z - 2, 0)], 48];
    case 'result': return [[-9, 2.3, 4.5], [0.5, 1.0, 1.5], 44];
    case 'goalcam': return [[4.8, 1.0, -3.2], [-0.5, 1.1, 2.4], 42];
    case 'side': return [[-11, 1.8, 9], [0, 1.1, 5.5], 40];
    case 'var': return [[0, 9, 7], [0, 0, 5], 46];
    // reporter angles (spectators only)
    case 'broadcast': return [[Math.sin(t * 0.15) * 1.2, 4.6, 23.5], [0, 1.0, 4], 44];
    case 'net': return [[0, 0.95, -2.6], [0, 1.2, 11], 52];
    case 'top': return [[0, 27, 14.5], [0, 0, 6.5], 52];
    case 'ball': return [[spot.x * 0.6, spot.y + 0.75, spot.z + 2.7], [spot.x, Math.max(0.2, spot.y), spot.z - 5], 58];
    case 'end': return [[Math.sin(t * 0.25) * 9, 2.4, 9 + Math.cos(t * 0.25) * 4], [0, 1.2, 8], 50];
    default: return [[0, 6, 22], [0, 1, 6], 55];
  }
}
Gfx.camera = function (mode, snap) { S.mode = mode; if (snap) S.camSnap = true; };
/** Reporter: the viewer picks one fixed angle ('auto' = the normal director that follows the action). Replays use it too. */
Gfx.setReporterCam = function (name) { S.rcam = name && name !== 'auto' ? name : null; S.camSnap = true; };

/* ----------------------------------------------------------------------------- public API */
Gfx.init = function (cv, opts) {
  canvas = cv; opts = opts || {};
  R = new THREE.WebGLRenderer({ canvas, antialias: !(matchMedia('(pointer:coarse)').matches && (devicePixelRatio || 1) >= 2), powerPreference: 'high-performance' });
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  Gfx.aniso = Math.min(8, R.capabilities.getMaxAnisotropy ? R.capabilities.getMaxAnisotropy() : 4);
  Gfx.Q = window.POF && POF.Quality ? POF.Quality(R, Math.min(devicePixelRatio || 1, 2), 1) : null; if (!Gfx.Q) R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(52, 1, 0.1, 400); Gfx.cam = cam;
  buildStadium(); buildGoal(); buildFx();
  ballMesh = window.POF && POF.classicBall ? POF.classicBall(THREE, C.BR) : new THREE.Mesh(new THREE.SphereGeometry(C.BR, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff })); ballMesh.castShadow = true; ballMesh.position.set(0, C.BR, C.SPOT_Z); scene.add(ballMesh);
  ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false })); ballShadow.rotation.x = -PI / 2; ballShadow.position.y = 0.01; scene.add(ballShadow);
  const rg = new THREE.RingGeometry(0.2, 0.26, 40); reticle = new THREE.Group();
  reticle.add(new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false })));
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false })); reticle.add(cross, cross.clone()); reticle.children[2].rotation.z = PI / 2;
  reticle.renderOrder = 10; reticle.children.forEach(c => { c.renderOrder = 10; }); reticle.visible = false; scene.add(reticle);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3)); trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.45 })); trail.frustumCulled = false; scene.add(trail);
  Gfx.resize(); addEventListener('resize', Gfx.resize);
  camPos.set(0, 16, 40); camLook.set(0, 1, 8);
};
Gfx.resize = function () { if (!R) return; R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; Gfx.baseFov = cam.aspect < 1 ? 70 : 52; cam.updateProjectionMatrix(); };
Gfx.setClock = f => { S.now = f; };
Gfx.reticleRay = function (cx, cy) {     // screen point -> aim in goal units, via a ray to the goal plane z = 0
  const v = new THREE.Vector3((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1, 0.5).unproject(cam), d = v.sub(cam.position).normalize();
  if (Math.abs(d.z) < 1e-4) return null; const k = -cam.position.z / d.z; if (k <= 0) return null;
  const x = cam.position.x + d.x * k, y = cam.position.y + d.y * k; return { ax: clamp(x / C.HALF_W, -1.4, 1.4), ay: clamp(y / C.BAR_H, 0, 1.45) };
};
Gfx.setRole = (role, shooter, keeper) => { S.role = role; S.shooter = shooter; S.keeper = keeper; };
Gfx.setAim = (ax, ay, curve, show, power) => { S.aim = { ax, ay, curve, show, power: power || 0 }; };
Gfx.keeperTo = (x, kz) => { S.keeperTarget = { x, kz }; };
Gfx.keeperSnap = (x, kz) => { S.keeperTarget = { x, kz }; S.keeperPos = { x, kz }; };
Gfx.startRun = (runAt, strikeAt) => { S.run = { runAt, strikeAt, pf: null, fs: 0, fr: 0 }; };
Gfx.feint = (progress, strikeAt) => { if (S.run) { S.run.pf = progress; S.run.fs = S.now(); S.run.fr = S.now() + 240; S.run.strikeAt = strikeAt; } };
Gfx.setDive = (dir, hi, tdLocal) => { S.dive = { dir, hi, td: tdLocal }; };
Gfx.clearTurn = () => { S.dive = null; S.run = null; S.ballBuf = []; S.ball = { x: 0, y: C.BR, z: C.SPOT_Z }; S.strikeAt = 0; trailPts = []; S.celebrate = null; S.lastShot = null; S.replay = null; ballMesh.visible = true; };
Gfx.setStrike = t => { S.strikeAt = t; };
Gfx.pushBall = (from, pts, replace) => { if (replace) S.ballBuf.length = Math.min(S.ballBuf.length, from); for (let i = 0; i < pts.length; i++) S.ballBuf[from + i] = pts[i]; };
Gfx.ballBuffer = () => S.ballBuf;
Gfx.react = (kind, shooter, keeper) => { S.celebrate = { kind, shooter, keeper, t0: S.now() }; };
Gfx.refSignal = (what, color) => { S.refState = what; S.refT0 = S.now(); if (ref) { ref.userData.card.visible = what === 'card'; ref.userData.card.material.color.setHex(color || 0xffd23f); } };
Gfx.crowdCheer = (on) => { S.cheer = on ? S.now() + 2500 : 0; };
Gfx.shake = a => { shake = Math.max(shake, a); };
/** preMs > 0 = opening ceremony: before the normal walk-out the camera circles the empty stadium around a spinning golden trophy. */
Gfx.startIntro = (t0, durMs, preMs) => { S.intro = { t0, dur: durMs, pre: (preMs || 0) / 1000 }; S.mode = 'intro'; if (preMs > 0) trophyShow(true); };
Gfx.stopIntro = () => { if (fpS) Gfx.fpEnd(fpS.local >= 0 ? 1300 : 900); S.intro = null; trophyShow(false); if (ref) ref.visible = true; if (ballMesh) ballMesh.visible = true; if (ballShadow) ballShadow.visible = true; };
Gfx.skipPre = () => { const it = S.intro; if (!it || !it.pre) return; const rem = it.t0 + it.pre * 1000 - S.now(); if (rem > 0) it.t0 -= rem; };
let trophy = null;
function makeTrophy() {
  const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xf5c84a, metalness: 0.85, roughness: 0.28, emissive: 0x7a5a08, emissiveIntensity: 0.65 }), dark = new THREE.MeshStandardMaterial({ color: 0x0e1d4a, metalness: 0.3, roughness: 0.5, emissive: 0x061030, emissiveIntensity: 0.6 });
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.45, 40), dark); dais.position.y = 0.225; g.add(dais);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.05, 8, 48), gold); ring.rotation.x = Math.PI / 2; ring.position.y = 0.46; g.add(ring);
  const prof = [[0.01, 0], [0.62, 0], [0.62, 0.16], [0.34, 0.28], [0.13, 0.5], [0.13, 1.0], [0.32, 1.22], [0.66, 1.44], [0.88, 1.95], [0.9, 2.4], [0.78, 2.56], [0.7, 2.5], [0.74, 2.36], [0.72, 1.98], [0.01, 1.6]].map(p => new THREE.Vector2(p[0], p[1]));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(prof, 36), gold); cup.position.y = 0.45; g.add(cup);
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.065, 10, 24, Math.PI * 1.3), gold); h.position.set(sx * 0.95, 2.1, 0); h.rotation.z = sx > 0 ? -Math.PI * 0.65 : -Math.PI * 0.05 + Math.PI * 0.0; g.add(h); }
  const star = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), gold); star.position.y = 3.15; g.add(star);
  g.scale.setScalar(1.25); g.position.set(0, 0, 6.2); return g;
}
function trophyShow(on) { if (on && !trophy) { try { trophy = makeTrophy(); scene.add(trophy); } catch (_) { trophy = null; } } if (trophy) trophy.visible = !!on; }
Gfx.startReplay = (samples, speed, camMode) => { if (!samples || samples.length < 3) return; S.replay = { s: samples, t0: S.now(), speed: speed || 0.35, cam: camMode || 'goalcam', until: S.now() + (samples[samples.length - 1][0] / (speed || 0.35)) * 1000 + 500 }; };
Gfx.stopReplay = () => { S.replay = null; };
Gfx.isReplaying = () => !!S.replay;

/* ----------------------------------------------------------------------------- frame */
function ballFromBuffer(tSec) {
  const b = S.ballBuf; if (!b.length) return null;
  let i = 0; while (i < b.length - 1 && b[i + 1] && b[i + 1][0] <= tSec) i++;
  const a = b[i], c = b[i + 1]; if (!a) return null;
  if (!c || tSec <= a[0]) return { x: a[1], y: a[2], z: a[3], last: !c };
  const k = clamp((tSec - a[0]) / (c[0] - a[0] || 1), 0, 1); return { x: lerp(a[1], c[1], k), y: lerp(a[2], c[2], k), z: lerp(a[3], c[3], k) };
}
function placeActors(tNow, nowT) {
  const sh = actors[S.shooter], kp = actors[S.keeper]; if (!sh || !kp) return;
  sh.userData.out.visible = true; sh.userData.gk.visible = false; kp.userData.out.visible = false; kp.userData.gk.visible = true;
  actors.forEach((a, i) => { if (i !== S.shooter && i !== S.keeper) a.visible = false; else a.visible = true; });
  // kicker: a smooth run along a curved path, last steps shorter, plant, strike, follow through
  const o = sh.userData.out, run = S.run, START = [-3.0, 15.2], END = [-0.22, 11.25];
  let p = 0, sAfter = -1;
  if (run) {
    let q = (nowT - run.runAt) / Math.max(1, run.strikeAt - run.runAt);
    if (run.pf != null) { if (nowT < run.fr) q = run.pf; else q = run.pf + (1 - run.pf) * clamp((nowT - run.fr) / Math.max(1, run.strikeAt - run.fr), 0, 1); }
    p = clamp(q, 0, 1); if (nowT >= run.strikeAt) { p = 1; sAfter = (nowT - run.strikeAt) / 1000; }
  }
  const pathF = p < 0.85 ? (p / 0.85) * 0.92 : 0.92 + 0.08 * ease((p - 0.85) / 0.15);     // steady speed, then easing into the plant
  const hold = run && run.pf != null && nowT < run.fr;
  let px = lerp(START[0], END[0], pathF), pz = lerp(START[1], END[1], pathF);
  if (sAfter > 0) { const adv = Math.min(0.7, sAfter * 1.4); pz -= adv; px += adv * 0.12; }
  sh.position.set(px, 0, pz);
  const goalAng = Math.atan2(0 - px, 0 - pz), pathAng = Math.atan2(END[0] - START[0], END[1] - START[1]);
  sh.rotation.y = lerp(pathAng, goalAng, ease(clamp((p - 0.55) / 0.35, 0, 1)));
  if (S.celebrate && S.celebrate.shooter === S.shooter) {
    const c = S.celebrate, dt = (nowT - c.t0) / 1000;
    if (c.kind === 'goal') { setPose(o, poses.celebrate(nowT / 1000)); sh.position.z = pz - 0.7 + Math.min(dt * 2.6, 6); sh.rotation.y = lerp(sh.rotation.y, 0, clamp(dt * 2, 0, 1)); }
    else setPose(o, poses.dejected());
  } else if (!run) setPose(o, poses.stand(nowT / 1000));
  else if (hold) setPose(o, { ...poses.stand(nowT / 1000), tx: 0.2, hipY: 0.95, aLz: 0.5, aRz: 0.5 });
  else if (sAfter > 1.3) setPose(o, poses.stand(nowT / 1000));
  else applyKick(o, kickPose(p, sAfter));
  // keeper
  const g = kp.userData.gk, k = S.keeperPos; k.x += (S.keeperTarget.x - k.x) * 0.35; k.kz += (S.keeperTarget.kz - k.kz) * 0.35;
  let pose = null;
  if (S.dive) {
    const d = S.dive, tt = (nowT - d.td) / 1000;
    pose = P.keeperPose({ x: k.x, kz: k.kz, dive: { dir: d.dir, hi: d.hi, at: 0 } }, tt);
  }
  if (pose && pose.kind) {
    kp.position.set(pose.cx, pose.cy, k.kz); g.position.y = -0.95; kp.rotation.set(0, 0, -Math.atan2(pose.ux, pose.uy)); kp.rotation.order = 'XYZ';
    const armA = lerp(1.35, 3.05, 1 - pose.spread);
    setPose(g, { hipY: 0.98, aLz: armA, aRz: armA, aLx: 0, aRx: 0, eL: 0.05, eR: 0.05, lLx: -0.12, lRx: 0.12, kLx: 0.2, kRx: 0.2, hx: -0.2 });
  } else {
    g.position.y = 0; kp.rotation.set(0, 0, 0); kp.position.set(k.x, 0, k.kz);
    const shuffle = Math.abs(S.keeperTarget.x - k.x) > 0.02 ? Math.sin(nowT / 70) * 0.25 : 0;
    if (S.celebrate && S.celebrate.keeper === S.keeper && S.celebrate.kind !== 'goal') setPose(g, poses.roar(nowT / 1000)); else if (S.celebrate && S.celebrate.kind === 'goal' && S.celebrate.keeper === S.keeper) setPose(g, poses.dejected());
    else { const rd = poses.ready(nowT / 1000); rd.lLx += shuffle; rd.lRx -= shuffle; setPose(g, rd); }
    kp.rotation.y = 0;
  }
  if (!pose || !pose.kind) kp.rotation.y = 0;
  // referee
  if (ref) {
    const rs = S.refState; let po = poses.idle(nowT / 1000); const dt = (nowT - (S.refT0 || 0));
    if (rs === 'whistle' && dt < 900) po = poses.whistle(); else if (rs === 'card' && dt < 2600) po = poses.card(); else if (rs === 'var' && dt < 6000) po = poses.varSign();
    setPose(ref, po); ref.userData.card.visible = rs === 'card' && dt < 2600;
    if (!S.intro) { ref.position.set(8.5, 0, 6.5); ref.rotation.y = Math.atan2(0 - 8.5, 11 - 6.5); }
  }
}
function introUpdate(nowT) {
  const it = S.intro; if (!it || !actors.length) return false;
  const tr = (nowT - it.t0) / 1000, t = tr - it.pre, count = [0, 0];
  if (t < 0) {                                                     // opening ceremony: empty stadium, camera orbits the trophy
    actors.forEach(a => { a.visible = false; }); ref.visible = false; ballMesh.visible = false; ballShadow.visible = false;
    const k = clamp(tr / Math.max(1, it.pre), 0, 1), ang = lerp(-0.95, 0.85, ease(k)), rad = lerp(21, 12.5, k);
    if (trophy) { trophy.visible = true; trophy.rotation.y = tr * 0.9; }
    camPos.set(Math.sin(ang) * rad, lerp(8.5, 3.4, ease(k)), 6.2 + Math.cos(ang) * rad); camLook.set(0, lerp(2.2, 2.6, k), 6.2);
    cam.fov = lerp(58, 46, k) * (Gfx.baseFov ? Gfx.baseFov / 52 : 1); cam.updateProjectionMatrix(); cam.position.copy(camPos); cam.lookAt(camLook); return true;
  }
  ref.visible = true; ballMesh.visible = true; ballShadow.visible = true; if (trophy) trophy.visible = false;
  const place = (obj, from, to, t0, t1, face) => {
    const k = clamp((t - t0) / (t1 - t0), 0, 1), x = lerp(from[0], to[0], ease(k)), z = lerp(from[1], to[1], ease(k));
    obj.position.set(x, 0, z);
    if (k < 1) { obj.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]); return true; } obj.rotation.y = face; return false;
  };
  const refMove = place(ref, [-22, 13], [0, 8.2], 0.4, 4.6, 0);
  actors.forEach((a, i) => {
    const sd = a.userData.info.side, k = count[sd]++;
    a.visible = true; a.userData.out.visible = true; a.userData.gk.visible = false;
    const sign = sd ? 1 : -1, moving = place(a, [-24.5 - k * 1.4 - sd * 1.4, 13.5], [sign * (1.5 + k * 1.15), 8.6], 0.8 + sd * 0.2 + k * 0.25, 5.0 + sd * 0.2 + k * 0.25, 0);
    const greet = !moving && k === 0 && t > 6.2 && t < 7.2;
    setPose(a.userData.out, moving ? poses.jog(t + i, 1) : greet ? { ...poses.idle(t), [sd ? 'aLx' : 'aRx']: -0.8, [sd ? 'aLz' : 'aRz']: 0.6, [sd ? 'eL' : 'eR']: 1.2 } : poses.idle(t + i));
  });
  setPose(ref, refMove ? poses.jog(t, 0.8) : poses.idle(t));
  ballMesh.position.set(0, C.BR, C.SPOT_Z); ballShadow.position.set(0, 0.01, C.SPOT_Z);
  let cp, cl, fov = 50;
  if (t < 3.2) { const k = ease(t / 3.2); cp = [lerp(-26, -6, k), lerp(14, 2.6, k), lerp(42, 24, k)]; cl = [lerp(0, -3, k), 1.4, lerp(8, 10, k)]; }
  else if (t < 7.0) { const k = (t - 3.2) / 3.8; cp = [lerp(-2.2, 1.2, k), 1.45, lerp(17.2, 15.2, k)]; cl = [0, 1.25, 8.6]; fov = 46; }
  else { const k = ease(clamp((t - 7.0) / 3, 0, 1)); cp = [0, lerp(1.6, 1.85, k), lerp(15, 17.4, k)]; cl = [0, lerp(1.2, 1.2, k), lerp(8, 0.5, k)]; fov = lerp(46, 42, k); }
  camPos.set(cp[0], cp[1], cp[2]); camLook.set(cl[0], cl[1], cl[2]); cam.fov = fov * (Gfx.baseFov ? Gfx.baseFov / 52 : 1); cam.updateProjectionMatrix(); cam.position.copy(camPos); cam.lookAt(camLook);
  return true;
}
/* ----------------------------------------------------------------------------- AUREX FIRST PERSON INTRO (engine)
 * Everything is a function of the SERVER clock (S.now) → same show for everybody, late joiners and reconnects land on the right second.
 * The local player's camera sits at the eyes of his own body; only his head angle is his (FP.lookStep). Bodies are scripted. */
let fpS = null;
function gait(dist, amp) {
  const ph = dist / FP.STRIDE * PI, s = Math.sin(ph), c = Math.cos(ph);
  return { hipY: 0.972 + Math.abs(c) * 0.026 * amp, tx: 0.03 + 0.06 * amp, ty: s * 0.07 * amp, lLx: s * 0.6 * amp, lRx: -s * 0.6 * amp, kLx: (0.1 + Math.max(0, s) * 0.85) * amp, kRx: (0.1 + Math.max(0, -s) * 0.85) * amp,
    aLx: -s * 0.55 * amp, aRx: s * 0.55 * amp, aLz: 0.09, aRz: 0.09, eL: 0.35 + 0.55 * amp, eR: 0.35 + 0.55 * amp };
}
function cerPose(st, t, holding) {
  const amp = clamp(st.speed / 2.4, 0.3, 1.25);
  switch (st.pose) {
    case 'walk': { const p = gait(st.dist, amp); if (holding) { p.aLx = -1.0; p.aRx = -1.0; p.aLz = 0.28; p.aRz = 0.28; p.eL = 1.25; p.eR = 1.25; } return p; }
    case 'idle': return { hipY: 0.98 + Math.sin(t * 1.8) * 0.004, tx: 0.03, aLz: 0.1, aRz: 0.1, aLx: Math.sin(t * 1.3) * 0.02, aRx: -Math.sin(t * 1.3) * 0.02 };
    case 'attention': return { hipY: 0.985 + Math.sin(t * 1.7) * 0.003, tx: -0.02, aLz: 0.09, aRz: 0.09, eL: 0.15, eR: 0.15 };
    case 'wave': return { hipY: 0.985, tx: -0.03, aLz: 0.09, aRz: 2.35 + Math.sin(t * 7) * 0.22, eR: 0.35 + (Math.sin(t * 7) + 1) * 0.18, eL: 0.15 };
    case 'ready': return poses.ready(t);
    case 'stand': return poses.stand(t);
    case 'hold': return { hipY: 0.98, aLx: -1.05, aRx: -1.05, aLz: 0.28, aRz: 0.28, eL: 1.25, eR: 1.25, tx: 0.02 };
    case 'place': return { hipY: 0.86, tx: 0.95, aLx: -1.5, aRx: -1.5, aLz: 0.3, aRz: 0.3, eL: 0.3, eR: 0.3, lLx: -0.35, lRx: 0.35, kLx: 0.5, kRx: 0.2 };
    case 'whistle': return { ...poses.whistle(), hipY: 0.98 };
    case 'toss': return { hipY: 0.98, aRx: -1.9, aRz: 0.25, eR: 0.5, hx: -0.2, aLx: -0.6, eL: 1.2, aLz: 0.2 };
    default: return poses.idle(t);
  }
}
/** o = { t0, dur, localUser, openers, teams:[{name,colors,crest(Image),members}], onEvent(e, catchup) } – t0 is a SERVER time. */
Gfx.fpStart = function (o) {
  if (!FP || !actors.length) return false; Gfx.fpEnd(0);
  const info = actors.map(a => a.userData.info), L = FP.layout(info.map(a => ({ side: a.side, userId: a.userId })), o.openers);
  const local = o.localUser == null ? -1 : info.findIndex(a => a.userId === o.localUser);
  fpS = { ...o, L, local, shift: 0, ts: 0, ev: 0, look: FP.lookNew(), inDx: 0, inDy: 0, auto: true, gz: info.map(() => ({ yaw: 0, pitch: 0 })), crowd: 0.25, first: true, lastDist: info.map(() => 0), steps: [], flame: 0 };
  if (local >= 0) actors[local].traverse(m => { if (m.userData && m.userData.isHead) m.visible = false; });
  ars.forEach(a => { a.visible = true; }); S.fp = fpS; S.intro = null; cam.near = local >= 0 ? 0.04 : 0.1; cam.updateProjectionMatrix();
  const ts0 = FP.tsOf(S.now() - o.t0, o.dur);                                                // catch-up for late joiners: states, not one-shot effects
  let lastCrowd = null; FP.EVENTS.forEach((e, i) => { if (e.t <= ts0) { fpS.ev = i + 1; if (e.ev === 'crowd') lastCrowd = e; else if (e.ev === 'ambience') o.onEvent && o.onEvent(e, true); } });
  if (lastCrowd && o.onEvent) o.onEvent(lastCrowd, true);
  return true;
};
Gfx.fpActive = () => !!fpS;
Gfx.fpState = () => fpS && { ts: fpS.ts, local: fpS.local >= 0, locked: fpS.ts >= 98, auto: fpS.auto, phase: FP.phaseAt(fpS.ts).id, step: fpS.steps, pos: fpS.me ? { x: fpS.me.st.x, z: fpS.me.st.z } : { x: -20, z: 25 } };
Gfx.fpInput = (dx, dy) => { if (fpS) { fpS.inDx += dx; fpS.inDy += dy; } };
Gfx.fpAuto = on => { if (fpS) fpS.auto = !!on; };
Gfx.fpSkip = () => { if (!fpS) return; const want = 88.5 / FP.REF * fpS.dur, cur = S.now() - fpS.t0 + fpS.shift; if (cur < want) fpS.shift += want - cur; fpS.ev = FP.EVENTS.findIndex(e => e.t > 88.5); if (fpS.ev < 0) fpS.ev = FP.EVENTS.length; };
Gfx.fpEnd = function (blendMs) {
  if (!fpS) return; const f = fpS; fpS = null; S.fp = null;
  if (f.local >= 0 && actors[f.local]) actors[f.local].traverse(m => { if (m.userData && m.userData.isHead) m.visible = true; });
  ars.forEach(a => { a.visible = false; }); coinMesh.visible = false; cam.near = 0.1;
  if (lights) { lights.hemi.intensity = lights.hemiI; sun.intensity = lights.sunI; lights.spots.forEach(s => { s.intensity = lights.spotI; }); }
  floodSprites.forEach(sp => { sp.material.opacity = 1; }); tunnelLight.intensity = 0; flashes.material.opacity = 0.25;
  screenKey = ''; screenDraw(screenTex.image.getContext('2d'), 1024, 256, { kind: 'idle' }); screenTex.needsUpdate = true;
  if (blendMs > 0) S.camBlend = { t0: performance.now(), dur: blendMs, pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov };
  cam.updateProjectionMatrix();
};
function fpScreen(f, ts) {
  const sp = FP.screenAt(ts), tm = f.teams || [], img = i => tm[i] && tm[i].crest, rdy = i => (img(i) && img(i).complete ? 1 : 0);
  const key = sp.kind + (sp.side != null ? sp.side : '') + (sp.big ? 'B' : '') + rdy(0) + rdy(1); if (key === screenKey) return; screenKey = key;
  const spec = sp.kind === 'team' ? { kind: 'team', team: tm[sp.side], tag: sp.side ? 'TEAM B' : 'TEAM A' } : sp.kind === 'vs' ? { kind: 'vs', a: tm[0], b: tm[1] } : sp;
  screenDraw(screenTex.image.getContext('2d'), 1024, 256, spec); screenTex.needsUpdate = true;
}
function fpUpdate(nowT, dt) {
  const f = fpS, L = f.L, ts = FP.tsOf(nowT - f.t0 + f.shift, f.dur), tSec = nowT / 1000; f.ts = ts;
  while (f.ev < FP.EVENTS.length && FP.EVENTS[f.ev].t <= ts) {                                 // one-shot events (sound, fireworks, roar)
    const e = FP.EVENTS[f.ev++]; if (e.ev === 'burst') fxBurst(e.team, f.teams && f.teams.map(t => t && t.colors)); if (e.ev === 'roar') S.cheer = nowT + (e.big ? 3500 : 2200); if (f.onEvent) f.onEvent(e, false);
  }
  // bodies
  const eye = [0, 1.7, 0]; f.steps.length = 0;
  actors.forEach((a, i) => {
    const st = FP.humanAt(L, i, ts), body = st.kit === 'gk' ? a.userData.gk : a.userData.out; a.visible = true; a.userData.out.visible = st.kit !== 'gk'; a.userData.gk.visible = st.kit === 'gk';
    a.position.set(st.x, 0, st.z); a.rotation.y = st.yaw;
    const g = f.gz[i]; eye[0] = st.x; eye[2] = st.z; const want = FP.lookAngles(eye, st.yaw, FP.gazeTarget(L, i, ts)), k = f.first ? 1 : 1 - Math.exp(-3 * dt);
    g.yaw += (want.yaw - g.yaw) * k; g.pitch += (want.pitch - g.pitch) * k;
    const p = cerPose(st, tSec + i, false); setPose(body, { ...p, hy: clamp(g.yaw, -1.1, 1.1), hx: -clamp(g.pitch, -0.7, 0.8) + (p.hx || 0) });
    const n = FP.stepsBetween(f.lastDist[i], st.dist); f.lastDist[i] = st.dist; if (n > 0 && !f.first) f.steps.push({ i, n, x: st.x, z: st.z, local: i === f.local });
    if (i === f.local) f.me = { st, p, g: want };
  });
  const rs = FP.refAt(L, ts), hold = ts > 33 && ts < 71.4; ref.visible = true; ref.position.set(rs.x, 0, rs.z); ref.rotation.y = rs.yaw; setPose(ref, cerPose(rs, tSec, hold && rs.pose === 'walk'));
  ars.forEach((a, k) => { const s = FP.arAt(L, k, ts); a.position.set(s.x, 0, s.z); a.rotation.y = s.yaw; setPose(a, cerPose(s, tSec + k, false)); });
  { const n = FP.stepsBetween(f.lastRef || 0, rs.dist); f.lastRef = rs.dist; if (n > 0 && !f.first) f.steps.push({ i: -1, n, x: rs.x, z: rs.z, local: false }); }
  const bl = FP.ballAt(L, ts);
  if (bl.held) ballMesh.position.set(rs.x + Math.sin(rs.yaw) * 0.34, 1.02, rs.z + Math.cos(rs.yaw) * 0.34); else ballMesh.position.set(bl.x, bl.y, bl.z);
  ballMesh.visible = true; ballShadow.visible = !bl.held; ballShadow.position.set(ballMesh.position.x, 0.012, ballMesh.position.z); ballShadow.scale.setScalar(1); ballShadow.material.opacity = 0.4;
  S.ball.x = bl.held ? 0 : bl.x; S.ball.y = C.BR; S.ball.z = bl.held ? C.SPOT_Z : bl.z;
  const cu = (ts - 75.4) / 1.8; if (cu > 0 && cu < 1) { coinMesh.visible = true; coinMesh.position.set(rs.x + Math.sin(rs.yaw) * 0.45, 1.45 + Math.sin(cu * PI) * 2.3, rs.z + Math.cos(rs.yaw) * 0.45); coinMesh.rotation.set(cu * 38, 0, 0.3); } else coinMesh.visible = false;
  ballMesh.rotation.y += 0;  // (ball keeps its last rotation)
  // light, screen, crowd, fire
  const sl = FP.stadiumLight(ts); lights.hemi.intensity = lights.hemiI * sl; sun.intensity = lights.sunI * sl; const fl = [0, 1, 2, 3].map(i => FP.floodLevel(i, ts));
  lights.spots.forEach((s, i) => { s.intensity = lights.spotI * fl[i]; }); floodSprites.forEach((sp, i) => { sp.material.opacity = fl[i]; });
  tunnelLight.intensity = ts < 44 ? 0.9 : ts < 54 ? 0.9 * (1 - (ts - 44) / 10) : 0;
  fpScreen(f, ts); f.crowd += (FP.crowdLevel(ts) - f.crowd) * (1 - Math.exp(-2 * dt)); flashes.material.opacity = (0.2 + 0.7 * f.crowd) * (Math.sin(nowT / 60) > 0.6 ? 1 : 0.2);
  const fl2 = FP.flameLevel(ts); if (fl2 > 0) fxFlames(fl2, dt); fxUpdate(dt);
  // camera
  if (f.local >= 0 && f.me) {
    const m = f.me, st = m.st, h = m.g, input = (f.inDx || f.inDy) ? { dx: f.inDx, dy: f.inDy } : null; f.inDx = f.inDy = 0;
    FP.lookStep(f.look, dt, input, h, ts >= 98, f.auto);
    const bob = ((m.p.hipY || 0.98) - 0.98) * 0.8, ph = st.dist / FP.STRIDE * PI, amp = clamp(st.speed / 2.4, 0, 1.2);
    cam.position.set(st.x + Math.sin(st.yaw) * 0.1, FP.EYE_H + bob + Math.sin(tSec * 1.6) * 0.003, st.z + Math.cos(st.yaw) * 0.1);
    cam.rotation.set(f.look.pitch + Math.cos(ph * 2) * 0.004 * amp, st.yaw + f.look.yaw + PI, Math.sin(ph) * 0.006 * amp, 'YXZ');
    const fov = cam.aspect < 1 ? 82 : 68; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    camPos.copy(cam.position);
  } else {
    const d = FP.directorCam(L, ts), k = f.first ? 1 : 0.1; camPos.lerp(tmpV.set(d.pos[0], d.pos[1], d.pos[2]), k); camLook.lerp(tmpV.set(d.look[0], d.look[1], d.look[2]), k);
    const fv = d.fov * (Gfx.baseFov ? Gfx.baseFov / 52 : 1); cam.fov += (fv - cam.fov) * (f.first ? 1 : 0.08); cam.updateProjectionMatrix(); cam.position.copy(camPos); cam.lookAt(camLook);
  }
  f.first = false; return true;
}
let lastT = performance.now(), spin = new THREE.Vector3();
Gfx.render = function () {
  if (!R) return; const nowP = performance.now(), dt = Math.min(0.05, (nowP - lastT) / 1000); lastT = nowP; const nowT = S.now();
  if (Gfx.Q) Gfx.Q.tick(nowP);
  boards.forEach(b => { b.offset.x = (nowP / 9000) % 1; });
  crowd.forEach((g, i) => { const c = S.cheer && nowT < S.cheer; const lv = fpS ? fpS.crowd : (c ? 1 : 0); g.position.y = Math.max(0, Math.sin(nowP / 1000 * (lv > 0.6 ? 9 : 2.1) + i * 1.7)) * (0.05 + 0.35 * lv); });
  if (!fpS) flashes.material.opacity = (S.cheer && nowT < S.cheer ? 0.9 : 0.25) * (Math.sin(nowP / 60) > 0.6 ? 1 : 0.2);
  updateNet(nowP);
  const intro = fpS ? fpUpdate(nowT, dt) : introUpdate(nowT);
  if (!intro) {
    placeActors(nowT, nowT);
    // ball
    let ballPos = null;
    if (S.replay) {
      const r = S.replay, tt = ((nowT - r.t0) / 1000) * r.speed; const b = r.s; let i = 0; while (i < b.length - 1 && b[i + 1][0] <= tt) i++; const a = b[i], c = b[i + 1];
      if (c) { const k = clamp((tt - a[0]) / (c[0] - a[0] || 1), 0, 1); ballPos = { x: lerp(a[1], c[1], k), y: lerp(a[2], c[2], k), z: lerp(a[3], c[3], k) }; } else ballPos = { x: a[1], y: a[2], z: a[3] };
      if (nowT > r.until) { S.replay = null; }
    } else if (S.strikeAt && nowT >= S.strikeAt) { const bp = ballFromBuffer((nowT - S.strikeAt) / 1000); if (bp) ballPos = bp; }
    if (ballPos) { const dx = ballPos.x - S.ball.x, dy = ballPos.y - S.ball.y, dz = ballPos.z - S.ball.z; const d = Math.hypot(dx, dy, dz); if (d > 1e-5) { const ax = new THREE.Vector3(dz, 0, -dx).normalize(); ballMesh.rotateOnWorldAxis(ax, d / C.BR); } S.ball.x = ballPos.x; S.ball.y = ballPos.y; S.ball.z = ballPos.z; }
    ballMesh.position.set(S.ball.x, S.ball.y, S.ball.z);
    ballShadow.position.set(S.ball.x, 0.012, S.ball.z); const hgt = clamp(S.ball.y / 3, 0, 1); ballShadow.scale.setScalar(1 - hgt * 0.5); ballShadow.material.opacity = 0.42 * (1 - hgt * 0.7);
    // trail
    if (S.strikeAt && nowT >= S.strikeAt && nowT < S.strikeAt + 1400) { trailPts.push([S.ball.x, S.ball.y, S.ball.z]); if (trailPts.length > 40) trailPts.shift(); } else if (trailPts.length) trailPts.shift();
    const ta = trail.geometry.attributes.position; for (let i = 0; i < 40; i++) { const p = trailPts[Math.min(i, trailPts.length - 1)] || [0, -9, 0]; ta.setXYZ(i, p[0], p[1], p[2]); } ta.needsUpdate = true; trail.geometry.setDrawRange(0, Math.max(0, trailPts.length)); trail.visible = trailPts.length > 1;
    // reticle
    reticle.visible = !!S.aim.show; if (S.aim.show) { reticle.position.set(S.aim.ax * C.HALF_W, Math.max(0.1, S.aim.ay * C.BAR_H), 0.08); reticle.scale.setScalar(1 + S.aim.power * 1.2 + Math.sin(nowP / 160) * 0.04); reticle.children[0].material.color.setHSL(0.33 - S.aim.power * 0.33, 1, 0.6); }
    // camera
    let mode = S.mode; if (S.replay) mode = S.replay.cam || 'goalcam';
    if (S.rcam) mode = S.rcam;
    if (mode === 'menu') mode = 'default';
    const tg = camTarget(mode, nowP / 1000); camPos.lerp(tmpV.set(tg[0][0], tg[0][1], tg[0][2]), S.camSnap ? 1 : 0.075); const wanted = tmpV.set(tg[1][0], tg[1][1], tg[1][2]); camLook.lerp(wanted, S.camSnap ? 1 : 0.12); S.camSnap = false;
    const fov = tg[2] * (Gfx.baseFov ? Gfx.baseFov / 52 : 1); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * 0.08; cam.updateProjectionMatrix(); }
    cam.position.copy(camPos); if (shake > 0.001) { cam.position.x += (Math.random() - .5) * shake; cam.position.y += (Math.random() - .5) * shake; shake *= 0.9; } cam.lookAt(camLook);
    if (S.camBlend) {                                    // smooth cinematic hand-over from the ceremony camera to the match camera (the match camera itself is untouched; k = 1 is exactly it)
      const b = S.camBlend, k = clamp((nowP - b.t0) / b.dur, 0, 1), e = ease(k); if (k >= 1) S.camBlend = null;
      else { const np = cam.position.clone(), nq = cam.quaternion.clone(), nf = cam.fov; cam.position.lerpVectors(b.pos, np, e); cam.quaternion.copy(b.quat).slerp(nq, e); cam.fov = lerp(b.fov, nf, e); cam.updateProjectionMatrix(); S.camKeepFov = nf; }
    }
  }
  R.render(scene, cam);
};
Gfx.S = S;
window.PenGfx = Gfx;
})();
