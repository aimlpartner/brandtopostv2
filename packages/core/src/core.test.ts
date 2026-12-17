import {
  getOrCreateWorkspaceCoreState,
  updateWorkspaceCoreState,
} from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  buildGroundedFallbackIdeas,
  detectSpokenOptOut,
  evaluateUsCallDispatchPolicy,
  mergeCrawledBrandMediaAssets,
  OptimisticLockError,
  pickBrandMediaAssetForPost,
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

  it("rotates brand-grounded fallback ideas for newly added company brands without duplicates", () => {
    const workspaceId = "00000000-0000-4000-a000-000000000090";
    const core = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_90",
      fullName: "Design Business",
    });
    const updated = updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brand.companyBrandEnabled = true;
      draft.brand.brandName = "MINIM";
      draft.brand.categoryOneLiner =
        "Creative video production bureau providing end-to-end commercial films";
    });

    const batch1 = buildGroundedFallbackIdeas({
      core: updated ?? core,
      voiceName: "My own voice",
      brandBlend: true,
    });
    expect(batch1).toHaveLength(4);
    expect(batch1.some((i) => i.label.includes("MINIM") || i.topic.includes("MINIM"))).toBe(true);

    const batch2 = buildGroundedFallbackIdeas({
      core: updated ?? core,
      voiceName: "My own voice",
      brandBlend: true,
      excludeLabels: batch1.map((i) => i.label),
    });
    expect(batch2).toHaveLength(4);
    const batch1Set = new Set(batch1.map((i) => i.label));
    expect(batch2.every((i) => !batch1Set.has(i.label))).toBe(true);
  });

  it("locks exact brand palette and fonts when Mention Brand is active while giving personal posts creative freedom", async () => {
    const workspaceId = "00000000-0000-4000-a000-000000000091";
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_91",
      fullName: "Design Business",
    });
    updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brand.companyBrandEnabled = true;
      draft.brand.brandName = "MINIM";
      draft.brand.primaryHex = "#D94E28";
      draft.brand.secondaryHex = "#1E3A34";
      draft.brand.paperHex = "#F6F1E7";
      draft.brand.inkHex = "#161412";
      draft.brand.extractedDisplayFont = "Syne";
      draft.brand.extractedBodyFont = "DM Sans";
      draft.brand.logoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    });

    const brandedPost = await runPostGenerateWorkflow({
      workspaceId,
      postType: "story",
      topic: "How we scope architectural lighting on location",
      brandBlend: true,
      requestedVisualFormat: "single",
    });

    expect(brandedPost.visualStatus).toBe("ready");
    expect(brandedPost.visualSpec?.bespokeHtmlComposed).toBe(true);
    expect(brandedPost.visualSpec?.compositionSummary).toBeTruthy();
    expect(brandedPost.visualSpec?.palette.accentHex).toBe("#D94E28");
    expect(brandedPost.visualSpec?.palette.secondaryHex).toBe("#1E3A34");
    expect(brandedPost.visualSpec?.palette.paperHex).toBe("#F6F1E7");
    expect(brandedPost.visualSpec?.palette.inkHex).toBe("#161412");
    expect(brandedPost.visualSpec?.fonts.displayFont).toBe("Syne");
    expect(brandedPost.visualSpec?.fonts.bodyFont).toBe("DM Sans");

    const personalPost = await runPostGenerateWorkflow({
      workspaceId,
      postType: "contrarian",
      topic: "Why independent directors turn down bloated retainers",
      brandBlend: false,
      requestedVisualFormat: "single",
    });

    expect(personalPost.visualStatus).toBe("ready");
    expect(personalPost.visualSpec?.bespokeHtmlComposed).toBe(true);
    expect(personalPost.visualSpec?.brandBlendUsed).toBe(false);
    expect(personalPost.visualSpec?.palette.accentHex).not.toBe("#D94E28");
    expect(personalPost.visualSpec?.fonts.displayFont).not.toBe("Syne");
  });

  it("merges website and uploaded brand media assets across re-crawls and picks/composes selected brand assets without AI plate regeneration", async () => {
    const mergedInitial = mergeCrawledBrandMediaAssets(
      [
        {
          id: "upload_1",
          source: "upload",
          label: "Custom founder studio photo",
          r2Key: "workspaces/ws/brand/media/upload_1.png",
          mimeType: "image/png",
          kind: "upload",
          enabled: true,
          addedAtIso: "2026-12-08T08:00:00.000Z",
        },
        {
          id: "site_old_other_page",
          source: "website",
          label: "Pricing team shot",
          sourceUrl: "https://example.com/pricing-team.jpg",
          mimeType: "image/jpeg",
          kind: "photo",
          sourcePageUrl: "https://example.com/pricing",
          enabled: false,
          addedAtIso: "2026-12-08T08:05:00.000Z",
        },
      ],
      [
        {
          url: "https://example.com/hero.jpg",
          altText: "Commercial director filming campaign",
          kind: "photo",
        },
        {
          url: "https://example.com/brand-logo.png",
          altText: "Logo",
          kind: "photo",
        },
      ],
      "https://example.com/",
      "https://example.com/brand-logo.png"
    );

    // Preserves upload, new homepage image (excluding logo), and hidden flag on /pricing page image
    expect(mergedInitial.some((a) => a.id === "upload_1")).toBe(true);
    expect(mergedInitial.some((a) => a.id === "site_old_other_page" && !a.enabled)).toBe(true);
    expect(mergedInitial.some((a) => a.sourceUrl === "https://example.com/hero.jpg")).toBe(true);
    expect(mergedInitial.some((a) => a.sourceUrl?.includes("brand-logo"))).toBe(false);

    // Picker tests
    expect(
      pickBrandMediaAssetForPost({
        assets: mergedInitial,
        mode: "none",
        topic: "Filming campaign",
        bodyText: "Studio body",
      })
    ).toEqual([]);

    const pickedSelected = pickBrandMediaAssetForPost({
      assets: mergedInitial,
      mode: "selected",
      selectedAssetId: "site_old_other_page",
      topic: "Anything",
      bodyText: "Any text",
    });
    expect(pickedSelected.map((a) => a.id)).toEqual(["site_old_other_page"]);

    const heroItem = mergedInitial.find((a) => a.sourceUrl === "https://example.com/hero.jpg")!;
    const pickedAuto = pickBrandMediaAssetForPost({
      assets: mergedInitial,
      mode: "auto",
      topic: "Commercial director filming campaign",
      bodyText: "How we shot this on set",
      recentUsedAssetIds: ["upload_1"],
    });
    expect(pickedAuto[0]?.id).toBe(heroItem.id);
    expect(pickedAuto.some((a) => a.id === "site_old_other_page")).toBe(false);

    // End-to-end visual compose with selected inline raster PNG asset (fake mode, offline)
    const workspaceId = "00000000-0000-4000-a000-000000000099";
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_99",
      fullName: "Design Business",
    });
    const tinyValidPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brand.companyBrandEnabled = true;
      draft.brand.brandName = "MINIM";
      draft.brand.mediaAssets = [
        {
          id: "asset_selected_99",
          source: "upload",
          label: "Founder studio behind the scenes",
          dataUrl: tinyValidPng,
          mimeType: "image/png",
          kind: "upload",
          enabled: true,
          addedAtIso: "2026-12-08T12:00:00.000Z",
        },
      ];
    });

    const postWithAsset = await runPostGenerateWorkflow({
      workspaceId,
      postType: "bts",
      topic: "On-set lighting notes",
      brandBlend: true,
      requestedVisualFormat: "single",
      brandAssetMode: "selected",
      selectedBrandAssetId: "asset_selected_99",
    });

    expect(postWithAsset.visualStatus).toBe("ready");
    expect(postWithAsset.brandAssetMode).toBe("selected");
    expect(postWithAsset.selectedBrandAssetId).toBe("asset_selected_99");
    expect(postWithAsset.visualSpec?.brandAssetUsed).toBe(true);
    expect(postWithAsset.visualSpec?.brandAssetId).toBe("asset_selected_99");
    expect(postWithAsset.visualSpec?.brandAssetLabel).toBe(
      "Founder studio behind the scenes"
    );
    expect(postWithAsset.visualSpec?.bespokeHtmlComposed).toBe(true);
  });

  it("mergeCrawledBrandMediaAssets tracks per-page sources, cleans image filename extensions in labels, and clears stale images only on re-crawled pages", () => {
    const initial = mergeCrawledBrandMediaAssets(
      [
        {
          id: "stale_home_og",
          source: "website",
          label: "Insta",
          sourceUrl: "https://static1.squarespace.com/static/5e6/insta.png",
          mimeType: "image/png",
          kind: "og_image",
          sourcePageUrl: "https://www.weareminim.com/",
          enabled: true,
          addedAtIso: "2026-12-08T09:00:00.000Z",
        },
        {
          id: "custom_about_photo",
          source: "website",
          label: "Studio interior custom",
          sourceUrl: "https://example.com/about-studio.jpg",
          mimeType: "image/jpeg",
          kind: "photo",
          sourcePageUrl: "https://www.weareminim.com/custom-about",
          enabled: true,
          addedAtIso: "2026-12-08T09:05:00.000Z",
        },
      ],
      [
        {
          url: "https://images.squarespace-cdn.com/content/v1/5e6/a/still_2.2.2-2.jpg?format=2500w",
          altText: "still_2.2.2-2.jpg",
          kind: "photo",
          sourcePageUrl: "https://www.weareminim.com/skills",
        },
        {
          url: "https://images.squarespace-cdn.com/content/v1/5e6/b/frame_261.jpg?format=2500w",
          altText: "GORJANA",
          kind: "photo",
          sourcePageUrl: "https://www.weareminim.com/work",
        },
      ],
      "https://www.weareminim.com/",
      null,
      ["https://www.weareminim.com/", "https://www.weareminim.com/work", "https://www.weareminim.com/skills"]
    );

    // Stale homepage og_image removed because "/" was in crawledPageUrls
    expect(initial.some((a) => a.id === "stale_home_og")).toBe(false);
    // Un-crawled custom subpage image preserved
    expect(initial.some((a) => a.id === "custom_about_photo")).toBe(true);
    // Labels cleaned & sourcePageUrl preserved per image
    const skillsStill = initial.find((a) => a.sourceUrl?.includes("still_2.2.2-2.jpg"));
    expect(skillsStill?.sourcePageUrl).toBe("https://www.weareminim.com/skills");
    expect(skillsStill?.label).toBe("Skills · Still 2.2.2 2");
    expect(skillsStill?.label).not.toContain(".jpg");
    const gorjana = initial.find((a) => a.sourceUrl?.includes("frame_261.jpg"));
    expect(gorjana?.label).toBe("GORJANA");
    expect(gorjana?.sourcePageUrl).toBe("https://www.weareminim.com/work");
  });
});
