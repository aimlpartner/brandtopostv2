import { z } from "zod";
import { HexColorSchema } from "./common";

export const SubjectBoxSchema = z.object({
  x_min: z.number().min(0).max(1),
  y_min: z.number().min(0).max(1),
  x_max: z.number().min(0).max(1),
  y_max: z.number().min(0).max(1),
});
export type SubjectBox = z.infer<typeof SubjectBoxSchema>;

export const FreeSpaceBoxSchema = z.object({
  origin_x: z.number().min(0).max(1),
  origin_y: z.number().min(0).max(1),
  width: z.number().min(0.05).max(1),
  height: z.number().min(0.05).max(1),
});
export type FreeSpaceBox = z.infer<typeof FreeSpaceBoxSchema>;

export const LogoCornerSchema = z.enum([
  "top_left",
  "top_right",
  "bottom_left",
  "bottom_right",
]);
export type LogoCorner = z.infer<typeof LogoCornerSchema>;

export const PlateSaliencyDtoSchema = z.object({
  subject_box: SubjectBoxSchema.nullable(),
  free_space_box: FreeSpaceBoxSchema,
  leading_line_y: z.number().min(0).max(1).nullable(),
  best_logo_corner: LogoCornerSchema,
  plate_crowded: z.boolean(),
  free_space_luminance: z.number().min(0).max(255).optional(),
});
export type PlateSaliencyDto = z.infer<typeof PlateSaliencyDtoSchema>;

export const VisualQcFixActionSchema = z.enum([
  "none",
  "move_to_bottom_band",
  "tighten_copy",
  "flip_contrast",
  "regenerate_plate",
]);
export type VisualQcFixAction = z.infer<typeof VisualQcFixActionSchema>;

export const VisualQcDtoSchema = z.object({
  face_or_subject_overlap: z.boolean(),
  logo_collision: z.boolean(),
  text_clipped_or_overflowing: z.boolean(),
  mobile_readability_pass: z.boolean(),
  whitespace_cleanliness_score: z.number().int().min(1).max(10),
  fix_action: VisualQcFixActionSchema,
  critique: z.string().max(360).optional(),
});
export type VisualQcDto = z.infer<typeof VisualQcDtoSchema>;

export const VisualFamilySchema = z.enum([
  "editorial_still_life",
  "ink_sketch",
  "matte_text_plate",
  "vector_svg_data",
]);
export type VisualFamily = z.infer<typeof VisualFamilySchema>;

export const VisualSlideKindSchema = z.enum([
  "single",
  "cover",
  "body",
  "closer",
]);
export type VisualSlideKind = z.infer<typeof VisualSlideKindSchema>;

export const VisualSlideSpecSchema = z.object({
  slideIndex: z.number().int().nonnegative(),
  kind: VisualSlideKindSchema,
  eyebrow: z.string().max(40).optional(),
  headline: z.string().min(2).max(90),
  supportingText: z.string().max(420).optional(),
  layoutMode: z.enum([
    "continuous_overlay",
    "bottom_paper_band",
    "matte_editorial",
    "svg_data",
  ]),
  cleanPlateR2Key: z.string().optional(),
  cleanPlatePrompt: z.string().max(600).optional(),
  solvedBox: FreeSpaceBoxSchema,
  measuredLuminance: z.number().min(0).max(255).default(245),
  textInkHex: HexColorSchema,
  logoCorner: LogoCornerSchema,
  logoVariant: z.enum(["none", "monogram", "dark_svg", "light_svg"]).default("none"),
});
export type VisualSlideSpec = z.infer<typeof VisualSlideSpecSchema>;

export const VisualSpecSchema = z.object({
  version: z.literal(1).default(1),
  aspectRatio: z.enum(["4:5", "1:1"]).default("4:5"),
  visualFamily: VisualFamilySchema,
  brandBlendUsed: z.boolean().default(false),
  palette: z.object({
    paperHex: HexColorSchema,
    inkHex: HexColorSchema,
    accentHex: HexColorSchema,
    secondaryHex: HexColorSchema.optional(),
  }),
  fonts: z.object({
    displayFont: z.string().min(1).default("Instrument Serif"),
    bodyFont: z.string().min(1).default("Inter"),
  }),
  authorSignature: z.string().max(80).default(""),
  artMedium: z.string().max(120).optional(),
  compositionSummary: z.string().max(280).optional(),
  needsAiPlate: z.boolean().optional(),
  bespokeHtmlComposed: z.boolean().optional(),
  brandAssetUsed: z.boolean().optional(),
  brandAssetId: z.string().max(120).optional(),
  brandAssetLabel: z.string().max(160).optional(),
  slides: z.array(VisualSlideSpecSchema).min(1).max(10),
});
export type VisualSpec = z.infer<typeof VisualSpecSchema>;

export const BespokeCompositionDtoSchema = z.object({
  styleCss: z.string().min(10).max(28000),
  slidesHtml: z.string().min(20).max(48000),
  compositionSummary: z.string().min(4).max(280),
});
export type BespokeCompositionDto = z.infer<typeof BespokeCompositionDtoSchema>;

export const BrandAssetModeSchema = z.enum(["none", "auto", "selected"]);
export type BrandAssetMode = z.infer<typeof BrandAssetModeSchema>;

export const LogoCandidateSchema = z.object({
  url: z.string().url(),
  format: z.enum(["svg", "png", "webp", "unknown"]),
  altText: z.string().optional(),
});
export type LogoCandidate = z.infer<typeof LogoCandidateSchema>;

export const SiteMediaCandidateSchema = z.object({
  url: z.string().url(),
  altText: z.string().max(240).optional(),
  kind: z
    .enum(["photo", "og_image", "video_poster", "background"])
    .default("photo"),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  sourcePageUrl: z.string().url().optional(),
});
export type SiteMediaCandidate = z.infer<typeof SiteMediaCandidateSchema>;

export const DomAssetsDtoSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  detectedFonts: z.array(z.string()),
  detectedHexColors: z.array(HexColorSchema),
  logoCandidates: z.array(LogoCandidateSchema),
  mediaCandidates: z.array(SiteMediaCandidateSchema).optional(),
  displayFontCandidates: z.array(z.string()).optional(),
  bodyFontCandidates: z.array(z.string()).optional(),
  fontStylesheetUrls: z.array(z.string()).optional(),
  fontFaceCss: z.string().optional(),
  cssColorTokens: z
    .array(
      z.object({
        role: z.string(),
        hex: HexColorSchema,
        source: z.string(),
      })
    )
    .optional(),
  screenshotPalette: z
    .array(
      z.object({
        hex: HexColorSchema,
        pct: z.number(),
        saturation: z.number(),
        luminance: z.number(),
        isBackgroundLikely: z.boolean().optional(),
      })
    )
    .optional(),
});
export type DomAssetsDto = z.infer<typeof DomAssetsDtoSchema>;

export const ExtractedBrandVisualsDtoSchema = z.object({
  primaryHex: HexColorSchema,
  paperHex: HexColorSchema,
  inkHex: HexColorSchema,
  accentHex: HexColorSchema,
  displayFont: z.string().min(1),
  bodyFont: z.string().min(1),
  selectedLogoUrl: z.string().url().nullable(),
  coreOfferSummary: z.string().min(1),
});
export type ExtractedBrandVisualsDto = z.infer<
  typeof ExtractedBrandVisualsDtoSchema
>;
