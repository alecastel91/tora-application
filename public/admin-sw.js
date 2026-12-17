// TORA Admin service worker: shows the founder's admin notifications and
// opens the right screen on tap. No fetch handler and no cache, so the
// dashboard always loads live.

// Take over open TORA Admin windows at once, so a tap can navigate them.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = null;
  try {
    data = event.data ? event.data.json() : null;
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  data = data || {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'TORA Admin', {
      body: data.body || '',
      tag: data.tag,
      // A grouped "N new applications" replaces the last one: still ring.
      renotify: !!data.tag,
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
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => new URL(w.url).pathname.startsWith('/admin'));
    if (open) {
      try {
        await open.focus();
        if ('navigate' in open) return await open.navigate(url);
      } catch {
        // A window this worker does not control cannot be navigated: open a fresh one.
      }
    }
    return self.clients.openWindow(url);
  })());
});

// The push service rotated this device's address: subscribe again and tell
// the backend (the session cookie rides along on same-origin fetches).
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const options = event.oldSubscription && event.oldSubscription.options;
    if (!options) return;
    const sub = event.newSubscription || await self.registration.pushManager.subscribe(options);
    await fetch('/api/admin/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
  })());
});
