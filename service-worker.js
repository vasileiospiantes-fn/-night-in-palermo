const CACHE = 'nip-v3';
const ASSETS = [ './', 'index.html', 'ui.css', 'app.js', 'roles.js', 'manifest.webmanifest', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/sounds/night.wav', 'assets/sounds/day.wav' ];
self.addEventListener('install', e=>{ e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))); });
self.addEventListener('activate', e=>{ e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))); });
self.addEventListener('fetch', e=>{ if (e.request.mode === 'navigate'){ e.respondWith((async ()=>{ try{ const fresh = await fetch(e.request); const cache = await caches.open(CACHE); cache.put(e.request, fresh.clone()); return fresh; }catch{ return caches.match('index.html'); } })()); } else { e.respondWith(caches.match(e.request).then(r=> r || fetch(e.request))); } });
