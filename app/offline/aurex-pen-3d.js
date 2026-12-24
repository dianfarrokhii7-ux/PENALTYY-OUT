/* AUREX PENALTY CUP – 3D scene (three.js r128). Pure presentation: the server decides every result.
 * World: goal line = plane z = 0, goal opens to +z, penalty mark at z = 11, y up (same numbers as aurex/pen-physics.js). */
(function () {
'use strict';
const P = window.AurexPenPhysics, C = P.C, PI = Math.PI, FP = window.AurexFpIntro || null, PPL = window.PenPeople;      // FP = AUREX FIRST PERSON INTRO choreography (pure, shared with the tests)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const rnd = (() => { let s = 1234567; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();   // fixed seed: the stadium looks the same every time
const Gfx = {};
/* quality tier: 0 phones · 1 mid · 2 desktop (override with ?gfx=low|mid|high). Drives shadow-map size, grass resolution, 3D grass blades, material class. */
const TIER = (() => { const m = /[?&]gfx=(low|mid|high)/.exec(location.search); if (m) return { low: 0, mid: 1, high: 2 }[m[1]]; const coarse = matchMedia('(pointer:coarse)').matches; return coarse ? ((devicePixelRatio || 1) >= 2.5 ? 0 : 1) : 2; })();
let bladeU = null, bladeMesh = null, blobs = [], recorder = null;
let R, scene, cam, canvas, ballMesh, ballShadow, reticle, trail, trailPts = [], sun, clock0 = performance.now();
let actors = [], ref = null, ars = [], crowd = [], netBack, netBase, netHits = [], boards = [], flashes, floodSprites = [], shake = 0;
let lights = null, screenTex = null, screenKey = '', tunnelLight = null, fxPts = null, coinMesh = null;      // ceremony: light rig, giant screen, tunnel light, particles, referee's coin
const S = { mode: 'menu', role: 'shooter', shooter: 0, keeper: 1, aim: { ax: 0, ay: 0.4, curve: 0, show: false, power: 0 }, keeperTarget: { x: 0, kz: 0 }, keeperPos: { x: 0, kz: 0 }, dive: null, run: null,
  ball: { x: 0, y: C.BR, z: C.SPOT_Z, vx: 0, vy: 0, vz: 0, hidden: false }, ballBuf: [], strikeAt: 0, now: () => Date.now(), pose: [{}, {}], intro: null, replay: null, camT: 0, celebrate: null, refState: 'idle', cardShow: 0, cardColor: 0xffd23f, camBlend: null, lastShot: null };

/** The scene was authored with plain sRGB hex colours; the renderer now works in linear light and encodes sRGB on output, so every legacy colour is converted once. */
const toLin = c => (c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function linearize(root) {
  root.traverse(o => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    mats.forEach(m => { if (!m || m.userData.lin) return; m.userData.lin = true; if (m.color) m.color.convertSRGBToLinear(); if (m.emissive) m.emissive.convertSRGBToLinear(); });
    const g = o.geometry; if (g && g.attributes && g.attributes.color && !g.userData.lin) { g.userData.lin = true; const a = g.attributes.color.array; for (let i = 0; i < a.length; i++) a[i] = toLin(a[i]); g.attributes.color.needsUpdate = true; }
    if (o.isLight && !o.userData.lin) { o.userData.lin = true; o.color.convertSRGBToLinear(); if (o.groundColor) o.groundColor.convertSRGBToLinear(); }
  });
  if (root.isScene && root.fog && !root.fog.userData.lin) { root.fog.userData.lin = true; root.fog.color.convertSRGBToLinear(); }
}
/* ----------------------------------------------------------------------------- textures */
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = Gfx.aniso || 4; t.encoding = THREE.sRGBEncoding; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t;
}
function pitchTexture() {
  const W = TIER >= 2 ? 4096 : 2048, H = W, mx = 68, mz = 66, sx = W / mx, sz = H / mz, X = m => (m + 34) * sx, Z = m => (m + 6) * sz;
  return canvasTex(W, H, (g) => {
    // mowing stripes: every second band is mown the other way, so it reflects the floodlights lighter/darker
    const NB = 14, bh = H / NB;
    for (let i = 0; i < NB; i++) {
      const y0 = i * bh, base = i % 2 ? '#276f2e' : '#43a349'; g.fillStyle = base; g.fillRect(0, y0, W, bh + 1);
      const gr = g.createLinearGradient(0, y0, 0, y0 + bh); gr.addColorStop(0, i % 2 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,220,.06)'); gr.addColorStop(.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.06)'); g.fillStyle = gr; g.fillRect(0, y0, W, bh + 1);
    }
    // large soft patches (fertiliser, shade, wear) so the grass is never one flat colour
    for (let i = 0; i < 260; i++) { const x = rnd() * W, y = rnd() * H, r = (2 + rnd() * 9) * sx, gr = g.createRadialGradient(x, y, 0, x, y, r), c = rnd() < 0.5 ? '90,170,70' : '20,70,30'; gr.addColorStop(0, `rgba(${c},${0.05 + rnd() * 0.07})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    // blades: millions of tiny strokes in several greens, bent the way each band was mown
    const NBL = Math.round(W * H / (TIER >= 2 ? 26 : 34)); g.lineWidth = Math.max(1, W / 2600);
    [['rgba(18,62,22,.16)', 0.35], ['rgba(135,205,95,.11)', 0.35], ['rgba(70,140,50,.13)', 0.2], ['rgba(190,210,110,.07)', 0.1]].forEach(([c, share]) => {
      g.strokeStyle = c; const n = Math.round(NBL * share);
      for (let j = 0; j < n; j += 6000) {           // batched: one stroke() per few thousand blades keeps start-up fast
        g.beginPath();
        for (let i = j; i < Math.min(n, j + 6000); i++) { const x = rnd() * W, y = rnd() * H, dir = Math.floor(y / bh) % 2 ? -1 : 1, len = (4 + rnd() * 7) * (W / 2048); g.moveTo(x, y); g.lineTo(x + dir * (rnd() - 0.2) * len * 0.6, y - len); }
        g.stroke();
      }
    });
    // worn ground around the penalty mark and the goalmouth
    for (const [cx, cz, r, a] of [[0, 11, 1.5, .46], [0, 11, 3.0, .16], [0, 1.2, 4.8, .26], [0, 4.2, 5, .12], [0, 0.3, 3.2, .3]]) { const gr = g.createRadialGradient(X(cx), Z(cz), 0, X(cx), Z(cz), r * sx); gr.addColorStop(0, `rgba(112,96,54,${a})`); gr.addColorStop(.6, `rgba(100,92,52,${a * 0.5})`); gr.addColorStop(1, 'rgba(104,92,52,0)'); g.fillStyle = gr; g.fillRect(X(cx) - r * sx, Z(cz) - r * sz, r * 2 * sx, r * 2 * sz); }
    for (let i = 0; i < 900; i++) { const a = rnd() * 7, r = Math.sqrt(rnd()) * 1.5 * sx; g.fillStyle = `rgba(92,70,40,${0.08 + rnd() * 0.1})`; g.fillRect(X(0) + Math.cos(a) * r, Z(11) + Math.sin(a) * r, 1 + rnd() * 2, 1 + rnd() * 2); }
    // markings: chalk lines, slightly soft at the edge and pressed into the turf
    const L = (w, alpha) => { g.strokeStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = w * sx; g.lineCap = 'butt'; };
    const line = (x1, z1, x2, z2) => { g.beginPath(); g.moveTo(X(x1), Z(z1)); g.lineTo(X(x2), Z(z2)); g.stroke(); };
    const marks = () => {
      line(-34, 0, 34, 0); line(-34, 0, -34, 60); line(34, 0, 34, 60);
      line(-20.16, 0, -20.16, 16.5); line(20.16, 0, 20.16, 16.5); line(-20.16, 16.5, 20.16, 16.5);
      line(-9.16, 0, -9.16, 5.5); line(9.16, 0, 9.16, 5.5); line(-9.16, 5.5, 9.16, 5.5);
      g.beginPath(); const a0 = Math.acos((16.5 - 11) / 9.15); g.arc(X(0), Z(11), 9.15 * sx, a0, PI - a0); g.stroke();
      g.beginPath(); g.arc(X(-34), Z(0), 1 * sx, 0, PI / 2); g.stroke(); g.beginPath(); g.arc(X(34), Z(0), 1 * sx, PI / 2, PI); g.stroke();
    };
    L(0.17, 0.18); marks(); L(0.12, 0.94); marks();
    g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.arc(X(0), Z(11), 0.115 * sx, 0, 7); g.fill();
    // chalk breaks up over the blades
    for (let i = 0; i < Math.round(W * H / 900); i++) { const x = rnd() * W, y = rnd() * H; g.fillStyle = `rgba(40,110,45,${0.05 + rnd() * 0.12})`; g.fillRect(x, y, 1, 1 + rnd() * 2); }
  });
}
/** Tileable grass micro-detail (greyscale, multiplied into the pitch colour in the shader at three scales). */
function detailTexture() {
  const W = 512, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, W, W); g.lineCap = 'round';
  for (let i = 0; i < 16000; i++) {
    const x = rnd() * W, y = rnd() * W, l = 5 + rnd() * 12, a = (rnd() - 0.5) * 1.0, v = rnd() < 0.5 ? 40 + rnd() * 50 : 170 + rnd() * 60; g.strokeStyle = `rgba(${v},${v},${v},.5)`; g.lineWidth = 1 + rnd() * 1.4;
    for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) { if ((ox && (x + ox < -20 || x + ox > W + 20)) || (oy && (y + oy < -20 || y + oy > W + 20))) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.sin(a) * l, y + oy - Math.cos(a) * l); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Gfx.aniso || 4; return t;
}
/** Pitch material: the big painted texture plus the micro detail and a little per-pixel normal noise, in world space, fading with distance. */
function grassMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.92, metalness: 0 }), det = detailTexture(); m.userData.lin = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: det };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; varying vec3 vWP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      float gFade = 1.0 - smoothstep(12.0, 60.0, length(vViewPosition));
      vec3 gD = vec3(texture2D(uDetail, vWP.xz * 2.1).r, texture2D(uDetail, vWP.xz * 0.43 + 0.31).r, texture2D(uDetail, vWP.xz * 8.5).r);
      float gV = (gD.x - 0.5) * 0.32 + (gD.y - 0.5) * 0.3 + (gD.z - 0.5) * 0.2 * gFade;
      diffuseColor.rgb *= 1.0 + gV * (0.3 + 0.7 * gFade);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + (gD - 0.5) * vec3(0.5, 0.0, 0.5) * 0.55 * gFade);`);
  };
  return m;
}
/** Real 3D grass blades around the penalty spot / goalmouth (instanced, swaying in the wind). Only on high tier. */
function buildBlades(N) {
  const w = 0.0042, pos = new Float32Array([-w, 0, 0, w, 0, 0, -w * 0.72, 0.5, 0, w * 0.72, 0.5, 0, 0, 1, 0]), col = new Float32Array([.55, .55, .55, .55, .55, .55, .85, .85, .85, .85, .85, .85, 1.15, 1.15, 1.15]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }); m.userData.lin = true; bladeU = { uTime: { value: 0 } };
  m.onBeforeCompile = (sh) => { sh.uniforms.uTime = bladeU.uTime; sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + normal * 0.25);'); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
    float ph = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7; float sw = sin(uTime * 1.7 + ph) * 0.5 + sin(uTime * 2.9 + ph * 1.7) * 0.25; transformed.x += sw * position.y * position.y * 0.45; transformed.z += sw * 0.4 * position.y * position.y * 0.3;`); };
  const mesh = new THREE.InstancedMesh(g, m, N), d = new THREE.Object3D(), c = new THREE.Color(), tones = [new THREE.Color('#43a349'), new THREE.Color('#276f2e')]; let n = 0, tries = 0;
  while (n < N && tries++ < N * 12) {
    const x = (rnd() * 2 - 1) * 15, z = -2 + rnd() * 26, dx = x, dz = z - 11, dens = Math.exp(-(dx * dx) / (2 * 6.5 * 6.5) - (dz * dz) / (2 * 7.5 * 7.5)); if (rnd() > dens) continue;
    if (Math.abs(dx) < 0.42 && Math.abs(dz) < 0.42) continue; if (Math.abs(x) < 4.2 && z < 1.4 && rnd() < 0.7) continue; if (Math.abs(x) < 2 && z < 3.2 && rnd() < 0.3) continue;
    const h = (0.02 + rnd() * 0.032) * (Math.hypot(dx, dz) < 1.6 ? 0.7 : 1);
    d.position.set(x, 0, z); d.rotation.set((rnd() - 0.5) * 0.35, rnd() * PI * 2, 0); d.scale.set(0.9 + rnd() * 0.5, h, 1); d.updateMatrix(); mesh.setMatrixAt(n, d.matrix);
    const band = Math.floor((z + 6) / (66 / 14)); c.copy(tones[band % 2 ? 1 : 0]).multiplyScalar(0.85 + rnd() * 0.3); c.r *= 0.92 + rnd() * 0.16; mesh.setColorAt(n, c.convertSRGBToLinear()); n++;
  }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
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
let standMat = null, adOrig = null, fans = [];
function applyStadium(s, kit) {
  s = s || {}; standMat.color.set(s.seat || 0x2b3142);
  const bt = boards[0], c = bt.image, g = c.getContext('2d');
  if (!adOrig) { adOrig = document.createElement('canvas'); adOrig.width = c.width; adOrig.height = c.height; adOrig.getContext('2d').drawImage(c, 0, 0); }
  g.drawImage(adOrig, 0, 0); bt.needsUpdate = true;
  if (s.ad) { const im = new Image(); im.onload = () => { for (let x = 0; x < c.width; x += 512) g.drawImage(im, x, 0, 512, c.height); bt.needsUpdate = true; }; im.src = s.ad; }
  fans.forEach(f => scene.remove(f)); fans = []; if (!s.flag && !s.flagImg) return;
  const [a, b] = kit || ['#1e3fae', '#f5c84a'];
  const tex = canvasTex(128, 80, (x, w, h) => { x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b;
    if (s.flag === 'stripes') for (let i = 0; i < w; i += 32) x.fillRect(i, 0, 16, h); else if (s.flag === 'halves') x.fillRect(w / 2, 0, w / 2, h); else { x.font = '60px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('★', w / 2, h / 2); } });
  if (s.flagImg) { const im = new Image(); im.onload = () => { tex.image.getContext('2d').drawImage(im, 0, 0, 128, 80); tex.needsUpdate = true; }; im.src = s.flagImg; }
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }), geo = new THREE.PlaneGeometry(2.6, 1.6);
  for (let i = -5; i <= 5; i++) { const m = new THREE.Mesh(geo, mat); m.position.set(i * 3.6, 3.4 + (i & 1) * 2.2, -9.2 - (i & 1) * 3.2); m.rotation.z = (i % 3) * 0.08; scene.add(m); fans.push(m); }
}
function buildStadium() {
  scene.background = skyTexture(); scene.fog = new THREE.Fog(0x0b1636, 60, 190); scene.fog.userData = {};
  const hemi = new THREE.HemisphereLight(0xb8ccff, 0x2a4a2c, 0.5); scene.add(hemi); lights = { hemi, spots: [], hemiI: 0.5, sunI: 1.35, spotI: 1.0 };
  sun = new THREE.DirectionalLight(0xfff0dc, 1.35); sun.position.set(-22, 30, 14); sun.target.position.set(0, 0, 8);       // key light from the side: long readable shadows on the turf
  sun.castShadow = true; const SM = TIER >= 2 ? 4096 : TIER === 1 ? 2048 : 1536; sun.shadow.mapSize.set(SM, SM); const sc = sun.shadow.camera; sc.left = -15; sc.right = 15; sc.top = 17; sc.bottom = -11; sc.near = 8; sc.far = 80; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x7fa0ff, 0.3); fill.position.set(20, 18, -10); scene.add(fill);
  const front = new THREE.DirectionalLight(0xfff6ea, 0.42); front.position.set(6, 9, 40); front.target.position.set(0, 1, 5); scene.add(front, front.target);   // soft camera-side light: faces stay readable

  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(68, 66), grassMaterial());
  pitch.rotation.x = -PI / 2; pitch.position.set(0, 0, 27); pitch.receiveShadow = true; scene.add(pitch);   // x -34..34, z -6..60
  if (TIER >= 2) { bladeMesh = buildBlades(48000); scene.add(bladeMesh); }
  const run = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ color: 0x1f5a2c, roughness: 1 })); run.rotation.x = -PI / 2; run.position.set(0, -0.02, 20); run.receiveShadow = true; scene.add(run);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(92, 98), new THREE.MeshStandardMaterial({ color: 0x24703a, roughness: 1 })); track.rotation.x = -PI / 2; track.position.set(0, -0.01, 25); scene.add(track);

  // LED advertising boards (scrolling)
  const bt = boardTexture(); const bm = new THREE.MeshBasicMaterial({ map: bt }); boards.push(bt);
  const mkBoard = (w, x, y, z, ry) => { bt.repeat.set(Math.max(1, Math.round(w / 12)), 1); const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.12), bm); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  mkBoard(76, 0, 0.45, -6.2, 0); mkBoard(27.4, -37.5, 0.45, 9.7, PI / 2); mkBoard(27.4, -37.5, 0.45, 42.3, PI / 2); mkBoard(60, 37.5, 0.45, 26, -PI / 2);      // the left board is split: the players' tunnel opens between the two halves
  // stands
  const concrete = standMat = new THREE.MeshStandardMaterial({ color: 0x2b3142, roughness: 0.9 });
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
    pts.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.rotation.set(0, 0, 0); dm.updateMatrix(); bodies.setMatrixAt(i, dm.matrix); dm.position.y += 0.55; dm.updateMatrix(); heads.setMatrixAt(i, dm.matrix); bodies.setColorAt(i, new THREE.Color(pal[Math.floor(rnd() * pal.length)]).convertSRGBToLinear()); heads.setColorAt(i, new THREE.Color(skin[Math.floor(rnd() * skin.length)]).convertSRGBToLinear()); });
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
    if (i < 2) { const s = new THREE.SpotLight(0xfff0d8, 1.0, 140, 0.55, 0.6, 1.2); s.position.set(x, 35, z); s.target.position.set(0, 0, 8); if (TIER >= 2 && i === 1) { s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.camera.near = 25; s.shadow.camera.far = 110; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.03; } scene.add(s, s.target); lights.spots.push(s); }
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
Gfx.netImpact = function (x, y, speed) { if (S.rec && !S.replay) S.rec.events.push({ t: (S.now() - S.rec.t0) / 1000, x, y, speed }); netHits.push({ x, y, a: clamp(speed / 25, 0.25, 1) * 0.55, t0: performance.now() }); if (netHits.length > 4) netHits.shift(); };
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
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
/* The footballers (sculpted bodies, painted faces, kits, natural IK gait + kick) live in aurex-pen-people.js. */
const makePerson = o => PPL.make(o), setPose = PPL.setPose, poses = PPL.poses, applyKick = PPL.setPose, mixv = (a, b, t) => a + (b - a) * t, c01 = t => clamp(t, 0, 1);

/* ----------------------------------------------------------------------------- actors */
/** list = [{ username, team, side }] – every human taking part (1 or 2 per team). Two bodies per person: outfield kit and goalkeeper kit. */
/** Screen point just above actor i's head, or null when he is not on view. */
Gfx.headPoint = function (i) {
  const g = actors[i]; if (!g || !g.visible || !cam) return null;
  const body = g.userData.out.visible ? g.userData.out : g.userData.gk.visible ? g.userData.gk : null; if (!body) return null;
  const v = body.getWorldPosition(new THREE.Vector3()); v.y += 2.15; v.project(cam);
  return v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 ? { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight } : null;
};
Gfx.setActors = function (list) {
  const home = list.find(i => i.side === 0 && i.look && i.look.stad); applyStadium(home && home.look.stad, home && home.look.c1 && [home.look.c1, home.look.c2]);
  actors.forEach(a => scene.remove(a)); if (ref) scene.remove(ref); actors = [];
  const kits = list.map(i => { const k = kitFor(i.team), own = i.look, l = own && i.side === 1 && own.away ? { ...own.away, kit: '1' } : own; return l && l.kit ? { ...k, shirt: l.shirt || 'plain', c: [l.c1 || '#d5122f', l.c2 || '#ffffff'], trim: l.c2 || '#ffffff', shorts: parseInt((l.shorts || '#15171d').slice(1), 16), socks: parseInt((l.socks || '#d5122f').slice(1), 16) } : k; });
  list.forEach((info, i) => {
    const lk = info.look || {}, nm = lk.name || info.username, kit = kits[i], oi = list.findIndex(x => x.side !== info.side), other = kits[oi < 0 ? i : oi];
    const prim = hex(other.c[0]);
    const kc = KEEPER_COLORS.map(hex).find(c => Math.abs(lum(c) - lum(prim)) > 60 && Math.abs(lum(c) - lum(hex(kit.c[0]))) > 40) || hex(KEEPER_COLORS[0]);
    const out = makePerson({ look: lk, name: nm, num: +lk.num || 10 - (i % 2) * 1, kit, crest: info.crest, numColor: lum(hex(kit.c[0])) > 150 ? '#10204a' : '#ffffff' });
    const gk = makePerson({ look: { ...lk, sleeve: '' }, name: nm, num: +lk.num || 1, kit: { ...kit, shirt: 'plain', trim: '#222222', shorts: 0x15171d, socks: kc, c: [`#${kc.toString(16).padStart(6, '0')}`, '#222222'] }, keeper: true, keeperShirt: kc, glove: 0xf3f5f8, numColor: '#101010', boot: 0xeeeeee });
    const g = new THREE.Group(); g.add(out, gk); g.userData = { out, gk, info }; g.visible = false; scene.add(g); actors.push(g);
  });
  ref = makePerson({ name: 'REF', num: 0, kit: { shirt: 'plain', c: ['#141414', '#f5d000'], shorts: 0x141414, socks: 0x141414 }, numColor: '#f5d000', boot: 0x222222 });
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.006), new THREE.MeshBasicMaterial({ color: 0xffd23f })); card.visible = false; card.position.set(0, -0.36, 0.03); ref.userData.aR.el.add(card); ref.userData.card = card;
  ref.position.set(8.5, 0, 6.5); ref.rotation.y = -PI * 0.62; scene.add(ref);
  blobs.forEach(b => scene.remove(b)); blobs = list.map(() => PPL.blob(1.0)); blobs.push(PPL.blob(0.95)); blobs.forEach(b => { b.visible = false; scene.add(b); });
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
  R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.9; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  Gfx.aniso = Math.min(8, R.capabilities.getMaxAnisotropy ? R.capabilities.getMaxAnisotropy() : 4);
  PPL.setTier(TIER, Gfx.aniso);
  const onFloor = () => { if (bladeMesh) bladeMesh.visible = false; sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } };       // last resort on a very slow device
  Gfx.Q = window.POF && POF.Quality ? POF.Quality(R, Math.min(devicePixelRatio || 1, 2), 1, onFloor) : null; if (!Gfx.Q) R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(52, 1, 0.1, 400); Gfx.cam = cam;
  buildStadium(); buildGoal(); buildFx();
  ballMesh = window.POF && POF.classicBall ? POF.classicBall(THREE, C.BR) : new THREE.Mesh(new THREE.SphereGeometry(C.BR, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff })); ballMesh.castShadow = true; ballMesh.position.set(0, C.BR, C.SPOT_Z); scene.add(ballMesh);
  { const bm = ballMesh.material; if (bm && bm.shininess != null) { bm.shininess = 70; bm.specular.set(0x666666); } }
  ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false })); ballShadow.rotation.x = -PI / 2; ballShadow.position.y = 0.01; scene.add(ballShadow);
  const rg = new THREE.RingGeometry(0.2, 0.26, 40); reticle = new THREE.Group();
  reticle.add(new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false })));
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false })); reticle.add(cross, cross.clone()); reticle.children[2].rotation.z = PI / 2;
  reticle.renderOrder = 10; reticle.children.forEach(c => { c.renderOrder = 10; }); reticle.visible = false; scene.add(reticle);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3)); trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.45 })); trail.frustumCulled = false; scene.add(trail);
  linearize(scene);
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
Gfx.startRun = (runAt, strikeAt) => { S.run = { runAt, strikeAt, pf: null, fs: 0, fr: 0 }; if (S.rec) { S.rec.runAt = runAt; S.rec.strikeAt = strikeAt; } };
Gfx.feint = (progress, strikeAt) => { if (S.rec && S.run) S.rec.strikeAt = strikeAt; if (S.run) { S.run.pf = progress; S.run.fs = S.now(); S.run.fr = S.now() + 240; S.run.strikeAt = strikeAt; } };
Gfx.setDive = (dir, hi, tdLocal) => { S.dive = { dir, hi, td: tdLocal }; };
Gfx.clearTurn = () => { if (S.replay) Gfx.stopReplay(true); if (S.rec && S.rec.strikeAt && S.rec.frames.length > 20) { S.rec.ballBuf = S.ballBuf.slice(); S.lastRec = S.rec; } recStart(); S.dive = null; S.run = null; S.ballBuf = []; S.ball = { x: 0, y: C.BR, z: C.SPOT_Z }; S.strikeAt = 0; trailPts = []; S.celebrate = null; S.lastShot = null; S.replay = null; ballMesh.visible = true; };
Gfx.setStrike = t => { S.strikeAt = t; if (S.rec && !S.rec.strikeAt) S.rec.strikeAt = t; };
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
function trophyShow(on) { if (on && !trophy) { try { trophy = makeTrophy(); linearize(trophy); scene.add(trophy); } catch (_) { trophy = null; } } if (trophy) trophy.visible = !!on; }
/* ----------------------------------------------------------------------------- REPLAY
 * The scene is recorded every ~16 ms (both players' full skeleton pose, the ball, net hits). A replay plays that recording back in variable
 * slow motion with a broadcast director: run-up chase cam → boot-and-ball side cam at contact → goal-line tracking cam → net cam (goals) → reaction cam. */
