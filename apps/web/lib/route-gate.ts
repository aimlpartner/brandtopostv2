import type { AuthenticatedSessionUser } from "@brandtopost/providers";

const PUBLIC_PREFIXES = [
  "/login",
  "/landing-v2",
  "/waitlist",
  "/changelog",
  "/auth/callback",
  "/api/auth/logout",
  "/demo",
  "/v/",
  "/r/",
  "/p/",
  "/api/public",
  "/api/fake-r2",
  "/api/inngest",
  "/api/webhooks",
  "/api/mcp",
  "/mcp",
  "/api/oauth",
  "/api/billing",
  "/ingest",
  "/.well-known",
] as const;

export const AUTH_NEXT_COOKIE_NAME = "btp_auth_next";

/**
 * Validates that a post-login `next` destination is a strictly local relative
 * path (never scheme-relative `//evil.com`, backslash `/\`, external origin, or
 * a self-loop back into `/login` or `/auth/callback`).
 */
export function sanitizeInternalRedirectPath(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return null;
    }
    if (
      parsed.pathname === "/login" ||
      parsed.pathname.startsWith("/login/") ||
      parsed.pathname === "/auth/callback" ||
      parsed.pathname.startsWith("/auth/callback/")
    ) {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export type RouteGateDecision =
  | { action: "allow" }
  | { action: "redirect"; destination: "/login" | "/onboarding" | "/posts" };

export function isPublicPathname(pathname: string): boolean {
  if (pathname === "/" || pathname.endsWith(".html")) {
    return true;
  }
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

export function evaluateRouteGate(input: {
  pathname: string;
  user: AuthenticatedSessionUser | null;
}): RouteGateDecision {
  if (isPublicPathname(input.pathname)) {
    return { action: "allow" };
  }

  if (!input.user) {
    return { action: "redirect", destination: "/login" };
  }

  if (input.pathname.startsWith("/api/")) {
    return { action: "allow" };
  }

  const isAdminRoute =
    input.pathname === "/admin" || input.pathname.startsWith("/admin/");
  if (isAdminRoute) {
    return { action: "allow" };
  }

  const isOnboardingRoute =
    input.pathname === "/onboarding" ||
    input.pathname.startsWith("/onboarding/");

  if (!input.user.onboardingCompleted && !isOnboardingRoute) {
    return { action: "redirect", destination: "/onboarding" };
  }

  if (input.user.onboardingCompleted && isOnboardingRoute) {
    return { action: "redirect", destination: "/posts" };
  }

  return { action: "allow" };
}
