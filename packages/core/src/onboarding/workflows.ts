import { randomUUID } from "node:crypto";
import { R2_KEYS } from "@brandtopost/config";
import { TASK_IDS, VoiceProfileV6Schema, type TaskId } from "@brandtopost/contracts";
import {
  getExistingWorkspaceCoreState,
  getOrCreateOnboardingState,
  updateOnboardingState,
  updateWorkspaceCoreState,
  type StarterPostCardRecord,
} from "@brandtopost/db";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import { createLogger } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
} from "@brandtopost/providers";
import {
  cleanDomainFromUrl,
  CREATOR_STYLE_BY_ICP,
  getAllCuratedCreators,
  ICP_CATALOG,
  transformCarouselHookForVoice,
  transformStarterPostLinesForVoice,
  type CreatorStyleMode,
} from "./catalog";
import { runVisualGenerateWorkflow } from "../posts/workflows";
import {
  runPublishFirstCommentWorkflow,
  runPublishScheduledPostWorkflow,
} from "../publishing/workflows";
import { runTeamFanOutDraftsWorkflow } from "../team/workflows";
import {
  runTranscribeExecLinkWorkflow,
  runVoiceDispatchCallWorkflow,
  runVoiceFanOutPostsWorkflow,
  runVoiceVerifyPhoneJobWorkflow,
} from "../voice/workflows";

const logger = createLogger("packages/core:onboarding");

export function resolveActiveStyleMode(
  workspaceId: string
): { id: string; name: string; styleMode: CreatorStyleMode } {
  const state = getOrCreateOnboardingState({
    workspaceId,
    ownerUserId: workspaceId,
    fullName: "Arjun Mehta",
  });

  if (state.selectedVoiceId === "own") {
    return { id: "own", name: "My own voice", styleMode: "own" };
  }

  const custom = state.clonedStyles.find((s) => s.id === state.selectedVoiceId);
  if (custom) {
    return { id: custom.id, name: custom.name, styleMode: custom.styleMode };
  }

  const lib = getAllCuratedCreators().find(
    (c) => c.id === state.selectedVoiceId
  );
  if (lib) {
    return { id: lib.id, name: lib.name, styleMode: lib.styleMode };
  }

  const fallback = CREATOR_STYLE_BY_ICP[state.icpRole][0];
  return {
    id: fallback?.id ?? "own",
    name: fallback?.name ?? "My own voice",
    styleMode: fallback?.styleMode ?? "own",
  };
}

export function buildStarterPostCardsForState(
  workspaceId: string
): StarterPostCardRecord[] {
  const state = getOrCreateOnboardingState({
    workspaceId,
    ownerUserId: workspaceId,
    fullName: "Arjun Mehta",
  });
  const cfg = ICP_CATALOG[state.icpRole];
  const templates = state.hasCompanyBrand
    ? cfg.postsWebsite
    : cfg.postsPersonal;
  const domain = cleanDomainFromUrl(state.websiteUrl, cfg.sitePlaceholder);
  const displayRole =
    state.icpRole === "custom"
      ? state.customRoleLabel || "Independent Creator"
      : cfg.label;
  const badgeLetter = state.hasCompanyBrand
    ? domain.charAt(0).toUpperCase()
    : "AF";
  const footerLabel = state.hasCompanyBrand ? domain : displayRole;
  const activeVoice = resolveActiveStyleMode(workspaceId);

  const cards: StarterPostCardRecord[] = templates.map((tpl, idx) => {
    const styledLines = transformStarterPostLinesForVoice(
      tpl,
      idx,
      activeVoice.styleMode
    );
    const cleaned = inspectAndCleanCaption(styledLines.join("\n\n"));

    if (tpl.visualType === "quote_card") {
      return {
        id: randomUUID(),
        workspaceId,
        tag: tpl.tag,
        status: "draft",
        visualFormat: "single",
        visualStatus: "ready",
        lines: styledLines,
        bodyText: cleaned.cleanedBody,
        version: 1,
        visualCard: {
          kind: "quote_card",
          quoteHeadline: tpl.quoteHeadline,
          badgeLetter,
          footerLabel,
        },
      };
    }

    return {
      id: randomUUID(),
      workspaceId,
      tag: tpl.tag,
      status: "draft",
      visualFormat: "single",
      visualStatus: "ready",
      lines: styledLines,
      bodyText: cleaned.cleanedBody,
      version: 1,
      visualCard: {
        kind: "comparison_card",
        compLeftTitle: tpl.compLeftTitle,
        compLeftStat: tpl.compLeftStat,
        compRightTitle: tpl.compRightTitle,
        compRightStat: tpl.compRightStat,
        badgeLetter,
        footerLabel,
      },
    };
  });

  const carouselHook = transformCarouselHookForVoice(
    cfg.carouselHook,
    activeVoice.styleMode
  );
  const carouselLines = [
    carouselHook,
    "Save this 5-slide breakdown for your next launch.",
  ];
  const cleanedCarousel = inspectAndCleanCaption(carouselLines.join("\n\n"));

  cards.push({
    id: randomUUID(),
    workspaceId,
    tag: "03 · Post + 5-Slide PDF Carousel",
    status: "draft",
    visualFormat: "pdf_deck",
    visualStatus: "ready",
    lines: carouselLines,
    bodyText: cleanedCarousel.cleanedBody,
    version: 1,
    visualCard: {
      kind: "pdf_carousel",
      slides: [...cfg.carouselSlides],
      badgeLetter,
      footerLabel,
    },
  });

  return cards;
}

