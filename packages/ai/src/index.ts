import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PerformancePatternSynthesisDtoSchema,
  PostDraftJsonSchema,
  PostIdeaSuggestionsBatchSchema,
  VisualSpecSchema,
  type BrainPerformanceMemory,
  type PerformancePatternSynthesisDto,
  type PostDraftJson,
  type PostIdeaSuggestion,
  type VisualFormat,
  type VisualSpec,
} from "@brandtopost/contracts";
import { autoCleanCaptionText, inspectAndCleanCaption } from "@brandtopost/lint";
import { getCorrelationId } from "@brandtopost/observability";
import type { LlmGatewayPort } from "@brandtopost/providers";
import { enforceSlideWordBudgets } from "@brandtopost/render";

export interface LoadedPrompt {
  id: string;
  version: string;
  body: string;
}

export function loadVersionedPrompt(
  promptsDir: string,
  promptId: string,
  version = "v1"
): LoadedPrompt {
  const filePath = resolve(promptsDir, `${promptId}.${version}.md`);
  const raw = readFileSync(filePath, "utf-8");
  return {
    id: promptId,
    version,
    body: raw.trim(),
  };
}

export async function generateGroundedPostDraft(input: {
  gateway: LlmGatewayPort;
  workspaceId: string;
  topic: string;
  brandBlend?: boolean;
}): Promise<PostDraftJson> {
  const res = await input.gateway.generateStructured({
    task: "writer",
    promptId: "writer",
    schema: PostDraftJsonSchema,
    variables: {
      topic: input.topic,
      brandBlend: Boolean(input.brandBlend),
    },
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });
  return res.data;
}

export type GuidedPostType = "story" | "contrarian" | "howto" | "win" | "bts";

export interface PerformancePromptContext {
  summaryTakeaway: string;
  bestVisualFormat: "pdf_deck" | "single" | "none" | null;
  bestFormatMultiplier: number | null;
  bestPostTypes: GuidedPostType[];
  winningHookPatterns: string[];
  underperformingPatterns: string[];
  resonantTopics: string[];
  topOutlierHooks: string[];
}

export function toPerformancePromptContext(
  memory: BrainPerformanceMemory | null | undefined
): PerformancePromptContext | null {
  if (!memory || memory.enabled === false || memory.evaluatedPostsCount <= 0) {
    return null;
  }
  return {
    summaryTakeaway: memory.summaryTakeaway,
    bestVisualFormat: memory.bestVisualFormat,
    bestFormatMultiplier: memory.bestFormatMultiplier,
    bestPostTypes: memory.bestPostTypes.slice(0, 3),
    winningHookPatterns: memory.winningHookPatterns.slice(0, 4),
    underperformingPatterns: memory.underperformingPatterns.slice(0, 3),
    resonantTopics: memory.resonantTopics.slice(0, 4),
    topOutlierHooks: memory.topOutliers
      .slice(0, 3)
      .map((item) => item.hook.slice(0, 140)),
  };
}

export interface SynthesizePerformancePatternsInput {
  gateway: LlmGatewayPort;
  workspaceId: string;
  authorDisplayName: string;
  authorHeadline?: string;
  activeGoals?: string[];
  bestFormatLabel?: string | null;
  bestFormatMultiplier?: number | null;
  topPosts: Array<{
    hook: string;
    bodyExcerpt?: string;
    format: string;
    postType?: string;
    impressions: number;
    likes: number;
    comments: number;
    reposts: number;
    outlier: number;
  }>;
  lowPosts: Array<{
    hook: string;
    format: string;
    postType?: string;
    impressions: number;
    likes: number;
    comments: number;
    outlier: number;
  }>;
}

export async function synthesizePerformancePatterns(
  input: SynthesizePerformancePatternsInput
): Promise<{
  synthesis: PerformancePatternSynthesisDto;
  modelUsed: string;
  costMicros: number;
}> {
  const res = await input.gateway.generateStructured({
    task: "performance_learner",
    promptId: "performance-learner",
    schema: PerformancePatternSynthesisDtoSchema,
    variables: {
      authorDisplayName: input.authorDisplayName,
      authorHeadline: input.authorHeadline ?? "",
      activeGoals: (input.activeGoals ?? []).slice(0, 4),
      bestFormatLabel: input.bestFormatLabel ?? null,
      bestFormatMultiplier: input.bestFormatMultiplier ?? null,
      topPosts: input.topPosts.slice(0, 4),
      lowPosts: input.lowPosts.slice(0, 3),
    },
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });
  return {
    synthesis: res.data,
    modelUsed: res.modelUsed,
    costMicros: res.costMicros,
  };
}

