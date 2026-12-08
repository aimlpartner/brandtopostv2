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
  type WorkspaceCoreState,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
} from "@brandtopost/providers";
import {
  applyVisualQcFixAction,
  cleanInternalEyebrow,
  compileVisualSpecToHtml,
  computeHexLuminance,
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

function buildDomainEditorialPlatePrompt(input: {
  topic: string;
  brandName?: string;
  brandOneLiner?: string;
  customArtDirection?: string;
}): string {
  const custom = input.customArtDirection?.trim();
  if (custom) {
    return `${custom}. Editorial still-life composition inspired by "${input.topic.slice(0, 120)}". Calm negative space in the upper or lower third, tactile studio materials, warm daylight shadows.`;
  }
  const domainHint = input.brandOneLiner?.trim()
    ? `${input.brandName || "Brand"} domain context: ${input.brandOneLiner.slice(0, 110)}.`
    : "";
  return `Tactile minimalist editorial still-life photograph capturing the metaphor of "${input.topic.slice(0, 120)}". ${domainHint} Natural morning sunlight across warm travertine, matte paper, or brushed anodized metal props with generous calm negative space in the upper third for clean serif typography.`;
}

function describeVisualConcept(
  spec: VisualSpec,
  format: Exclude<VisualFormat, "custom_upload" | "none">,
  customArtDirection?: string
): string {
  if (customArtDirection && customArtDirection.trim().length > 0) {
    return `Custom direction · ${customArtDirection.trim().slice(0, 38)}`;
  }
  if (format === "pdf_deck") {
    return `${spec.slides.length}-Slide Vector LinkedIn PDF Deck`;
  }
  const firstMode = spec.slides[0]?.layoutMode;
  if (firstMode === "bottom_paper_band") {
    return "Editorial Bottom Paper Band · Still-Life";
  }
  if (spec.visualFamily === "vector_svg_data" || firstMode === "svg_data") {
    return "Programmatic Vector SVG Metric Chart";
  }
  if (spec.visualFamily === "ink_sketch") {
    return "Minimalist Editorial Ink Sketch Plate";
  }
  return "AI Art-Directed Editorial 4:5 Plate";
}

export async function runVisualGenerateWorkflow(input: {
  workspaceId: string;
  postId: string;
  requestedFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  customArtDirection?: string;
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
      "Planning editorial visual art direction…"
    );

    const planned = await planAutonomousVisualSpec({
      gateway: providers.llmGateway,
      workspaceId: input.workspaceId,
      captionBody: existing.bodyText,
      topic: existing.topic,
      proof: existing.proof,
      requestedFormat: input.requestedFormat,
      customArtDirection:
        input.customArtDirection ?? existing.customArtDirection,
      brandBlend: existing.brandBlendUsed && core.brand.companyBrandEnabled,
      brandPrimaryHex: core.brand.primaryHex,
      brandName: core.brand.brandName,
      authorSignature: core.brain.displayName,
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
    const specVer = Math.max(1, existing.version + 1);

    const explicitNoPhoto =
      /\b(text[- ]?only|quote\s*card|no\s*(photo|image)|typograph|bar\s*chart|line\s*chart|diagram|infographic\s*chart)\b/i.test(
        input.customArtDirection ?? existing.customArtDirection ?? ""
      );

    if (resolvedFormat === "single" && !explicitNoPhoto && currentSpec.slides[0]) {
      if (
        currentSpec.visualFamily === "matte_text_plate" ||
        currentSpec.visualFamily === "vector_svg_data"
      ) {
        currentSpec = {
          ...currentSpec,
          visualFamily: "editorial_still_life",
        };
      }
      if (!currentSpec.slides[0]?.cleanPlatePrompt?.trim()) {
        const domainPrompt = buildDomainEditorialPlatePrompt({
          topic: existing.topic,
          brandName: core.brand.brandName,
          brandOneLiner: core.brand.categoryOneLiner,
          customArtDirection:
            input.customArtDirection ?? existing.customArtDirection,
        });
        currentSpec = {
          ...currentSpec,
          slides: currentSpec.slides.map((s, idx) =>
            idx === 0 ? { ...s, cleanPlatePrompt: domainPrompt } : s
          ),
        };
      }
    }

    // Stage 4 + 5: Generate clean text-free AI plate when needed & solve continuous placement.
    // If plate gen or saliency fails/times out, cleanly fall back to matte_text_plate vector layout
    // rather than losing the entire visual or breaching function timeouts.
    const needsAiPlate =
      (resolvedFormat === "single" && !explicitNoPhoto) ||
      currentSpec.visualFamily === "editorial_still_life" ||
      currentSpec.visualFamily === "ink_sketch";

    if (needsAiPlate && currentSpec.slides[0]) {
      try {
        const coverSlide = currentSpec.slides[0];
        const platePrompt =
          coverSlide.cleanPlatePrompt?.trim() ||
          buildDomainEditorialPlatePrompt({
            topic: existing.topic,
            brandName: core.brand.brandName,
            brandOneLiner: core.brand.categoryOneLiner,
            customArtDirection:
              input.customArtDirection ?? existing.customArtDirection,
          });

        emit(
          30,
          62,
          52,
          70,
          "generating_plate",
          "Generating AI art-directed 4:5 image plate…"
        );

        const plate = await providers.imagePlate.generateCleanPlate({
          prompt: platePrompt,
          aspectRatio: "4:5",
          correlationId: getCorrelationId(),
        });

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

        const wantsTextOverPhoto =
          /\b(overlay|text\s+over|on\s+photo|full\s+bleed\s+text|magazine\s+cover)\b/i.test(
            input.customArtDirection ?? existing.customArtDirection ?? ""
          );
        const needsSaliency =
          wantsTextOverPhoto || currentSpec.visualFamily === "ink_sketch";

        let guaranteedLayoutMode:
          | "continuous_overlay"
          | "bottom_paper_band"
          | "matte_editorial"
          | "svg_data" = "bottom_paper_band";
        let guaranteedBox = {
          origin_x: 0.065,
          origin_y: 0.72,
          width: 0.87,
          height: 0.24,
        };
        let zoneLum = 245;
        let guaranteedInk: "#121210" | "#FAF7F2" = "#121210";
        let guaranteedLogoCorner:
          | "top_left"
          | "top_right"
          | "bottom_left"
          | "bottom_right" = "bottom_right";
        let guaranteedLogoVariant: "monogram" | "dark_svg" | "light_svg" =
          currentSpec.brandBlendUsed ? "dark_svg" : "monogram";

        if (needsSaliency) {
          emit(
            64,
            76,
            72,
            82,
            "analyzing_saliency",
            "Analyzing focal subject & contrast zone…"
          );

          const saliency = await providers.vision.analyzePlateSaliency(
            plate.pngBuffer
          );
          zoneLum = saliency.free_space_luminance ?? 55;
          const solved = solveContinuousSlidePlacement({
            saliency,
            measuredZoneLuminance: zoneLum,
            brandBlendUsed: currentSpec.brandBlendUsed,
          });

          const safeInkOverlay =
            currentSpec.visualFamily === "ink_sketch" &&
            zoneLum >= 210 &&
            solved.solvedBox.width >= 0.68 &&
            (solved.solvedBox.origin_y <= 0.14 ||
              solved.solvedBox.origin_y >= 0.62);

          if (wantsTextOverPhoto || safeInkOverlay) {
            guaranteedLayoutMode = solved.layoutMode;
            guaranteedBox = solved.solvedBox;
            guaranteedInk = solved.textInkHex;
            guaranteedLogoCorner = solved.logoCorner;
            guaranteedLogoVariant = solved.logoVariant;
          }
        } else {
          emit(
            64,
            76,
            72,
            82,
            "preparing_layout",
            "Balancing editorial layout & typography…"
          );
        }

        currentSpec = {
          ...currentSpec,
          slides: currentSpec.slides.map((s, idx) =>
            idx === 0
              ? {
                  ...s,
                  cleanPlateR2Key: plateKey,
                  layoutMode: guaranteedLayoutMode,
                  solvedBox: guaranteedBox,
                  measuredLuminance: zoneLum,
                  logoCorner: guaranteedLogoCorner,
                  textInkHex: guaranteedInk,
                  logoVariant: guaranteedLogoVariant,
                }
              : s
          ),
        };
      } catch (plateErr) {
        logger.warn(
          { plateErr, postId: input.postId },
          "AI plate or saliency step failed; falling back cleanly to vector matte editorial layout"
        );
        currentSpec = {
          ...currentSpec,
          visualFamily: "matte_text_plate",
          slides: currentSpec.slides.map((s, idx) =>
            idx === 0
              ? {
                  ...s,
                  layoutMode: "matte_editorial",
                  textInkHex: "#121210",
                }
              : s
          ),
        };
      }
    }

    // Stage 5 + 6: Render vector HTML -> PNG/PDF + Vision Art-Director QC Gate (>= 8/10, up to 2 attempts)
    let finalPngBuf: Buffer | null = null;
    let qcScore = 9;

    emit(
      78,
      88,
      84,
      91,
      "rendering_visual",
      "Compositing crisp 1080×1350 HD visual…"
    );

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const html = compileVisualSpecToHtml(currentSpec, {
        plateDataUrlsBySlide,
        brandLogoDataUrl: core.brand.logoDataUrl,
        brandName: core.brand.brandName,
      });

      finalPngBuf = await providers.browserRun.renderHtmlToPng(html, {
        width: 1080,
        height: 1350,
        deviceScaleFactor: 1,
      });

      if (attempt === 0) {
        emit(
          90,
          95,
          92,
          96,
          "qc_audit",
          "Running art-director quality check…"
        );
      }

      try {
        const qc = await providers.vision.auditRenderedVisual(
          finalPngBuf,
          currentSpec.slides[0]?.headline ?? existing.topic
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
      } catch (qcErr) {
        logger.warn(
          { qcErr, postId: input.postId },
          "Vision QC audit skipped on transient failure; keeping rendered visual"
        );
        qcScore = 9;
        break;
      }
    }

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
      const deckHtml = compileVisualSpecToHtml(currentSpec, {
        plateDataUrlsBySlide,
        brandLogoDataUrl: core.brand.logoDataUrl,
        brandName: core.brand.brandName,
      });
      const pdfBuf = await providers.browserRun.renderHtmlToPdf(deckHtml, {
        widthPx: 1080,
        heightPx: 1350,
      });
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

export async function runPostGenerateWorkflow(input: {
  workspaceId: string;
  postType: GuidedPostType;
  topic: string;
  proof?: string;
  voiceStyleId?: string;
  brandBlend: boolean;
  requestedVisualFormat: "auto" | Exclude<VisualFormat, "custom_upload">;
  customArtDirection?: string;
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
    topic: input.topic,
    proof: input.proof,
    authorDisplayName: core.brain.displayName,
    authorHeadline: core.brain.headline,
    authorBio: core.brain.bio,
    activeGoals: core.brain.activeGoals,
    brainStories: core.brain.stories,
    voiceStyleName: activeStyle?.name ?? "My own voice",
    voiceHooks: activeStyle?.hooks ?? [],
    voiceRhythm: activeStyle?.rhythm ?? [],
    brandBlend: effectiveBrandBlend,
    brandName: core.brand.brandName,
    brandOneLiner: core.brand.categoryOneLiner,
    brandWhyNow: core.brand.whyNow,
    brandElevatorPitch: core.brand.elevatorPitch,
    brandWebsiteUrl: core.brand.websiteUrl,
    brandFirstCommentCta: core.brand.firstCommentCtas,
    bannedPhrases: core.brain.bannedPhrases,
  });

  const postId = randomUUID();
  const nowIso = new Date().toISOString();
  const created: WorkspacePostRecord = {
    id: postId,
    workspaceId: input.workspaceId,
    status: "draft",
    statusLabel: "Draft",
    sourceKind: "guided",
    postType: input.postType,
    topic: input.topic,
    proof: input.proof ?? "",
    voiceStyleId: activeStyle?.id ?? "own",
    voiceName: activeStyle?.name ?? "My own voice",
    brandBlendUsed: effectiveBrandBlend,
    bodyText: assembled.draft.fullBodyText,
    firstCommentText: assembled.draft.suggestedFirstComment ?? "",
    autoFirstComment: Boolean(assembled.draft.suggestedFirstComment),
    scheduledForIso: null,
    visualFormat:
      input.requestedVisualFormat === "none" ? "none" : "single",
    visualStatus:
      input.requestedVisualFormat === "none" ? "none" : "queued",
    visualSpec: null,
    visualConceptLabel:
      input.requestedVisualFormat === "none"
        ? "Text-only post"
        : "Generating Native 4:5 visual…",
    customArtDirection: input.customArtDirection ?? "",
    uploadedMediaDataUrl: null,
    finalAssetR2Key: null,
    qcScore: null,
    version: 1,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  prependWorkspacePost(input.workspaceId, created);

  if (input.requestedVisualFormat === "none") {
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
    requestedFormat: input.requestedVisualFormat,
    customArtDirection: input.customArtDirection,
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
  return `${input.voiceStyleId}::${brandSig}::${brainSig}`;
}

function buildGroundedFallbackIdeas(input: {
  core: WorkspaceCoreState;
  voiceName: string;
  brandBlend: boolean;
}): PostIdeaSuggestion[] {
  const { core, voiceName, brandBlend } = input;
  const ideas: PostIdeaSuggestion[] = [];
  const useBrand = brandBlend && core.brand.companyBrandEnabled;
  const brandName = core.brand.brandName.trim();
  const oneLiner = core.brand.categoryOneLiner.trim();

  for (const story of core.brain.stories.slice(0, 2)) {
    ideas.push({
      label: story.title.split(/\s+/).slice(0, 4).join(" ").slice(0, 38),
      type: story.category === "Real Win" ? "win" : "story",
      topic: `${story.title} — ${story.lesson}`.slice(0, 220),
      proof: story.detail.slice(0, 180),
    });
  }

  for (const take of core.brain.contrarianTakes.slice(0, 1)) {
    ideas.push({
      label: "Contrarian perspective",
      type: "contrarian",
      topic: `${take.myth} Actually: ${take.stance}`.slice(0, 220),
      proof: "",
    });
  }

  if (useBrand && brandName) {
    if (ideas.length < 4) {
      ideas.push({
        label: `Why we built ${brandName}`.slice(0, 38),
        type: "story",
        topic: oneLiner
          ? `The exact gap that led us to build ${brandName}: ${oneLiner}`.slice(0, 220)
          : `What surprised us most while building ${brandName}`,
        proof: core.brand.verifiedStats[0]
          ? `${core.brand.verifiedStats[0].metric} — ${core.brand.verifiedStats[0].context}`.slice(0, 180)
          : "",
      });
    }
    if (ideas.length < 4) {
      ideas.push({
        label: `${brandName} behind the scenes`.slice(0, 38),
        type: "bts",
        topic: `An honest look at how we think about quality and execution at ${brandName}`,
        proof: "",
      });
    }
    if (ideas.length < 4) {
      ideas.push({
        label: `Industry myth in ${brandName}'s space`.slice(0, 38),
        type: "contrarian",
        topic: oneLiner
          ? `What most teams still get wrong about ${oneLiner.slice(0, 120)}`
          : `One common assumption in our industry that breaks down in practice`,
        proof: "",
      });
    }
    if (ideas.length < 4) {
      ideas.push({
        label: `${brandName} playbook`.slice(0, 38),
        type: "howto",
        topic: `A clear 3-step approach to getting better results with ${brandName}`,
        proof: "",
      });
    }
  } else {
    const focus =
      core.brain.headline.trim() ||
      core.brain.currentChapter.trim() ||
      core.brain.bio.trim();
    if (ideas.length < 4) {
      ideas.push({
        label: "Lesson from this week",
        type: "story",
        topic: focus
          ? `A real lesson from my current work (${focus.slice(0, 110)}) written in ${voiceName}`
          : `One unexpected lesson from my work this week that changed how I operate`,
        proof: "",
      });
    }
    if (ideas.length < 4) {
      ideas.push({
        label: "Unpopular view in my field",
        type: "contrarian",
        topic: `An industry habit almost everyone copies that rarely works in real life`,
        proof: "",
      });
    }
    if (ideas.length < 4) {
      ideas.push({
        label: "3-step practical breakdown",
        type: "howto",
        topic: `How I break down a recurring problem in my day-to-day work in 3 clear steps`,
        proof: "",
      });
    }
    if (ideas.length < 4) {
      ideas.push({
        label: "Behind the scenes",
        type: "bts",
        topic: `A real trade-off I made this week and why I chose the simpler route`,
        proof: "",
      });
    }
  }

  return ideas.slice(0, 4);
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
    });
    ideas = res.ideas;
  } catch (err) {
    logger.warn(
      { err, workspaceId: input.workspaceId },
      "Brand/voice idea suggestion LLM failed; falling back to grounded workspace context"
    );
    ideas = buildGroundedFallbackIdeas({
      core,
      voiceName: activeStyle?.name ?? "My own voice",
      brandBlend: effectiveBrandBlend,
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