function recStart() { S.rec = { t0: S.now(), frames: [], events: [], lastT: -1e9, runAt: 0, strikeAt: 0 }; }
function recFrame(nowT) {
  const r = S.rec; if (!r || S.replay || nowT - r.lastT < 14) return; r.lastT = nowT;
  if (r.frames.length > 1500) r.frames.splice(0, 200);
  const sh = actors[S.shooter], kp = actors[S.keeper]; if (!sh || !kp) return; const bq = ballMesh.quaternion, g = kp.userData.gk, o = sh.userData.out;
  r.frames.push({ t: (nowT - r.t0) / 1000, sx: sh.position.x, sz: sh.position.z, sry: sh.rotation.y, sp: Float32Array.from(o.userData.pose), kx: kp.position.x, ky: kp.position.y, kz: kp.position.z, krz: kp.rotation.z, kgy: g.position.y, kp: Float32Array.from(g.userData.pose), bx: ballMesh.position.x, by: ballMesh.position.y, bz: ballMesh.position.z, bq: [bq.x, bq.y, bq.z, bq.w], sI: S.shooter, kI: S.keeper });
}
let rplEl = null, rplTube = null;
function rplDom() {
  if (rplEl) return rplEl; const d = document.createElement('div'); d.className = 'rpl'; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = '<i class="rb t"></i><i class="rb b"></i><i class="rv"></i><div class="rt"><b>REPLAY</b><span class="rs"></span></div><div class="rp"><u></u></div><i class="rw"></i>'; document.body.appendChild(d); return (rplEl = d);
}
function rplWipe() { const w = rplDom().querySelector('.rw'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); }
const lerpAng = (a, b, k) => { let d = ((b - a + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI; return a + d * k; };
const _pa = new Float32Array(32), _pb = new Float32Array(32), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
function frameAt(F, t) { let i = 0, lo = 0, hi = F.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (F[m].t <= t) lo = m; else hi = m - 1; } i = lo; const a = F[i], b = F[Math.min(F.length - 1, i + 1)], k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0; return { a, b, k, i }; }
const cr = (p0, p1, p2, p3, t) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
function replayRate(r, t) {
  if (r.base >= 0.9) return 1;
  const m = r.base / 0.3, pts = r.profile; let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
  const a = pts[i], b = pts[i + 1], k = clamp((t - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1); return lerp(a[1], b[1], k) * m;
}
Gfx.startReplay = (samples, speed, camMode) => {
  const base = speed || 0.3; let rec = S.rec && S.rec.strikeAt && S.rec.runAt && S.rec.frames.length > 12 ? S.rec : S.lastRec;
  const ok = rec && rec.runAt && rec.strikeAt && rec.frames.length > 12 && rec.frames[0].t <= (rec.runAt - rec.t0) / 1000 - 0.1 && rec.frames[rec.frames.length - 1].t > (rec.strikeAt - rec.t0) / 1000 + 0.3;
  if (!ok) {                                                              // joined too late to have the whole kick: ball-only fallback
    if (!samples || samples.length < 3) return; S.replay = { s: samples, t0: S.now(), speed: base, cam: camMode || 'goalcam', until: S.now() + (samples[samples.length - 1][0] / base) * 1000 + 500 }; return;
  }
  const t0 = rec.t0, ts = (rec.strikeAt - t0) / 1000, tr = (rec.runAt - t0) / 1000, F = rec.frames, bb = (rec === S.rec ? S.ballBuf : rec.ballBuf || []).filter(Boolean);
  const tb = bb.length ? ts + bb[bb.length - 1][0] : ts + 1.2, lastB = bb.length ? bb[bb.length - 1] : null;
  const goal = !!lastB && lastB[3] < -0.05 && Math.abs(lastB[1]) < C.HALF_W + 0.15 && lastB[2] < C.BAR_H + 0.15;
  const tStart = Math.max(F[0].t, tr - 0.55), hitI = bb.findIndex((p, i) => i > 0 && (p[3] <= 0 || p[3] > bb[i - 1][3] + 0.02)), te = hitI > 0 ? ts + bb[hitI][0] : tb, tEnd = Math.min(F[F.length - 1].t, te + 1.4);
  const prof = [[tStart, 1], [ts - 0.3, 0.6], [ts - 0.1, 0.22], [ts + 0.1, 0.22], [ts + 0.3, 0.45], [te - 0.15, 0.35], [te + 0.25, 0.35], [te + 0.6, 0.8], [tEnd, 0.9]];
  for (let i = 1; i < prof.length; i++) prof[i][0] = Math.max(prof[i][0], prof[i - 1][0] + 0.002);
  const cutFoot = ts - 0.4, cutFlight = ts + 0.24, cutNet = Math.max(cutFlight + 0.1, te - 0.12), cutReact = te + (goal ? 0.75 : 0.9);
  const pts = []; F.forEach(f => { if (f.t >= ts - 0.02 && f.t <= te + 0.05) pts.push(new THREE.Vector3(f.bx, f.by, f.bz)); });
  if (rplTube) { scene.remove(rplTube); rplTube.geometry.dispose(); rplTube = null; }
  if (pts.length > 6) { const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(140, pts.length * 3), 0.016, 6, false); rplTube = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf5c84a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); rplTube.material.userData.lin = true; rplTube.geometry.setDrawRange(0, 0); rplTube.frustumCulled = false; scene.add(rplTube); }
  netHits.length = 0; netBack.geometry.attributes.position.needsUpdate = true;
  S.replay = { rec, t: tStart, tStart, tEnd, ts, tb: te, goal, base, profile: prof, cuts: [cutFoot, cutFlight, cutNet, cutReact], shot: '', shotT0: tStart, evI: 0, lastNow: S.now(), cam: camMode || null, pts, sI: F[0].sI, kI: F[0].kI };
  const d = rplDom(); d.classList.add('on'); rplWipe();
};
Gfx.stopReplay = (silent) => {
  const r = S.replay; S.replay = null;
  if (rplTube) { scene.remove(rplTube); rplTube.geometry.dispose(); rplTube = null; }
  if (rplEl) rplEl.classList.remove('on');
  if (r && r.rec && !silent) S.camBlend = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov, t0: performance.now(), dur: 900 };
  if (r && r.rec) { S.ballFreeze = null; ballMesh.visible = true; }
};
Gfx.isReplaying = () => !!S.replay;
function replayShot(r, t, f) {
  const id = t < r.cuts[0] ? 'run' : t < r.cuts[1] ? 'foot' : t < r.cuts[2] ? 'flight' : t < r.cuts[3] ? 'net' : 'react';
  return r.goal || id !== 'net' ? id : 'save';
}
const rpP = new THREE.Vector3(), rpL = new THREE.Vector3();
function replayFrame(nowT, nowP) {
  const r = S.replay, F = r.rec.frames, real = clamp((nowT - r.lastNow) / 1000, 0, 0.1); r.lastNow = nowT;
  const rate = replayRate(r, r.t); r.t += real * rate; if (r.t >= r.tEnd) { Gfx.stopReplay(); return; }
  const t = r.t, { a, b, k, i: fi } = frameAt(F, t), sh = actors[a.sI], kp = actors[a.kI]; if (!sh || !kp) { Gfx.stopReplay(); return; }
  sh.visible = kp.visible = true; sh.userData.out.visible = true; sh.userData.gk.visible = false; kp.userData.out.visible = false; kp.userData.gk.visible = true; actors.forEach((x, i) => { if (i !== a.sI && i !== a.kI) x.visible = false; });
  sh.position.set(lerp(a.sx, b.sx, k), 0, lerp(a.sz, b.sz, k)); sh.rotation.set(0, lerpAng(a.sry, b.sry, k), 0);
  for (let i = 0; i < a.sp.length; i++) _pa[i] = lerp(a.sp[i], b.sp[i], k); PPL.applyArr(sh.userData.out, _pa);
  kp.position.set(lerp(a.kx, b.kx, k), lerp(a.ky, b.ky, k), lerp(a.kz, b.kz, k)); kp.rotation.set(0, 0, lerp(a.krz, b.krz, k)); kp.userData.gk.position.y = lerp(a.kgy, b.kgy, k);
  for (let i = 0; i < a.kp.length; i++) _pb[i] = lerp(a.kp[i], b.kp[i], k); PPL.applyArr(kp.userData.gk, _pb);
  const tSec = nowP / 1000; lookV.set(lerp(a.bx, b.bx, k), Math.max(0.15, lerp(a.by, b.by, k)), lerp(a.bz, b.bz, k)); PPL.animFace(sh.userData.out, tSec, lookV); PPL.animFace(kp.userData.gk, tSec, lookV);
  blobs.forEach(x => { x.visible = false; }); const bs = blobs[a.sI], bk = blobs[a.kI]; if (bs) { bs.visible = true; bs.position.set(sh.position.x, 0.013, sh.position.z); bs.scale.set(1, 1, 1); } if (bk) { bk.visible = true; bk.position.set(kp.position.x, 0.013, kp.position.z); bk.scale.setScalar(Math.abs(kp.rotation.z) > 0.2 ? 1.5 : 1); }
  // ball: Catmull-Rom through the recording, spin from the recorded orientation
  const p0 = F[Math.max(0, fi - 1)], p1 = a, p2 = b, p3 = F[Math.min(F.length - 1, fi + 2)];
  const bx = cr(p0.bx, p1.bx, p2.bx, p3.bx, k), by = Math.max(C.BR, cr(p0.by, p1.by, p2.by, p3.by, k)), bz = cr(p0.bz, p1.bz, p2.bz, p3.bz, k);
  ballMesh.position.set(bx, by, bz); _q1.set(a.bq[0], a.bq[1], a.bq[2], a.bq[3]); _q2.set(b.bq[0], b.bq[1], b.bq[2], b.bq[3]); ballMesh.quaternion.copy(_q1.slerp(_q2, k));
  ballShadow.position.set(bx, 0.012, bz); const hg = clamp(by / 3, 0, 1); ballShadow.scale.setScalar(1 - hg * 0.5); ballShadow.material.opacity = 0.42 * (1 - hg * 0.7);
  if (rplTube) { const n = rplTube.geometry.index.count, f = clamp((t - r.ts) / Math.max(0.05, r.tb - r.ts), 0, 1); rplTube.geometry.setDrawRange(0, Math.floor(n * f / 6) * 6); rplTube.material.opacity = 0.85 * (1 - clamp((t - r.tb) / 1.2, 0, 1) * 0.6); }
  trail.geometry.setDrawRange(0, 0);
  const ev = r.rec.events; while (r.evI < ev.length && ev[r.evI].t <= t) { const e = ev[r.evI++]; netHits.push({ x: e.x, y: e.y, a: clamp(e.speed / 25, 0.25, 1) * 0.55, t0: performance.now() }); if (netHits.length > 4) netHits.shift(); }
  // director
  let id = S.rcam || r.cam; if (!id || r.cam === 'goalcam' && !S.rcam && false) id = null; const forced = !!S.rcam; const shot = forced ? S.rcam : replayShot(r, t);
  if (shot !== r.shot) { if (r.shot && !forced) rplWipe(); r.shot = shot; r.shotT0 = t; shake = 0; }
  const u = clamp((t - r.shotT0) / 1.2, 0, 1), fx = Math.sin(a.sry), fz = Math.cos(a.sry), rx = Math.cos(a.sry), rz = -Math.sin(a.sry), hh = Math.sin(nowP / 430) * 0.012, hv = Math.cos(nowP / 370) * 0.01;
  let fov = 40;
  if (forced) { const tg = camTarget(shot === 'menu' ? 'default' : shot, nowP / 1000); rpP.set(tg[0][0], tg[0][1], tg[0][2]); rpL.set(tg[1][0], tg[1][1], tg[1][2]); fov = tg[2]; }
  else if (shot === 'run') { rpP.set(a.sx - fx * 3.4 + rx * 1.8, lerp(0.8, 1.25, u), a.sz - fz * 3.4 + rz * 1.8); rpL.set(a.sx + fx * 1.3, 0.92, a.sz + fz * 1.3); fov = 38; }
  else if (shot === 'foot') { rpP.set(lerp(3.2, 2.5, ease(u)), lerp(0.36, 0.5, ease(u)), 11.45); rpL.set(-0.12, 0.28, 11.0); fov = 24; }
  else if (shot === 'flight') { rpP.set(5.6, 1.2, -2.8); rpL.set(bx * 0.6, lerp(0.9, Math.max(by, 0.5), 0.6), lerp(2.2, bz, 0.65)); fov = 40; }
  else if (shot === 'net') { rpP.set(0.9 + bx * 0.2, 1.15, -4.4); rpL.set(bx * 0.85, Math.max(0.5, by), Math.max(bz, -1.9)); fov = 36; }
  else if (shot === 'save') { rpP.set(a.kx * 0.5 + 3.0, 1.35, 4.4); rpL.set((a.kx + bx) / 2, Math.max(0.7, (by + a.ky) / 2), Math.max(0, bz * 0.5)); fov = 38; }
  else if (r.goal) { rpP.set(a.sx + 1.7, 1.5, a.sz + 3.4); rpL.set(a.sx, 1.32, a.sz); fov = 32; }
  else { rpP.set(a.kx - 2.4, 1.5, a.kz + 3.6); rpL.set(a.kx, 0.95, a.kz); fov = 34; }
  rpP.x += hh; rpP.y += hv;
  camPos.copy(rpP); camLook.copy(rpL); cam.position.copy(rpP); cam.lookAt(rpL);
  const fv = fov * (Gfx.baseFov ? Gfx.baseFov / 52 : 1); if (Math.abs(cam.fov - fv) > 0.02) { cam.fov = fv; cam.updateProjectionMatrix(); }
  S.camBlend = null;
  const d = rplDom(); d.querySelector('.rp u').style.width = (100 * (t - r.tStart) / Math.max(0.1, r.tEnd - r.tStart)).toFixed(1) + '%'; const rs = d.querySelector('.rs'), txt = r.base >= 0.9 ? '' : rate.toFixed(2) + '×'; if (rs.textContent !== txt) rs.textContent = txt;
}

