import { randomUUID } from "node:crypto";
import {
  assembleSixLayerCaption,
  generateBrandVoicePostIdeas,
  planAutonomousVisualSpec,
  type GuidedPostType,
} from "@brandtopost/ai";
import { R2_KEYS } from "@brandtopost/config";
import type {
  PostIdeaSuggestion,
  VisualFormat,
  VisualSpec,
} from "@brandtopost/contracts";
import {
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  prependWorkspacePost,
  recordUsageLedgerEntry,
  updateWorkspaceCoreState,
  updateWorkspacePostById,
  type BrandMediaAssetItem,
  type InspirationMediaCard,
  type WorkspaceCoreState,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  detectRasterImageMime,
  fetchSafePublicImageBuffer,
  getProviders,
  isSafePublicHttpUrl,
} from "@brandtopost/providers";
import {
  applyVisualQcFixAction,
  cleanInternalEyebrow,
  compileVisualSpecToHtml,
  computeHexLuminance,
  sanitizeAndWrapBespokeVisualHtml,
  solveContinuousSlidePlacement,
} from "@brandtopost/render";
import { evaluateVisualQuotaForWorkspace } from "../billing/workflows";
import { transitionVisualStatus } from "../state-machines";

const logger = createLogger("packages/core:posts");

export interface PostPipelineProgressEvent {
  percent: number;
  nextCeiling: number;
  stage: string;
  label: string;
  postId?: string;
  partialHook?: string;
}

