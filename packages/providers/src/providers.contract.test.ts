import { describe, expect, it } from "vitest";
import { resetEnvCache } from "@brandtopost/config";
import {
  PlateSaliencyDtoSchema,
  PostDraftJsonSchema,
  TASK_IDS,
  VisualQcDtoSchema,
  VisualSpecSchema,
} from "@brandtopost/contracts";
import {
  buildStripeSignatureHeaderForTests,
  createProviderRegistry,
  FakeBillingAdapter,
  FakeSocialPublisherAdapter,
  InngestLiveJobQueueAdapter,
  inspectLiveKitSipTrunkHealth,
  isPlaceholderLiveKitSipTrunkId,
  LiveKitVoiceAgentAdapter,
  ProviderError,
  signLiveKitServerToken,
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

    const composed = await providers.vision.composeBespokeVisual({
      format: "single",
      aspectRatio: "4:5",
      topic: "2 plans beat 5 tiers.",
      captionExcerpt: "Simplifying pricing lifts conversion.",
      authorSignature: "Arjun Mehta",
      brandBlendUsed: true,
      brandName: "BrandToPost",
      hasBrandLogo: true,
      palette: {
        primaryHex: "#134E8E",
        secondaryHex: "#1E3A34",
        paperHex: "#F7F6F2",
        inkHex: "#121210",
      },
      fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
      slides: [{ slideIndex: 0, kind: "single", headline: "2 plans beat 5 tiers." }],
      platePngBuffer: plate.pngBuffer,
    });
    expect(composed.slidesHtml).toContain('class="slide"');
    expect(composed.slidesHtml).toContain("{{PLATE_0}}");
    expect(composed.slidesHtml).toContain("{{BRAND_LOGO}}");
    expect(composed.slidesHtml).toContain("BrandToPost");
    expect(composed.slidesHtml).not.toContain("Arjun Mehta");

    const composedPersonal = await providers.vision.composeBespokeVisual({
      format: "single",
      aspectRatio: "4:5",
      topic: "2 plans beat 5 tiers.",
      captionExcerpt: "Simplifying pricing lifts conversion.",
      authorSignature: "Garvit Bansal",
      brandBlendUsed: false,
      hasBrandLogo: false,
      palette: {
        primaryHex: "#134E8E",
        secondaryHex: "#1E3A34",
        paperHex: "#F7F6F2",
        inkHex: "#121210",
      },
      fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
      slides: [{ slideIndex: 0, kind: "single", headline: "2 plans beat 5 tiers." }],
    });
    expect(composedPersonal.slidesHtml).not.toContain("Garvit Bansal");
    expect(composedPersonal.slidesHtml).not.toContain(">GB<");
    expect(composedPersonal.slidesHtml).not.toContain("{{BRAND_LOGO}}");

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

  it("dispatches events via InngestLiveJobQueueAdapter with idempotency, delayUntil, and inline fallback", async () => {
    const capturedRequests: Array<{ url: string; body: unknown }> = [];
    const adapter = new InngestLiveJobQueueAdapter({
      appId: "brandtopost",
      eventKey: "inn_evt_test_123",
      baseUrl: "https://inn.gs",
      fetchImpl: async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const raw = typeof init?.body === "string" ? init.body : "[]";
        capturedRequests.push({ url, body: JSON.parse(raw) });
        return new Response(JSON.stringify({ ids: ["01J_INNGEST_RUN_1"], status: 200 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });

    const futureDate = new Date(Date.now() + 3_600_000);
    const first = await adapter.enqueue(
      TASK_IDS.publishSchedulePost,
      {
        workspaceId: "00000000-0000-4000-a000-000000000001",
        id: "post-1",
        expectedVersion: 2,
        correlationId: "corr_inngest_1",
      },
      {
        idempotencyKey: "schedule:ws1:post-1:v2",
        delayUntil: futureDate,
      }
    );
    expect(first).toEqual({ runId: "01J_INNGEST_RUN_1", deduplicated: false });
    expect(capturedRequests).toHaveLength(1);

    const dup = await adapter.enqueue(
      TASK_IDS.publishSchedulePost,
      { workspaceId: "00000000-0000-4000-a000-000000000001" },
      { idempotencyKey: "schedule:ws1:post-1:v2" }
    );
    expect(dup).toEqual({ runId: "01J_INNGEST_RUN_1", deduplicated: true });
    expect(capturedRequests).toHaveLength(1);

    // Verify graceful inline fallback when Inngest is unconfigured
    let inlineRan = false;
    const unconfigured = new InngestLiveJobQueueAdapter({
      appId: "brandtopost",
      eventKey: "",
      isDevMode: false,
    });
    unconfigured.registerFakeRunner(async () => {
      inlineRan = true;
    });
    const inlineRes = await unconfigured.enqueue(TASK_IDS.postGenerate, {
      workspaceId: "00000000-0000-4000-a000-000000000001",
    });
    expect(inlineRes.runId).toMatch(/^live_inline_/);
    expect(inlineRan).toBe(true);
  });

  it("signs LiveKit SIP server JWTs, rejects placeholder trunks, and parses Twirp errors", async () => {
    const token = signLiveKitServerToken({
      apiKey: "API_TEST_KEY",
      apiSecret: "SECRET_TEST_VALUE",
      identity: "btp_sip_dispatcher",
      roomName: "btp_sip_room_1",
      video: { roomJoin: true, roomAdmin: true, room: "btp_sip_room_1" },
      sip: { call: true },
    });
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1]!, "base64url").toString("utf8")
    ) as { sip?: { call?: boolean }; video?: { roomJoin?: boolean } };
    expect(payload.sip?.call).toBe(true);
    expect(payload.video?.roomJoin).toBe(true);

    expect(isPlaceholderLiveKitSipTrunkId("")).toBe(true);
    expect(isPlaceholderLiveKitSipTrunkId("ST_placeholder")).toBe(true);
    expect(isPlaceholderLiveKitSipTrunkId("ST_test_123456")).toBe(true);
    expect(isPlaceholderLiveKitSipTrunkId("invalid_trunk")).toBe(true);
    expect(isPlaceholderLiveKitSipTrunkId("ST_aBcD123456")).toBe(false);

    const prevUrl = process.env.LIVEKIT_URL;
    const prevKey = process.env.LIVEKIT_API_KEY;
    const prevSecret = process.env.LIVEKIT_API_SECRET;
    const prevTrunk = process.env.LIVEKIT_US_SIP_TRUNK_ID;
    const prevAgent = process.env.LIVEKIT_AGENT_NAME;
    const prevFetch = globalThis.fetch;

    try {
      process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
      process.env.LIVEKIT_API_KEY = "API_TEST_KEY";
      process.env.LIVEKIT_API_SECRET = "SECRET_TEST_VALUE";
      process.env.LIVEKIT_US_SIP_TRUNK_ID = "ST_placeholder";
      delete process.env.LIVEKIT_AGENT_NAME;
      resetEnvCache();

      const adapter = new LiveKitVoiceAgentAdapter();
      let fetchCalled = false;
      globalThis.fetch = (async () => {
        fetchCalled = true;
        throw new Error("should not call network for placeholder trunk");
      }) as typeof fetch;

      await expect(
        adapter.dispatchOutboundUsCall(
          {
            phoneE164: "+14158904321",
            callAttemptId: "00000000-0000-4000-a000-000000000001",
            contextSummary: "Test SIP call",
          },
          "idem_placeholder_check"
        )
      ).rejects.toMatchObject({
        code: "LIVEKIT_SIP_TRUNK_NOT_CONFIGURED",
        category: "USER_ACTION_REQUIRED",
      });
      expect(fetchCalled).toBe(false);

      process.env.LIVEKIT_US_SIP_TRUNK_ID = "ST_validTrunk999";
      resetEnvCache();

      const calls: Array<{ url: string; auth: string }> = [];
      globalThis.fetch = (async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        calls.push({ url, auth: headers.get("Authorization") ?? "" });
        if (url.endsWith("/twirp/livekit.RoomService/CreateRoom")) {
          return new Response(JSON.stringify({ name: "btp_sip_room" }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            code: "not_found",
            msg: "outbound trunk not found",
            meta: { sip_status_code: 404, sip_status: "Not Found" },
          }),
          { status: 404 }
        );
      }) as typeof fetch;

      await expect(
        adapter.dispatchOutboundUsCall(
          {
            phoneE164: "+14158904321",
            callAttemptId: "00000000-0000-4000-a000-000000000002",
            contextSummary: "Test SIP call",
          },
          "idem_twirp_err_check"
        )
      ).rejects.toMatchObject({
        code: "LIVEKIT_SIP_TRUNK_NOT_FOUND",
        category: "USER_ACTION_REQUIRED",
      });

      const sipCall = calls.find((c) => c.url.includes("CreateSIPParticipant"));
      expect(sipCall).toBeDefined();
      const sipJwt = sipCall!.auth.replace(/^Bearer\s+/, "");
      const sipClaims = JSON.parse(
        Buffer.from(sipJwt.split(".")[1]!, "base64url").toString("utf8")
      ) as { sip?: { call?: boolean } };
      expect(sipClaims.sip?.call).toBe(true);

      // Verify CreateSIPParticipant payload uses wait_until_answered, Proto3 duration strings, and krisp_enabled=false
      const capturedBodies: Array<Record<string, unknown>> = [];
      globalThis.fetch = (async (input, init) => {
        const url = String(input);
        if (url.includes("CreateSIPParticipant")) {
          capturedBodies.push(
            JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
          );
          return new Response(
            JSON.stringify({ sip_call_id: "SCL_verified_123" }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ name: "btp_sip_room" }), {
          status: 200,
        });
      }) as typeof fetch;

      const okRes = await adapter.dispatchOutboundUsCall(
        {
          phoneE164: "+14158904321",
          callAttemptId: "00000000-0000-4000-a000-000000000003",
          contextSummary: "Verify SIP fields",
          mode: "phone_verification",
          verificationCode: "4829",
        },
        "idem_verify_payload_check"
      );
      expect(okRes.livekitCallId).toBe("SCL_verified_123");
      expect(capturedBodies[0]).toMatchObject({
        wait_until_answered: true,
        ringing_timeout: "30s",
        max_call_duration: "60s",
        krisp_enabled: false,
      });

      // Verify SIP carrier error code classifications (403, 407, 486, 480/deadline_exceeded)
      const sipErrorCases: Array<{
        status: number;
        body: Record<string, unknown>;
        expectedCode: string;
      }> = [
        {
          status: 400,
          body: {
            code: "failed_precondition",
            msg: "twirp error",
            meta: { sip_status_code: 403, sip_status: "Forbidden" },
          },
          expectedCode: "LIVEKIT_SIP_CARRIER_AUTH_FAILED",
        },
        {
          status: 400,
          body: {
            code: "failed_precondition",
            msg: "proxy auth",
            meta: {
              sip_status_code: 407,
              sip_status: "Proxy Authentication Required",
            },
          },
          expectedCode: "LIVEKIT_SIP_CARRIER_AUTH_FAILED",
        },
        {
          status: 400,
          body: {
            code: "failed_precondition",
            msg: "busy",
            meta: { sip_status_code: 486, sip_status: "Busy Here" },
          },
          expectedCode: "LIVEKIT_SIP_BUSY",
        },
        {
          status: 408,
          body: {
            code: "deadline_exceeded",
            msg: "ringing timed out",
            meta: { sip_status_code: 480, sip_status: "Temporarily Unavailable" },
          },
          expectedCode: "LIVEKIT_SIP_NO_ANSWER",
        },
      ];

      for (const [idx, tc] of sipErrorCases.entries()) {
        globalThis.fetch = (async (input) => {
          const url = String(input);
          if (url.endsWith("/twirp/livekit.RoomService/CreateRoom")) {
            return new Response(JSON.stringify({ name: "btp_sip_room" }), {
              status: 200,
            });
          }
          return new Response(JSON.stringify(tc.body), { status: tc.status });
        }) as typeof fetch;

        await expect(
          adapter.dispatchOutboundUsCall(
            {
              phoneE164: "+14158904321",
              callAttemptId: `00000000-0000-4000-a000-00000000010${idx}`,
              contextSummary: "Error case check",
            },
            `idem_sip_err_${idx}`
          )
        ).rejects.toMatchObject({
          code: tc.expectedCode,
          category: "USER_ACTION_REQUIRED",
        });
      }

      // Verify inspectLiveKitSipTrunkHealth() diagnostics
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                sip_trunk_id: "ST_validTrunk999",
                name: "Plivo US Outbound",
                address: "example.zt.plivo.com",
                numbers: ["+16463475227"],
                auth_username: "",
                auth_password: "",
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch;

      const missingAuth = await inspectLiveKitSipTrunkHealth();
      expect(missingAuth.configured).toBe(false);
      expect(missingAuth.issueCode).toBe("TRUNK_AUTH_MISSING");
      expect(missingAuth.authConfigured).toBe(false);

      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                sip_trunk_id: "ST_validTrunk999",
                name: "Plivo US Outbound",
                address: "example.zt.plivo.com",
                numbers: ["+16463475227"],
                auth_username: "plivo_user",
                auth_password: "********",
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch;

      const healthy = await inspectLiveKitSipTrunkHealth();
      expect(healthy.configured).toBe(true);
      expect(healthy.authConfigured).toBe(true);
      expect(healthy.callerIdNumbers).toEqual(["+16463475227"]);

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
        })) as typeof fetch;

      const notFound = await inspectLiveKitSipTrunkHealth();
      expect(notFound.configured).toBe(false);
      expect(notFound.issueCode).toBe("TRUNK_NOT_FOUND");
    } finally {
      globalThis.fetch = prevFetch;
      if (prevUrl === undefined) delete process.env.LIVEKIT_URL;
      else process.env.LIVEKIT_URL = prevUrl;
      if (prevKey === undefined) delete process.env.LIVEKIT_API_KEY;
      else process.env.LIVEKIT_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.LIVEKIT_API_SECRET;
      else process.env.LIVEKIT_API_SECRET = prevSecret;
      if (prevTrunk === undefined) delete process.env.LIVEKIT_US_SIP_TRUNK_ID;
      else process.env.LIVEKIT_US_SIP_TRUNK_ID = prevTrunk;
      if (prevAgent === undefined) delete process.env.LIVEKIT_AGENT_NAME;
      else process.env.LIVEKIT_AGENT_NAME = prevAgent;
      resetEnvCache();
    }
  });
});