/* ----------------------------------------------------------------------------- frame */
function ballFromBuffer(tSec) {
  const b = S.ballBuf; if (!b.length) return null;
  let i = 0; while (i < b.length - 1 && b[i + 1] && b[i + 1][0] <= tSec) i++;
  const a = b[i], c = b[i + 1]; if (!a) return null;
  if (!c || tSec <= a[0]) return { x: a[1], y: a[2], z: a[3], last: !c };
  const k = clamp((tSec - a[0]) / (c[0] - a[0] || 1), 0, 1); return { x: lerp(a[1], c[1], k), y: lerp(a[2], c[2], k), z: lerp(a[3], c[3], k) };
}
const RUN_START = [-3.0, 15.2], RUN_END = [-0.22, 11.25], RUN_LEN = Math.hypot(RUN_END[0] - RUN_START[0], RUN_END[1] - RUN_START[1]), lookV = new THREE.Vector3();
function placeActors(tNow, nowT) {
  const sh = actors[S.shooter], kp = actors[S.keeper]; if (!sh || !kp) return;
  sh.userData.out.visible = true; sh.userData.gk.visible = false; kp.userData.out.visible = false; kp.userData.gk.visible = true;
  actors.forEach((a, i) => { if (i !== S.shooter && i !== S.keeper) a.visible = false; else a.visible = true; });
  const tSec = nowT / 1000; lookV.set(S.ball.x, Math.max(0.15, S.ball.y), S.ball.z);
  // kicker: the gait is driven by the distance he has run (feet stay planted), then plant, instep strike, follow through
  const o = sh.userData.out, run = S.run;
  let p = 0, sAfter = -1;
  if (run) {
    let q = (nowT - run.runAt) / Math.max(1, run.strikeAt - run.runAt);
    if (run.pf != null) { if (nowT < run.fr) q = run.pf; else q = run.pf + (1 - run.pf) * clamp((nowT - run.fr) / Math.max(1, run.strikeAt - run.fr), 0, 1); }
    p = clamp(q, 0, 1); if (nowT >= run.strikeAt) { p = 1; sAfter = (nowT - run.strikeAt) / 1000; }
  }
  const pathF = p < 0.85 ? (p / 0.85) * 0.92 : 0.92 + 0.08 * ease((p - 0.85) / 0.15);
  const hold = run && run.pf != null && nowT < run.fr;
  let px = lerp(RUN_START[0], RUN_END[0], pathF), pz = lerp(RUN_START[1], RUN_END[1], pathF), dist = pathF * RUN_LEN;
  if (sAfter > 0) { const adv = Math.min(0.7, sAfter * 1.4); pz -= adv; px += adv * 0.12; dist += adv; }
  sh.position.set(px, 0, pz); sh.rotation.set(0, 0, 0);
  const goalAng = Math.atan2(0 - px, 0 - pz), pathAng = Math.atan2(RUN_END[0] - RUN_START[0], RUN_END[1] - RUN_START[1]);
  sh.rotation.y = lerp(pathAng, goalAng, ease(clamp((p - 0.55) / 0.35, 0, 1)));
  let shPose;
  if (S.celebrate && S.celebrate.shooter === S.shooter) {
    const c = S.celebrate, dt = (nowT - c.t0) / 1000;
    if (c.kind === 'goal') { shPose = dt < 0.55 ? PPL.blendPose(PPL.kickPose(1, Math.min(1, 0.9 + dt * 0.1), dist), poses.celebrate(tSec), ease(dt / 0.55)) : poses.celebrate(tSec); sh.position.z = pz - 0.7 + Math.min(dt * 2.6, 6); sh.rotation.y = lerp(sh.rotation.y, 0, clamp(dt * 2, 0, 1)); }
    else shPose = poses.dejected();
  } else if (!run) shPose = poses.stand(tSec);
  else if (hold) shPose = { ...poses.stand(tSec), tx: 0.2, aLz: 0.5, aRz: 0.5 };
  else if (sAfter > 1.0) shPose = PPL.blendPose(PPL.kickPose(1, 1.0, dist), poses.stand(tSec), ease(clamp((sAfter - 1.0) / 0.7, 0, 1)));
  else shPose = PPL.kickPose(p, sAfter, dist);
  setPose(o, shPose); PPL.animFace(o, tSec, lookV);
  // keeper
  const g = kp.userData.gk, k = S.keeperPos; k.x += (S.keeperTarget.x - k.x) * 0.35; k.kz += (S.keeperTarget.kz - k.kz) * 0.35;
  let pose = null;
  if (S.dive) { const d = S.dive, tt = (nowT - d.td) / 1000; pose = P.keeperPose({ x: k.x, kz: k.kz, dive: { dir: d.dir, hi: d.hi, at: 0 } }, tt); }
  const bs = blobs[S.shooter], bk = blobs[S.keeper]; blobs.forEach(b => { b.visible = false; });
  if (pose && pose.kind) {
    kp.position.set(pose.cx, pose.cy, k.kz); g.position.y = -0.95; kp.rotation.set(0, 0, -Math.atan2(pose.ux, pose.uy)); kp.rotation.order = 'XYZ';
    const armA = lerp(1.35, 3.05, 1 - pose.spread);
    setPose(g, { hipY: 0.98, aLz: armA, aRz: armA, aLx: 0, aRx: 0, eL: 0.05, eR: 0.05, lLx: -0.12, lRx: 0.12, kLx: 0.2, kRx: 0.2, hx: -0.2 });
    if (bk) { bk.visible = true; bk.position.set(pose.cx, 0.013, k.kz); bk.scale.set(1.5, 1.5, 1); bk.rotation.z = 0; }
  } else {
    g.position.y = 0; kp.rotation.set(0, 0, 0); kp.position.set(k.x, 0, k.kz);
    const shuffle = Math.abs(S.keeperTarget.x - k.x) > 0.02 ? Math.sin(nowT / 70) * 0.25 : 0;
    if (S.celebrate && S.celebrate.keeper === S.keeper && S.celebrate.kind !== 'goal') setPose(g, poses.roar(tSec)); else if (S.celebrate && S.celebrate.kind === 'goal' && S.celebrate.keeper === S.keeper) setPose(g, poses.dejected());
    else { const rd = poses.ready(tSec); rd.lLx += shuffle; rd.lRx -= shuffle; setPose(g, rd); }
    kp.rotation.y = 0; if (bk) { bk.visible = true; bk.position.set(k.x, 0.013, k.kz); bk.scale.set(1, 1, 1); }
  }
  PPL.animFace(g, tSec, lookV);
  if (bs) { bs.visible = true; bs.position.set(sh.position.x, 0.013, sh.position.z); bs.scale.set(1, 1, 1); }
  // referee
  if (ref) {
    const rs = S.refState; let po = poses.idle(tSec); const dt = (nowT - (S.refT0 || 0));
    if (rs === 'whistle' && dt < 900) po = poses.whistle(); else if (rs === 'card' && dt < 2600) po = poses.card(); else if (rs === 'var' && dt < 6000) po = poses.varSign();
    setPose(ref, po); PPL.animFace(ref, tSec, lookV); ref.userData.card.visible = rs === 'card' && dt < 2600;
    if (!S.intro) { ref.position.set(8.5, 0, 6.5); ref.rotation.y = Math.atan2(0 - 8.5, 11 - 6.5); }
    const br = blobs[blobs.length - 1]; if (br) { br.visible = ref.visible; br.position.set(ref.position.x, 0.013, ref.position.z); }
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
function gait(dist, amp) { const a = clamp(amp, 0.25, 1.1); return PPL.gait(dist / (2 * FP.STRIDE), 0.06 + 0.22 * (a - 0.3), 2 * FP.STRIDE, a); }
function cerPose(st, t, holding) {
  const amp = clamp(st.speed / 2.4, 0.3, 1.25);
  switch (st.pose) {
    case 'walk': { const p = gait(st.dist, amp); if (holding) { p.aLx = -0.45; p.aRx = -0.45; p.aLz = -0.34; p.aRz = -0.34; p.eL = 1.25; p.eR = 1.25; p.ty = 0; p.cy = 0; p.tz = 0; } return p; }
    case 'idle': return { hipY: 0.98 + Math.sin(t * 1.8) * 0.004, tx: 0.03, aLz: 0.1, aRz: 0.1, aLx: Math.sin(t * 1.3) * 0.02, aRx: -Math.sin(t * 1.3) * 0.02 };
    case 'attention': return { hipY: 0.985 + Math.sin(t * 1.7) * 0.003, tx: -0.02, aLz: 0.09, aRz: 0.09, eL: 0.15, eR: 0.15 };
    case 'wave': return { hipY: 0.985, tx: -0.03, aLz: 0.09, aRz: 2.35 + Math.sin(t * 7) * 0.22, eR: 0.35 + (Math.sin(t * 7) + 1) * 0.18, eL: 0.15 };
    case 'ready': return poses.ready(t);
    case 'stand': return poses.stand(t);
    case 'hold': return { hipY: 0.98, aLx: -0.45, aRx: -0.45, aLz: -0.34, aRz: -0.34, eL: 1.25, eR: 1.25, tx: 0.02 };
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
  if (bl.held) { ref.updateMatrixWorld(true); const u = ref.userData; u.aL.el.localToWorld(ballMesh.position.set(0, -0.33, 0)); ballMesh.position.add(u.aR.el.localToWorld(spin.set(0, -0.33, 0))).multiplyScalar(0.5); } else ballMesh.position.set(bl.x, bl.y, bl.z);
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
  updateNet(nowP); if (bladeU) bladeU.uTime.value = nowP / 1000;
  const intro = fpS ? fpUpdate(nowT, dt) : introUpdate(nowT);
  if (!intro && S.replay && S.replay.rec) replayFrame(nowT, nowP);
  else if (!intro) {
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
    recFrame(nowT);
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