function detectImageMimeType(
  buf: Buffer
): "image/png" | "image/jpeg" | "image/webp" {
  if (
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "image/png";
}

async function resolveInlineLogoDataUrl(
  rawUrl: string | null | undefined
): Promise<string | null> {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  if (/^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,/i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/svg\+xml;/i.test(trimmed)) {
    return trimmed;
  }
  if (!isSafePublicHttpUrl(trimmed)) {
    return null;
  }
  try {
    const res = await fetch(trimmed, {
      headers: { Accept: "image/svg+xml,image/png,image/webp,image/*;q=0.8" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const rawCt = (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 16 || buf.byteLength > 2 * 1024 * 1024) {
      return null;
    }
    const isSvg =
      rawCt.includes("svg") ||
      /\.svg(\?|$)/i.test(trimmed) ||
      buf.subarray(0, 200).toString("utf-8").toLowerCase().includes("<svg");
    const mime = isSvg
      ? "image/svg+xml"
      : rawCt.startsWith("image/")
        ? rawCt
        : detectImageMimeType(buf);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

async function renderWithRateLimitRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/429|rate[_ ]limit/i.test(msg)) {
      throw err;
    }
    await new Promise((r) => setTimeout(r, 4000));
    return fn();
  }
}

function buildDomainEditorialPlatePrompt(input: {
  topic: string;
  brandName?: string;
  brandOneLiner?: string;
  authorHeadline?: string;
  customArtDirection?: string;
  artMedium?: string;
  brandPaletteHint?: string;
}): string {
  const custom = input.customArtDirection?.trim();
  const paletteSuffix = input.brandPaletteHint
    ? ` Harmonize color accents and surfaces subtly with ${input.brandPaletteHint}.`
    : "";
  if (custom) {
    return `${custom}. Visual metaphor inspired by "${input.topic.slice(0, 120)}".${paletteSuffix} Calm composition with generous breathing space.`;
  }
  const domainHint = input.brandOneLiner?.trim()
    ? `${input.brandName || "Brand"} domain context: ${input.brandOneLiner.slice(0, 110)}.`
    : input.authorHeadline?.trim()
      ? `Domain context: ${input.authorHeadline.slice(0, 100)}.`
      : "";
  const medium =
    input.artMedium?.trim() ||
    "Original domain-grounded editorial art direction, natural lighting, calm composition with negative space";
  return `${medium}. Visual concept interpreting "${input.topic.slice(0, 120)}". ${domainHint}${paletteSuffix}`;
}

export function pickBrandMediaAssetForPost(input: {
  assets: BrandMediaAssetItem[] | undefined;
  mode: "none" | "auto" | "selected";
  selectedAssetId?: string | null;
  topic: string;
  bodyText: string;
  recentUsedAssetIds?: string[];
  entropyNonce?: string;
}): BrandMediaAssetItem[] {
  const assets = input.assets ?? [];
  if (input.mode === "none" || assets.length === 0) {
    return [];
  }

  if (input.mode === "selected") {
    if (!input.selectedAssetId) return [];
    const exact = assets.find((a) => a.id === input.selectedAssetId);
    return exact ? [exact] : [];
  }

  const active = assets.filter((a) => a.enabled !== false);
  if (active.length === 0) {
    return [];
  }

  const recentSet = new Set(input.recentUsedAssetIds ?? []);
  const queryTokens = new Set(
    `${input.topic} ${input.bodyText.slice(0, 300)}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3)
  );
  const seed = `${input.entropyNonce ?? ""}:${input.topic}`;
  let seedHash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    seedHash = (seedHash * 31 + seed.charCodeAt(i)) >>> 0;
  }

  const scored = active.map((asset, idx) => {
    let score = 0;
    if (!recentSet.has(asset.id)) {
      score += 100;
    }
    const assetTokens = `${asset.label} ${asset.altText ?? ""}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);
    for (const tok of assetTokens) {
      if (queryTokens.has(tok)) {
        score += 15;
      }
    }
    if (asset.source === "upload" || asset.kind === "upload") {
      score += 12;
    } else if (asset.kind === "photo") {
      score += 10;
    } else if (asset.kind === "video_poster") {
      score += 6;
    } else if (asset.kind === "background") {
      score += 2;
    }

    const rotatedTie = (idx + (seedHash % active.length)) % active.length;
    return { asset, score, tie: active.length - rotatedTie };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.tie - a.tie;
  });

  return scored.map((s) => s.asset);
}

async function loadBrandMediaAssetBuffer(
  asset: BrandMediaAssetItem,
  workspaceId: string,
  providers: ReturnType<typeof getProviders>
): Promise<{
  buffer: Buffer;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
} | null> {
  if (
    asset.r2Key &&
    providers.mode === "live" &&
    asset.r2Key.startsWith(`workspaces/${workspaceId}/`)
  ) {
    try {
      const signed = await providers.storage.createPresignedDownloadUrl({
        key: asset.r2Key,
        expiresInSec: 300,
      });
      const res = await fetch(signed.downloadUrl, {
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength >= 64 && buf.byteLength <= 8 * 1024 * 1024) {
          const mime = detectRasterImageMime(buf);
          if (mime) {
            return { buffer: buf, mimeType: mime };
          }
        }
      }
    } catch {
      // fall through to dataUrl / sourceUrl
    }
  }

  if (asset.dataUrl) {
    const match = asset.dataUrl.match(
      /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i
    );
    if (match?.[1]) {
      const buf = Buffer.from(match[1], "base64");
      const mime = detectRasterImageMime(buf);
      if (mime && buf.byteLength >= 32 && buf.byteLength <= 8 * 1024 * 1024) {
        return { buffer: buf, mimeType: mime };
      }
    }
  }

  if (asset.sourceUrl && isSafePublicHttpUrl(asset.sourceUrl)) {
    const fetched = await fetchSafePublicImageBuffer(asset.sourceUrl, {
      timeoutMs: 8000,
      maxBytes: 8 * 1024 * 1024,
      minBytes: 1024,
    });
    if (fetched) {
      return { buffer: fetched.buffer, mimeType: fetched.mimeType };
    }
  }

  return null;
}

function describeVisualConcept(
  spec: VisualSpec,
  format: Exclude<VisualFormat, "custom_upload" | "none">,
  customArtDirection?: string
): string {
  if (spec.brandAssetUsed) {
    const rawLabel = (spec.brandAssetLabel || "Website image").trim();
    const prefix =
      format === "pdf_deck"
        ? `${spec.slides.length}-Slide PDF · `
        : "Brand asset · ";
    return `${prefix}${rawLabel}`.slice(0, 56);
  }
  if (customArtDirection && customArtDirection.trim().length > 0) {
    return `Custom direction · ${customArtDirection.trim().slice(0, 38)}`;
  }
  if (format === "pdf_deck") {
    return spec.artMedium
      ? `${spec.slides.length}-Slide PDF · ${spec.artMedium.slice(0, 34)}`
      : `${spec.slides.length}-Slide Vector LinkedIn PDF Deck`;
  }
  if (spec.artMedium?.trim()) {
    return spec.artMedium.trim().slice(0, 56);
  }
  if (spec.compositionSummary?.trim()) {
    return spec.compositionSummary.trim().slice(0, 56);
  }
  if (spec.visualFamily === "vector_svg_data") {
    return "Bespoke Vector Diagram";
  }
  if (spec.visualFamily === "ink_sketch") {
    return "Original Editorial Illustration";
  }
  if (spec.visualFamily === "matte_text_plate") {
    return "Bespoke Typographic Composition";
  }
  return "Original Bespoke Editorial Visual";
}

export interface InspirationVisualStylePlan {
  kind: InspirationMediaCard["kind"];
  resolvedFormat: "single" | "pdf_deck";
  forceNeedsAiPlate: boolean;
  shortDirection: string;
  layoutDirective: string;
}

export function buildInspirationVisualStyleDirective(
  media: InspirationMediaCard
): InspirationVisualStylePlan {
  switch (media.kind) {
    case "carousel-preview":
      return {
        kind: media.kind,
        resolvedFormat: "pdf_deck",
        forceNeedsAiPlate: false,
        shortDirection: "Multi-slide editorial carousel deck",
        layoutDirective:
          "Recreate a bold swipeable multi-slide editorial Carousel PDF deck: punchy typographic cover slide with top kicker and slide counter badge (1 / 5), clean sequential single-idea body slides with generous whitespace, and a crisp closing takeaway slide — styled strictly in the active palette & fonts.",
      };
    case "compare-card":
      return {
        kind: media.kind,
        resolvedFormat: "single",
        forceNeedsAiPlate: false,
        shortDirection: "Side-by-side 2-column comparison card",
        layoutDirective:
          "Recreate a bold side-by-side 2-column Comparison Card layout: top uppercase kicker and punchy display headline above two contrasting side-by-side panels (Left: '✕ Old / Common Trap' muted panel vs Right: '✓ Better / Proven Way' high-contrast panel) — pure typographic/vector graphic card with zero background photo, styled strictly in the active palette & fonts.",
      };
    case "blueprint-card": {
      const stepCount = Math.max(2, Math.min(5, media.steps.length || 3));
      return {
        kind: media.kind,
        resolvedFormat: "single",
        forceNeedsAiPlate: false,
        shortDirection: `${stepCount}-step numbered blueprint card`,
        layoutDirective: `Recreate a clean editorial numbered Blueprint Card layout: top uppercase kicker label, bold display headline, and ${stepCount} numbered step rows (01, 02, 03...) separated by crisp hairline dividers — pure typographic/vector graphic card with zero background photo, styled strictly in the active palette & fonts.`,
      };
    }
    case "editorial-dark-quote":
      return {
        kind: media.kind,
        resolvedFormat: "single",
        forceNeedsAiPlate: false,
        shortDirection: "High-contrast dark statement poster",
        layoutDirective:
          "Recreate a high-contrast dark editorial statement poster layout: crisp top badge/eyebrow, bold commanding display statement headline, concise supporting subline, and a quiet minimal bottom rule — pure typographic poster styled in the active palette & fonts.",
      };
    case "article-card":
      return {
        kind: media.kind,
        resolvedFormat: "single",
        forceNeedsAiPlate: true,
        shortDirection: "Editorial publication feature card with framed image",
        layoutDirective:
          "Recreate an editorial magazine/publication feature card layout: clean top masthead header rule, centered display headline and 1-sentence subhead on clean paper in the upper half, paired with a framed domain-grounded editorial image in the lower half (strictly no human faces or baked text inside the image).",
      };
    case "candid-photo":
    default:
      return {
        kind: media.kind,
        resolvedFormat: "single",
        forceNeedsAiPlate: true,
        shortDirection: "Natural 35mm editorial scene with clean caption",
        layoutDirective:
          "Match an authentic, natural 35mm documentary photograph mood: generate a realistic, uncontrived real-world workspace detail, architectural study, or physical domain object grounded in the author's industry (strictly no human faces, stock portraits, or baked text) paired with understated editorial typography.",
      };
  }
}

export async function runVisualGenerateWorkflow(input: {
  workspaceId: string;
  postId: string;
  requestedFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  customArtDirection?: string;
  referenceVisualStyle?: {
    kind: string;
    layoutDirective: string;
    forceNeedsAiPlate?: boolean;
  };
  brandAssetMode?: "none" | "auto" | "selected";
  selectedBrandAssetId?: string | null;
  fromPostGenerate?: boolean;
  onProgress?: (evt: PostPipelineProgressEvent) => void;
}): Promise<WorkspacePostRecord | null> {
  const providers = getProviders();
  const posts = getOrCreateWorkspacePosts(input.workspaceId);
  const existing = posts.find((p) => p.id === input.postId);
  if (!existing) {
    return null;
  }

  const emit = (
    pctStandalone: number,
    ceilStandalone: number,
    pctCombined: number,
    ceilCombined: number,
    stage: string,
    label: string
  ) => {
    input.onProgress?.({
      percent: input.fromPostGenerate ? pctCombined : pctStandalone,
      nextCeiling: input.fromPostGenerate ? ceilCombined : ceilStandalone,
      stage,
      label,
      postId: input.postId,
    });
  };

  if (input.requestedFormat === "none") {
    const cleared = updateWorkspacePostById(
      input.workspaceId,
      input.postId,
      (draft) => {
        draft.visualFormat = "none";
        draft.visualStatus = "none";
        draft.visualSpec = null;
        draft.visualConceptLabel = "Text-only post";
        draft.uploadedMediaDataUrl = null;
        draft.finalAssetR2Key = null;
        draft.version += 1;
      }
    );
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: { postId: input.postId, visualStatus: "none" },
    });
    return cleared;
  }

  // Mark visual as generating
  const generatingPost = updateWorkspacePostById(
    input.workspaceId,
    input.postId,
    (draft) => {
      draft.visualStatus = "generating";
      draft.version += 1;
    }
  );
  const activeVersion = generatingPost?.version ?? existing.version;

  // Phase 6 Hard Cap Check: Enforce monthly usage_ledger visual allowance cleanly (Engineering Rule 9: never block post!)
  const visualQuota = evaluateVisualQuotaForWorkspace(input.workspaceId);
  if (!visualQuota.allowed) {
    logger.warn(
      {
        workspaceId: input.workspaceId,
        postId: input.postId,
        plan: visualQuota.plan,
        visualsUsed: visualQuota.visualsUsed,
        visualsLimit: visualQuota.visualsLimit,
      },
      "Monthly visual quota reached; degrading cleanly to degraded_text_only"
    );
    const degraded = transitionVisualStatus({
      postId: input.postId,
      workspaceId: input.workspaceId,
      currentStatus: "generating",
      nextStatus: "degraded_text_only",
      currentVersion: activeVersion,
      expectedVersion: activeVersion,
      actor: "system:quota_guard",
      correlationId: getCorrelationId(),
    });
    const saved = updateWorkspacePostById(
      input.workspaceId,
      input.postId,
      (draft) => {
        draft.visualStatus = degraded.nextStatus;
        draft.visualFormat = "none";
        draft.visualConceptLabel = `Monthly visual cap (${visualQuota.visualsUsed}/${visualQuota.visualsLimit}) · Upgrade to unlock more visuals`;
        draft.version = degraded.nextVersion;
      }
    );
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: {
        postId: input.postId,
        visualStatus: "degraded_text_only",
        quotaExceeded: true,
      },
    });
    return saved;
  }

  try {
    const core = getOrCreateWorkspaceCoreState({
      workspaceId: input.workspaceId,
      ownerUserId: input.workspaceId,
      fullName: "Founder",
    });

    emit(
      10,
      26,
      40,
      50,
      "planning_visual",
      "Planning unique editorial visual direction…"
    );

    const recentPeers = posts
      .filter((p) => p.id !== input.postId && p.visualStatus === "ready")
      .slice(0, 8);
    const avoidRecentVisuals: Array<{
      medium?: string;
      composition?: string;
      subject?: string;
    }> = [];
    if (existing.visualSpec) {
      avoidRecentVisuals.push({
        medium: existing.visualSpec.artMedium,
        composition: existing.visualSpec.compositionSummary,
        subject:
          existing.visualSpec.slides[0]?.cleanPlatePrompt?.slice(0, 90) ||
          existing.visualSpec.slides[0]?.headline,
      });
    }
    for (const peer of recentPeers) {
      avoidRecentVisuals.push({
        medium: peer.visualSpec?.artMedium,
        composition: peer.visualSpec?.compositionSummary,
        subject:
          peer.visualSpec?.slides[0]?.cleanPlatePrompt?.slice(0, 90) ||
          peer.visualSpec?.slides[0]?.headline ||
          peer.topic.slice(0, 80),
      });
    }

    const recentTopTwoHadNoPlate =
      recentPeers.length >= 2 &&
      recentPeers.slice(0, 2).every((p) => p.visualSpec?.needsAiPlate === false);

    const specVer = Math.max(1, existing.version + 1);
    const entropyNonce =
      providers.mode === "live" ? randomUUID().slice(0, 8) : `v${specVer}`;
    const effectiveBrandBlend =
      existing.brandBlendUsed && core.brand.companyBrandEnabled;

    const activePerfMem =
      core.brain.performanceMemory?.enabled !== false
        ? core.brain.performanceMemory ?? null
        : null;

    const planned = await planAutonomousVisualSpec({
      gateway: providers.llmGateway,
      workspaceId: input.workspaceId,
      captionBody: existing.bodyText,
      topic: existing.topic,
      proof: existing.proof,
      requestedFormat: input.requestedFormat,
      customArtDirection:
        input.customArtDirection ?? existing.customArtDirection,
      brandBlend: effectiveBrandBlend,
      brandPrimaryHex: core.brand.primaryHex,
      brandSecondaryHex: core.brand.secondaryHex ?? core.brand.primaryHex,
      brandPaperHex: core.brand.paperHex ?? "#F7F6F2",
      brandInkHex: core.brand.inkHex ?? "#121210",
      brandPaletteHexes: core.brand.paletteHexes,
      brandDisplayFont: core.brand.extractedDisplayFont,
      brandBodyFont: core.brand.extractedBodyFont,
      brandName: core.brand.brandName,
      brandOneLiner: core.brand.categoryOneLiner,
      authorSignature: "",
      postType: existing.postType,
      avoidRecentVisuals,
      preferAiPlate: recentTopTwoHadNoPlate,
      entropyNonce,
      preferredVisualFormat: activePerfMem?.bestVisualFormat ?? null,
      preferredFormatMultiplier: activePerfMem?.bestFormatMultiplier ?? null,
      performanceMemory: activePerfMem,
      referenceVisualStyle: input.referenceVisualStyle,
    });

    if (planned.resolvedFormat === "none" || !planned.spec) {
      return updateWorkspacePostById(
        input.workspaceId,
        input.postId,
        (draft) => {
          draft.visualFormat = "none";
          draft.visualStatus = "none";
          draft.visualSpec = null;
        }
      );
    }

    const resolvedFormat = planned.resolvedFormat;
    let currentSpec: VisualSpec = {
      ...planned.spec,
      slides: planned.spec.slides.map((s) => ({
        ...s,
        eyebrow: cleanInternalEyebrow(s.eyebrow),
      })),
    };
    const plateDataUrlsBySlide: Record<number, string> = {};
    let platePngBuffer: Buffer | undefined;
    let plateSource: "ai_generated" | "brand_asset" | undefined;
    let selectedBrandAssetMeta: { id: string; label: string } | null = null;

    const effectiveAssetMode: "none" | "auto" | "selected" =
      input.brandAssetMode ?? existing.brandAssetMode ?? "none";
    const requestedAssetId =
      input.selectedBrandAssetId !== undefined
        ? input.selectedBrandAssetId
        : existing.selectedBrandAssetId ?? null;

    if (
      effectiveAssetMode !== "none" &&
      (core.brand.mediaAssets?.length ?? 0) > 0 &&
      currentSpec.slides[0]
    ) {
      const recentUsedAssetIds = posts
        .filter((p) => p.id !== input.postId && p.visualSpec?.brandAssetId)
        .slice(0, 5)
        .map((p) => p.visualSpec!.brandAssetId!);

      const rankedAssets = pickBrandMediaAssetForPost({
        assets: core.brand.mediaAssets,
        mode: effectiveAssetMode,
        selectedAssetId: requestedAssetId,
        topic: existing.topic,
        bodyText: existing.bodyText,
        recentUsedAssetIds,
        entropyNonce,
      }).slice(0, effectiveAssetMode === "selected" ? 1 : 3);

      if (rankedAssets.length > 0) {
        emit(
          26,
          48,
          50,
          64,
          "loading_brand_asset",
          "Loading your website brand image asset…"
        );
      }

      for (const candidate of rankedAssets) {
        try {
          const loaded = await loadBrandMediaAssetBuffer(
            candidate,
            input.workspaceId,
            providers
          );
          if (!loaded) continue;

          platePngBuffer = loaded.buffer;
          plateSource = "brand_asset";
          const assetLabel = (
            candidate.label ||
            candidate.altText ||
            "Brand image"
          ).trim();
          selectedBrandAssetMeta = { id: candidate.id, label: assetLabel };

          const plateKey = R2_KEYS.postPlatePng(
            input.workspaceId,
            input.postId,
            specVer
          );
          await providers.storage.putObject({
            key: plateKey,
            body: loaded.buffer,
            contentType: loaded.mimeType,
          });
          plateDataUrlsBySlide[0] = `data:${loaded.mimeType};base64,${loaded.buffer.toString("base64")}`;

          currentSpec = {
            ...currentSpec,
            needsAiPlate: true,
            brandAssetUsed: true,
            brandAssetId: candidate.id,
            brandAssetLabel: assetLabel.slice(0, 140),
            visualFamily: "editorial_still_life",
            slides: currentSpec.slides.map((s, idx) =>
              idx === 0
                ? {
                    ...s,
                    cleanPlateR2Key: plateKey,
                  }
                : s
            ),
          };
          break;
        } catch (assetErr) {
          logger.warn(
            { assetErr, assetId: candidate.id, postId: input.postId },
            "Failed loading candidate brand media asset; trying next fallback"
          );
        }
      }
    }

    const explicitNoPhoto =
      input.referenceVisualStyle?.forceNeedsAiPlate === false ||
      /\b(text[- ]?only|quote\s*card|no\s*(photo|image)|typograph|bar\s*chart|line\s*chart|diagram|infographic\s*chart)\b/i.test(
        input.customArtDirection ?? existing.customArtDirection ?? ""
      );

    const needsAiPlate = Boolean(platePngBuffer)
      ? true
      : explicitNoPhoto
        ? false
        : currentSpec.needsAiPlate ??
          (currentSpec.visualFamily === "editorial_still_life" ||
            currentSpec.visualFamily === "ink_sketch");

    if (!platePngBuffer && needsAiPlate && currentSpec.slides[0]) {
      try {
        const coverSlide = currentSpec.slides[0];
        const brandPaletteHint = effectiveBrandBlend
          ? `primary ${currentSpec.palette.accentHex}, secondary ${
              currentSpec.palette.secondaryHex ?? currentSpec.palette.accentHex
            }, background paper ${currentSpec.palette.paperHex}`
          : undefined;
        const basePrompt = coverSlide.cleanPlatePrompt?.trim();
        const platePrompt = basePrompt
          ? brandPaletteHint
            ? `${basePrompt}. Subtly harmonize atmosphere & material accents with ${brandPaletteHint}.`
            : basePrompt
          : buildDomainEditorialPlatePrompt({
              topic: existing.topic,
              brandName: core.brand.brandName,
              brandOneLiner: core.brand.categoryOneLiner,
              authorHeadline: core.brain.headline,
              customArtDirection:
                input.customArtDirection ?? existing.customArtDirection,
              artMedium: currentSpec.artMedium,
              brandPaletteHint,
            });

        emit(
          30,
          58,
          52,
          68,
          "generating_plate",
          `Art-directing ${(currentSpec.artMedium || "bespoke artwork").toLowerCase()}…`
        );

        const plate = await providers.imagePlate.generateCleanPlate({
          prompt: platePrompt,
          aspectRatio: "4:5",
          correlationId: getCorrelationId(),
        });

        platePngBuffer = plate.pngBuffer;
        plateSource = "ai_generated";
        const plateMime = detectImageMimeType(plate.pngBuffer);
        const plateKey = R2_KEYS.postPlatePng(
          input.workspaceId,
          input.postId,
          specVer
        );
        await providers.storage.putObject({
          key: plateKey,
          body: plate.pngBuffer,
          contentType: plateMime,
        });

        plateDataUrlsBySlide[0] = `data:${plateMime};base64,${plate.pngBuffer.toString(
          "base64"
        )}`;

        currentSpec = {
          ...currentSpec,
          needsAiPlate: true,
          slides: currentSpec.slides.map((s, idx) =>
            idx === 0
              ? {
                  ...s,
                  cleanPlateR2Key: plateKey,
                  cleanPlatePrompt: platePrompt.slice(0, 580),
                }
              : s
          ),
        };
      } catch (plateErr) {
        logger.warn(
          { plateErr, postId: input.postId },
          "AI plate step failed; continuing cleanly with bespoke vector/typographic composition"
        );
        platePngBuffer = undefined;
        currentSpec = {
          ...currentSpec,
          needsAiPlate: false,
          visualFamily: "matte_text_plate",
        };
      }
    }

    const inlinedBrandLogo = effectiveBrandBlend
      ? await resolveInlineLogoDataUrl(core.brand.logoDataUrl)
      : null;

    const lockedPalette = {
      primaryHex: currentSpec.palette.accentHex,
      secondaryHex:
        currentSpec.palette.secondaryHex ?? currentSpec.palette.accentHex,
      paperHex: currentSpec.palette.paperHex,
      inkHex: currentSpec.palette.inkHex,
      ...(effectiveBrandBlend && core.brand.paletteHexes?.length
        ? { extraHexes: core.brand.paletteHexes }
        : {}),
    };
    const lockedFonts = {
      displayFont: currentSpec.fonts.displayFont,
      bodyFont: currentSpec.fonts.bodyFont,
      ...(effectiveBrandBlend
        ? {
            extractedFontCssUrls: core.brand.extractedFontCssUrls,
            extractedFontFaceCss: core.brand.extractedFontFaceCss,
          }
        : {}),
    };

    const avoidRecentCompositions = avoidRecentVisuals
      .map((v) => v.composition)
      .filter((c): c is string => Boolean(c))
      .slice(0, 6);

    emit(
      58,
      78,
      70,
      82,
      "preparing_layout",
      "Composing zero-template typography & layout…"
    );

    let usedBespoke = false;
    let activeHtml = "";
    let activeStyleCss = "";
    let activeSlidesHtml = "";
    let activeCompositionSummary =
      currentSpec.compositionSummary ?? "Bespoke editorial visual";

    const composerSlides = currentSpec.slides.map((s) => ({
      slideIndex: s.slideIndex,
      kind: s.kind,
      ...(s.eyebrow ? { eyebrow: s.eyebrow } : {}),
      headline: s.headline,
      ...(s.supportingText ? { supportingText: s.supportingText } : {}),
    }));

    try {
      const composed = await providers.vision.composeBespokeVisual({
        format: resolvedFormat === "pdf_deck" ? "pdf_deck" : "single",
        aspectRatio: "4:5",
        topic: existing.topic,
        captionExcerpt: existing.bodyText,
        brandBlendUsed: effectiveBrandBlend,
        brandName: effectiveBrandBlend ? core.brand.brandName : undefined,
        hasBrandLogo: Boolean(inlinedBrandLogo),
        palette: lockedPalette,
        fonts: {
          displayFont: lockedFonts.displayFont,
          bodyFont: lockedFonts.bodyFont,
        },
        artMedium: currentSpec.artMedium,
        artDirectionBrief: input.referenceVisualStyle
          ? `${input.referenceVisualStyle.layoutDirective} ${currentSpec.compositionSummary ?? ""}`.trim()
          : currentSpec.compositionSummary,
        customArtDirection:
          input.customArtDirection ?? existing.customArtDirection,
        slides: composerSlides,
        platePngBuffer,
        ...(plateSource ? { plateSource } : {}),
        ...(selectedBrandAssetMeta
          ? { plateAssetLabel: selectedBrandAssetMeta.label }
          : {}),
        avoidRecentCompositions,
        entropyNonce,
      });

      const wrapped = sanitizeAndWrapBespokeVisualHtml({
        styleCss: composed.styleCss,
        slidesHtml: composed.slidesHtml,
        expectedSlideCount: composerSlides.length,
        requirePlate0: Boolean(platePngBuffer && platePngBuffer.byteLength > 256),
        plateDataUrlsBySlide,
        brandBlendUsed: effectiveBrandBlend,
        brandLogoDataUrl: inlinedBrandLogo,
        brandName: core.brand.brandName,
        expectedPrimaryHeadline: composerSlides[0]?.headline,
        palette: lockedPalette,
        fonts: lockedFonts,
      });

      if (wrapped.ok) {
        usedBespoke = true;
        activeHtml = wrapped.html;
        activeStyleCss = composed.styleCss;
        activeSlidesHtml = composed.slidesHtml;
        activeCompositionSummary = composed.compositionSummary;
      } else {
        logger.warn(
          { postId: input.postId, reason: wrapped.reason },
          "Bespoke HTML failed sanitizer check; activating continuous saliency fallback"
        );
      }
    } catch (composeErr) {
      logger.warn(
        { composeErr, postId: input.postId },
        "Bespoke multimodal composer failed; activating continuous saliency fallback"
      );
    }

    // Continuous Saliency fallback ONLY if bespoke composer failed or failed safety checks
    if (!usedBespoke) {
      if (platePngBuffer && platePngBuffer.byteLength > 256 && currentSpec.slides[0]) {
        try {
          const saliency = await providers.vision.analyzePlateSaliency(platePngBuffer);
          const lum =
            saliency.free_space_luminance ??
            computeHexLuminance(currentSpec.palette.paperHex);
          const solved = solveContinuousSlidePlacement({
            saliency,
            measuredZoneLuminance: lum,
            brandBlendUsed: effectiveBrandBlend,
          });
          currentSpec = {
            ...currentSpec,
            slides: currentSpec.slides.map((s, idx) =>
              idx === 0
                ? {
                    ...s,
                    layoutMode: solved.layoutMode,
                    solvedBox: solved.solvedBox,
                    measuredLuminance: lum,
                    textInkHex: solved.textInkHex,
                    logoCorner: solved.logoCorner,
                    logoVariant: solved.logoVariant,
                  }
                : s
            ),
          };
        } catch {
          // keep currentSpec coordinates
        }
      }
      activeHtml = compileVisualSpecToHtml(currentSpec, {
        plateDataUrlsBySlide,
        brandLogoDataUrl: inlinedBrandLogo,
        brandName: core.brand.brandName,
        extractedFontCssUrls: lockedFonts.extractedFontCssUrls,
        extractedFontFaceCss: lockedFonts.extractedFontFaceCss,
      });
    }

    // Stage 5 + 6: Render vector HTML -> PNG/PDF + Vision Art-Director QC Gate (>= 8/10, self-healing repair pass)
    let finalPngBuf: Buffer | null = null;
    let qcScore = 9;

    emit(
      78,
      90,
      84,
      92,
      "rendering_visual",
      "Compositing crisp 1080×1350 HD visual…"
    );

    for (let attempt = 0; attempt < 2; attempt += 1) {
      finalPngBuf = await renderWithRateLimitRetry(() =>
        providers.browserRun.renderHtmlToPng(activeHtml, {
          width: 1080,
          height: 1350,
          deviceScaleFactor: 1,
        })
      );

      if (attempt === 0) {
        emit(
          90,
          96,
          92,
          96,
          "qc_audit",
          "Running art-director quality check…"
        );
      }

      try {
        const qc = await providers.vision.auditRenderedVisual(
          finalPngBuf,
          currentSpec.slides[0]?.headline ?? existing.topic,
          {
            brandBlendUsed: effectiveBrandBlend,
            expectedPalette: lockedPalette,
            expectedFonts: {
              displayFont: lockedFonts.displayFont,
              bodyFont: lockedFonts.bodyFont,
            },
          }
        );
        qcScore = qc.whitespace_cleanliness_score;

        const passedQc =
          qc.whitespace_cleanliness_score >= 8 &&
          !qc.face_or_subject_overlap &&
          !qc.logo_collision &&
          !qc.text_clipped_or_overflowing &&
          qc.mobile_readability_pass;

        if (passedQc || attempt === 1) {
          break;
        }

        if (usedBespoke) {
          const critiqueReasons: string[] = [];
          if (qc.critique) critiqueReasons.push(qc.critique);
          if (qc.face_or_subject_overlap) critiqueReasons.push("text overlaps focal subject");
          if (qc.logo_collision) critiqueReasons.push("logo collides with text or is obscured");
          if (qc.text_clipped_or_overflowing) critiqueReasons.push("text clipped or overflowing frame");
          if (!qc.mobile_readability_pass) critiqueReasons.push("low mobile readability or weak contrast");

          try {
            const repaired = await providers.vision.composeBespokeVisual({
              format: resolvedFormat === "pdf_deck" ? "pdf_deck" : "single",
              aspectRatio: "4:5",
              topic: existing.topic,
              captionExcerpt: existing.bodyText,
              brandBlendUsed: effectiveBrandBlend,
              brandName: effectiveBrandBlend ? core.brand.brandName : undefined,
              hasBrandLogo: Boolean(inlinedBrandLogo),
              palette: lockedPalette,
              fonts: {
                displayFont: lockedFonts.displayFont,
                bodyFont: lockedFonts.bodyFont,
              },
              artMedium: currentSpec.artMedium,
              artDirectionBrief: currentSpec.compositionSummary,
              customArtDirection:
                input.customArtDirection ?? existing.customArtDirection,
              slides: composerSlides,
              platePngBuffer,
              ...(plateSource ? { plateSource } : {}),
              ...(selectedBrandAssetMeta
                ? { plateAssetLabel: selectedBrandAssetMeta.label }
                : {}),
              avoidRecentCompositions,
              entropyNonce: `${entropyNonce}-fix`,
              repairContext: {
                previousStyleCss: activeStyleCss,
                previousSlidesHtml: activeSlidesHtml,
                renderedPngBuffer: finalPngBuf,
                qcCritique: critiqueReasons.join("; ") || "Improve contrast and spacing",
              },
            });
            const reWrapped = sanitizeAndWrapBespokeVisualHtml({
              styleCss: repaired.styleCss,
              slidesHtml: repaired.slidesHtml,
              expectedSlideCount: composerSlides.length,
              requirePlate0: Boolean(platePngBuffer && platePngBuffer.byteLength > 256),
              plateDataUrlsBySlide,
              brandBlendUsed: effectiveBrandBlend,
              brandLogoDataUrl: inlinedBrandLogo,
              brandName: core.brand.brandName,
              expectedPrimaryHeadline: composerSlides[0]?.headline,
              palette: lockedPalette,
              fonts: lockedFonts,
            });
            if (reWrapped.ok) {
              activeHtml = reWrapped.html;
              activeStyleCss = repaired.styleCss;
              activeSlidesHtml = repaired.slidesHtml;
              activeCompositionSummary = repaired.compositionSummary;
              continue;
            }
          } catch (repairErr) {
            logger.warn(
              { repairErr, postId: input.postId },
              "Bespoke QC repair failed; keeping rendered visual"
            );
            break;
          }
          break;
        }

        let effectiveFix = qc.fix_action;
        if (
          (effectiveFix === "none" || effectiveFix === "regenerate_plate") &&
          qc.whitespace_cleanliness_score < 7 &&
          Boolean(plateDataUrlsBySlide[0])
        ) {
          effectiveFix = "move_to_bottom_band";
        }
        if (effectiveFix === "none") {
          break;
        }

        currentSpec = applyVisualQcFixAction(currentSpec, effectiveFix);
        activeHtml = compileVisualSpecToHtml(currentSpec, {
          plateDataUrlsBySlide,
          brandLogoDataUrl: inlinedBrandLogo,
          brandName: core.brand.brandName,
          extractedFontCssUrls: lockedFonts.extractedFontCssUrls,
          extractedFontFaceCss: lockedFonts.extractedFontFaceCss,
        });
      } catch (qcErr) {
        logger.warn(
          { qcErr, postId: input.postId },
          "Vision QC audit skipped on transient failure; keeping rendered visual"
        );
        qcScore = 9;
        break;
      }
    }

    currentSpec = {
      ...currentSpec,
      bespokeHtmlComposed: usedBespoke,
      compositionSummary: activeCompositionSummary,
    };

    emit(
      96,
      99,
      97,
      99,
      "saving_asset",
      "Saving final asset to workspace…"
    );

    let finalAssetR2Key: string;
    if (planned.resolvedFormat === "pdf_deck") {
      const pdfBuf = await renderWithRateLimitRetry(() =>
        providers.browserRun.renderHtmlToPdf(activeHtml, {
          widthPx: 1080,
          heightPx: 1350,
        })
      );
      finalAssetR2Key = R2_KEYS.postDeckPdf(
        input.workspaceId,
        input.postId,
        specVer
      );
      await providers.storage.putObject({
        key: finalAssetR2Key,
        body: pdfBuf,
        contentType: "application/pdf",
      });
    } else {
      finalAssetR2Key = R2_KEYS.postFinalPng(
        input.workspaceId,
        input.postId,
        specVer
      );
      if (finalPngBuf) {
        await providers.storage.putObject({
          key: finalAssetR2Key,
          body: finalPngBuf,
          contentType: detectImageMimeType(finalPngBuf),
        });
      }
    }

    const transitioned = transitionVisualStatus({
      postId: input.postId,
      workspaceId: input.workspaceId,
      currentStatus: "generating",
      nextStatus: "ready",
      currentVersion: activeVersion,
      expectedVersion: activeVersion,
      actor: "system:job",
      correlationId: getCorrelationId(),
    });

    let saved = updateWorkspacePostById(
      input.workspaceId,
      input.postId,
      (draft) => {
        draft.visualFormat = resolvedFormat;
        draft.visualStatus = transitioned.nextStatus;
        draft.visualSpec = currentSpec;
        draft.visualConceptLabel = describeVisualConcept(
          currentSpec,
          resolvedFormat,
          input.customArtDirection ?? draft.customArtDirection
        );
        draft.brandAssetMode = effectiveAssetMode;
        draft.selectedBrandAssetId =
          selectedBrandAssetMeta?.id ?? requestedAssetId ?? null;
        draft.uploadedMediaDataUrl = null;
        draft.finalAssetR2Key = finalAssetR2Key;
        draft.qcScore = qcScore;
        draft.version = transitioned.nextVersion;
      }
    );

    if (!saved) {
      const recovered: WorkspacePostRecord = {
        ...existing,
        visualFormat: resolvedFormat,
        visualStatus: transitioned.nextStatus,
        visualSpec: currentSpec,
        visualConceptLabel: describeVisualConcept(
          currentSpec,
          resolvedFormat,
          input.customArtDirection ?? existing.customArtDirection
        ),
        uploadedMediaDataUrl: null,
        finalAssetR2Key: finalAssetR2Key,
        qcScore,
        version: Math.max(existing.version + 1, transitioned.nextVersion),
        updatedAtIso: new Date().toISOString(),
      };
      prependWorkspacePost(input.workspaceId, recovered);
      saved = recovered;
    }

    recordUsageLedgerEntry({
      workspaceId: input.workspaceId,
      metric: "visual_generated",
      quantity: 1,
      idempotencyKey: `visual:${input.workspaceId}:${input.postId}:v${transitioned.nextVersion}`,
    });

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: {
        postId: input.postId,
        visualStatus: "ready",
        visualFormat: planned.resolvedFormat,
      },
    });

    return saved;
  } catch (err) {
    // Engineering Rule 9: NEVER block a post on a visual failure; degrade cleanly to degraded_text_only!
    logger.warn(
      { err, postId: input.postId },
      "Visual pipeline failed; degrading cleanly to degraded_text_only"
    );
    const degraded = transitionVisualStatus({
      postId: input.postId,
      workspaceId: input.workspaceId,
      currentStatus: "generating",
      nextStatus: "degraded_text_only",
      currentVersion: activeVersion,
      expectedVersion: activeVersion,
      actor: "system:job",
      correlationId: getCorrelationId(),
    });

    const saved = updateWorkspacePostById(
      input.workspaceId,
      input.postId,
      (draft) => {
        draft.visualStatus = degraded.nextStatus;
        draft.version = degraded.nextVersion;
      }
    );

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: {
        postId: input.postId,
        visualStatus: "degraded_text_only",
      },
    });
    return saved;
  }
}

