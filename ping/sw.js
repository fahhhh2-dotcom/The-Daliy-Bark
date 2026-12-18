// Ping service worker: lets Ping be installed as an app, and shows calls and
// messages as pop-ups even when Ping is closed. It always uses the network,
// so you never get an old version of Ping.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {} } catch { }
  if (!d.ping) return;
  e.waitUntil((async () => {
    // If Ping is already open and on screen, it shows the call/message itself
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(w => w.visibilityState === 'visible' && w.focused)) return;
    const call = d.ping === 'call';
    await self.registration.showNotification(d.title || 'Ping', {
      body: d.body || '', tag: d.tag || 'ping', renotify: true,
      icon: 'icon-192.png', badge: 'icon-192.png',
      requireInteraction: call, vibrate: call ? [400, 200, 400, 200, 400, 200, 400] : [120, 60, 120],
      data: { url: d.url || './' }
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(w => {
    const open = w.find(c => c.url.includes('/ping'));
    return open ? open.focus() : self.clients.openWindow(url);
  }));
});