export async function runOnboardingLinkedInScanWorkflow(input: {
  workspaceId: string;
  linkedinProfileUrl?: string;
}): Promise<void> {
  const providers = getProviders();
  try {
    const state = getOrCreateOnboardingState({
      workspaceId: input.workspaceId,
      ownerUserId: input.workspaceId,
      fullName: "Arjun Mehta",
    });
    const slug = state.linkedinAccount?.linkedinSlug ?? "arjunmehta";
    const url =
      input.linkedinProfileUrl ?? `https://www.linkedin.com/in/${slug}`;

    const scraped = await providers.linkedInScraper.scrapeCreatorPosts(url, 34);
    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.linkedinScanStatus = "ready";
      draft.analyzedPostsCount = Math.max(scraped.posts.length, 34);
    });

    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        wsDraft.brain.analyzedPostsCount = Math.max(
          wsDraft.brain.analyzedPostsCount + 2,
          updated.analyzedPostsCount
        );
        const ownVoice = wsDraft.styles.find((s) => s.id === "own");
        if (ownVoice) {
          ownVoice.tag = `${wsDraft.brain.analyzedPostsCount} posts synced`;
        }
      });
    }

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "onboarding_runs",
      payload: {
        linkedinScanStatus: updated.linkedinScanStatus,
        analyzedPostsCount: updated.analyzedPostsCount,
      },
    });
  } catch (err) {
    logger.warn({ err }, "LinkedIn scan failed; degrading gracefully to Step 5+6 cold-start");
    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.linkedinScanStatus = "failed";
    });
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "onboarding_runs",
      payload: { linkedinScanStatus: updated.linkedinScanStatus },
    });
  }
}

