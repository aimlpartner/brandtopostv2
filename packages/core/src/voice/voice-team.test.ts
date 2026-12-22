import { randomUUID } from "node:crypto";
import {
  findPublicMagicLinkByRawToken,
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  prependWorkspacePost,
  updateVoiceAndTeamState,
} from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  actOnPublicTeamReviewByToken,
  getPublicTeamReviewByToken,
  rewriteSingleTeamDraftWorkflow,
  runTeamFanOutDraftsWorkflow,
  sendTeammateDraftLinkWorkflow,
  upsertTeammateProfileWorkflow,
} from "../team/workflows";
import { getProviders } from "@brandtopost/providers";
import {
  acceptVoiceAngleToPostsWorkflow,
  actOnPublicCallPreviewByToken,
  completeDailyCallAndAutopostWorkflow,
  completePublicVoiceUploadWorkflow,
  computeNextDailyCallUtcIso,
  confirmPhoneVerificationCodeWorkflow,
  createPublicVoiceUploadUrlWorkflow,
  getPublicCallPreviewByToken,
  handleDailyCallNoAnswerWorkflow,
  mintExecVoiceLinkWorkflow,
  normalizeUsPhoneToE164,
  prepareDailyCallPostContextWorkflow,
  reconcileLiveKitWebhookEvent,
  runAudioRetentionPurgeCronWorkflow,
  runPublishScheduledPostWorkflow,
  runTranscribeExecLinkWorkflow,
  runVoiceFanOutPostsWorkflow,
  saveDailyCallScheduleWorkflow,
  startLiveTestCallWorkflow,
  startPhoneVerificationCallWorkflow,
  validateUsPhoneInput,
} from "../index";

