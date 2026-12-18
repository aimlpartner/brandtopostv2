// Kill-switch service worker: replaces any legacy service worker from the
// previous BrandToPost site, clears stale Cache Storage entries, unregisters
// itself, and reloads open tabs onto the live deployment.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        if ("caches" in self) {
          const keys = await caches.keys();
          await Promise.all(keys.map((key) => caches.delete(key)));
        }
      } catch {
        // Ignore cache deletion failures so unregistration always runs.
      }

      await self.registration.unregister();

      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if ("navigate" in client && client.url) {
          client.navigate(client.url).catch(() => {});
        }
      }
    })()
  );
});