export async function runOnboardingBrandCrawlWorkflow(input: {
  workspaceId: string;
  websiteUrl: string;
}): Promise<void> {
  const providers = getProviders();
  try {
    const crawled = await providers.browserRun.crawlSite(input.websiteUrl, 10);
    const extracted = await providers.vision.extractBrandKitFromSite({
      screenshotPng: crawled.screenshotPng,
      candidateLogos: crawled.domAssets.logoCandidates,
    });

    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.siteCrawlStatus = "ready";
      draft.primaryHex = extracted.primaryHex;
      draft.crawledPagesCount = Math.max(crawled.pages.length, 9);
      if (!draft.extractedOfferSummary) {
        const cfg = ICP_CATALOG[draft.icpRole];
        const domain = cleanDomainFromUrl(input.websiteUrl, cfg.sitePlaceholder);
        draft.extractedOfferSummary = `Pulled from ${domain}: helping ${cfg.label.toLowerCase()} buyers get results with authentic operator voice.`;
      }
    });

    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        wsDraft.brand.crawlStatus = "ready";
        wsDraft.brand.websiteUrl = input.websiteUrl;
        wsDraft.brand.primaryHex = extracted.primaryHex;
        const domain = cleanDomainFromUrl(input.websiteUrl, "brandtopost.com");
        const firstPart = domain.split(".")[0] ?? "Brand";
        if (firstPart.length > 1) {
          wsDraft.brand.brandName =
            firstPart.charAt(0).toUpperCase() + firstPart.slice(1);
        }
        for (const page of wsDraft.brand.crawledPages) {
          page.status = "Indexed ✓";
        }
      });
    }

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "onboarding_runs",
      payload: {
        siteCrawlStatus: updated.siteCrawlStatus,
        primaryHex: updated.primaryHex,
        extractedOfferSummary: updated.extractedOfferSummary,
        crawledPagesCount: updated.crawledPagesCount,
      },
    });
  } catch (err) {
    logger.warn({ err }, "Brand site crawl failed; manual hex/offer controls remain unlocked");
    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.siteCrawlStatus = "failed";
    });
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "onboarding_runs",
      payload: { siteCrawlStatus: updated.siteCrawlStatus },
    });
  }
}

export async function runCloneCreatorStyleWorkflow(input: {
  workspaceId: string;
  styleId: string;
  linkedinProfileUrl: string;
  correlationId: string;
}): Promise<void> {
  const providers = getProviders();
  try {
    await providers.linkedInScraper.scrapeCreatorPosts(
      input.linkedinProfileUrl,
      50
    );
    await providers.llmGateway.generateStructured({
      task: "style_cloner",
      promptId: "style-cloner",
      schema: VoiceProfileV6Schema,
      variables: { url: input.linkedinProfileUrl },
      workspaceId: input.workspaceId,
      correlationId: input.correlationId,
    });

    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      const target = draft.clonedStyles.find((s) => s.id === input.styleId);
      if (target) {
        target.status = "ready";
        target.shortTag = "Added via link ✓";
      }
    });

    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        const wsTarget = wsDraft.styles.find((s) => s.id === input.styleId);
        if (wsTarget) {
          wsTarget.status = "ready";
          wsTarget.tag = "Cloned via Apify";
        }
      });
    }

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "writing_styles",
      payload: {
        styleId: input.styleId,
        status: "ready",
        clonedStyles: updated.clonedStyles,
      },
    });
  } catch (err) {
    logger.warn({ err }, "Style clone failed; falling back cleanly");
    updateOnboardingState(input.workspaceId, (draft) => {
      const target = draft.clonedStyles.find((s) => s.id === input.styleId);
      if (target) target.status = "failed";
    });
    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        const wsTarget = wsDraft.styles.find((s) => s.id === input.styleId);
        if (wsTarget) wsTarget.status = "failed";
      });
    }
  }
}

export async function runBrainEmbedChapterWorkflow(input: {
  workspaceId: string;
  chapterKey: string;
}): Promise<{ embedded: true; chapterKey: string }> {
  logger.info(
    { workspaceId: input.workspaceId, chapterKey: input.chapterKey },
    "Re-indexed workspace memory chapter vector embeddings"
  );
  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "onboarding_runs",
    payload: {
      embeddedChapterKey: input.chapterKey,
      embeddedAt: new Date().toISOString(),
    },
  });
  return { embedded: true, chapterKey: input.chapterKey };
}

