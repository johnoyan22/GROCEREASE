const cacheName = 'grocerease-shopper-offline-v1';
const offlinePage = '/shopper-offline.html';
const offlineIcon = '/shopper-icon-192.png';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([offlinePage, offlineIcon])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('grocerease-shopper-offline-') && key !== cacheName).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  if (url.pathname === offlineIcon) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(offlineIcon)).then(response => response ?? fetch(event.request)));
    return;
  }
  if (event.request.mode !== 'navigate' || !url.pathname.startsWith('/shopper/')) return;
  event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then(cache => cache.match(offlinePage))));
});

self.addEventListener('push', event => {
  if (!event.data) return;
  let message;
  try { message = event.data.json(); } catch { return; }
  if (!/^[1-9]\d*$/.test(message.order) || !/^order-event-\d+$/.test(message.tag)) return;
  event.waitUntil(self.registration.showNotification('GrocerEase', {
    body: message.body, icon: offlineIcon, tag: message.tag, data: { order: message.order },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const order = event.notification.data?.order;
  if (!/^[1-9]\d*$/.test(order)) return;
  const url = new URL('/shopper/dashboard?tab=Orders&order=' + order, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clients => {
    const existing = clients.find(client => new URL(client.url).pathname.startsWith('/shopper/'));
    if (existing) {
      const addressed = await existing.navigate(url);
      if (addressed) return addressed.focus();
    }
    return self.clients.openWindow(url);
  }));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'clear-order-notifications') {
    event.waitUntil(self.registration.getNotifications().then(notifications => notifications.forEach(notification => notification.close())));
  }
});
