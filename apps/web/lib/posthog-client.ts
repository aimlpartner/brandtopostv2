"use client";

import posthog from "posthog-js";

let initialized = false;
let lastIdentifiedUserId: string | null = null;

function resolveUiHost(): string {
  const ingestHost =
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com";
  if (ingestHost.includes("eu.i.posthog.com") || ingestHost.includes("eu.posthog.com")) {
    return "https://eu.posthog.com";
  }
  return "https://us.posthog.com";
}

export function isPostHogClientConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim());
}

/**
 * Lazily initializes posthog-js on the client with:
 * - First-party /ingest reverse proxy (bypasses ad-blockers)
 * - Video Session Replay with strict input & rich-text draft masking
 * - Click / Scroll Heatmaps & Dead-Click Autocapture
 */
export function ensurePostHogClientInitialized(): boolean {
  if (typeof window === "undefined") return false;
  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!apiKey) return false;
  if (window.location.pathname.startsWith("/admin")) {
    if (initialized) {
      try {
        posthog.stopSessionRecording();
      } catch {
        // ignore
      }
    }
    return false;
  }

  if (initialized) {
    return true;
  }

  try {
    posthog.init(apiKey, {
      api_host: "/ingest",
      ui_host: resolveUiHost(),
      person_profiles: "identified_only",
      capture_pageview: false,
      capture_pageleave: true,
      autocapture: true,
      enable_heatmaps: true,
      capture_dead_clicks: true,
      disable_session_recording: false,
      session_recording: {
        maskAllInputs: true,
        maskTextSelector: "[data-ph-mask], textarea, [contenteditable='true']",
        blockSelector: "[data-ph-no-capture]",
      },
      loaded: (ph) => {
        try {
          if (window.location.pathname.startsWith("/admin")) {
            ph.stopSessionRecording();
          }
        } catch {
          // ignore
        }
      },
    });
    initialized = true;
    return true;
  } catch {
    return false;
  }
}

export function identifyPostHogClientUser(identity: {
  userId: string;
  workspaceId: string;
  email?: string;
  fullName?: string;
  plan?: string;
}): void {
  if (!ensurePostHogClientInitialized()) return;
  if (lastIdentifiedUserId === identity.userId) return;
  try {
    posthog.identify(identity.userId, {
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.fullName ? { name: identity.fullName } : {}),
      ...(identity.plan ? { plan: identity.plan } : {}),
      workspace_id: identity.workspaceId,
    });
    lastIdentifiedUserId = identity.userId;
  } catch {
    // Non-blocking
  }
}

export function capturePostHogClientEvent(
  eventName: string,
  properties: Record<string, unknown>
): void {
  if (!ensurePostHogClientInitialized()) return;
  try {
    posthog.capture(eventName, properties);
  } catch {
    // Non-blocking
  }
}

export function stopPostHogRecordingIfActive(): void {
  if (!initialized) return;
  try {
    posthog.stopSessionRecording();
  } catch {
    // ignore
  }
}
