// TORA Admin service worker: shows the founder's admin notifications and
// opens the right screen on tap. No fetch handler and no cache, so the
// dashboard always loads live.

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'TORA Admin', {
      body: data.body || '',
      tag: data.tag,
      icon: '/admin-app/icon-192.png',
      data: { url: data.url },
    })
  );
});

// Only same-origin admin screens open from a notification.
function targetUrl(raw) {
  try {
    const url = new URL(raw || '/admin', self.location.origin);
    if (url.origin === self.location.origin && url.pathname.startsWith('/admin')) return url.href;
  } catch {}
  return new URL('/admin', self.location.origin).href;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = targetUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname.startsWith('/admin'));
      if (open) return open.focus().then((w) => (w && 'navigate' in w ? w.navigate(url) : w));
      return self.clients.openWindow(url);
    })
  );
});
