"use client";

import { useEffect } from "react";

/**
 * Unregisters any leftover service workers from legacy BrandToPost deployments
 * (regardless of script filename) and clears stale Cache Storage entries.
 */
export function ServiceWorkerCleanup() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        if (cancelled || registrations.length === 0) {
          return;
        }

        await Promise.all(
          registrations.map((registration) =>
            registration.unregister().catch(() => false)
          )
        );

        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((key) => window.caches.delete(key)));
        }
      } catch {
        // Best-effort cleanup; never block app rendering.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
