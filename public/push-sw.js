/* Web Push Notification handler injected synchronously at top-level of Service Worker */

self.addEventListener('message', function (event) {
  if (event && event.data && event.data.type === 'SKIP_WAITING' && self.skipWaiting) {
    self.skipWaiting();
  }
});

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

  const uniqueTag = payload.tag
    ? payload.tag + '-' + Date.now()
    : 'pegawaiman-notif-' + Date.now();

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/assets/aistudio/1796442754168_f7a6bb75.png',
    tag: uniqueTag,
    renotify: true,
    vibrate: [150, 75, 150],
    data: {
      url: payload.url || '/',
      menu: payload.menu || '',
    },
  };

  const showPromise = self.registration
    .showNotification(payload.title, options)
    .catch(function () {
      return self.registration.showNotification(payload.title, {
        body: payload.body,
        data: options.data,
      });
    });

  const notifyClientsPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client && 'postMessage' in client) {
          client.postMessage({ type: 'PUSH_RECEIVED', payload: payload });
        }
      }
    })
    .catch(function () {});

  event.waitUntil(Promise.all([showPromise, notifyClientsPromise]));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const notifData = (event.notification && event.notification.data) || {};
  const targetPath =
    typeof notifData.url === 'string' && notifData.url.startsWith('/') ? notifData.url : '/';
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
