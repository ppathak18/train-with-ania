// Shows phone notifications, and lets the app open without signal.
// It keeps one full set of the app's own files. Coaching data never goes through here.
const BOX = 'app-files', HOME = self.registration.scope;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The page sends the list of files it is using. The page itself is stored last, so a half-finished download is never used.
self.addEventListener('message', (e) => {
  const { keep, v } = e.data || {};
  if (!Array.isArray(keep) || !v) return;
  e.waitUntil((async () => {
    const box = await caches.open(BOX);
    const page = await fetch(HOME, { cache: 'no-store' }); // no-store: the next opening never has to wait for this one
    const text = page.ok ? await page.clone().text() : '';
    if (!text.includes('v=' + v)) return; // a newer version just came out: the next opening keeps that one
    const got = await Promise.all(keep.map(async (url) => {
      if (await box.match(url, { ignoreVary: true })) return true;
      const r = await fetch(url, { mode: 'cors' }).catch(() => null);
      if (!r?.ok) return false;
      await box.put(url, r);
      return true;
    }));
    if (!got.every(Boolean)) return;
    await box.put(HOME, page);
    for (const r of await box.keys()) if (r.url !== HOME && !keep.includes(r.url) && /[?&]v=/.test(r.url) && !r.url.includes('v=' + v)) await box.delete(r);
  })().catch((err) => console.warn('files not kept', err)));
});

const later = (ms) => new Promise((r) => setTimeout(r, ms));
// The page: always the newest one, unless there is no signal or it takes longer than 4 seconds.
async function page(req) {
  const real = fetch(req), copy = await caches.match(HOME, { ignoreVary: true });
  if (!copy) return real;
  real.catch(() => {});
  return (await Promise.race([real.then((r) => (r.ok ? r : null), () => null), later(4000)])) || copy;
}
// Files: the kept one at once, refreshed in the background. Files with a version never change.
async function file(e) {
  const box = await caches.open(BOX), copy = await box.match(e.request.url, { ignoreVary: true });
  if (!copy) return fetch(e.request);
  if (!e.request.url.startsWith('https://esm.sh/')) e.waitUntil(fetch(e.request.url).then((r) => (r.ok ? box.put(e.request.url, r) : null)).catch(() => {}));
  return copy;
}
self.addEventListener('fetch', (e) => {
  const { request: r } = e, url = new URL(r.url);
  if (r.method !== 'GET') return;
  const home = url.href.split(/[?#]/)[0].replace(/index\.html$/, '') === HOME;
  if (r.mode === 'navigate') { if (home) e.respondWith(page(r)); return; }
  if (url.origin === 'https://esm.sh' || (url.href.startsWith(HOME) && /\.(js|css|woff2|png|webp)$/.test(url.pathname) && !r.headers.has('range'))) e.respondWith(file(e));
});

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
