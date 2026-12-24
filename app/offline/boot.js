/* Offline AUREX: the real Penalty Cup server (engine.js) runs inside the page; a second local "player" is the computer. */
(function () {
  'use strict';
  var TEAMS = [['dashagh-bashian', 'Dashagh Bashian'], ['frenchfries', 'FrenchFries'], ['killerfrost', 'KillerFrost'], ['terminal-tafrihi-algdrz', 'Terminal Tafrihi ALGDRZ'], ['stormdie', 'StormDie'], ['destorys', 'Destorys']];
  var q = new URLSearchParams(location.search), mine = TEAMS.filter(function (t) { return t[0] === q.get('team'); })[0] || TEAMS[0];
  var others = TEAMS.filter(function (t) { return t !== mine; }), theirs = others[Math.floor(Math.random() * others.length)];
  var users = {
    me: { user: { id: 1, username: (q.get('name') || 'Player').slice(0, 14), role: 'PLAYER' }, team: { id: 1, name: mine[1], teamCode: 'YOU', status: 'active', hasLogo: false } },
    cpu: { user: { id: 2, username: 'CPU', role: 'PLAYER' }, team: { id: 2, name: theirs[1], teamCode: 'CPU', status: 'active', hasLogo: false } }
  };
  var copy = function (d) { return d === undefined ? d : JSON.parse(JSON.stringify(d)); };
  var server = null;

  function start() {
    if (server) return server;
    var P = window.AurexPenPhysics, cache = { './pen-physics': P, crypto: { randomUUID: function () { return 'offline-' + Date.now(); } } };
    window.process = window.process || { env: {} };
    function load(name) {
      if (!cache[name]) { var m = { exports: {} }; window.AurexModules[name](m, m.exports, load); cache[name] = m.exports; }
      return cache[name];
    }
    var sockets = [], middleware, onConnection;
    var nsp = {
      use: function (f) { middleware = f; }, on: function (ev, f) { onConnection = f; },
      to: function (code) { return { emit: function (ev, d) { sockets.forEach(function (s) { if (s.rooms[code]) s.emit(ev, d); }); } }; }
    };
    var byId = function (id) { return id === 1 ? users.me : users.cpu; };
    var store = {
      getActiveTeamForUser: function (id) { return Promise.resolve(byId(id).team); },
      recordPenMatch: function () { return Promise.resolve({ kind: 'OK' }); }
    };
    var core = { authenticate: function (sid) { return Promise.resolve({ user: users[sid].user }); }, penCup: function () { return Promise.resolve(null); }, penAdvance: function () { return Promise.resolve(); } };
    load('./pen-room').attach({ of: function () { return nsp; } }, { store: store, api: { core: core } },
      { requireHost: false });

    server = function (sid, deliver) {
      var handlers = {}, sock = {
        rooms: {}, data: {}, handshake: { headers: { cookie: 'aurex_sid=' + sid }, query: {} },
        on: function (ev, f) { handlers[ev] = f; }, join: function (c) { this.rooms[c] = true; }, leave: function (c) { delete this.rooms[c]; },
        emit: function (ev, d) { var c = copy(d); setTimeout(function () { deliver(ev, c); }, 0); },
        disconnect: function () {}
      };
      middleware(sock, function (err) { if (err) return deliver('connect_error', { message: err.message }); sockets.push(sock); onConnection(sock); deliver('connect'); });
      return { send: function (ev, d) { setTimeout(function () { if (handlers[ev]) handlers[ev](typeof d === 'function' ? d : copy(d)); }, 0); } };
    };
    return server;
  }

  /* ------------------------------------------------------------ the computer opponent */
  var bot = null, lastShot = null;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function startBot() {
    var turn = null;
    bot = start()('cpu', function (ev, d) {
      if (ev === 'hello') bot.send('quick');
      else if (ev === 'joined') setTimeout(function () { bot.send('ready'); }, 700);
      else if (ev === 'turn') {
        turn = d; lastShot = null;
        if (d.shooterUser === 2) setTimeout(function () {
          bot.send('shoot', { ax: rnd(-.95, .95), ay: rnd(.05, 1), pw: rnd(.5, .85), curve: rnd(-.4, .4) });
        }, Math.max(0, d.whistleAt - Date.now()) + rnd(900, 2800));
      } else if (ev === 'runup' && turn && turn.keeperUser === 2) {
        var side = lastShot ? (Math.abs(lastShot.ax) < .2 ? 0 : (lastShot.ax > 0 ? 1 : -1)) : 0;
        var dir = Math.random() < .5 ? side : Math.floor(Math.random() * 3) - 1;
        var hi = lastShot ? lastShot.ay > .6 : false;
        setTimeout(function () { bot.send('dive', { dir: dir, hi: dir === 0 ? true : hi }); }, Math.max(0, d.strikeAt - Date.now()) + rnd(0, 90));
      }
    });
  }

  /* player stat cards: real numbers from the offline matches played on this device */
  var statKey = function (id) { return 'aurex_stats_' + (id === 1 ? users.me.user.username : 'CPU'); };
  window.AurexOfflineStats = {
    get: function (id) {
      var s = null; try { s = JSON.parse(localStorage.getItem(statKey(id))); } catch (e) {}
      return s || { matches: 0, goals: 0, conceded: 0, missed: 0, saves: 0, faced: 0, cleanSheets: 0 };
    },
    record: function (log) {
      [1, 2].forEach(function (id) {
        var s = window.AurexOfflineStats.get(id), conceded = 0, faced = 0;
        (log || []).forEach(function (side) { side.forEach(function (k) {
          if (k.u === id) { if (k.res === 'goal') s.goals++; else s.missed++; }
          if (k.kp === id) { faced++; if (k.res === 'goal') conceded++; else if (k.res === 'save') s.saves++; }
        }); });
        s.matches++; s.conceded += conceded; s.faced += faced; if (faced && !conceded) s.cleanSheets++;
        try { localStorage.setItem(statKey(id), JSON.stringify(s)); } catch (e) {}
      });
    }
  };

  window.io = function () {
    var on = {}, me = null;
    var client = {
      on: function (ev, f) { on[ev] = f; },
      emit: function (ev, d) { if (ev === 'shoot') lastShot = d; if (me) me.send(ev, d); if (ev === 'quick' && !bot) setTimeout(startBot, 600); },
      close: function () {}
    };
    setTimeout(function () { me = start()('me', function (ev, d) { if (on[ev]) on[ev](d); }); }, 0);
    return client;
  };
})();
