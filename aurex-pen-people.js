/* AUREX PENALTY CUP – people (three.js r128). Pure presentation, no game logic.
 * Articulated footballers with sculpted bodies, painted faces, fabric kits, boots/gloves, blinking eyes, and natural animation:
 * a gait driven by 2-bone IK (feet stay planted on the grass, no sliding, no sinking) and a keyframed instep kick.
 * Rig (kept compatible with aurex-pen-3d.js): root > inner > hips > chest > head/arms, hips > legs (thigh > knee > foot).
 * Axes: front = +z, up = +y. Rotation x: thigh/arm < 0 swings FORWARD, knee > 0 bends backwards, foot > 0 points the toes DOWN. */
(function () {
'use strict';
if (typeof window === 'undefined' || !window.THREE) return;
const T = window.THREE, PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = s => typeof s === 'number' ? s : parseInt(String(s).replace('#', ''), 16);
const rgb = h => '#' + ('000000' + hex(h).toString(16)).slice(-6);
const lin = h => new T.Color(hex(h)).convertSRGBToLinear();
const rng = seed => { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const mixHex = (a, b, k) => { const A = hex(a), B = hex(b), f = (s) => Math.round(lerp((A >> s) & 255, (B >> s) & 255, k)); return (f(16) << 16) | (f(8) << 8) | f(0); };
const Q = { tier: 2, aniso: 4 };       // tier: 0 low (phones) · 1 medium · 2 high

/* ----------------------------------------------------------------------------- tiny helpers */
function ctex(w, h, draw, o) {
  o = o || {}; const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new T.CanvasTexture(c); t.anisotropy = Q.aniso; if (!o.data) t.encoding = T.sRGBEncoding; if (o.repeat) t.wrapS = t.wrapT = T.RepeatWrapping; return t;
}
const lathe = (pts, seg) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg || 18);
const sph = (r, w, h, a, b, c, d) => new T.SphereGeometry(r, w || 14, h || 10, a, b, c, d);
const cyl = (rt, rb, h, s, hs, open) => new T.CylinderGeometry(rt, rb, h, s || 12, hs || 1, !!open);

/** Merges many transformed primitives into ONE BufferGeometry (few draw calls per limb). o: x,y,z, rx,ry,rz, s|sx,sy,sz, c (vertex colour, sRGB hex), uv:[u,v] (flat uv), mi (material group). */
function builder() {
  const parts = [], api = {
    add(g, o) {
      o = o || {};
      const m = new T.Matrix4().compose(new T.Vector3(o.x || 0, o.y || 0, o.z || 0), new T.Quaternion().setFromEuler(new T.Euler(o.rx || 0, o.ry || 0, o.rz || 0)),
        new T.Vector3(o.sx != null ? o.sx : (o.s || 1), o.sy != null ? o.sy : (o.s || 1), o.sz != null ? o.sz : (o.s || 1)));
      parts.push({ g, m, c: o.c != null ? lin(o.c) : null, uv: o.uv || null, mi: o.mi || 0 }); return api;
    },
    build() {
      const order = parts.slice().sort((a, b) => a.mi - b.mi); let nv = 0, ni = 0;
      order.forEach(p => { nv += p.g.attributes.position.count; ni += p.g.index.count; });
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3).fill(1), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
      const geo = new T.BufferGeometry(), v = new T.Vector3(), nm = new T.Matrix3(); let vo = 0, io = 0, gs = 0, gm = order.length ? order[0].mi : 0;
      order.forEach(p => {
        const a = p.g.attributes, n = a.position.count; nm.getNormalMatrix(p.m);
        if (p.mi !== gm) { geo.addGroup(gs, io - gs, gm); gs = io; gm = p.mi; }
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(a.position, i).applyMatrix4(p.m); pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
          v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
          if (p.uv) { uv[(vo + i) * 2] = p.uv[0]; uv[(vo + i) * 2 + 1] = p.uv[1]; } else if (a.uv) { uv[(vo + i) * 2] = a.uv.getX(i); uv[(vo + i) * 2 + 1] = a.uv.getY(i); }
          if (p.c) { col[(vo + i) * 3] = p.c.r; col[(vo + i) * 3 + 1] = p.c.g; col[(vo + i) * 3 + 2] = p.c.b; }
        }
        for (let i = 0; i < p.g.index.count; i++) idx[io + i] = p.g.index.getX(i) + vo;
        vo += n; io += p.g.index.count; p.g.dispose();
      });
      geo.addGroup(gs, io - gs, gm);
      geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.setIndex(new T.BufferAttribute(idx, 1));
      geo.computeBoundingSphere(); geo.userData.lin = true; return geo;
    }
  };
  return api;
}

/* ----------------------------------------------------------------------------- skin, head, face */
const SKINS = [0xf1c7a0, 0xe0ac84, 0xc68642, 0x9a6a45, 0x70482c, 0xeab897], HAIRS = [0x15110d, 0x2a1a10, 0x4a3320, 0x0b0b0b, 0x6b4a2a, 0x9a7a44, 0x2a2a2c];
const HR = { x: 0.1058, y: 0.1265, z: 0.115 };               // head radii (m)
function headSurf(dx, dy, dz, s, out) {                          // unit direction -> point on the head surface: skull, narrower jaw, chin, brow ridge, cheekbones
  const t = clamp(-dy, 0, 1), f = dz > 0 ? dz : 0; let x = dx * HR.x, y = dy * HR.y, z = dz * HR.z;
  x *= 1 - 0.21 * Math.pow(t, 1.15); z *= 1 - 0.05 * t; if (dy < -0.55) y *= 0.94;
  z += f * 0.011 * Math.pow(t, 2.2); z += f * 0.006 * Math.exp(-Math.pow((dy - 0.30) / 0.14, 2)); x *= 1 + 0.04 * Math.exp(-Math.pow((dy + 0.10) / 0.25, 2));
  return out.set(x * s, y * s, z * s);
}
function headGeo(s, o) {
  o = o || {}; const g = new T.SphereGeometry(1, o.ws || 40, o.hs || 28, 0, PI * 2, 0, o.cap || PI); if (o.tilt) g.rotateX(-o.tilt);
  const pa = g.attributes.position, v = new T.Vector3(); for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).normalize(); headSurf(v.x, v.y, v.z, s, v); pa.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
