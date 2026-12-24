import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  computePkceS256Challenge,
  findMcpOAuthClient,
  getExistingWorkspaceCoreState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspaceInspirationState,
  getWorkspaceMonthlyUsageSummary,
  PERSONAL_MCP_TOKEN_TTL_SEC,
  updateVoiceAndTeamState,
  updateWorkspaceCoreState,
  verifyMcpAccessToken,
} from "@brandtopost/db";
import {
  applyWorkspacePlanTierWorkflow,
  buildOAuthProtectedResourceMetadata,
  computeCreatorOutlierScore,
  ensureFakeOnboardingJobRunnerRegistered,
  exchangeMcpOAuthTokenWorkflow,
  handleMcpJsonRpcRequest,
  importInspirationCreatorWorkflow,
  issueMcpAuthorizationCodeWorkflow,
  mintPersonalWorkspaceMcpTokenWorkflow,
  reconcileStripeWebhookEventWorkflow,
  registerMcpClientWorkflow,
  remixInspirationPostToDraftPrefillWorkflow,
  revokeMcpOAuthTokenWorkflow,
  runPostGenerateWorkflow,
  runVoiceDispatchCallWorkflow,
} from "./index";

describe("Phase 6 Core Workflows: OAuth 2.1 PKCE, Remote MCP Tiers, Stripe & usage_ledger Caps", () => {
  it("executes full OAuth 2.1 DCR + PKCE (S256) exchange, refresh rotation, and revocation", () => {
    const workspaceId = randomUUID();
    const userId = randomUUID();

    // 1. Dynamic Client Registration
    const dcr = registerMcpClientWorkflow({
      client_name: "Claude Desktop",
      redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
    });
    expect(dcr.ok).toBe(true);
    if (!dcr.ok) return;

    const codeVerifier = randomBytes(32).toString("base64url");
    const codeChallenge = computePkceS256Challenge(codeVerifier);

    // 2. Authorize code with S256 challenge
    const authRes = issueMcpAuthorizationCodeWorkflow({
      rawParams: {
        response_type: "code",
        client_id: dcr.client.client_id,
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        state: "xyz_state_1",
      },
      workspaceId,
      userId,
    });
    expect(authRes.ok).toBe(true);
    if (!authRes.ok) return;

    // 3. Reject wrong PKCE verifier without burning code? Wait: wrong verifier fails cleanly
    const wrongVerifier = randomBytes(32).toString("base64url");
    const failedExchange = exchangeMcpOAuthTokenWorkflow({
      grant_type: "authorization_code",
      code: authRes.code,
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      client_id: dcr.client.client_id,
      code_verifier: wrongVerifier,
    });
    expect(failedExchange.ok).toBe(false);

    // 4. Valid PKCE S256 exchange succeeds
    const validExchange = exchangeMcpOAuthTokenWorkflow({
      grant_type: "authorization_code",
      code: authRes.code,
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      client_id: dcr.client.client_id,
      code_verifier: codeVerifier,
    });
    expect(validExchange.ok).toBe(true);
    if (!validExchange.ok) return;

    // 5. Replay of consumed authorization code is strictly rejected
    const replayExchange = exchangeMcpOAuthTokenWorkflow({
      grant_type: "authorization_code",
      code: authRes.code,
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      client_id: dcr.client.client_id,
      code_verifier: codeVerifier,
    });
    expect(replayExchange.ok).toBe(false);

    // 6. Refresh token rotation
    const rotated = exchangeMcpOAuthTokenWorkflow({
      grant_type: "refresh_token",
      refresh_token: validExchange.tokenResponse.refresh_token,
      client_id: dcr.client.client_id,
    });
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;

    expect(verifyMcpAccessToken(rotated.tokenResponse.access_token)?.workspaceId).toBe(
      workspaceId
    );

    // 7. Revoke token
    revokeMcpOAuthTokenWorkflow(rotated.tokenResponse.access_token);
    expect(verifyMcpAccessToken(rotated.tokenResponse.access_token)).toBeNull();
  });

  it("enforces all 3 MCP permission tiers (readOnly, safe draftWrite, and destructiveHint confirmed=true gate)", async () => {
    ensureFakeOnboardingJobRunnerRegistered();
    const workspaceId = randomUUID();
    const userId = randomUUID();

    const dcr = registerMcpClientWorkflow({
      client_name: "ChatGPT Connector",
      redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
    });
    if (!dcr.ok) throw new Error("DCR failed");

    const verifier = randomBytes(32).toString("base64url");
    const auth = issueMcpAuthorizationCodeWorkflow({
      rawParams: {
        response_type: "code",
        client_id: dcr.client.client_id,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        code_challenge: computePkceS256Challenge(verifier),
        code_challenge_method: "S256",
      },
      workspaceId,
      userId,
    });
    if (!auth.ok) throw new Error("Auth failed");

    const tok = exchangeMcpOAuthTokenWorkflow({
      grant_type: "authorization_code",
      code: auth.code,
      redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
      client_id: dcr.client.client_id,
      code_verifier: verifier,
    });
    if (!tok.ok) throw new Error("Token exchange failed");

    const tokenRecord = verifyMcpAccessToken(tok.tokenResponse.access_token)!;

    // Tier 1: readOnlyHint
    const brainRes = await handleMcpJsonRpcRequest({
      token: tokenRecord,
      rawBody: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_my_brain", arguments: { chapter: "stories" } },
      },
    });
    expect(brainRes.kind).toBe("response");

    // Tier 2: draftWrite (create_post_draft + plan_calendar_slot)
    const draftRes = await handleMcpJsonRpcRequest({
      token: tokenRecord,
      rawBody: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "create_post_draft",
          arguments: {
            postType: "win",
            topic: "Cut 5 messy pricing tiers down to 2 clean plans",
            proof: "+31% demo-to-paid in 10 days",
            visualFormat: "none",
          },
        },
      },
    });
    expect(draftRes.kind).toBe("response");
    const createdStruct =
      draftRes.kind === "response"
        ? (draftRes.body.result as {
            structuredContent: { postId: string; status: string };
          }).structuredContent
        : { postId: "", status: "" };
    expect(createdStruct.status).toBe("draft");

    // Tier 3: destructiveHint MUST block when confirmed=false
    const blockedPub = await handleMcpJsonRpcRequest({
      token: tokenRecord,
      rawBody: {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "schedule_or_publish_post",
          arguments: {
            postId: createdStruct.postId,
            mode: "publish_now",
            confirmed: false,
          },
        },
      },
    });
    expect(blockedPub.kind).toBe("response");
    if (blockedPub.kind === "response") {
      const resObj = blockedPub.body.result as {
        isError: boolean;
        structuredContent: { error: string };
      };
      expect(resObj.isError).toBe(true);
      expect(resObj.structuredContent.error).toBe("CONFIRMATION_REQUIRED");
    }

    // Tier 3: destructiveHint succeeds once user explicitly passes confirmed=true
    const confirmedPub = await handleMcpJsonRpcRequest({
      token: tokenRecord,
      rawBody: {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "schedule_or_publish_post",
          arguments: {
            postId: createdStruct.postId,
            mode: "publish_now",
            confirmed: true,
          },
        },
      },
    });
    expect(confirmedPub.kind).toBe("response");
    if (confirmedPub.kind === "response") {
      const resObj = confirmedPub.body.result as {
        isError: boolean;
        structuredContent: { published: boolean };
      };
      expect(resObj.isError).toBe(false);
      expect(resObj.structuredContent.published).toBe(true);
    }
  });

  it("enforces usage_ledger hard caps on Free plan (5 visuals / 10 call mins) and lifts limits on Stripe Pro webhook", async () => {
    const workspaceId = randomUUID();

    // Put workspace on Free plan with clean 0 usage baseline
    applyWorkspacePlanTierWorkflow({
      workspaceId,
      plan: "free",
      resetBaselines: true,
      actor: "test",
    });

    // Generate 5 posts with visuals -> all 5 succeed
    for (let i = 0; i < 5; i += 1) {
      const p = await runPostGenerateWorkflow({
        workspaceId,
        postType: "story",
        topic: `Operator story #${i + 1}`,
        brandBlend: false,
        requestedVisualFormat: "single",
      });
      expect(p.visualStatus).toBe("ready");
    }

    expect(getWorkspaceMonthlyUsageSummary(workspaceId).visualsUsed).toBe(5);

    // 6th post hits Free visual cap -> post NEVER fails (Rule 9), visual degrades cleanly to degraded_text_only!
    const sixth = await runPostGenerateWorkflow({
      workspaceId,
      postType: "story",
      topic: "Operator story #6 over free visual cap",
      brandBlend: false,
      requestedVisualFormat: "single",
    });
    expect(sixth.status).toBe("draft");
    expect(sixth.visualStatus).toBe("degraded_text_only");

    // Stripe checkout.session.completed upgrades workspace to Pro (20 visuals/mo)
    const webhookOut = reconcileStripeWebhookEventWorkflow({
      id: `evt_pro_${workspaceId}`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: workspaceId,
          customer: "cus_live_123",
          subscription: "sub_live_123",
          metadata: { workspaceId, plan: "pro" },
        },
      },
    });
    expect(webhookOut.resultingPlan).toBe("pro");
    expect(getWorkspaceMonthlyUsageSummary(workspaceId).visualsLimit).toBe(20);

    // Next visual now succeeds immediately under Pro quota!
    const seventh = await runPostGenerateWorkflow({
      workspaceId,
      postType: "story",
      topic: "Operator story #7 unlocked by Pro plan",
      brandBlend: false,
      requestedVisualFormat: "single",
    });
    expect(seventh.visualStatus).toBe("ready");

    // Exhaust call minutes -> blocks outbound US phone call dispatch
    updateVoiceAndTeamState(workspaceId, (vt) => {
      vt.callSchedule.callMinutesUsedThisMonth = 60;
      vt.callSchedule.callMinutesLimit = 60;
    });
    const blockedCall = await runVoiceDispatchCallWorkflow({
      workspaceId,
      callAttemptId: randomUUID(),
      phoneE164: "+14158904321",
      idempotencyKey: `call_quota_test_${workspaceId}`,
    });
    expect(blockedCall.dispatched).toBe(false);
    expect(blockedCall.reason).toBe("MONTHLY_CALL_MINUTES_QUOTA_EXCEEDED");
  });

  it("computes creator-relative outlier scores and imports tracked LinkedIn creators", async () => {
    const workspaceId = randomUUID();
    const score = computeCreatorOutlierScore({
      likesCount: 300,
      commentsCount: 60,
      repostsCount: 15,
      baselineEngagement: 135,
    });
    // (300 + 180 + 60) / 135 = 4.0
    expect(score).toBe(4.0);

    const imported = await importInspirationCreatorWorkflow({
      workspaceId,
      linkedinProfileUrl: "https://www.linkedin.com/in/sahilbloom",
    });
    expect(imported.ok).toBe(true);
    expect(imported.state.followedSlugs).toContain("sahilbloom");
  });

  it("reconcileStripeWebhookEventWorkflow updates hydrated core plan without touching brand and skips unhydrated core creation", () => {
    const hydratedWsId = randomUUID();
    getOrCreateWorkspaceCoreState({
      workspaceId: hydratedWsId,
      ownerUserId: randomUUID(),
      fullName: "Design Business",
    });
    updateWorkspaceCoreState(hydratedWsId, (draft) => {
      draft.brand.brandName = "MINIM";
      draft.brand.websiteUrl = "https://weareminim.com";
      draft.brand.crawlStatus = "ready";
    });

    const resHydrated = reconcileStripeWebhookEventWorkflow({
      id: `evt_hydrated_${hydratedWsId}`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: hydratedWsId,
          customer: "cus_1",
          subscription: "sub_1",
          metadata: { workspaceId: hydratedWsId, plan: "pro" },
        },
      },
    });
    expect(resHydrated.resultingPlan).toBe("pro");
    const coreAfter = getExistingWorkspaceCoreState(hydratedWsId);
    expect(coreAfter?.plan).toBe("pro");
    expect(coreAfter?.visualsLimit).toBe(20);
    expect(coreAfter?.brand.brandName).toBe("MINIM");
    expect(coreAfter?.brand.websiteUrl).toBe("https://weareminim.com");

    const unhydratedWsId = randomUUID();
    expect(getExistingWorkspaceCoreState(unhydratedWsId)).toBeUndefined();
    const resUnhydrated = reconcileStripeWebhookEventWorkflow({
      id: `evt_unhydrated_${unhydratedWsId}`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: unhydratedWsId,
          customer: "cus_2",
          subscription: "sub_2",
          metadata: { workspaceId: unhydratedWsId, plan: "pro" },
        },
      },
    });
    expect(resUnhydrated.resultingPlan).toBe("pro");
    expect(getExistingWorkspaceCoreState(unhydratedWsId)).toBeUndefined();
  });

  it("carries full Inspiration post + visual into draftPrefill and generates matched format & image style in selected voice", async () => {
    const workspaceId = randomUUID();
    ensureFakeOnboardingJobRunnerRegistered();
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: workspaceId,
      fullName: "MINIM Founder",
    });
    updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brand.companyBrandEnabled = true;
      draft.brand.brandName = "MINIM";
      draft.styles.push({
        ...draft.styles[0]!,
        id: "jason_lemkin",
        name: "Jason M. Lemkin",
        initials: "JL",
        avatarBg: "#0562EF",
        avatarUrl: "",
        tag: "SaaStr founder voice",
        type: "Custom",
        status: "ready",
        sourceMeta: "10 posts analyzed",
      });
    });

    const inspState = getOrCreateWorkspaceInspirationState(workspaceId);
    const sourcePost = inspState.posts[0];
    expect(sourcePost).toBeDefined();
    if (!sourcePost) return;

    const remixed = remixInspirationPostToDraftPrefillWorkflow({
      workspaceId,
      postId: sourcePost.id,
    });
    expect(remixed.matched).toBe(true);

    const core = getExistingWorkspaceCoreState(workspaceId);
    expect(core?.draftPrefill?.source).toBe("inspiration");
    expect(core?.draftPrefill?.inspiration?.fullText).toBe(sourcePost.full);
    expect(core?.draftPrefill?.inspiration?.media).toEqual(sourcePost.media);

    // 1-click remix (empty customTopic) using selected Voice + Same Post Format + Same Image Style
    const blueprintMedia = {
      kind: "blueprint-card" as const,
      kicker: "FRAMEWORK",
      title: "3 Shifts",
      steps: [
        { num: "01", label: "First shift" },
        { num: "02", label: "Second shift" },
        { num: "03", label: "Third shift" },
      ],
    };

    const generated = await runPostGenerateWorkflow({
      workspaceId,
      postType: "story",
      topic: "",
      voiceStyleId: "jason_lemkin",
      brandBlend: true,
      requestedVisualFormat: "single",
      inspirationRemix: {
        author: sourcePost.author,
        fullText: sourcePost.full,
        media: blueprintMedia,
        usePostFormat: true,
        useImageStyle: true,
      },
    });

    expect(generated.voiceStyleId).toBe("jason_lemkin");
    expect(generated.voiceName).toBe("Jason M. Lemkin");
    expect(generated.bodyText.length).toBeGreaterThan(40);
    expect(generated.visualStatus).toBe("ready");
    expect(generated.visualFormat).toBe("single");
    expect(generated.visualSpec?.needsAiPlate).toBe(false);
  });

  it("mints 1-year personal MCP Bearer tokens, auto-registers implicit clients, negotiates protocol versions, and aligns RFC 9728 resource paths", async () => {
    const workspaceId = randomUUID();
    const userId = randomUUID();

    // 1. Personal Cursor Bearer token remains valid well past 1 hour (1-year TTL)
    const minted = mintPersonalWorkspaceMcpTokenWorkflow({
      workspaceId,
      userId,
      clientName: "Cursor IDE",
    });
    expect(minted.expiresInSec).toBe(PERSONAL_MCP_TOKEN_TTL_SEC);
    const thirtyDaysLater = new Date(Date.now() + 30 * 86_400 * 1000);
    const verifiedLater = verifyMcpAccessToken(
      minted.accessToken,
      thirtyDaysLater
    );
    expect(verifiedLater?.workspaceId).toBe(workspaceId);

    // 2. Implicit/unregistered OAuth client auto-creates mcp_clients parent record
    const implicitClientId = `cursor_unreg_${randomUUID().slice(0, 8)}`;
    expect(findMcpOAuthClient(implicitClientId)).toBeNull();
    const verifier = randomBytes(32).toString("base64url");
    const issued = issueMcpAuthorizationCodeWorkflow({
      rawParams: {
        response_type: "code",
        client_id: implicitClientId,
        redirect_uri: "cursor://anysphere.cursor-mcp/oauth/callback",
        code_challenge: computePkceS256Challenge(verifier),
        code_challenge_method: "S256",
      },
      workspaceId,
      userId,
    });
    expect(issued.ok).toBe(true);
    expect(findMcpOAuthClient(implicitClientId)?.redirectUris).toEqual([
      "cursor://anysphere.cursor-mcp/oauth/callback",
    ]);

    // 3. Protocol version negotiation echoes supported newer versions and falls back cleanly
    const initNew = await handleMcpJsonRpcRequest({
      token: verifiedLater!,
      rawBody: {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18" },
      },
    });
    expect(initNew.kind).toBe("response");
    if (initNew.kind === "response") {
      expect(
        (initNew.body.result as { protocolVersion: string }).protocolVersion
      ).toBe("2025-06-18");
    }

    const initFallback = await handleMcpJsonRpcRequest({
      token: verifiedLater!,
      rawBody: {
        jsonrpc: "2.0",
        id: 2,
        method: "initialize",
        params: { protocolVersion: "1999-01-01" },
      },
    });
    expect(initFallback.kind).toBe("response");
    if (initFallback.kind === "response") {
      expect(
        (initFallback.body.result as { protocolVersion: string })
          .protocolVersion
      ).toBe("2025-03-26");
    }

    // 4. RFC 9728 resource path alignment
    expect(
      buildOAuthProtectedResourceMetadata("https://mcp.brandtopost.com")
        .resource
    ).toBe("https://mcp.brandtopost.com/mcp");
    expect(
      buildOAuthProtectedResourceMetadata("https://brandtopost.com", "/mcp")
        .resource
    ).toBe("https://brandtopost.com/mcp");
    expect(
      buildOAuthProtectedResourceMetadata("http://localhost:3000").resource
    ).toBe("http://localhost:3000/api/mcp");
  });
});
