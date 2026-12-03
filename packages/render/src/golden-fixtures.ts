import type {
  LogoCorner,
  PlateSaliencyDto,
  VisualFamily,
  VisualSpec,
} from "@brandtopost/contracts";
import {
  applyVisualQcFixAction,
  computeHexLuminance,
  enforceSlideWordBudgets,
  solveContinuousSlidePlacement,
} from "./index";

export interface GoldenVisualFixture {
  id: string;
  category:
    | "short_hook"
    | "long_hook"
    | "contrast_plate"
    | "crowded_bottom_band"
    | "leading_line_and_repulsor"
    | "svg_and_qc_repair"
    | "pdf_carousel_deck";
  description: string;
  spec: VisualSpec;
}

const CORNERS: ReadonlyArray<LogoCorner> = [
  "top_left",
  "top_right",
  "bottom_left",
  "bottom_right",
];

function buildBaseSingleSpec(params: {
  visualFamily: VisualFamily;
  brandBlendUsed: boolean;
  paperHex: string;
  inkHex: string;
  accentHex: string;
  headline: string;
  supportingText?: string;
  eyebrow?: string;
  saliency: PlateSaliencyDto;
  measuredLuminance?: number;
}): VisualSpec {
  const lum =
    params.measuredLuminance ?? computeHexLuminance(params.paperHex);
  const solved = solveContinuousSlidePlacement({
    saliency: params.saliency,
    measuredZoneLuminance: lum,
    brandBlendUsed: params.brandBlendUsed,
  });

  const rawSlides = enforceSlideWordBudgets([
    {
      slideIndex: 0,
      kind: "single",
      eyebrow: params.eyebrow ?? "OPERATOR NOTE",
      headline: params.headline,
      supportingText: params.supportingText,
      layoutMode:
        params.visualFamily === "vector_svg_data"
          ? "svg_data"
          : solved.layoutMode,
      solvedBox: solved.solvedBox,
      measuredLuminance: lum,
      textInkHex: solved.textInkHex,
      logoCorner: solved.logoCorner,
      logoVariant: solved.logoVariant,
    },
  ]);

  return {
    version: 1,
    aspectRatio: "4:5",
    visualFamily: params.visualFamily,
    brandBlendUsed: params.brandBlendUsed,
    palette: {
      paperHex: params.paperHex,
      inkHex: params.inkHex,
      accentHex: params.accentHex,
    },
    fonts: {
      displayFont: "Instrument Serif",
      bodyFont: "Inter",
    },
    authorSignature: "Arjun Mehta",
    slides: rawSlides,
  };
}

const DEFAULT_CALM_SALIENCY: PlateSaliencyDto = {
  subject_box: { x_min: 0.48, y_min: 0.08, x_max: 0.92, y_max: 0.54 },
  free_space_box: {
    origin_x: 0.08,
    origin_y: 0.6,
    width: 0.56,
    height: 0.28,
  },
  leading_line_y: null,
  best_logo_corner: "top_left",
  plate_crowded: false,
};

/**
 * Deterministic 40-case VisualSpec Golden Regression Suite (ARCHITECTURE_PHASE1.md Section 11.3).
 */
