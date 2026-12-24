import { describe, expect, it } from "vitest";
import {
  evaluateRouteGate,
  isPublicPathname,
  sanitizeInternalRedirectPath,
} from "../lib/route-gate";
import { config as proxyConfig } from "../proxy";

describe("@brandtopost/web route gate (Section 2.1)", () => {
  it("allows public routes without session", () => {
    expect(evaluateRouteGate({ pathname: "/login", user: null })).toEqual({
      action: "allow",
    });
    expect(
      evaluateRouteGate({ pathname: "/v/tok_12345", user: null })
    ).toEqual({ action: "allow" });
    expect(
      evaluateRouteGate({ pathname: "/api/webhooks/bundle-social", user: null })
    ).toEqual({ action: "allow" });
    expect(
      evaluateRouteGate({ pathname: "/api/inngest", user: null })
    ).toEqual({ action: "allow" });
    expect(isPublicPathname("/api/auth/logout")).toBe(true);
    expect(
      evaluateRouteGate({ pathname: "/api/auth/logout", user: null })
    ).toEqual({ action: "allow" });
    expect(isPublicPathname("/changelog")).toBe(true);
    expect(isPublicPathname("/changelog/rss.xml")).toBe(true);
    expect(
      evaluateRouteGate({ pathname: "/changelog", user: null })
    ).toEqual({ action: "allow" });
    expect(
      evaluateRouteGate({ pathname: "/changelog/rss.xml", user: null })
    ).toEqual({ action: "allow" });
  });

  it("redirects unauthenticated protected requests to /login", () => {
    expect(evaluateRouteGate({ pathname: "/posts", user: null })).toEqual({
      action: "redirect",
      destination: "/login",
    });
  });

  it("routes incomplete onboarding users to /onboarding and completed users to /posts", () => {
    const newUser = {
      userId: "00000000-0000-4000-a000-000000000001",
      email: "arjun@brandtopost.com",
      fullName: "Arjun Mehta",
      workspaceId: "00000000-0000-4000-a000-000000000002",
      onboardingCompleted: false,
      onboardingStep: 3,
    };

    expect(evaluateRouteGate({ pathname: "/posts", user: newUser })).toEqual({
      action: "redirect",
      destination: "/onboarding",
    });
    expect(
      evaluateRouteGate({ pathname: "/onboarding", user: newUser })
    ).toEqual({ action: "allow" });

    const returningUser = { ...newUser, onboardingCompleted: true };
    expect(
      evaluateRouteGate({ pathname: "/onboarding", user: returningUser })
    ).toEqual({
      action: "redirect",
      destination: "/posts",
    });
    expect(
      evaluateRouteGate({ pathname: "/posts", user: returningUser })
    ).toEqual({ action: "allow" });
  });

  it("requires authentication for /admin but does not trap admins in /onboarding", () => {
    expect(evaluateRouteGate({ pathname: "/admin", user: null })).toEqual({
      action: "redirect",
      destination: "/login",
    });
    expect(
      evaluateRouteGate({ pathname: "/admin/users", user: null })
    ).toEqual({
      action: "redirect",
      destination: "/login",
    });

    const incompleteOnboardingAdmin = {
      userId: "00000000-0000-4000-a000-000000000001",
      email: "founder@brandtopost.com",
      fullName: "Founder",
      workspaceId: "00000000-0000-4000-a000-000000000002",
      onboardingCompleted: false,
      onboardingStep: 1,
    };

    expect(
      evaluateRouteGate({
        pathname: "/admin",
        user: incompleteOnboardingAdmin,
      })
    ).toEqual({ action: "allow" });
    expect(
      evaluateRouteGate({
        pathname: "/admin/ai-usage",
        user: incompleteOnboardingAdmin,
      })
    ).toEqual({ action: "allow" });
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

    for (const appPath of [
      "/",
      "/login",
      "/waitlist",
      "/changelog",
      "/posts",
      "/api/mcp",
    ]) {
      expect(matcherRegex.test(appPath), appPath).toBe(true);
    }
  });

  it("sanitizes post-login next redirect paths and blocks open redirects or auth loops", () => {
    expect(
      sanitizeInternalRedirectPath(
        "/api/oauth/authorize?response_type=code&client_id=btp_mcp_1&state=abc"
      )
    ).toBe(
      "/api/oauth/authorize?response_type=code&client_id=btp_mcp_1&state=abc"
    );
    expect(sanitizeInternalRedirectPath("/analytics?tab=mcp")).toBe(
      "/analytics?tab=mcp"
    );

    expect(sanitizeInternalRedirectPath("https://evil.example/pwn")).toBeNull();
    expect(sanitizeInternalRedirectPath("//evil.example/pwn")).toBeNull();
    expect(sanitizeInternalRedirectPath("/\\evil.example/pwn")).toBeNull();
    expect(sanitizeInternalRedirectPath("javascript:alert(1)")).toBeNull();
    expect(sanitizeInternalRedirectPath("/login?next=/posts")).toBeNull();
    expect(sanitizeInternalRedirectPath("/auth/callback?code=123")).toBeNull();
    expect(sanitizeInternalRedirectPath("")).toBeNull();
    expect(sanitizeInternalRedirectPath(null)).toBeNull();
  });
});
