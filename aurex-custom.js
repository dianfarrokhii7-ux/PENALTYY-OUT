/* PLAYER CUSTOMIZE: menu panel with live 3D preview. Saved in this browser and sent to the server so everyone sees it. */
(function () {
'use strict';
const KEY = 'aurexLook', $ = s => document.querySelector(s);
let look = {}; try { look = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) {}
const TABS = {
  Shirt: [['name', 'Name on back', 'text'], ['num', 'Number (1–99)', 'number'], ['kit', 'Custom kit', 'sel', [['', 'Team kit'], ['1', 'My colours']]], ['shirt', 'Pattern', 'sel', [['plain', 'Plain'], ['stripes', 'Stripes'], ['hoops', 'Hoops'], ['band', 'Bands']]], ['c1', 'Shirt colour', 'color', '#d5122f'], ['c2', 'Second colour', 'color', '#ffffff'], ['shorts', 'Shorts', 'color', '#15171d'], ['socks', 'Socks', 'color', '#d5122f'], ['sleeve', 'Sleeves', 'sel', [['', 'Short'], ['long', 'Long']]]],
  Face: [['skin', 'Skin', 'sw', ['#f1c7a0', '#eab897', '#e0ac84', '#c68642', '#9a6a45', '#70482c', '#4e3020']], ['eye', 'Eye colour', 'sw', ['#4a2f1a', '#2a1a10', '#6a4a2a', '#3b5f7a', '#2f8fd0', '#5d7d3a', '#7d858c', '#b0761f']], ['style', 'Hair style', 'sel', [['buzz', 'Buzz'], ['short', 'Short'], ['quiff', 'Quiff'], ['curly', 'Curly'], ['long', 'Long'], ['mohawk', 'Mohawk'], ['bun', 'Bun'], ['bald', 'Bald']]], ['hair', 'Hair colour', 'sw', ['#0b0b0b', '#2a1a10', '#4a3320', '#9a7a44', '#e3c77a', '#a8401c', '#9b9b9e', '#2d5bff', '#ff3d8b']], ['beard', 'Beard', 'sel', [['0', 'Clean'], ['1', 'Stubble'], ['2', 'Full beard'], ['3', 'Moustache'], ['4', 'Goatee']]], ['beardC', 'Beard colour', 'color', '#2a1a10'], ['brow', 'Eyebrow colour', 'color', '#2a1a10']],
  Body: [['height', 'Height', 'range', [0.95, 1.06]], ['build', 'Build', 'range', [0.9, 1.14]]],
  Gear: [['boot', 'Boots', 'sw', ['#14161c', '#f2f3f5', '#c6ff00', '#ff6a00', '#2d5bff', '#ff3d8b', '#d4af37']], ['glove', 'Keeper gloves', 'sw', ['#f3f5f8', '#14161c', '#c6ff00', '#ff6a00', '#2d5bff']], ['band', 'Headband', 'sw', ['none', '#ffffff', '#14161c', '#d5122f', '#2d5bff']], ['wrist', 'Wristbands', 'sw', ['none', '#ffffff', '#14161c', '#d5122f', '#c6ff00']], ['captain', 'Captain armband', 'sel', [['', 'No'], ['1', 'Yes']]]]
};
const col = v => parseInt(v.slice(1), 16);
const BASE = { skin: '#e0ac84', eye: '#4a2f1a', style: 'short', hair: '#2a1a10', beard: '0', beardC: '#2a1a10', brow: '#2a1a10', boot: '#14161c', glove: '#f3f5f8', band: 'none', wrist: 'none' };
if (Object.keys(look).length) look = { ...BASE, ...look };
window.AurexLook = { get: () => look, onSave: null };
function open() {
  if (document.getElementById('cz')) return;
  const el = document.createElement('div'); el.id = 'cz';
  el.innerHTML = '<header><h2><small>AUREX ELITE</small>PLAYER CUSTOMIZE</h2><button id="czN">🎲 Random</button><button id="czR">Reset</button><button id="czX">Cancel</button><button id="czS" class="gold">Save</button></header><div class="stage"><canvas></canvas><div class="views"></div></div><aside><div class="tabs"></div><div class="body"></div></aside>';
  document.body.appendChild(el);
  const d = { ...BASE, ...look }; let tab = 'Shirt', view = 'Body', person = null, yaw = 0.4, drag = null, raf = 0, timer = 0, R = null, scene, cam;
  const cv = el.querySelector('canvas');
  try {
    R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); R.outputEncoding = THREE.sRGBEncoding; R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334466, 0.8)); const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(2, 3, 4); scene.add(sun);
  } catch (_) {}
  function build() {
    if (!R) return; if (person) { scene.remove(person); person.traverse(m => { if (m.geometry) m.geometry.dispose(); }); }
    const kit = d.kit ? { shirt: d.shirt || 'plain', c: [d.c1 || '#d5122f', d.c2 || '#ffffff'], trim: d.c2 || '#ffffff', shorts: col(d.shorts || '#15171d'), socks: col(d.socks || '#d5122f') } : { shirt: 'plain', c: ['#1d3fbf', '#ffffff'], trim: '#ffffff', shorts: 0x15171d, socks: 0x1d3fbf };
    person = PenPeople.make({ name: d.name || 'PLAYER', num: d.num || 10, kit, numColor: parseInt(kit.c[0].slice(1, 3), 16) * 0.3 + parseInt(kit.c[0].slice(3, 5), 16) * 0.59 + parseInt(kit.c[0].slice(5), 16) * 0.11 > 150 ? '#10204a' : '#ffffff', look: d });
    person.traverse(m => { [].concat(m.material || []).forEach(x => { if (x.map) { x.map.encoding = THREE.sRGBEncoding; x.map.needsUpdate = true; } }); });
    scene.add(person);
  }
  function frame(t) {
    raf = requestAnimationFrame(frame); if (!R || !person) return;
    const w = cv.clientWidth, h = cv.clientHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    PenPeople.setPose(person, PenPeople.poses.idle(t / 1000)); PenPeople.animFace(person, t / 1000); person.rotation.y = yaw;
    const face = view === 'Face', back = view === 'Back', y = face ? 1.74 * (d.height || 1) : back ? 1.35 : 0.98; cam.position.set(0, y, face ? 1.15 : back ? 2.7 : Math.max(4.4, 2.6 / cam.aspect)); cam.lookAt(0, y, 0); R.render(scene, cam);
  }
  const make = (tag, parent, text) => { const n = document.createElement(tag); if (text != null) n.textContent = text; parent.appendChild(n); return n; };
  const look_at = v => { view = v; yaw = v === 'Back' ? Math.PI : v === 'Face' ? 0 : 0.4; };
  const ICON = { Shirt: '👕', Face: '🙂', Body: '📏', Gear: '👟' };
  function ui() {
    const T = el.querySelector('.tabs'), B = el.querySelector('.body'), V = el.querySelector('.views'); T.textContent = ''; B.textContent = ''; V.textContent = '';
    Object.keys(TABS).forEach(k => { const b = make('button', T, ICON[k] + ' ' + k); b.className = k === tab ? 'on' : ''; b.onclick = () => { tab = k; look_at(k === 'Face' ? 'Face' : 'Body'); ui(); }; });
    ['Body', 'Face', 'Back'].forEach(v => { const b = make('button', V, v); b.className = v === view ? 'on' : ''; b.onclick = () => { look_at(v); ui(); }; });
    const set = (k, v) => { d[k] = v; if (/^(c1|c2|shorts|socks|shirt)$/.test(k)) d.kit = '1'; clearTimeout(timer); timer = setTimeout(build, 120); };
    TABS[tab].forEach(([k, label, type, opt]) => {
      const card = make('div', B); card.className = 'card'; make('label', card, label);
      if (type === 'sw' || type === 'sel') {
        const row = make('div', card); row.className = 'r';
        (type === 'sw' ? opt.map(c => [c, c === 'none' ? '✕' : '']) : opt).forEach(([v, n]) => {
          const b = make('button', row, n), on = (d[k] || (type === 'sel' ? opt[0][0] : '')) === v;
          b.className = (type === 'sw' ? 'sw ' : '') + (on ? 'on' : ''); if (type === 'sw' && v !== 'none') { b.style.background = v; b.title = v; }
          b.onclick = () => { set(k, v); const y = B.scrollTop; ui(); B.scrollTop = y; };
        });
        if (type === 'sw' && !/band|wrist/.test(k)) { const c = make('input', row); c.type = 'color'; c.title = 'Any colour'; c.value = d[k] || opt[0]; c.oninput = () => set(k, c.value); }
        return;
      }
      const i = make('input', card); i.type = type;
      if (type === 'range') { i.min = opt[0]; i.max = opt[1]; i.step = 0.01; }
      if (k === 'name') { i.maxLength = 12; i.placeholder = 'YOUR NAME'; }
      i.value = d[k] != null ? d[k] : type === 'color' ? opt : type === 'range' ? 1 : '';
      i.onfocus = () => { if (k === 'name' || k === 'num') { look_at('Back'); el.querySelectorAll('.views button').forEach(b => { b.className = b.textContent === 'Back' ? 'on' : ''; }); } };
      i.oninput = () => set(k, k === 'num' ? i.value.replace(/\D/g, '').slice(0, 2) : i.value);
    });
  }
  const close = () => { cancelAnimationFrame(raf); clearTimeout(timer); if (R) { R.dispose(); R.forceContextLoss(); } el.remove(); };
  cv.onpointerdown = e => { drag = e.clientX; cv.setPointerCapture(e.pointerId); }; cv.onpointerup = () => { drag = null; };
  cv.onpointermove = e => { if (drag != null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX; } };
  el.addEventListener('keydown', e => e.stopPropagation());
  el.querySelector('#czX').onclick = close;
  el.querySelector('#czN').onclick = () => { const any = a => a[Math.random() * a.length | 0]; TABS.Face.concat(TABS.Gear).forEach(([k, , type, opt]) => { if (type === 'sw') d[k] = any(opt); else if (type === 'sel') d[k] = any(opt)[0]; }); ui(); build(); };
  el.querySelector('#czR').onclick = () => { Object.keys(d).forEach(k => delete d[k]); Object.assign(d, BASE); ui(); build(); };
  el.querySelector('#czS').onclick = () => { look = { ...d }; try { localStorage.setItem(KEY, JSON.stringify(look)); } catch (_) {} if (window.AurexLook.onSave) window.AurexLook.onSave(look); close(); };
  ui(); build(); raf = requestAnimationFrame(frame);
}
const at = $('#bQuick');
if (at) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn big alt'; b.textContent = '👕 PLAYER CUSTOMIZE'; b.onclick = open; at.parentNode.insertBefore(b, at); }
// opened straight from the Championship page
if (at && location.hash === '#customize') { history.replaceState(null, '', location.pathname + location.search); open(); }
})();
