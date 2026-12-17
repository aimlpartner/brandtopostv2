import { StarterPostsBatchSchema } from "@brandtopost/contracts";
import {
  findGlobalCachedCreatorVoice,
  getOrCreateOnboardingState,
  updateOnboardingState,
} from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  buildStarterPostCardsForState,
  CREATOR_STYLE_BY_ICP,
  extractCanonicalLinkedInSlug,
  getAllCuratedCreators,
  getAllIcpLibraryCreators,
  getIcpCreatorsForRole,
  ICP_CATALOG,
  ICP_CREATORS_BY_ROLE,
  parseCreatorFromLinkedInInput,
  runCloneCreatorStyleWorkflow,
  runGenerateStarterPostsWorkflow,
  searchCuratedCreators,
  transformStarterPostLinesForVoice,
} from "../index";

describe("@brandtopost/core onboarding catalog & workflows", () => {
  it("provides all 7 ICP configurations and 8 VoiceProfileV6-backed Editorial Archetypes", () => {
    expect(Object.keys(ICP_CATALOG)).toHaveLength(7);

    for (const icp of Object.keys(ICP_CATALOG) as Array<keyof typeof ICP_CATALOG>) {
      expect(CREATOR_STYLE_BY_ICP[icp]).toHaveLength(4);
      expect(
        CREATOR_STYLE_BY_ICP[icp].every(
          (v) => v.isArchetype && v.voiceProfileV6?.version === 6
        )
      ).toBe(true);
    }

    const allArchetypes = getAllCuratedCreators();
    expect(allArchetypes).toHaveLength(8);
    expect(allArchetypes.every((a) => a.isArchetype)).toBe(true);

    const searchRes = searchCuratedCreators("blunt");
    expect(searchRes[0]?.id).toBe("blunt_operator");
  });

  it("parses LinkedIn profile URLs cleanly and strips random trailing hex IDs", () => {
    const parsed = parseCreatorFromLinkedInInput(
      "https://www.linkedin.com/in/april-dunford-84b1a239/?utm_source=share"
    );
    expect(parsed).toEqual({
      name: "April Dunford",
      initials: "AD",
      idSlug: "april_dunford",
      normalizedUrl: "https://www.linkedin.com/in/april-dunford-84b1a239",
    });
    expect(
      extractCanonicalLinkedInSlug(
        "https://www.linkedin.com/in/Sahil-Bloom/?trk=public_profile"
      )
    ).toBe("sahil-bloom");
  });

  it("compiles a cloned LinkedIn URL into VoiceProfileV6 and populates the global creators cache", async () => {
    const wsId = "00000000-0000-4000-a000-000000000088";
    getOrCreateOnboardingState({
      workspaceId: wsId,
      ownerUserId: wsId,
      fullName: "Arjun Mehta",
    });
    updateOnboardingState(wsId, (draft) => {
      draft.clonedStyles.push({
        id: "style_flywheel_1",
        workspaceId: wsId,
        name: "Elena Verna",
        initials: "EV",
        avatarBg: "#134E8E",
        avatarUrl: "",
        shortTag: "Cloning via Apify…",
        styleMode: "tactical",
        niche: "elena_verna",
        status: "analyzing",
        sourceUrl: "https://www.linkedin.com/in/elenaverna",
      });
    });

    await runCloneCreatorStyleWorkflow({
      workspaceId: wsId,
      styleId: "style_flywheel_1",
      linkedinProfileUrl: "https://www.linkedin.com/in/elenaverna",
      correlationId: "corr_test_flywheel",
    });

    const afterState = getOrCreateOnboardingState({
      workspaceId: wsId,
      ownerUserId: wsId,
      fullName: "Arjun Mehta",
    });
    const updatedStyle = afterState.clonedStyles.find(
      (s) => s.id === "style_flywheel_1"
    );
    expect(updatedStyle?.status).toBe("ready");
    expect(updatedStyle?.name).toBe("Elena Verna");
    expect(updatedStyle?.compiledVoice?.voiceProfileV6.version).toBe(6);

    const globalCached = await findGlobalCachedCreatorVoice("elenaverna");
    expect(globalCached).not.toBeNull();
    expect(globalCached?.fullName).toBe("Elena Verna");
    expect(globalCached?.compiledVoice.hooks.length).toBeGreaterThanOrEqual(2);
  });

  it("transforms starter posts across tactical, contrarian, and storyteller voices and renders 3 starter cards", async () => {
    const tpl = ICP_CATALOG.founder.postsWebsite[0];
    expect(transformStarterPostLinesForVoice(tpl, 0, "contrarian")[0]).toBe(
      "Unpopular truth:"
    );
    expect(transformStarterPostLinesForVoice(tpl, 0, "tactical")[0]).toContain(
      "3-step fix"
    );

    const wsId = "00000000-0000-4000-a000-000000000077";
    const syncCards = buildStarterPostCardsForState(wsId);
    expect(syncCards).toHaveLength(3);
    expect(syncCards[2]?.visualFormat).toBe("pdf_deck");

    const rendered = await runGenerateStarterPostsWorkflow({ workspaceId: wsId });
    expect(rendered).toHaveLength(3);
    expect(rendered.every((c) => c.visualStatus === "ready")).toBe(true);
  });

  it("provides 30 pre-compiled real LinkedIn creators per ICP (180 unique creators total)", () => {
    const coreIcps = [
      "founder",
      "freelancer",
      "ghostwriter",
      "job_aspirant",
      "influencer",
      "executive",
    ] as const;

    for (const icp of coreIcps) {
      expect(ICP_CREATORS_BY_ROLE[icp]).toHaveLength(30);
      expect(getIcpCreatorsForRole(icp)).toHaveLength(30);
      expect(
        ICP_CREATORS_BY_ROLE[icp].every(
          (c) => c.voiceProfileV6?.version === 6 && c.postsAnalyzedCount >= 1
        )
      ).toBe(true);
    }

    const all180 = getAllIcpLibraryCreators();
    expect(all180).toHaveLength(180);
    expect(getIcpCreatorsForRole("custom")).toHaveLength(180);
  });

  it("validates StarterPostsBatchSchema for both minimal legacy payloads and rich optional visual art direction", () => {
    const legacy = StarterPostsBatchSchema.parse({
      quotePost: {
        lines: ["Line one.", "Line two."],
        quoteHeadline: "Ship what actually retains customers.",
      },
      comparisonPost: {
        lines: ["Before vs after.", "Real change."],
        compLeftTitle: "Old Habit",
        compLeftStat: "Guesswork",
        compRightTitle: "New Habit",
        compRightStat: "Direct signal",
      },
      carouselPost: {
        lines: ["Five things we changed this quarter."],
        slides: ["Slide 1", "Slide 2", "Slide 3", "Slide 4", "Slide 5"],
      },
    });
    expect(legacy.carouselPost.slides).toHaveLength(5);

    const rich = StarterPostsBatchSchema.parse({
      ...legacy,
      quotePost: {
        ...legacy.quotePost,
        eyebrow: "Retention",
        supportingText: "Keep onboarding under 3 minutes.",
        cleanPlatePrompt: "Warm studio desk in natural morning daylight",
      },
      comparisonPost: {
        ...legacy.comparisonPost,
        eyebrow: "Shift",
        visualHeadline: "Fewer steps, faster activation",
        supportingText: "12 steps to 3 steps",
        cleanPlatePrompt: "Minimal linen notebook on dark oak table",
      },
      carouselPost: {
        ...legacy.carouselPost,
        eyebrow: "Playbook",
        coverPlatePrompt: "Stacked index cards on warm travertine tray",
      },
    });
    expect(rich.quotePost.eyebrow).toBe("Retention");
    expect(rich.carouselPost.coverPlatePrompt).toContain("index cards");
  });
});
