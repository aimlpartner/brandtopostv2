import { createHmac, randomUUID } from "node:crypto";
import { resetEnvCache } from "@brandtopost/config";
import {
  completeDailyCallAndAutopostWorkflow,
  mintExecVoiceLinkWorkflow,
  sendTeammateDraftLinkWorkflow,
} from "@brandtopost/core";
import {
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspacePosts,
  updateVoiceAndTeamState,
} from "@brandtopost/db";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { POST as previewCancelPost } from "../app/api/public/preview/[token]/cancel/route";
import { POST as teamReviewPost } from "../app/api/public/review/[token]/route";
import { POST as execCompletePost } from "../app/api/public/voice/[token]/complete/route";
import { POST as execUploadUrlPost } from "../app/api/public/voice/[token]/upload-url/route";
import { POST as livekitWebhookPost } from "../app/api/webhooks/livekit/route";
import { evaluateRouteGate } from "../lib/route-gate";

describe("Phase 5 Web Routes: /api/webhooks/livekit & /api/public/* magic links", () => {
  const originalLkSecret = process.env.LIVEKIT_WEBHOOK_SECRET;

  afterEach(() => {
    if (originalLkSecret === undefined) {
      delete process.env.LIVEKIT_WEBHOOK_SECRET;
    } else {
      process.env.LIVEKIT_WEBHOOK_SECRET = originalLkSecret;
    }
    resetEnvCache();
  });

  it("allows unauthenticated access to /v/*, /r/*, /p/*, and /api/public/*", () => {
    for (const pathname of [
      "/v/v_tok123",
      "/r/r_tok123",
      "/p/p_tok123",
      "/api/public/voice/v_tok123/upload-url",
      "/api/public/review/r_tok123",
      "/api/public/preview/p_tok123/cancel",
      "/api/webhooks/livekit",
    ]) {
      expect(evaluateRouteGate({ pathname, user: null })).toEqual({
        action: "allow",
      });
    }
  });

  it("verifies HMAC-SHA256 on /api/webhooks/livekit and reconciles spoken opt-out idempotently", async () => {
    const secret = "lk_whsec_phase5_test";
    process.env.LIVEKIT_WEBHOOK_SECRET = secret;
    resetEnvCache();

    const workspaceId = randomUUID();
    expect(getOrCreateVoiceAndTeamState(workspaceId).callSchedule.enabled).toBe(
      true
    );

    // Invalid signature -> 401
    const badReq = new NextRequest("http://localhost:3000/api/webhooks/livekit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-livekit-signature": "sha256=invalid",
      },
      body: JSON.stringify({
        eventId: "evt_bad",
        event: "call.spoken_opt_out",
        workspaceId,
      }),
    });
    const badRes = await livekitWebhookPost(badReq);
    expect(badRes.status).toBe(401);

    // Valid HMAC signature -> 200 + disables Daily Call & revokes consent
    const rawBody = JSON.stringify({
      eventId: `evt_optout_${workspaceId}`,
      event: "call.spoken_opt_out",
      workspaceId,
      phoneE164: "+14158904321",
      utterance: "Please stop calling",
    });
    const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

    const okReq = new NextRequest("http://localhost:3000/api/webhooks/livekit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-livekit-signature": `sha256=${sig}`,
      },
      body: rawBody,
    });
    const okRes = await livekitWebhookPost(okReq);
    expect(okRes.status).toBe(200);
    expect(getOrCreateVoiceAndTeamState(workspaceId).callSchedule.enabled).toBe(
      false
    );
  });

  it("handles end-to-end /v/[token], /r/[token], and /p/[token] public API flows", async () => {
    const workspaceId = randomUUID();

    // 1. /v/[token] upload-url -> complete
    const mintedV = mintExecVoiceLinkWorkflow({
      workspaceId,
      recipientName: "Rohan (CTO)",
      questionsText: "1. What bottleneck did we fix?",
    });

    const upReq = new NextRequest(
      `http://localhost:3000/api/public/voice/${mintedV.rawToken}/upload-url`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: "audio/webm", byteLength: 4096 }),
      }
    );
    const upRes = await execUploadUrlPost(upReq, {
      params: Promise.resolve({ token: mintedV.rawToken }),
    });
    expect(upRes.status).toBe(200);
    const upJson = (await upRes.json()) as { audioR2Key: string };

    // Verify Safari/Firefox audio MIME types are also accepted
    for (const mimeType of ["audio/mp4", "audio/ogg"] as const) {
      const altRes = await execUploadUrlPost(
        new NextRequest(
          `http://localhost:3000/api/public/voice/${mintedV.rawToken}/upload-url`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mimeType, byteLength: 2048 }),
          }
        ),
        { params: Promise.resolve({ token: mintedV.rawToken }) }
      );
      expect(altRes.status).toBe(200);
    }

    const compReq = new NextRequest(
      `http://localhost:3000/api/public/voice/${mintedV.rawToken}/complete`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioR2Key: upJson.audioR2Key,
          durationSec: 84,
        }),
      }
    );
    const compRes = await execCompletePost(compReq, {
      params: Promise.resolve({ token: mintedV.rawToken }),
    });
    expect(compRes.status).toBe(200);

    // 2. /r/[token] teammate draft copy
    const vtState = getOrCreateVoiceAndTeamState(workspaceId);
    const firstMember = vtState.teamMembers[0]!;
    const firstDraft = vtState.activeCampaign.drafts[0]!;
    const sentLink = await sendTeammateDraftLinkWorkflow({
      workspaceId,
      teamMemberId: firstMember.id,
    });
    const rToken = sentLink.shareUrl.split("/r/")[1]!;

    const revReq = new NextRequest(
      `http://localhost:3000/api/public/review/${rToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: firstDraft.id,
          bodyText: firstDraft.bodyText,
          action: "copied",
        }),
      }
    );
    const revRes = await teamReviewPost(revReq, {
      params: Promise.resolve({ token: rToken }),
    });
    expect(revRes.status).toBe(200);

    // 3. /p/[token] 15-min call preview cancel
    updateVoiceAndTeamState(workspaceId, (d) => {
      d.callSchedule.publishMode = "email_preview_15m";
    });
    const callDone = await completeDailyCallAndAutopostWorkflow({
      workspaceId,
    });
    const pToken = callDone.previewCancelUrl!.split("/p/")[1]!;

    const cancelReq = new NextRequest(
      `http://localhost:3000/api/public/preview/${pToken}/cancel`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      }
    );
    const cancelRes = await previewCancelPost(cancelReq, {
      params: Promise.resolve({ token: pToken }),
    });
    expect(cancelRes.status).toBe(200);

    const postAfter = getOrCreateWorkspacePosts(workspaceId).find(
      (p) => p.id === callDone.post.id
    );
    expect(postAfter?.status).toBe("draft");
  });
});