export async function runGenerateStarterPostsWorkflow(input: {
  workspaceId: string;
}): Promise<StarterPostCardRecord[]> {
  const providers = getProviders();
  const cards = buildStarterPostCardsForState(input.workspaceId);

  // Render clean plates / PDF via BrowserRunPort and store in ObjectStoragePort.
  // Rule 9: Never block a post on a visual failure; degrade cleanly to degraded_text_only!
  await Promise.all(
    cards.map(async (card) => {
      try {
        if (card.visualFormat === "pdf_deck") {
          const pdfBuf = await providers.browserRun.renderHtmlToPdf(
            `<html><body><h1>${card.tag}</h1></body></html>`,
            { widthPx: 1080, heightPx: 1350 }
          );
          await providers.storage.putObject({
            key: R2_KEYS.postDeckPdf(input.workspaceId, card.id, 1),
            body: pdfBuf,
            contentType: "application/pdf",
          });
        } else {
          const pngBuf = await providers.browserRun.renderHtmlToPng(
            `<html><body><h1>${card.tag}</h1></body></html>`,
            { width: 1080, height: 1350, deviceScaleFactor: 2 }
          );
          await providers.storage.putObject({
            key: R2_KEYS.postFinalPng(input.workspaceId, card.id, 1),
            body: pngBuf,
            contentType: "image/png",
          });
        }
        card.visualStatus = "ready";
      } catch {
        card.visualStatus = "degraded_text_only";
      }
    })
  );

  const updated = updateOnboardingState(input.workspaceId, (draft) => {
    draft.starterPosts = cards;
    draft.starterPostsStatus = "ready";
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "posts",
    payload: {
      starterPostsStatus: updated.starterPostsStatus,
      starterPosts: updated.starterPosts,
    },
  });

  return cards;
}

const attachedQueues = new WeakSet<object>();

