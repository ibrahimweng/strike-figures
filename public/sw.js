/* Strike's notifications: a reminder the server pushes when one of your posts
   is due, shown even with the tool closed. Clicking it opens the post. This
   worker only shows notifications; it never touches the tool's requests. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {
    m = { title: 'Strike', body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(m.title || 'A post is due', {
      body: m.body || '',
      tag: m.tag || undefined,
      renotify: !!m.tag,
      icon: '/icon-192.png',
      badge: '/icon-badge.png',
      data: { url: m.url || '/#calendar' },
    }),
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/#calendar', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          return c.focus().then(w => (w && 'navigate' in w ? w.navigate(url.href) : undefined));
        }
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
