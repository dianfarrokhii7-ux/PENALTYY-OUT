'use strict';
// Business rules. Everything here runs on the server; the browser is never trusted.
const C = require('./crypto');
const V = require('./validate');
const { err } = require('./errors');
const Rules = require('./pen-rules');
const Elite = require('./elite-seed');
const nodeCrypto = require('crypto');

const SESSION_MS = 30 * 24 * 3600 * 1000;
const MIN = 60e3, HOUR = 3600e3;

function createLimiter() {
  const hits = new Map();
  const t = setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, MIN);
  if (t.unref) t.unref();
  return {
    hit(key, max, windowMs) {
      const now = Date.now(); let e = hits.get(key);
      if (!e || e.reset <= now) { e = { n: 0, reset: now + windowMs }; hits.set(key, e); }
      if (++e.n > max) throw err(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes and try again.', { retryAfter: Math.ceil((e.reset - now) / 1000) });
    },
    clear(key) { hits.delete(key); },
  };
}

const publicUser = u => ({ id: u.id, username: u.username, role: u.role, status: u.status, createdAt: u.createdAt });
const teamView = (t, { secret } = {}) => {
  const cap = t.members.find(m => m.userId === t.captainId);
  return { id: t.id, name: t.name, teamCode: t.teamCode, status: t.status, captainId: t.captainId, captain: cap ? cap.username : null,
    members: t.members, hasLogo: t.hasLogo, createdAt: t.createdAt,
    ...(secret ? { rejectReason: t.rejectReason, suspendReason: t.suspendReason, decidedAt: t.decidedAt } : {}) };
};
const LIVE = new Set(['approved', 'active']);

