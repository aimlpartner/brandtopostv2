import { resolve } from "node:path";
import { createProviderRegistry } from "@brandtopost/providers";
import { describe, expect, it } from "vitest";
import {
  assembleSixLayerCaption,
  generateGroundedPostDraft,
  loadVersionedPrompt,
  planAutonomousVisualSpec,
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
});