export interface InspirationPostRemixInput {
  author: string;
  fullText: string;
  media?: InspirationMediaCard;
  usePostFormat: boolean;
  useImageStyle: boolean;
  customTopic?: string;
}

export async function runPostGenerateWorkflow(input: {
  workspaceId: string;
  postType: GuidedPostType;
  topic: string;
  proof?: string;
  voiceStyleId?: string;
  brandBlend: boolean;
  requestedVisualFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  customArtDirection?: string;
  brandAssetMode?: "none" | "auto" | "selected";
  selectedBrandAssetId?: string | null;
  inspirationRemix?: InspirationPostRemixInput;
  onProgress?: (evt: PostPipelineProgressEvent) => void;
}): Promise<WorkspacePostRecord> {
  const providers = getProviders();

  input.onProgress?.({
    percent: 8,
    nextCeiling: 16,
    stage: "loading_context",
    label: "Loading your Brain, Brand DNA & voice…",
  });

  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });

  const activeStyle =
    core.styles.find((s) => s.id === (input.voiceStyleId ?? core.activeStyleId)) ??
    core.styles[0];
  const effectiveBrandBlend =
    Boolean(input.brandBlend) && core.brand.companyBrandEnabled;

  const remix = input.inspirationRemix;
  const userTypedTopic = remix ? remix.customTopic?.trim() ?? "" : input.topic.trim();
  const refOpeningLine = remix
    ? (remix.fullText.split("\n").find((l) => l.trim().length > 0) ?? remix.author)
        .trim()
        .slice(0, 180)
    : "";
  const effectiveTopic =
    userTypedTopic.length >= 3
      ? userTypedTopic
      : remix
        ? effectiveBrandBlend && core.brand.brandName.trim()
          ? `Adapt this insight for ${core.brand.brandName.trim()}: ${refOpeningLine}`.slice(
              0,
              240
            )
          : `My own perspective on: ${refOpeningLine}`.slice(0, 240)
        : input.topic;

  const visualStylePlan =
    remix && remix.useImageStyle && remix.media
      ? buildInspirationVisualStyleDirective(remix.media)
      : null;

  const effectiveVisualFormat: "auto" | Exclude<VisualFormat, "custom_upload"> =
    visualStylePlan
      ? visualStylePlan.resolvedFormat
      : input.requestedVisualFormat;

  const effectiveCustomArtDirection =
    input.customArtDirection?.trim() ||
    (visualStylePlan ? visualStylePlan.shortDirection : undefined);

  input.onProgress?.({
    percent: 18,
    nextCeiling: 36,
    stage: "writing_copy",
    label: `Writing LinkedIn post in ${activeStyle?.name ?? "your voice"}…`,
  });

  const assembled = await assembleSixLayerCaption({
    gateway: providers.llmGateway,
    workspaceId: input.workspaceId,
    postType: input.postType,
    topic: effectiveTopic,
    proof: input.proof,
    authorDisplayName: core.brain.displayName,
    authorHeadline: core.brain.headline,
    authorBio: core.brain.bio,
    activeGoals: core.brain.activeGoals,
    brainStories: core.brain.stories,
    voiceStyleName: activeStyle?.name ?? "My own voice",
    voiceHooks: activeStyle?.hooks ?? [],
    voiceRhythm: activeStyle?.rhythm ?? [],
    voiceExemplars: [core.brain.exemplar1, core.brain.exemplar2].filter(
      (ex) => Boolean(ex && ex.trim().length > 0)
    ),
    ...(remix
      ? {
          inspirationReference: {
            author: remix.author,
            fullText: remix.fullText,
            usePostFormat: remix.usePostFormat,
            ...(userTypedTopic.length >= 3
              ? { userCustomTopic: userTypedTopic }
              : {}),
          },
        }
      : {}),
    brandBlend: effectiveBrandBlend,
    brandName: core.brand.brandName,
    brandOneLiner: core.brand.categoryOneLiner,
    brandWhyNow: core.brand.whyNow,
    brandElevatorPitch: core.brand.elevatorPitch,
    brandWebsiteUrl: core.brand.websiteUrl,
    brandFirstCommentCta: core.brand.firstCommentCtas,
    bannedPhrases: core.brain.bannedPhrases,
    performanceMemory: core.brain.performanceMemory,
  });

  const postId = randomUUID();
  const nowIso = new Date().toISOString();
  const storedTopic = (assembled.draft.hook || effectiveTopic).slice(0, 180);
  const created: WorkspacePostRecord = {
    id: postId,
    workspaceId: input.workspaceId,
    status: "draft",
    statusLabel: "Draft",
    sourceKind: "guided",
    postType: input.postType,
    topic: remix ? storedTopic : input.topic,
    proof: input.proof ?? "",
    voiceStyleId: activeStyle?.id ?? "own",
    voiceName: activeStyle?.name ?? "My own voice",
    brandBlendUsed: effectiveBrandBlend,
    bodyText: assembled.draft.fullBodyText,
    firstCommentText: assembled.draft.suggestedFirstComment ?? "",
    autoFirstComment: Boolean(assembled.draft.suggestedFirstComment),
    scheduledForIso: null,
    visualFormat:
      effectiveVisualFormat === "none" ? "none" : "single",
    visualStatus:
      effectiveVisualFormat === "none" ? "none" : "queued",
    visualSpec: null,
    visualConceptLabel:
      effectiveVisualFormat === "none"
        ? "Text-only post"
        : "Generating Native 4:5 visual…",
    customArtDirection: effectiveCustomArtDirection ?? "",
    ...(input.brandAssetMode ? { brandAssetMode: input.brandAssetMode } : {}),
    ...(input.selectedBrandAssetId !== undefined
      ? { selectedBrandAssetId: input.selectedBrandAssetId }
      : {}),
    uploadedMediaDataUrl: null,
    finalAssetR2Key: null,
    qcScore: null,
    version: 1,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  prependWorkspacePost(input.workspaceId, created);

  if (effectiveVisualFormat === "none") {
    input.onProgress?.({
      percent: 92,
      nextCeiling: 99,
      stage: "saving_post",
      label: "Saving draft to workspace…",
      postId,
      partialHook: assembled.draft.hook,
    });
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: { postId, status: "draft", visualStatus: "none" },
    });
    return created;
  }

  input.onProgress?.({
    percent: 38,
    nextCeiling: 50,
    stage: "caption_ready",
    label: "Caption ready · Planning editorial visual…",
    postId,
    partialHook: assembled.draft.hook,
  });

  const withVisual = await runVisualGenerateWorkflow({
    workspaceId: input.workspaceId,
    postId,
    requestedFormat: effectiveVisualFormat,
    customArtDirection: effectiveCustomArtDirection,
    ...(visualStylePlan
      ? {
          referenceVisualStyle: {
            kind: visualStylePlan.kind,
            layoutDirective: visualStylePlan.layoutDirective,
            forceNeedsAiPlate: visualStylePlan.forceNeedsAiPlate,
          },
        }
      : {}),
    brandAssetMode: input.brandAssetMode,
    selectedBrandAssetId: input.selectedBrandAssetId,
    fromPostGenerate: true,
    onProgress: input.onProgress,
  });

  return withVisual ?? created;
}

