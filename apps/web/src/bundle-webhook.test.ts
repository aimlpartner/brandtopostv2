import { createHmac, randomUUID } from "node:crypto";
import { resetEnvCache } from "@brandtopost/config";
import { getOrCreateWorkspacePosts } from "@brandtopost/db";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { POST } from "../app/api/webhooks/bundle-social/route";

describe("POST /api/webhooks/bundle-social", () => {
  const originalSecret = process.env.BUNDLE_SOCIAL_WEBHOOK_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.BUNDLE_SOCIAL_WEBHOOK_SECRET;
    } else {
      process.env.BUNDLE_SOCIAL_WEBHOOK_SECRET = originalSecret;
    }
    resetEnvCache();
  });

  it("rejects invalid webhook signatures with 401 when secret is configured", async () => {
    process.env.BUNDLE_SOCIAL_WEBHOOK_SECRET = "whsec_test_phase4_secret";
    resetEnvCache();

    const body = JSON.stringify({
      event: "post.published",
      externalPostId: "li_post_unauth",
    });

    const req = new NextRequest(
      "http://localhost:3000/api/webhooks/bundle-social",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-bundle-signature": "sha256=deadbeef",
        },
        body,
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("rejects invalid schema payloads with 400", async () => {
    delete process.env.BUNDLE_SOCIAL_WEBHOOK_SECRET;
    resetEnvCache();

    const req = new NextRequest(
      "http://localhost:3000/api/webhooks/bundle-social",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "unknown.event" }),
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("verifies HMAC signature and reconciles scheduled post to published", async () => {
    const secret = "whsec_test_phase4_hmac";
    process.env.BUNDLE_SOCIAL_WEBHOOK_SECRET = secret;
    resetEnvCache();

    const workspaceId = randomUUID();
    const scheduled = getOrCreateWorkspacePosts(workspaceId).find(
      (p) => p.status === "scheduled"
    )!;

    const rawBody = JSON.stringify({
      event: "post.published",
      externalPostId: "li_post_signed_ok",
      workspaceId,
      postId: scheduled.id,
      postUrl: "https://www.linkedin.com/feed/update/urn:li:share:signed_ok",
    });
    const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

    const req = new NextRequest(
      "http://localhost:3000/api/webhooks/bundle-social",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-bundle-signature": `sha256=${sig}`,
        },
        body: rawBody,
      }
    );

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      received: boolean;
      matched: boolean;
      resultingStatus: string;
    };
    expect(json.received).toBe(true);
    expect(json.matched).toBe(true);
    expect(json.resultingStatus).toBe("published");

    const after = getOrCreateWorkspacePosts(workspaceId).find(
      (p) => p.id === scheduled.id
    );
    expect(after?.status).toBe("published");
    expect(after?.externalPostId).toBe("li_post_signed_ok");
  });
});
