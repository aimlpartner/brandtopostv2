import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PostDraftJsonSchema,
  VisualSpecSchema,
  type PostDraftJson,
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

export interface SixLayerAssemblyInput {
  gateway: LlmGatewayPort;
  workspaceId: string;
  // Layer 1 · Raw Input
  postType: GuidedPostType;
  topic: string;
  proof?: string;
  // Layer 2 · My Brain
  authorDisplayName: string;
  authorBio: string;
  activeGoals: string[];
  // Layer 3 · Voice v6
  voiceStyleName: string;
  voiceHooks: string[];
  voiceRhythm: string[];
  // Layer 4 · Optional Inspiration
  inspirationSkeleton?: string;
  // Layer 5 · Optional Company Brand DNA (Checkbox-gated)
  brandBlend: boolean;
  brandName?: string;
  brandOneLiner?: string;
  brandWebsiteUrl?: string;
  brandFirstCommentCta?: string;
  // Layer 6 · Hard Guardrails
  bannedPhrases: string[];
}

export interface AssembledCaptionResult {
  draft: PostDraftJson;
  modelUsed: string;
  costMicros: number;
}

export async function assembleSixLayerCaption(
  input: SixLayerAssemblyInput
): Promise<AssembledCaptionResult> {
  const variables: Record<string, unknown> = {
    postType: input.postType,
    topic: input.topic,
    proof: input.proof ?? "",
    layer2Brain: {
      authorDisplayName: input.authorDisplayName,
      authorBio: input.authorBio,
      activeGoals: input.activeGoals,
    },
    layer3Voice: {
      voiceStyleName: input.voiceStyleName,
      voiceHooks: input.voiceHooks,
      voiceRhythm: input.voiceRhythm,
    },
    layer4Inspiration: input.inspirationSkeleton ?? null,
    brandBlend: input.brandBlend,
    brandName: input.brandBlend ? input.brandName ?? "BrandToPost" : undefined,
    brandOneLiner: input.brandBlend ? input.brandOneLiner : undefined,
    brandWebsiteUrl: input.brandBlend ? input.brandWebsiteUrl : undefined,
    bannedPhrases: input.bannedPhrases,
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
  brandName: string;
  authorSignature: string;
}

export function resolveVisualFormatChoice(input: {
  requestedFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  captionBody: string;
  customArtDirection?: string;
}): Exclude<VisualFormat, "custom_upload"> {
  if (input.requestedFormat !== "auto") {
    return input.requestedFormat;
  }
  const hasListOrPlaybook =
    /\b(1\.|3-step|5-step|playbook|breakdown|guide|lessons|how\s+to|how\s+we)\b/i.test(
      input.captionBody
    ) && !input.customArtDirection;
  return hasListOrPlaybook ? "pdf_deck" : "single";
}

export async function planAutonomousVisualSpec(
  input: ArtDirectorPlanInput
): Promise<{
  resolvedFormat: Exclude<VisualFormat, "custom_upload">;
  spec: VisualSpec | null;
  costMicros: number;
}> {
  const resolvedFormat = resolveVisualFormatChoice({
    requestedFormat: input.requestedFormat,
    captionBody: input.captionBody,
    customArtDirection: input.customArtDirection,
  });

  if (resolvedFormat === "none") {
    return { resolvedFormat: "none", spec: null, costMicros: 0 };
  }

  const accentHex = input.brandBlend ? input.brandPrimaryHex : "#134E8E";
  const llmRes = await input.gateway.generateStructured({
    task: "art_director",
    promptId: "art-director",
    schema: VisualSpecSchema,
    variables: {
      topic: input.topic,
      proof: input.proof ?? "",
      captionBody: input.captionBody,
      visualFormat: resolvedFormat,
      customArtDirection: input.customArtDirection ?? "",
      brandBlend: input.brandBlend,
      brandName: input.brandName,
      accentHex,
      authorSignature: input.authorSignature,
    },
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });

  const budgetedSlides = enforceSlideWordBudgets(llmRes.data.slides);
  const spec: VisualSpec = {
    ...llmRes.data,
    brandBlendUsed: input.brandBlend,
    palette: {
      paperHex: "#F7F6F2",
      inkHex: "#121210",
      accentHex,
    },
    authorSignature: input.authorSignature,
    slides: budgetedSlides,
  };

  return {
    resolvedFormat,
    spec,
    costMicros: llmRes.costMicros,
  };
}