export interface SixLayerAssemblyInput {
  gateway: LlmGatewayPort;
  workspaceId: string;
  // Layer 1 · Raw Input
  postType: GuidedPostType;
  topic: string;
  proof?: string;
  // Layer 2 · My Brain
  authorDisplayName: string;
  authorHeadline?: string;
  authorBio: string;
  activeGoals: string[];
  brainStories?: Array<{ title: string; detail: string; lesson: string }>;
  // Layer 3 · Voice v6
  voiceStyleName: string;
  voiceHooks: string[];
  voiceRhythm: string[];
  voiceExemplars?: string[];
  // Layer 4 · Optional Inspiration
  inspirationSkeleton?: string;
  inspirationReference?: {
    author: string;
    fullText: string;
    usePostFormat: boolean;
    userCustomTopic?: string;
  };
  // Layer 5 · Optional Company Brand DNA (Checkbox-gated)
  brandBlend: boolean;
  brandName?: string;
  brandOneLiner?: string;
  brandWhyNow?: string;
  brandElevatorPitch?: string;
  brandWebsiteUrl?: string;
  brandFirstCommentCta?: string;
  // Layer 6 · Hard Guardrails
  bannedPhrases: string[];
  // Layer 7 · Personal Performance Memory (Analytics Feedback Loop)
  performanceMemory?: BrainPerformanceMemory | null;
}

export interface AssembledCaptionResult {
  draft: PostDraftJson;
  modelUsed: string;
  costMicros: number;
}

export async function assembleSixLayerCaption(
  input: SixLayerAssemblyInput
): Promise<AssembledCaptionResult> {
  const cleanExemplars = (input.voiceExemplars ?? [])
    .map((e) => e.trim().slice(0, 900))
    .filter((e) => e.length >= 20)
    .slice(0, 2);
  const perfCtx = toPerformancePromptContext(input.performanceMemory);

  const variables: Record<string, unknown> = {
    postType: input.postType,
    topic: input.topic,
    proof: input.proof ?? "",
    layer2Brain: {
      authorDisplayName: input.authorDisplayName,
      authorHeadline: input.authorHeadline ?? "",
      authorBio: input.authorBio,
      activeGoals: input.activeGoals,
      recentStories: (input.brainStories ?? []).slice(0, 3),
    },
    layer3Voice: {
      voiceStyleName: input.voiceStyleName,
      voiceHooks: input.voiceHooks,
      voiceRhythm: input.voiceRhythm,
      ...(cleanExemplars.length > 0 ? { voiceExemplars: cleanExemplars } : {}),
    },
    layer4Inspiration: input.inspirationReference
      ? {
          referenceAuthor: input.inspirationReference.author,
          referenceFullPost: input.inspirationReference.fullText.slice(0, 2600),
          usePostFormat: input.inspirationReference.usePostFormat,
          userCustomTopic:
            input.inspirationReference.userCustomTopic?.trim() || null,
        }
      : input.inspirationSkeleton ?? null,
    brandBlend: input.brandBlend,
    brandName: input.brandBlend && input.brandName ? input.brandName : undefined,
    brandOneLiner: input.brandBlend ? input.brandOneLiner : undefined,
    brandWhyNow: input.brandBlend ? input.brandWhyNow : undefined,
    brandElevatorPitch: input.brandBlend ? input.brandElevatorPitch : undefined,
    brandWebsiteUrl: input.brandBlend ? input.brandWebsiteUrl : undefined,
    bannedPhrases: input.bannedPhrases,
    ...(perfCtx ? { performanceInsights: perfCtx } : {}),
  };

  const llmRes = await input.gateway.generateStructured({
    task: "writer",
    promptId: "writer",
    schema: PostDraftJsonSchema,
    variables,
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });

  // Layer 6 deterministic hygiene pass (<15ms): strip URLs, clichés, emojis, em-dashes, and split 4+ mobile lines
  const autoCleaned = autoCleanCaptionText(
    llmRes.data.fullBodyText,
    input.bannedPhrases
  );
  const inspected = inspectAndCleanCaption(autoCleaned.cleanedText, {
    extraBannedPhrases: input.bannedPhrases,
  });

  const allExtractedUrls = Array.from(
    new Set([
      ...llmRes.data.extractedUrls,
      ...autoCleaned.extractedUrls,
      ...inspected.extractedUrls,
    ])
  );

  let firstComment =
    llmRes.data.suggestedFirstComment ?? inspected.suggestedFirstComment;
  if (!firstComment && input.brandBlend && input.brandWebsiteUrl) {
    firstComment =
      input.brandFirstCommentCta?.split("\n")[0]?.replace(/^[•\-*]\s*"|"$/g, "") ??
      `Full details here: ${input.brandWebsiteUrl}`;
  }

  const bodyBlocks = inspected.cleanedBody
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const hook = (bodyBlocks[0] ?? input.topic).slice(0, 210);

  return {
    draft: {
      hook,
      bodyBlocks: bodyBlocks.length > 0 ? bodyBlocks : [hook],
      fullBodyText: inspected.cleanedBody,
      extractedUrls: allExtractedUrls,
      suggestedFirstComment: firstComment ?? null,
      suggestedVisualFormat: llmRes.data.suggestedVisualFormat,
      antiSlopClean: inspected.antiSlopClean,
    },
    modelUsed: llmRes.modelUsed,
    costMicros: llmRes.costMicros,
  };
}

