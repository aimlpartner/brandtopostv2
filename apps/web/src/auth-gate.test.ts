import { describe, expect, it } from "vitest";
import { evaluateRouteGate, isPublicPathname } from "../lib/route-gate";

describe("@brandtopost/web route gate (Section 2.1)", () => {
  it("allows public routes without session", () => {
    expect(evaluateRouteGate({ pathname: "/login", user: null })).toEqual({
      action: "allow",
    });
    expect(evaluateRouteGate({ pathname: "/waitlist", user: null })).toEqual({
      action: "allow",
    });
    expect(
      evaluateRouteGate({ pathname: "/api/public/waitlist", user: null })
    ).toEqual({ action: "allow" });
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
});
