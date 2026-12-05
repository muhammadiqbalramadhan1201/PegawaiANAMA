/* Web Push Notification handler imported by Workbox Service Worker */

self.addEventListener('push', function (event) {
  let payload = {
    title: 'PegawaiMAN',
    body: 'Ada pemberitahuan baru di aplikasi kepegawaian.',
    tag: 'pegawaiman-notif',
    url: '/',
    menu: '',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: parsed.title || payload.title,
          body: parsed.body || payload.body,
          tag: parsed.tag || payload.tag,
          url: parsed.url || payload.url,
          menu: parsed.menu || '',
        };
      }
    }
  } catch {
    try {
      const text = event.data ? event.data.text() : '';
      if (text) payload.body = text;
    } catch {
      // keep default payload
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    renotify: true,
    vibrate: [150, 75, 150],
    data: {
      url: payload.url || '/',
      menu: payload.menu || '',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const notifData = (event.notification && event.notification.data) || {};
  const targetPath = typeof notifData.url === 'string' && notifData.url.startsWith('/') ? notifData.url : '/';
  const targetMenu = typeof notifData.menu === 'string' ? notifData.menu : '';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client && 'focus' in client) {
          if (targetMenu && 'postMessage' in client) {
            client.postMessage({ type: 'PUSH_NAVIGATE', menu: targetMenu });
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetPath);
      }
      return undefined;
    })
  );
});
