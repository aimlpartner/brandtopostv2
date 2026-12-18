import { describe, expect, it } from "vitest";
import { evaluateRouteGate, isPublicPathname } from "../lib/route-gate";
import { config as proxyConfig } from "../proxy";

describe("@brandtopost/web waitlist-only route gate (main)", () => {
  it("allows only /, /waitlist, and /api/public/waitlist", () => {
    expect(evaluateRouteGate({ pathname: "/", user: null })).toEqual({
      action: "allow",
    });
    expect(evaluateRouteGate({ pathname: "/waitlist", user: null })).toEqual({
      action: "allow",
    });
    expect(isPublicPathname("/api/public/waitlist")).toBe(true);
    expect(
      evaluateRouteGate({ pathname: "/api/public/waitlist", user: null })
    ).toEqual({ action: "allow" });
  });

  it("redirects login, landing-v2, onboarding, and workspace routes to /", () => {
    for (const pathname of ["/login", "/landing-v2", "/posts", "/onboarding"]) {
      expect(evaluateRouteGate({ pathname, user: null })).toEqual({
        action: "redirect",
        destination: "/",
      });
    }
    expect(
      evaluateRouteGate({
        pathname: "/posts",
        user: {
          userId: "00000000-0000-4000-a000-000000000001",
          email: "arjun@brandtopost.com",
          fullName: "Arjun Mehta",
          workspaceId: "00000000-0000-4000-a000-000000000002",
          onboardingCompleted: true,
          onboardingStep: 8,
        },
      })
    ).toEqual({
      action: "redirect",
      destination: "/",
    });
  });

  it("excludes service worker and root metadata assets from proxy matcher", () => {
    const matcherRegex = new RegExp(`^${proxyConfig.matcher[0]}$`);

    for (const staticPath of [
      "/sw.js",
      "/service-worker.js",
      "/workbox-abc123.js",
      "/manifest.json",
      "/manifest.webmanifest",
      "/robots.txt",
      "/sitemap.xml",
      "/favicon.ico",
      "/b2plogo.png",
    ]) {
      expect(matcherRegex.test(staticPath), staticPath).toBe(false);
    }

    for (const appPath of ["/", "/login", "/waitlist", "/posts", "/api/mcp"]) {
      expect(matcherRegex.test(appPath), appPath).toBe(true);
    }
  });
});
