import type { AuthenticatedSessionUser } from "@brandtopost/providers";

/**
 * Production (main) strict waitlist-only gate:
 * Main domain serves ONLY the waitlist page (/ and /waitlist) and the public
 * waitlist API (/api/public/waitlist). Every other route redirects to /.
 */
const WAITLIST_PUBLIC_PREFIXES = [
  "/waitlist",
  "/api/public/waitlist",
] as const;

export type RouteGateDecision =
  | { action: "allow" }
  | { action: "redirect"; destination: "/" };

export function isPublicPathname(pathname: string): boolean {
  if (pathname === "/") {
    return true;
  }
  return WAITLIST_PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function evaluateRouteGate(input: {
  pathname: string;
  user: AuthenticatedSessionUser | null;
}): RouteGateDecision {
  if (isPublicPathname(input.pathname)) {
    return { action: "allow" };
  }

  return { action: "redirect", destination: "/" };
}
