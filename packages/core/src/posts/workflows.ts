import { randomUUID } from "node:crypto";
import {
  assembleSixLayerCaption,
  planAutonomousVisualSpec,
  type GuidedPostType,
} from "@brandtopost/ai";
import { R2_KEYS } from "@brandtopost/config";
import type { VisualFormat, VisualSpec } from "@brandtopost/contracts";
import {
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  prependWorkspacePost,
  recordUsageLedgerEntry,
  updateWorkspacePostById,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
} from "@brandtopost/providers";
import {
  applyVisualQcFixAction,
  compileVisualSpecToHtml,
  computeHexLuminance,
  solveContinuousSlidePlacement,
} from "@brandtopost/render";
import { evaluateVisualQuotaForWorkspace } from "../billing/workflows";
import { transitionVisualStatus } from "../state-machines";

const logger = createLogger("packages/core:posts");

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
}): Promise<WorkspacePostRecord | null> {
  const providers = getProviders();
  const posts = getOrCreateWorkspacePosts(input.workspaceId);
  const existing = posts.find((p) => p.id === input.postId);
  if (!existing) {
    return null;
  }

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
      fullName: "Arjun Mehta",
    });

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
    let currentSpec: VisualSpec = planned.spec;
    const plateDataUrlsBySlide: Record<number, string> = {};
    const specVer = 1;

    // Stage 4 + 5: Generate clean text-free AI plate when needed & solve continuous placement
    const needsAiPlate =
      currentSpec.visualFamily === "editorial_still_life" ||
      currentSpec.visualFamily === "ink_sketch";

    if (needsAiPlate && currentSpec.slides[0]) {
      const coverSlide = currentSpec.slides[0];
      const platePrompt =
        coverSlide.cleanPlatePrompt ??
        `Editorial ${currentSpec.visualFamily.replace(/_/g, " ")} metaphor for: ${existing.topic}`;

      const plate = await providers.imagePlate.generateCleanPlate({
        prompt: platePrompt,
        aspectRatio: "4:5",
        correlationId: getCorrelationId(),
      });

      const plateKey = R2_KEYS.postPlatePng(
        input.workspaceId,
        input.postId,
        specVer
      );
      await providers.storage.putObject({
        key: plateKey,
        body: plate.pngBuffer,
        contentType: "image/png",
      });

      plateDataUrlsBySlide[0] = `data:image/png;base64,${plate.pngBuffer.toString(
        "base64"
      )}`;

      const saliency = await providers.vision.analyzePlateSaliency(
        plate.pngBuffer
      );
      const bgLum = computeHexLuminance(currentSpec.palette.paperHex);
      const solved = solveContinuousSlidePlacement({
        saliency,
        measuredZoneLuminance: bgLum,
        brandBlendUsed: currentSpec.brandBlendUsed,
      });

      currentSpec = {
        ...currentSpec,
        slides: currentSpec.slides.map((s, idx) =>
          idx === 0
            ? {
                ...s,
                cleanPlateR2Key: plateKey,
                layoutMode: solved.layoutMode,
                solvedBox: solved.solvedBox,
                logoCorner: solved.logoCorner,
                textInkHex: solved.textInkHex,
                logoVariant: solved.logoVariant,
              }
            : s
        ),
      };
    }

    // Stage 5 + 6: Render vector HTML -> PNG/PDF + Vision Art-Director QC Gate (>= 8/10, up to 2 fast re-solves)
    let finalPngBuf: Buffer | null = null;
    let qcScore = 9;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const html = compileVisualSpecToHtml(currentSpec, {
        plateDataUrlsBySlide,
        brandLogoDataUrl: core.brand.logoDataUrl,
        brandName: core.brand.brandName,
      });

      finalPngBuf = await providers.browserRun.renderHtmlToPng(html, {
        width: 1080,
        height: 1350,
        deviceScaleFactor: 2,
      });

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

      if (passedQc || qc.fix_action === "none" || attempt === 2) {
        break;
      }

      currentSpec = applyVisualQcFixAction(currentSpec, qc.fix_action);
    }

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
          contentType: "image/png",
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

    const saved = updateWorkspacePostById(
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
}): Promise<WorkspacePostRecord> {
  const providers = getProviders();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });

  const activeStyle =
    core.styles.find((s) => s.id === (input.voiceStyleId ?? core.activeStyleId)) ??
    core.styles[0];
  const effectiveBrandBlend =
    Boolean(input.brandBlend) && core.brand.companyBrandEnabled;

  const assembled = await assembleSixLayerCaption({
    gateway: providers.llmGateway,
    workspaceId: input.workspaceId,
    postType: input.postType,
    topic: input.topic,
    proof: input.proof,
    authorDisplayName: core.brain.displayName,
    authorBio: core.brain.bio,
    activeGoals: core.brain.activeGoals,
    voiceStyleName: activeStyle?.name ?? "My own voice",
    voiceHooks: activeStyle?.hooks ?? [],
    voiceRhythm: activeStyle?.rhythm ?? [],
    brandBlend: effectiveBrandBlend,
    brandName: core.brand.brandName,
    brandOneLiner: core.brand.categoryOneLiner,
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
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: { postId, status: "draft", visualStatus: "none" },
    });
    return created;
  }

  const withVisual = await runVisualGenerateWorkflow({
    workspaceId: input.workspaceId,
    postId,
    requestedFormat: input.requestedVisualFormat,
    customArtDirection: input.customArtDirection,
  });

  return withVisual ?? created;
}