export const BANNED_VISUAL_CLICHES = [
  "coffee cup",
  "espresso mug",
  "open blank notebook",
  "journal beside coffee",
  "fountain pen",
  "rotary telephone",
  "wooden desk by a window",
  "laptop on cafe table",
  "potted olive tree",
] as const;

export interface ArtDirectorPlanInput {
  gateway: LlmGatewayPort;
  workspaceId: string;
  captionBody: string;
  topic: string;
  proof?: string;
  requestedFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  customArtDirection?: string;
  brandBlend: boolean;
  brandPrimaryHex: string;
  brandSecondaryHex?: string;
  brandPaperHex?: string;
  brandInkHex?: string;
  brandPaletteHexes?: string[];
  brandDisplayFont?: string;
  brandBodyFont?: string;
  brandName: string;
  brandOneLiner?: string;
  authorSignature?: string;
  authorHeadline?: string;
  postType?: GuidedPostType;
  avoidRecentVisuals?: Array<{
    medium?: string;
    composition?: string;
    subject?: string;
  }>;
  preferAiPlate?: boolean;
  entropyNonce?: string;
  preferredVisualFormat?: "pdf_deck" | "single" | "none" | null;
  preferredFormatMultiplier?: number | null;
  performanceMemory?: BrainPerformanceMemory | null;
  referenceVisualStyle?: {
    kind: string;
    layoutDirective: string;
    forceNeedsAiPlate?: boolean;
  };
}

export function resolveVisualFormatChoice(input: {
  requestedFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  captionBody: string;
  customArtDirection?: string;
  preferredVisualFormat?: "pdf_deck" | "single" | "none" | null;
  preferredFormatMultiplier?: number | null;
}): Exclude<VisualFormat, "custom_upload"> {
  if (input.requestedFormat !== "auto") {
    return input.requestedFormat;
  }
  const hasListOrPlaybook =
    /\b(1\.|3-step|5-step|playbook|breakdown|guide|lessons|how\s+to|how\s+we)\b/i.test(
      input.captionBody
    ) && !input.customArtDirection;
  if (hasListOrPlaybook) {
    if (
      !input.customArtDirection &&
      input.preferredVisualFormat === "single" &&
      (input.preferredFormatMultiplier ?? 0) >= 1.8 &&
      input.captionBody.length < 480
    ) {
      return "single";
    }
    return "pdf_deck";
  }
  if (
    !input.customArtDirection &&
    input.preferredVisualFormat === "pdf_deck" &&
    (input.preferredFormatMultiplier ?? 0) >= 1.35
  ) {
    const blocks = input.captionBody
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    if (blocks.length >= 3) {
      return "pdf_deck";
    }
  }
  return "single";
}

function normalizeValidHex(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9A-Fa-f]{6}$/.test(withHash)) return withHash.toUpperCase();
  return fallback;
}

