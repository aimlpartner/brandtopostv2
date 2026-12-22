import type {
  FreeSpaceBox,
  LogoCorner,
  PlateSaliencyDto,
  SubjectBox,
  VisualQcFixAction,
  VisualSlideSpec,
  VisualSpec,
} from "@brandtopost/contracts";

export function computePerceivedLuminance(
  r: number,
  g: number,
  b: number
): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function computeHexLuminance(hexColor: string): number {
  const cleaned = hexColor.replace("#", "").trim();
  if (cleaned.length !== 6) return 245;
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return 245;
  return computePerceivedLuminance(r, g, b);
}

export function selectContrastInkHex(luminance: number): "#121210" | "#FAF7F2" {
  return luminance >= 125 ? "#121210" : "#FAF7F2";
}

export function selectLogoVariantForLuminance(
  luminance: number,
  brandBlendUsed: boolean
): "none" | "dark_svg" | "light_svg" {
  if (!brandBlendUsed) return "none";
  return luminance >= 125 ? "dark_svg" : "light_svg";
}

export function computeElasticHeadlineFontSizePx(
  boxWidthPx: number,
  charCount: number
): number {
  const safeChars = Math.max(charCount, 1);
  const raw = (boxWidthPx / Math.sqrt(safeChars)) * 1.38;
  return Math.round(Math.min(78, Math.max(38, raw)));
}

function boxesOverlap(box: FreeSpaceBox, subject: SubjectBox): boolean {
  const bxMax = box.origin_x + box.width;
  const byMax = box.origin_y + box.height;
  const separated =
    bxMax <= subject.x_min ||
    box.origin_x >= subject.x_max ||
    byMax <= subject.y_min ||
    box.origin_y >= subject.y_max;
  return !separated;
}

export interface SolvedPlacementResult {
  layoutMode: "continuous_overlay" | "bottom_paper_band";
  solvedBox: FreeSpaceBox;
  logoCorner: LogoCorner;
  textInkHex: "#121210" | "#FAF7F2";
  logoVariant: "none" | "monogram" | "dark_svg" | "light_svg";
}

export function solveContinuousSlidePlacement(input: {
  saliency: PlateSaliencyDto;
  measuredZoneLuminance: number;
  brandBlendUsed: boolean;
}): SolvedPlacementResult {
  const { saliency, measuredZoneLuminance, brandBlendUsed } = input;
  const freeArea = saliency.free_space_box.width * saliency.free_space_box.height;
  const collidesWithSubject =
    saliency.subject_box !== null &&
    boxesOverlap(saliency.free_space_box, saliency.subject_box);

  // Pillar 2: Automatic Editorial Bottom Paper Band fallback when plate is crowded (<25% free space or subject collision)
  if (saliency.plate_crowded || freeArea < 0.12 || collidesWithSubject) {
    return {
      layoutMode: "bottom_paper_band",
      solvedBox: {
        origin_x: 0.065,
        origin_y: 0.79,
        width: 0.76,
        height: 0.17,
      },
      logoCorner: "bottom_right",
      textInkHex: "#121210",
      logoVariant: selectLogoVariantForLuminance(247, brandBlendUsed),
    };
  }

  const originX = Math.max(0.055, Math.min(0.55, saliency.free_space_box.origin_x));
  let originY = Math.max(0.06, Math.min(0.76, saliency.free_space_box.origin_y));
  let width = Math.max(
    0.34,
    Math.min(0.88 - originX, saliency.free_space_box.width)
  );
  const height = Math.max(
    0.16,
    Math.min(0.92 - originY, saliency.free_space_box.height)
  );

  // Snap subtly to natural horizon / leading line when close
  if (
    saliency.leading_line_y !== null &&
    Math.abs(saliency.leading_line_y - originY) <= 0.065
  ) {
    originY = Number(saliency.leading_line_y.toFixed(3));
  }

  // Logo repulsor (minimum ~48px = 0.045 normalized clearance from best_logo_corner)
  const corner = saliency.best_logo_corner;
  if (corner === "top_left" && originX < 0.16 && originY < 0.14) {
    originY = 0.15;
  } else if (
    corner === "top_right" &&
    originX + width > 0.84 &&
    originY < 0.14
  ) {
    width = Math.max(0.34, 0.82 - originX);
  }

  const textInkHex = selectContrastInkHex(measuredZoneLuminance);
  return {
    layoutMode: "continuous_overlay",
    solvedBox: {
      origin_x: Number(originX.toFixed(3)),
      origin_y: Number(originY.toFixed(3)),
      width: Number(width.toFixed(3)),
      height: Number(height.toFixed(3)),
    },
    logoCorner: corner,
    textInkHex,
    logoVariant: selectLogoVariantForLuminance(
      measuredZoneLuminance,
      brandBlendUsed
    ),
  };
}

const FORBIDDEN_INTERNAL_EYEBROW_RE =
  /\b(ai\s*art[- ]?directed|editorial.*plate|4\s*:\s*5|vector.*plate|qc\s*\d)\b/i;

