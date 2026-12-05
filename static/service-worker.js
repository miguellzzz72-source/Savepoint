// Network-only service worker: it does not store accounts or API responses.
// Savepoint requires a connection; this worker enables installable app behavior.
self.addEventListener('install', event => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => { if(event.request.method === 'GET') event.respondWith(fetch(event.request)); });
