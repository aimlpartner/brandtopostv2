/**
 * Lightweight, non-blocking server-side PostHog capture helper using PostHog's
 * public HTTP Capture API (zero external SDK dependency). Completely dormant
 * unless NEXT_PUBLIC_POSTHOG_KEY is configured.
 */
export function capturePostHogServerEvent(input: {
  distinctId: string;
  workspaceId: string;
  event: string;
  properties?: Record<string, unknown>;
}): void {
  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!apiKey) return;

  const host = (
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com"
  ).replace(/\/$/, "");

  try {
    void fetch(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        event: input.event,
        distinct_id: input.distinctId,
        timestamp: new Date().toISOString(),
        properties: {
          $lib: "brandtopost-server",
          workspace_id: input.workspaceId,
          ...(input.properties ?? {}),
        },
      }),
    }).catch(() => {
      // Non-blocking: never disrupt server API handlers
    });
  } catch {
    // ignore
  }
}
