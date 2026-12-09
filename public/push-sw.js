/* LE BOIS — notifications sur le téléphone (importé par le service worker généré par vite-plugin-pwa).
   Le serveur n'envoie que du texte court : titre, extrait, adresse à ouvrir. */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "LE BOIS";
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/notifications";

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // L'application est ouverte et visible : elle a déjà ses pastilles, pas de bannière en plus (comme WhatsApp).
      if (windows.some((w) => w.visibilityState === "visible")) {
        windows.forEach((w) => w.postMessage({ type: "push-received" }));
        return;
      }
      try {
        if (self.navigator && self.navigator.setAppBadge) await self.navigator.setAppBadge();
      } catch (e) { /* non supporté */ }
      await self.registration.showNotification(title, {
        body: data.body || "",
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/notifications";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if ("focus" in w) {
          await w.focus();
          if ("navigate" in w) {
            try { await w.navigate(target); } catch (e) { w.postMessage({ type: "open-url", url: target }); }
          } else {
            w.postMessage({ type: "open-url", url: target });
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
