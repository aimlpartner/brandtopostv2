import {
  getOrCreateWorkspaceCoreState,
  updateWorkspaceCoreState,
} from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  detectSpokenOptOut,
  evaluateUsCallDispatchPolicy,
  OptimisticLockError,
  runBrainEmbedChapterWorkflow,
  runCloneCreatorStyleWorkflow,
  runPostGenerateWorkflow,
  runSuggestPostIdeasWorkflow,
  runVisualGenerateWorkflow,
  StateTransitionError,
  transitionDailyCallStatus,
  transitionPostStatus,
  transitionVisualStatus,
} from "./index";

describe("@brandtopost/core state machines & TCPA policies", () => {
  it("enforces Post state machine rules and optimistic version bump", () => {
    const moved = transitionPostStatus({
      postId: "00000000-0000-4000-a000-000000000001",
      workspaceId: "00000000-0000-4000-a000-000000000002",
      currentStatus: "draft",
      nextStatus: "planned",
      currentVersion: 1,
      expectedVersion: 1,
      actor: "user:u1",
      correlationId: "corr_1",
    });

    expect(moved.nextStatus).toBe("planned");
    expect(moved.nextVersion).toBe(2);
    expect(moved.auditEntry.fromState).toBe("draft");
    expect(moved.auditEntry.toState).toBe("planned");

    // Inert planned posts MUST NEVER jump straight to publishing
    expect(() =>
      transitionPostStatus({
        postId: "00000000-0000-4000-a000-000000000001",
        workspaceId: "00000000-0000-4000-a000-000000000002",
        currentStatus: "planned",
        nextStatus: "publishing",
        currentVersion: 2,
        expectedVersion: 2,
        actor: "system:job",
      })
    ).toThrow(StateTransitionError);

    // Stale version MUST throw OptimisticLockError
    expect(() =>
      transitionPostStatus({
        postId: "00000000-0000-4000-a000-000000000001",
        workspaceId: "00000000-0000-4000-a000-000000000002",
        currentStatus: "planned",
        nextStatus: "scheduled",
        currentVersion: 3,
        expectedVersion: 2,
        actor: "user:u1",
      })
    ).toThrow(OptimisticLockError);
  });

  it("never blocks post when visual degrades cleanly to degraded_text_only (Rule 9)", () => {
    const degraded = transitionVisualStatus({
      postId: "00000000-0000-4000-a000-000000000001",
      workspaceId: "00000000-0000-4000-a000-000000000002",
      currentStatus: "generating",
      nextStatus: "degraded_text_only",
      currentVersion: 1,
      expectedVersion: 1,
      actor: "system:job",
    });
    expect(degraded.nextStatus).toBe("degraded_text_only");
  });

  it("caps daily call retries at 2 before requiring missed_today", () => {
    expect(() =>
      transitionDailyCallStatus({
        sessionId: "00000000-0000-4000-a000-000000000005",
        workspaceId: "00000000-0000-4000-a000-000000000002",
        currentStatus: "no_answer",
        nextStatus: "scheduled",
        attemptNum: 3,
        maxRetries: 2,
        actor: "system:job",
      })
    ).toThrow(StateTransitionError);
  });

  it("enforces US TCPA 08:00-21:00 IANA local window, consent, and opt-out phrases", () => {
    // 14:30 UTC in December = 09:30 EST (America/New_York) -> Allowed!
    const morningEst = evaluateUsCallDispatchPolicy({
      phoneE164: "+14155552671",
      phoneVerified: true,
      hasActiveUnrevokedConsent: true,
      workspaceTimezone: "America/New_York",
      nowUtc: new Date("2026-12-01T14:30:00Z"),
      callAttemptsToday: 0,
    });
    expect(morningEst.allowed).toBe(true);
    expect(morningEst.localHour).toBe(9);

    // 11:30 UTC in December = 06:30 EST (before 08:00!) -> Blocked!
    const tooEarlyEst = evaluateUsCallDispatchPolicy({
      phoneE164: "+14155552671",
      phoneVerified: true,
      hasActiveUnrevokedConsent: true,
      workspaceTimezone: "America/New_York",
      nowUtc: new Date("2026-12-01T11:30:00Z"),
      callAttemptsToday: 0,
    });
    expect(tooEarlyEst.allowed).toBe(false);
    expect(tooEarlyEst.reason).toBe("OUTSIDE_TCPA_LOCAL_CALLING_WINDOW");

    expect(detectSpokenOptOut("Please stop calling this number")).toBe(true);
  });

  it("embeds Brain chapters and syncs Apify style cloning into WorkspaceCoreState", async () => {
    const workspaceId = "00000000-0000-4000-a000-000000000099";
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_99",
      fullName: "Arjun Mehta",
    });

    const embedRes = await runBrainEmbedChapterWorkflow({
      workspaceId,
      chapterKey: "voice/style.md",
    });
    expect(embedRes.embedded).toBe(true);
    expect(embedRes.chapterKey).toBe("voice/style.md");

    await runCloneCreatorStyleWorkflow({
      workspaceId,
      styleId: "own",
      linkedinProfileUrl: "https://www.linkedin.com/in/arjunmehta",
      correlationId: "corr_phase2_test",
    });

    const refreshed = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_99",
      fullName: "Arjun Mehta",
    });
    expect(refreshed.styles.find((s) => s.id === "own")?.status).toBe("ready");
  });

  it("runs 6-stage Post Assembly + Autonomous Visual & Vector PDF QC pipeline", async () => {
    const workspaceId = "00000000-0000-4000-a000-000000000077";
    const generated = await runPostGenerateWorkflow({
      workspaceId,
      postType: "story",
      topic: "What a founder told me about 14 untouched AI drafts",
      proof: "Booked 6 demos from 1 raw 2-minute voice note",
      brandBlend: true,
      requestedVisualFormat: "single",
    });

    expect(generated.status).toBe("draft");
    expect(generated.visualStatus).toBe("ready");
    expect(generated.visualFormat).toBe("single");
    expect(generated.qcScore).toBeGreaterThanOrEqual(8);
    expect(generated.finalAssetR2Key).toContain("/final.png");
    expect(generated.firstCommentText).toContain("https://brandtopost.com");

    const switchedToPdf = await runVisualGenerateWorkflow({
      workspaceId,
      postId: generated.id,
      requestedFormat: "pdf_deck",
    });
    expect(switchedToPdf?.visualFormat).toBe("pdf_deck");
    expect(switchedToPdf?.visualStatus).toBe("ready");
    expect(switchedToPdf?.visualSpec?.slides.length).toBeGreaterThanOrEqual(5);
    expect(switchedToPdf?.finalAssetR2Key).toContain("/deck.pdf");
  });

  it("generates and caches dynamic brand- and voice-grounded post ideas", async () => {
    const workspaceId = "00000000-0000-4000-a000-000000000088";
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_88",
      fullName: "Garvit Bansal",
    });
    updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brand.brandName = "KNWN";
      draft.brand.websiteUrl = "https://uat.weareknwn.com";
      draft.brand.categoryOneLiner =
        "Peer-vetted talent network and booking platform for film and commercial production crews";
      draft.brand.whyNow =
        "Commercial producers waste days chasing unvetted crew across WhatsApp chains";
    });

    const first = await runSuggestPostIdeasWorkflow({
      workspaceId,
      voiceStyleId: "own",
      brandBlend: true,
    });
    expect(first.ideas.length).toBe(4);
    expect(first.fromCache).toBe(false);
    expect(
      first.ideas.some((i) => /knwn|production|film|crew/i.test(`${i.label} ${i.topic}`))
    ).toBe(true);

    const second = await runSuggestPostIdeasWorkflow({
      workspaceId,
      voiceStyleId: "own",
      brandBlend: true,
    });
    expect(second.fromCache).toBe(true);
    expect(second.ideas).toEqual(first.ideas);
  });

  it("emits strictly non-decreasing progress milestones through >= 96% when generating a post + single visual", async () => {
    const workspaceId = "00000000-0000-4000-a000-000000000089";
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_89",
      fullName: "Garvit Bansal",
    });

    const events: Array<{ percent: number; stage: string }> = [];
    const post = await runPostGenerateWorkflow({
      workspaceId,
      postType: "contrarian",
      topic: "Why production teams need peer-vetted crew booking instead of WhatsApp chains",
      brandBlend: true,
      requestedVisualFormat: "single",
      onProgress: (evt) => {
        events.push({ percent: evt.percent, stage: evt.stage });
      },
    });

    expect(post.visualFormat).toBe("single");
    expect(post.visualStatus).toBe("ready");
    expect(events.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i]!.percent).toBeGreaterThanOrEqual(events[i - 1]!.percent);
    }
    expect(events.at(-1)!.percent).toBeGreaterThanOrEqual(96);
  });
});
