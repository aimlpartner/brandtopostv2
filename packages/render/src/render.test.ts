import { describe, expect, it } from "vitest";
import {
  applyVisualQcFixAction,
  buildFontHeadHtml,
  compileVisualSpecToHtml,
  computeElasticHeadlineFontSizePx,
  computeHexLuminance,
  computePerceivedLuminance,
  enforceSlideWordBudgets,
  sanitizeAndWrapBespokeVisualHtml,
  selectContrastInkHex,
  solveContinuousSlidePlacement,
} from "./index";

describe("@brandtopost/render", () => {
  it("computes luminance contrast flip and clamped elastic font sizes", () => {
    expect(computePerceivedLuminance(247, 246, 242)).toBeGreaterThan(240);
    expect(computeHexLuminance("#F7F6F2")).toBeGreaterThan(235);
    expect(computeHexLuminance("#121210")).toBeLessThan(30);
    expect(selectContrastInkHex(245)).toBe("#121210");
    expect(selectContrastInkHex(30)).toBe("#FAF7F2");

    expect(computeElasticHeadlineFontSizePx(580, 14)).toBe(78);
    expect(computeElasticHeadlineFontSizePx(480, 85)).toBeGreaterThanOrEqual(38);
  });

  it("shifts crowded or colliding plates into Bottom Editorial Paper Band automatically", () => {
    const crowded = solveContinuousSlidePlacement({
      saliency: {
        subject_box: { x_min: 0.1, y_min: 0.1, x_max: 0.9, y_max: 0.85 },
        free_space_box: {
          origin_x: 0.08,
          origin_y: 0.6,
          width: 0.4,
          height: 0.25,
        },
        leading_line_y: null,
        best_logo_corner: "top_left",
        plate_crowded: true,
      },
      measuredZoneLuminance: 80,
      brandBlendUsed: true,
    });

    expect(crowded.layoutMode).toBe("bottom_paper_band");
    expect(crowded.textInkHex).toBe("#121210");
    expect(crowded.solvedBox.origin_y).toBeCloseTo(0.79, 2);

    const openPlate = solveContinuousSlidePlacement({
      saliency: {
        subject_box: { x_min: 0.52, y_min: 0.08, x_max: 0.92, y_max: 0.72 },
        free_space_box: {
          origin_x: 0.07,
          origin_y: 0.61,
          width: 0.42,
          height: 0.3,
        },
        leading_line_y: 0.64,
        best_logo_corner: "top_right",
        plate_crowded: false,
      },
      measuredZoneLuminance: 42,
      brandBlendUsed: true,
    });

    expect(openPlate.layoutMode).toBe("continuous_overlay");
    expect(openPlate.solvedBox.origin_y).toBe(0.64);
    expect(openPlate.textInkHex).toBe("#FAF7F2");
    expect(openPlate.logoVariant).toBe("light_svg");
  });

  it("enforces strict slide word budgets, splits long body copy, and compiles HTML/SVG", () => {
    const longBody = new Array(70).fill("operator").join(" ");
    const budgeted = enforceSlideWordBudgets([
      {
        slideIndex: 0,
        kind: "cover",
        headline:
          "How cutting five messy pricing tiers down to two lifted conversion thirty one percent immediately",
        supportingText: "5 lessons from 200 founder calls",
        layoutMode: "matte_editorial",
        solvedBox: { origin_x: 0.08, origin_y: 0.35, width: 0.8, height: 0.4 },
        measuredLuminance: 245,
        textInkHex: "#121210",
        logoCorner: "top_left",
        logoVariant: "monogram",
      },
      {
        slideIndex: 1,
        kind: "body",
        headline: "Profile the real bottleneck first before rewriting",
        supportingText: longBody,
        layoutMode: "svg_data",
        solvedBox: { origin_x: 0.08, origin_y: 0.2, width: 0.84, height: 0.6 },
        measuredLuminance: 245,
        textInkHex: "#121210",
        logoCorner: "top_right",
        logoVariant: "monogram",
      },
    ]);

    expect(budgeted.length).toBe(3);
    expect(budgeted[0]?.headline.split(/\s+/).length).toBeLessThanOrEqual(10);

    const fixed = applyVisualQcFixAction(
      {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "vector_svg_data",
        brandBlendUsed: false,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex: "#134E8E",
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: "Arjun Mehta",
        slides: budgeted,
      },
      "flip_contrast"
    );

    expect(fixed.slides[0]?.textInkHex).toBe("#FAF7F2");
    const html = compileVisualSpecToHtml(fixed);
    expect(html).toContain("@page { size: 1080px 1350px; margin: 0; }");
    expect(html).toContain("<svg");
  });

  it("snaps long subtitles cleanly to sentence boundaries, embeds Google Fonts + scrims, and strips internal labels", () => {
    const cleanSlides = enforceSlideWordBudgets([
      {
        slideIndex: 0,
        kind: "single",
        eyebrow: "AI ART-DIRECTED EDITORIAL 4:5 PLATE",
        headline: "We said no to 11 requests.",
        supportingText:
          "14 users asked for 14 different features on Tuesday. Every single request sounded completely reasonable on the call until we looked at focus.",
        layoutMode: "continuous_overlay",
        solvedBox: { origin_x: 0.08, origin_y: 0.58, width: 0.82, height: 0.34 },
        measuredLuminance: 40,
        textInkHex: "#FAF7F2",
        logoCorner: "top_left",
        logoVariant: "monogram",
      },
    ]);

    expect(cleanSlides[0]?.eyebrow).toBeUndefined();
    expect(cleanSlides[0]?.supportingText).toBe(
      "14 users asked for 14 different features on Tuesday."
    );

    const renderedHtml = compileVisualSpecToHtml(
      {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "editorial_still_life",
        brandBlendUsed: true,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex: "#134E8E",
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: "Garvit Bansal",
        slides: cleanSlides,
      },
      {
        brandName: "KNWN",
        plateDataUrlsBySlide: {
          0: "data:image/jpeg;base64,/9j/4AAQ",
        },
      }
    );

    expect(renderedHtml).toContain("fonts.googleapis.com");
    expect(renderedHtml).toContain("plate-scrim");
    expect(renderedHtml).not.toContain("AI ART-DIRECTED EDITORIAL 4:5 PLATE");
    expect(renderedHtml).not.toContain("QC ");
  });

  it("renders structured band-footer on bottom_paper_band and frosted panel on narrow continuous overlays", () => {
    const bandHtml = compileVisualSpecToHtml(
      {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "editorial_still_life",
        brandBlendUsed: true,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex: "#134E8E",
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: "Garvit Bansal",
        slides: [
          {
            slideIndex: 0,
            kind: "single",
            eyebrow: "Crew Workflow",
            headline: "Book verified production crews fast.",
            supportingText: "Stop chasing groups at midnight before a shoot.",
            layoutMode: "bottom_paper_band",
            solvedBox: { origin_x: 0.065, origin_y: 0.72, width: 0.87, height: 0.24 },
            measuredLuminance: 245,
            textInkHex: "#121210",
            logoCorner: "bottom_right",
            logoVariant: "monogram",
          },
        ],
      },
      {
        brandName: "KNWN",
        plateDataUrlsBySlide: { 0: "data:image/jpeg;base64,/9j/4AAQ" },
      }
    );

    expect(bandHtml).toContain('class="bottom-band"');
    expect(bandHtml).toContain('class="band-footer"');
    expect(bandHtml).toContain("KNWN");
    expect(bandHtml).not.toContain("Garvit Bansal");
    expect(bandHtml).not.toContain(">GB<");

    const personalBandHtml = compileVisualSpecToHtml({
      version: 1,
      aspectRatio: "4:5",
      visualFamily: "editorial_still_life",
      brandBlendUsed: false,
      palette: {
        paperHex: "#F7F6F2",
        inkHex: "#121210",
        accentHex: "#134E8E",
      },
      fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
      authorSignature: "Garvit Bansal",
      slides: [
        {
          slideIndex: 0,
          kind: "single",
          eyebrow: "Field Note",
          headline: "Clear systems scale faster.",
          supportingText: "Cut complexity before hiring.",
          layoutMode: "bottom_paper_band",
          solvedBox: { origin_x: 0.065, origin_y: 0.72, width: 0.87, height: 0.24 },
          measuredLuminance: 245,
          textInkHex: "#121210",
          logoCorner: "bottom_right",
          logoVariant: "none",
        },
        {
          slideIndex: 1,
          kind: "body",
          headline: "Measure latency first.",
          layoutMode: "svg_data",
          solvedBox: { origin_x: 0.08, origin_y: 0.2, width: 0.84, height: 0.6 },
          measuredLuminance: 245,
          textInkHex: "#121210",
          logoCorner: "top_left",
          logoVariant: "none",
        },
        {
          slideIndex: 2,
          kind: "closer",
          headline: "Ship what matters.",
          layoutMode: "matte_editorial",
          solvedBox: { origin_x: 0.08, origin_y: 0.35, width: 0.8, height: 0.4 },
          measuredLuminance: 245,
          textInkHex: "#121210",
          logoCorner: "top_left",
          logoVariant: "none",
        },
      ],
    });
    expect(personalBandHtml).not.toContain("Garvit Bansal");
    expect(personalBandHtml).not.toContain(">GB<");
    expect(personalBandHtml).not.toContain('class="monogram-mark"');
    expect(personalBandHtml).not.toContain('class="band-monogram-mark"');
    expect(personalBandHtml).not.toContain('class="author-sig"');
    expect(personalBandHtml).not.toContain('class="band-footer"');

    const narrowOverlayHtml = compileVisualSpecToHtml(
      {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "editorial_still_life",
        brandBlendUsed: true,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex: "#134E8E",
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: "Garvit Bansal",
        slides: [
          {
            slideIndex: 0,
            kind: "single",
            headline: "We said no to 11 requests.",
            layoutMode: "continuous_overlay",
            solvedBox: { origin_x: 0.45, origin_y: 0.48, width: 0.46, height: 0.34 },
            measuredLuminance: 210,
            textInkHex: "#121210",
            logoCorner: "top_left",
            logoVariant: "monogram",
          },
        ],
      },
      {
        brandName: "KNWN",
        plateDataUrlsBySlide: { 0: "data:image/jpeg;base64,/9j/4AAQ" },
      }
    );

    expect(narrowOverlayHtml).toContain("backdrop-filter:blur(10px)");
  });

  it("builds resilient per-family font head HTML for Fontshare, Google Fonts, and extracted @font-face rules", () => {
    const fonts = buildFontHeadHtml({
      displayFont: "Instrument Serif",
      bodyFont: "Satoshi",
      extractedFontCssUrls: ["https://fonts.googleapis.com/css2?family=Syne:wght@700&display=swap"],
      extractedFontFaceCss:
        '@font-face { font-family: "CustomBrand"; src: url("https://cdn.example.com/brand.woff2") format("woff2"); }',
    });

    expect(fonts.headHtml).toContain("family=Instrument+Serif:ital@0;1");
    expect(fonts.headHtml).not.toContain("Instrument+Serif:wght@700");
    expect(fonts.headHtml).toContain("https://api.fontshare.com/v2/css?f[]=satoshi@400,500,600,700");
    expect(fonts.headHtml).toContain("CustomBrand");
    expect(fonts.displayStack).toContain("Instrument Serif");
    expect(fonts.bodyStack).toContain("Satoshi");
  });

  it("sanitizes bespoke HTML/CSS compositions, preserves {{PLATE_0}} & {{BRAND_LOGO}}, and enforces exact brand CSS variables", () => {
    const rejectedNoPlate = sanitizeAndWrapBespokeVisualHtml({
      styleCss: ".slide { background: var(--brand-paper); }",
      slidesHtml: '<section class="slide"><h1>Shipping fast systems</h1></section>',
      expectedSlideCount: 1,
      requirePlate0: true,
      brandBlendUsed: true,
      brandLogoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      brandName: "MINIM",
      expectedPrimaryHeadline: "Shipping fast systems",
      palette: {
        primaryHex: "#D94E28",
        secondaryHex: "#1E3A34",
        paperHex: "#F6F1E7",
        inkHex: "#161412",
      },
      fonts: {
        displayFont: "Syne",
        bodyFont: "DM Sans",
      },
    });
    expect(rejectedNoPlate).toEqual({ ok: false, reason: "missing_plate_token" });

    const wrapped = sanitizeAndWrapBespokeVisualHtml({
      styleCss: `
        @import url("https://evil.test/hack.css");
        .hero { color: var(--brand-ink); background: var(--brand-paper); }
      `,
      slidesHtml: `
        <section class="slide" onclick="alert(1)">
          <script>alert("xss")</script>
          <img src="{{PLATE_0}}" class="bg" />
          <img src="https://evil.example.com/tracker.png" class="bad" />
          <h1>Cut review loops by half</h1>
        </section>
      `,
      expectedSlideCount: 1,
      requirePlate0: true,
      plateDataUrlsBySlide: { 0: "data:image/jpeg;base64,/9j/4AAQ" },
      brandBlendUsed: true,
      brandLogoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      brandName: "MINIM",
      expectedPrimaryHeadline: "Cut review loops by half",
      palette: {
        primaryHex: "#D94E28",
        secondaryHex: "#1E3A34",
        paperHex: "#F6F1E7",
        inkHex: "#161412",
      },
      fonts: {
        displayFont: "Syne",
        bodyFont: "DM Sans",
      },
    });

    expect(wrapped.ok).toBe(true);
    if (wrapped.ok) {
      expect(wrapped.html).not.toContain("<script");
      expect(wrapped.html).not.toContain("onclick=");
      expect(wrapped.html).not.toContain("@import");
      expect(wrapped.html).not.toContain("evil.example.com");
      expect(wrapped.html).toContain("data:image/jpeg;base64,/9j/4AAQ");
      expect(wrapped.html).toContain("data:image/png;base64,iVBORw0KGgo=");
      expect(wrapped.html).toContain("--brand-primary: #D94E28");
      expect(wrapped.html).toContain("--brand-paper: #F6F1E7");
      expect(wrapped.html).toContain("--brand-ink: #161412");
      expect(wrapped.html).toContain("'Syne'");
      expect(wrapped.html).toContain("'DM Sans'");
      expect(wrapped.html).toContain("@page { size: 1080px 1350px; margin: 0; }");
    }
  });
});