export async function planAutonomousVisualSpec(
  input: ArtDirectorPlanInput
): Promise<{
  resolvedFormat: Exclude<VisualFormat, "custom_upload">;
  spec: VisualSpec | null;
  costMicros: number;
}> {
  const perfCtx = toPerformancePromptContext(input.performanceMemory);
  const resolvedFormat = resolveVisualFormatChoice({
    requestedFormat: input.requestedFormat,
    captionBody: input.captionBody,
    customArtDirection: input.customArtDirection,
    preferredVisualFormat:
      input.preferredVisualFormat ?? perfCtx?.bestVisualFormat ?? null,
    preferredFormatMultiplier:
      input.preferredFormatMultiplier ?? perfCtx?.bestFormatMultiplier ?? null,
  });

  if (resolvedFormat === "none") {
    return { resolvedFormat: "none", spec: null, costMicros: 0 };
  }

  const lockedPrimaryHex = normalizeValidHex(input.brandPrimaryHex, "#134E8E");
  const lockedSecondaryHex = normalizeValidHex(
    input.brandSecondaryHex,
    lockedPrimaryHex
  );
  const lockedPaperHex = normalizeValidHex(input.brandPaperHex, "#F7F6F2");
  const lockedInkHex = normalizeValidHex(input.brandInkHex, "#121210");
  const lockedDisplayFont =
    input.brandDisplayFont?.trim() || "Instrument Serif";
  const lockedBodyFont = input.brandBodyFont?.trim() || "Inter";

  const brandPalette = input.brandBlend
    ? {
        primaryHex: lockedPrimaryHex,
        secondaryHex: lockedSecondaryHex,
        paperHex: lockedPaperHex,
        inkHex: lockedInkHex,
        extraHexes: (input.brandPaletteHexes ?? []).slice(0, 6),
      }
    : undefined;
  const brandFonts = input.brandBlend
    ? {
        displayFont: lockedDisplayFont,
        bodyFont: lockedBodyFont,
      }
    : undefined;

  const llmRes = await input.gateway.generateStructured({
    task: "art_director",
    promptId: "art-director",
    schema: VisualSpecSchema,
    variables: {
      topic: input.topic,
      proof: input.proof ?? "",
      captionBody: input.captionBody,
      visualFormat: resolvedFormat,
      postType: input.postType ?? "story",
      customArtDirection: input.customArtDirection ?? "",
      brandBlend: input.brandBlend,
      brandName: input.brandBlend ? input.brandName : "",
      brandOneLiner: input.brandBlend ? input.brandOneLiner ?? "" : "",
      accentHex: input.brandBlend ? lockedPrimaryHex : "#134E8E",
      brandPalette,
      brandFonts,
      bannedVisualCliches: BANNED_VISUAL_CLICHES,
      avoidRecentVisuals: (input.avoidRecentVisuals ?? []).slice(0, 8),
      preferAiPlate:
        input.referenceVisualStyle?.forceNeedsAiPlate !== undefined
          ? input.referenceVisualStyle.forceNeedsAiPlate
          : input.preferAiPlate ?? false,
      entropyNonce: input.entropyNonce ?? "",
      ...(input.referenceVisualStyle
        ? { referenceVisualStyle: input.referenceVisualStyle }
        : {}),
      ...(perfCtx
        ? {
            performanceInsights: {
              bestVisualFormat: perfCtx.bestVisualFormat,
              winningHookPatterns: perfCtx.winningHookPatterns,
            },
          }
        : {}),
    },
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });

  const budgetedSlides = enforceSlideWordBudgets(llmRes.data.slides).map(
    (s) =>
      input.brandBlend
        ? s
        : {
            ...s,
            logoVariant: "none" as const,
          }
  );
  const spec: VisualSpec = {
    ...llmRes.data,
    ...(input.referenceVisualStyle?.forceNeedsAiPlate !== undefined
      ? { needsAiPlate: input.referenceVisualStyle.forceNeedsAiPlate }
      : {}),
    brandBlendUsed: input.brandBlend,
    palette: input.brandBlend
      ? {
          paperHex: lockedPaperHex,
          inkHex: lockedInkHex,
          accentHex: lockedPrimaryHex,
          secondaryHex: lockedSecondaryHex,
        }
      : {
          paperHex: normalizeValidHex(llmRes.data.palette?.paperHex, "#F7F6F2"),
          inkHex: normalizeValidHex(llmRes.data.palette?.inkHex, "#121210"),
          accentHex: normalizeValidHex(llmRes.data.palette?.accentHex, "#134E8E"),
          secondaryHex: normalizeValidHex(
            llmRes.data.palette?.secondaryHex,
            normalizeValidHex(llmRes.data.palette?.accentHex, "#134E8E")
          ),
        },
    fonts: input.brandBlend
      ? {
          displayFont: lockedDisplayFont,
          bodyFont: lockedBodyFont,
        }
      : {
          displayFont:
            llmRes.data.fonts?.displayFont?.trim() || "Instrument Serif",
          bodyFont: llmRes.data.fonts?.bodyFont?.trim() || "Inter",
        },
    authorSignature: "",
    slides: budgetedSlides,
  };

  return {
    resolvedFormat,
    spec,
    costMicros: llmRes.costMicros,
  };
}

