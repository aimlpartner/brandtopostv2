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
