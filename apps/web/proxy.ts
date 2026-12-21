import { createCorrelationId } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { evaluateRouteGate } from "./lib/route-gate";
import { SESSION_COOKIE_NAME } from "./lib/session";

/**
 * Next.js 16 Proxy convention (replaces deprecated middleware.ts; see ADR-0001).
 * Enforces Section 2.1 public vs. authenticated/onboarding routing gates.
 */
export async function proxy(request: NextRequest) {
  const correlationId =
    request.headers.get("x-correlation-id") ?? createCorrelationId("req");
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = token
    ? await getProviders().auth.verifySessionToken(token)
    : null;

  const decision = evaluateRouteGate({
    pathname: request.nextUrl.pathname,
    user,
  });

  if (decision.action === "redirect") {
    const redirectResponse = NextResponse.redirect(
      new URL(decision.destination, request.url)
    );
    redirectResponse.headers.set("x-correlation-id", correlationId);
    return redirectResponse;
  }

  const response = NextResponse.next();
  response.headers.set("x-correlation-id", correlationId);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|ingest(?:/|$)|api/telemetry(?:/|$)|api/webhooks(?:/|$)|api/inngest(?:/|$)|api/public(?:/|$)|\\.well-known(?:/|$)|favicon\\.ico|sw\\.js|service-worker\\.js|pdf\\.worker\\.min\\.mjs|workbox-|manifest\\.json|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
