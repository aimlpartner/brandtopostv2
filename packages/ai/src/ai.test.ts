import { resolve } from "node:path";
import type { BrainPerformanceMemory } from "@brandtopost/contracts";
import { createProviderRegistry } from "@brandtopost/providers";
import { describe, expect, it } from "vitest";
import {
  assembleSixLayerCaption,
  generateGroundedPostDraft,
  loadVersionedPrompt,
  planAutonomousVisualSpec,
  resolveVisualFormatChoice,
  synthesizePerformancePatterns,
  toPerformancePromptContext,
} from "./index";

describe("@brandtopost/ai", () => {
  it("loads versioned markdown prompts and runs writer via LlmGatewayPort", async () => {
    const promptsDir = resolve(import.meta.dirname, "../../../prompts");
    const loaded = loadVersionedPrompt(promptsDir, "writer", "v1");
    expect(loaded.version).toBe("v1");
    expect(loaded.body).toContain("BrandToPost Co-Writer");

    const providers = createProviderRegistry("fake");
    const draft = await generateGroundedPostDraft({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      topic: "Why 2-minute voice notes beat blank-page dread",
    });
    expect(draft.antiSlopClean).toBe(true);
  });

  it("merges 6 context layers, enforces brandBlend boundary, and extracts first-comment URL", async () => {
    const providers = createProviderRegistry("fake");

    const personalOnly = await assembleSixLayerCaption({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      postType: "contrarian",
      topic: "Posting daily AI templates hurts your reach",
      proof: "Audited 20 founder accounts and reach dropped on 17",
      authorDisplayName: "Arjun Mehta",
      authorBio: "Product Builder",
      activeGoals: ["Inbound buyer DMs"],
      voiceStyleName: "My own voice",
      voiceHooks: ["Open cold"],
      voiceRhythm: ["1-2 lines"],
      brandBlend: false,
      brandName: "BrandToPost",
      brandWebsiteUrl: "https://brandtopost.com",
      bannedPhrases: ["Delve"],
    });

    expect(personalOnly.draft.fullBodyText).not.toContain("BrandToPost");
    expect(personalOnly.draft.suggestedFirstComment).toBeNull();

    const withBrand = await assembleSixLayerCaption({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      postType: "howto",
      topic: "How to turn one 2-minute rant into 5 posts",
      proof: "Booked 6 inbound demos in 7 days",
      authorDisplayName: "Arjun Mehta",
      authorBio: "Founder",
      activeGoals: ["Inbound buyer DMs"],
      voiceStyleName: "My own voice",
      voiceHooks: ["Open cold"],
      voiceRhythm: ["1-2 lines"],
      brandBlend: true,
      brandName: "BrandToPost",
      brandWebsiteUrl: "https://brandtopost.com",
      bannedPhrases: ["Delve"],
    });

    expect(withBrand.draft.fullBodyText).toContain("BrandToPost");
    expect(withBrand.draft.suggestedFirstComment).toContain(
      "https://brandtopost.com"
    );
  });

  it("plans autonomous single and multi-slide PDF VisualSpecs via Art Director", async () => {
    const providers = createProviderRegistry("fake");

    const deckPlan = await planAutonomousVisualSpec({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      captionBody:
        "How to fix slow queries:\n\n1. Profile first.\n2. Add composite index.",
      topic: "How we cut a 4s query down to 180ms",
      proof: "4,000ms to 180ms in 30 lines",
      requestedFormat: "auto",
      brandBlend: true,
      brandPrimaryHex: "#1B4332",
      brandName: "BrandToPost",
      authorSignature: "Arjun Mehta",
    });

    expect(deckPlan.resolvedFormat).toBe("pdf_deck");
    expect(deckPlan.spec?.slides.length).toBe(5);
    expect(deckPlan.spec?.palette.accentHex).toBe("#1B4332");
  });

  it("hard-locks exact brand palette and fonts when brandBlend is true and allows fresh creative freedom when false", async () => {
    const providers = createProviderRegistry("fake");

    const brandedPlan = await planAutonomousVisualSpec({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      captionBody: "Real commercial film craft starts long before shoot day.",
      topic: "Pre-production discipline for film directors",
      proof: "Saved 2 shoot days on location",
      requestedFormat: "single",
      brandBlend: true,
      brandPrimaryHex: "#D94E28",
      brandSecondaryHex: "#1E3A34",
      brandPaperHex: "#F6F1E7",
      brandInkHex: "#161412",
      brandDisplayFont: "Syne",
      brandBodyFont: "DM Sans",
      brandName: "MINIM",
      authorSignature: "Design Business",
    });

    expect(brandedPlan.spec?.palette.accentHex).toBe("#D94E28");
    expect(brandedPlan.spec?.palette.secondaryHex).toBe("#1E3A34");
    expect(brandedPlan.spec?.palette.paperHex).toBe("#F6F1E7");
    expect(brandedPlan.spec?.palette.inkHex).toBe("#161412");
    expect(brandedPlan.spec?.fonts.displayFont).toBe("Syne");
    expect(brandedPlan.spec?.fonts.bodyFont).toBe("DM Sans");

    const personalPlan = await planAutonomousVisualSpec({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      captionBody: "Why quiet creative direction beats loud agency decks.",
      topic: "Quiet creative direction",
      requestedFormat: "single",
      brandBlend: false,
      brandPrimaryHex: "#D94E28",
      brandSecondaryHex: "#1E3A34",
      brandPaperHex: "#F6F1E7",
      brandInkHex: "#161412",
      brandDisplayFont: "Syne",
      brandBodyFont: "DM Sans",
      brandName: "MINIM",
      authorSignature: "Design Business",
    });

    expect(personalPlan.spec?.fonts.displayFont).toBe("Fraunces");
    expect(personalPlan.spec?.fonts.bodyFont).toBe("DM Sans");
    expect(personalPlan.spec?.palette.accentHex).not.toBe("#D94E28");
  });

  it("synthesizes performance patterns and feeds enabled performanceMemory into writer & auto visual format", async () => {
    const providers = createProviderRegistry("fake");

    const synth = await synthesizePerformancePatterns({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      authorDisplayName: "Arjun Mehta",
      bestFormatLabel: "Multi-Slide PDF",
      bestFormatMultiplier: 2.6,
      topPosts: [
        {
          hook: "A 2-minute voice rant booked 6 inbound demos in 7 days.",
          format: "Multi-Slide PDF",
          postType: "story",
          impressions: 24810,
          likes: 312,
          comments: 64,
          reposts: 19,
          outlier: 2.8,
        },
      ],
      lowPosts: [
        {
          hook: "Thoughts on AI drafts",
          format: "Text only",
          postType: "story",
          impressions: 2100,
          likes: 18,
          comments: 2,
          outlier: 0.4,
        },
      ],
    });
    expect(synth.synthesis.winningHookPatterns.length).toBeGreaterThanOrEqual(1);
    expect(synth.synthesis.summaryTakeaway.length).toBeGreaterThanOrEqual(8);

    const enabledMemory: BrainPerformanceMemory = {
      enabled: true,
      lastLearnedAtIso: new Date().toISOString(),
      learningFingerprint: "fp_test_1",
      evaluatedPostsCount: 6,
      appMatchedPostsCount: 4,
      baselineScore: 12000,
      bestVisualFormat: "pdf_deck",
      bestFormatMultiplier: 2.4,
      bestPostTypes: ["story", "howto"],
      bestVoiceName: "My own voice",
      topOutliers: [],
      lowPerformers: [],
      winningHookPatterns: synth.synthesis.winningHookPatterns,
      underperformingPatterns: synth.synthesis.underperformingPatterns,
      resonantTopics: synth.synthesis.resonantTopics,
      dismissedPatterns: [],
      summaryTakeaway: synth.synthesis.summaryTakeaway,
      autoPromotedExemplarPostId: null,
    };

    expect(toPerformancePromptContext(enabledMemory)?.bestVisualFormat).toBe(
      "pdf_deck"
    );
    expect(
      toPerformancePromptContext({ ...enabledMemory, enabled: false })
    ).toBeNull();

    const adaptedCaption = await assembleSixLayerCaption({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      postType: "story",
      topic: "What happened after cutting onboarding steps",
      proof: "Activation rose 44% in 10 days",
      authorDisplayName: "Arjun Mehta",
      authorBio: "Founder",
      activeGoals: ["Inbound buyer DMs"],
      voiceStyleName: "My own voice",
      voiceHooks: ["Open cold"],
      voiceRhythm: ["1-2 lines"],
      voiceExemplars: [
        "We cut 5 pricing tiers down to 2.\n\nDemo-to-paid jumped 31%.",
      ],
      brandBlend: false,
      bannedPhrases: ["Delve"],
      performanceMemory: enabledMemory,
    });
    expect(adaptedCaption.draft.suggestedVisualFormat).toBe("pdf_deck");

    const pausedCaption = await assembleSixLayerCaption({
      gateway: providers.llmGateway,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      postType: "story",
      topic: "What happened after cutting onboarding steps",
      proof: "Activation rose 44% in 10 days",
      authorDisplayName: "Arjun Mehta",
      authorBio: "Founder",
      activeGoals: ["Inbound buyer DMs"],
      voiceStyleName: "My own voice",
      voiceHooks: ["Open cold"],
      voiceRhythm: ["1-2 lines"],
      brandBlend: false,
      bannedPhrases: ["Delve"],
      performanceMemory: { ...enabledMemory, enabled: false },
    });
    expect(pausedCaption.draft.suggestedVisualFormat).toBe("single");

    // Auto visual format upgrades 3+ paragraph narrative captions when pdf_deck clearly wins
    expect(
      resolveVisualFormatChoice({
        requestedFormat: "auto",
        captionBody:
          "First paragraph insight.\n\nSecond paragraph evidence.\n\nThird paragraph takeaway.",
        preferredVisualFormat: "pdf_deck",
        preferredFormatMultiplier: 2.1,
      })
    ).toBe("pdf_deck");

    // Explicit user override is always honored
    expect(
      resolveVisualFormatChoice({
        requestedFormat: "single",
        captionBody:
          "First paragraph insight.\n\nSecond paragraph evidence.\n\nThird paragraph takeaway.",
        preferredVisualFormat: "pdf_deck",
        preferredFormatMultiplier: 2.1,
      })
    ).toBe("single");
  });
});