function createCore({ store, env = process.env }) {
  const limiter = createLimiter();
  const DUMMY = C.hashSecret('timing-equalizer-not-a-real-password');
  const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  async function newSession(user, ua) {
    const token = C.randomToken();
    await store.createSession({ userId: user.id, tokenHash: C.sha256(token), expiresAt: new Date(Date.now() + SESSION_MS), userAgent: String(ua || '').slice(0, 200) });
    return { token, user: publicUser(user) };
  }
  async function authenticate(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const hash = C.sha256(token);
    const s = await store.getSession(hash);
    if (!s) return null;
    if (s.user.status !== 'active') { await store.deleteSession(hash); return null; }
    return { user: s.user, tokenHash: hash };
  }
  const audit = (actor, action, targetType, targetId, detail) => store.addAudit({ actorId: actor.id, action, targetType, targetId, detail });
  function assertOwner(actor) { if (!actor || actor.role !== 'OWNER' || actor.status !== 'active') throw err(403, 'FORBIDDEN', 'Owner access required.'); }

  // ---------- accounts ----------
  async function register(ip, ua, b) {
    limiter.hit('reg:' + ip, 10, HOUR);
    const name = V.username(b.username); V.password(b.password, name);
    if (b.password !== b.confirmPassword) throw err(400, 'PASSWORD_MISMATCH', 'Passwords do not match.', { field: 'confirmPassword' });
    const recoveryCode = C.makeRecoveryCode();
    const [passHash, recoveryHash] = await Promise.all([C.hashSecret(b.password), C.hashSecret(C.normRecovery(recoveryCode))]);
    let user;
    try { user = await store.createUser({ username: name, passHash, recoveryHash }); }
    catch (e) { if (e.code === 'DUP_USER') throw err(409, 'USERNAME_TAKEN', 'That username is already taken.', { field: 'username' }); throw e; }
    const s = await newSession(user, ua);
    return { ...s, recoveryCode }; // role is always PLAYER here – nothing in the request can change that
  }
  async function login(ip, ua, b) {
    const name = str(b.username, 40).toLowerCase();
    limiter.hit('login:ip:' + ip, 40, 15 * MIN);
    if (name) limiter.hit('login:u:' + name, 8, 15 * MIN);
    const user = name && typeof b.password === 'string' && b.password.length <= 128 ? await store.getUserByUsername(name) : null;
    const ok = await C.verifySecret(typeof b.password === 'string' ? b.password.slice(0, 128) : '', user ? user.passHash : await DUMMY);
    if (!user || !ok) throw err(401, 'INVALID_CREDENTIALS', 'Wrong username or password.');
    if (user.status !== 'active') throw err(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact the tournament owner.');
    limiter.clear('login:u:' + name);
    return newSession(user, ua);
  }
  const logout = tokenHash => store.deleteSession(tokenHash);
  async function me(user) {
    const team = await store.getLatestTeamForUser(user.id);
    return { user: publicUser(user), team: team ? teamView(team, { secret: true }) : null };
  }
  async function changePassword(user, tokenHash, b) {
    limiter.hit('chpw:' + user.id, 8, 15 * MIN);
    if (!(await C.verifySecret(String(b.oldPassword || '').slice(0, 128), user.passHash))) throw err(403, 'WRONG_PASSWORD', 'Current password is wrong.', { field: 'oldPassword' });
    V.password(b.newPassword, user.username);
    if (b.newPassword !== b.confirmPassword) throw err(400, 'PASSWORD_MISMATCH', 'Passwords do not match.', { field: 'confirmPassword' });
    await store.updateUser(user.id, { passHash: await C.hashSecret(b.newPassword) });
    await store.deleteUserSessions(user.id, tokenHash); // sign out every other device
    return { ok: true };
  }
  async function recover(ip, b) {
    const name = str(b.username, 40).toLowerCase();
    limiter.hit('rec:ip:' + ip, 10, HOUR); limiter.hit('rec:u:' + name, 5, HOUR);
    const fail = () => err(400, 'INVALID_RECOVERY', 'Username or recovery code is not correct.');
    const user = name ? await store.getUserByUsername(name) : null;
    const ok = await C.verifySecret(C.normRecovery(b.recoveryCode).slice(0, 32), user ? user.recoveryHash : await DUMMY);
    if (!user || !ok) throw fail();
    V.password(b.newPassword, user.username);
    if (b.newPassword !== b.confirmPassword) throw err(400, 'PASSWORD_MISMATCH', 'Passwords do not match.', { field: 'confirmPassword' });
    const recoveryCode = C.makeRecoveryCode(); // single use: a fresh code replaces the one just spent
    await store.updateUser(user.id, { passHash: await C.hashSecret(b.newPassword), recoveryHash: await C.hashSecret(C.normRecovery(recoveryCode)) });
    await store.deleteUserSessions(user.id);
    limiter.clear('rec:u:' + name);
    return { ok: true, recoveryCode };
  }

  // ---------- owner bootstrap (one-shot, server-side key) ----------
  async function bootstrapOwner(ip, user, b) {
    const key = env.AUREX_OWNER_KEY;
    if (!key || key.length < 24) throw err(404, 'NOT_FOUND', 'Not found.');
    if ((await store.countOwners()) > 0) throw err(404, 'NOT_FOUND', 'Not found.'); // closed for good once an owner exists
    limiter.hit('boot:ip:' + ip, 5, HOUR); limiter.hit('boot:u:' + user.id, 5, HOUR);
    if (typeof b.key !== 'string' || !C.safeEqual(b.key, key)) throw err(403, 'BAD_KEY', 'That activation key is not valid.');
    if (!(await store.claimOwner(user.id))) throw err(404, 'NOT_FOUND', 'Not found.');
    await store.addAudit({ actorId: user.id, action: 'owner.bootstrap', targetType: 'user', targetId: user.id });
    return { ok: true, role: 'OWNER' };
  }

  // ---------- teams (player side) ----------
  async function registerTeam(user, b) {
    limiter.hit('team:' + user.id, 12, HOUR);
    const name = V.teamName(b.name), tpw = V.teamPassword(b.teamPassword), logo = V.logo(b.logo);
    if (str(b.player1Username, 40).toLowerCase() !== user.username.toLowerCase()) throw err(400, 'PLAYER1_MUST_BE_YOU', 'Player 1 must be your own account.', { field: 'player1Username' });
    const p2name = V.username(b.player2Username);
    if (p2name.toLowerCase() === user.username.toLowerCase()) throw err(400, 'SAME_PLAYER', 'A team needs two different players.', { field: 'player2Username' });
    const p2 = await store.getUserByUsername(p2name);
    if (!p2 || p2.status !== 'active') throw err(404, 'PLAYER2_NOT_FOUND', 'Player 2 does not have an active AUREX account.', { field: 'player2Username' });
    if (await store.getActiveTeamForUser(user.id)) throw err(409, 'ALREADY_IN_TEAM', 'You already belong to a team.');
    if (await store.getActiveTeamForUser(p2.id)) throw err(409, 'PLAYER2_BUSY', 'Player 2 already belongs to another team.', { field: 'player2Username' });
    try {
      const t = await store.createTeam({ name, passHash: await C.hashSecret(tpw), logo, createdBy: user.id, memberIds: [user.id, p2.id] });
      return teamView(t, { secret: true });
    } catch (e) {
      if (e.code === 'DUP_TEAM') throw err(409, 'TEAM_NAME_TAKEN', 'That team name is already in use.', { field: 'name' });
      if (e.code === 'MEMBER_BUSY') throw err(409, 'ALREADY_IN_TEAM', 'One of the players already belongs to a team.');
      throw e;
    }
  }
  async function publicTeams() { return (await store.listTeams()).filter(t => LIVE.has(t.status)).map(t => teamView(t)); }
  async function teamLogo(user, id) {
    const t = await store.getTeamById(id); if (!t || !t.hasLogo) return null;
    const allowed = LIVE.has(t.status) || (user && (user.role === 'OWNER' || t.members.some(m => m.userId === user.id)));
    return allowed ? store.getLogo(id) : null;
  }
  async function setCaptainByTeam(user, b) {
    limiter.hit('cap:' + user.id, 6, 15 * MIN);
    const t = await store.getActiveTeamForUser(user.id);
    if (!t || t.status === 'rejected') throw err(404, 'NO_TEAM', 'You are not on a team.');
    if (t.captainId !== user.id) throw err(403, 'NOT_CAPTAIN', 'Only the current captain can hand over the armband.');
    if (!(await C.verifySecret(String(b.teamPassword || '').slice(0, 64), await store.getTeamPassHash(t.id)))) throw err(403, 'WRONG_TEAM_PASSWORD', 'Team password is wrong.', { field: 'teamPassword' });
    const target = t.members.find(m => m.userId === +b.userId);
    if (!target) throw err(400, 'NOT_A_MEMBER', 'Pick a member of your team.');
    return teamView(await store.updateTeam(t.id, { captainId: target.userId }), { secret: true });
  }

  // ---------- AUREX football club selection ----------
  async function footballClubs() {
    const rows = await store.listFootballClubs();
    return rows.map(c => ({ ...c, status: c.selectedByTeamId ? 'Selected' : 'Available' }));
  }
  async function selectFootballClub(user, clubId) {
    if (!['barcelona','realmadrid','psg','atletico'].includes(clubId)) throw err(400,'INVALID_CLUB','Choose one of the available football clubs.');
    const team = await store.getActiveTeamForUser(user.id);
    if (!team || !['approved','active','suspended'].includes(team.status)) throw err(403,'TEAM_NOT_READY','Your AUREX team must be approved before selecting a football club.');
    if (team.captainId !== user.id) throw err(403,'NOT_CAPTAIN','Only your team captain can select the football club.');
    const result = await store.selectFootballClub(team.id,clubId,user.id);
    if (result.kind==='TAKEN') throw err(409,'CLUB_TAKEN','This football club is already selected by another AUREX team.');
    if (result.kind==='NOT_CAPTAIN') throw err(403,'NOT_CAPTAIN','Only your team captain can select the football club.');
    if (result.kind==='BAD_STATUS') throw err(403,'TEAM_NOT_READY','Your team is not eligible to select a football club.');
    if (result.kind==='SUSPENDED') throw err(403,'TEAM_SUSPENDED','A suspended team cannot change its football club.');
    if (result.kind==='NO_TEAM') throw err(404,'NO_TEAM','AUREX team not found.');
    await audit(user,'club.select','team',team.id,{footballClubId:clubId});
    return {ok:true,clubId,selection:await store.getClubSelection(team.id)};
  }
  async function myFootballClub(user) {
    const team=await store.getActiveTeamForUser(user.id);
    return team?{teamId:team.id,club:await store.getClubSelection(team.id)}:null;
  }

  // ---------- AUREX penalty league: schedule, table, play-offs ----------
  const CUP_TEAM_OK = ['approved', 'active', 'suspended'];
  const teamLite = t => (t ? { id: t.id, name: t.name, teamCode: t.teamCode || null, hasLogo: !!t.hasLogo } : null);
  const parseWhen = v => {
    if (v == null || v === '') return null;
    const d = typeof v === 'string' ? new Date(v) : null;
    if (!d || isNaN(+d) || d.getFullYear() < 2020 || d.getFullYear() > 2100) throw err(400, 'INVALID_TIME', 'Pick a valid date and time.', { field: 'scheduledAt' });
    return d.toISOString();
  };
  async function rankLeague(L) {                       // final league ranking of the teams that entered the league
    const teams = await store.listTeams(), byId = new Map(teams.map(t => [t.id, t]));
    const rawRows = Rules.computeStandings((L.teams || []).map(id => byId.get(id)).filter(Boolean).map(teamLite), await store.allLeaguePenMatches());
    const rows = Elite.applyEliteTable(rawRows) || rawRows;
    return { rows, byId, ranked: rows.map(r => r.teamId), rankOf: new Map(rows.map(r => [r.teamId, r.rank])) };
  }
  async function addFixture(stage, a, b, when) {
    for (let i = 0; i < 25; i++) {
      const r = await store.createPenFixture({ stage, teamA: a, teamB: b, scheduledAt: when, roomCode: Rules.makeFixtureCode() });
      if (r.kind !== 'DUP_CODE') return r;
    }
    throw err(500, 'CODE_FAILED', 'Could not pick a free room code. Try again.');
  }
  /** Advances the top-four, home-and-away knock-out. Aggregate goals decide each tie. */
  async function doAdvance() {
    let L = await store.getPenLeague();
    let fx = await store.listPenFixtures();
    const hasNewKnockout = fx.some(f => /^(semi[12][ab]|final[ab]|third[ab])$/.test(f.stage));
    let upgradedFinished = false;
    // Upgrade an already-finished/old-format cup in place: keep every league result and table point.
    if (L.phase === 'finished' && !hasNewKnockout) {
      const lf = fx.filter(f => f.stage === 'league');
      if (lf.length && lf.every(f => f.matchId)) { await store.setPenLeaguePhase('playoffs', null); L = await store.getPenLeague(); upgradedFinished = true; }
    }
    if (L.phase !== 'league' && L.phase !== 'playoffs') return L;
    const n = (L.teams || []).length; if (!Rules.LEAGUE_SIZES.includes(n)) return L;
    if (L.phase === 'league') {
      const lf = fx.filter(f => f.stage === 'league');
      if (lf.length < Rules.leagueMatchCount(n) || lf.some(f => !f.matchId)) return L;
      const { ranked } = await rankLeague(L);
      for (const [i, pair] of Rules.semiPairs(ranked).entries()) {
        const [a,b] = pair; await addFixture(`semi${i+1}a`, a, b, null); await addFixture(`semi${i+1}b`, b, a, null);
      }
      await store.setPenLeaguePhase('playoffs', null); return store.getPenLeague();
    }
    // A cup already in the old one-legged play-off phase is upgraded without touching its table.
    if (!fx.some(f => /^(semi[12][ab])$/.test(f.stage)) && (upgradedFinished || fx.some(f => f.stage === 'semi' || f.stage === 'final'))) {
      const { ranked } = await rankLeague(L);
      for (const [i, pair] of Rules.semiPairs(ranked).entries()) { const [a,b] = pair; await addFixture(`semi${i+1}a`,a,b,null); await addFixture(`semi${i+1}b`,b,a,null); }
      return store.getPenLeague();
    }
    const { ranked, rankOf } = await rankLeague(L);
    const tieWinner = (stages, pair) => {
      const legs = fx.filter(f => stages.includes(f.stage) && Rules.pairKey(f.teamA,f.teamB) === Rules.pairKey(pair[0],pair[1]));
      if (legs.length !== 2 || legs.some(f => !f.matchId)) return null;
      const totals = new Map([[pair[0],0],[pair[1],0]]);
      for (const f of legs) { const m = f.match; if (!m) continue; totals.set(m.teamA, (totals.get(m.teamA)||0) + m.goalsA); totals.set(m.teamB, (totals.get(m.teamB)||0) + m.goalsB); }
      const x=totals.get(pair[0]), y=totals.get(pair[1]);
      return x === y ? ((rankOf.get(pair[0])||99) < (rankOf.get(pair[1])||99) ? pair[0] : pair[1]) : (x > y ? pair[0] : pair[1]);
    };
    const pairs = Rules.semiPairs(ranked);
    const winners = pairs.map((p,i) => tieWinner([`semi${i+1}a`,`semi${i+1}b`],p));
    if (winners.every(Boolean) && !fx.some(f => f.stage === 'finala')) {
      const [a,b] = Rules.finalPair(ranked,winners);
      await addFixture('finala',a,b,null); await addFixture('finalb',b,a,null);
      const losers = pairs.map((p,i) => p.find(id => id !== winners[i]));
      await addFixture('thirda',losers[0],losers[1],null); await addFixture('thirdb',losers[1],losers[0],null);
      return store.getPenLeague();
    }
    if (fx.some(f => f.stage === 'finala') && fx.filter(f => ['finala','finalb','thirda','thirdb'].includes(f.stage)).length === 4 && fx.filter(f => ['finala','finalb','thirda','thirdb'].includes(f.stage)).every(f => f.matchId)) {
      const fw = tieWinner(['finala','finalb'],[fx.find(f=>f.stage==='finala').teamA,fx.find(f=>f.stage==='finala').teamB]);
      if (fw) await store.setPenLeaguePhase('finished',fw);
    }
    return store.getPenLeague();
  }
  let advChain = Promise.resolve();
  const penAdvance = () => { const run = advChain.then(doAdvance); advChain = run.catch(() => { }); return run; };

  async function penCup(viewer) {
    const [league, teams, lm, recent, fixtures] = await Promise.all([store.getPenLeague(), store.listTeams(), store.allLeaguePenMatches(), store.listPenMatches({ limit: 25 }), store.listPenFixtures()]);
    const byId = new Map(teams.map(t => [t.id, t]));
    const entered = league.started && league.teams ? league.teams.map(id => byId.get(id)).filter(Boolean) : null;
    const shown = entered || teams.filter(t => CUP_TEAM_OK.includes(t.status));
    const rawStandings = Rules.computeStandings(shown.map(teamLite), lm), eliteRows = entered ? Elite.applyEliteTable(rawStandings) : null, standings = eliteRows || rawStandings, rankOf = new Map(standings.map(r => [r.teamId, r.rank]));
    let myTeamId = null; if (viewer) { const mt = await store.getActiveTeamForUser(viewer.id); myTeamId = mt ? mt.id : null; }
    const isOwner = !!viewer && viewer.role === 'OWNER', nowMs = Date.now();
    const fxView = fixtures.map(f => {
      const mine = myTeamId != null && (f.teamA === myTeamId || f.teamB === myTeamId), when = f.scheduledAt ? +new Date(f.scheduledAt) : null, m = f.match;
      const flip = m && m.teamA !== f.teamA;                                   // the stored match may list the sides the other way round
      const score = m ? { a: flip ? m.goalsB : m.goalsA, b: flip ? m.goalsA : m.goalsB, reason: m.reason } : null;
      const winnerTeamId = !f.matchId ? null : f.stage === 'league' ? f.winnerTeam : Rules.knockoutWinner(f.teamA, f.teamB, f.winnerTeam, rankOf);
      return { id: f.id, stage: f.stage, teamA: teamLite(byId.get(f.teamA)), teamB: teamLite(byId.get(f.teamB)), scheduledAt: f.scheduledAt, played: !!f.matchId, open: !f.matchId && when != null && nowMs >= when, mine, score, winnerTeamId, drawn: !!f.matchId && f.winnerTeam == null,
        roomCode: isOwner || mine ? f.roomCode : null };                       // the room code is only shown to the two teams and the owner
    }).sort((x, y) => Rules.STAGES.indexOf(x.stage) - Rules.STAGES.indexOf(y.stage) || (x.scheduledAt ? +new Date(x.scheduledAt) : Infinity) - (y.scheduledAt ? +new Date(y.scheduledAt) : Infinity) || x.id - y.id);
    const n = entered ? entered.length : 0, lf = fixtures.filter(f => f.stage === 'league');
    return { league: { started: league.started, startedAt: league.startedAt, phase: league.phase, teamCount: n, champion: league.champion ? teamLite(byId.get(league.champion)) : null }, teams: shown.map(teamLite), standings, fixtures: fxView, serverNow: new Date(nowMs).toISOString(),
      progress: eliteRows ? { leagueTotal: 15, leagueAnnounced: 15, leaguePlayed: 15 } : { leagueTotal: n ? Rules.leagueMatchCount(n) : 0, leagueAnnounced: lf.length, leaguePlayed: lf.filter(f => f.matchId).length },
      recent: recent.map(m => ({ id: m.id, teamA: m.teamAName, teamB: m.teamBName, teamAId: m.teamA, teamBId: m.teamB, playerA: m.playerAName, playerB: m.playerBName, goalsA: m.goalsA, goalsB: m.goalsB, result: m.result, reason: m.reason, league: !!m.league, stage: m.stage || (m.league ? 'league' : 'friendly'), varCount: m.varCount || 0, finishedAt: m.finishedAt })) };
  }

  /** Public team profile: identity, captain, squad, football club, league position, overall penalty record, form, next match and recent results. */
  /** AUREX TV: public feed of results, scorers, schedule and table. */
  async function tv() {
    const [league, teams, lm, all, fixtures] = await Promise.all([store.getPenLeague(), store.listTeams(), store.allLeaguePenMatches(), store.listPenMatches({ limit: 200 }), store.listPenFixtures()]);
    const byId = new Map(teams.map(x => [x.id, x])), users = new Map(teams.flatMap(t => t.members.map(m => [m.userId, m.username])));
    const entered = league.started && league.teams ? league.teams.map(x => byId.get(x)).filter(Boolean) : null;
    const raw = Rules.computeStandings((entered || teams.filter(x => CUP_TEAM_OK.includes(x.status))).map(teamLite), lm), standings = (entered && Elite.applyEliteTable(raw)) || raw;
    const top = new Map();
    const results = all.map(m => {
      const d = m.detail || {}, scorers = [[], []];
      (d.log || []).forEach((kicks, s) => kicks.forEach((k, n) => {
        if (k.res !== 'goal') return; const names = (d.members || [])[s] || [];
        const who = users.get(k.u) || names[n % (names.length || 1)]; if (!who) return;
        scorers[s].push(who); if (m.league) { const e = top.get(who) || { name: who, team: s ? m.teamBName : m.teamAName, goals: 0 }; e.goals++; top.set(who, e); }
      }));
      const rating = new Map(), person = (who, s) => { if (!rating.has(who)) rating.set(who, { name: who, team: s ? m.teamBName : m.teamAName, goals: 0, saves: 0, pts: (m.result === (s ? 'B' : 'A')) ? 1 : 0 }); return rating.get(who); };
      (d.log || []).forEach((kicks, s) => kicks.forEach((k, n) => {
        const own = (d.members || [])[s] || [], opp = (d.members || [])[1 - s] || [];
        const shooter = users.get(k.u) || own[n % (own.length || 1)], keeper = users.get(k.kp) || opp[n % (opp.length || 1)];
        if (shooter && k.res === 'goal') { const p = person(shooter, s); p.goals++; p.pts += 3; }
        if (keeper && k.res === 'save') { const p = person(keeper, 1 - s); p.saves++; p.pts += 4; }
      }));
      const motm = [...rating.values()].sort((x, y) => y.pts - x.pts)[0] || null;
      return { motm, a: m.teamAName, b: m.teamBName, ga: m.goalsA, gb: m.goalsB, result: m.result, reason: m.reason, cup: m.league, stage: m.stage, vars: m.varCount || 0, at: m.finishedAt, scorers };
    });
    const upcoming = fixtures.filter(f => !f.matchId && byId.has(f.teamA) && byId.has(f.teamB)).map(f => ({ a: byId.get(f.teamA).name, b: byId.get(f.teamB).name, stage: f.stage, at: f.scheduledAt }))
      .sort((x, y) => (x.at ? Date.parse(x.at) : Infinity) - (y.at ? Date.parse(y.at) : Infinity));
    return { results, upcoming, standings, scorers: [...top.values()].sort((x, y) => y.goals - x.goals).slice(0, 10) };
  }

  async function playerProfile(uid) {
    const [league, teams, lm, all] = await Promise.all([store.getPenLeague(), store.listTeams(), store.allLeaguePenMatches(), store.listPenMatches({ limit: 5000 })]);
    const t = teams.find(x => CUP_TEAM_OK.includes(x.status) && x.members.some(m => m.userId === uid));
    if (!t) throw err(404, 'PLAYER_NOT_FOUND', 'This player is not in an approved team.');
    const name = t.members.find(m => m.userId === uid).username;
    const byId = new Map(teams.map(x => [x.id, x])), entered = league.started && league.teams ? league.teams.map(x => byId.get(x)).filter(Boolean) : null;
    const raw = Rules.computeStandings((entered || teams.filter(x => CUP_TEAM_OK.includes(x.status))).map(teamLite), lm), table = (entered && Elite.applyEliteTable(raw)) || raw;
    const blank = () => ({ matches: 0, wins: 0, losses: 0, draws: 0, goals: 0, missed: 0, saves: 0, cleanSheets: 0, faced: 0, conceded: 0 }), stats = { cup: blank(), friendly: blank(), all: blank() }, history = [];
    for (const m of all) {                                                  // newest first
      const d = m.detail || {}, names = d.members || [];
      const side = m.playerA === uid || (names[0] || []).includes(name) ? 0 : m.playerB === uid || (names[1] || []).includes(name) ? 1 : -1;
      if (side < 0) continue;
      let goals = 0, missed = 0, faced = 0, conceded = 0, saves = 0;
      (d.log || []).forEach((kicks, sd) => kicks.forEach((k, n) => {       // older results have no ids: members took turns
        const who = (key, group) => k[key] ? k[key] === uid : (names[group] || [name])[n % ((names[group] || [name]).length || 1)] === name;
        if (sd === side && who('u', side)) { if (k.res === 'goal') goals++; else missed++; }
        if (sd !== side && who('kp', side)) { faced++; if (k.res === 'goal') conceded++; else if (k.res === 'save') saves++; }
      }));
      const res = m.result === 'DRAW' ? 'D' : (m.result === 'A') === (side === 0) ? 'W' : 'L';
      for (const s of [stats.all, stats[m.league ? 'cup' : 'friendly']]) { s.matches++; s[res === 'W' ? 'wins' : res === 'L' ? 'losses' : 'draws']++; s.goals += goals; s.missed += missed; s.saves += saves; s.faced += faced; s.conceded += conceded; if (faced && !conceded) s.cleanSheets++; }
      history.push({ at: m.finishedAt, res, goals, missed, opponent: side ? m.teamAName : m.teamBName, score: side ? `${m.goalsB}-${m.goalsA}` : `${m.goalsA}-${m.goalsB}`, cup: m.league });
    }
    const i = table.findIndex(r => r.teamId === t.id);
    return { player: { id: uid, username: name, captain: t.captainId === uid }, team: { id: t.id, name: t.name }, rank: i < 0 ? null : i + 1, of: table.length, stats, history: history.slice(0, 30) };
  }

  async function teamProfile(viewer, id) {
    const t = await store.getTeamById(id);
    const seen = t && (LIVE.has(t.status) || (viewer && (viewer.role === 'OWNER' || t.members.some(m => m.userId === viewer.id))));
    if (!t || !seen) throw err(404, 'TEAM_NOT_FOUND', 'Team not found.');
    const [league, teams, lm, all, fixtures, club] = await Promise.all([store.getPenLeague(), store.listTeams(), store.allLeaguePenMatches(), store.listPenMatches({ limit: 1000 }),
      store.listPenFixtures(), typeof store.getClubSelection === 'function' ? store.getClubSelection(t.id).catch(() => null) : null]);
    const byId = new Map(teams.map(x => [x.id, x]));
    const entered = league.started && league.teams ? league.teams.map(x => byId.get(x)).filter(Boolean) : null;
    const shown = entered || teams.filter(x => CUP_TEAM_OK.includes(x.status));
    const rawStandings = Rules.computeStandings(shown.map(teamLite), lm), standings = (entered && Elite.applyEliteTable(rawStandings)) || rawStandings, row = standings.find(r => r.teamId === t.id) || null;
    const mine = all.filter(m => m.teamA === t.id || m.teamB === t.id);                     // newest first
    const side = m => (m.teamA === t.id ? { gf: m.goalsA, ga: m.goalsB, opp: m.teamB, oppName: m.teamBName, me: m.playerAName, them: m.playerBName, won: m.result === 'A' } : { gf: m.goalsB, ga: m.goalsA, opp: m.teamA, oppName: m.teamAName, me: m.playerBName, them: m.playerAName, won: m.result === 'B' });
    const overall = { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, friendlies: 0 };
    const recent = mine.map(m => {
      const s = side(m), res = m.result === 'A' || m.result === 'B' ? (s.won ? 'W' : 'L') : 'D';
      overall.played++; overall.gf += s.gf; overall.ga += s.ga; if (res === 'W') overall.won++; else if (res === 'L') overall.lost++; else overall.drawn++;
      const stage = m.stage || (m.league ? 'league' : 'friendly'); if (stage === 'friendly') overall.friendlies++;
      return { id: m.id, stage, result: res, gf: s.gf, ga: s.ga, opponent: { id: s.opp, name: s.oppName, hasLogo: !!(byId.get(s.opp) && byId.get(s.opp).hasLogo) }, reason: m.reason, finishedAt: m.finishedAt };
    });
    overall.gd = overall.gf - overall.ga; overall.winRate = overall.played ? Math.round(overall.won * 100 / overall.played) : null;
    const nowMs = Date.now(), open = fixtures.filter(f => !f.matchId && (f.teamA === t.id || f.teamB === t.id))
      .sort((x, y) => (x.scheduledAt ? +new Date(x.scheduledAt) : Infinity) - (y.scheduledAt ? +new Date(y.scheduledAt) : Infinity) || x.id - y.id)[0];
    const next = open ? { stage: open.stage, scheduledAt: open.scheduledAt, open: open.scheduledAt ? nowMs >= +new Date(open.scheduledAt) : false, opponent: teamLite(byId.get(open.teamA === t.id ? open.teamB : open.teamA)) } : null;
    const cap = t.members.find(m => m.userId === t.captainId);
    return {
      team: { id: t.id, name: t.name, teamCode: t.teamCode || null, status: t.status, hasLogo: !!t.hasLogo, createdAt: t.createdAt, isChampion: league.champion === t.id },
      captain: cap ? { userId: cap.userId, username: cap.username } : null,
      members: t.members.map(m => ({ userId: m.userId, username: m.username, role: m.userId === t.captainId ? 'Captain' : 'Player' })),
      club: club ? { id: club.id, name: club.name, short: club.short } : null,
      league: { started: !!league.started, phase: league.phase, inLeague: !!(entered && entered.some(x => x.id === t.id)), teamCount: entered ? entered.length : 0, row: row && league.started ? row : null },
      overall, form: recent.slice(0, 5).map(r => r.result).reverse(), next, recent: recent.slice(0, 10),
      isMine: !!viewer && t.members.some(m => m.userId === viewer.id),
    };
  }
  // ---------- owner panel ----------
  async function mustTeam(id) { const t = await store.getTeamById(id); if (!t) throw err(404, 'TEAM_NOT_FOUND', 'Team not found.'); return t; }
  const bad = (t, what) => err(409, 'BAD_STATE', `Cannot ${what}: team is ${t.status}.`);
  const THEMES = ['christmas', 'classic'];
  const getTheme = async () => { const v = await store.getMeta('site_theme'); return THEMES.includes(v) ? v : 'christmas'; };
  const admin = {
    async setTheme(actor, b) {
      assertOwner(actor);
      const theme = b && typeof b.theme === 'string' ? b.theme : '';
      if (!THEMES.includes(theme)) throw err(400, 'INVALID_THEME', 'Choose the Christmas or the Simple theme.', { field: 'theme' });
      await store.setMeta('site_theme', theme); await audit(actor, 'site.theme', 'site', 1, { theme });
      return { ok: true, theme };
    },
    async listTeams(actor, status) { assertOwner(actor); return (await store.listTeams({ status: status || undefined })).map(t => teamView(t, { secret: true })); },
    async getTeam(actor, id) { assertOwner(actor); return teamView(await mustTeam(id), { secret: true }); },
    async approve(actor, id, b) {
      assertOwner(actor); const t = await mustTeam(id);
      if (t.status !== 'pending') throw bad(t, 'approve');
      const code = 'AX-' + String(await store.nextTeamNumber()).padStart(4, '0');
      const out = await store.updateTeam(id, { status: b.activate ? 'active' : 'approved', teamCode: code, decidedBy: actor.id, decidedAt: new Date().toISOString(), rejectReason: null });
      await audit(actor, 'team.approve', 'team', id, { teamCode: code, activated: !!b.activate });
      return teamView(out, { secret: true });
    },
    async reject(actor, id, b) {
      assertOwner(actor); const t = await mustTeam(id);
      if (t.status !== 'pending') throw bad(t, 'reject');
      const reason = str(b.reason, 300); if (reason.length < 3) throw err(400, 'REASON_REQUIRED', 'Write a short reason so the players know what to fix.', { field: 'reason' });
      await store.releaseMembers(id); // players are free to register again
      const out = await store.updateTeam(id, { status: 'rejected', rejectReason: reason, decidedBy: actor.id, decidedAt: new Date().toISOString() });
      await audit(actor, 'team.reject', 'team', id, { reason });
      return teamView(out, { secret: true });
    },
    async activate(actor, id) {
      assertOwner(actor); const t = await mustTeam(id);
      if (!['approved', 'suspended'].includes(t.status)) throw bad(t, 'activate');
      const out = await store.updateTeam(id, { status: 'active', suspendReason: null });
      await audit(actor, 'team.activate', 'team', id, { from: t.status });
      return teamView(out, { secret: true });
    },
    async suspend(actor, id, b) {
      assertOwner(actor); const t = await mustTeam(id);
      if (!['approved', 'active'].includes(t.status)) throw bad(t, 'suspend');
      const reason = str(b.reason, 300); if (reason.length < 3) throw err(400, 'REASON_REQUIRED', 'Write a short reason for the suspension.', { field: 'reason' });
      const out = await store.updateTeam(id, { status: 'suspended', suspendReason: reason });
      await audit(actor, 'team.suspend', 'team', id, { reason });
      return teamView(out, { secret: true });
    },
    async setCaptain(actor, id, b) {
      assertOwner(actor); const t = await mustTeam(id);
      if (t.status === 'rejected') throw bad(t, 'change the captain');
      if (!t.members.some(m => m.userId === +b.userId)) throw err(400, 'NOT_A_MEMBER', 'Captain must be a member of the team.');
      const out = await store.updateTeam(id, { captainId: +b.userId });
      await audit(actor, 'team.captain', 'team', id, { from: t.captainId, to: +b.userId });
      return teamView(out, { secret: true });
    },
    async setTeamCode(actor, id, b) {
      assertOwner(actor); const t = await mustTeam(id);
      if (!t.teamCode) throw err(409, 'NO_TEAM_ID', 'Team ID is created when the team is approved.');
      const code = str(b.teamCode, 12).toUpperCase();
      if (!/^AX-\d{4,6}$/.test(code)) throw err(400, 'INVALID_TEAM_ID', 'Team ID looks like AX-0007.', { field: 'teamCode' });
      try { const out = await store.updateTeam(id, { teamCode: code }); await audit(actor, 'team.team_id', 'team', id, { from: t.teamCode, to: code }); return teamView(out, { secret: true }); }
      catch (e) { if (e.code === 'DUP_CODE') throw err(409, 'TEAM_ID_TAKEN', 'Another team already uses that Team ID.', { field: 'teamCode' }); throw e; }
    },
    async listPlayers(actor) { assertOwner(actor); return store.listUsers(); },
    async setPlayerStatus(actor, id, status, b) {
      assertOwner(actor);
      const u = await store.getUserById(id); if (!u) throw err(404, 'USER_NOT_FOUND', 'Player not found.');
      if (u.id === actor.id) throw err(400, 'SELF_ACTION', 'You cannot suspend your own account.');
      if (u.role === 'OWNER') throw err(403, 'OWNER_PROTECTED', 'Owner accounts cannot be suspended.');
      const out = await store.updateUser(id, { status });
      if (status === 'suspended') await store.deleteUserSessions(id);
      await audit(actor, status === 'suspended' ? 'player.suspend' : 'player.unsuspend', 'user', id, { reason: str(b.reason, 300) || null });
      return publicUser(out);
    },
    async setRole(actor, id, b) {
      assertOwner(actor); limiter.hit('role:' + actor.id, 6, 15 * MIN);
      if (!(await C.verifySecret(String(b.password || '').slice(0, 128), actor.passHash))) throw err(403, 'WRONG_PASSWORD', 'Confirm with your own password.', { field: 'password' });
      if (!['PLAYER', 'OWNER'].includes(b.role)) throw err(400, 'INVALID_ROLE', 'Role must be PLAYER or OWNER.');
      const u = await store.getUserById(id); if (!u) throw err(404, 'USER_NOT_FOUND', 'Player not found.');
      if (u.id === actor.id) throw err(400, 'SELF_ACTION', 'You cannot change your own role.');
      if (u.status !== 'active') throw err(409, 'USER_SUSPENDED', 'Unsuspend the account first.');
      const out = await store.updateUser(id, { role: b.role });
      await audit(actor, 'player.role', 'user', id, { from: u.role, to: b.role });
      return publicUser(out);
    },
    async listFootballClubs(actor) { assertOwner(actor); return store.listFootballClubs(); },
    async selectFootballClub(actor, id, b) {
      assertOwner(actor); const t=await mustTeam(id);
      if(!['approved','active','suspended'].includes(t.status)) throw bad(t,'select a football club for');
      if(!['barcelona','realmadrid','psg','atletico'].includes(b.footballClubId)) throw err(400,'INVALID_CLUB','Choose one of the four clubs.');
      const r=await store.selectFootballClub(t.id,b.footballClubId,t.captainId);
      if(r.kind==='TAKEN') throw err(409,'CLUB_TAKEN','This club is already selected by another team.');
      if(r.kind==='SUSPENDED') throw err(403,'TEAM_SUSPENDED','A suspended team cannot change its selection.');
      if(r.kind!=='OK'&&r.kind!=='UNCHANGED') throw err(409,'SELECTION_FAILED','Could not update the selection.');
      await audit(actor,'club.owner_select','team',id,{footballClubId:b.footballClubId});
      return {ok:true,selection:await store.getClubSelection(id)};
    },
    async releaseFootballClub(actor,id) {
      assertOwner(actor); await mustTeam(id); await store.releaseFootballClub(id);
      await audit(actor,'club.release','team',id); return {ok:true};
    },
    async startPenLeague(actor) {
      assertOwner(actor);
      const teams = (await store.listTeams({ status: 'active' })).sort((x, y) => x.id - y.id);
      if (!Rules.LEAGUE_SIZES.includes(teams.length)) throw err(409, 'LEAGUE_TEAM_COUNT', `The league needs exactly 4, 6 or 8 ACTIVE teams (there are ${teams.length} now).`);
      const r = await store.startPenLeague(actor.id, teams.map(t => t.id));
      if (r.kind === 'ALREADY') throw err(409, 'LEAGUE_ALREADY_STARTED', 'The league has already started.');
      await audit(actor, 'pen.league.start', 'league', 1, { startedAt: r.startedAt, teams: teams.map(t => t.id) });
      return { ok: true, startedAt: r.startedAt, teams: teams.length };
    },
    async deleteTeams(actor, b) {                  // owner: remove teams completely (table, fixtures, matches, members link, logo, club)
      assertOwner(actor);
      const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger))];
      if (!ids.length || ids.length > 100) throw err(400, 'BAD_IDS', 'Select between 1 and 100 teams.');
      if (b.confirm !== 'DELETE') throw err(400, 'CONFIRM_REQUIRED', 'Type DELETE to confirm.', { field: 'confirm' });
      const teams = await Promise.all(ids.map(id => store.getTeamById(id))); if (teams.some(t => !t)) throw err(404, 'TEAM_NOT_FOUND', 'One of the teams no longer exists.');
      const L = await store.getPenLeague(), inLeague = !!(L.started && L.teams && ids.some(id => L.teams.includes(id)));
      if (inLeague && b.resetLeague !== true) throw err(409, 'LEAGUE_RESET_REQUIRED', 'At least one of these teams is in the running league. Deleting it RESETS the whole league: every announced match and league result is erased and the league can be started again.');
      await store.deleteTeams(ids, { resetLeague: inLeague });
      if (store.releaseFootballClub) for (const id of ids) await store.releaseFootballClub(id).catch(() => { });
      await audit(actor, 'team.delete', 'team', ids[0], { ids, names: teams.map(t => t.name), leagueReset: inLeague });
      return { ok: true, deleted: ids.length, leagueReset: inLeague };
    },
    // --- announcing the matches: the owner picks the pairing and the time, the GAME picks the room code
    async addPenFixture(actor, b) {
      assertOwner(actor);
      const L = await store.getPenLeague(); if (L.phase !== 'league') throw err(409, 'NOT_LEAGUE_PHASE', 'League matches can only be announced while the round robin is running.');
      const ta = +b.teamA, tb = +b.teamB;
      if (!L.teams.includes(ta) || !L.teams.includes(tb)) throw err(400, 'BAD_TEAM', 'Pick two teams that are in the league.');
      if (ta === tb) throw err(400, 'SAME_TEAM', 'A team cannot play itself.');
      const when = parseWhen(b.scheduledAt), r = await addFixture('league', ta, tb, when);
      if (r.kind === 'DUP_PAIR') throw err(409, 'PAIR_EXISTS', 'These two teams already have their match.');
      await audit(actor, 'pen.fixture.add', 'fixture', r.fixture.id, { teamA: ta, teamB: tb, scheduledAt: when, roomCode: r.fixture.roomCode });
      return { ok: true, fixture: r.fixture };
    },
    async generatePenFixtures(actor) {            // every missing pairing, time still to be announced
      assertOwner(actor);
      const L = await store.getPenLeague(); if (L.phase !== 'league') throw err(409, 'NOT_LEAGUE_PHASE', 'League matches can only be announced while the round robin is running.');
      let created = 0; for (const [a, b] of Rules.roundRobinPairs(L.teams)) { const r = await addFixture('league', a, b, null); if (r.kind === 'OK') created++; }
      await audit(actor, 'pen.fixture.generate', 'league', 1, { created }); return { ok: true, created };
    },
    async schedulePenFixture(actor, id, b) {
      assertOwner(actor);
      const f = await store.getPenFixture(id); if (!f) throw err(404, 'FIXTURE_NOT_FOUND', 'Match not found.');
      if (f.matchId) throw err(409, 'ALREADY_PLAYED', 'This match has already been played.');
      const when = parseWhen(b.scheduledAt); await store.updatePenFixture(id, { scheduledAt: when });
      await audit(actor, 'pen.fixture.schedule', 'fixture', id, { scheduledAt: when }); return { ok: true, scheduledAt: when };
    },
    async deletePenFixture(actor, id) {
      assertOwner(actor);
      const f = await store.getPenFixture(id); if (!f) throw err(404, 'FIXTURE_NOT_FOUND', 'Match not found.');
      if (f.stage !== 'league') throw err(409, 'PLAYOFF_FIXED', 'Play-off matches are created by the league and cannot be deleted.');
      if (!(await store.deletePenFixture(id))) throw err(409, 'ALREADY_PLAYED', 'This match has already been played.');
      await audit(actor, 'pen.fixture.delete', 'fixture', id, { teamA: f.teamA, teamB: f.teamB }); return { ok: true };
    },
    async penWalkover(actor, id, b) {             // a team did not show up: the owner awards 3-0 so the league can go on
      assertOwner(actor);
      const f = await store.getPenFixture(id); if (!f) throw err(404, 'FIXTURE_NOT_FOUND', 'Match not found.');
      if (f.matchId) throw err(409, 'ALREADY_PLAYED', 'This match has already been played.');
      const w = +b.winnerTeamId; if (w !== f.teamA && w !== f.teamB) throw err(400, 'BAD_TEAM', 'The winner must be one of the two teams of this match.');
      const [ta, tb] = await Promise.all([store.getTeamById(f.teamA), store.getTeamById(f.teamB)]), aWins = w === f.teamA;
      const rec = { id: 'wo-' + nodeCrypto.randomUUID(), teamA: f.teamA, teamB: f.teamB, playerA: ta ? ta.captainId : null, playerB: tb ? tb.captainId : null, goalsA: aWins ? 3 : 0, goalsB: aWins ? 0 : 3, kicksA: 0, kicksB: 0,
        result: aWins ? 'A' : 'B', reason: 'walkover', league: f.stage === 'league', stage: f.stage, fixtureId: f.id, winnerTeam: w, varCount: 0, detail: { walkover: true, by: actor.id } };
      const r = await store.recordPenMatch(rec); if (r.kind !== 'OK') throw err(409, 'ALREADY_PLAYED', 'This match has already been played.');
      await audit(actor, 'pen.fixture.walkover', 'fixture', id, { winnerTeamId: w }); await penAdvance(); return { ok: true };
    },
    async listAudit(actor) { assertOwner(actor); return store.listAudit(150); },
  };

  return { getTheme, authenticate, register, login, logout, me, changePassword, recover, bootstrapOwner, registerTeam, publicTeams, teamLogo, setCaptainByTeam, footballClubs, selectFootballClub, myFootballClub, penCup, teamProfile, tv, playerProfile, penAdvance, admin, limiter, purge: () => store.purgeExpiredSessions() };
}
module.exports = { createCore, publicUser, teamView };
