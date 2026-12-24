/* Network first, cache as fallback: updates arrive when online, the game still opens without internet. */
var CACHE = 'aurex-app-v4', FILES = ["/app/", "/app/font/Vazirmatn-Black.woff2", "/app/font/Vazirmatn-Bold.woff2", "/app/font/Vazirmatn-Regular.woff2", "/app/font/oswald.woff2", "/app/hero.jpg", "/app/menu.jpg", "/app/bg.jpg", "/app/offline/aurex-theme.css", "/app/icon-180.png", "/app/icon-192.png", "/app/icon-512.png", "/app/index.html", "/app/manifest.webmanifest", "/app/offline/aurex-ceremony.js", "/app/offline/aurex-custom.js", "/app/offline/aurex-fp-intro.js", "/app/offline/aurex-logo-sm.png", "/app/offline/aurex-logo.png", "/app/offline/aurex-pen-3d.js", "/app/offline/aurex-pen-people.js", "/app/offline/aurex-pen-physics.js", "/app/offline/aurex-pen.css", "/app/offline/aurex-pen.js", "/app/offline/aurex-scoreboard.webp", "/app/offline/aurex-share.js", "/app/offline/boot.js", "/app/offline/engine.js", "/app/offline/pen.html", "/app/offline/shared.js", "/app/offline/team-logos/dashagh-bashian.png", "/app/offline/team-logos/destorys.png", "/app/offline/team-logos/frenchfries.png", "/app/offline/team-logos/killerfrost.png", "/app/offline/team-logos/stormdie.png", "/app/offline/team-logos/terminal-tafrihi-algdrz.png", "/app/offline/three.min.js"];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('aurex-app-') === 0 && n !== CACHE; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
