import { randomBytes, randomUUID } from "node:crypto";
import { resetEnvCache } from "@brandtopost/config";
import {
  computePkceS256Challenge,
  getWorkspaceMonthlyUsageSummary,
} from "@brandtopost/db";
import {
  buildStripeSignatureHeaderForTests,
  getProviders,
} from "@brandtopost/providers";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { GET as wellKnownAuthGet } from "../app/.well-known/oauth-authorization-server/route";
import { GET as wellKnownResourceGet } from "../app/.well-known/oauth-protected-resource/route";
import { GET as mcpGet, POST as mcpPost } from "../app/api/mcp/route";
import { GET as oauthAuthorizeGet } from "../app/api/oauth/authorize/route";
import { POST as oauthRegisterPost } from "../app/api/oauth/register/route";
import { POST as oauthTokenPost } from "../app/api/oauth/token/route";
import { POST as stripeWebhookPost } from "../app/api/webhooks/stripe/route";
import { SESSION_COOKIE_NAME } from "../lib/session";

describe("Phase 6 Web Routes: OAuth 2.1 PKCE, /api/mcp Streamable HTTP & /api/webhooks/stripe", () => {
  const originalStripeSecret = process.env.STRIPE_WEBHOOK_SECRET;

  afterEach(() => {
    if (originalStripeSecret === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = originalStripeSecret;
    }
    resetEnvCache();
  });

  it("serves RFC 8414 & RFC 9728 OAuth 2.1 discovery metadata and executes HTTP OAuth PKCE -> /api/mcp tool call", async () => {
    // 1. Discovery endpoints
    const metaRes = await wellKnownAuthGet(
      new NextRequest("http://localhost:3000/.well-known/oauth-authorization-server")
    );
    expect(metaRes.status).toBe(200);
    const metaJson = (await metaRes.json()) as {
      code_challenge_methods_supported: string[];
    };
    expect(metaJson.code_challenge_methods_supported).toEqual(["S256"]);

    const resMeta = await wellKnownResourceGet(
      new NextRequest("http://localhost:3000/.well-known/oauth-protected-resource")
    );
    expect(resMeta.status).toBe(200);

    // 2. Unauthenticated /api/mcp returns 401 with WWW-Authenticate resource_metadata header
    const unauthMcp = await mcpGet(
      new NextRequest("http://localhost:3000/api/mcp")
    );
    expect(unauthMcp.status).toBe(401);
    expect(unauthMcp.headers.get("www-authenticate")).toContain(
      "/.well-known/oauth-protected-resource"
    );

    // 3. Dynamic Client Registration
    const dcrReq = new NextRequest("http://localhost:3000/api/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Cursor E2E Client",
        redirect_uris: ["http://127.0.0.1:54321/callback"],
      }),
    });
    const dcrRes = await oauthRegisterPost(dcrReq);
    expect(dcrRes.status).toBe(201);
    const dcrJson = (await dcrRes.json()) as { client_id: string };

    // 4. Issue session token for user & approve OAuth PKCE S256
    const workspaceId = randomUUID();
    const userId = randomUUID();
    const sessionToken = await getProviders().auth.issueSessionTokenForUser({
      userId,
      email: "arjun@brandtopost.com",
      fullName: "Arjun Mehta",
      workspaceId,
      onboardingCompleted: true,
      onboardingStep: 8,
    });

    const verifier = randomBytes(32).toString("base64url");
    const challenge = computePkceS256Challenge(verifier);
    const authUrl = new URL("http://localhost:3000/api/oauth/authorize");
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", dcrJson.client_id);
    authUrl.searchParams.set("redirect_uri", "http://127.0.0.1:54321/callback");
    authUrl.searchParams.set("code_challenge", challenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("state", "st_99");
    authUrl.searchParams.set("approve", "1");

    const authReq = new NextRequest(authUrl.toString(), {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
      },
    });
    const authRes = await oauthAuthorizeGet(authReq);
    expect(authRes.status).toBe(302);
    const redirectLoc = new URL(authRes.headers.get("location") ?? "");
    const code = redirectLoc.searchParams.get("code") ?? "";
    expect(code).toContain("btp_ac_");

    // 5. Exchange code for Bearer token via application/x-www-form-urlencoded
    const tokenForm = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: "http://127.0.0.1:54321/callback",
      client_id: dcrJson.client_id,
      code_verifier: verifier,
    });
    const tokReq = new NextRequest("http://localhost:3000/api/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenForm.toString(),
    });
    const tokRes = await oauthTokenPost(tokReq);
    expect(tokRes.status).toBe(200);
    const tokJson = (await tokRes.json()) as { access_token: string };

    // 6. Call Streamable HTTP /api/mcp tools/list
    const mcpCallReq = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokJson.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 10,
        method: "tools/list",
      }),
    });
    const mcpCallRes = await mcpPost(mcpCallReq);
    expect(mcpCallRes.status).toBe(200);
    expect(mcpCallRes.headers.get("mcp-session-id")).toContain("mcp_sess_");
    const mcpJson = (await mcpCallRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(mcpJson.result.tools).toHaveLength(9);
  });

  it("verifies Stripe-Signature HMAC-SHA256 on /api/webhooks/stripe and upgrades workspace idempotently", async () => {
    const secret = "whsec_phase6_route_test";
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    resetEnvCache();

    const workspaceId = randomUUID();
    const rawBody = JSON.stringify({
      id: `evt_team_${workspaceId}`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: workspaceId,
          customer: "cus_team_1",
          subscription: "sub_team_1",
          metadata: {
            workspaceId,
            plan: "team",
          },
        },
      },
    });

    // Reject forged signature -> 401
    const badRes = await stripeWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=1700000000,v1=deadbeef",
        },
        body: rawBody,
      })
    );
    expect(badRes.status).toBe(401);

    // Valid signature -> 200 + Team plan (100 visuals/mo)
    const validSig = buildStripeSignatureHeaderForTests({
      rawBody,
      webhookSecret: secret,
    });
    const okRes = await stripeWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": validSig,
        },
        body: rawBody,
      })
    );
    expect(okRes.status).toBe(200);
    expect(getWorkspaceMonthlyUsageSummary(workspaceId).plan).toBe("team");
    expect(getWorkspaceMonthlyUsageSummary(workspaceId).visualsLimit).toBe(100);

    // Duplicate delivery -> 200 deduplicated
    const dupRes = await stripeWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": validSig,
        },
        body: rawBody,
      })
    );
    const dupJson = (await dupRes.json()) as { deduplicated: boolean };
    expect(dupJson.deduplicated).toBe(true);
  });
});
