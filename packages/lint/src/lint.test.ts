import { describe, expect, it } from "vitest";
import {
  autoCleanCaptionText,
  computeLinkedInMobileFold,
  inspectAndCleanCaption,
  splitDenseParagraphForMobile,
} from "./index";

describe("@brandtopost/lint", () => {
  it("extracts external URLs for Auto First Comment and flags banned cliches", () => {
    const res = inspectAndCleanCaption(
      "We shipped v2 in 14 days. Check https://brandtopost.com/demo"
    );
    expect(res.extractedUrls).toEqual(["https://brandtopost.com/demo"]);
    expect(res.suggestedFirstComment).toContain("https://brandtopost.com/demo");
    expect(res.cleanedBody).not.toContain("https://");
    expect(res.antiSlopClean).toBe(true);
    expect(res.fitsMobileFold).toBe(true);

    const sloppy = inspectAndCleanCaption(
      "I am thrilled to announce we will delve — deeply into synergy 🚀 #B2BSaaS in seven days."
    );
    expect(sloppy.antiSlopClean).toBe(false);
    expect(sloppy.detectedCliches).toContain("delve");
    expect(sloppy.hasEmDash).toBe(true);
    expect(sloppy.hasEmoji).toBe(true);
    expect(sloppy.hasKeywordHashtags).toBe(true);
    expect(sloppy.hasSpelledOutNumber).toBe(true);
    expect(sloppy.cleanedBody).toContain("7 days");
    expect(sloppy.cleanedBody).not.toContain("#B2BSaaS");
  });

  it("auto-cleans clichés, emojis, hashtags, em-dashes, and dense 4+ line blocks", () => {
    const cleaned = autoCleanCaptionText(
      "Let's dive in — we audited six accounts in two weeks 🚀 #GrowthHacking #1 lesson."
    );
    expect(cleaned.cleanedText).not.toContain("—");
    expect(cleaned.cleanedText).not.toContain("#GrowthHacking");
    expect(cleaned.cleanedText).toContain("#1 lesson");
    expect(cleaned.cleanedText).toContain("6 accounts");
    expect(cleaned.cleanedText).toContain("2 weeks");

    const dense =
      "First sentence explains why founders freeze when staring at blank prompt boxes every Monday morning. Second sentence shows how speaking for 2 minutes right after a real customer call captures authentic phrasing. Third sentence proves that 6 inbound demos came from one unscripted note. Fourth sentence closes on why capture beats editing.";
    const split = splitDenseParagraphForMobile(dense);
    expect(split.split("\n\n").length).toBeGreaterThanOrEqual(2);
  });

  it("computes LinkedIn mobile fold accurately for media vs text-only posts", () => {
    const body =
      "Everyone tells founders to post daily AI templates.\n\nWe audited 20 B2B accounts doing exactly that. Reach dropped on 17 of them.\n\nTwo honest stories beat 30 recycled templates.";
    const withMedia = computeLinkedInMobileFold(body, true);
    expect(withMedia.needsFold).toBe(true);
    expect(withMedia.previewText.length).toBeLessThanOrEqual(128);

    const shortText = "Two honest stories beat 30 templates.";
    const noFold = computeLinkedInMobileFold(shortText, false);
    expect(noFold.needsFold).toBe(false);
  });
});