export function cleanInternalEyebrow(eyebrow?: string): string | undefined {
  const trimmed = eyebrow?.trim();
  if (!trimmed) return undefined;
  if (FORBIDDEN_INTERNAL_EYEBROW_RE.test(trimmed)) return undefined;
  return trimmed.slice(0, 28);
}

function trimWordsAndChars(
  text: string,
  maxWords: number,
  maxChars: number
): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords && text.trim().length <= maxChars) {
    return text.trim();
  }
  let sliced = words.slice(0, maxWords).join(" ");
  if (sliced.length > maxChars) {
    sliced = sliced.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
  }
  if (sliced.length >= 12) {
    const sentenceMatches = Array.from(sliced.matchAll(/[.!?](?:\s|$)/g));
    const lastMatch = sentenceMatches.at(-1);
    if (lastMatch && lastMatch.index !== undefined) {
      const endPos = lastMatch.index + 1;
      if (endPos >= Math.floor(sliced.length * 0.42)) {
        return sliced.slice(0, endPos).trim();
      }
    }
  }
  const cleanedTail = sliced
    .replace(
      /\s+(?:a|an|the|and|or|but|of|to|for|in|on|with|by|at|from|every|single|our|your|their)$/i,
      ""
    )
    .replace(/[,:;\-]+$/, "")
    .trim();
  if (cleanedTail.split(/\s+/).filter(Boolean).length >= 3) {
    sliced = cleanedTail;
  }
  if (sliced.length < 2) {
    return text.trim().slice(0, Math.max(2, maxChars));
  }
  return sliced;
}

