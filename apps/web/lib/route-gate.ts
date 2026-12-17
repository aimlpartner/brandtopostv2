import type { AuthenticatedSessionUser } from "@brandtopost/providers";

/**
 * Production (main) waitlist-only launch gate:
 * Only the landing page (/), waitlist (/waitlist), /landing-v2 redirect, and
 * public waitlist API (/api/public/waitlist) are exposed. All login and
 * workspace routes redirect cleanly to /waitlist.
 */
const WAITLIST_PUBLIC_PREFIXES = [
  "/waitlist",
  "/landing-v2",
  "/api/public/waitlist",
] as const;

export type RouteGateDecision =
  | { action: "allow" }
  | { action: "redirect"; destination: "/waitlist" };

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

  return { action: "redirect", destination: "/waitlist" };
}
