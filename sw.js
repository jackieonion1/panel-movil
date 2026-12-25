// Guarda la página (vacía) para que abra al momento, con mala cobertura o sin ella. Nunca toca lo que va a GitHub: solo los ficheros de esta carpeta.
// Todos van juntos en una caja con su versión: se abre la que hay y, si se ha publicado otra, se baja entera por detrás y sale la próxima vez.
// La versión es la huella de los demás ficheros. Si cambia alguno, `gh portal probar` dice cuál hay que poner.
const VERSION = '65ebf5a566a7', CAJA = 'panel-movil-' + VERSION, FICHEROS = ['./', 'aspecto.css', 'panel.css', 'panel.js', 'leer.js', 'fotos.js', 'dibujos.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CAJA).then((c) => c.addAll(FICHEROS.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const c of await caches.keys()) if (/^panel-movil(-|$)/.test(c) && c !== CAJA) await caches.delete(c); await self.clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => (await (await caches.open(CAJA)).match(u.origin + u.pathname)) || fetch(e.request))());
});