/** Face texture (1024×512, equirectangular like a sphere: the face is centred at u = .25). Skin pores, brows, lips, nose shading, stubble/beard, blush. */
function faceTex(skin, hair, r, o) {
  return ctex(1024, 512, (g, W, H) => {
    const hairC = rgb(hair), dark = rgb(mixHex(skin, 0x3a1a10, 0.45)), light = rgb(mixHex(skin, 0xffffff, 0.35));
    g.fillStyle = rgb(skin); g.fillRect(0, 0, W, H);
    const FX = (x, y) => { const t = clamp(-y / HR.y, 0, 1), xe = x / (1 - 0.21 * Math.pow(t, 1.15)), th = Math.acos(clamp(y / HR.y, -1, 1)), st = Math.max(0.2, Math.sin(th)); return [W * (0.25 + Math.asin(clamp(xe / (HR.x * st), -1, 1)) / (2 * PI)), H * th / PI]; };
    const PX = 1540, PY = 1288;                                  // pixels per metre on the face
    for (let i = 0; i < 16000; i++) { const x = W * (0.1 + r() * 0.3), y = H * (0.2 + r() * 0.6); g.fillStyle = r() < 0.5 ? `rgba(120,60,40,${0.025 + r() * 0.05})` : `rgba(255,240,225,${0.03 + r() * 0.05})`; g.fillRect(x, y, 1 + r() * 1.6, 1 + r() * 1.6); }
    const blob = (x, y, rx, ry, col, a) => { const [cx, cy] = FX(x, y), R = rx * PX; g.save(); g.translate(cx, cy); g.scale(1, (ry * PY) / R); const gr = g.createRadialGradient(0, 0, 0, 0, 0, R); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); g.fillStyle = gr; g.fillRect(-R, -R, 2 * R, 2 * R); g.restore(); };
    for (const sx of [-1, 1]) {
      blob(sx * 0.058, -0.022, 0.034, 0.03, 'rgba(210,110,100,A)', 0.14);               // cheeks
      blob(sx * 0.040, 0.012, 0.026, 0.017, 'rgba(70,30,20,A)', 0.26);                   // eye sockets
      blob(sx * 0.041, -0.003, 0.024, 0.010, 'rgba(90,40,30,A)', 0.13);                  // under-eye
      blob(sx * 0.021, -0.034, 0.014, 0.012, 'rgba(70,30,20,A)', 0.22);                  // beside the nostrils
      g.strokeStyle = 'rgba(60,25,15,.09)'; g.lineWidth = 3; const n0 = FX(sx * 0.024, -0.03), n1 = FX(sx * 0.045, -0.056), n2 = FX(sx * 0.040, -0.082);   // nasolabial fold
      g.beginPath(); g.moveTo(n0[0], n0[1]); g.quadraticCurveTo(n1[0] + sx * 3, n1[1], n2[0], n2[1]); g.stroke();
      const nn = FX(sx * 0.0085, -0.027); g.fillStyle = 'rgba(30,10,8,.7)'; g.beginPath(); g.ellipse(nn[0], nn[1], 4.5, 3, 0, 0, 7); g.fill();   // nostrils
    }
    const m0 = FX(-0.025, -0.062), m1 = FX(0, -0.058), m2 = FX(0.025, -0.062), m3 = FX(0, -0.077), lipC = rgb(mixHex(skin, 0xb04a4a, 0.5)), lipD = rgb(mixHex(skin, 0x8a2f35, 0.6));
    g.fillStyle = lipD; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(m0[0], m0[1]); g.quadraticCurveTo(m1[0] - 14, m1[1] - 9, m1[0], m1[1] - 4); g.quadraticCurveTo(m1[0] + 14, m1[1] - 9, m2[0], m2[1]); g.quadraticCurveTo(m1[0], m1[1] + 4, m0[0], m0[1]); g.fill();
    g.fillStyle = lipC; g.beginPath(); g.moveTo(m0[0] + 2, m0[1] + 1); g.quadraticCurveTo(m3[0], m3[1] + 12, m2[0] - 2, m2[1] + 1); g.quadraticCurveTo(m1[0], m1[1] + 5, m0[0] + 2, m0[1] + 1); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(55,18,18,.75)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(m0[0], m0[1] + 1); g.quadraticCurveTo(m1[0], m1[1] + 3, m2[0], m2[1] + 1); g.stroke();
    g.fillStyle = light; g.globalAlpha = 0.16; const hl = FX(0, 0.0); g.beginPath(); g.ellipse(hl[0], hl[1], 9, 36, 0, 0, 7); g.fill(); g.globalAlpha = 1;   // nose-bridge highlight
    const hair2 = o.beard || 0, bc = o.beardC || hairC;                                                         // stubble (1 = light, 2 = full beard)
    if (hair2 === 1 || hair2 === 2) {
      const N = hair2 === 2 ? 52000 : 14000, a0 = hair2 === 2 ? 0.55 : 0.22;
      for (let i = 0; i < N; i++) {
        const y = -0.036 - r() * 0.075, wmax = 0.078 - (-y - 0.036) * 0.42, x = (r() * 2 - 1) * wmax; if (y > -0.05 && Math.abs(x) < 0.032 && y < -0.052) continue;
        if (hair2 === 1 && (y > -0.05 || Math.abs(x) > wmax * 0.85)) continue; const [px, py] = FX(x, y); g.fillStyle = bc; g.globalAlpha = a0 * (0.4 + r() * 0.6); g.fillRect(px, py, 1.2, 1.2 + r() * 1.5);
      }
      g.globalAlpha = 1; if (hair2 === 2) { const mu = FX(0, -0.05); g.fillStyle = bc; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(mu[0], mu[1], 30, 5.5, 0, 0, 7); g.fill(); g.globalAlpha = 1; }
    }
    if (hair2 > 2) { const blot = (y, w, h) => { const p = FX(0, y); g.fillStyle = bc; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(p[0], p[1], w, h, 0, 0, 7); g.fill(); g.globalAlpha = 1; }; if (hair2 === 3) blot(-0.05, 34, 7); else { blot(-0.05, 26, 4); blot(-0.092, 24, 15); } }
    for (const sx of [-1, 1]) {                                                          // eyebrows (last, on top)
      const b0 = FX(sx * 0.014, 0.043), b1 = FX(sx * 0.042, 0.056), b2 = FX(sx * 0.068, 0.045);
      for (const [lw, al, dy] of [[16, 0.35, 1], [10, 1, 0]]) { g.save(); g.lineCap = 'round'; g.globalAlpha = al; g.strokeStyle = o.brow || hairC; g.lineWidth = lw; g.beginPath(); g.moveTo(b0[0], b0[1] + dy); g.quadraticCurveTo(b1[0], b1[1] - 4 + dy, b2[0], b2[1] + dy); g.stroke(); g.restore(); }
    }
    const grd = g.createLinearGradient(0, H * 0.82, 0, H); grd.addColorStop(0, 'rgba(60,30,20,0)'); grd.addColorStop(1, 'rgba(60,30,20,.45)'); g.fillStyle = grd; g.fillRect(0, H * 0.82, W, H * 0.18);   // under the jaw
    void dark;
  });
}
function eyeTex(iris) {
  return ctex(128, 64, (g, W, H) => {
    g.fillStyle = '#ebe7e0'; g.fillRect(0, 0, W, H); const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(120,90,80,.25)'); gr.addColorStop(.35, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(120,90,80,.2)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const cx = W * 0.25, cy = H / 2, ir = g.createRadialGradient(cx, cy, 1, cx, cy, 11); ir.addColorStop(0, rgb(mixHex(iris, 0x000000, 0.35))); ir.addColorStop(.55, rgb(iris)); ir.addColorStop(1, rgb(mixHex(iris, 0x000000, 0.55)));
    g.fillStyle = ir; g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.fill(); g.strokeStyle = 'rgba(10,8,8,.8)'; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.stroke();
    g.fillStyle = '#050505'; g.beginPath(); g.arc(cx, cy, 4.6, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(cx + 3.6, cy - 3.6, 1.9, 0, 7); g.fill();
  });
}
function limbSkinTex(skin, r) {
  return ctex(128, 128, (g, W, H) => {
    g.fillStyle = rgb(skin); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? `rgba(110,60,40,${r() * 0.07})` : `rgba(255,236,220,${r() * 0.07})`; g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,25,15,${0.1 + r() * 0.12})`; g.fillRect(r() * W, r() * H, 1, 2 + r() * 2); }       // fine body hair
  }, { repeat: true });
}

/* ----------------------------------------------------------------------------- kit textures */
const knitBump = (() => { let t = null; return () => t || (t = ctex(64, 64, (g, W, H) => { g.fillStyle = '#808080'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 2) for (let x = (y / 2) % 2 ? 0 : 1; x < W; x += 2) { g.fillStyle = '#b8b8b8'; g.fillRect(x, y, 1, 1); } }, { data: true, repeat: true })); })();
const shirtCache = new Map();
/** Shirt texture 1024×512: u around the body (front at u = .5, back at the seam), v from hem (bottom) to collar (top). */
function shirtTex(kit, crestImg, o) {
  const key = [kit.shirt, kit.c[0], kit.c[1], kit.trim || '', o.sleeves ? 's' : '', crestImg ? crestImg.src : ''].join('|'); if (shirtCache.has(key) && !crestImg) return shirtCache.get(key);
  const [a, b] = kit.c; let ctx2 = null, dims = null;
  const draw = (g, W, H) => {
    const stripe = () => {
      if (kit.shirt === 'stripes') { const n = 14; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * W / n, 0, W / n + 1, H); } }
      else if (kit.shirt === 'band') { g.fillStyle = a; g.fillRect(0, 0, W, H); g.fillStyle = b; for (const c of [0, 0.5, 1]) g.fillRect(W * (c - 0.045), 0, W * 0.09, H); }
      else if (kit.shirt === 'hoops') { const n = 8; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(0, i * H / n, W, H / n + 1); } }
      else { g.fillStyle = a; g.fillRect(0, 0, W, H); }
    };
    stripe();
    const lightShirt = (hex(a) >> 16 & 255) * 0.3 + (hex(a) >> 8 & 255) * 0.59 + (hex(a) & 255) * 0.11 > 150;
    // sublimated pattern (fine diagonal weave) + fabric light falloff
    g.globalAlpha = 0.07; g.fillStyle = lightShirt ? '#000' : '#fff'; for (let i = -H; i < W; i += 14) { g.beginPath(); g.moveTo(i, H); g.lineTo(i + H * 0.5, 0); g.lineTo(i + H * 0.5 + 5, 0); g.lineTo(i + 5, H); g.fill(); } g.globalAlpha = 1;
    const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(0,0,0,.18)'); sh.addColorStop(.25, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.14)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
    // collar: v-neck in trim colour at the top front
    const tc = kit.trim || b; g.fillStyle = tc; g.fillRect(0, 0, W, 22);
    g.beginPath(); g.moveTo(W * 0.5 - 48, 0); g.lineTo(W * 0.5 + 48, 0); g.lineTo(W * 0.5, 96); g.closePath(); g.fillStyle = rgb(mixHex(tc, 0x000000, 0.1)); g.fill();
    g.beginPath(); g.moveTo(W * 0.5 - 34, 0); g.lineTo(W * 0.5 + 34, 0); g.lineTo(W * 0.5, 72); g.closePath(); g.fillStyle = rgb(mixHex(a, 0x000000, 0.0)); g.fill();
    // hem band
    g.fillStyle = tc; g.globalAlpha = 0.9; g.fillRect(0, H - 12, W, 12); g.globalAlpha = 1;
    // chest: club crest (left), AUREX wordmark (right)
    const cx = W * 0.5 - 66, cy = 176;
    g.save(); g.beginPath(); g.arc(cx, cy, 36, 0, 7); g.clip(); g.fillStyle = 'rgba(10,18,50,.75)'; g.fillRect(cx - 40, cy - 40, 80, 80); if (crestImg && crestImg.complete && crestImg.naturalWidth) g.drawImage(crestImg, cx - 36, cy - 36, 72, 72); g.restore();
    g.strokeStyle = tc; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 36, 0, 7); g.stroke();
    g.fillStyle = lightShirt ? '#10204a' : '#ffffff'; g.font = '800 30px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AUREX', W * 0.5 + 62, cy - 6);
    g.fillStyle = '#f5c84a'; g.font = '700 13px "Bahnschrift","Arial Narrow",system-ui,sans-serif'; g.fillText('ELITE · PENALTY CUP', W * 0.5 + 62, cy + 18);
    g.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);     // knit rows
    ctx2 = g; dims = [W, H];
  };
  const t = ctex(1024, 512, draw); t.anisotropy = Math.max(4, Q.aniso); t.userData = { redraw: () => { draw(ctx2, dims[0], dims[1]); t.needsUpdate = true; } };
  if (!crestImg) shirtCache.set(key, t); return t;
}
function backDecal(name, num, fg) {
  const t = ctex(256, 320, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.fillStyle = fg; g.strokeStyle = String(fg).toLowerCase() === '#ffffff' ? '#0a1028' : '#ffffff';
    const put = (s, font, y, lw) => { g.font = font; g.lineWidth = lw; g.strokeText(s, w / 2, y, w - 16); g.fillText(s, w / 2, y, w - 16); };
    put(String(name).toUpperCase().slice(0, 12), '800 50px "Bahnschrift","Arial Narrow",system-ui,sans-serif', 44, 6); put(String(num), '800 210px "Bahnschrift","Arial Narrow",system-ui,sans-serif', 195, 10);
  });
  // wrap the print onto the outside of the back: follow the shirt's radius at every height (same profile as the torso, depth x0.58)
  const R = [[0.16, 0.166], [0.27, 0.184], [0.37, 0.203], [0.45, 0.214], [0.51, 0.214]], rad = y => { let i = 0; while (i < R.length - 2 && y > R[i + 1][0]) i++; return lerp(R[i][1], R[i + 1][1], clamp((y - R[i][0]) / (R[i + 1][0] - R[i][0]), 0, 1)); };
  const geo = new T.PlaneGeometry(0.27, 0.34, 18, 16), pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), r = rad(pa.getY(i) + 0.33); pa.setZ(i, 0.58 * Math.sqrt(Math.max(0, r * r - x * x)) + 0.006); }
  geo.rotateY(PI); geo.computeVertexNormals();
  const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.material.userData.lin = true; return m;
}
/* shadow blob under the feet: grounds the figure even when the shadow map is soft */
let blobTex = null;
function blob(size) {
  blobTex = blobTex || ctex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.55, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const m = new T.Mesh(new T.PlaneGeometry(size || 0.9, size || 0.9), new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })); m.rotation.x = -PI / 2; m.position.y = 0.013; m.material.userData.lin = true; m.renderOrder = 1; return m;
}

/* ----------------------------------------------------------------------------- the person */
const L1 = 0.42, L2 = 0.395, AH = 0.075, PIV = 0.09;           // thigh, shin, ankle→sole, thigh pivot below the hips origin
const BOOTS = [0x14161c, 0xf2f3f5, 0xc6ff00, 0xff6a00, 0x2d5bff, 0xff3d8b, 0x14161c];
function makePerson(o) {
  const hs = hash(o.name || 'x'), rn = rng(hs ^ 0x9e3779b9), L = o.look || {}, hx = (v, d) => v && v[0] === '#' ? parseInt(v.slice(1), 16) : d, skin = hx(L.skin, o.skin != null ? o.skin : SKINS[hs % SKINS.length]), hair = hx(L.hair, HAIRS[(hs >> 3) % HAIRS.length]);
  let style = ['buzz', 'short', 'quiff', 'curly', 'long', 'short', 'buzz', 'bald'][(hs >> 6) % 8], beard = o.noBeard ? 0 : ((hs >> 9) % 5 === 0 ? 2 : (hs >> 9) % 5 === 1 ? 1 : 0);
  style = L.style || style; const face = { beard: L.beard ? +L.beard : beard, beardC: L.beardC, brow: L.brow };
  const keeper = !!o.keeper, kit = o.kit, hi = Q.tier >= 2;
  const M = (p) => { const m = new (hi ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)(p); m.userData.lin = true; if (p.color == null) m.color.set(0xffffff); return m; };
  const col = (h) => lin(h);
  // materials
  const skinMat = M({ color: col(0xffffff), map: limbSkinTex(skin, rn), roughness: 0.58 }); if (hi) { skinMat.sheen = col(mixHex(skin, 0xffd0b0, 0.5)).multiplyScalar(0.35); }
  const headMat = M({ color: col(0xffffff), map: faceTex(skin, hair, rn, face), roughness: 0.55 }); if (hi) headMat.sheen = col(mixHex(skin, 0xffd0b0, 0.5)).multiplyScalar(0.3);
  const crestImg = o.crest ? (() => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { const tx = shirtMat.map; if (tx && tx.userData && tx.userData.redraw) tx.userData.redraw(); }; im.src = o.crest; return im; })() : null;
  const plainKeeper = keeper && !L.kit, shirtMap = plainKeeper ? null : shirtTex(kit, crestImg, {});
  const kc = keeper ? col(o.keeperShirt) : null;
  const shirtMat = M(plainKeeper ? { color: kc, roughness: 0.8, vertexColors: true } : { color: col(0xffffff), map: shirtMap, roughness: 0.78, vertexColors: true }); if (hi) shirtMat.sheen = col(0xffffff).multiplyScalar(0.18);
  if (plainKeeper) { shirtMat.map = ctex(256, 256, (g, W, H) => { const cc = rgb(o.keeperShirt); g.fillStyle = cc; g.fillRect(0, 0, W, H); g.fillStyle = rgb(mixHex(o.keeperShirt, 0x000000, 0.45)); for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(i * 60 - 40, H); g.lineTo(i * 60 + 20, 0); g.lineTo(i * 60 + 38, 0); g.lineTo(i * 60 - 22, H); g.fill(); } g.fillStyle = '#fff'; g.font = '800 26px "Bahnschrift",system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('AUREX', W * 0.5, 62); g.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1); }); shirtMat.color.set(0xffffff); }
  const shortsMat = M({ color: col(0xffffff), roughness: 0.82, vertexColors: true, side: T.DoubleSide });
  const sockMat = M({ color: col(0xffffff), roughness: 0.88, vertexColors: true });
  const bootMat = M({ color: col(0xffffff), roughness: 0.38, metalness: 0.15, vertexColors: true }); if (hi) { bootMat.clearcoat = 0.5; bootMat.clearcoatRoughness = 0.3; }
  const hairMat = M({ color: col(hair), roughness: 0.5 }); const gloveMat = M({ color: col(hx(L.glove, o.glove || 0xf3f5f8)), roughness: 0.55, vertexColors: true });
  const eyeMat = new T.MeshStandardMaterial({ map: eyeTex(hx(L.eye, [0x4a2f1a, 0x3b5f7a, 0x5d7d3a, 0x2a1a10, 0x6a4a2a][hs % 5])), roughness: 0.15 }); eyeMat.userData.lin = true;
  const lidMat = M({ color: col(0xffffff), map: limbSkinTex(skin, rn), roughness: 0.6 });

  const root = new T.Group(), inner = new T.Group(); root.add(inner);
  const hips = new T.Group(); hips.position.y = 0.98; inner.add(hips);
  const chest = new T.Group(); hips.add(chest);
  const mesh = (geo, mat, parent, cast) => { const m = new T.Mesh(geo, mat); m.castShadow = cast !== false; m.receiveShadow = true; parent.add(m); return m; };

  // torso: shirt lathe (front at u = .5), tucked over the shorts, V-neck at the top
  const TP = []; const prof = [[0.163, -0.07], [0.158, 0.0], [0.157, 0.07], [0.166, 0.16], [0.184, 0.27], [0.203, 0.37], [0.214, 0.45], [0.214, 0.51], [0.205, 0.56], [0.17, 0.6], [0.105, 0.635], [0.066, 0.66]];
  const nTor = 18; for (let i = 0; i < nTor; i++) { const k = i / (nTor - 1) * (prof.length - 1), j = Math.min(prof.length - 2, Math.floor(k)), f = k - j, y = lerp(prof[j][1], prof[j + 1][1], f); TP.push([lerp(prof[j][0], prof[j + 1][0], f), y]); }
  const tg = builder().add(lathe(TP, 28), { ry: PI, sz: 0.58 }).build();
  // remap v so the texture maps hem(0) → collar(1) linearly in y
  { const pa = tg.attributes.position, uv = tg.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setY(i, clamp((pa.getY(i) + 0.07) / 0.73, 0, 1)); }
  const torso = mesh(tg, shirtMat, chest); torso.userData.isTorso = true;
  { const bd = backDecal(o.name || '', o.num || 0, o.numColor || '#ffffff'); bd.position.set(0, 0.33, 0); chest.add(bd); }
  // shorts (pelvis part)
  const pel = builder().add(lathe([[0.152, 0.0], [0.158, -0.02], [0.172, -0.1], [0.185, -0.2]], 22), { sz: 0.7, c: o.kit.shorts }).add(lathe([[0.158, 0.0], [0.156, 0.03]], 22), { sz: 0.7, c: mixHex(o.kit.shorts, 0xffffff, 0.2) }).build();
  mesh(pel, shortsMat, hips);
  // neck + shoulder slope
  const neck = mesh(builder().add(cyl(0.052, 0.062, 0.12, 14), { y: 0.67 }).add(cyl(0.062, 0.12, 0.06, 18), { y: 0.605, sz: 0.8 }).build(), skinMat, chest); neck.userData.isHead = true;
  // head
  const head = new T.Group(); head.position.y = 0.8; chest.add(head); head.userData.isHead = true;
  const skullB = builder().add(headGeo(1, {}), {});
  skullB.add(sph(0.016, 12, 8), { x: 0, y: -0.02, z: 0.106, sx: 0.85, sy: 0.9, sz: 1.0, uv: [0.02, 0.62] });                // nose tip
  skullB.add(sph(0.009, 10, 8), { x: 0.0, y: 0.002, z: 0.103, sx: 0.8, sy: 2.4, sz: 1.2, uv: [0.02, 0.62] });               // nose bridge
  for (const sx of [-1, 1]) { skullB.add(sph(0.011, 8, 6), { x: sx * 0.0155, y: -0.025, z: 0.097, uv: [0.02, 0.62] }); skullB.add(sph(0.023, 10, 8), { x: sx * 0.1, y: -0.006, z: -0.006, sx: 0.4, sy: 1.1, sz: 0.8, uv: [0.02, 0.62] }); }
  const skull = mesh(skullB.build(), headMat, head); skull.userData.isHead = true;
  // hair
  const hb = builder();
  if (style === 'buzz') hb.add(headGeo(1.012, { cap: 1.48, tilt: 0.52, hs: 22 }));
  else if (style === 'short') { hb.add(headGeo(1.03, { cap: 1.5, tilt: 0.5, hs: 22 })); hb.add(sph(0.05, 12, 8), { y: 0.1, z: 0.05, sx: 1.3, sy: 0.5, sz: 1.0 }); }
  else if (style === 'quiff') { hb.add(headGeo(1.035, { cap: 1.5, tilt: 0.5, hs: 22 })); hb.add(sph(0.06, 14, 10), { y: 0.125, z: 0.055, sx: 1.2, sy: 0.7, sz: 1.5, rx: -0.3 }); }
  else if (style === 'curly') { hb.add(headGeo(1.012, { cap: 1.48, tilt: 0.52, hs: 22 })); const rr = rng(hs); const V = new T.Vector3(); for (let i = 0; i < 70; i++) { const th = rr() * 1.38, ph = rr() * PI * 2; V.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph) * 1.0); if (V.z > 0.2 && V.y < 0.55) continue; hb.add(sph(0.026, 8, 6), { x: V.x * 0.118, y: V.y * 0.14 + 0.01, z: V.z * 0.125 - 0.008 }); } }
  else if (style === 'long') { hb.add(headGeo(1.035, { cap: 1.7, tilt: 0.52, hs: 22 })); hb.add(sph(0.11, 16, 12), { y: -0.07, z: -0.05, sx: 1.0, sy: 1.25, sz: 0.72 }); }
  if (style === 'mohawk') for (let i = 0; i < 9; i++) { const a = -1 + i * 0.3; hb.add(sph(0.03, 8, 6), { y: 0.025 + Math.cos(a) * 0.115, z: Math.sin(a) * 0.11, sx: 0.55, sy: 1.3 }); }
  else if (style === 'bun') { hb.add(headGeo(1.03, { cap: 1.55, tilt: 0.5, hs: 22 })); hb.add(sph(0.05, 12, 10), { y: 0.11, z: -0.085 }); }
  if (style !== 'bald') { const hm = mesh(hb.build(), hairMat, head); hm.userData.isHead = true; hm.material.side = style === 'long' ? T.DoubleSide : T.FrontSide; }
  // eyes (blink + gaze)
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eg = new T.Group(); eg.position.set(sx * 0.040, 0.019, 0.0955); head.add(eg); eg.userData.isHead = true;
    const ball = new T.Mesh(sph(0.0148, 14, 10), eyeMat); ball.userData.isHead = true; eg.add(ball);
    const lid = new T.Mesh(sph(0.0162, 12, 6, 0, PI * 2, 0, 1.15), lidMat); lid.userData.isHead = true; lid.castShadow = false; eg.add(lid); eyes.push({ g: eg, ball, lid });
  }
  // arms
  const sleeve = keeper || L.sleeve === 'long' ? 0.29 : 0.17;
  function arm(sx) {
    const up = new T.Group(); up.position.set(sx * 0.255, 0.56, 0); chest.add(up);
    const ub = builder().add(lathe([[0.043, -0.3], [0.05, -0.2], [0.056, -0.1], [0.052, -0.03], [0.044, 0]], 14), { mi: 0 }).add(sph(0.054, 14, 10), { y: -0.004, sy: 0.95, mi: 1 })
      .add(lathe([[0.046, -sleeve - 0.012], [0.052, -sleeve * 0.55], [0.055, -0.03], [0.05, 0.0]], 14), { mi: 1, c: 0xffffff }).add(lathe([[0.0505, -sleeve - 0.024], [0.0505, -sleeve + 0.004]], 14), { mi: 1, c: keeper ? mixHex(o.keeperShirt, 0x000000, 0.3) : (o.kit.trim ? hex(o.kit.trim) : hex(o.kit.c[1])) }).build();
    const um = new T.Mesh(ub, [skinMat, shirtMat]); um.castShadow = true; um.receiveShadow = true; up.add(um);
    const el = new T.Group(); el.position.y = -0.3; up.add(el);
    const fb = builder().add(lathe([[0.034, -0.28], [0.04, -0.2], [0.046, -0.08], [0.045, 0]], 12), { mi: keeper ? 1 : 0 }).add(sph(0.044, 10, 8), { mi: keeper ? 1 : 0 });
    if (keeper) { fb.add(sph(0.05, 10, 8), { y: -0.02, sz: 1.1, c: 0xffffff, mi: 1 }); }
    const fm = new T.Mesh(fb.build(), [skinMat, shirtMat]); fm.castShadow = true; fm.receiveShadow = true; el.add(fm);
    const hb2 = builder();
    if (keeper) {                                                                 // goalkeeper glove: padded palm, four fingers, thumb, cuff
      hb2.add(lathe([[0.048, -0.03], [0.05, 0.0], [0.046, 0.03]], 12), { y: -0.3, c: 0x202428 });
      hb2.add(sph(0.05, 12, 8), { y: -0.345, sx: 0.95, sy: 1.0, sz: 0.55, c: 0xffffff });
      for (let f = 0; f < 4; f++) hb2.add(cyl(0.0105, 0.009, 0.075 - (f === 0 || f === 3 ? 0.012 : 0), 8), { x: (f - 1.5) * 0.0215, y: -0.41, sz: 1.0, c: 0xffffff }).add(sph(0.0105, 8, 6), { x: (f - 1.5) * 0.0215, y: -0.4475 + (f === 0 || f === 3 ? 0.012 : 0), c: 0xffffff });
      hb2.add(cyl(0.011, 0.01, 0.06, 8), { x: sx * -0.05, y: -0.355, rz: sx * 0.9, c: 0xffffff });
      hb2.add(box0(0.085, 0.012, 0.03), { y: -0.375, z: 0.02, c: 0x39d68c });
    } else {
      hb2.add(sph(0.034, 12, 8), { y: -0.335, sx: 0.85, sy: 1.15, sz: 0.55 }).add(cyl(0.011, 0.009, 0.06, 6), { x: sx * -0.03, y: -0.335, z: 0.014, rz: sx * 0.5, rx: -0.3 });
      for (let f = 0; f < 4; f++) hb2.add(cyl(0.0075, 0.006, 0.06, 6), { x: (f - 1.5) * 0.0125, y: -0.4, sz: 1.0 });
    }
    const hm = new T.Mesh(hb2.build(), keeper ? gloveMat : skinMat); hm.castShadow = true; el.add(hm);
    return { up, el };
  }
  function box0(w, h, d) { return new T.BoxGeometry(w, h, d); }
  const aL = arm(-1), aR = arm(1);
  const ring = (parent, c, r, h, y, z) => { if (!c || c === 'none') return; const m = mesh(new T.CylinderGeometry(r, r, h, 24, 1, true), M({ color: col(hx(c, 0xffffff)), roughness: 0.7, side: T.DoubleSide }), parent); m.position.set(0, y, z || 0); return m; };
  const hbd = ring(head, L.band, 0.108, 0.024, 0.066, -0.004); if (hbd) { hbd.scale.z = 1.08; hbd.userData.isHead = true; }
  ring(aL.el, L.wrist, 0.043, 0.04, -0.25); ring(aR.el, L.wrist, 0.043, 0.04, -0.25); if (L.captain) ring(aL.up, '#ffd23f', 0.062, 0.045, -0.12);
  const lim = (v, a, b) => clamp(+v || 1, a, b), wide = lim(L.build, 0.9, 1.14); inner.scale.set(wide, lim(L.height, 0.95, 1.06), wide);
  // legs
  const sockC = plainKeeper ? o.keeperShirt : o.kit.socks, bandC = keeper ? mixHex(o.keeperShirt, 0x000000, 0.35) : (o.kit.trim ? hex(o.kit.trim) : hex(o.kit.c[1]));
  const bootC = hx(L.boot, o.boot != null ? o.boot : BOOTS[(hs >> 12) % BOOTS.length]), bootAcc = mixHex(bootC, bootC === 0x14161c ? 0xff3d3d : 0x14161c, 0.8), bootAcc2 = bootC === 0xf2f3f5 ? 0x2d5bff : 0xf2f3f5;
  function leg(sx) {
    const th = new T.Group(); th.position.set(sx * 0.098, -PIV, 0); hips.add(th);
    const tb = builder().add(lathe([[0.056, -L1], [0.064, -0.34], [0.076, -0.22], [0.084, -0.1], [0.08, 0.02]], 16), { mi: 0 })
      .add(cyl(0.094, 0.104, 0.27, 18, 1, true), { y: -0.09, mi: 1, c: o.kit.shorts }).add(cyl(0.092, 0.094, 0.02, 18, 1, true), { y: 0.05, mi: 1, c: mixHex(o.kit.shorts, 0xffffff, 0.2) }).build();
    const tm = new T.Mesh(tb, [skinMat, shortsMat]); tm.castShadow = true; tm.receiveShadow = true; th.add(tm);
    const kn = new T.Group(); kn.position.y = -L1; th.add(kn);
    const sb = builder().add(sph(0.05, 12, 10), { y: 0.0, sy: 0.95, mi: 0 })
      .add(lathe([[0.037, -L2 - 0.005], [0.042, -0.3], [0.053, -0.16], [0.055, -0.1], [0.05, -0.06]], 16), { mi: 1, c: sockC }).add(lathe([[0.052, -0.135], [0.056, -0.1], [0.052, -0.062]], 16), { mi: 1, c: bandC })
      .add(lathe([[0.04, -L2 - 0.003], [0.04, -L2 + 0.012]], 14), { mi: 1, c: mixHex(sockC, 0xffffff, 0.15) }).build();
    const sm = new T.Mesh(sb, [skinMat, sockMat]); sm.castShadow = true; sm.receiveShadow = true; kn.add(sm);
    const ft = new T.Group(); ft.position.y = -L2; kn.add(ft);
    const fb = builder().add(sph(0.043, 14, 10), { y: -0.04, z: 0.05, sx: 1.0, sy: 0.85, sz: 2.6, c: bootC }).add(sph(0.04, 10, 8), { y: -0.05, z: 0.128, sx: 1.0, sy: 0.7, sz: 1.2, c: bootC })
      .add(sph(0.04, 10, 8), { y: -0.044, z: -0.04, sx: 0.95, sy: 1.0, sz: 1.1, c: bootC }).add(cyl(0.046, 0.044, 0.045, 14), { y: -0.005, z: -0.01, c: bootAcc2 === 0xf2f3f5 ? bootC : bootC })
      .add(box0(0.094, 0.014, 0.285), { y: -0.0685, z: 0.05, c: 0x0c0d10 }).add(box0(0.01, 0.026, 0.12), { x: sx * 0.043, y: -0.04, z: 0.04, c: bootAcc }).add(box0(0.01, 0.026, 0.12), { x: -sx * 0.043, y: -0.04, z: 0.04, c: bootAcc })
      .add(box0(0.05, 0.004, 0.045), { y: 0.01 - 0.012, z: 0.07, c: 0xffffff }).add(box0(0.05, 0.004, 0.012), { y: -0.003, z: 0.045, c: 0xffffff }).add(box0(0.05, 0.004, 0.012), { y: -0.003, z: 0.085, c: 0xffffff });
    for (const [sxs, zs] of [[-1, -0.04], [1, -0.04], [-1, 0.02], [1, 0.02], [-1, 0.09], [1, 0.09], [-1, 0.15], [1, 0.15]]) fb.add(cyl(0.004, 0.0075, 0.014, 6), { x: sxs * 0.03, y: -0.0775, z: zs, c: 0xdddddd });
    const fm = new T.Mesh(fb.build(), bootMat); fm.castShadow = true; fm.receiveShadow = true; ft.add(fm);
    return { th, kn, ft };
  }
  const lL = leg(-1), lR = leg(1);
  const u = { inner, hips, chest, head, aL, aR, lL, lR, skin, name: o.name, keeper, eyes, pose: new Float32Array(PK.length), blink: hs % 100 / 25, hair: style };
  root.userData = u;
  // every head part is flagged so the first-person ceremony can hide the local player's own head
  head.traverse(m => { m.userData.isHead = true; });
  return root;
}

/* ----------------------------------------------------------------------------- pose model */
const PK = ['hipY', 'ty', 'tx', 'tz', 'hx', 'hy', 'aLx', 'aLz', 'aRx', 'aRz', 'eL', 'eR', 'lLx', 'lRx', 'kLx', 'kRx', 'fLx', 'fRx', 'cy', 'tr'];
const sinPsi = Math.sin, cosPsi = Math.cos;
/** Lowest point of one leg below its pivot (negative number = metres below), from thigh/knee/foot angles. */
function legLow(th, kn, fx) {
  const a1 = -th, a2 = -th - kn, ay = -(L1 * Math.cos(a1) + L2 * Math.cos(a2)), psi = th + kn + fx, c = cosPsi(psi), s = sinPsi(psi);
  return ay + Math.min(-AH * c + 0.06 * s, -AH * c - 0.17 * s);
}
function poseToArr(d, a) {
  d = d || {}; a = a || new Float32Array(PK.length);
  const lL = d.lLx || 0, lR = d.lRx || 0, kL = d.kLx || 0, kR = d.kRx || 0;
  const fL = d.fLx != null ? d.fLx : clamp(-(lL + kL), -0.9, 0.9), fR = d.fRx != null ? d.fRx : clamp(-(lR + kR), -0.9, 0.9);
  a[0] = d.hipY != null ? d.hipY : Math.max(-legLow(lL, kL, fL), -legLow(lR, kR, fR)) + PIV;
  a[1] = d.ty || 0; a[2] = d.tx || 0; a[3] = d.tz || 0; a[4] = d.hx || 0; a[5] = d.hy || 0;
  a[6] = d.aLx || 0; a[7] = d.aLz || 0.08; a[8] = d.aRx || 0; a[9] = d.aRz == null ? 0.08 : d.aRz; a[10] = d.eL || 0.25; a[11] = d.eR || 0.25;
  a[12] = lL; a[13] = lR; a[14] = kL; a[15] = kR; a[16] = fL; a[17] = fR; a[18] = d.cy || 0; a[19] = d.tr || 0; return a;
}
function applyArr(p, a) {
  const u = p.userData; if (a !== u.pose) for (let i = 0; i < PK.length; i++) u.pose[i] = a[i];
  u.hips.position.y = a[0]; u.hips.rotation.set(0, a[1], a[19]); u.chest.rotation.set(a[2], a[18], a[3]); u.head.rotation.set(a[4], a[5], 0);
  u.aL.up.rotation.set(a[6], 0, -a[7]); u.aR.up.rotation.set(a[8], 0, a[9]); u.aL.el.rotation.x = -a[10]; u.aR.el.rotation.x = -a[11];
  u.lL.th.rotation.x = a[12]; u.lR.th.rotation.x = a[13]; u.lL.kn.rotation.x = a[14]; u.lR.kn.rotation.x = a[15]; u.lL.ft.rotation.x = a[16]; u.lR.ft.rotation.x = a[17];
}
function setPose(p, d) { const u = p.userData; poseToArr(d, u.pose); applyArr(p, u.pose); }
/** Blinking, breathing and eye gaze (world point `look` optional). Call once per frame after setPose. */
function animFace(p, t, look) {
  const u = p.userData; if (!u.eyes) return; const ph = (t + u.blink * 1.7) % 4.3, bl = ph < 0.14 ? Math.sin(ph / 0.14 * PI) : 0, br = Math.sin(t * 1.9 + u.blink) * 0.5 + 0.5;
  u.chest.scale.set(1 + br * 0.006, 1 + br * 0.008, 1 + br * 0.012);
  let yaw = 0, pit = 0;
  if (look) { const v = u.head.worldToLocal(look.clone()); yaw = clamp(Math.atan2(v.x, v.z), -0.42, 0.42); pit = clamp(Math.atan2(-v.y, Math.hypot(v.x, v.z)), -0.3, 0.38); }
  for (const e of u.eyes) { e.lid.rotation.x = bl * 1.42 + (pit > 0 ? 0 : 0); e.ball.rotation.set(pit, yaw, 0); }
}

/* ----------------------------------------------------------------------------- 2-bone IK + gait */
function ik(dz, dy, out) {                         // ankle target relative to the thigh pivot (z forward, y down is negative) -> thigh angle (<0 forward) + knee flexion
  let d = Math.hypot(dz, dy); const dm = (L1 + L2) * 0.9995; if (d > dm) { dz *= dm / d; dy *= dm / d; d = dm; } if (d < 0.2) d = 0.2;
  const kn = PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)), beta = Math.atan2(dz, -dy), al = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  out.th = -(beta + al); out.kn = kn; return out;
}
const ankleUp = psi => -Math.min(-AH * Math.cos(psi) + 0.06 * Math.sin(psi), -AH * Math.cos(psi) - 0.17 * Math.sin(psi));   // ankle height above the ground when the foot (pitch psi) rests on it
const smoother = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
/** One leg of the gait. ph in cycles (heel strike at 0), k = run-ness 0 (walk) … 1 (sprint), stride = metres per full cycle, H = thigh-pivot height. Returns {dz, dy, psi}. */
function legAt(ph, k, stride, H) {
  const f = ph - Math.floor(ph), stF = lerp(0.62, 0.36, k), ex = stride * stF * 0.5, S = 0.55 + 0.45 * k;
  const psiHS = -0.30 * S, psiTO = 0.68 * S;
  if (f < stF) {
    const u = f / stF, psi = psiHS * (1 - sstep(0, 0.14, u)) + psiTO * sstep(0.6, 1.0, u);
    return { dz: ex - 2 * ex * u, dy: ankleUp(psi) - H, psi };
  }
  const u = (f - stF) / (1 - stF), e = smoother(u), y0 = ankleUp(psiTO), y1 = ankleUp(psiHS), lift = lerp(0.07, 0.2, k) * Math.pow(Math.sin(PI * u), 0.85);
  const psi = u < 0.55 ? lerp(psiTO, 0.12 * S, smoother(u / 0.55)) : lerp(0.12 * S, psiHS, smoother((u - 0.55) / 0.45));
  return { dz: -ex + 2 * ex * e, dy: lerp(y0, y1, e) + lift - H , psi };
}
const _a = {}, _b = {};
/** Natural gait pose. ph = cycle phase (distance / stride), k = run-ness, stride in metres per cycle. `amp` scales the whole thing (0 = standing). */
function gait(ph, k, stride, amp) {
  amp = amp == null ? 1 : amp; const f = ph - Math.floor(ph), stF = lerp(0.62, 0.36, k), Hm = lerp(0.868, 0.836, k), bn = lerp(0.012, 0.03, k) * amp;
  const H = lerp(0.89, Hm, amp) + bn * Math.cos(4 * PI * (f - stF / 2));
  const A = legAt(ph, k, stride * Math.max(0.05, amp), H), B = legAt(ph + 0.5, k, stride * Math.max(0.05, amp), H);
  ik(A.dz, A.dy, _a); ik(B.dz, B.dy, _b);
  const c = Math.cos(2 * PI * f), s = Math.sin(2 * PI * f), sw = lerp(0.34, 0.9, k) * amp, tx = (0.03 + 0.15 * k) * amp, ty = 0.1 * (0.5 + 0.5 * k) * amp * c;
  return {
    hipY: H + PIV, ty, cy: -ty * 1.5, tx, tr: 0.03 * s * amp, tz: 0.02 * s * amp, hx: -tx * 0.85,
    lLx: _a.th, kLx: _a.kn, fLx: A.psi - _a.th - _a.kn, lRx: _b.th, kRx: _b.kn, fRx: B.psi - _b.th - _b.kn,
    aLx: sw * c, aRx: -sw * c, aLz: 0.09 + 0.07 * k, aRz: 0.09 + 0.07 * k, eL: lerp(0.3, 1.15, k) * amp + 0.25 * (1 - amp) + 0.28 * k * Math.max(0, c), eR: lerp(0.3, 1.15, k) * amp + 0.25 * (1 - amp) + 0.28 * k * Math.max(0, -c)
  };
}
/* ----------------------------------------------------------------------------- penalty kick (instep drive) */
const mixv = (a, b, t) => a + (b - a) * t, c01 = t => clamp(t, 0, 1), easeIO = t => t * t * (3 - 2 * t);
const KICK = { stride: 2.55, k: 0.7, plantDist: 4.5, phase0: 0 }; KICK.phase0 = 0.5 - ((KICK.plantDist / KICK.stride) % 1);   // the standing foot (R) strikes the grass at plantDist, beside the ball
// kicking-foot path in the hip frame [t, z forward, y (relative to the thigh pivot), world foot pitch (toe down +)]
const KF_BACK = [[0, -0.50, -0.74, 0.5], [0.38, -0.64, -0.42, 0.9], [0.70, -0.30, -0.55, 0.9], [0.88, 0.02, -0.70, 0.75], [1, 0.14, -0.73, 0.55]];
const KF_FOLLOW = [[0, 0.14, -0.73, 0.55], [0.10, 0.58, -0.62, 0.9], [0.22, 0.70, -0.45, 0.6], [0.55, 0.30, -0.66, 0.2], [1.0, 0.10, -0.79, 0.0]];
function kf(F, u, out) {                      // non-uniform Catmull-Rom through keyframes
  u = clamp(u, F[0][0], F[F.length - 1][0]); let i = 0; while (i < F.length - 2 && u > F[i + 1][0]) i++;
  const A = F[i], B = F[i + 1], P = F[i - 1], N = F[i + 2], h = B[0] - A[0], t = (u - A[0]) / h, t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
  for (let c = 1; c <= 3; c++) { const mA = P ? (B[c] - P[c]) / (B[0] - P[0]) : (B[c] - A[c]) / h, mB = N ? (N[c] - A[c]) / (N[0] - A[0]) : (B[c] - A[c]) / h; out[c - 1] = h00 * A[c] + h10 * h * mA + h01 * B[c] + h11 * h * mB; }
  return out;
}
const _k = [0, 0, 0], _K = {};
/** p = run-up progress 0…1 (1 = ball contact), s = seconds after contact, dist = metres run so far (drives the gait, so the feet never skate). */
function kickPose(p, s, dist) {
  const ph = (dist || 0) / KICK.stride + KICK.phase0, amp = s > 0 ? 1 : easeIO(c01(p / 0.22)), d = gait(ph, KICK.k, KICK.stride, amp);
  if (s <= 0 && p < 0.84) return d;
  const u = c01((p - 0.84) / 0.16), w = s > 0 ? 1 : easeIO(c01(u / 0.3)), w2 = s > 0 ? 1 : easeIO(u), fol = s > 0 ? easeIO(c01((s - 0.25) / 0.9)) : 0;
  if (s > 0) kf(KF_FOLLOW, s, _k); else kf(KF_BACK, u, _k);
  ik(_k[0], _k[1], _K);
  const lean = s > 0 ? mixv(0.27, 0.06, fol) : mixv(d.tx, 0.27, w2);
  const aw = s > 0 ? mixv(-0.45, 0.4, c01(s / 0.16)) : mixv(d.aLx, -0.45, w2), aw2 = s > 0 ? mixv(0.45, -0.5, c01(s / 0.16)) : mixv(d.aRx, 0.45, w2);
  return {
    hipY: d.hipY - (s > 0 ? 0.012 * (1 - fol) : 0.012 * w2), ty: s > 0 ? mixv(-0.2, 0, fol) : mixv(d.ty, -0.2, w2), cy: s > 0 ? mixv(0.25, 0, fol) : mixv(d.cy, 0.25, w2), tx: lean, tr: mixv(d.tr, -0.04, w2), tz: d.tz * (1 - w2), hx: s > 0 ? mixv(0.3, 0.2, fol) : mixv(d.hx, 0.3, w2),
    lLx: mixv(d.lLx, _K.th, w), kLx: mixv(d.kLx, _K.kn, w), fLx: mixv(d.fLx, _k[2] - _K.th - _K.kn, w), lRx: d.lRx, kRx: d.kRx, fRx: d.fRx,
    aLx: s > 0 ? mixv(aw, 0.05, fol) : aw, aRx: s > 0 ? mixv(aw2, 0.05, fol) : aw2, aLz: s > 0 ? mixv(1.0, 0.14, fol) : mixv(d.aLz, 1.0, w2), aRz: s > 0 ? mixv(1.1, 0.14, fol) : mixv(d.aRz, 1.1, w2), eL: mixv(d.eL, 0.5, w2), eR: mixv(d.eR, 0.5, w2)
  };
}
/** Blend two pose dictionaries (w = 0 → a, 1 → b). */
function blendPose(a, b, w) { const o = {}; for (const k of PK) { const x = a[k], y = b[k]; if (x == null && y == null) continue; o[k] = mixv(x == null ? (k === 'hipY' ? 0.98 : k === 'aLz' || k === 'aRz' ? 0.08 : k === 'eL' || k === 'eR' ? 0.25 : 0) : x, y == null ? (k === 'hipY' ? 0.98 : k === 'aLz' || k === 'aRz' ? 0.08 : k === 'eL' || k === 'eR' ? 0.25 : 0) : y, w); } return o; }

/* ----------------------------------------------------------------------------- idle / reaction poses (same names the scene already uses) */
const poses = {
  idle: t => ({ aLx: Math.sin(t * 1.5) * 0.03, aRx: -Math.sin(t * 1.5) * 0.03, tx: 0.015, ty: Math.sin(t * 0.6) * 0.02 }),
  jog: (t, k = 1) => gait(t * 1.55, 0.35 * k, 2.1, k),
  stand: t => ({ tx: 0.06, hx: 0.22, aLz: 0.14, aRz: 0.14, aLx: 0.05, aRx: 0.05, eL: 0.35, eR: 0.35, lLx: -0.03, lRx: 0.03, tr: Math.sin(t * 0.7) * 0.015, ty: Math.sin(t * 0.5) * 0.03 }),
  celebrate: t => ({ hipY: 0.98 + Math.abs(Math.sin(t * 8)) * 0.18, aLz: 2.5, aRz: 2.5, aLx: 0, aRx: 0, eL: 0.2, eR: 0.2, lLx: 0.35, lRx: -0.1, kLx: 0.6, kRx: 0.2, hx: -0.25, tx: -0.08 }),
  dejected: () => ({ tx: 0.32, hx: 0.5, aLz: 0.05, aRz: 0.05, eL: 0.1, eR: 0.1, lLx: -0.02, lRx: 0.02 }),
  ready: t => ({ tx: 0.2, aLz: 0.9 + Math.sin(t * 2) * 0.05, aRz: 0.9 + Math.sin(t * 2) * 0.05, eL: 0.7, eR: 0.7, lLx: -0.62, lRx: -0.62, kLx: 1.2, kRx: 1.2, aLx: 0.35, aRx: 0.35, hx: -0.12, ty: Math.sin(t * 1.3) * 0.02 }),
  roar: t => ({ hipY: 0.98, aLz: 2.2, aRz: 2.2, eL: 0.4, eR: 0.4, hx: -0.3 + Math.sin(t * 12) * 0.05, tx: -0.1 }),
  whistle: () => ({ aRx: -1.9, aRz: 0.3, eR: 2.2, hx: 0.05 }),
  card: () => ({ aRx: 0, aRz: 2.9, eR: 0.1 }),
  varSign: () => ({ aLx: -1.3, aRx: -1.3, aLz: 0.5, aRz: 0.5, eL: 1.9, eR: 1.9 }),
};

window.PenPeople = { make: makePerson, setPose, poseToArr, applyArr, animFace, blob, gait, kickPose, blendPose, ik, poses, PK, KICK, setTier(t, an) { Q.tier = t; if (an) Q.aniso = an; }, L1, L2, AH, PIV, ctex, hash, rng, builder };
})();
