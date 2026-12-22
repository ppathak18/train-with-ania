// Shows phone notifications. It stores no pages or files, so the app itself always loads fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* still show something: iPhones switch notifications off if a push shows nothing */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Train with Ania', {
    body: d.body || 'Open the app to see what’s new', icon: 'icon-192.png', tag: d.tag || 'ania', renotify: true, data: { url: d.url },
  }));
});

// Tapping one opens the right page, in the app if it is already open.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = String(e.notification.data?.url || ''), page = url.startsWith('#/') ? url : '#/';
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(self.registration.scope));
    if (!open.length) return self.clients.openWindow(self.registration.scope + page);
    const w = open.find((c) => c.focused) || open[0];
    w.postMessage({ open: page });
    return w.focus().catch(() => {});
  })());
});
