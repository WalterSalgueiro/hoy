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
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});

// Aviso que manda el servidor, también con la app cerrada.
// Los del cronómetro ("corte"), con la app a la vista, los muestra la app: ahí se elige parar o seguir.
const delCelular = (c) => new URL(c.url).pathname.endsWith('/movil.html');
self.addEventListener('push', (event) => {
  const m = event.data?.json() || {};
  event.waitUntil((async () => {
    if (m.corte) {
      const vista = (await self.clients.matchAll({ type: 'window' })).find((c) => delCelular(c) && c.visibilityState === 'visible');
      if (vista) return vista.postMessage(m);
    }
    return self.registration.showNotification(m.titulo || 'HOY', { body: m.cuerpo || '', tag: m.tag, icon: './icon.svg', vibrate: [200, 100, 200], data: { url: './movil.html', corte: !!m.corte } });
  })());
});

// Al tocar un aviso se vuelve a la app (o se abre, si estaba cerrada).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url = './movil.html', corte = false } = event.notification.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      const abierta = cs.find(delCelular);
      if (!abierta) return self.clients.openWindow(new URL(corte ? `${url}?corte=1` : url, self.registration.scope).href);
      if (corte) abierta.postMessage({ corte: true, tocado: true });
      return abierta.focus();
    })
  );
});
