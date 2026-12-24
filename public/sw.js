self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const orderRef = typeof data.order_ref === 'string' ? data.order_ref : '';
  const title = typeof data.title === 'string' && data.title ? data.title : 'Order update';
  const body =
    typeof data.body === 'string' && data.body
      ? data.body
      : orderRef
        ? `Your order ${orderRef} has an update.`
        : 'Your order has an update.';
  const icon = typeof data.icon === 'string' && data.icon ? data.icon : '/favicon.svg?v=2';
  const url =
    typeof data.url === 'string' && data.url
      ? data.url
      : orderRef
        ? `/bill/${encodeURIComponent(orderRef)}`
        : '/';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge: icon,
      data: { url },
      tag: orderRef ? `order-${orderRef}` : undefined,
      renotify: true,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = typeof data.url === 'string' && data.url ? data.url : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(url);
          }
          return undefined;
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
