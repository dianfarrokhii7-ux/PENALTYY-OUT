/* AUREX site theme: applies the theme chosen by the owner (christmas | classic) and draws the falling snow.
 * Loaded first in <head> so the theme is set before the page paints. */
(function () {
  'use strict';
  var KEY = 'aurex_theme', root = document.documentElement, snow = null, raf = 0;
  var read = function () { try { return localStorage.getItem(KEY); } catch (_) { return null; } };
  var write = function (v) { try { localStorage.setItem(KEY, v); } catch (_) { } };
  var valid = function (t) { return t === 'christmas' || t === 'classic'; };

  function stopSnow() {
    cancelAnimationFrame(raf); raf = 0;
    if (snow) { snow.remove(); snow = null; }
  }
  function startSnow() {
    if (snow || !document.body) return;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    snow = document.createElement('canvas'); snow.id = 'xsnow'; snow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(snow);
    var ctx = snow.getContext('2d'), W = 0, H = 0, flakes = [], dpr = Math.min(window.devicePixelRatio || 1, 2);
    function size() {
      W = window.innerWidth; H = window.innerHeight; snow.width = W * dpr; snow.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = reduce ? 0 : Math.round(Math.min(110, Math.max(35, W / 14)));
      while (flakes.length < n) flakes.push(make(true));
      flakes.length = n;
    }
    function make(anywhere) {
      return { x: Math.random() * W, y: anywhere ? Math.random() * H : -10, r: 0.8 + Math.random() * 2.6, v: 0.35 + Math.random() * 1.1, d: Math.random() * Math.PI * 2, s: 0.004 + Math.random() * 0.012 };
    }
    function frame() {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i]; f.y += f.v; f.d += f.s; f.x += Math.sin(f.d) * 0.45;
        if (f.y > H + 10) { flakes[i] = make(false); continue; }
        ctx.globalAlpha = 0.45 + f.r / 6; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    size(); window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', function () {
      if (!snow) return;
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf && !reduce) raf = requestAnimationFrame(frame);
    });
    if (!reduce) raf = requestAnimationFrame(frame);
  }
  function apply(t) {
    if (!valid(t)) t = 'christmas';
    root.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t === 'christmas' ? '#07140f' : '#040916');
    if (t === 'christmas') { if (document.body) startSnow(); else document.addEventListener('DOMContentLoaded', startSnow); } else stopSnow();
  }
  window.AurexTheme = {
    get: function () { return root.getAttribute('data-theme') || 'christmas'; },
    set: function (t) { if (!valid(t)) return; write(t); apply(t); }
  };
  apply(read());                                   // instant (cached) theme, no flash
  fetch('/api/aurex/theme', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { if (d && valid(d.theme)) { write(d.theme); apply(d.theme); } }).catch(function () { });
})();
