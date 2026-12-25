// Offline-first service worker: precache the app shell, serve it cache-first,
// refresh in the background. API calls to the sync worker are never cached.
const VERSION = 'hive-v40';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/sync.js', 'js/ui.js', 'js/shell.js', 'js/categories.js', 'js/seed.js',
  'js/views/note.js', 'js/views/list.js', 'js/views/board.js', 'js/views/materials.js', 'js/views/shared.js', 'js/features.js', 'js/hub.js', 'js/projects.js', 'js/photos.js', 'js/views/cuts.js', 'js/links.js', 'js/synccode.js', 'js/areas.js', 'js/reminders.js', 'scriptable/hive-widget.js',
  'js/recipes/store.js', 'js/recipes/views.js', 'js/recipes/discover.js', 'js/recipes/shopping.js', 'js/recipes/data.js', 'js/recipes/bausteine.js', 'js/recipes/baukasten.js',
  'js/calendar/rules.js', 'js/calendar/store.js', 'js/calendar/ics.js', 'js/calendar/views.js',
  'js/habits/logic.js', 'js/habits/views.js', 'js/habits/import.js',
  'fonts/inter.woff2', 'fonts/fraunces.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const hit = await cache.match(key, { ignoreSearch: true });
    const net = fetch(req).then(res => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Offline', { status: 503 });
  })());
});

// ---------- reminders ----------
// The sync worker sends { title, body, href, tag } when a reminder is due.
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data?.json() || {}; } catch { m = { title: 'Hive', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Hive', {
    body: m.body || '',
    tag: m.tag || undefined,
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    timestamp: m.at || Date.now(),
    data: { href: m.href || '#/' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const href = String(e.notification.data?.href || '#/');
  const hash = href.startsWith('#/') ? href : '#/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = all.find(c => c.url.startsWith(self.registration.scope));
    if (win) { await win.focus().catch(() => {}); win.postMessage({ open: hash }); return; }
    await self.clients.openWindow(self.registration.scope + hash);
  })());
});
