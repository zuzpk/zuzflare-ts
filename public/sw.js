// public/sw.js
// ---------------------------------------------------------------
// 1. Force immediate activation (skipWaiting + claim)
// ---------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ---------------------------------------------------------------
// 2. Push -> show notification + try to play sound in open tab
// ---------------------------------------------------------------
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'New Message';
  const body = payload.body || 'You have a new notification';
  const url = payload.url || '/';
  const tag = payload.tag || `push-${Date.now()}`;
  const silent = Boolean(payload.silent);
  const requireInteraction = Boolean(payload.requireInteraction);
  const soundUrl = payload.soundUrl || '/sounds/notification.wav';

  const notificationOptions = {
    body,
    icon: payload.icon || '/imgs/zuz-logo.png',
    badge: '/imgs/zuz-logo.png',
    tag,
    data: { url },
    requireInteraction,
    silent,
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, notificationOptions);

      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (!silent && windows.length > 0) {
        windows.forEach((client) => {
          client.postMessage({
            type: 'PUSH_NOTIFICATION',
            soundUrl,
          });
        });
      }
    })()
  );
});

// ---------------------------------------------------------------
// 3. Notification click -> focus or open the URL
// ---------------------------------------------------------------
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl = event.notification.data?.url || '/';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url === targetUrl && 'focus' in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow?.(targetUrl);
      })
  );
});
