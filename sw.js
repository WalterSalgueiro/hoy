// Service worker: guarda la app en caché para poder abrirla sin conexión.
// Los datos de las tareas viven en IndexedDB, no acá.
const CACHE = 'tareas-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// Red primero; si no hay conexión, lo que esté en caché.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Lo que va a Google (inicio de sesión y Drive) no se guarda en caché.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // cache: 'no-cache' pide siempre al servidor si hay versión nueva (GitHub guarda las páginas 10 minutos).
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});

// Aviso que manda el servidor, también con la app cerrada.
self.addEventListener('push', (event) => {
  const m = event.data?.json() || {};
  event.waitUntil(self.registration.showNotification(m.titulo || 'HOY', { body: m.cuerpo || '', tag: m.tag, icon: './icon.svg', vibrate: [200, 100, 200], data: { url: './movil.html' } }));
});

// Al tocar un aviso se vuelve a la app (o se abre, si estaba cerrada).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './movil.html', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      const abierta = cs.find((c) => c.url.startsWith(url));
      return abierta ? abierta.focus() : self.clients.openWindow(url);
    })
  );
});
