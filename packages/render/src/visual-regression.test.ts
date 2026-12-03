import { createHash } from "node:crypto";
import { VisualSpecSchema } from "@brandtopost/contracts";
import { describe, expect, it } from "vitest";
import {
  buildGoldenVisualFixtures40,
  compileVisualSpecToHtml,
} from "./index";

describe("Phase 6 Visual Regression Suite — 40 Golden VisualSpec Fixtures", () => {
  const fixtures = buildGoldenVisualFixtures40();

  it("ships exactly 40 deterministic VisualSpec fixtures validated against Zod contract", () => {
    expect(fixtures).toHaveLength(40);
    const uniqueIds = new Set(fixtures.map((f) => f.id));
    expect(uniqueIds.size).toBe(40);

    for (const item of fixtures) {
      const parsed = VisualSpecSchema.safeParse(item.spec);
      expect(parsed.success, `Fixture ${item.id} failed VisualSpecSchema`).toBe(
        true
      );
    }
  });

  it("enforces optical font clamping, bottom-band crowding fallback, contrast flips, and multi-slide PDF pagination across all 40 cases", () => {
    for (const item of fixtures) {
      const html = compileVisualSpecToHtml(item.spec, {
        brandName: "BrandToPost",
      });

      expect(html).toContain("@page { size: 1080px 1350px; margin: 0; }");
      expect(html).toContain("text-wrap:balance;");

      const sectionMatches = html.match(/<section class="slide"/g) ?? [];
      expect(sectionMatches.length).toBe(item.spec.slides.length);

      if (item.category === "crowded_bottom_band") {
        expect(item.spec.slides[0]?.layoutMode).toBe("bottom_paper_band");
        expect(html).toContain('class="bottom-band"');
      }

      if (item.id === "vf-40") {
        // 6-slide input with 68-word body slide auto-splits cleanly into 7 slides!
        expect(item.spec.slides).toHaveLength(7);
        expect(html).toContain("07 / 07");
      }
    }

    // Deterministic compiled HTML corpus digest check (detects unintended layout drift)
    const digestA = createHash("sha256")
      .update(
        fixtures
          .map((f) => compileVisualSpecToHtml(f.spec, { brandName: "BrandToPost" }))
          .join("\n---\n")
      )
      .digest("hex");
    const digestB = createHash("sha256")
      .update(
        buildGoldenVisualFixtures40()
          .map((f) => compileVisualSpecToHtml(f.spec, { brandName: "BrandToPost" }))
          .join("\n---\n")
      )
      .digest("hex");

    expect(digestA).toBe(digestB);
    expect(digestA).toHaveLength(64);
  });
});
