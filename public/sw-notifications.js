/* Service Worker notification interaction handlers for S.O.P. V6 (PC + Mobile) */

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = (event.notification && event.notification.data) || {};
  const action = event.action || '';

  // Support snooze action button when OS supports notification actions
  if (action === 'snooze') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
        for (const client of clientsList) {
          client.postMessage({
            type: 'SOP_NOTIFICATION_SNOOZE',
            ruleId: data.ruleId || null,
            title: event.notification.title || 'Recordatorio S.O.P.',
            body: event.notification.body || '',
            minutes: 10,
            targetTab: data.targetTab || 'agenda',
          });
          if ('focus' in client) {
            return client.focus();
          }
        }
        return undefined;
      })
    );
    return;
  }

  const fallbackUrl = (self.registration && self.registration.scope) || './';
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : fallbackUrl;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'SOP_NOTIFICATION_OPEN',
            targetTab: data.targetTab || 'agenda',
            isoDate: data.isoDate || null,
            hour: typeof data.hour === 'number' ? data.hour : null,
            ruleId: data.ruleId || null,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = { title: 'Sistema Operativo Planificador', body: 'Tienes una alerta programada.' };
  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      payload = {
        title: typeof parsed.title === 'string' ? parsed.title : payload.title,
        body: typeof parsed.body === 'string' ? parsed.body : payload.body,
      };
    }
  } catch {
    payload.body = event.data.text() || payload.body;
  }

  const scopeUrl = (self.registration && self.registration.scope) || './';
  const iconUrl = new URL('pwa-192x192.png', scopeUrl).href;

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: iconUrl,
      badge: iconUrl,
      vibrate: [180, 90, 180],
      tag: 'sop-push-alert',
      data: { url: scopeUrl, targetTab: 'agenda' },
    })
  );
});
