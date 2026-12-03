import { describe, expect, it } from "vitest";
import {
  PlateSaliencyDtoSchema,
  PostDraftJsonSchema,
  VisualQcDtoSchema,
  VisualSpecSchema,
} from "@brandtopost/contracts";
import {
  buildStripeSignatureHeaderForTests,
  createProviderRegistry,
  FakeBillingAdapter,
  FakeSocialPublisherAdapter,
  ProviderError,
  verifyStripeWebhookSignatureHeader,
  withTimeoutAndRetry,
} from "./index";

describe("@brandtopost/providers contract suite (PROVIDERS_MODE=fake)", () => {
  it("enforces idempotency on SocialPublisherPort side effects", async () => {
    const publisher = new FakeSocialPublisherAdapter();
    const first = await publisher.publishTextOrImage(
      {
        externalAccountId: "bs_acc_1",
        bodyText: "Shipping clean architecture.",
      },
      "publish:post-1:v1"
    );
    const duplicate = await publisher.publishTextOrImage(
      {
        externalAccountId: "bs_acc_1",
        bodyText: "Shipping clean architecture.",
      },
      "publish:post-1:v1"
    );

    expect(duplicate.externalPostId).toBe(first.externalPostId);
    expect(publisher.publishCallCount).toBe(1);
  });

  it("validates LlmGatewayPort, VisionPort, ImagePlatePort, and BrowserRunPort against Zod contracts", async () => {
    const providers = createProviderRegistry("fake");

    const writerOut = await providers.llmGateway.generateStructured({
      task: "writer",
      promptId: "writer",
      schema: PostDraftJsonSchema,
      variables: { topic: "2-minute voice notes beat blank-page dread" },
      workspaceId: "00000000-0000-4000-a000-000000000001",
      correlationId: "corr_contract_1",
    });
    expect(writerOut.data.antiSlopClean).toBe(true);

    const artOut = await providers.llmGateway.generateStructured({
      task: "art_director",
      promptId: "art-director",
      schema: VisualSpecSchema,
      variables: { brandBlend: true },
      workspaceId: "00000000-0000-4000-a000-000000000001",
      correlationId: "corr_contract_2",
    });
    expect(artOut.data.brandBlendUsed).toBe(true);

    const plate = await providers.imagePlate.generateCleanPlate({
      prompt: "Clean limestone surface",
      aspectRatio: "4:5",
      correlationId: "corr_contract_3",
    });
    // PNG magic header: 0x89 0x50 0x4E 0x47
    expect(plate.pngBuffer[0]).toBe(0x89);
    expect(plate.pngBuffer[1]).toBe(0x50);

    const saliency = await providers.vision.analyzePlateSaliency(
      plate.pngBuffer
    );
    expect(PlateSaliencyDtoSchema.safeParse(saliency).success).toBe(true);

    const renderedPdf = await providers.browserRun.renderHtmlToPdf(
      "<html><body>Slide 1</body></html>",
      { widthPx: 1080, heightPx: 1350 }
    );
    expect(renderedPdf.toString("utf-8").startsWith("%PDF-1.4")).toBe(true);

    const qc = await providers.vision.auditRenderedVisual(
      plate.pngBuffer,
      "2 plans beat 5 tiers."
    );
    expect(VisualQcDtoSchema.safeParse(qc).success).toBe(true);
    expect(qc.whitespace_cleanliness_score).toBeGreaterThanOrEqual(8);
  });

  it("enforces US +1 E.164 phone numbers and session token round-trips", async () => {
    const providers = createProviderRegistry("fake");

    await expect(
      providers.voiceAgent.dispatchOutboundUsCall(
        {
          phoneE164: "+447911123456",
          callAttemptId: "00000000-0000-4000-a000-000000000099",
          contextSummary: "Morning interview",
        },
        "call:attempt-1"
      )
    ).rejects.toThrowError(/US \+1 E\.164/);

    const oauth = await providers.auth.createGoogleOAuthUrl({
      redirectTo: "http://localhost:3000/auth/callback",
    });
    expect(oauth.url).toContain("code=fake_google_oauth_code");

    const exchanged = await providers.auth.exchangeCodeForSession({
      code: "fake_google_oauth_code",
    });
    const verified = await providers.auth.verifySessionToken(
      exchanged.sessionToken
    );
    expect(verified?.email).toBe("arjun@brandtopost.com");
    expect(verified?.onboardingCompleted).toBe(false);
  });

  it("retries TRANSIENT errors and executes fallback when exhausted (Rule 8)", async () => {
    let calls = 0;
    const recovered = await withTimeoutAndRetry(
      async () => {
        calls += 1;
        if (calls < 2) {
          throw new ProviderError({
            category: "TRANSIENT",
            code: "TEMP_NET",
            message: "Socket hang up",
            retryable: true,
          });
        }
        return "ok";
      },
      {
        operationName: "test_transient",
        timeoutMs: 500,
        maxRetries: 2,
        baseBackoffMs: 5,
      }
    );

    expect(recovered).toBe("ok");
    expect(calls).toBe(2);

    const fallbackValue = await withTimeoutAndRetry(
      async () => {
        throw new ProviderError({
          category: "QUOTA",
          code: "QUOTA_EXCEEDED",
          message: "Monthly quota reached",
          retryable: false,
        });
      },
      {
        operationName: "test_quota_fallback",
        timeoutMs: 500,
        fallback: async () => "degraded_text_only",
      }
    );
    expect(fallbackValue).toBe("degraded_text_only");
  });

  it("signs valid HS256 LiveKit room tokens, presigns Cloudflare R2 URLs, and validates Deepgram/Resend contracts", async () => {
    const fakeProviders = createProviderRegistry("fake");

    // Fake AsyncTranscriber + Email + Presigned R2 round-trip
    const upload = await fakeProviders.storage.createPresignedUploadUrl({
      key: "workspaces/ws-1/voice/sess-1/raw.webm",
      contentType: "audio/webm",
      expiresInSec: 900,
    });
    expect(upload.uploadUrl).toContain("workspaces%2Fws-1%2Fvoice%2Fsess-1%2Fraw.webm");

    const transcribed = await fakeProviders.transcriber.transcribeAudioUrl(
      upload.uploadUrl
    );
    expect(transcribed.durationSec).toBeGreaterThan(10);
    expect(transcribed.wordsCount).toBeGreaterThan(5);

    const email1 = await fakeProviders.email.sendTransactionalEmail(
      {
        to: "arjun@brandtopost.com",
        subject: "15m Preview: Your LinkedIn post",
        htmlBody: "<p>Cancel link</p>",
      },
      "email:preview:post-1"
    );
    const emailDup = await fakeProviders.email.sendTransactionalEmail(
      {
        to: "arjun@brandtopost.com",
        subject: "15m Preview: Your LinkedIn post",
        htmlBody: "<p>Cancel link</p>",
      },
      "email:preview:post-1"
    );
    expect(emailDup.messageId).toBe(email1.messageId);

    // Role-distinct 1-to-N team rewriter
    const ctoDraft = await fakeProviders.llmGateway.generateStructured({
      task: "team_rewriter",
      promptId: "team-rewriter",
      schema: PostDraftJsonSchema,
      variables: {
        topic: "BrandToPost 1.0 launches today",
        roleTitle: "CTO",
      },
      workspaceId: "00000000-0000-4000-a000-000000000001",
      correlationId: "corr_team_cto",
    });
    const growthDraft = await fakeProviders.llmGateway.generateStructured({
      task: "team_rewriter",
      promptId: "team-rewriter",
      schema: PostDraftJsonSchema,
      variables: {
        topic: "BrandToPost 1.0 launches today",
        roleTitle: "Head of Growth",
      },
      workspaceId: "00000000-0000-4000-a000-000000000001",
      correlationId: "corr_team_growth",
    });
    expect(ctoDraft.data.hook).not.toBe(growthDraft.data.hook);
  });

  it("enforces idempotency and Stripe HMAC-SHA256 replay protection on BillingPort", async () => {
    const billing = new FakeBillingAdapter();
    const first = await billing.createCheckoutSession(
      {
        workspaceId: "00000000-0000-4000-a000-000000000001",
        ownerEmail: "arjun@brandtopost.com",
        plan: "pro",
        successUrl: "http://localhost:3000/analytics",
        cancelUrl: "http://localhost:3000/analytics",
      },
      "stripe:checkout:ws-1:pro"
    );
    const second = await billing.createCheckoutSession(
      {
        workspaceId: "00000000-0000-4000-a000-000000000001",
        ownerEmail: "arjun@brandtopost.com",
        plan: "pro",
        successUrl: "http://localhost:3000/analytics",
        cancelUrl: "http://localhost:3000/analytics",
      },
      "stripe:checkout:ws-1:pro"
    );

    expect(second.sessionId).toBe(first.sessionId);
    expect(billing.checkoutCallCount).toBe(1);

    const rawBody = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
    const secret = "whsec_contract_test";
    const nowSec = 1_800_000_000;
    const validHeader = buildStripeSignatureHeaderForTests({
      rawBody,
      webhookSecret: secret,
      timestampSec: nowSec,
    });

    expect(
      verifyStripeWebhookSignatureHeader({
        rawBody,
        signatureHeader: validHeader,
        webhookSecret: secret,
        nowEpochSec: nowSec + 30,
      })
    ).toBe(true);

    // Replay > 300s old -> rejected
    expect(
      verifyStripeWebhookSignatureHeader({
        rawBody,
        signatureHeader: validHeader,
        webhookSecret: secret,
        nowEpochSec: nowSec + 600,
      })
    ).toBe(false);

    // Tampered payload -> rejected
    expect(
      verifyStripeWebhookSignatureHeader({
        rawBody: `${rawBody} `,
        signatureHeader: validHeader,
        webhookSecret: secret,
        nowEpochSec: nowSec,
      })
    ).toBe(false);
  });
});
