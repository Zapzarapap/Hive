// Only served when Pages deploys the branch, where the app lives under public/.
// A device that installed Hive from the site root finds this worker on its next
// update check: it steps aside and reloads, and the root page forwards to public/.
// The Actions deploy puts the real app (and its own sw.js) at the root instead.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