describe("@brandtopost/core Phase 5 Voice, Daily Call, Magic Links & Team workflows", () => {
  it("normalizes US +1 phone numbers, verifies 4-digit voice OTP, and enforces TCPA calling hours", async () => {
    expect(normalizeUsPhoneToE164("(415) 890-4321")).toBe("+14158904321");
    expect(normalizeUsPhoneToE164("+44 7911 123456")).toBeNull();
    expect(normalizeUsPhoneToE164("+91 98765 43210")).toBeNull();

    const workspaceId = randomUUID();
    const verifyStart = await startPhoneVerificationCallWorkflow({
      workspaceId,
      rawPhone: "(415) 555-2671",
    });
    expect(verifyStart.ok).toBe(true);
    expect(verifyStart.phoneE164).toBe("+14155552671");
    expect(verifyStart.devPreviewCode).toMatch(/^\d{4}$/);

    // Cannot enable autopilot while unverified
    const blockedUnverified = saveDailyCallScheduleWorkflow({
      workspaceId,
      enabled: true,
      rawPhone: "+14155552671",
      tcpaConsented: true,
      localCallTime: "08:30",
      activeDays: [1, 2, 3, 4, 5],
      retryDelayMins: 30,
      localPublishTime: "09:45",
      publishMode: "auto",
      autoVisual: true,
    });
    expect(blockedUnverified.ok).toBe(false);

    // Confirm spoken 4-digit OTP + TCPA consent
    const confirmed = confirmPhoneVerificationCodeWorkflow({
      workspaceId,
      code: verifyStart.devPreviewCode!,
      tcpaConsented: true,
    });
    expect(confirmed.verified).toBe(true);
    expect(confirmed.state.callSchedule.phoneVerified).toBe(true);

    // Reject call times outside 08:00-21:00 local window
    const blockedNight = saveDailyCallScheduleWorkflow({
      workspaceId,
      enabled: true,
      rawPhone: "+14155552671",
      tcpaConsented: true,
      localCallTime: "06:30",
      activeDays: [1, 2, 3],
      retryDelayMins: 30,
      localPublishTime: "09:30",
      publishMode: "auto",
      autoVisual: true,
    });
    expect(blockedNight.ok).toBe(false);

    const saved = saveDailyCallScheduleWorkflow({
      workspaceId,
      enabled: true,
      rawPhone: "+14155552671",
      tcpaConsented: true,
      localCallTime: "08:30",
      activeDays: [1, 2, 3, 4, 5],
      retryDelayMins: 30,
      localPublishTime: "09:45",
      publishMode: "email_preview_15m",
      autoVisual: true,
    });
    expect(saved.ok).toBe(true);
    expect(saved.state.callSchedule.nextCallAtIso).toBeTruthy();

    const nextFire = computeNextDailyCallUtcIso({
      localCallTime: "08:15",
      activeDays: [1, 2, 3, 4, 5],
      ianaTimezone: "America/New_York",
      afterUtc: new Date("2026-12-05T15:00:00Z"), // Saturday -> should skip to Monday!
    });
    expect(new Date(nextFire).getUTCDay()).toBe(1); // Monday
  });

  it("caps missed-call retries at 2 attempts and supports 15m preview cancel via /p/[token]", async () => {
    const workspaceId = randomUUID();
    const sessionId = randomUUID();

    updateVoiceAndTeamState(workspaceId, (draft) => {
      draft.callSchedule.publishMode = "email_preview_15m";
      draft.callSchedule.retryDelayMins = 15;
      draft.recordings.unshift({
        id: sessionId,
        workspaceId,
        mode: "daily_phone_call",
        title: "Morning Call",
        speaker: "Arjun",
        source: "Daily AI Phone Call",
        prompts: [],
        durationSec: 0,
        durationLabel: "Dialing",
        status: "in_progress",
        dailyCallStatus: "dialing",
        callAttemptNum: 1,
        audioR2Key: null,
        transcript: "",
        angles: [],
        linkedPostId: null,
        previewCancelUrl: null,
        createdAtIso: new Date().toISOString(),
      });
    });

    // Retry #1
    const r1 = await handleDailyCallNoAnswerWorkflow({ workspaceId, sessionId });
    expect(r1.outcome).toBe("retry_scheduled");

    // Simulate dialing again -> Retry #2
    updateVoiceAndTeamState(workspaceId, (d) => {
      const rec = d.recordings.find((x) => x.id === sessionId)!;
      rec.dailyCallStatus = "dialing";
    });
    const r2 = await handleDailyCallNoAnswerWorkflow({ workspaceId, sessionId });
    expect(r2.outcome).toBe("retry_scheduled");

    // Simulate dialing 3rd time -> Exhausted (missed_today, zero spam)
    updateVoiceAndTeamState(workspaceId, (d) => {
      const rec = d.recordings.find((x) => x.id === sessionId)!;
      rec.dailyCallStatus = "dialing";
    });
    const r3 = await handleDailyCallNoAnswerWorkflow({ workspaceId, sessionId });
    expect(r3.outcome).toBe("missed_today");

    // Complete a call with 15-minute Resend preview cancel link (/p/[token])
    const completed = await completeDailyCallAndAutopostWorkflow({
      workspaceId,
      transcriptText:
        "We cut 6 setup questions from onboarding and completion jumped 38% in 7 days.",
      durationSec: 88,
    });
    expect(completed.previewCancelUrl).toContain("/p/");
    expect(completed.post.status).toBe("scheduled");
    expect(completed.post.topic).toContain("We cut 6 setup questions");
    expect(completed.recording.title).toContain("We cut 6 setup questions");

    const previewToken = completed.previewCancelUrl!.split("/p/")[1]!;
    const previewView = getPublicCallPreviewByToken(previewToken);
    expect(previewView.valid).toBe(true);

    // Cancel via /p/[token] -> post reverts to inert draft so scheduled job skips it!
    const cancelled = actOnPublicCallPreviewByToken(previewToken, {
      action: "cancel",
    });
    expect(cancelled.ok).toBe(true);
    expect(cancelled.post?.status).toBe("draft");

    const attemptedPublish = await runPublishScheduledPostWorkflow({
      workspaceId,
      postId: completed.post.id,
      idempotencyKey: `publish:${completed.post.id}:v1`,
    });
    expect(attemptedPublish.published).toBe(false);
    expect(attemptedPublish.skippedReason).toBe("inert_draft");
  });

  it("mints SHA-256 exec voice links (/v/[token]), transcribes via Deepgram Nova-3, fans out 3 angles, and purges 30d audio", async () => {
    const workspaceId = randomUUID();
    const minted = mintExecVoiceLinkWorkflow({
      workspaceId,
      recipientName: "Rohan (CTO)",
      questionsText: "1. What bottleneck did we fix?\n2. What changed in latency?",
    });
    expect(minted.url).toContain(`/v/${minted.rawToken}`);

    // Verify raw token is hashed in store
    const storedLink = findPublicMagicLinkByRawToken(minted.rawToken);
    expect(storedLink).not.toBeNull();
    expect(storedLink?.tokenHash).not.toBe(minted.rawToken);

    const upload = await createPublicVoiceUploadUrlWorkflow({
      rawToken: minted.rawToken,
      mimeType: "audio/webm",
    });
    expect(upload.ok).toBe(true);
    expect(upload.audioR2Key).toContain("workspaces/");

    const completed = await completePublicVoiceUploadWorkflow({
      rawToken: minted.rawToken,
      audioR2Key: upload.audioR2Key!,
      durationSec: 112,
    });
    expect(completed.ok).toBe(true);

    // Single-use enforcement on /v/[token]
    const replay = await completePublicVoiceUploadWorkflow({
      rawToken: minted.rawToken,
      audioR2Key: upload.audioR2Key!,
      durationSec: 112,
    });
    expect(replay.ok).toBe(false);

    const stateAfter = getOrCreateVoiceAndTeamState(workspaceId);
    const execRec = stateAfter.recordings.find(
      (r) => r.id === minted.voiceSessionId
    )!;
    expect(execRec.status).toBe("completed");
    expect(execRec.angles).toHaveLength(3);

    // Backdate audio recording 31 days and verify 30-day R2 purge keeps transcript
    updateVoiceAndTeamState(workspaceId, (d) => {
      const target = d.recordings.find((r) => r.id === minted.voiceSessionId)!;
      target.createdAtIso = new Date(Date.now() - 31 * 86_400_000).toISOString();
    });
    const purge = await runAudioRetentionPurgeCronWorkflow();
    expect(purge.purgedCount).toBeGreaterThanOrEqual(1);

    const afterPurge = getOrCreateVoiceAndTeamState(workspaceId).recordings.find(
      (r) => r.id === minted.voiceSessionId
    )!;
    expect(afterPurge.audioR2Key).toBeNull();
    expect(afterPurge.transcript.length).toBeGreaterThan(20);
  });

  it("handles idempotent LiveKit spoken opt-outs and generates 1-to-N team posts with /r/[token] magic links", async () => {
    const workspaceId = randomUUID();
    const wh1 = await reconcileLiveKitWebhookEvent({
      eventId: "lk_evt_optout_1",
      event: "call.spoken_opt_out",
      workspaceId,
      phoneE164: "+14158904321",
      utterance: "stop calling",
    });
    expect(wh1.deduplicated).toBe(false);

    const whDup = await reconcileLiveKitWebhookEvent({
      eventId: "lk_evt_optout_1",
      event: "call.spoken_opt_out",
      workspaceId,
      phoneE164: "+14158904321",
    });
    expect(whDup.deduplicated).toBe(true);
    expect(getOrCreateVoiceAndTeamState(workspaceId).callSchedule.enabled).toBe(
      false
    );

    // Browser transcript -> 3 angles
    const studioRec = await runVoiceFanOutPostsWorkflow({
      workspaceId,
      voiceSessionId: randomUUID(),
      transcriptText:
        "Um we simplified 5 pricing tiers down to 2 and enterprise conversion jumped 31% in 10 days.",
      title: "Pricing teardown",
    });
    expect(studioRec.angles).toHaveLength(3);

    // 1-to-N Team Posts + add teammate + rewrite + /r/[token] public review
    const added = upsertTeammateProfileWorkflow({
      workspaceId,
      fullName: "Priya Shah",
      roleTitle: "Head of Sales",
      email: "priya@brandtopost.com",
    });
    expect(added.state.teamMembers).toHaveLength(4);

    const campaign = await runTeamFanOutDraftsWorkflow({
      workspaceId,
      masterUpdate:
        "We just crossed 500 B2B founders turning 2-minute voice notes into weekly LinkedIn posts.",
    });
    expect(campaign.drafts).toHaveLength(4);
    expect(campaign.drafts[0]?.staggerMinutes).toBe(0);
    expect(campaign.drafts[1]?.staggerMinutes).toBe(25);

    // Founder and CTO hooks are distinct
    expect(campaign.drafts[0]?.bodyText).not.toBe(campaign.drafts[1]?.bodyText);

    const rewritten = await rewriteSingleTeamDraftWorkflow({
      workspaceId,
      teamMemberId: added.member.id,
    });
    const priyaDraft = rewritten.activeCampaign.drafts.find(
      (d) => d.teamMemberId === added.member.id
    )!;
    expect(priyaDraft.rewriteCount).toBe(1);

    const sent = await sendTeammateDraftLinkWorkflow({
      workspaceId,
      teamMemberId: added.member.id,
    });
    expect(sent.shareUrl).toContain("/r/");

    const rToken = sent.shareUrl.split("/r/")[1]!;
    const pubView = getPublicTeamReviewByToken(rToken);
    expect(pubView.valid).toBe(true);
    expect(pubView.cards).toHaveLength(1);

    const acted = actOnPublicTeamReviewByToken(rToken, {
      draftId: priyaDraft.id,
      bodyText: `${priyaDraft.bodyText}\n\nHappy to share how our sales team runs it.`,
      action: "approve_schedule",
    });
    expect(acted.ok).toBe(true);
    expect(acted.cards?.[0]?.status).toBe("scheduled");

    const wsPosts = getOrCreateWorkspacePosts(workspaceId);
    expect(wsPosts.some((p) => p.sourceKind === "team")).toBe(true);
  });

  it("validates reserved US area codes and reports live SIP verification & test-call errors cleanly", async () => {
    const reservedCheck = validateUsPhoneInput("9883002336");
    expect(reservedCheck.ok).toBe(false);
    if (!reservedCheck.ok) {
      expect(reservedCheck.error).toContain("988");
    }

    const workspaceId = randomUUID();
    const providers = getProviders();
    const mutableProviders = providers as unknown as {
      mode: "fake" | "live";
    };
    const prevMode = providers.mode;
    const prevVerify = providers.voiceAgent.dispatchVerificationCall.bind(
      providers.voiceAgent
    );
    const prevOutbound = providers.voiceAgent.dispatchOutboundUsCall.bind(
      providers.voiceAgent
    );

    try {
      // 1. Live verification failure returns ok=false cleanly and prunes stale pending OTP
      mutableProviders.mode = "live";
      providers.voiceAgent.dispatchVerificationCall = async () => {
        throw new Error("LiveKit outbound SIP trunk is still set to a placeholder.");
      };

      const verifyFail = await startPhoneVerificationCallWorkflow({
        workspaceId,
        rawPhone: "(415) 890-4329",
      });
      expect(verifyFail.ok).toBe(false);
      expect(verifyFail.error).toContain("placeholder");
      expect(
        getOrCreateVoiceAndTeamState(
          workspaceId
        ).callSchedule.verifications.filter((v) => !v.verifiedAtIso)
      ).toHaveLength(0);

      // 2. Live verification + OTP confirmation followed by live test call success & failure handling
      providers.voiceAgent.dispatchVerificationCall = prevVerify;
      const verifyOk = await startPhoneVerificationCallWorkflow({
        workspaceId,
        rawPhone: "(415) 890-4329",
      });
      expect(verifyOk.ok).toBe(true);
      expect(verifyOk.livekitCallId).toBeTruthy();

      mutableProviders.mode = "fake";
      const fakeOtp = await startPhoneVerificationCallWorkflow({
        workspaceId,
        rawPhone: "(415) 890-4329",
      });
      confirmPhoneVerificationCodeWorkflow({
        workspaceId,
        code: fakeOtp.devPreviewCode!,
        tcpaConsented: true,
      });

      mutableProviders.mode = "live";
      providers.voiceAgent.dispatchOutboundUsCall = async () => ({
        livekitCallId: "PA_test_sip_call_123",
      });
      const liveTestOk = await startLiveTestCallWorkflow({ workspaceId });
      expect(liveTestOk.ok).toBe(true);
      expect(liveTestOk.livekitCallId).toBe("PA_test_sip_call_123");
      const afterOk = getOrCreateVoiceAndTeamState(workspaceId);
      expect(afterOk.recordings[0]?.dailyCallStatus).toBe("dialing");

      providers.voiceAgent.dispatchOutboundUsCall = async () => {
        throw new Error("SIP 486 Busy Here");
      };
      const liveTestFail = await startLiveTestCallWorkflow({ workspaceId });
      expect(liveTestFail.ok).toBe(false);
      expect(liveTestFail.error).toContain("486");
      const afterFail = getOrCreateVoiceAndTeamState(workspaceId);
      expect(afterFail.recordings[0]?.status).toBe("failed");
    } finally {
      mutableProviders.mode = prevMode;
      providers.voiceAgent.dispatchVerificationCall = prevVerify;
      providers.voiceAgent.dispatchOutboundUsCall = prevOutbound;
    }
  });

  it("prepares today's post before dialing, preserves it when extra input is skipped, emails link when requested, and handles customer problems for today vs later", async () => {
    const workspaceId = randomUUID();
    const providers = getProviders();
    const prevOutbound = providers.voiceAgent.dispatchOutboundUsCall.bind(
      providers.voiceAgent
    );
    const prevSendEmail = providers.email.sendTransactionalEmail.bind(
      providers.email
    );

    const sentEmails: Array<{
      to: string | string[];
      subject: string;
      htmlBody: string;
      textBody?: string;
    }> = [];
    const dispatchedCalls: Array<{
      preparedPostId?: string;
      preparedTopic?: string;
    }> = [];

    try {
      // Seed verified phone + owner email
      const otp = await startPhoneVerificationCallWorkflow({
        workspaceId,
        rawPhone: "(415) 555-2671",
      });
      confirmPhoneVerificationCodeWorkflow({
        workspaceId,
        code: otp.devPreviewCode!,
        tcpaConsented: true,
      });
      updateVoiceAndTeamState(workspaceId, (draft) => {
        if (draft.teamMembers[0]) {
          draft.teamMembers[0].email = "garvit@brandtopost.com";
        }
      });

      const prepared = await prepareDailyCallPostContextWorkflow({ workspaceId });
      expect(prepared.postId).toBeTruthy();
      expect(prepared.topic.length).toBeGreaterThan(5);

      const originalBody = getOrCreateWorkspacePosts(workspaceId).find(
        (p) => p.id === prepared.postId
      )!.bodyText;

      providers.voiceAgent.dispatchOutboundUsCall = async (input) => {
        dispatchedCalls.push({
          preparedPostId: input.preparedPost?.postId,
          preparedTopic: input.preparedPost?.topic,
        });
        return { livekitCallId: "PA_test_prepared_call" };
      };
      providers.email.sendTransactionalEmail = async (input, key) => {
        sentEmails.push(input);
        return prevSendEmail(input, key);
      };

      const started = await startLiveTestCallWorkflow({ workspaceId });
      expect(started.ok).toBe(true);
      expect(dispatchedCalls[0]?.preparedPostId).toBe(prepared.postId);

      // Case A: User says sounds good as is, shares a customer problem for LATER, and asks for post link after call
      await reconcileLiveKitWebhookEvent({
        eventId: `lk_evt_keep_${workspaceId}`,
        event: "call.completed",
        workspaceId,
        sessionId: started.recordingId,
        transcriptText:
          "AI: Hey! Ready for today's post?\n\nGarvit: Sounds good as is. Oh, a customer mentioned they hate writing hooks from scratch, save that for later. Yes, send me the post link.",
        durationSec: 118,
        callOutcome: {
          preparedPostId: prepared.postId,
          additionNotes: [],
          sendPostLinkAfterCall: true,
          postLinkPreferenceAsked: true,
          customerProblems: [
            {
              id: "prob_1",
              problemSummary:
                "Customers struggle to write authentic LinkedIn hooks from scratch",
              customerContext: "Mentioned during onboarding review",
              postTiming: "later",
            },
          ],
          userTranscriptText:
            "Sounds good as is. A customer mentioned they hate writing hooks from scratch, save that for later. Yes, send me the post link.",
        },
      });

      const postsAfterKeep = getOrCreateWorkspacePosts(workspaceId);
      const keptPost = postsAfterKeep.find((p) => p.id === prepared.postId)!;
      expect(keptPost.bodyText).toBe(originalBody);
      expect(keptPost.status).toBe("scheduled");

      const laterProblemPost = postsAfterKeep.find(
        (p) =>
          p.status === "planned" &&
          p.topic.includes("Customers struggle to write authentic LinkedIn hooks")
      );
      expect(laterProblemPost).toBeDefined();

      const brainAfterKeep = getOrCreateWorkspaceCoreState({
        workspaceId,
        ownerUserId: workspaceId,
        fullName: "Garvit",
      });
      expect(
        brainAfterKeep.brain.stories.some((s) =>
          s.title.includes("Customers struggle to write authentic LinkedIn hooks")
        )
      ).toBe(true);

      expect(sentEmails.length).toBe(1);
      expect(sentEmails[0]?.to).toBe("garvit@brandtopost.com");
      expect(sentEmails[0]?.htmlBody).toContain("/p/");

      // Case B: New customer problem chosen for TODAY bumps the earlier scheduled prepared post to planned
      const session2 = randomUUID();
      await reconcileLiveKitWebhookEvent({
        eventId: `lk_evt_today_${workspaceId}`,
        event: "call.completed",
        workspaceId,
        sessionId: session2,
        transcriptText:
          "Garvit: Let's actually post today about customers losing 3 hours a week formatting carousels.",
        durationSec: 75,
        callOutcome: {
          preparedPostId: prepared.postId,
          additionNotes: [],
          sendPostLinkAfterCall: false,
          postLinkPreferenceAsked: true,
          customerProblems: [
            {
              id: "prob_1",
              problemSummary:
                "Teams lose 3 hours a week manually formatting LinkedIn carousels",
              postTiming: "today",
            },
          ],
        },
      });

      const postsAfterToday = getOrCreateWorkspacePosts(workspaceId);
      const bumpedPrepared = postsAfterToday.find(
        (p) => p.id === prepared.postId
      )!;
      expect(bumpedPrepared.status).toBe("planned");

      const todayCustomerPost = postsAfterToday.find(
        (p) =>
          p.status === "scheduled" &&
          p.topic.includes("Teams lose 3 hours a week")
      );
      expect(todayCustomerPost).toBeDefined();
    } finally {
      providers.voiceAgent.dispatchOutboundUsCall = prevOutbound;
      providers.email.sendTransactionalEmail = prevSendEmail;
    }
  });

  it("preserves spoken transcript alongside spokenTranscriptHint and keeps /v/[token] reusable if enqueue fails", async () => {
    const workspaceId = randomUUID();
    const minted = mintExecVoiceLinkWorkflow({
      workspaceId,
      recipientName: "Garvit",
      questionsText: "1. What bottleneck did we fix?",
    });

    const upload = await createPublicVoiceUploadUrlWorkflow({
      rawToken: minted.rawToken,
      mimeType: "audio/ogg",
    });
    expect(upload.ok).toBe(true);
    expect(upload.audioR2Key).toMatch(/\.ogg$/);

    // 1. If enqueue throws, the single-use magic link must NOT be marked used and recording reverts to pending
    const providers = getProviders();
    const prevEnqueue = providers.jobQueue.enqueue.bind(providers.jobQueue);
    providers.jobQueue.enqueue = async () => {
      throw new Error("Simulated transient transcription error");
    };
    try {
      await expect(
        completePublicVoiceUploadWorkflow({
          rawToken: minted.rawToken,
          audioR2Key: upload.audioR2Key!,
          durationSec: 42,
        })
      ).rejects.toThrow("Simulated transient transcription error");

      const linkAfterFailure = findPublicMagicLinkByRawToken(minted.rawToken);
      expect(linkAfterFailure?.usedAtIso).toBeNull();
      const recAfterFailure = getOrCreateVoiceAndTeamState(
        workspaceId
      ).recordings.find((r) => r.id === minted.voiceSessionId);
      expect(recAfterFailure?.status).toBe("pending");
    } finally {
      providers.jobQueue.enqueue = prevEnqueue;
    }

    // 2. When spoken audio AND a short spelling note hint are both present, keep BOTH instead of discarding spoken audio
    const combined = await runTranscribeExecLinkWorkflow({
      workspaceId,
      voiceSessionId: minted.voiceSessionId,
      audioR2Key: upload.audioR2Key!,
      durationSecHint: 42,
      spokenTranscriptHint: "Spelling: BrandToPost $49/mo",
    });
    expect(combined.transcript).toContain("Additional notes: Spelling: BrandToPost $49/mo");
    expect(combined.transcript.length).toBeGreaterThan(60);
  });

  it("skips failed posts and broken call-clarification fragment topics when preparing today's call and strips stacked prefixes", async () => {
    const workspaceId = randomUUID();
    const nowIso = new Date().toISOString();

    // Prepend a failed post and a draft with a broken call-clarification topic (>200 chars body)
    prependWorkspacePost(workspaceId, {
      id: randomUUID(),
      workspaceId,
      status: "failed",
      statusLabel: "Failed",
      sourceKind: "daily_call",
      postType: "story",
      topic: "Daily AI Call · Can you repeat it?",
      proof: "Broken fragment",
      voiceStyleId: "own",
      voiceName: "My own voice",
      brandBlendUsed: false,
      bodyText:
        "You're calling from where?\n\nThe bad reception. The noisy street corner. The dropped connection right before the offer. That was the reality of building a production crew 3 years ago. Endless phone tag and vague text threads.",
      firstCommentText: "",
      autoFirstComment: false,
      scheduledForIso: nowIso,
      visualFormat: "none",
      visualStatus: "none",
      visualSpec: null,
      visualConceptLabel: "Text-only post",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: null,
      qcScore: null,
      version: 1,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    });

    prependWorkspacePost(workspaceId, {
      id: randomUUID(),
      workspaceId,
      status: "draft",
      statusLabel: "Draft",
      sourceKind: "voice_self",
      postType: "story",
      topic: "Daily AI Call · You're calling from where?",
      proof: "Clarification fragment",
      voiceStyleId: "own",
      voiceName: "My own voice",
      brandBlendUsed: false,
      bodyText:
        "A long expanded LinkedIn draft generated by mistake from a clarifying phone question that exceeds two hundred characters easily and should never be chosen for the morning check-in greeting.",
      firstCommentText: "",
      autoFirstComment: false,
      scheduledForIso: null,
      visualFormat: "none",
      visualStatus: "none",
      visualSpec: null,
      visualConceptLabel: "Text-only post",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: null,
      qcScore: null,
      version: 1,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    });

    const prepared = await prepareDailyCallPostContextWorkflow({ workspaceId });
    expect(prepared.topic.toLowerCase()).not.toContain("can you repeat");
    expect(prepared.topic.toLowerCase()).not.toContain("calling from where");
    expect(prepared.topic.toLowerCase()).not.toContain("daily ai call");

    // Accepting a recording whose title starts with "Daily AI Call · " strips the prefix on the draft post
    const recId = randomUUID();
    const angleId = randomUUID();
    updateVoiceAndTeamState(workspaceId, (draft) => {
      draft.recordings.unshift({
        id: recId,
        workspaceId,
        mode: "daily_phone_call",
        title: "Daily AI Call · Daily AI Call · Cutting onboarding friction by 40%",
        speaker: "Garvit (Phone)",
        source: "AI Phone Call",
        prompts: [],
        durationSec: 64,
        durationLabel: "1m 04s",
        status: "completed",
        callAttemptNum: 1,
        audioR2Key: null,
        transcript: "We cut onboarding friction by 40%.",
        angles: [
          {
            id: angleId,
            label: "AUTO-SCHEDULED POST",
            postType: "story",
            hook: "Cutting onboarding friction by 40%",
            body: "Cutting onboarding friction by 40% started by deleting 6 required fields.",
            suggestedVisualFormat: "none",
          },
        ],
        linkedPostId: null,
        previewCancelUrl: null,
        createdAtIso: nowIso,
      });
    });

    const accepted = await acceptVoiceAngleToPostsWorkflow({
      workspaceId,
      recordingId: recId,
      angleId,
      generateVisual: false,
    });
    expect(accepted?.post.topic).toBe("Cutting onboarding friction by 40%");
  });
});
