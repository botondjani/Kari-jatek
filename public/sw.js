// Offline működés: hálózat először (mindig a friss változat), ha nincs net, a tárolt másolat.
const CACHE = 'kari-v2';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Az oldal és a hozzá tartozó (névben hash-elt) JS/CSS fájlok előre letöltése
    const res = await fetch('./', { cache: 'no-cache' });
    const html = await res.clone().text();
    await cache.put('./', res);
    const assets = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => './' + m[1]);
    // A zenék is (a lejátszó darabokban kéri őket, azokat menet közben nem lehet eltárolni)
    const music = ['lobby', 'match1', 'match2', 'finale', 'ceremony', 'victory'].map((n) => `./music/${n}.ogg`);
    await cache.addAll([...assets, ...music, './manifest.webmanifest', './fejek.bin', './icon-192.png', './icon-512.png']);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // A főoldal navigációi egy kulcson ('./'), minden más (pl. phone.html) a saját címén tárolódik
  const scope = new URL('./', location.href).href, url = new URL(req.url);
  const key = req.mode === 'navigate' && (url.href.split(/[?#]/)[0] === scope || url.pathname.endsWith('/index.html')) ? './' : req;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.status === 200) cache.put(key, res.clone());
      return res;
    } catch {
      return (await cache.match(key, { ignoreSearch: true })) ?? Response.error();
    }
  })());
});
