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
): "monogram" | "dark_svg" | "light_svg" {
  if (!brandBlendUsed) return "monogram";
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
  logoVariant: "monogram" | "dark_svg" | "light_svg";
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

function trimWordsAndChars(
  text: string,
  maxWords: number,
  maxChars: number
): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let sliced = words.slice(0, maxWords).join(" ");
  if (sliced.length > maxChars) {
    sliced = sliced.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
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
    if (slide.kind === "single") {
      result.push({
        ...slide,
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
        headline: trimWordsAndChars(slide.headline, 10, 64),
        supportingText: slide.supportingText
          ? trimWordsAndChars(slide.supportingText, 10, 84)
          : undefined,
      });
      continue;
    }

    // Body slide: max 6-word headline, max 55-word supporting body (split overflow across an extra slide!)
    const trimmedHeadline = trimWordsAndChars(slide.headline, 7, 54);
    const bodyWords = (slide.supportingText ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (bodyWords.length <= 55 || result.length >= 8) {
      result.push({
        ...slide,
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
        headline: trimmedHeadline,
        supportingText: firstHalf,
      });
      result.push({
        ...slide,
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

export function compileVisualSpecToHtml(
  spec: VisualSpec,
  assets: CompileVisualHtmlAssets = {}
): string {
  const totalSlides = spec.slides.length;
  const monogram = spec.authorSignature
    .split(/\s+/)
    .map((p) => p.charAt(0).toUpperCase())
    .join("")
    .slice(0, 2) || "AM";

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
      const pageBadge =
        totalSlides > 1
          ? `<div class="page-pill">${String(idx + 1).padStart(2, "0")} / ${String(
              totalSlides
            ).padStart(2, "0")}</div>`
          : "";

      const markHtml =
        spec.brandBlendUsed && assets.brandLogoDataUrl
          ? `<div class="brand-mark" style="${renderCornerPositionCss(
              slide.logoCorner
            )}"><img src="${assets.brandLogoDataUrl}" alt="Brand" /></div>`
          : `<div class="monogram-mark" style="${renderCornerPositionCss(
              slide.logoCorner
            )}color:${slide.textInkHex};border-color:${slide.textInkHex}33;">${escapeHtml(
              spec.brandBlendUsed && assets.brandName
                ? assets.brandName.charAt(0).toUpperCase()
                : monogram
            )}</div>`;

      if (slide.layoutMode === "bottom_paper_band") {
        return `<section class="slide" style="background:${spec.palette.paperHex};color:#121210;">
          <div class="top-plate" style="background:${spec.palette.accentHex};">
            ${
              plateUrl
                ? `<img src="${plateUrl}" alt="" class="plate-img" />`
                : `<div class="editorial-grain"></div>`
            }
          </div>
          <div class="bottom-band" style="background:${spec.palette.paperHex};">
            <div class="band-copy">
              ${slide.eyebrow ? `<div class="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
              <h1 style="font-size:${Math.min(54, fontSizePx)}px;text-wrap:balance;">${escapeHtml(
                slide.headline
              )}</h1>
              ${
                slide.supportingText
                  ? `<p>${escapeHtml(slide.supportingText)}</p>`
                  : ""
              }
            </div>
          </div>
          ${markHtml}
          ${pageBadge}
        </section>`;
      }

      if (slide.layoutMode === "svg_data") {
        return `<section class="slide" style="background:${spec.palette.paperHex};color:${spec.palette.inkHex};">
          <div class="copy-box" style="left:7%;top:10%;width:86%;">
            ${slide.eyebrow ? `<div class="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
            <h1 style="font-size:${Math.min(64, fontSizePx)}px;text-wrap:balance;">${escapeHtml(
              slide.headline
            )}</h1>
            <svg viewBox="0 0 880 420" width="880" height="420" style="margin-top:48px;">
              <rect x="0" y="36" width="820" height="64" rx="12" fill="${spec.palette.inkHex}" fill-opacity="0.1" />
              <rect x="0" y="36" width="760" height="64" rx="12" fill="${spec.palette.inkHex}" fill-opacity="0.24" />
              <text x="24" y="76" font-family="Inter, sans-serif" font-size="22" fill="${spec.palette.inkHex}">BEFORE · Default Habit</text>
              <rect x="0" y="148" width="820" height="64" rx="12" fill="${spec.palette.inkHex}" fill-opacity="0.08" />
              <rect x="0" y="148" width="260" height="64" rx="12" fill="${spec.palette.accentHex}" />
              <text x="24" y="188" font-family="Inter, sans-serif" font-size="22" font-weight="600" fill="#FAF7F2">AFTER · ${escapeHtml(
                (slide.supportingText ?? "Measured Operator Fix").slice(0, 38)
              )}</text>
            </svg>
            ${
              slide.supportingText
                ? `<p style="margin-top:24px;">${escapeHtml(slide.supportingText)}</p>`
                : ""
            }
          </div>
          <div class="author-sig" style="color:${spec.palette.inkHex};">${escapeHtml(
            spec.authorSignature
          )}</div>
          ${markHtml}
          ${pageBadge}
        </section>`;
      }

      const bgColor =
        slide.kind === "cover" && spec.brandBlendUsed
          ? spec.palette.accentHex
          : spec.palette.paperHex;

      return `<section class="slide" style="background:${bgColor};color:${slide.textInkHex};">
        ${
          plateUrl
            ? `<img src="${plateUrl}" alt="" class="plate-full" />`
            : `<div class="hairline-frame" style="border-color:${slide.textInkHex}1F;"></div>`
        }
        <div class="copy-box" style="left:${leftPct}%;top:${topPct}%;width:${widthPct}%;">
          ${slide.eyebrow ? `<div class="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
          <h1 style="font-size:${fontSizePx}px;text-wrap:balance;">${escapeHtml(
            slide.headline
          )}</h1>
          ${
            slide.supportingText
              ? `<p>${escapeHtml(slide.supportingText)}</p>`
              : ""
          }
        </div>
        <div class="author-sig" style="color:${slide.textInkHex};">${escapeHtml(
          spec.authorSignature
        )}</div>
        ${markHtml}
        ${pageBadge}
      </section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: 1080px 1350px; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .slide { position: relative; width: 1080px; height: 1350px; page-break-after: always; overflow: hidden; font-family: '${spec.fonts.bodyFont}', -apple-system, sans-serif; }
    .plate-full { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .top-plate { position: absolute; top: 0; left: 0; right: 0; height: 78%; overflow: hidden; }
    .plate-img { width: 100%; height: 100%; object-fit: cover; }
    .bottom-band { position: absolute; bottom: 0; left: 0; right: 0; height: 22%; padding: 40px 68px; display: flex; align-items: center; }
    .band-copy { max-width: 820px; }
    .hairline-frame { position: absolute; inset: 40px; border: 1px solid; border-radius: 20px; pointer-events: none; }
    .copy-box { position: absolute; z-index: 2; }
    .eyebrow { font-size: 16px; text-transform: uppercase; letter-spacing: 0.14em; opacity: 0.72; margin-bottom: 16px; font-weight: 600; }
    h1 { font-family: '${spec.fonts.displayFont}', Georgia, serif; line-height: 1.08; letter-spacing: -0.02em; font-weight: 500; }
    p { margin-top: 20px; font-size: 27px; line-height: 1.45; opacity: 0.86; }
    .author-sig { position: absolute; left: 68px; bottom: 50px; font-size: 20px; opacity: 0.72; z-index: 2; }
    .page-pill { position: absolute; top: 48px; right: 56px; font-family: monospace; font-size: 18px; padding: 6px 14px; border-radius: 999px; background: rgba(18,18,16,0.08); z-index: 3; }
    .monogram-mark { position: absolute; width: 54px; height: 54px; border-radius: 999px; border: 1.5px solid; display: flex; align-items: center; justify-content: center; font-family: '${spec.fonts.displayFont}', Georgia, serif; font-size: 22px; font-weight: 600; z-index: 3; }
    .brand-mark { position: absolute; width: 56px; height: 56px; border-radius: 14px; background: #FFFFFF; padding: 8px; display: flex; align-items: center; justify-content: center; z-index: 3; }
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