export function buildIdeaContextKey(input: {
  ws: WorkspaceCoreState;
  voiceStyleId: string;
  brandBlend: boolean;
}): string {
  const brandSig = input.brandBlend && input.ws.brand.companyBrandEnabled
    ? `${input.ws.brand.brandName}|${input.ws.brand.websiteUrl}|${input.ws.brand.categoryOneLiner.slice(0, 60)}`
    : "personal-only";
  const brainSig = `${input.ws.brain.headline.slice(0, 40)}|${input.ws.brain.stories.length}`;
  const perfSig =
    input.ws.brain.performanceMemory?.enabled !== false &&
    input.ws.brain.performanceMemory?.learningFingerprint
      ? input.ws.brain.performanceMemory.learningFingerprint.slice(0, 12)
      : "no-perf";
  return `${input.voiceStyleId}::${brandSig}::${brainSig}::${perfSig}`;
}

export function buildGroundedFallbackIdeas(input: {
  core: WorkspaceCoreState;
  voiceName: string;
  brandBlend: boolean;
  excludeLabels?: string[];
}): PostIdeaSuggestion[] {
  const { core, voiceName, brandBlend } = input;
  const pool: PostIdeaSuggestion[] = [];
  const useBrand = brandBlend && core.brand.companyBrandEnabled;
  const brandName = core.brand.brandName.trim();
  const oneLiner = core.brand.categoryOneLiner.trim();
  const excluded = new Set(
    (input.excludeLabels ?? []).map((l) => l.trim().toLowerCase())
  );

  const storyIdeas: PostIdeaSuggestion[] = core.brain.stories.slice(0, 3).map((story) => ({
    label: story.title.split(/\s+/).slice(0, 4).join(" ").slice(0, 38),
    type: story.category === "Real Win" ? "win" : "story",
    topic: `${story.title} — ${story.lesson}`.slice(0, 220),
    proof: story.detail.slice(0, 180),
  }));

  const takeIdeas: PostIdeaSuggestion[] = core.brain.contrarianTakes
    .slice(0, 2)
    .map((take) => ({
      label:
        take.myth.split(/\s+/).slice(0, 4).join(" ").slice(0, 38) ||
        "Contrarian perspective",
      type: "contrarian",
      topic: `${take.myth} Actually: ${take.stance}`.slice(0, 220),
      proof: "",
    }));

  if (useBrand && brandName) {
    const brandIdeas: PostIdeaSuggestion[] = [
      {
        label: `Why we built ${brandName}`.slice(0, 38),
        type: "story",
        topic: oneLiner
          ? `The exact gap that led us to build ${brandName}: ${oneLiner}`.slice(0, 220)
          : `What surprised us most while building ${brandName}`,
        proof: core.brand.verifiedStats[0]
          ? `${core.brand.verifiedStats[0].metric} — ${core.brand.verifiedStats[0].context}`.slice(0, 180)
          : "",
      },
      {
        label: `Myth in ${brandName}'s industry`.slice(0, 38),
        type: "contrarian",
        topic: oneLiner
          ? `What most teams still get wrong about ${oneLiner.slice(0, 120)}`
          : `One common industry habit we refuse to copy at ${brandName}`,
        proof: "",
      },
      {
        label: `${brandName} behind the scenes`.slice(0, 38),
        type: "bts",
        topic: `An honest look at how we maintain craft and creative direction at ${brandName}`,
        proof: "",
      },
      {
        label: `${brandName} delivery playbook`.slice(0, 38),
        type: "howto",
        topic: `How our team at ${brandName} scopes and ships consistent outcomes for clients`,
        proof: "",
      },
      {
        label: `Client brief to final cut`.slice(0, 38),
        type: "howto",
        topic: `What happens in week one when a client starts working with ${brandName}`,
        proof: core.brand.verifiedStats[1]
          ? `${core.brand.verifiedStats[1].metric} — ${core.brand.verifiedStats[1].context}`.slice(0, 180)
          : "",
      },
      {
        label: `Early lesson at ${brandName}`.slice(0, 38),
        type: "story",
        topic: core.brand.foundingOrigin.trim()
          ? core.brand.foundingOrigin.trim().slice(0, 210)
          : `One early creative risk that shaped how ${brandName} operates today`,
        proof: "",
      },
      {
        label: `What clients actually notice`.slice(0, 38),
        type: "win",
        topic: core.brand.whyNow.trim()
          ? `Why timing matters right now: ${core.brand.whyNow.trim().slice(0, 160)}`
          : `The subtle detail clients bring up months after shipping with ${brandName}`,
        proof: "",
      },
      {
        label: `Inside our quality bar`.slice(0, 38),
        type: "bts",
        topic: core.brand.elevatorPitch.trim()
          ? `How we deliver: ${core.brand.elevatorPitch.trim().slice(0, 175)}`
          : `What we say no to at ${brandName} even when a deadline is tight`,
        proof: "",
      },
    ];
    // Lead with brand ideas interleaved with brain stories/contrarian takes so brand mentions appear immediately
    pool.push(
      brandIdeas[0]!,
      brandIdeas[1]!,
      ...(storyIdeas[0] ? [storyIdeas[0]] : []),
      brandIdeas[2]!,
      brandIdeas[3]!,
      ...(takeIdeas[0] ? [takeIdeas[0]] : []),
      ...brandIdeas.slice(4),
      ...storyIdeas.slice(1),
      ...takeIdeas.slice(1)
    );
  } else {
    const focus =
      core.brain.headline.trim() ||
      core.brain.currentChapter.trim() ||
      core.brain.bio.trim();
    pool.push(
      ...storyIdeas.slice(0, 2),
      ...takeIdeas.slice(0, 1),
      {
        label: "Lesson from this week",
        type: "story",
        topic: focus
          ? `A real lesson from my current work (${focus.slice(0, 110)}) written in ${voiceName}`
          : `One unexpected lesson from my work this week that changed how I operate`,
        proof: "",
      },
      {
        label: "Unpopular view in my field",
        type: "contrarian",
        topic: `An industry habit almost everyone copies that rarely works in real life`,
        proof: "",
      },
      {
        label: "3-step practical breakdown",
        type: "howto",
        topic: `How I break down a recurring problem in my day-to-day work in 3 clear steps`,
        proof: "",
      },
      {
        label: "Behind the scenes",
        type: "bts",
        topic: `A real trade-off I made this week and why I chose the simpler route`,
        proof: "",
      },
      {
        label: "Hard-earned craft shift",
        type: "story",
        topic: `Something I believed two years ago in my craft that I completely reversed on`,
        proof: "",
      },
      {
        label: "Client call turning point",
        type: "win",
        topic: `The exact question on a client conversation this week that unlocked clarity`,
        proof: "",
      },
      {
        label: "What I stopped doing",
        type: "contrarian",
        topic: `A busywork ritual I dropped this quarter and what improved right away`,
        proof: "",
      },
      {
        label: "Checklist before shipping",
        type: "howto",
        topic: `My 4-point final check before calling any project ready to deliver`,
        proof: "",
      },
      ...storyIdeas.slice(2),
      ...takeIdeas.slice(1)
    );
  }

  const unseen = pool.filter(
    (item) => item.label && !excluded.has(item.label.trim().toLowerCase())
  );
  const topLearnedType =
    core.brain.performanceMemory?.enabled !== false
      ? core.brain.performanceMemory?.bestPostTypes[0]
      : undefined;
  const orderedUnseen = topLearnedType
    ? [
        ...unseen.filter((item) => item.type === topLearnedType).slice(0, 1),
        ...unseen.filter(
          (item) =>
            item !==
            unseen.find((candidate) => candidate.type === topLearnedType)
        ),
      ]
    : unseen;
  const picked = [...orderedUnseen];
  for (const item of pool) {
    if (picked.length >= 4) break;
    if (!picked.some((x) => x.label.toLowerCase() === item.label.toLowerCase())) {
      picked.push(item);
    }
  }
  return picked.slice(0, 4);
}

