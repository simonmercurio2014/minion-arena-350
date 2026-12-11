// Service worker de MINION ARENA 350 v2.0.
// Cachea la aplicación para jugar en local sin conexión tras la primera visita.
// El multijugador (/ws) y las APIs (/api) nunca se cachean.
const CACHE = 'minionarena-350-v2.0.1';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/main.js',
  './js/settings.js',
  './js/stats.js',
  './js/input.js',
  './js/audio.js',
  './js/assets.js',
  './js/renderer.js',
  './js/hud.js',
  './js/net.js',
  './js/game.js',
  './js/menus.js',
  './shared/constants.js',
  './shared/math.js',
  './shared/characters.js',
  './shared/weapons.js',
  './shared/mapgen.js',
  './shared/sim.js',
  './shared/bot.js',
  './assets/ui/icon-192.png',
  './assets/ui/icon-512.png',
  './assets/ui/minion.ico',
  './assets/sprites/ojo.png',
  './assets/sprites/ojo_avatar.png',
  './assets/sprites/clasico.png',
  './assets/sprites/clasico_avatar.png',
  './assets/sprites/saltarin.png',
  './assets/sprites/saltarin_avatar.png',
  './assets/sprites/vampiro.png',
  './assets/sprites/vampiro_avatar.png',
  './assets/audio/musica.wav',
  './assets/audio/sfx_clic.wav',
  './assets/audio/sfx_cuenta.wav',
  './assets/audio/sfx_derrota.wav',
  './assets/audio/sfx_disparo.wav',
  './assets/audio/sfx_escudo.wav',
  './assets/audio/sfx_impacto.wav',
  './assets/audio/sfx_muerte.wav',
  './assets/audio/sfx_recarga.wav',
  './assets/audio/sfx_recoger.wav',
  './assets/audio/sfx_turbo.wav',
  './assets/audio/sfx_victoria.wav',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // add() individual: un recurso ausente no invalida toda la instalación.
    await Promise.allSettled(CORE.map(url => cache.add(new Request(url, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws') return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put('./index.html', fresh.clone());
        }
        return fresh;
      } catch (e) {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Código y estilos: red primero, para que una actualización centralizada
  // llegue en la siguiente carga; la caché solo se usa si no hay conexión.
  const dynamic = req.destination === 'script' || req.destination === 'style' ||
    /\.(?:js|mjs|css|webmanifest)$/i.test(url.pathname);
  if (dynamic) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(req);
        return hit || new Response('Recurso no disponible sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }
  // Imágenes y audio: caché primero (cambian poco) con refresco en segundo plano.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) {
      fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); }).catch(() => {});
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      return new Response('Recurso no disponible sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