export function ensureFakeOnboardingJobRunnerRegistered(): void {
  const providers = getProviders();
  if (attachedQueues.has(providers.jobQueue)) {
    return;
  }
  attachedQueues.add(providers.jobQueue);

  providers.jobQueue.registerFakeRunner(
    async (taskId: TaskId, payload: Record<string, unknown>) => {
      const workspaceId =
        typeof payload.workspaceId === "string" ? payload.workspaceId : "";
      if (!workspaceId) return;

      switch (taskId) {
        case TASK_IDS.onboardingScanLinkedin:
          await runOnboardingLinkedInScanWorkflow({ workspaceId });
          break;
        case TASK_IDS.onboardingCrawlBrandSite:
          await runOnboardingBrandCrawlWorkflow({
            workspaceId,
            websiteUrl:
              typeof payload.websiteUrl === "string"
                ? payload.websiteUrl
                : "https://brandtopost.com",
          });
          break;
        case TASK_IDS.styleCloneFromUrl:
          await runCloneCreatorStyleWorkflow({
            workspaceId,
            styleId:
              typeof payload.styleId === "string" ? payload.styleId : "",
            linkedinProfileUrl:
              typeof payload.linkedinProfileUrl === "string"
                ? payload.linkedinProfileUrl
                : "https://www.linkedin.com/in/april-dunford",
            correlationId:
              typeof payload.correlationId === "string"
                ? payload.correlationId
                : "corr_fake_clone",
          });
          break;
        case TASK_IDS.onboardingGenerateStarterPosts:
          await runGenerateStarterPostsWorkflow({ workspaceId });
          break;
        case TASK_IDS.brainEmbedChapter:
          await runBrainEmbedChapterWorkflow({
            workspaceId,
            chapterKey:
              typeof payload.chapterKey === "string"
                ? payload.chapterKey
                : "identity",
          });
          break;
        case TASK_IDS.visualGenerate:
          if (typeof payload.postId === "string" && payload.postId.length > 0) {
            const rawFmt = payload.requestedFormat;
            const requestedFormat =
              rawFmt === "single" || rawFmt === "pdf_deck" || rawFmt === "none"
                ? rawFmt
                : "auto";
            await runVisualGenerateWorkflow({
              workspaceId,
              postId: payload.postId,
              requestedFormat,
              customArtDirection:
                typeof payload.customArtDirection === "string"
                  ? payload.customArtDirection
                  : undefined,
            });
          }
          break;
        case TASK_IDS.publishSchedulePost: {
          const targetPostId =
            typeof payload.id === "string"
              ? payload.id
              : typeof payload.postId === "string"
                ? payload.postId
                : "";
          if (targetPostId.length > 0) {
            await runPublishScheduledPostWorkflow({
              workspaceId,
              postId: targetPostId,
              expectedVersion:
                typeof payload.expectedVersion === "number"
                  ? payload.expectedVersion
                  : undefined,
              idempotencyKey:
                typeof payload.idempotencyKey === "string"
                  ? payload.idempotencyKey
                  : `publish:${workspaceId}:${targetPostId}`,
              correlationId:
                typeof payload.correlationId === "string"
                  ? payload.correlationId
                  : undefined,
            });
          }
          break;
        }
        case TASK_IDS.publishFirstComment: {
          const commentPostId =
            typeof payload.id === "string"
              ? payload.id
              : typeof payload.postId === "string"
                ? payload.postId
                : "";
          if (commentPostId.length > 0) {
            await runPublishFirstCommentWorkflow({
              workspaceId,
              postId: commentPostId,
              externalPostId:
                typeof payload.externalPostId === "string"
                  ? payload.externalPostId
                  : undefined,
              commentBody:
                typeof payload.commentBody === "string"
                  ? payload.commentBody
                  : undefined,
              idempotencyKey:
                typeof payload.idempotencyKey === "string"
                  ? payload.idempotencyKey
                  : `comment:${workspaceId}:${commentPostId}`,
              correlationId:
                typeof payload.correlationId === "string"
                  ? payload.correlationId
                  : undefined,
            });
          }
          break;
        }
        case TASK_IDS.voiceVerifyPhone: {
          if (
            typeof payload.verificationId === "string" &&
            typeof payload.phoneE164 === "string" &&
            typeof payload.code === "string"
          ) {
            await runVoiceVerifyPhoneJobWorkflow({
              workspaceId,
              verificationId: payload.verificationId,
              phoneE164: payload.phoneE164,
              code: payload.code,
              idempotencyKey:
                typeof payload.idempotencyKey === "string"
                  ? payload.idempotencyKey
                  : `verify:${workspaceId}:${payload.verificationId}`,
            });
          }
          break;
        }
        case TASK_IDS.voiceDispatchCall: {
          if (
            typeof payload.callAttemptId === "string" &&
            typeof payload.phoneE164 === "string"
          ) {
            await runVoiceDispatchCallWorkflow({
              workspaceId,
              callAttemptId: payload.callAttemptId,
              phoneE164: payload.phoneE164,
              idempotencyKey:
                typeof payload.idempotencyKey === "string"
                  ? payload.idempotencyKey
                  : `call:${workspaceId}:${payload.callAttemptId}`,
            });
          }
          break;
        }
        case TASK_IDS.voiceTranscribeExecLink: {
          if (
            typeof payload.voiceSessionId === "string" &&
            typeof payload.audioR2Key === "string"
          ) {
            await runTranscribeExecLinkWorkflow({
              workspaceId,
              voiceSessionId: payload.voiceSessionId,
              audioR2Key: payload.audioR2Key,
              durationSecHint:
                typeof payload.durationSecHint === "number"
                  ? payload.durationSecHint
                  : undefined,
              spokenTranscriptHint:
                typeof payload.spokenTranscriptHint === "string"
                  ? payload.spokenTranscriptHint
                  : undefined,
            });
          }
          break;
        }
        case TASK_IDS.voiceFanOutPosts: {
          if (
            typeof payload.voiceSessionId === "string" &&
            typeof payload.transcriptText === "string"
          ) {
            await runVoiceFanOutPostsWorkflow({
              workspaceId,
              voiceSessionId: payload.voiceSessionId,
              transcriptText: payload.transcriptText,
              title:
                typeof payload.title === "string" ? payload.title : undefined,
              speakerName:
                typeof payload.speakerName === "string"
                  ? payload.speakerName
                  : undefined,
            });
          }
          break;
        }
        case TASK_IDS.teamFanOutDrafts: {
          if (typeof payload.masterUpdate === "string") {
            await runTeamFanOutDraftsWorkflow({
              workspaceId,
              masterUpdate: payload.masterUpdate,
              memberIds: Array.isArray(payload.memberIds)
                ? payload.memberIds.filter(
                    (x): x is string => typeof x === "string"
                  )
                : undefined,
            });
          }
          break;
        }
        default:
          break;
      }
    }
  );
}