export async function runSuggestPostIdeasWorkflow(input: {
  workspaceId: string;
  voiceStyleId?: string;
  brandBlend: boolean;
  excludeLabels?: string[];
  forceRefresh?: boolean;
}): Promise<{
  ideas: PostIdeaSuggestion[];
  contextKey: string;
  fromCache: boolean;
}> {
  const providers = getProviders();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });

  const resolvedVoiceId = input.voiceStyleId || core.activeStyleId || "own";
  const activeStyle =
    core.styles.find((s) => s.id === resolvedVoiceId) ?? core.styles[0];
  const effectiveBrandBlend =
    Boolean(input.brandBlend) && core.brand.companyBrandEnabled;
  const contextKey = buildIdeaContextKey({
    ws: core,
    voiceStyleId: activeStyle?.id ?? resolvedVoiceId,
    brandBlend: effectiveBrandBlend,
  });

  if (
    !input.forceRefresh &&
    (!input.excludeLabels || input.excludeLabels.length === 0) &&
    core.suggestedIdeas &&
    core.suggestedIdeas.contextKey === contextKey &&
    core.suggestedIdeas.items.length > 0
  ) {
    return {
      ideas: core.suggestedIdeas.items,
      contextKey,
      fromCache: true,
    };
  }

  const brandDocsExcerpt = Object.values(core.brand.brandDocs)
    .join("\n\n")
    .slice(0, 1400);

  let ideas: PostIdeaSuggestion[];
  try {
    const res = await generateBrandVoicePostIdeas({
      gateway: providers.llmGateway,
      workspaceId: input.workspaceId,
      brandBlend: effectiveBrandBlend,
      brandName: core.brand.brandName,
      brandWebsiteUrl: core.brand.websiteUrl,
      brandOneLiner: core.brand.categoryOneLiner,
      brandWhyNow: core.brand.whyNow,
      brandElevatorPitch: core.brand.elevatorPitch,
      brandFoundingOrigin: core.brand.foundingOrigin,
      brandDocsExcerpt,
      verifiedStats: core.brand.verifiedStats,
      authorDisplayName: core.brain.displayName,
      authorHeadline: core.brain.headline,
      authorBio: core.brain.bio,
      currentChapter: core.brain.currentChapter,
      activeGoals: core.brain.activeGoals,
      pillars: core.brain.pillars,
      stories: core.brain.stories,
      contrarianTakes: core.brain.contrarianTakes,
      voiceStyleName: activeStyle?.name ?? "My own voice",
      voiceTag: activeStyle?.tag ?? "",
      voiceHooks: activeStyle?.hooks ?? [],
      voiceRhythm: activeStyle?.rhythm ?? [],
      excludeLabels: input.excludeLabels ?? [],
      performanceMemory: core.brain.performanceMemory,
    });
    ideas = res.ideas;
    if (ideas.length === 0) {
      ideas = buildGroundedFallbackIdeas({
        core,
        voiceName: activeStyle?.name ?? "My own voice",
        brandBlend: effectiveBrandBlend,
        excludeLabels: input.excludeLabels,
      });
    }
  } catch (err) {
    logger.warn(
      { err, workspaceId: input.workspaceId },
      "Brand/voice idea suggestion LLM failed; falling back to grounded workspace context"
    );
    ideas = buildGroundedFallbackIdeas({
      core,
      voiceName: activeStyle?.name ?? "My own voice",
      brandBlend: effectiveBrandBlend,
      excludeLabels: input.excludeLabels,
    });
  }

  updateWorkspaceCoreState(input.workspaceId, (draft) => {
    draft.suggestedIdeas = {
      contextKey,
      generatedAtIso: new Date().toISOString(),
      items: ideas,
    };
  });

  return {
    ideas,
    contextKey,
    fromCache: false,
  };
}
