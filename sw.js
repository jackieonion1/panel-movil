// Guarda la página (vacía) para que abra sin red. Nunca toca lo que va a GitHub: solo los ficheros de esta carpeta, y siempre prueba antes la red.
const CAJA = 'panel-movil', FICHEROS = ['./', 'panel.css', 'panel.js', 'leer.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CAJA).then((c) => c.addAll(FICHEROS.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const caja = await caches.open(CAJA);
    try {
      const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
      if (r.ok) await caja.put(u.pathname, r.clone());
      return r;
    } catch { return (await caja.match(u.pathname)) || Response.error(); }
  })());
});
