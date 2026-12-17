import { describe, expect, it } from "vitest";
import { evaluateRouteGate, isPublicPathname } from "../lib/route-gate";

describe("@brandtopost/web waitlist-only route gate (main)", () => {
  it("allows landing page, waitlist, landing-v2 redirect, and waitlist API", () => {
    expect(evaluateRouteGate({ pathname: "/", user: null })).toEqual({
      action: "allow",
    });
    expect(evaluateRouteGate({ pathname: "/waitlist", user: null })).toEqual({
      action: "allow",
    });
    expect(evaluateRouteGate({ pathname: "/landing-v2", user: null })).toEqual({
      action: "allow",
    });
    expect(isPublicPathname("/api/public/waitlist")).toBe(true);
    expect(
      evaluateRouteGate({ pathname: "/api/public/waitlist", user: null })
    ).toEqual({ action: "allow" });
  });

  it("redirects login, onboarding, and workspace routes to /waitlist", () => {
    expect(evaluateRouteGate({ pathname: "/login", user: null })).toEqual({
      action: "redirect",
      destination: "/waitlist",
    });
    expect(evaluateRouteGate({ pathname: "/posts", user: null })).toEqual({
      action: "redirect",
      destination: "/waitlist",
    });
    expect(evaluateRouteGate({ pathname: "/onboarding", user: null })).toEqual({
      action: "redirect",
      destination: "/waitlist",
    });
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
      destination: "/waitlist",
    });
  });
});
