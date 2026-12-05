// Browser smoke test of the match page (HUD, lobby, VAR overlay, end screen) with a fake socket and a stubbed three.js.
// Real three.js comes from a CDN in production and is not available offline, so the 3D drawing itself is not rendered here.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const ROOT = path.join(__dirname, '..', '..'), OUT = process.argv[2] || '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
const FAKE_IO = `window.__emitted=[];window.io=function(){const h={};const s={on(ev,f){(h[ev]=h[ev]||[]).push(f)},emit(ev,d){window.__emitted.push([ev,d]);if(ev==='ping:t'&&typeof d==='function')d(Date.now());},close(){}};window.__fire=(ev,d)=>(h[ev]||[]).forEach(f=>f(d));setTimeout(()=>window.__fire('connect'),10);return s;};`;
const STUB = `(function(){const mk=()=>{const f=function(){};const p=new Proxy(f,{get(t,k){if(typeof k==='string'&&Object.prototype.hasOwnProperty.call(t,k))return t[k];if(k===Symbol.toPrimitive)return()=>0;if(k==='then')return undefined;if(k==='length')return 0;return p},set(t,k,v){t[k]=v;return true},apply(){return p},construct(){return p}});return p};window.THREE=new Proxy({},{get(t,k){return k==='REVISION'?'128':mk()}});})();`;
const map = { '/aurex-pen-physics.js': 'aurex/pen-physics.js', '/aurex-fp-intro.js': 'aurex-fp-intro.js', '/aurex-pen': 'aurex-pen.html' };
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0]; if (u === '/socket.io/socket.io.js') return res.writeHead(200, { 'content-type': 'application/javascript' }).end(FAKE_IO);
  if (u.startsWith('/api/')) return res.writeHead(404).end();
  const f = path.join(ROOT, map[u] || u.slice(1)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end();
  const ext = path.extname(f), type = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp' }[ext] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type }).end(fs.readFileSync(f));
});
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const exe = fs.readdirSync('/opt/pw-browsers').filter(d => d.startsWith('chromium-'))[0];
  const browser = await chromium.launch({ executablePath: undefined, args: ['--no-sandbox'] }).catch(() => chromium.launch({ args: ['--no-sandbox'] }));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  await page.goto(`http://localhost:${port}/aurex-pen`); await page.waitForTimeout(300);
  const fire = (ev, d) => page.evaluate(([e, x]) => window.__fire(e, x), [ev, d]);
  const shot = async n => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };

  const team = (id, name, club) => ({ id, name, teamCode: 'AX-000' + id, hasLogo: false, club });
  const mem = (id, name) => ({ userId: id, username: name, on: true, ready: true });
  const P0 = { members: [mem(1, 'amir_a1'), mem(3, 'amir_a2')], on: true, ready: true, yellow: 0, team: team(1, 'Alpha FC', { id: 'barcelona', short: 'FCB', colors: ['#a50044', '#004d98'] }) };
  const P1 = { members: [mem(2, 'bita_b1'), mem(4, 'bita_b2')], on: true, ready: true, yellow: 0, team: team(2, 'Bravo FC', { id: 'psg', short: 'PSG', colors: ['#0b2a5c', '#d8213a'] }) };
  const ok = (c, m) => { if (!c) errors.push('FAIL: ' + m); };
  await fire('hello', { user: { id: 1, username: 'amir_a1' }, team: P0.team, ts: Date.now() });
  await fire('joined', { you: 0, uid: 1, code: 'K7QPX', room: { code: 'K7QPX', phase: 'lobby', league: false, players: [P0, P1] }, ts: Date.now() });
  // the ceremony is already 30% over when this client gets it (late / slow connection): it must land on the right second, not start from zero
  const dur = 100000, introAt = Date.now() - 30000;
  await fire('match:start', { matchId: 'm1', league: false, stage: 'friendly', first: 0, players: [P0, P1], introMs: dur, room: {}, fp: { v: 1, introAt, introMs: dur, openers: { shooter: 1, keeper: 2 } }, ts: Date.now() });
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => ({ fp: !document.getElementById('fp').classList.contains('hide'), hud: !document.getElementById('hud').classList.contains('hide'), prog: parseFloat(document.getElementById('fpProg').firstElementChild.style.width), cap: document.getElementById('fpCapA').textContent, me: document.getElementById('fp').classList.contains('me') }));
  ok(st.fp && !st.hud && st.me, 'first-person ceremony is on, scoreboard hidden: ' + JSON.stringify(st)); ok(st.prog > 29 && st.prog < 40, 'late join lands at ~30%: ' + st.prog); ok(/WALK|TUNNEL|PLAYERS/i.test(st.cap), 'caption of the tunnel/walk-out: ' + st.cap);
  await page.screenshot({ path: path.join(OUT, 'fp-1.png') });
  // head input does not throw and no movement key does anything
  await page.mouse.move(400, 300); await page.mouse.down(); await page.mouse.move(520, 340); await page.mouse.up(); await page.keyboard.down('KeyW'); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(200); await page.keyboard.up('ArrowLeft'); await page.keyboard.up('KeyW');
  ok(!(await page.evaluate(() => window.__emitted.some(e => ['kin', 'shoot', 'dive'].includes(e[0])))), 'no movement / game input is sent during the ceremony');
  // SKIP jumps to the positions, AUTO-LOOK toggles
  await page.keyboard.press('KeyG'); ok((await page.textContent('#fpAuto')).includes('OFF'), 'auto-look toggles'); await page.keyboard.press('KeyK'); await page.waitForTimeout(300);
  ok((await page.evaluate(() => parseFloat(document.getElementById('fpProg').firstElementChild.style.width))) > 88, 'skip → positions');
  // the first turn ends the ceremony: input off, normal HUD and controls
  const now = Date.now();
  await fire('turn', { k: 1, shooter: 0, keeper: 1, shooterUser: 1, keeperUser: 2, shooterName: 'amir_a1', keeperName: 'bita_b1', retake: 0, round: { sudden: false, number: 1, of: 5 }, whistleAt: now + 1600, deadline: now + 26000, kicks: [0, 0], goals: [0, 0], log: [[], []], first: 0, cards: [0, 0], ts: now });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.getElementById('fp').classList.contains('hide') && !document.getElementById('hud').classList.contains('hide')), 'ceremony over: first-person UI gone, HUD back');
  await page.screenshot({ path: path.join(OUT, 'fp-2.png') });
  // reconnect in the middle of the ceremony (sync) resumes it
  await fire('sync', { you: 0, uid: 1, room: { code: 'K7QPX', phase: 'intro', players: [P0, P1] }, phase: 'intro', matchId: 'm1', league: false, stage: 'friendly', kicks: [0, 0], goals: [0, 0], log: [[], []], first: 0, cards: [0, 0], turn: null, fp: { v: 1, introAt: Date.now() - 50000, introMs: dur, openers: { shooter: 1, keeper: 2 } }, introMs: dur, introLeftMs: 50000, ts: Date.now() });
  await page.waitForTimeout(400); const p2 = await page.evaluate(() => [!document.getElementById('fp').classList.contains('hide'), parseFloat(document.getElementById('fpProg').firstElementChild.style.width)]);
  ok(p2[0] && p2[1] > 49 && p2[1] < 58, 'reconnect resumes at ~50%: ' + p2);
  await fire('end', { winner: 0, result: 'A', reason: 'normal', league: false, table: [3, 2], actual: [3, 2], saved: true, kicks: [5, 5], goals: [3, 2], log: [[], []], first: 0, ts: Date.now() }); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.getElementById('fp').classList.contains('hide')), 'match end closes the ceremony');
  await browser.close(); srv.close();
  if (errors.length) { console.error('UI ERRORS:\n' + errors.join('\n')); process.exit(1); }
  console.log('fp ui ok');
})().catch(e => { console.error(e); process.exit(1); });
