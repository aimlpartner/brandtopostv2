import { describe, expect, it } from "vitest";
import {
  buildStarterPostCardsForState,
  getAllCuratedCreators,
  ICP_CATALOG,
  parseCreatorFromLinkedInInput,
  runGenerateStarterPostsWorkflow,
  searchCuratedCreators,
  transformStarterPostLinesForVoice,
} from "../index";

describe("@brandtopost/core onboarding catalog & workflows", () => {
  it("provides all 7 ICP configurations and 22+ unique curated LinkedIn creators", () => {
    expect(Object.keys(ICP_CATALOG)).toHaveLength(7);
    const allCreators = getAllCuratedCreators();
    expect(allCreators.length).toBeGreaterThanOrEqual(22);

    const searchRes = searchCuratedCreators("hormozi");
    expect(searchRes[0]?.name).toBe("Alex Hormozi");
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
});