export function buildGoldenVisualFixtures40(): GoldenVisualFixture[] {
  const fixtures: GoldenVisualFixture[] = [];

  // 1..8: Short 2–4 word punchy hooks (70–78px elastic display sizing)
  const shortHooks = [
    "2 plans win.",
    "Ship real proof.",
    "Kill status meetings.",
    "Speak, then edit.",
    "Zero AI slop.",
    "Measure first.",
    "Cut 5 tiers.",
    "180ms beats 4s.",
  ];
  shortHooks.forEach((hook, idx) => {
    fixtures.push({
      id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
      category: "short_hook",
      description: `Short punchy hook #${idx + 1} (${idx % 2 === 0 ? "personal monogram" : "brand SVG"})`,
      spec: buildBaseSingleSpec({
        visualFamily: idx % 2 === 0 ? "editorial_still_life" : "ink_sketch",
        brandBlendUsed: idx % 2 === 1,
        paperHex: "#F7F6F2",
        inkHex: "#121210",
        accentHex: "#134E8E",
        headline: hook,
        supportingText: "6 inbound demos in 7 days.",
        saliency: {
          ...DEFAULT_CALM_SALIENCY,
          best_logo_corner: CORNERS[idx % 4] ?? "top_left",
        },
      }),
    });
  });

  // 9..16: Long 12–18 word narrative hooks (clamped typography + word budget guard)
  const longHooks = [
    "Why seventeen out of twenty B2B founder profiles lost organic reach after switching to daily AI templates",
    "How cutting five confusing enterprise pricing tiers down to two clean plans lifted conversion thirty-one percent",
    "The exact two-minute voice note workflow busy founders run right after hanging up a customer discovery call",
    "Why profiling one slow database query saved our engineering team six months of unnecessary infrastructure rewrites",
    "Most startup ideas fail because founders polish pitch decks in silence instead of testing real buyer friction",
    "Stop putting external links inside LinkedIn post bodies when auto first comments protect reach automatically",
    "Three dead giveaways that make B2B buyers scroll past generic AI thought leadership in two seconds",
    "Replacing two layers of weekly status syncs with one five-line written update doubled our shipping cadence",
  ];
  longHooks.forEach((hook, idx) => {
    fixtures.push({
      id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
      category: "long_hook",
      description: `Long narrative hook #${idx + 1} with automatic word-budget clamp`,
      spec: buildBaseSingleSpec({
        visualFamily: "matte_text_plate",
        brandBlendUsed: idx >= 4,
        paperHex: "#F5F3EE",
        inkHex: "#121210",
        accentHex: "#1B4332",
        headline: hook,
        supportingText:
          "Tested across 20 real operator accounts over 45 days with concrete before and after pipeline tracking.",
        saliency: DEFAULT_CALM_SALIENCY,
      }),
    });
  });

  // 17..22: Quiet Light Plates vs Quiet Dark Plates (automatic luminance contrast & logo flip)
  const contrastConfigs = [
    { paperHex: "#FAF7F2", lum: 246, brand: false, label: "Warm paper light" },
    { paperHex: "#F0EFEA", lum: 236, brand: true, label: "Sidebar stone light" },
    { paperHex: "#EAE8E1", lum: 229, brand: false, label: "Matte limestone light" },
    { paperHex: "#121210", lum: 18, brand: false, label: "Obsidian dark" },
    { paperHex: "#134E8E", lum: 68, brand: true, label: "Deep cobalt dark" },
    { paperHex: "#18181B", lum: 24, brand: true, label: "Charcoal studio dark" },
  ];
  contrastConfigs.forEach((cfg) => {
    fixtures.push({
      id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
      category: "contrast_plate",
      description: `${cfg.label} (L=${cfg.lum}) contrast flip`,
      spec: buildBaseSingleSpec({
        visualFamily: "editorial_still_life",
        brandBlendUsed: cfg.brand,
        paperHex: cfg.paperHex,
        inkHex: "#121210",
        accentHex: "#134E8E",
        headline: "Clarity compounds every week.",
        supportingText: "Zero drop shadows on light surfaces.",
        saliency: DEFAULT_CALM_SALIENCY,
        measuredLuminance: cfg.lum,
      }),
    });
  });

  // 23..28: Busy / Crowded Plates & Subject Collisions -> Automatic Bottom Paper Band
  const crowdedScenarios: PlateSaliencyDto[] = [
    {
      ...DEFAULT_CALM_SALIENCY,
      plate_crowded: true,
    },
    {
      ...DEFAULT_CALM_SALIENCY,
      free_space_box: { origin_x: 0.1, origin_y: 0.7, width: 0.25, height: 0.2 }, // area 0.05 < 0.12
    },
    {
      subject_box: { x_min: 0.05, y_min: 0.45, x_max: 0.75, y_max: 0.9 },
      free_space_box: { origin_x: 0.08, origin_y: 0.55, width: 0.5, height: 0.3 }, // collides with subject
      leading_line_y: null,
      best_logo_corner: "top_right",
      plate_crowded: false,
    },
    {
      subject_box: { x_min: 0.0, y_min: 0.0, x_max: 0.95, y_max: 0.95 },
      free_space_box: { origin_x: 0.1, origin_y: 0.1, width: 0.4, height: 0.3 },
      leading_line_y: null,
      best_logo_corner: "bottom_left",
      plate_crowded: true,
    },
    {
      ...DEFAULT_CALM_SALIENCY,
      plate_crowded: true,
      best_logo_corner: "bottom_right",
    },
    {
      subject_box: { x_min: 0.12, y_min: 0.58, x_max: 0.62, y_max: 0.88 },
      free_space_box: { origin_x: 0.08, origin_y: 0.6, width: 0.5, height: 0.26 },
      leading_line_y: 0.61,
      best_logo_corner: "top_left",
      plate_crowded: false,
    },
  ];
  crowdedScenarios.forEach((sal, idx) => {
    fixtures.push({
      id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
      category: "crowded_bottom_band",
      description: `Crowded / subject-protected plate #${idx + 1} -> Bottom Editorial Paper Band`,
      spec: buildBaseSingleSpec({
        visualFamily: "editorial_still_life",
        brandBlendUsed: idx % 2 === 0,
        paperHex: "#F7F6F2",
        inkHex: "#121210",
        accentHex: "#134E8E",
        headline: "Never paste text over visual clutter.",
        supportingText: "78% clean top plate + 22% matte paper band.",
        saliency: sal,
      }),
    });
  });

  // 29..33: Leading-Line Horizon Snapping & 4-Corner Logo Repulsor Clearance
  const geometryCases: PlateSaliencyDto[] = [
    {
      subject_box: { x_min: 0.55, y_min: 0.1, x_max: 0.92, y_max: 0.5 },
      free_space_box: { origin_x: 0.08, origin_y: 0.6, width: 0.44, height: 0.26 },
      leading_line_y: 0.635,
      best_logo_corner: "top_left",
      plate_crowded: false,
    },
    {
      subject_box: null,
      free_space_box: { origin_x: 0.07, origin_y: 0.08, width: 0.55, height: 0.28 },
      leading_line_y: null,
      best_logo_corner: "top_left", // triggers top-left repulsor (originY -> 0.15)
      plate_crowded: false,
    },
    {
      subject_box: null,
      free_space_box: { origin_x: 0.38, origin_y: 0.08, width: 0.5, height: 0.28 },
      leading_line_y: null,
      best_logo_corner: "top_right", // triggers top-right width repulsor
      plate_crowded: false,
    },
    {
      subject_box: { x_min: 0.06, y_min: 0.08, x_max: 0.42, y_max: 0.48 },
      free_space_box: { origin_x: 0.46, origin_y: 0.56, width: 0.42, height: 0.3 },
      leading_line_y: 0.58,
      best_logo_corner: "bottom_left",
      plate_crowded: false,
    },
    {
      subject_box: null,
      free_space_box: { origin_x: 0.12, origin_y: 0.44, width: 0.62, height: 0.32 },
      leading_line_y: 0.47,
      best_logo_corner: "bottom_right",
      plate_crowded: false,
    },
  ];
  geometryCases.forEach((sal, idx) => {
    fixtures.push({
      id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
      category: "leading_line_and_repulsor",
      description: `Continuous leading-line & corner repulsor geometry #${idx + 1}`,
      spec: buildBaseSingleSpec({
        visualFamily: "ink_sketch",
        brandBlendUsed: true,
        paperHex: "#F7F6F2",
        inkHex: "#121210",
        accentHex: "#7C2D12",
        headline: "Optical alignment beats rigid templates.",
        supportingText: "48px safe corner clearance.",
        saliency: sal,
      }),
    });
  });

  // 34..37: Programmatic Vector SVG Charts & Vision QC Auto-Repair Actions
  const svgBase = buildBaseSingleSpec({
    visualFamily: "vector_svg_data",
    brandBlendUsed: true,
    paperHex: "#F7F6F2",
    inkHex: "#121210",
    accentHex: "#134E8E",
    eyebrow: "BENCHMARK · 30 LINES OF SQL",
    headline: "4,000ms down to 180ms.",
    supportingText: "1 composite index + 0 infra cost",
    saliency: DEFAULT_CALM_SALIENCY,
  });
  fixtures.push({
    id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
    category: "svg_and_qc_repair",
    description: "Programmatic vector SVG before/after metric chart",
    spec: svgBase,
  });

  const baseForRepair = buildBaseSingleSpec({
    visualFamily: "editorial_still_life",
    brandBlendUsed: true,
    paperHex: "#F7F6F2",
    inkHex: "#121210",
    accentHex: "#134E8E",
    headline: "Nine months building in private taught me distribution comes first.",
    supportingText:
      "Talk to real buyers in week one instead of polishing features nobody requested.",
    saliency: DEFAULT_CALM_SALIENCY,
  });

  fixtures.push({
    id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
    category: "svg_and_qc_repair",
    description: "QC Gate fast re-solve: move_to_bottom_band",
    spec: applyVisualQcFixAction(baseForRepair, "move_to_bottom_band"),
  });
  fixtures.push({
    id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
    category: "svg_and_qc_repair",
    description: "QC Gate fast re-solve: tighten_copy",
    spec: applyVisualQcFixAction(baseForRepair, "tighten_copy"),
  });
  fixtures.push({
    id: `vf-${String(fixtures.length + 1).padStart(2, "0")}`,
    category: "svg_and_qc_repair",
    description: "QC Gate fast re-solve: flip_contrast",
    spec: applyVisualQcFixAction(baseForRepair, "flip_contrast"),
  });

  // 38..40: Multi-Slide Vector LinkedIn PDF Carousels (5-slide, 6-slide, and overflow auto-split 7-slide)
  const buildDeck = (
    slideCount: 5 | 6,
    brandBlend: boolean,
    withOverflowSplit: boolean
  ): VisualSpec => {
    const bodyCount = slideCount - 2;
    const rawSlides: VisualSpec["slides"] = [
      {
        slideIndex: 0,
        kind: "cover",
        eyebrow: "LINKEDIN VECTOR PDF",
        headline: "How 2 spoken stories beat 30 AI templates.",
        supportingText: "Field notes from 20 B2B founder profiles",
        layoutMode: "matte_editorial",
        solvedBox: { origin_x: 0.08, origin_y: 0.34, width: 0.82, height: 0.4 },
        measuredLuminance: brandBlend ? 48 : 245,
        textInkHex: brandBlend ? "#FAF7F2" : "#121210",
        logoCorner: "top_left",
        logoVariant: brandBlend ? "light_svg" : "monogram",
      },
    ];

    for (let i = 0; i < bodyCount; i += 1) {
      const longBody =
        withOverflowSplit && i === 1
          ? Array.from(
              { length: 68 },
              (_, wIdx) => `step${wIdx + 1}`
            ).join(" ")
          : `Step ${i + 1}: Capture the exact buyer objection in a 2-minute voice note while the phrasing is still fresh, strip filler words, and ship 1 clean idea per slide.`;

      rawSlides.push({
        slideIndex: i + 1,
        kind: "body",
        eyebrow: `0${i + 1} · SYSTEM STEP`,
        headline: `Lesson ${i + 1}: Grounded specifics win.`,
        supportingText: longBody,
        layoutMode:
          i % 3 === 1
            ? "svg_data"
            : i % 3 === 2
              ? "bottom_paper_band"
              : "matte_editorial",
        solvedBox: { origin_x: 0.08, origin_y: 0.28, width: 0.82, height: 0.46 },
        measuredLuminance: 245,
        textInkHex: "#121210",
        logoCorner: "top_left",
        logoVariant: brandBlend ? "dark_svg" : "monogram",
      });
    }

    rawSlides.push({
      slideIndex: rawSlides.length,
      kind: "closer",
      eyebrow: "TAKEAWAY",
      headline: "LinkedIn is a capture problem, not a writing problem.",
      supportingText: brandBlend ? "BrandToPost" : "Arjun Mehta",
      layoutMode: "matte_editorial",
      solvedBox: { origin_x: 0.08, origin_y: 0.36, width: 0.82, height: 0.36 },
      measuredLuminance: 245,
      textInkHex: "#121210",
      logoCorner: "bottom_right",
      logoVariant: brandBlend ? "dark_svg" : "monogram",
    });

    return {
      version: 1,
      aspectRatio: "4:5",
      visualFamily: "matte_text_plate",
      brandBlendUsed: brandBlend,
      palette: {
        paperHex: "#F7F6F2",
        inkHex: "#121210",
        accentHex: "#134E8E",
      },
      fonts: {
        displayFont: "Instrument Serif",
        bodyFont: "Inter",
      },
      authorSignature: "Arjun Mehta",
      slides: enforceSlideWordBudgets(rawSlides),
    };
  };

  fixtures.push({
    id: "vf-38",
    category: "pdf_carousel_deck",
    description: "5-slide personal editorial LinkedIn PDF deck",
    spec: buildDeck(5, false, false),
  });
  fixtures.push({
    id: "vf-39",
    category: "pdf_carousel_deck",
    description: "6-slide brand-locked LinkedIn PDF deck with SVG + bottom-band rhythm",
    spec: buildDeck(6, true, false),
  });
  fixtures.push({
    id: "vf-40",
    category: "pdf_carousel_deck",
    description: "Overflow-protected PDF deck auto-splitting >55-word body slide into 7 slides",
    spec: buildDeck(6, true, true),
  });

  return fixtures;
}