export interface BrandVoiceIdeaSuggestionsInput {
  gateway: LlmGatewayPort;
  workspaceId: string;
  brandBlend: boolean;
  brandName?: string;
  brandWebsiteUrl?: string;
  brandOneLiner?: string;
  brandWhyNow?: string;
  brandElevatorPitch?: string;
  brandFoundingOrigin?: string;
  brandDocsExcerpt?: string;
  verifiedStats?: Array<{ metric: string; context: string }>;
  authorDisplayName: string;
  authorHeadline?: string;
  authorBio?: string;
  currentChapter?: string;
  activeGoals?: string[];
  pillars?: Array<{ title: string; description: string }>;
  stories?: Array<{ category: string; title: string; detail: string; lesson: string }>;
  contrarianTakes?: Array<{ myth: string; stance: string }>;
  voiceStyleName: string;
  voiceTag?: string;
  voiceHooks?: string[];
  voiceRhythm?: string[];
  excludeLabels?: string[];
  performanceMemory?: BrainPerformanceMemory | null;
}

export async function generateBrandVoicePostIdeas(
  input: BrandVoiceIdeaSuggestionsInput
): Promise<{
  ideas: PostIdeaSuggestion[];
  modelUsed: string;
  costMicros: number;
}> {
  const perfCtx = toPerformancePromptContext(input.performanceMemory);
  const res = await input.gateway.generateStructured({
    task: "idea_suggestions",
    promptId: "idea-suggestions",
    schema: PostIdeaSuggestionsBatchSchema,
    variables: {
      brandBlend: input.brandBlend,
      brandName: input.brandBlend ? input.brandName ?? "" : "",
      brandWebsiteUrl: input.brandBlend ? input.brandWebsiteUrl ?? "" : "",
      brandOneLiner: input.brandBlend ? input.brandOneLiner ?? "" : "",
      brandWhyNow: input.brandBlend ? input.brandWhyNow ?? "" : "",
      brandElevatorPitch: input.brandBlend ? input.brandElevatorPitch ?? "" : "",
      brandFoundingOrigin: input.brandBlend ? input.brandFoundingOrigin ?? "" : "",
      brandDocsExcerpt: input.brandBlend ? input.brandDocsExcerpt ?? "" : "",
      verifiedStats: input.brandBlend ? (input.verifiedStats ?? []).slice(0, 6) : [],
      authorDisplayName: input.authorDisplayName,
      authorHeadline: input.authorHeadline ?? "",
      authorBio: input.authorBio ?? "",
      currentChapter: input.currentChapter ?? "",
      activeGoals: input.activeGoals ?? [],
      pillars: (input.pillars ?? []).slice(0, 4),
      stories: (input.stories ?? []).slice(0, 4),
      contrarianTakes: (input.contrarianTakes ?? []).slice(0, 4),
      voiceStyleName: input.voiceStyleName,
      voiceTag: input.voiceTag ?? "",
      voiceHooks: (input.voiceHooks ?? []).slice(0, 4),
      voiceRhythm: (input.voiceRhythm ?? []).slice(0, 4),
      excludeLabels: (input.excludeLabels ?? []).slice(0, 16),
      ...(perfCtx ? { performanceInsights: perfCtx } : {}),
    },
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });

  return {
    ideas: res.data.ideas.slice(0, 4),
    modelUsed: res.modelUsed,
    costMicros: res.costMicros,
  };
}
