/* Savepoint — cache do casco estático.
   A API nunca é cacheada: dados de conta e catálogo sempre vêm da rede. */

const VERSION = 'savepoint-v12';
const SHELL = [
  '/',
  '/static/app.css',
  '/static/js/app.js',
  '/static/js/i18n.js',
  '/static/js/core.js',
  '/static/js/shell.js',
  '/static/js/screens.js',
  '/static/brand/mark-white.png',
  '/static/brand/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navegação: rede primeiro, casco em cache quando offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/').then((hit) => hit || Response.error())),
    );
    return;
  }

  // Estáticos: rede primeiro, cache como rede de segurança offline.
  // Cache-primeiro servia JS velho depois de cada alteração: os módulos são
  // importados sem query string, então `?v=` no index não os alcançava.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) caches.open(VERSION).then((cache) => cache.put(request, response.clone()));
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || Response.error())),
  );
});