export function enforceSlideWordBudgets(
  slides: VisualSlideSpec[]
): VisualSlideSpec[] {
  const result: VisualSlideSpec[] = [];

  for (const slide of slides) {
    const cleanEyebrow = cleanInternalEyebrow(slide.eyebrow);
    if (slide.kind === "single") {
      result.push({
        ...slide,
        eyebrow: cleanEyebrow,
        headline: trimWordsAndChars(slide.headline, 10, 58),
        supportingText: slide.supportingText
          ? trimWordsAndChars(slide.supportingText, 12, 96)
          : undefined,
      });
      continue;
    }

    if (slide.kind === "cover" || slide.kind === "closer") {
      result.push({
        ...slide,
        eyebrow: cleanEyebrow,
        headline: trimWordsAndChars(slide.headline, 10, 64),
        supportingText: slide.supportingText
          ? trimWordsAndChars(slide.supportingText, 10, 84)
          : undefined,
      });
      continue;
    }

    // Body slide: max 7-word headline, max 55-word supporting body (split overflow across an extra slide!)
    const trimmedHeadline = trimWordsAndChars(slide.headline, 7, 54);
    const bodyWords = (slide.supportingText ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (bodyWords.length <= 55 || result.length >= 8) {
      result.push({
        ...slide,
        eyebrow: cleanEyebrow,
        headline: trimmedHeadline,
        supportingText: slide.supportingText
          ? trimWordsAndChars(slide.supportingText, 55, 360)
          : undefined,
      });
    } else {
      const firstHalf = bodyWords.slice(0, 42).join(" ");
      const secondHalf = bodyWords.slice(42, 92).join(" ");
      result.push({
        ...slide,
        eyebrow: cleanEyebrow,
        headline: trimmedHeadline,
        supportingText: firstHalf,
      });
      result.push({
        ...slide,
        eyebrow: cleanEyebrow,
        headline: `${trimmedHeadline} (cont.)`.slice(0, 54),
        supportingText: secondHalf,
      });
    }
  }

  return result.slice(0, 10).map((s, idx) => ({
    ...s,
    slideIndex: idx,
  }));
}

export function applyVisualQcFixAction(
  spec: VisualSpec,
  fixAction: VisualQcFixAction
): VisualSpec {
  if (fixAction === "none" || fixAction === "regenerate_plate") {
    return spec;
  }

  const nextSlides: VisualSlideSpec[] = spec.slides.map((slide, idx) => {
    if (idx > 0 && spec.slides.length === 1) return slide;

    if (fixAction === "move_to_bottom_band") {
      return {
        ...slide,
        layoutMode: "bottom_paper_band",
        solvedBox: {
          origin_x: 0.065,
          origin_y: 0.79,
          width: 0.76,
          height: 0.17,
        },
        measuredLuminance: 247,
        textInkHex: "#121210",
        logoCorner: "bottom_right",
      };
    }

    if (fixAction === "tighten_copy") {
      return {
        ...slide,
        headline: trimWordsAndChars(slide.headline, 7, 46),
        supportingText: slide.supportingText
          ? trimWordsAndChars(slide.supportingText, 9, 68)
          : undefined,
      };
    }

    // flip_contrast
    const flippedInk =
      slide.textInkHex.toUpperCase() === "#121210" ? "#FAF7F2" : "#121210";
    const flippedLogo =
      slide.logoVariant === "dark_svg"
        ? "light_svg"
        : slide.logoVariant === "light_svg"
          ? "dark_svg"
          : slide.logoVariant;
    return {
      ...slide,
      textInkHex: flippedInk,
      logoVariant: flippedLogo,
    };
  });

  return {
    ...spec,
    slides: nextSlides,
  };
}

export interface CompileVisualHtmlAssets {
  plateDataUrlsBySlide?: Record<number, string>;
  brandLogoDataUrl?: string | null;
  brandName?: string;
  extractedFontCssUrls?: string[];
  extractedFontFaceCss?: string;
}

const SINGLE_WEIGHT_DISPLAY_FONTS = new Set([
  "instrument serif",
  "dm serif display",
  "bebas neue",
  "anton",
  "abril fatface",
  "yeseva one",
  "rozha one",
  "prata",
  "ultra",
  "archivo black",
  "righteous",
  "young serif",
  "calistoga",
  "staatliches",
  "silkscreen",
  "bungee",
  "playfair display sc",
]);

const FONTSHARE_SLUGS = new Map<string, string>([
  ["satoshi", "satoshi"],
  ["clash display", "clash-display"],
  ["cabinet grotesk", "cabinet-grotesk"],
  ["general sans", "general-sans"],
  ["switzer", "switzer"],
  ["zodiak", "zodiak"],
  ["boska", "boska"],
  ["erode", "erode"],
  ["sentient", "sentient"],
  ["ranade", "ranade"],
  ["chillax", "chillax"],
  ["author", "author"],
  ["supreme", "supreme"],
  ["plein", "plein"],
  ["telma", "telma"],
  ["khand", "khand"],
  ["melodrama", "melodrama"],
  ["stardom", "stardom"],
]);

const SERIF_HINT_RE =
  /(?:serif|garamond|baskerville|bodoni|caslon|didot|georgia|times|palatino|fraunces|newsreader|playfair|cormorant|lora|merriweather|libre|source serif|pt serif|eb garamond|crimson|zodiak|boska|erode|sentient|melodrama|young serif)/i;

const SYSTEM_SKIP_FONTS = new Set([
  "sans-serif",
  "serif",
  "monospace",
  "system-ui",
  "-apple-system",
  "blinkmacsystemfont",
  "arial",
  "helvetica",
  "helvetica neue",
  "georgia",
  "times new roman",
  "ui-sans-serif",
  "ui-serif",
]);

const ALLOWLISTED_FONT_CSS_HOSTS_RE =
  /^https:\/\/(?:fonts\.googleapis\.com|api\.fontshare\.com|use\.typekit\.net|fonts\.bunny\.net|rsms\.me)\//i;

function sanitizeFontFamilyName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/["'<>;&{}()\r\n]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

function sanitizeFontFaceCss(rawCss: string | undefined): string {
  if (!rawCss || !rawCss.trim()) return "";
  if (/<\/?style|<script|@import|javascript:|vbscript:|expression\s*\(/i.test(rawCss)) {
    return "";
  }
  const blocks = rawCss.match(/@font-face\s*\{[^}]{1,2000}\}/gi) ?? [];
  return blocks.slice(0, 12).join("\n");
}

export function buildFontHeadHtml(input: {
  displayFont: string;
  bodyFont: string;
  extractedFontCssUrls?: string[];
  extractedFontFaceCss?: string;
}): { headHtml: string; displayStack: string; bodyStack: string } {
  const displayName = sanitizeFontFamilyName(input.displayFont, "Instrument Serif");
  const bodyName = sanitizeFontFamilyName(input.bodyFont, "Inter");

  const linkTags: string[] = [];
  const seenUrls = new Set<string>();
  const addCssLink = (url: string) => {
    if (seenUrls.has(url)) return;
    seenUrls.add(url);
    linkTags.push(`<link rel="stylesheet" href="${escapeHtml(url)}" />`);
  };

  for (const rawUrl of input.extractedFontCssUrls ?? []) {
    if (ALLOWLISTED_FONT_CSS_HOSTS_RE.test(rawUrl)) {
      addCssLink(rawUrl);
    }
  }

  const addFontProviderLinks = (fontName: string) => {
    const lower = fontName.toLowerCase();
    if (SYSTEM_SKIP_FONTS.has(lower)) return;

    const fontshareSlug = FONTSHARE_SLUGS.get(lower);
    if (fontshareSlug) {
      addCssLink(
        `https://api.fontshare.com/v2/css?f[]=${encodeURIComponent(
          fontshareSlug
        )}@400,500,600,700&display=swap`
      );
      return;
    }

    const encodedPlus = encodeURIComponent(fontName).replace(/%20/g, "+");
    if (lower === "instrument serif" || lower === "dm serif display") {
      addCssLink(
        `https://fonts.googleapis.com/css2?family=${encodedPlus}:ital@0;1&display=swap`
      );
      return;
    }
    if (SINGLE_WEIGHT_DISPLAY_FONTS.has(lower)) {
      addCssLink(
        `https://fonts.googleapis.com/css2?family=${encodedPlus}&display=swap`
      );
      return;
    }

    // Bare weight-400 URL is always HTTP 200 on Google Fonts; separate multi-weight link enables 500/600/700 where supported
    addCssLink(
      `https://fonts.googleapis.com/css2?family=${encodedPlus}&display=swap`
    );
    addCssLink(
      `https://fonts.googleapis.com/css2?family=${encodedPlus}:wght@400;500;600;700&display=swap`
    );
  };

  addFontProviderLinks(displayName);
  addFontProviderLinks(bodyName);

  const safeFaceCss = sanitizeFontFaceCss(input.extractedFontFaceCss);
  const displayFallback = SERIF_HINT_RE.test(displayName)
    ? "'Instrument Serif', Georgia, serif"
    : "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
  const bodyFallback = SERIF_HINT_RE.test(bodyName)
    ? "'Instrument Serif', Georgia, serif"
    : "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

  const displayStack = `'${displayName}', ${displayFallback}`;
  const bodyStack = `'${bodyName}', ${bodyFallback}`;

  const headParts = [
    `<link rel="preconnect" href="https://fonts.googleapis.com" />`,
    `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />`,
    ...linkTags,
    ...(safeFaceCss ? [`<style>\n${safeFaceCss}\n</style>`] : []),
  ];

  return {
    headHtml: headParts.join("\n  "),
    displayStack,
    bodyStack,
  };
}

export function sanitizeAndWrapBespokeVisualHtml(input: {
  styleCss: string;
  slidesHtml: string;
  expectedSlideCount: number;
  requirePlate0: boolean;
  plateDataUrlsBySlide?: Record<number, string>;
  brandBlendUsed: boolean;
  brandLogoDataUrl?: string | null;
  brandName?: string;
  expectedPrimaryHeadline?: string;
  palette: {
    primaryHex: string;
    secondaryHex: string;
    paperHex: string;
    inkHex: string;
  };
  fonts: {
    displayFont: string;
    bodyFont: string;
    extractedFontCssUrls?: string[];
    extractedFontFaceCss?: string;
  };
}): { ok: true; html: string } | { ok: false; reason: string } {
  const forbiddenTagRe =
    /<\/?(?:script|iframe|object|embed|link|meta|base|form|input|button|textarea|select|foreignObject|audio|video|canvas)\b[^>]*>/gi;

  let cleanCss = input.styleCss
    .replace(/<\/?style[^>]*>/gi, "")
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/vbscript\s*:/gi, "")
    .replace(/url\(\s*(['"]?)(?:https?:|data:)[^)]*\1\s*\)/gi, "none");

  if (input.brandBlendUsed) {
    cleanCss = cleanCss.replace(/@font-face\s*\{[^}]*\}/gi, "");
  }

  let cleanHtml = input.slidesHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(forbiddenTagRe, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:javascript|vbscript)\s*:/gi, "")
    .replace(/\bstyle\s*=\s*"([^"]*)"/gi, (_m, st: string) => {
      const cleanedInline = st
        .replace(/expression\s*\([^)]*\)/gi, "")
        .replace(/url\(\s*(['"]?)(?:https?:|data:)[^)]*\1\s*\)/gi, "none");
      return `style="${cleanedInline}"`;
    })
    .replace(
      /\b(src|href|xlink:href)\s*=\s*(["'])(.*?)\2/gi,
      (full, attr: string, quote: string, val: string) => {
        const trimmed = val.trim();
        if (trimmed === "{{BRAND_LOGO}}" || /^\{\{PLATE_\d+\}\}$/.test(trimmed)) {
          return `${attr}=${quote}${trimmed}${quote}`;
        }
        if (/^(?:https?:|data:|\/\/)/i.test(trimmed)) {
          return `${attr}=${quote}${quote}`;
        }
        return full;
      }
    );

  const sectionCount = (cleanHtml.match(/<section\b/gi) ?? []).length;
  if (sectionCount < input.expectedSlideCount || sectionCount === 0) {
    return {
      ok: false,
      reason: `expected_${input.expectedSlideCount}_slides_got_${sectionCount}`,
    };
  }

  if (input.requirePlate0 && !cleanHtml.includes("{{PLATE_0}}")) {
    return { ok: false, reason: "missing_plate_token" };
  }

  if (input.expectedPrimaryHeadline) {
    const visibleText = cleanHtml
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .toLowerCase();
    const significantWords = input.expectedPrimaryHeadline
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    if (significantWords.length >= 2) {
      const matchedCount = significantWords.filter((w) =>
        visibleText.includes(w)
      ).length;
      if (matchedCount < 2) {
        return { ok: false, reason: "missing_headline_copy" };
      }
    }
  }

  if (
    input.brandBlendUsed &&
    input.brandLogoDataUrl &&
    !cleanHtml.includes("{{BRAND_LOGO}}")
  ) {
    const firstCloseIdx = cleanHtml.indexOf("</section>");
    if (firstCloseIdx !== -1) {
      const fallbackBadge = `<div style="position:absolute;top:40px;right:48px;z-index:20;height:48px;min-width:48px;max-width:168px;padding:6px 12px;border-radius:12px;background:rgba(255,255,255,0.94);box-shadow:0 4px 16px rgba(0,0,0,0.14);display:flex;align-items:center;justify-content:center;"><img src="{{BRAND_LOGO}}" alt="${escapeHtml(
        input.brandName || "Brand"
      )}" style="height:100%;width:auto;max-width:144px;object-fit:contain;" /></div>`;
      cleanHtml = `${cleanHtml.slice(0, firstCloseIdx)}${fallbackBadge}${cleanHtml.slice(
        firstCloseIdx
      )}`;
    }
  }

  if (!input.brandBlendUsed) {
    cleanHtml = cleanHtml.replace(/\{\{BRAND_LOGO\}\}/g, "");
  } else if (input.brandLogoDataUrl) {
    cleanHtml = cleanHtml.replace(/\{\{BRAND_LOGO\}\}/g, input.brandLogoDataUrl);
  }

  for (let i = 0; i < 10; i += 1) {
    const token = `{{PLATE_${i}}}`;
    const replacement = input.plateDataUrlsBySlide?.[i] ?? "";
    cleanHtml = cleanHtml.split(token).join(replacement);
  }

  const fontBundle = buildFontHeadHtml({
    displayFont: input.fonts.displayFont,
    bodyFont: input.fonts.bodyFont,
    extractedFontCssUrls: input.fonts.extractedFontCssUrls,
    extractedFontFaceCss: input.fonts.extractedFontFaceCss,
  });

  const safePrimary = /^#[0-9A-Fa-f]{6}$/.test(input.palette.primaryHex)
    ? input.palette.primaryHex.toUpperCase()
    : "#134E8E";
  const safeSecondary = /^#[0-9A-Fa-f]{6}$/.test(input.palette.secondaryHex)
    ? input.palette.secondaryHex.toUpperCase()
    : safePrimary;
  const safePaper = /^#[0-9A-Fa-f]{6}$/.test(input.palette.paperHex)
    ? input.palette.paperHex.toUpperCase()
    : "#F7F6F2";
  const safeInk = /^#[0-9A-Fa-f]{6}$/.test(input.palette.inkHex)
    ? input.palette.inkHex.toUpperCase()
    : "#121210";

  const brandFontEnforcementCss = input.brandBlendUsed
    ? `
    html, body, .slide { font-family: ${fontBundle.bodyStack}; }
    h1, h2 { font-family: ${fontBundle.displayStack}; }`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  ${fontBundle.headHtml}
  <style>
    @page { size: 1080px 1350px; margin: 0; }
    :root {
      --brand-primary: ${safePrimary};
      --brand-secondary: ${safeSecondary};
      --brand-paper: ${safePaper};
      --brand-ink: ${safeInk};
      --font-display: ${fontBundle.displayStack};
      --font-body: ${fontBundle.bodyStack};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { margin: 0; padding: 0; background: var(--brand-paper); color: var(--brand-ink); font-family: var(--font-body); }
    .slide { position: relative !important; width: 1080px !important; height: 1350px !important; overflow: hidden !important; page-break-after: always; -webkit-font-smoothing: antialiased; }
    ${cleanCss}
    ${brandFontEnforcementCss}
  </style>
</head>
<body>${cleanHtml}</body>
</html>`;

  return { ok: true, html };
}

function renderCornerPositionCss(corner: LogoCorner): string {
  switch (corner) {
    case "top_left":
      return "top:48px;left:56px;";
    case "top_right":
      return "top:48px;right:56px;";
    case "bottom_left":
      return "bottom:48px;left:56px;";
    case "bottom_right":
      return "bottom:48px;right:56px;";
  }
}

function buildPlateScrimGradientCss(
  originY: number,
  textInkHex: string
): string {
  const isLightInk = textInkHex.toUpperCase() === "#FAF7F2";
  const cStrong = isLightInk
    ? "rgba(10,10,10,0.88)"
    : "rgba(247,246,242,0.96)";
  const cMid = isLightInk
    ? "rgba(10,10,10,0.62)"
    : "rgba(247,246,242,0.80)";
  const cSoft = isLightInk
    ? "rgba(10,10,10,0.18)"
    : "rgba(247,246,242,0.28)";
  const cZero = isLightInk
    ? "rgba(10,10,10,0)"
    : "rgba(247,246,242,0)";

  if (originY < 0.35) {
    return `linear-gradient(180deg, ${cStrong} 0%, ${cMid} 36%, ${cSoft} 64%, ${cZero} 80%, ${cMid} 100%)`;
  }
  if (originY >= 0.45) {
    return `linear-gradient(0deg, ${cStrong} 0%, ${cMid} 38%, ${cSoft} 66%, ${cZero} 82%, ${cMid} 100%)`;
  }
  return `linear-gradient(180deg, ${cSoft} 0%, ${cStrong} 46%, ${cMid} 68%, ${cZero} 86%, ${cMid} 100%)`;
}

export function compileVisualSpecToHtml(
  spec: VisualSpec,
  assets: CompileVisualHtmlAssets = {}
): string {
  const totalSlides = spec.slides.length;
  const brandNameClean =
    spec.brandBlendUsed && assets.brandName?.trim()
      ? assets.brandName.trim()
      : "";

  const slidesHtml = spec.slides
    .map((slide, idx) => {
      const boxWidthPx = Math.round(slide.solvedBox.width * 1080);
      const fontSizePx = computeElasticHeadlineFontSizePx(
        boxWidthPx,
        slide.headline.length
      );
      const leftPct = (slide.solvedBox.origin_x * 100).toFixed(2);
      const topPct = (slide.solvedBox.origin_y * 100).toFixed(2);
      const widthPct = (slide.solvedBox.width * 100).toFixed(2);
      const plateUrl = assets.plateDataUrlsBySlide?.[slide.slideIndex];
      const eyebrow = cleanInternalEyebrow(slide.eyebrow);
      const pageBadge =
        totalSlides > 1
          ? `<div class="page-pill">${String(idx + 1).padStart(2, "0")} / ${String(
              totalSlides
            ).padStart(2, "0")}</div>`
          : "";

      const markBg =
        slide.textInkHex.toUpperCase() === "#FAF7F2"
          ? "rgba(18,18,16,0.45)"
          : "rgba(247,246,242,0.82)";

      const markHtml =
        spec.brandBlendUsed && assets.brandLogoDataUrl
          ? `<div class="brand-mark" style="${renderCornerPositionCss(
              slide.logoCorner
            )}"><img src="${assets.brandLogoDataUrl}" alt="${escapeHtml(
              brandNameClean || "Brand"
            )}" /></div>`
          : brandNameClean
            ? `<div class="monogram-mark" style="${renderCornerPositionCss(
                slide.logoCorner
              )}color:${slide.textInkHex};border-color:${slide.textInkHex}44;background:${markBg};backdrop-filter:blur(6px);">${escapeHtml(
                brandNameClean.charAt(0).toUpperCase()
              )}</div>`
            : "";

      if (slide.layoutMode === "bottom_paper_band") {
        const bandTextInk = spec.palette.inkHex || "#121210";
        const bandIsDark = computeHexLuminance(spec.palette.paperHex) < 125;
        const bandMarkInline =
          spec.brandBlendUsed && assets.brandLogoDataUrl
            ? `<div class="band-brand-mark"><img src="${assets.brandLogoDataUrl}" alt="${escapeHtml(
                brandNameClean || "Brand"
              )}" /></div>`
            : brandNameClean
              ? `<div class="band-monogram-mark" style="color:${bandTextInk};border-color:${bandTextInk}38;background:${bandIsDark ? "rgba(255,255,255,0.08)" : "#FFFFFF"};">${escapeHtml(
                  brandNameClean.charAt(0).toUpperCase()
                )}</div>`
              : "";
        const footerLabel = brandNameClean;
        const hasBandFooter = Boolean(footerLabel || bandMarkInline);
        return `<section class="slide" style="background:${spec.palette.paperHex};color:${bandTextInk};">
          <div class="top-plate" style="background:linear-gradient(145deg, ${spec.palette.accentHex} 0%, #0E1726 100%);">
            ${
              plateUrl
                ? `<img src="${plateUrl}" alt="" class="plate-img" /><div class="top-plate-fade"></div>`
                : `<div class="editorial-grain"></div>`
            }
          </div>
          <div class="bottom-band" style="background:${spec.palette.paperHex};border-top-color:${bandTextInk}1A;${hasBandFooter ? "" : "justify-content:center;"}">
            <div class="band-copy">
              <div class="band-meta">
                <span class="accent-bar" style="background:${spec.palette.accentHex};"></span>
                ${eyebrow ? `<div class="eyebrow band-eyebrow">${escapeHtml(eyebrow)}</div>` : ""}
              </div>
              <h1 style="font-size:${Math.min(54, Math.max(38, fontSizePx))}px;line-height:1.07;text-wrap:balance;color:${bandTextInk};">${escapeHtml(
                slide.headline
              )}</h1>
              ${
                slide.supportingText
                  ? `<p class="band-sub" style="color:${bandTextInk};opacity:0.8;">${escapeHtml(slide.supportingText)}</p>`
                  : ""
              }
            </div>
            ${
              hasBandFooter
                ? `<div class="band-footer" style="border-top-color:${bandTextInk}1A;">
              <span class="band-author-inline" style="color:${bandTextInk};opacity:0.74;">${escapeHtml(footerLabel)}</span>
              ${bandMarkInline}
            </div>`
                : ""
            }
          </div>
          ${pageBadge}
        </section>`;
      }

      if (slide.layoutMode === "svg_data") {
        return `<section class="slide" style="background:${spec.palette.paperHex};color:${spec.palette.inkHex};">
          <div class="hairline-frame" style="border-color:${spec.palette.inkHex}1A;"></div>
          <div class="copy-box" style="left:7%;top:12%;width:86%;">
            <div class="accent-rule" style="background:${spec.palette.accentHex};"></div>
            ${eyebrow ? `<div class="eyebrow">${escapeHtml(eyebrow)}</div>` : ""}
            <h1 style="font-size:${Math.min(64, fontSizePx)}px;text-wrap:balance;">${escapeHtml(
              slide.headline
            )}</h1>
            <svg viewBox="0 0 880 400" width="880" height="400" style="margin-top:44px;">
              <line x1="0" y1="20" x2="820" y2="20" stroke="${spec.palette.inkHex}" stroke-opacity="0.08" stroke-width="1" />
              <line x1="0" y1="260" x2="820" y2="260" stroke="${spec.palette.inkHex}" stroke-opacity="0.08" stroke-width="1" />
              <text x="0" y="54" font-family="${escapeHtml(spec.fonts.bodyFont)}, Inter, sans-serif" font-size="17" font-weight="600" letter-spacing="1.8" fill="${spec.palette.inkHex}" fill-opacity="0.58">BEFORE</text>
              <rect x="0" y="72" width="820" height="62" rx="12" fill="${spec.palette.inkHex}" fill-opacity="0.08" />
              <rect x="0" y="72" width="760" height="62" rx="12" fill="${spec.palette.inkHex}" fill-opacity="0.24" />
              <text x="24" y="110" font-family="${escapeHtml(spec.fonts.bodyFont)}, Inter, sans-serif" font-size="22" font-weight="500" fill="${spec.palette.inkHex}">Old Complex Approach</text>
              <text x="0" y="180" font-family="${escapeHtml(spec.fonts.bodyFont)}, Inter, sans-serif" font-size="17" font-weight="700" letter-spacing="1.8" fill="${spec.palette.accentHex}">AFTER</text>
              <rect x="0" y="198" width="820" height="62" rx="12" fill="${spec.palette.inkHex}" fill-opacity="0.06" />
              <rect x="0" y="198" width="460" height="62" rx="12" fill="${spec.palette.accentHex}" />
              <text x="24" y="236" font-family="${escapeHtml(spec.fonts.bodyFont)}, Inter, sans-serif" font-size="22" font-weight="600" fill="#FAF7F2">${escapeHtml(
                (slide.supportingText ?? "Clear Signal · Focused Result").slice(0, 38)
              )}</text>
            </svg>
          </div>
          ${
            brandNameClean
              ? `<div class="author-sig" style="color:${spec.palette.inkHex};">${escapeHtml(
                  brandNameClean
                )}</div>`
              : ""
          }
          ${markHtml}
          ${pageBadge}
        </section>`;
      }

      const isBrandCover = slide.kind === "cover" && spec.brandBlendUsed;
      const isDarkSlide =
        slide.textInkHex.toUpperCase() === "#FAF7F2" || isBrandCover;
      const bgStyle = isBrandCover
        ? `background:linear-gradient(155deg, ${spec.palette.accentHex} 0%, #0D1624 100%);`
        : plateUrl
          ? `background:#0E1116;`
          : `background:${spec.palette.paperHex};background-image:radial-gradient(rgba(18,18,16,0.06) 1px, transparent 1px);background-size:22px 22px;`;
      const scrimCss = plateUrl
        ? buildPlateScrimGradientCss(slide.solvedBox.origin_y, slide.textInkHex)
        : "";
      const needsFrostedPanel =
        Boolean(plateUrl) && slide.solvedBox.width < 0.64;
      const frostedPanelCss = needsFrostedPanel
        ? `background:${
            isDarkSlide ? "rgba(14,14,13,0.82)" : "rgba(247,246,242,0.92)"
          };backdrop-filter:blur(10px);border-radius:16px;padding:30px 34px;box-shadow:0 12px 32px rgba(0,0,0,0.16);`
        : "";
      const textShadowCss =
        plateUrl && isDarkSlide && !needsFrostedPanel
          ? "text-shadow:0 2px 20px rgba(0,0,0,0.42);"
          : "";

      return `<section class="slide" style="${bgStyle}color:${slide.textInkHex};">
        ${
          plateUrl
            ? `<img src="${plateUrl}" alt="" class="plate-full" /><div class="plate-scrim" style="background:${scrimCss};"></div>`
            : `<div class="hairline-frame" style="border-color:${slide.textInkHex}22;"></div>`
        }
        <div class="copy-box" style="left:${leftPct}%;top:${topPct}%;width:${widthPct}%;${frostedPanelCss}${textShadowCss}">
          <div class="accent-rule" style="background:${
            isBrandCover ? "#FAF7F2" : spec.palette.accentHex
          };opacity:${isBrandCover ? "0.7" : "0.95"};"></div>
          ${eyebrow ? `<div class="eyebrow">${escapeHtml(eyebrow)}</div>` : ""}
          <h1 style="font-size:${fontSizePx}px;text-wrap:balance;">${escapeHtml(
            slide.headline
          )}</h1>
          ${
            slide.supportingText
              ? `<p>${escapeHtml(slide.supportingText)}</p>`
              : ""
          }
        </div>
        ${
          brandNameClean
            ? `<div class="author-sig" style="color:${slide.textInkHex};${textShadowCss}">${escapeHtml(
                brandNameClean
              )}</div>`
            : ""
        }
        ${markHtml}
        ${pageBadge}
      </section>`;
    })
    .join("\n");

  const fontBundle = buildFontHeadHtml({
    displayFont: spec.fonts.displayFont,
    bodyFont: spec.fonts.bodyFont,
    extractedFontCssUrls: assets.extractedFontCssUrls,
    extractedFontFaceCss: assets.extractedFontFaceCss,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  ${fontBundle.headHtml}
  <style>
    @page { size: 1080px 1350px; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .slide { position: relative; width: 1080px; height: 1350px; page-break-after: always; overflow: hidden; font-family: ${fontBundle.bodyStack}; -webkit-font-smoothing: antialiased; }
    .plate-full { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .plate-scrim { position: absolute; inset: 0; pointer-events: none; z-index: 1; }
    .top-plate { position: absolute; top: 0; left: 0; right: 0; height: 69%; overflow: hidden; }
    .top-plate-fade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0) 76%, rgba(18,18,16,0.16) 100%); pointer-events: none; }
    .plate-img { width: 100%; height: 100%; object-fit: cover; }
    .editorial-grain { position: absolute; inset: 0; background-image: radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px); background-size: 20px 20px; }
    .bottom-band { position: absolute; bottom: 0; left: 0; right: 0; height: 31%; padding: 36px 68px 32px; border-top: 1px solid rgba(18,18,16,0.10); display: flex; flex-direction: column; justify-content: space-between; z-index: 2; }
    .band-copy { width: 100%; }
    .band-meta { display: flex; align-items: center; gap: 14px; margin-bottom: 10px; }
    .accent-bar { display: inline-block; width: 36px; height: 3px; border-radius: 99px; }
    .accent-rule { width: 42px; height: 3px; border-radius: 99px; margin-bottom: 18px; }
    .band-eyebrow { margin-bottom: 0; }
    .band-sub { margin-top: 10px; font-size: 22px; line-height: 1.38; color: #3A3935; opacity: 1; }
    .band-footer { border-top: 1px solid rgba(18,18,16,0.10); padding-top: 16px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    .band-author-inline { font-size: 17px; font-weight: 500; color: #4A4945; letter-spacing: 0.01em; }
    .band-monogram-mark { width: 44px; height: 44px; border-radius: 999px; border: 1.5px solid; display: flex; align-items: center; justify-content: center; font-family: ${fontBundle.displayStack}; font-size: 19px; font-weight: 600; flex-shrink: 0; }
    .band-brand-mark { width: 44px; height: 44px; border-radius: 12px; background: #FFFFFF; padding: 6px; box-shadow: 0 2px 10px rgba(0,0,0,0.08); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .band-brand-mark img { width: 100%; height: 100%; object-fit: contain; }
    .hairline-frame { position: absolute; inset: 40px; border: 1px solid; border-radius: 20px; pointer-events: none; z-index: 1; }
    .copy-box { position: absolute; z-index: 2; }
    .eyebrow { font-size: 15px; text-transform: uppercase; letter-spacing: 0.16em; opacity: 0.78; margin-bottom: 14px; font-weight: 600; }
    h1 { font-family: ${fontBundle.displayStack}; line-height: 1.06; letter-spacing: -0.02em; font-weight: 500; }
    p { margin-top: 18px; font-size: 26px; line-height: 1.42; opacity: 0.88; }
    .author-sig { position: absolute; left: 68px; bottom: 50px; font-size: 20px; font-weight: 500; opacity: 0.82; z-index: 2; }
    .page-pill { position: absolute; top: 48px; right: 56px; font-family: ${fontBundle.bodyStack}; font-size: 17px; font-weight: 600; padding: 6px 14px; border-radius: 999px; background: rgba(18,18,16,0.08); backdrop-filter: blur(6px); z-index: 3; }
    .monogram-mark { position: absolute; width: 54px; height: 54px; border-radius: 999px; border: 1.5px solid; display: flex; align-items: center; justify-content: center; font-family: ${fontBundle.displayStack}; font-size: 22px; font-weight: 600; z-index: 3; }
    .brand-mark { position: absolute; width: 56px; height: 56px; border-radius: 14px; background: #FFFFFF; padding: 8px; box-shadow: 0 4px 16px rgba(0,0,0,0.12); display: flex; align-items: center; justify-content: center; z-index: 3; }
    .brand-mark img { width: 100%; height: 100%; object-fit: contain; }
  </style>
</head>
<body>${slidesHtml}</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export * from "./golden-fixtures";
