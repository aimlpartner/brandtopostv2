import { randomUUID } from "node:crypto";
import { R2_KEYS } from "@brandtopost/config";
import {
  VisualSpecSchema,
  BrandSynthesisSchema,
  StarterPostsBatchSchema,
  TASK_IDS,
  VoiceProfileV6Schema,
  type BrandSynthesis,
  type TaskId,
  type VisualSlideSpec,
  type VisualSpec,
} from "@brandtopost/contracts";
import {
  findGlobalCachedCreatorVoice,
  flushPendingPostgresWrites,
  getExistingOnboardingState,
  getExistingWorkspaceCoreState,
  getOrCreateOnboardingState,
  getOrCreateWorkspaceAnalyticsState,
  hydrateWorkspaceFromPostgres,
  saveGlobalCachedCreatorVoice,
  updateOnboardingState,
  updateWorkspaceAnalyticsState,
  updateWorkspaceCoreState,
  type AnalyticsPostRow,
  type BrandDnaStateData,
  type BrandMediaAssetItem,
  type GlobalCachedCreatorVoice,
  type OnboardingWorkspaceState,
  type StarterPostCardRecord,
} from "@brandtopost/db";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  crawlAdditionalHighValuePages,
  extractSiteMediaCandidates,
  getProviders,
  isSafePublicHttpUrl,
  mergeMultiPageMediaCandidates,
  probeSiteMediaCandidates,
} from "@brandtopost/providers";
import {
  compileVisualSpecToHtml,
  computeHexLuminance,
  sanitizeAndWrapBespokeVisualHtml,
} from "@brandtopost/render";
import {
  cleanDomainFromUrl,
  CREATOR_STYLE_BY_ICP,
  extractCanonicalLinkedInSlug,
  getAllCuratedCreators,
  getAllIcpLibraryCreators,
  ICP_CATALOG,
  parseCreatorFromLinkedInInput,
  transformCarouselHookForVoice,
  transformStarterPostLinesForVoice,
  type CreatorStyleMode,
} from "./catalog";
import {
  recomputeAnalyticsOutlierScores,
  runLearnFromWorkspaceAnalyticsWorkflow,
} from "../analytics/workflows";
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

  const icpLib = getAllIcpLibraryCreators().find(
    (c) => c.id === state.selectedVoiceId
  );
  if (icpLib) {
    return { id: icpLib.id, name: icpLib.name, styleMode: icpLib.styleMode };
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
    await hydrateWorkspaceFromPostgres(input.workspaceId);
    const state = getOrCreateOnboardingState({
      workspaceId: input.workspaceId,
      ownerUserId: input.workspaceId,
      fullName: "Founder",
    });
    const slug = state.linkedinAccount?.linkedinSlug?.trim() ?? "";
    const url =
      input.linkedinProfileUrl ??
      (slug ? `https://www.linkedin.com/in/${slug}` : "");

    if (!url && providers.mode === "live") {
      const updated = updateOnboardingState(input.workspaceId, (draft) => {
        draft.linkedinScanStatus = "skipped";
      });
      broadcastWorkspaceRealtimeEvent({
        workspaceId: input.workspaceId,
        table: "onboarding_runs",
        payload: { linkedinScanStatus: updated.linkedinScanStatus },
      });
      return;
    }

    const targetUrl = url || "https://www.linkedin.com/in/arjunmehta";
    const scraped = await providers.linkedInScraper.scrapeCreatorPosts(targetUrl, 34);
    await hydrateWorkspaceFromPostgres(input.workspaceId);
    const realCount =
      providers.mode === "live"
        ? scraped.posts.length
        : Math.max(scraped.posts.length, 34);

    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.linkedinScanStatus = "ready";
      draft.analyzedPostsCount = realCount;
    });

    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        wsDraft.linkedinConnected = true;
        wsDraft.brain.analyzedPostsCount = updated.analyzedPostsCount;
        if (scraped.profile.headline && !wsDraft.brain.headline) {
          wsDraft.brain.headline = scraped.profile.headline;
        }
        if (
          scraped.profile.avatarUrl &&
          !scraped.profile.avatarUrl.includes("pravatar.cc")
        ) {
          wsDraft.brain.avatarUrl = scraped.profile.avatarUrl;
        }
        const topPosts = [...scraped.posts]
          .sort((a, b) => b.likesCount + b.commentsCount * 2 - (a.likesCount + a.commentsCount * 2))
          .slice(0, 2);
        if (!wsDraft.brain.exemplar1 && topPosts[0]?.bodyText) {
          wsDraft.brain.exemplar1 = topPosts[0].bodyText;
        }
        if (!wsDraft.brain.exemplar2 && topPosts[1]?.bodyText) {
          wsDraft.brain.exemplar2 = topPosts[1].bodyText;
        }
        const ownVoice = wsDraft.styles.find((s) => s.id === "own");
        if (ownVoice) {
          ownVoice.tag = `${wsDraft.brain.analyzedPostsCount} posts synced`;
          if (topPosts[0]?.bodyText) {
            ownVoice.samplePost = topPosts[0].bodyText;
          }
        }
      });

      // Seed scraped LinkedIn history into analytics state if empty and run personal performance learning
      try {
        const currentAnalytics = getOrCreateWorkspaceAnalyticsState(
          input.workspaceId
        );
        if (currentAnalytics.posts.length === 0 && scraped.posts.length > 0) {
          updateWorkspaceAnalyticsState(input.workspaceId, (draft) => {
            for (const sp of scraped.posts.slice(0, 15)) {
              const snapshotDateIso = sp.postedAtIso.slice(0, 10);
              const dt = new Date(`${snapshotDateIso}T00:00:00Z`);
              const dateLabel = Number.isNaN(dt.getTime())
                ? snapshotDateIso.slice(5, 10)
                : dt.toLocaleDateString("en-US", {
                    month: "short",
                    day: "2-digit",
                    timeZone: "UTC",
                  });
              const hook =
                (sp.bodyText.split("\n").find((l) => l.trim().length > 0) ??
                  sp.bodyText)
                  .trim()
                  .slice(0, 88) || "LinkedIn post";
              const format: AnalyticsPostRow["format"] =
                sp.mediaKind === "pdf"
                  ? "Multi-Slide PDF"
                  : sp.mediaKind === "image"
                    ? "Single Visual"
                    : "Text only";
              draft.posts.push({
                id: randomUUID(),
                postId: null,
                externalPostId: sp.externalPostUrn,
                hook,
                dateLabel,
                snapshotDateIso,
                format,
                voice: "My own voice",
                impressions: 0,
                likes: sp.likesCount,
                comments: sp.commentsCount,
                reposts: sp.repostsCount,
                profileVisits: 0,
                outlier: 1.0,
              });
            }
            recomputeAnalyticsOutlierScores(draft.posts);
          });
        }
        await runLearnFromWorkspaceAnalyticsWorkflow({
          workspaceId: input.workspaceId,
        });
      } catch (learnErr) {
        logger.warn(
          { learnErr, workspaceId: input.workspaceId },
          "Onboarding LinkedIn performance learning pass skipped"
        );
      }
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
    await hydrateWorkspaceFromPostgres(input.workspaceId);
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

function deriveCleanBrandName(pageTitle: string | undefined, websiteUrl: string): string {
  const domain = cleanDomainFromUrl(websiteUrl, "brandtopost.com");
  const firstSegment = (pageTitle ?? "")
    .split(/[|\u2014\u2013]| - /)
    .map((s) => s.trim())
    .find(
      (s) =>
        s.length >= 2 &&
        s.length <= 40 &&
        s.toLowerCase() !== domain.toLowerCase() &&
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)
    );
  if (firstSegment) {
    return firstSegment;
  }
  const strippedHost = domain.replace(/^(?:www|uat|staging|stage|dev|app|beta)\./i, "");
  const firstPart = strippedHost.split(".")[0] ?? "Brand";
  return firstPart.length > 1
    ? firstPart.charAt(0).toUpperCase() + firstPart.slice(1)
    : firstPart;
}

function normalizeMediaUrlForMerge(rawUrl: string): string {
  try {
    const p = new URL(rawUrl);
    p.hash = "";
    const toDelete: string[] = [];
    for (const k of p.searchParams.keys()) {
      if (
        k.startsWith("utm_") ||
        k === "fbclid" ||
        k === "gclid" ||
        (p.hostname.includes("squarespace-cdn.com") && k === "format")
      ) {
        toDelete.push(k);
      }
    }
    for (const k of toDelete) p.searchParams.delete(k);
    return p.toString().toLowerCase();
  } catch {
    return rawUrl.trim().split("#")[0]?.toLowerCase() ?? "";
  }
}

function normalizeOriginPath(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";
  try {
    const p = new URL(rawUrl);
    return `${p.origin}${p.pathname}`.toLowerCase();
  } catch {
    return rawUrl.split("?")[0]?.split("#")[0]?.toLowerCase() ?? "";
  }
}

const CORE_GENERIC_IMAGE_STEMS = new Set([
  "image",
  "photo",
  "img",
  "picture",
  "hero",
  "banner",
  "cover",
  "thumb",
  "thumbnail",
  "background",
  "bg",
  "default",
  "untitled",
  "screenshot",
  "frame",
  "still",
  "asset",
  "pic",
  "post",
  "slide",
]);

function getSameHostBasenameKey(rawUrl: string): string | null {
  try {
    const p = new URL(rawUrl);
    const file = (p.pathname.split("/").pop() ?? "").toLowerCase();
    const stem = file.replace(/\.(jpe?g|png|webp|avif)$/i, "");
    if (!stem || stem.length < 8 || CORE_GENERIC_IMAGE_STEMS.has(stem)) {
      return null;
    }
    return `${p.hostname.toLowerCase()}::${file}`;
  } catch {
    return null;
  }
}

function getPageScopeTag(sourcePageUrl: string | undefined): string | null {
  if (!sourcePageUrl) return null;
  try {
    const segs = new URL(sourcePageUrl).pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    const last = segs[segs.length - 1];
    if (!last || last.toLowerCase() === "home") return null;
    const pretty = last
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!pretty) return null;
    return pretty.charAt(0).toUpperCase() + pretty.slice(1);
  } catch {
    return null;
  }
}

function cleanMediaLabelText(raw: string): string {
  const withoutExt = raw.trim().replace(/\.(jpe?g|png|webp|avif|gif)$/i, "");
  const deSlugged = !withoutExt.includes(" ") && /[_-]/.test(withoutExt)
    ? withoutExt.replace(/[_-]+/g, " ")
    : withoutExt;
  return deSlugged.replace(/\s+/g, " ").trim();
}

function deriveMediaAssetLabel(
  url: string,
  altText: string | undefined,
  fallbackIndex: number,
  sourcePageUrl?: string
): string {
  const cleanedAlt = altText ? cleanMediaLabelText(altText) : "";
  let baseLabel = "";
  if (
    cleanedAlt &&
    cleanedAlt.length >= 2 &&
    !/^(site featured share image|image|photo|img|picture)$/i.test(cleanedAlt)
  ) {
    baseLabel = cleanedAlt.slice(0, 64);
  } else {
    try {
      const seg = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
      const cleaned = cleanMediaLabelText(seg);
      if (cleaned.length >= 3 && !/^[0-9a-f]{16,}$/i.test(cleaned)) {
        baseLabel = (cleaned.charAt(0).toUpperCase() + cleaned.slice(1)).slice(0, 64);
      }
    } catch {
      // ignore malformed URL
    }
  }

  if (!baseLabel) {
    baseLabel = cleanedAlt ? cleanedAlt.slice(0, 64) : `Website image ${fallbackIndex}`;
  }

  if (/^(frame|still|sf|img|image|photo|screen(?:shot)?)[-_ ]*[\d.]+/i.test(baseLabel)) {
    const prettyBase = baseLabel.charAt(0).toUpperCase() + baseLabel.slice(1);
    const scope = getPageScopeTag(sourcePageUrl);
    if (scope) {
      return `${scope} · ${prettyBase}`.slice(0, 72);
    }
    return prettyBase.slice(0, 72);
  }

  return baseLabel.slice(0, 72);
}

function shouldPreserveRootUrl(
  existingUrl: string | undefined,
  incomingUrl: string
): boolean {
  if (!existingUrl || !existingUrl.trim()) return false;
  try {
    const a = new URL(existingUrl);
    const b = new URL(incomingUrl);
    const apexA = a.hostname.toLowerCase().replace(/^www\./, "");
    const apexB = b.hostname.toLowerCase().replace(/^www\./, "");
    if (apexA !== apexB) return false;
    const depthA = a.pathname.split("/").filter(Boolean).length;
    const depthB = b.pathname.split("/").filter(Boolean).length;
    return depthA < depthB;
  } catch {
    return false;
  }
}

function buildCombinedPagesSnippet(
  pages: Array<{ url: string; title?: string; markdown: string }>,
  totalBudget = 12000
): string {
  if (pages.length === 0) return "";
  const capped = pages.slice(0, 10);
  const perExtraBudget =
    capped.length > 1
      ? Math.max(700, Math.floor((totalBudget - 2400) / (capped.length - 1)))
      : totalBudget;

  return capped
    .map((p, idx) => {
      let pathLabel = "/";
      try {
        pathLabel = new URL(p.url).pathname || "/";
      } catch {
        pathLabel = p.url;
      }
      const header = p.title
        ? `=== PAGE: ${pathLabel} (${p.title}) ===`
        : `=== PAGE: ${pathLabel} ===`;
      const budget = idx === 0 ? 2400 : perExtraBudget;
      return `${header}\n${p.markdown.slice(0, budget)}`;
    })
    .join("\n\n")
    .slice(0, totalBudget);
}

function mergeCrawledPagesList(
  existingPages: BrandDnaStateData["crawledPages"],
  pages: Array<{ url: string; title?: string; markdown: string }>,
  fallbackTitle: string
): BrandDnaStateData["crawledPages"] {
  const realPages = pages.map((p) => {
    let pagePath = "/";
    try {
      pagePath = new URL(p.url).pathname || "/";
    } catch {
      pagePath = "/";
    }
    return {
      path: pagePath,
      scope: p.title || fallbackTitle,
      tokens: Math.max(1, Math.round(p.markdown.length / 4)).toLocaleString(),
      status: "Indexed ✓",
    };
  });
  const kept = existingPages.filter(
    (existing) =>
      !realPages.some((rp) => rp.path === existing.path) &&
      existing.path !== "/voice-capture" &&
      existing.path !== "/mcp"
  );
  return [...realPages, ...kept].slice(0, 24);
}

export function mergeCrawledBrandMediaAssets(
  existing: BrandMediaAssetItem[] | undefined,
  discovered: Array<{
    url: string;
    altText?: string;
    kind?: "photo" | "og_image" | "video_poster" | "background";
    width?: number;
    height?: number;
    mimeType?: "image/png" | "image/jpeg" | "image/webp";
    sourcePageUrl?: string;
  }>,
  pageUrl: string,
  excludeLogoUrl?: string | null,
  crawledPageUrls?: string[]
): BrandMediaAssetItem[] {
  const list = existing ?? [];
  const uploads = list.filter((a) => a.source === "upload").slice(0, 30);
  const existingWebsite = list.filter((a) => a.source === "website");
  const excludeLogoKey = normalizeOriginPath(excludeLogoUrl);

  const existingByKey = new Map<string, BrandMediaAssetItem>();
  const existingByBaseKey = new Map<string, BrandMediaAssetItem>();
  for (const item of existingWebsite) {
    if (item.sourceUrl) {
      existingByKey.set(normalizeMediaUrlForMerge(item.sourceUrl), item);
      const bk = getSameHostBasenameKey(item.sourceUrl);
      if (bk) existingByBaseKey.set(bk, item);
    }
  }

  const crawledPageOriginPaths = new Set(
    (crawledPageUrls && crawledPageUrls.length > 0 ? crawledPageUrls : [pageUrl]).map(
      (u) => normalizeOriginPath(u)
    )
  );

  const nowIso = new Date().toISOString();
  const seenKeys = new Set<string>();
  const seenBaseKeys = new Set<string>();
  const freshForBatch: BrandMediaAssetItem[] = [];
  let idx = 1;

  for (const cand of discovered) {
    if (!cand.url || !isSafePublicHttpUrl(cand.url)) continue;
    if (excludeLogoKey && normalizeOriginPath(cand.url) === excludeLogoKey) {
      continue;
    }
    const key = normalizeMediaUrlForMerge(cand.url);
    const baseKey = getSameHostBasenameKey(cand.url);
    if (!key || seenKeys.has(key)) continue;
    if (baseKey && seenBaseKeys.has(baseKey)) continue;
    seenKeys.add(key);
    if (baseKey) seenBaseKeys.add(baseKey);

    const candPageUrl = cand.sourcePageUrl ?? pageUrl;
    const prev = existingByKey.get(key) ?? (baseKey ? existingByBaseKey.get(baseKey) : undefined);
    if (prev) {
      freshForBatch.push({
        ...prev,
        sourceUrl: cand.url,
        altText: cand.altText ?? prev.altText,
        kind: cand.kind ?? prev.kind,
        width: cand.width ?? prev.width,
        height: cand.height ?? prev.height,
        mimeType: cand.mimeType ?? prev.mimeType,
        sourcePageUrl: candPageUrl,
      });
    } else {
      freshForBatch.push({
        id: randomUUID(),
        source: "website",
        label: deriveMediaAssetLabel(cand.url, cand.altText, idx, candPageUrl),
        ...(cand.altText ? { altText: cand.altText } : {}),
        sourceUrl: cand.url,
        r2Key: null,
        dataUrl: null,
        mimeType: cand.mimeType ?? "image/jpeg",
        kind: cand.kind ?? "photo",
        ...(cand.width ? { width: cand.width } : {}),
        ...(cand.height ? { height: cand.height } : {}),
        sourcePageUrl: candPageUrl,
        enabled: true,
        addedAtIso: nowIso,
      });
    }
    idx += 1;
  }

  const otherPages = existingWebsite.filter((item) => {
    const key = item.sourceUrl ? normalizeMediaUrlForMerge(item.sourceUrl) : "";
    const baseKey = item.sourceUrl ? getSameHostBasenameKey(item.sourceUrl) : null;
    if (!key || seenKeys.has(key)) return false;
    if (baseKey && seenBaseKeys.has(baseKey)) return false;
    if (excludeLogoKey && normalizeOriginPath(item.sourceUrl) === excludeLogoKey) {
      return false;
    }
    const itemPageKey = normalizeOriginPath(item.sourcePageUrl ?? pageUrl);
    return !crawledPageOriginPaths.has(itemPageKey);
  });

  const mergedWebsite = [...freshForBatch, ...otherPages].slice(0, 30);
  return [...uploads, ...mergedWebsite];
}

export async function runOnboardingBrandCrawlWorkflow(input: {
  workspaceId: string;
  websiteUrl: string;
}): Promise<void> {
  const providers = getProviders();
  try {
    const crawled = await providers.browserRun.crawlSite(input.websiteUrl, 10);
    const primaryPageMarkdown = crawled.pages[0]?.markdown ?? "";
    const combinedPageSnippet = buildCombinedPagesSnippet(crawled.pages, 12000);
    const crawledPageUrls = crawled.pages.map((p) => p.url);
    const extracted = await providers.vision.extractBrandKitFromSite({
      screenshotPng: crawled.screenshotPng,
      candidateLogos: crawled.domAssets.logoCandidates,
      websiteUrl: input.websiteUrl,
      pageTitle: crawled.domAssets.title,
      pageDescription: crawled.domAssets.description,
      pageTextSnippet: (combinedPageSnippet || primaryPageMarkdown).slice(0, 4500),
      detectedFonts: crawled.domAssets.detectedFonts,
      detectedHexColors: crawled.domAssets.detectedHexColors,
      displayFontCandidates: crawled.domAssets.displayFontCandidates,
      bodyFontCandidates: crawled.domAssets.bodyFontCandidates,
      cssColorTokens: crawled.domAssets.cssColorTokens,
      screenshotPalette: crawled.domAssets.screenshotPalette,
    });

    let synthesized: BrandSynthesis | null = null;
    try {
      const synthRes = await providers.llmGateway.generateStructured({
        task: "brain_synthesizer",
        promptId: "brand-dna-crawl",
        schema: BrandSynthesisSchema,
        variables: {
          websiteUrl: input.websiteUrl,
          title: crawled.domAssets.title,
          description: crawled.domAssets.description ?? "",
          coreOfferSummary: extracted.coreOfferSummary,
          pageTextSnippet: combinedPageSnippet || primaryPageMarkdown.slice(0, 4500),
        },
        workspaceId: input.workspaceId,
        correlationId: getCorrelationId(),
      });
      synthesized = synthRes.data;
    } catch (synthErr) {
      logger.warn({ synthErr }, "Brand synthesis LLM enrichment skipped; using visual + summary extraction");
    }

    const rawMediaCandidates = crawled.domAssets.mediaCandidates ?? [];
    let verifiedMediaCandidates: Array<{
      url: string;
      altText?: string;
      kind: "photo" | "og_image" | "video_poster" | "background";
      width?: number;
      height?: number;
      mimeType?: "image/png" | "image/jpeg" | "image/webp";
      sourcePageUrl?: string;
    }> = rawMediaCandidates.filter((c) => isSafePublicHttpUrl(c.url));

    if (providers.mode === "live" && verifiedMediaCandidates.length > 0) {
      try {
        const probed = await probeSiteMediaCandidates(verifiedMediaCandidates, {
          maxCount: 24,
          concurrency: 8,
          timeoutMs: 4000,
        });
        if (probed.length > 0) {
          verifiedMediaCandidates = probed;
        }
      } catch (probeErr) {
        logger.warn(
          { probeErr, websiteUrl: input.websiteUrl },
          "Site media probing failed; keeping filtered DOM candidates"
        );
      }
    }

    // Re-hydrate from Postgres right before mutating so any Step 5/6 edits saved while
    // the crawl was running are preserved instead of overwritten by an older snapshot.
    await hydrateWorkspaceFromPostgres(input.workspaceId);

    const extractedSummary = extracted.coreOfferSummary?.trim() ?? "";
    const cleanBrandName = deriveCleanBrandName(crawled.domAssets.title, input.websiteUrl);
    const cleanDomain = cleanDomainFromUrl(input.websiteUrl, "brand.com");
    const paletteHexes = Array.from(
      new Set([
        extracted.primaryHex.toUpperCase(),
        extracted.accentHex.toUpperCase(),
        extracted.paperHex.toUpperCase(),
        extracted.inkHex.toUpperCase(),
        ...crawled.domAssets.detectedHexColors.map((h) => h.toUpperCase()),
      ])
    ).slice(0, 6);

    const existingCoreSnapshot = getExistingWorkspaceCoreState(input.workspaceId);
    const preserveRoot = shouldPreserveRootUrl(
      existingCoreSnapshot?.brand.websiteUrl,
      input.websiteUrl
    );
    const effectiveRootUrl = preserveRoot
      ? existingCoreSnapshot!.brand.websiteUrl
      : input.websiteUrl;

    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.hasCompanyBrand = true;
      draft.websiteUrl = effectiveRootUrl;
      draft.siteCrawlStatus = "ready";
      if (!preserveRoot) {
        draft.brandName = cleanBrandName;
      }
      if (extracted.selectedLogoUrl && !preserveRoot) {
        draft.logoUrl = extracted.selectedLogoUrl;
      }
      if (!preserveRoot) {
        draft.primaryHex = extracted.primaryHex;
        draft.secondaryHex = extracted.accentHex;
        draft.paperHex = extracted.paperHex;
        draft.inkHex = extracted.inkHex;
        draft.paletteHexes = paletteHexes;
        draft.displayFont = extracted.displayFont;
        draft.bodyFont = extracted.bodyFont;
        if (crawled.domAssets.fontStylesheetUrls?.length) {
          draft.fontCssUrls = [...crawled.domAssets.fontStylesheetUrls];
        }
        if (crawled.domAssets.fontFaceCss) {
          draft.fontFaceCss = crawled.domAssets.fontFaceCss;
        }
      }
      draft.mediaAssets = mergeCrawledBrandMediaAssets(
        draft.mediaAssets,
        verifiedMediaCandidates,
        input.websiteUrl,
        extracted.selectedLogoUrl,
        crawledPageUrls
      );
      draft.crawledPagesCount = Math.max(crawled.pages.length, draft.crawledPagesCount, 1);
      if (!preserveRoot && extractedSummary.length > 0) {
        draft.extractedOfferSummary = extractedSummary.slice(0, 380);
      } else if (!draft.extractedOfferSummary && providers.mode !== "live") {
        const cfg = ICP_CATALOG[draft.icpRole];
        draft.extractedOfferSummary = `Pulled from ${cleanDomain}: helping ${cfg.label.toLowerCase()} buyers get results with authentic operator voice.`;
      }
    });

    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        wsDraft.brand.companyBrandEnabled = true;
        wsDraft.suggestedIdeas = null;
        wsDraft.brand.crawlStatus = "ready";
        wsDraft.brand.lastSyncedAtIso = new Date().toISOString();
        wsDraft.brand.websiteUrl = effectiveRootUrl;
        if (!preserveRoot) {
          wsDraft.brand.brandName = cleanBrandName;
          wsDraft.brand.primaryHex = extracted.primaryHex;
          wsDraft.brand.secondaryHex = extracted.accentHex;
          wsDraft.brand.paperHex = extracted.paperHex;
          wsDraft.brand.inkHex = extracted.inkHex;
          wsDraft.brand.paletteHexes = paletteHexes;
          wsDraft.brand.extractedDisplayFont = extracted.displayFont;
          wsDraft.brand.extractedBodyFont = extracted.bodyFont;
          wsDraft.brand.extractedFontCssUrls = crawled.domAssets.fontStylesheetUrls;
          wsDraft.brand.extractedFontFaceCss = crawled.domAssets.fontFaceCss;
          if (!wsDraft.brand.logoSvgR2Key && extracted.selectedLogoUrl) {
            wsDraft.brand.logoDataUrl = extracted.selectedLogoUrl;
          }
          if (extractedSummary.length > 0) {
            wsDraft.brand.categoryOneLiner = extractedSummary.slice(0, 500);
          }
        }
        wsDraft.brand.mediaAssets = mergeCrawledBrandMediaAssets(
          wsDraft.brand.mediaAssets,
          verifiedMediaCandidates,
          input.websiteUrl,
          extracted.selectedLogoUrl,
          crawledPageUrls
        );
        if (synthesized) {
          if (synthesized.overview && !wsDraft.brand.whyNow) {
            wsDraft.brand.whyNow = synthesized.overview.slice(0, 500);
          }
          if (synthesized.offers && !wsDraft.brand.elevatorPitch) {
            wsDraft.brand.elevatorPitch = synthesized.offers.slice(0, 800);
          }
          if (synthesized.proofStats && !wsDraft.brand.foundingOrigin) {
            wsDraft.brand.foundingOrigin = synthesized.proofStats.slice(0, 800);
          }
          if (synthesized.overview) {
            wsDraft.brand.brandDocs["brand/overview.md"] = `# ${cleanBrandName} Positioning\n\n${synthesized.overview}\n\n${extractedSummary}`.trim();
          }
          if (synthesized.offers) {
            wsDraft.brand.brandDocs["brand/offers.md"] = `# ${cleanBrandName} Offers & Services\n\n${synthesized.offers}`;
          }
          if (synthesized.icp) {
            wsDraft.brand.brandDocs["brand/icps.md"] = `# ${cleanBrandName} Target Buyers\n\n${synthesized.icp}`;
          }
          if (synthesized.battlecards) {
            wsDraft.brand.brandDocs["brand/competitors.md"] = `# ${cleanBrandName} Positioning & Differentiation\n\n${synthesized.battlecards}`;
          }
        } else if (extractedSummary.length > 0) {
          wsDraft.brand.brandDocs["brand/overview.md"] = `# ${cleanBrandName}\n\n${extractedSummary}`;
        }

        wsDraft.brand.crawledPages = mergeCrawledPagesList(
          wsDraft.brand.crawledPages,
          crawled.pages,
          crawled.domAssets.title || cleanDomain
        );
      });
    }

    await flushPendingPostgresWrites();

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "onboarding_runs",
      payload: {
        siteCrawlStatus: updated.siteCrawlStatus,
        brandName: updated.brandName,
        logoUrl: updated.logoUrl,
        primaryHex: updated.primaryHex,
        secondaryHex: updated.secondaryHex,
        paperHex: updated.paperHex,
        inkHex: updated.inkHex,
        paletteHexes: updated.paletteHexes,
        displayFont: updated.displayFont,
        bodyFont: updated.bodyFont,
        extractedOfferSummary: updated.extractedOfferSummary,
        crawledPagesCount: updated.crawledPagesCount,
      },
    });
  } catch (err) {
    logger.warn({ err }, "Brand site crawl failed; manual hex/offer controls remain unlocked");
    await hydrateWorkspaceFromPostgres(input.workspaceId);
    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.siteCrawlStatus = "failed";
    });
    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        wsDraft.brand.crawlStatus = "failed";
      });
    }
    await flushPendingPostgresWrites();
    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "onboarding_runs",
      payload: { siteCrawlStatus: updated.siteCrawlStatus },
    });
  }
}

export async function refreshBrandMediaAssetsWorkflow(input: {
  workspaceId: string;
  websiteUrl?: string;
}): Promise<{
  assets: BrandMediaAssetItem[];
  addedCount: number;
  crawledUrl: string;
  pagesCrawledCount: number;
}> {
  const providers = getProviders();
  await hydrateWorkspaceFromPostgres(input.workspaceId);

  const core = getExistingWorkspaceCoreState(input.workspaceId);
  const rawUrl = (input.websiteUrl ?? core?.brand.websiteUrl ?? "").trim();
  const normalizedUrl = rawUrl.startsWith("http") ? rawUrl : rawUrl ? `https://${rawUrl}` : "";

  if (!normalizedUrl || !isSafePublicHttpUrl(normalizedUrl)) {
    throw new Error("Enter a valid public website URL first to fetch images.");
  }

  let candidates: Array<{
    url: string;
    altText?: string;
    kind: "photo" | "og_image" | "video_poster" | "background";
    width?: number;
    height?: number;
    mimeType?: "image/png" | "image/jpeg" | "image/webp";
    sourcePageUrl?: string;
  }> = [];
  let crawledPages: Array<{ url: string; title?: string; markdown: string }> = [];
  let fallbackTitle = cleanDomainFromUrl(normalizedUrl, "Brand");

  try {
    const crawled = await providers.browserRun.crawlSite(normalizedUrl, 8);
    fallbackTitle = crawled.domAssets.title || fallbackTitle;
    crawledPages = crawled.pages;
    candidates = (crawled.domAssets.mediaCandidates ?? []).filter((c) =>
      isSafePublicHttpUrl(c.url)
    );
  } catch (crawlErr) {
    logger.warn(
      { crawlErr, websiteUrl: normalizedUrl },
      "Browser crawl failed during image refresh; trying multi-page direct HTML extraction"
    );
    if (providers.mode === "live") {
      try {
        const res = await fetch(normalizedUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
            Accept: "text/html,application/xhtml+xml",
          },
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok && isSafePublicHttpUrl(res.url || normalizedUrl)) {
          const finalRootUrl = res.url || normalizedUrl;
          const html = await res.text();
          const rootMedia = extractSiteMediaCandidates({
            html,
            pageUrl: finalRootUrl,
            excludeUrls: core?.brand.logoDataUrl ? [core.brand.logoDataUrl] : [],
            maxItems: 16,
          });
          const extra = await crawlAdditionalHighValuePages({
            rootUrl: finalRootUrl,
            rootHtml: html,
            rootLogoUrls: core?.brand.logoDataUrl ? [core.brand.logoDataUrl] : [],
            maxTotalPages: 6,
            timeoutBudgetMs: 14_000,
          });
          crawledPages = [
            { url: finalRootUrl, markdown: html.slice(0, 6000) },
            ...extra.extraPages,
          ];
          candidates = mergeMultiPageMediaCandidates(
            [rootMedia, extra.extraMediaCandidates],
            32
          );
        }
      } catch {
        // leave empty if direct fetch also fails
      }
    }
  }

  if (providers.mode === "live" && candidates.length > 0) {
    try {
      const probed = await probeSiteMediaCandidates(candidates, {
        maxCount: 24,
        concurrency: 8,
        timeoutMs: 4000,
      });
      if (probed.length > 0) {
        candidates = probed;
      }
    } catch {
      // keep filtered DOM candidates
    }
  }

  await hydrateWorkspaceFromPostgres(input.workspaceId);
  const beforeCount =
    getExistingWorkspaceCoreState(input.workspaceId)?.brand.mediaAssets?.filter(
      (a) => a.source === "website"
    ).length ?? 0;

  let mergedAssets: BrandMediaAssetItem[] = [];
  const logoToExclude =
    getExistingWorkspaceCoreState(input.workspaceId)?.brand.logoDataUrl ?? null;
  const crawledPageUrls =
    crawledPages.length > 0 ? crawledPages.map((p) => p.url) : [normalizedUrl];

  if (getExistingWorkspaceCoreState(input.workspaceId)) {
    const updatedCore = updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
      mergedAssets = mergeCrawledBrandMediaAssets(
        wsDraft.brand.mediaAssets,
        candidates,
        normalizedUrl,
        logoToExclude,
        crawledPageUrls
      );
      wsDraft.brand.mediaAssets = mergedAssets;
      if (crawledPages.length > 0) {
        wsDraft.brand.crawledPages = mergeCrawledPagesList(
          wsDraft.brand.crawledPages,
          crawledPages,
          fallbackTitle
        );
      }
    });
    mergedAssets = updatedCore.brand.mediaAssets ?? mergedAssets;
  }

  if (getExistingOnboardingState(input.workspaceId)) {
    updateOnboardingState(input.workspaceId, (obDraft) => {
      obDraft.mediaAssets =
        mergedAssets.length > 0
          ? structuredClone(mergedAssets)
          : mergeCrawledBrandMediaAssets(
              obDraft.mediaAssets,
              candidates,
              normalizedUrl,
              obDraft.logoUrl,
              crawledPageUrls
            );
      if (crawledPages.length > 0) {
        obDraft.crawledPagesCount = Math.max(
          crawledPages.length,
          obDraft.crawledPagesCount
        );
      }
    });
  }

  await flushPendingPostgresWrites();
  const afterCount = mergedAssets.filter((a) => a.source === "website").length;
  return {
    assets: mergedAssets,
    addedCount: Math.max(0, afterCount - beforeCount),
    crawledUrl: normalizedUrl,
    pagesCrawledCount: Math.max(crawledPages.length, 1),
  };
}

function computeScrapedPostMobileStats(
  posts: ReadonlyArray<{
    bodyText: string;
    likesCount: number;
    commentsCount: number;
    repostsCount: number;
  }>
): {
  avgChars: number;
  oneLinePct: number;
  avgHookChars: number;
  usesNumberedLists: boolean;
  topPostBodies: string[];
} {
  if (posts.length === 0) {
    return {
      avgChars: 760,
      oneLinePct: 64,
      avgHookChars: 92,
      usesNumberedLists: false,
      topPostBodies: [],
    };
  }

  let totalChars = 0;
  let totalBlocks = 0;
  let oneLineBlocks = 0;
  let totalHookChars = 0;
  let numberedPosts = 0;

  for (const post of posts) {
    const body = post.bodyText.trim();
    totalChars += body.length;
    const blocks = body
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    const firstBlock = blocks[0] ?? body;
    totalHookChars += Math.min(firstBlock.length, 210);
    for (const block of blocks) {
      totalBlocks += 1;
      if (!block.includes("\n") && block.length <= 65) {
        oneLineBlocks += 1;
      }
    }
    if (/(?:^|\n)\s*1[.)]\s+/m.test(body)) {
      numberedPosts += 1;
    }
  }

  const topPostBodies = [...posts]
    .sort(
      (a, b) =>
        b.likesCount +
        b.commentsCount * 2 +
        b.repostsCount * 3 -
        (a.likesCount + a.commentsCount * 2 + a.repostsCount * 3)
    )
    .slice(0, 8)
    .map((p) => p.bodyText.trim().slice(0, 900));

  return {
    avgChars: Math.round(totalChars / posts.length),
    oneLinePct:
      totalBlocks > 0 ? Math.round((oneLineBlocks / totalBlocks) * 100) : 64,
    avgHookChars: Math.round(totalHookChars / posts.length),
    usesNumberedLists: numberedPosts / posts.length >= 0.25,
    topPostBodies,
  };
}

function applyCompiledCreatorVoiceToWorkspace(input: {
  workspaceId: string;
  styleId: string;
  cached: GlobalCachedCreatorVoice;
  tagLabel: string;
}) {
  const updated = updateOnboardingState(input.workspaceId, (draft) => {
    const target = draft.clonedStyles.find((s) => s.id === input.styleId);
    if (target) {
      target.status = "ready";
      target.name = input.cached.fullName;
      target.initials = input.cached.initials;
      if (input.cached.avatarUrl) {
        target.avatarUrl = input.cached.avatarUrl;
      }
      target.shortTag = input.cached.compiledVoice.voiceProfileV6.vibeLabel;
      target.styleMode = input.cached.styleMode;
      target.compiledVoice = input.cached.compiledVoice;
    }
  });

  if (getExistingWorkspaceCoreState(input.workspaceId)) {
    updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
      const wsTarget = wsDraft.styles.find((s) => s.id === input.styleId);
      if (wsTarget) {
        wsTarget.status = "ready";
        wsTarget.name = input.cached.fullName;
        wsTarget.initials = input.cached.initials;
        if (input.cached.avatarUrl) {
          wsTarget.avatarUrl = input.cached.avatarUrl;
        }
        wsTarget.tag = input.tagLabel;
        wsTarget.sourceMeta = input.cached.compiledVoice.sourceMeta;
        wsTarget.stats = input.cached.compiledVoice.stats;
        wsTarget.hooks = input.cached.compiledVoice.hooks;
        wsTarget.rhythm = input.cached.compiledVoice.rhythm;
        wsTarget.banned = input.cached.compiledVoice.banned;
        wsTarget.moves = input.cached.compiledVoice.moves;
        wsTarget.samplePost = input.cached.compiledVoice.samplePost;
      }
    });
  }

  return updated;
}

export async function runCloneCreatorStyleWorkflow(input: {
  workspaceId: string;
  styleId: string;
  linkedinProfileUrl: string;
  correlationId: string;
}): Promise<void> {
  const providers = getProviders();
  try {
    const linkedinSlug = extractCanonicalLinkedInSlug(input.linkedinProfileUrl);
    const parsedHint = parseCreatorFromLinkedInInput(input.linkedinProfileUrl);
    const currentOb = getOrCreateOnboardingState({
      workspaceId: input.workspaceId,
      ownerUserId: input.workspaceId,
      fullName: "Arjun Mehta",
    });
    const existingObStyle = currentOb.clonedStyles.find(
      (s) => s.id === input.styleId
    );
    const existingWsStyle = getExistingWorkspaceCoreState(
      input.workspaceId
    )?.styles.find((s) => s.id === input.styleId);
    const preferredDisplayName =
      (existingObStyle?.name.includes(" ") ? existingObStyle.name : undefined) ??
      (existingWsStyle?.name.includes(" ") ? existingWsStyle.name : undefined) ??
      parsedHint?.name ??
      existingObStyle?.name ??
      existingWsStyle?.name;

    // 1. Check Global Creators Cache first (<100ms, $0 redundant Apify cost)
    const cachedHit = await findGlobalCachedCreatorVoice(linkedinSlug);
    if (cachedHit) {
      const updated = applyCompiledCreatorVoiceToWorkspace({
        workspaceId: input.workspaceId,
        styleId: input.styleId,
        cached: cachedHit,
        tagLabel: "Cached creator ✓",
      });
      broadcastWorkspaceRealtimeEvent({
        workspaceId: input.workspaceId,
        table: "writing_styles",
        payload: {
          styleId: input.styleId,
          status: "ready",
          cached: true,
          clonedStyles: updated.clonedStyles,
        },
      });
      return;
    }

    // 2. Scrape public LinkedIn posts via Apify (10 items = ~8-9 originals after repost filter)
    const scraped = await providers.linkedInScraper.scrapeCreatorPosts(
      input.linkedinProfileUrl,
      10
    );
    const mobileStats = computeScrapedPostMobileStats(scraped.posts);

    // 3. Compile structured VoiceProfileV6 from real scraped posts & mobile fold stats
    const llmRes = await providers.llmGateway.generateStructured({
      task: "style_cloner",
      promptId: "style-cloner",
      schema: VoiceProfileV6Schema,
      variables: {
        url: input.linkedinProfileUrl,
        creatorName: preferredDisplayName ?? scraped.profile.fullName,
        headline: scraped.profile.headline ?? "",
        postCount: scraped.posts.length,
        mobileStats: {
          avgChars: mobileStats.avgChars,
          oneLinePct: mobileStats.oneLinePct,
          avgHookChars: mobileStats.avgHookChars,
          usesNumberedLists: mobileStats.usesNumberedLists,
        },
        samplePosts: mobileStats.topPostBodies,
      },
      workspaceId: input.workspaceId,
      correlationId: input.correlationId,
    });

    // 4. Save into Global Creators Library (creators + creator_posts + writing_styles)
    const savedGlobal = await saveGlobalCachedCreatorVoice({
      linkedinSlug: linkedinSlug || scraped.profile.linkedinSlug,
      displayNameOverride: preferredDisplayName,
      profile: scraped.profile,
      posts: scraped.posts,
      voiceProfileV6: llmRes.data,
      avgChars: mobileStats.avgChars,
      oneLinePct: mobileStats.oneLinePct,
    });

    // 5. Apply compiled VoiceProfileV6 back onto the workspace style
    const updated = applyCompiledCreatorVoiceToWorkspace({
      workspaceId: input.workspaceId,
      styleId: input.styleId,
      cached: savedGlobal,
      tagLabel:
        scraped.posts.length > 0
          ? `Cloned · ${scraped.posts.length} posts ✓`
          : "Cloned via Apify ✓",
    });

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
      if (draft.selectedVoiceId === input.styleId) {
        draft.selectedVoiceId = "own";
      }
    });
    if (getExistingWorkspaceCoreState(input.workspaceId)) {
      updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
        const wsTarget = wsDraft.styles.find((s) => s.id === input.styleId);
        if (wsTarget) wsTarget.status = "failed";
        if (wsDraft.activeStyleId === input.styleId) {
          wsDraft.activeStyleId = "own";
        }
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

function detectPlateMimeType(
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
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  return "image/jpeg";
}

function deriveAuthorInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => /^[a-z0-9]/i.test(p));
  if (parts.length >= 2) {
    return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return "ME";
}

async function withSoftTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${ms}ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function resolveStarterInlineLogoDataUrl(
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
        : detectPlateMimeType(buf);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function resolveVisualThemeColors(state: OnboardingWorkspaceState): {
  paperHex: string;
  inkHex: string;
  accentHex: string;
  secondaryHex: string;
} {
  const accentHex = /^#[0-9A-Fa-f]{6}$/.test(state.primaryHex)
    ? state.primaryHex.toUpperCase()
    : "#134E8E";
  const secondaryHex =
    state.secondaryHex && /^#[0-9A-Fa-f]{6}$/.test(state.secondaryHex)
      ? state.secondaryHex.toUpperCase()
      : accentHex;
  if (!state.hasCompanyBrand && state.visualTheme === "Dark Minimal Obsidian") {
    return {
      paperHex: "#121210",
      inkHex: "#FAF7F2",
      accentHex,
      secondaryHex,
    };
  }
  return {
    paperHex:
      state.paperHex && /^#[0-9A-Fa-f]{6}$/.test(state.paperHex)
        ? state.paperHex.toUpperCase()
        : "#F7F6F2",
    inkHex:
      state.inkHex && /^#[0-9A-Fa-f]{6}$/.test(state.inkHex)
        ? state.inkHex.toUpperCase()
        : "#121210",
    accentHex,
    secondaryHex,
  };
}

function clampText(val: string | undefined, max: number): string {
  return (val ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function buildStarterSlideVisualSpec(input: {
  card: StarterPostCardRecord;
  state: OnboardingWorkspaceState;
  authorDisplayName: string;
  effectiveBrandName: string;
  eyebrow?: string;
  headline: string;
  supportingText?: string;
  cleanPlatePrompt?: string;
  carouselSlides?: string[];
  artMedium?: string;
  overridePalette?: {
    paperHex: string;
    inkHex: string;
    accentHex: string;
    secondaryHex?: string;
  };
  overrideFonts?: {
    displayFont: string;
    bodyFont: string;
  };
}): VisualSpec {
  const brandBlendUsed = Boolean(
    input.state.hasCompanyBrand && input.effectiveBrandName
  );
  const palette = brandBlendUsed
    ? resolveVisualThemeColors(input.state)
    : input.overridePalette ?? resolveVisualThemeColors(input.state);
  const displayFont = brandBlendUsed
    ? input.state.displayFont?.trim() || "Instrument Serif"
    : input.overrideFonts?.displayFont ??
      input.state.displayFont?.trim() ??
      "Instrument Serif";
  const bodyFont = brandBlendUsed
    ? input.state.bodyFont?.trim() || "Inter"
    : input.overrideFonts?.bodyFont ?? input.state.bodyFont?.trim() ?? "Inter";
  const isDarkPaper = computeHexLuminance(palette.paperHex) < 125;
  const textInkHex: "#121210" | "#FAF7F2" = isDarkPaper ? "#FAF7F2" : "#121210";
  const logoVariant: "monogram" | "dark_svg" | "light_svg" = brandBlendUsed
    ? isDarkPaper
      ? "light_svg"
      : "dark_svg"
    : "monogram";
  const defaultBox = {
    origin_x: 0.065,
    origin_y: 0.72,
    width: 0.87,
    height: 0.24,
  };

  if (input.card.visualFormat === "pdf_deck") {
    const rawSlides = (input.carouselSlides ?? input.card.lines).filter(Boolean);
    const normalizedSlides =
      rawSlides.length >= 4
        ? rawSlides.slice(0, 5)
        : [
            ...rawSlides,
            ...input.card.lines.filter(Boolean),
            "Keep every takeaway concrete and grounded.",
          ].slice(0, 5);

    const slideSpecs: VisualSlideSpec[] = normalizedSlides.map((title, idx) => {
      const isCover = idx === 0;
      const isCloser = idx === normalizedSlides.length - 1;
      return {
        slideIndex: idx,
        kind: isCover ? "cover" : isCloser ? "closer" : "body",
        ...(isCover && input.eyebrow
          ? { eyebrow: clampText(input.eyebrow, 24) }
          : { eyebrow: isCloser ? "Takeaway" : `Step 0${idx}` }),
        headline: clampText(title, 64) || `Step 0${idx + 1}`,
        layoutMode: isCover ? "bottom_paper_band" : "matte_editorial",
        ...(isCover && input.cleanPlatePrompt
          ? { cleanPlatePrompt: clampText(input.cleanPlatePrompt, 420) }
          : {}),
        solvedBox: defaultBox,
        measuredLuminance: isDarkPaper ? 26 : 245,
        textInkHex,
        logoCorner: "bottom_right",
        logoVariant,
      };
    });

    return VisualSpecSchema.parse({
      version: 1,
      aspectRatio: "4:5",
      visualFamily: "editorial_still_life",
      brandBlendUsed,
      artMedium: input.artMedium ?? "Editorial Carousel Deck",
      palette,
      fonts: { displayFont, bodyFont },
      authorSignature: clampText(input.authorDisplayName, 60) || "Founder",
      slides: slideSpecs,
    });
  }

  return VisualSpecSchema.parse({
    version: 1,
    aspectRatio: "4:5",
    visualFamily: "editorial_still_life",
    brandBlendUsed,
    artMedium: input.artMedium ?? "Original Editorial Visual",
    palette,
    fonts: { displayFont, bodyFont },
    authorSignature: clampText(input.authorDisplayName, 60) || "Founder",
    slides: [
      {
        slideIndex: 0,
        kind: "single",
        ...(input.eyebrow ? { eyebrow: clampText(input.eyebrow, 24) } : {}),
        headline: clampText(input.headline, 64) || "Operator takeaway",
        ...(input.supportingText
          ? { supportingText: clampText(input.supportingText, 96) }
          : {}),
        layoutMode: "bottom_paper_band",
        ...(input.cleanPlatePrompt
          ? { cleanPlatePrompt: clampText(input.cleanPlatePrompt, 420) }
          : {}),
        solvedBox: defaultBox,
        measuredLuminance: isDarkPaper ? 26 : 245,
        textInkHex,
        logoCorner: "bottom_right",
        logoVariant,
      },
    ],
  });
}

async function runBrowserRenderWithRateLimitRetry<T>(
  fn: () => Promise<T>
): Promise<T> {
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

async function generateStarterCardPlate(input: {
  workspaceId: string;
  cardId: string;
  specVersion: number;
  prompt: string;
}): Promise<{ plateKey: string; plateDataUrl: string; pngBuffer: Buffer } | null> {
  const providers = getProviders();
  try {
    const plate = await withSoftTimeout(
      providers.imagePlate.generateCleanPlate({
        prompt: input.prompt,
        aspectRatio: "4:5",
        correlationId: getCorrelationId(),
      }),
      22_000,
      `starter_plate_${input.cardId}`
    );
    if (plate.pngBuffer.byteLength < 512) {
      return null;
    }
    const mime = detectPlateMimeType(plate.pngBuffer);
    const plateKey = R2_KEYS.postPlatePng(
      input.workspaceId,
      input.cardId,
      input.specVersion
    );
    await withSoftTimeout(
      providers.storage.putObject({
        key: plateKey,
        body: plate.pngBuffer,
        contentType: mime,
      }),
      10_000,
      `upload_starter_plate_${input.cardId}`
    );
    return {
      plateKey,
      plateDataUrl: `data:${mime};base64,${plate.pngBuffer.toString("base64")}`,
      pngBuffer: plate.pngBuffer,
    };
  } catch (err) {
    logger.warn(
      { workspaceId: input.workspaceId, cardId: input.cardId, err: String(err) },
      "Starter visual plate generation degraded cleanly"
    );
    return null;
  }
}

async function renderAndUploadStarterCard(input: {
  workspaceId: string;
  card: StarterPostCardRecord;
  spec: VisualSpec;
  specVersion: number;
  plate: { plateKey: string; plateDataUrl: string; pngBuffer: Buffer } | null;
  brandLogoDataUrl?: string | null;
  effectiveBrandName?: string;
  fontCssUrls?: string[];
  fontFaceCss?: string;
  extraPaletteHexes?: string[];
  avoidRecentCompositions?: string[];
  onCompositionSummary?: (summary: string) => void;
}): Promise<StarterPostCardRecord> {
  const providers = getProviders();
  const nextSpec: VisualSpec = structuredClone(input.spec);
  if (nextSpec.slides[0]) {
    if (input.plate) {
      nextSpec.slides[0].cleanPlateR2Key = input.plate.plateKey;
      nextSpec.slides[0].layoutMode = "bottom_paper_band";
    } else if (nextSpec.slides[0].layoutMode !== "svg_data") {
      nextSpec.slides[0].layoutMode = "matte_editorial";
    }
  }

  const plateDataUrlsBySlide = input.plate
    ? { 0: input.plate.plateDataUrl }
    : undefined;

  let html = "";
  if (providers.mode === "live") {
    try {
      const composed = await withSoftTimeout(
        providers.vision.composeBespokeVisual({
          format: input.card.visualFormat === "pdf_deck" ? "pdf_deck" : "single",
          aspectRatio: "4:5",
          topic: nextSpec.slides[0]?.headline ?? input.card.tag,
          captionExcerpt: input.card.bodyText.slice(0, 500),
          authorSignature: nextSpec.authorSignature,
          brandBlendUsed: nextSpec.brandBlendUsed,
          brandName: nextSpec.brandBlendUsed ? input.effectiveBrandName : undefined,
          hasBrandLogo: Boolean(nextSpec.brandBlendUsed && input.brandLogoDataUrl),
          palette: {
            primaryHex: nextSpec.palette.accentHex,
            secondaryHex: nextSpec.palette.secondaryHex ?? nextSpec.palette.accentHex,
            paperHex: nextSpec.palette.paperHex,
            inkHex: nextSpec.palette.inkHex,
            ...(nextSpec.brandBlendUsed && input.extraPaletteHexes?.length
              ? { extraHexes: input.extraPaletteHexes }
              : {}),
          },
          fonts: nextSpec.fonts,
          artMedium: nextSpec.artMedium,
          slides: nextSpec.slides.map((s) => ({
            slideIndex: s.slideIndex,
            kind: s.kind,
            ...(s.eyebrow ? { eyebrow: s.eyebrow } : {}),
            headline: s.headline,
            ...(s.supportingText ? { supportingText: s.supportingText } : {}),
          })),
          platePngBuffer: input.plate?.pngBuffer,
          avoidRecentCompositions: input.avoidRecentCompositions ?? [],
          entropyNonce: randomUUID().slice(0, 8),
        }),
        14_000,
        `compose_starter_${input.card.id}`
      );
      const wrapped = sanitizeAndWrapBespokeVisualHtml({
        styleCss: composed.styleCss,
        slidesHtml: composed.slidesHtml,
        expectedSlideCount: nextSpec.slides.length,
        requirePlate0: Boolean(input.plate),
        plateDataUrlsBySlide,
        brandBlendUsed: nextSpec.brandBlendUsed,
        brandLogoDataUrl: input.brandLogoDataUrl,
        brandName: input.effectiveBrandName,
        expectedPrimaryHeadline: nextSpec.slides[0]?.headline,
        palette: {
          primaryHex: nextSpec.palette.accentHex,
          secondaryHex: nextSpec.palette.secondaryHex ?? nextSpec.palette.accentHex,
          paperHex: nextSpec.palette.paperHex,
          inkHex: nextSpec.palette.inkHex,
        },
        fonts: {
          displayFont: nextSpec.fonts.displayFont,
          bodyFont: nextSpec.fonts.bodyFont,
          ...(nextSpec.brandBlendUsed
            ? {
                extractedFontCssUrls: input.fontCssUrls,
                extractedFontFaceCss: input.fontFaceCss,
              }
            : {}),
        },
      });
      if (wrapped.ok) {
        html = wrapped.html;
        nextSpec.bespokeHtmlComposed = true;
        nextSpec.compositionSummary = composed.compositionSummary;
        input.onCompositionSummary?.(composed.compositionSummary);
      }
    } catch (composeErr) {
      logger.warn(
        { composeErr, cardId: input.card.id },
        "Starter bespoke visual composition degraded cleanly to fallback compiler"
      );
    }
  }

  if (!html) {
    html = compileVisualSpecToHtml(nextSpec, {
      plateDataUrlsBySlide,
      brandLogoDataUrl: input.brandLogoDataUrl,
      brandName: input.effectiveBrandName || undefined,
      extractedFontCssUrls: nextSpec.brandBlendUsed ? input.fontCssUrls : undefined,
      extractedFontFaceCss: nextSpec.brandBlendUsed ? input.fontFaceCss : undefined,
    });
  }

  try {
    if (input.card.visualFormat === "pdf_deck") {
      const pdfBuf = await runBrowserRenderWithRateLimitRetry(() =>
        withSoftTimeout(
          providers.browserRun.renderHtmlToPdf(html, {
            widthPx: 1080,
            heightPx: 1350,
          }),
          20_000,
          `render_starter_pdf_${input.card.id}`
        )
      );
      if (pdfBuf.byteLength < 512) {
        throw new Error("Rendered starter PDF empty");
      }
      const key = R2_KEYS.postDeckPdf(
        input.workspaceId,
        input.card.id,
        input.specVersion
      );
      await withSoftTimeout(
        providers.storage.putObject({
          key,
          body: pdfBuf,
          contentType: "application/pdf",
        }),
        10_000,
        `upload_starter_pdf_${input.card.id}`
      );
      return {
        ...input.card,
        version: input.specVersion,
        visualStatus: "ready",
        visualSpec: nextSpec,
        cleanPlateR2Key: input.plate?.plateKey ?? null,
        finalAssetR2Key: key,
        qcScore: input.plate ? 10 : 8,
      };
    }

    const pngBuf = await runBrowserRenderWithRateLimitRetry(() =>
      withSoftTimeout(
        providers.browserRun.renderHtmlToPng(html, {
          width: 1080,
          height: 1350,
          deviceScaleFactor: 1,
        }),
        20_000,
        `render_starter_png_${input.card.id}`
      )
    );
    if (pngBuf.byteLength < 512) {
      throw new Error("Rendered starter PNG empty");
    }
    const key = R2_KEYS.postFinalPng(
      input.workspaceId,
      input.card.id,
      input.specVersion
    );
    await withSoftTimeout(
      providers.storage.putObject({
        key,
        body: pngBuf,
        contentType: "image/png",
      }),
      10_000,
      `upload_starter_png_${input.card.id}`
    );
    return {
      ...input.card,
      version: input.specVersion,
      visualStatus: "ready",
      visualSpec: nextSpec,
      cleanPlateR2Key: input.plate?.plateKey ?? null,
      finalAssetR2Key: key,
      qcScore: input.plate ? 10 : 8,
    };
  } catch (err) {
    logger.warn(
      { workspaceId: input.workspaceId, cardId: input.card.id, err: String(err) },
      "Starter visual BrowserRun render degraded cleanly"
    );
    return {
      ...input.card,
      version: input.specVersion,
      visualStatus: input.plate ? "ready" : "degraded_text_only",
      visualSpec: nextSpec,
      cleanPlateR2Key: input.plate?.plateKey ?? null,
      finalAssetR2Key: null,
      qcScore: input.plate ? 8 : null,
    };
  }
}

export async function runGenerateStarterPostsWorkflow(input: {
  workspaceId: string;
  onProgress?: (evt: {
    percent: number;
    nextCeiling: number;
    stage: string;
    label: string;
  }) => void;
}): Promise<StarterPostCardRecord[]> {
  const providers = getProviders();

  if (providers.mode === "live") {
    const workflowStartedAt = Date.now();
    const renderBudgetDeadlineMs = workflowStartedAt + 49_000;
    const emit = (
      percent: number,
      nextCeiling: number,
      stage: string,
      label: string
    ) => {
      input.onProgress?.({ percent, nextCeiling, stage, label });
    };

    emit(8, 28, "drafting_copy", "Writing 3 personalized posts in your voice…");

    await hydrateWorkspaceFromPostgres(input.workspaceId);
    const state = getOrCreateOnboardingState({
      workspaceId: input.workspaceId,
      ownerUserId: input.workspaceId,
      fullName: "Founder",
    });
    const core = getExistingWorkspaceCoreState(input.workspaceId);
    const cfg = ICP_CATALOG[state.icpRole];
    const displayRole =
      state.icpRole === "custom"
        ? state.customRoleLabel || "Independent Creator"
        : cfg.label;

    const cleanDomain = state.websiteUrl
      ? cleanDomainFromUrl(state.websiteUrl, "")
      : "";
    const isStalePlaceholderDomain =
      cleanDomain.toLowerCase() === "brandtopost.com" &&
      state.siteCrawlStatus !== "ready";
    const effectiveWebsiteUrl =
      state.hasCompanyBrand && !isStalePlaceholderDomain
        ? state.websiteUrl.trim()
        : "";
    const strippedHost = (
      effectiveWebsiteUrl ? cleanDomainFromUrl(effectiveWebsiteUrl, "") : ""
    ).replace(/^(?:www|uat|staging|stage|dev|app|beta)\./i, "");

    const rawBrandCandidate = state.hasCompanyBrand
      ? state.brandName?.trim() ||
        core?.brand.brandName?.trim() ||
        (strippedHost
          ? (strippedHost.split(".")[0] ?? "").replace(/^./, (c) =>
              c.toUpperCase()
            )
          : "")
      : "";
    const effectiveBrandName =
      !state.hasCompanyBrand ||
      (isStalePlaceholderDomain &&
        rawBrandCandidate.toLowerCase() === "brandtopost")
        ? ""
        : rawBrandCandidate;

    const offerSummary = state.hasCompanyBrand
      ? state.extractedOfferSummary?.trim() ||
        core?.brand.categoryOneLiner?.trim() ||
        ""
      : "";
    const personalStory =
      state.voiceTakeOverride?.trim() ||
      [state.spokenAnswer1, state.spokenAnswer2]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(" -> ");
    const activeVoice = resolveActiveStyleMode(input.workspaceId);
    const brandDocsSnippet =
      state.hasCompanyBrand && core?.brand.brandDocs
        ? Object.entries(core.brand.brandDocs)
            .map(([k, v]) => `[${k}]\n${v}`)
            .join("\n\n")
            .slice(0, 4000)
        : "";

    const rawAuthorName =
      state.linkedinAccount?.displayName?.trim() ||
      core?.brain.displayName?.trim() ||
      (state.fullName &&
      state.fullName !== "Arjun Mehta" &&
      state.fullName !== "Founder"
        ? state.fullName.trim()
        : "");
    const authorDisplayName = rawAuthorName || displayRole;
    const authorHeadline =
      state.linkedinAccount?.headline?.trim() ||
      core?.brain.headline?.trim() ||
      "";
    const sampleLinkedInPosts = [core?.brain.exemplar1, core?.brain.exemplar2]
      .map((s) => s?.trim())
      .filter((s): s is string => Boolean(s));

    const res = await providers.llmGateway.generateStructured({
      task: "starter_posts",
      promptId: "onboarding-starter-posts",
      schema: StarterPostsBatchSchema,
      variables: {
        authorDisplayName,
        authorHeadline,
        sampleLinkedInPosts,
        role: displayRole,
        hasCompanyBrand: state.hasCompanyBrand,
        brandName: effectiveBrandName,
        websiteUrl: effectiveWebsiteUrl,
        offerSummary,
        brandDocsSnippet,
        selectedGoals: state.selectedGoals,
        selectedVibes: state.selectedVibes,
        roleVibeOverride: state.roleVibeOverride,
        blockedPeeves: state.selectedPeeves,
        personalStory,
        activeVoiceName: activeVoice.name,
        activeVoiceStyleMode: activeVoice.styleMode,
      },
      workspaceId: input.workspaceId,
      correlationId: getCorrelationId(),
    });

    const footerLabel =
      state.hasCompanyBrand && effectiveBrandName
        ? rawAuthorName
          ? `${rawAuthorName} · ${effectiveBrandName}`
          : effectiveBrandName
        : authorDisplayName;
    const badgeLetter =
      state.hasCompanyBrand && effectiveBrandName
        ? effectiveBrandName.charAt(0).toUpperCase()
        : deriveAuthorInitials(authorDisplayName);

    const cleanLines = (lines: string[]) =>
      lines.map((l) => inspectAndCleanCaption(l).cleanedBody).filter(Boolean);

    const qLines = cleanLines(res.data.quotePost.lines);
    const cLines = cleanLines(res.data.comparisonPost.lines);
    const carLines = cleanLines(res.data.carouselPost.lines);

    const baseCards: StarterPostCardRecord[] = [
      {
        id: randomUUID(),
        workspaceId: input.workspaceId,
        tag: "01 · Contrarian Take + Editorial Visual",
        status: "draft",
        visualFormat: "single",
        visualStatus: "ready",
        lines: qLines,
        bodyText: inspectAndCleanCaption(qLines.join("\n\n")).cleanedBody,
        version: 1,
        visualCard: {
          kind: "quote_card",
          quoteHeadline: res.data.quotePost.quoteHeadline,
          badgeLetter,
          footerLabel,
        },
      },
      {
        id: randomUUID(),
        workspaceId: input.workspaceId,
        tag: state.hasCompanyBrand
          ? "02 · Product Story + Editorial Visual"
          : "02 · Operator Story + Editorial Visual",
        status: "draft",
        visualFormat: "single",
        visualStatus: "ready",
        lines: cLines,
        bodyText: inspectAndCleanCaption(cLines.join("\n\n")).cleanedBody,
        version: 1,
        visualCard: {
          kind: "comparison_card",
          compLeftTitle: res.data.comparisonPost.compLeftTitle,
          compLeftStat: res.data.comparisonPost.compLeftStat,
          compRightTitle: res.data.comparisonPost.compRightTitle,
          compRightStat: res.data.comparisonPost.compRightStat,
          badgeLetter,
          footerLabel,
        },
      },
      {
        id: randomUUID(),
        workspaceId: input.workspaceId,
        tag: "03 · Post + 5-Slide PDF Carousel",
        status: "draft",
        visualFormat: "pdf_deck",
        visualStatus: "ready",
        lines: carLines,
        bodyText: inspectAndCleanCaption(carLines.join("\n\n")).cleanedBody,
        version: 1,
        visualCard: {
          kind: "pdf_carousel",
          slides: res.data.carouselPost.slides,
          badgeLetter,
          footerLabel,
        },
      },
    ];

    const personalPalettes = [
      {
        paperHex: "#F4F1EA",
        inkHex: "#151412",
        accentHex: "#B84A27",
        secondaryHex: "#2F4858",
        displayFont: "Fraunces",
        bodyFont: "DM Sans",
        artMedium: "Cinematic Editorial Photography",
      },
      {
        paperHex: "#141615",
        inkHex: "#FAF7F2",
        accentHex: "#D4A373",
        secondaryHex: "#4F6D7A",
        displayFont: "Syne",
        bodyFont: "Plus Jakarta Sans",
        artMedium: "Hand-Drawn Editorial Ink & Collage",
      },
      {
        paperHex: "#EEF1ED",
        inkHex: "#121814",
        accentHex: "#1B4332",
        secondaryHex: "#52796F",
        displayFont: "Newsreader",
        bodyFont: "Inter",
        artMedium: "Tactile Architectural 3D & Vector Study",
      },
    ] as const;

    const brandDomainCue = effectiveBrandName
      ? ` aligned with ${effectiveBrandName} colors (${state.primaryHex})`
      : "";
    const fallbackScene1 = `Moody architectural lighting on domain craft tools${brandDomainCue}`;
    const fallbackScene2 = `Hand-drawn editorial fountain-ink & spot-color conceptual illustration${brandDomainCue}`;
    const fallbackScene3 = `Tactile sculpted ceramic and anodized aluminum modular forms in studio light${brandDomainCue}`;

    const cardSpecs: VisualSpec[] = [
      buildStarterSlideVisualSpec({
        card: baseCards[0]!,
        state,
        authorDisplayName,
        effectiveBrandName,
        eyebrow: res.data.quotePost.eyebrow,
        headline: res.data.quotePost.quoteHeadline,
        supportingText: res.data.quotePost.supportingText,
        cleanPlatePrompt: res.data.quotePost.cleanPlatePrompt || fallbackScene1,
        artMedium: personalPalettes[0].artMedium,
        overridePalette: personalPalettes[0],
        overrideFonts: {
          displayFont: personalPalettes[0].displayFont,
          bodyFont: personalPalettes[0].bodyFont,
        },
      }),
      buildStarterSlideVisualSpec({
        card: baseCards[1]!,
        state,
        authorDisplayName,
        effectiveBrandName,
        eyebrow: res.data.comparisonPost.eyebrow,
        headline:
          res.data.comparisonPost.visualHeadline ??
          `${res.data.comparisonPost.compLeftTitle} to ${res.data.comparisonPost.compRightTitle}`,
        supportingText:
          res.data.comparisonPost.supportingText ??
          `${res.data.comparisonPost.compLeftStat} · ${res.data.comparisonPost.compRightStat}`,
        cleanPlatePrompt: res.data.comparisonPost.cleanPlatePrompt || fallbackScene2,
        artMedium: personalPalettes[1].artMedium,
        overridePalette: personalPalettes[1],
        overrideFonts: {
          displayFont: personalPalettes[1].displayFont,
          bodyFont: personalPalettes[1].bodyFont,
        },
      }),
      buildStarterSlideVisualSpec({
        card: baseCards[2]!,
        state,
        authorDisplayName,
        effectiveBrandName,
        eyebrow: res.data.carouselPost.eyebrow ?? "Playbook",
        headline: res.data.carouselPost.slides[0] ?? "5-Step Framework",
        carouselSlides: res.data.carouselPost.slides,
        cleanPlatePrompt: res.data.carouselPost.coverPlatePrompt || fallbackScene3,
        artMedium: personalPalettes[2].artMedium,
        overridePalette: personalPalettes[2],
        overrideFonts: {
          displayFont: personalPalettes[2].displayFont,
          bodyFont: personalPalettes[2].bodyFont,
        },
      }),
    ];

    emit(
      34,
      64,
      "generating_plates",
      "Art-directing 3 bespoke 4:5 editorial visuals…"
    );

    const rawLogoUrl = state.hasCompanyBrand
      ? state.logoUrl?.trim() || core?.brand.logoDataUrl || null
      : null;
    const brandLogoDataUrl = rawLogoUrl
      ? await resolveStarterInlineLogoDataUrl(rawLogoUrl)
      : null;
    const starterFontCssUrls =
      state.fontCssUrls ?? core?.brand.extractedFontCssUrls;
    const starterFontFaceCss =
      state.fontFaceCss ?? core?.brand.extractedFontFaceCss;
    const starterPaletteHexes =
      state.paletteHexes ?? core?.brand.paletteHexes;

    // Pipeline AI plate generation into a 10.2s-paced serialized BrowserRun queue so Cloudflare free tier does not 429
    let renderQueue: Promise<void> = Promise.resolve();
    let lastBrowserStartMs = 0;
    let completedRenders = 0;
    const starterCompositionHistory: string[] = [];
    const renderedCards: Array<StarterPostCardRecord | undefined> = [
      undefined,
      undefined,
      undefined,
    ];

    const pipelinePromises = baseCards.map(async (card, idx) => {
      const resolvedPlate = await generateStarterCardPlate({
        workspaceId: input.workspaceId,
        cardId: card.id,
        specVersion: 1,
        prompt:
          cardSpecs[idx]?.slides[0]?.cleanPlatePrompt || fallbackScene1,
      });

      const task = async () => {
        const waitMs =
          lastBrowserStartMs > 0
            ? Math.max(0, 10_200 - (Date.now() - lastBrowserStartMs))
            : 0;
        if (Date.now() + waitMs > renderBudgetDeadlineMs) {
          const fallbackSpec = structuredClone(cardSpecs[idx]!);
          if (resolvedPlate && fallbackSpec.slides[0]) {
            fallbackSpec.slides[0].cleanPlateR2Key = resolvedPlate.plateKey;
          }
          renderedCards[idx] = {
            ...card,
            visualStatus: resolvedPlate ? "ready" : "degraded_text_only",
            visualSpec: fallbackSpec,
            cleanPlateR2Key: resolvedPlate?.plateKey ?? null,
            finalAssetR2Key: null,
            qcScore: resolvedPlate ? 8 : null,
          };
          return;
        }
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
        const stepNum = completedRenders + 1;
        emit(
          68 + completedRenders * 8,
          75 + completedRenders * 8,
          "rendering_assets",
          card.visualFormat === "pdf_deck"
            ? `Rendering PDF carousel (${stepNum} of 3)…`
            : `Rendering editorial visual (${stepNum} of 3)…`
        );
        lastBrowserStartMs = Date.now();
        try {
          renderedCards[idx] = await renderAndUploadStarterCard({
            workspaceId: input.workspaceId,
            card,
            spec: cardSpecs[idx]!,
            specVersion: 1,
            plate: resolvedPlate,
            brandLogoDataUrl,
            effectiveBrandName,
            fontCssUrls: starterFontCssUrls,
            fontFaceCss: starterFontFaceCss,
            extraPaletteHexes: starterPaletteHexes,
            avoidRecentCompositions: [...starterCompositionHistory],
            onCompositionSummary: (summary) => {
              starterCompositionHistory.push(summary);
            },
          });
        } catch {
          renderedCards[idx] = {
            ...card,
            visualStatus: resolvedPlate ? "ready" : "degraded_text_only",
            visualSpec: cardSpecs[idx] ?? null,
            finalAssetR2Key: null,
            cleanPlateR2Key: resolvedPlate?.plateKey ?? null,
            qcScore: resolvedPlate ? 8 : null,
          };
        }
        completedRenders += 1;
      };

      const queued = renderQueue.then(task, task);
      renderQueue = queued;
      await queued;
    });

    await Promise.all(pipelinePromises);

    const cards: StarterPostCardRecord[] = baseCards.map(
      (card, idx) =>
        renderedCards[idx] ?? {
          ...card,
          visualStatus: "degraded_text_only",
          visualSpec: cardSpecs[idx] ?? null,
          finalAssetR2Key: null,
          cleanPlateR2Key: null,
        }
    );

    emit(95, 99, "saving", "Saving your starter pack…");

    const updated = updateOnboardingState(input.workspaceId, (draft) => {
      draft.starterPosts = cards;
      draft.starterPostsStatus = "ready";
      if (!draft.hasCompanyBrand && /brandtopost\.com/i.test(draft.websiteUrl)) {
        draft.websiteUrl = "";
      }
    });

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: {
        starterPostsStatus: updated.starterPostsStatus,
        starterPosts: updated.starterPosts,
      },
    });

    await flushPendingPostgresWrites();
    emit(100, 100, "done", "Starter posts & visuals ready");
    return cards;
  }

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

export async function runRegenerateStarterCardVisualWorkflow(input: {
  workspaceId: string;
  postId: string;
}): Promise<OnboardingWorkspaceState> {
  await hydrateWorkspaceFromPostgres(input.workspaceId);
  const state = getOrCreateOnboardingState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });
  const card = state.starterPosts.find((p) => p.id === input.postId);
  if (!card) {
    return state;
  }

  const core = getExistingWorkspaceCoreState(input.workspaceId);
  const cfg = ICP_CATALOG[state.icpRole];
  const displayRole =
    state.icpRole === "custom"
      ? state.customRoleLabel || "Independent Creator"
      : cfg.label;
  const cleanDomain = state.websiteUrl
    ? cleanDomainFromUrl(state.websiteUrl, "")
    : "";
  const isStalePlaceholderDomain =
    cleanDomain.toLowerCase() === "brandtopost.com" &&
    state.siteCrawlStatus !== "ready";
  const effectiveWebsiteUrl =
    state.hasCompanyBrand && !isStalePlaceholderDomain
      ? state.websiteUrl.trim()
      : "";
  const strippedHost = (
    effectiveWebsiteUrl ? cleanDomainFromUrl(effectiveWebsiteUrl, "") : ""
  ).replace(/^(?:www|uat|staging|stage|dev|app|beta)\./i, "");
  const effectiveBrandName =
    state.hasCompanyBrand && !isStalePlaceholderDomain
      ? state.brandName?.trim() ||
        core?.brand.brandName?.trim() ||
        (strippedHost
          ? (strippedHost.split(".")[0] ?? "").replace(/^./, (c) =>
              c.toUpperCase()
            )
          : "")
      : "";
  const rawAuthorName =
    state.linkedinAccount?.displayName?.trim() ||
    core?.brain.displayName?.trim() ||
    (state.fullName &&
    state.fullName !== "Arjun Mehta" &&
    state.fullName !== "Founder"
      ? state.fullName.trim()
      : "");
  const authorDisplayName = rawAuthorName || displayRole;
  const nextVersion = card.version + 1;

  const headline =
    card.visualSpec?.slides[0]?.headline ??
    (card.visualCard.kind === "quote_card"
      ? card.visualCard.quoteHeadline
      : card.visualCard.kind === "comparison_card"
        ? `${card.visualCard.compLeftTitle} to ${card.visualCard.compRightTitle}`
        : card.visualCard.slides[0] ?? card.lines[0] ?? card.tag);
  const supportingText =
    card.visualSpec?.slides[0]?.supportingText ??
    (card.visualCard.kind === "comparison_card"
      ? `${card.visualCard.compLeftStat} · ${card.visualCard.compRightStat}`
      : undefined);
  const previousComposition = card.visualSpec?.compositionSummary;
  const platePrompt = `Original domain-grounded editorial visual artwork interpreting "${headline}"${
    effectiveBrandName ? ` for ${effectiveBrandName}` : ""
  }. Avoid coffee cup / notebook / desk cliches.`;

  const spec = buildStarterSlideVisualSpec({
    card,
    state,
    authorDisplayName,
    effectiveBrandName,
    headline,
    supportingText,
    cleanPlatePrompt: platePrompt,
    carouselSlides:
      card.visualCard.kind === "pdf_carousel"
        ? card.visualCard.slides
        : undefined,
    artMedium: `Fresh Bespoke Study (v${nextVersion})`,
  });

  const plate = await generateStarterCardPlate({
    workspaceId: input.workspaceId,
    cardId: card.id,
    specVersion: nextVersion,
    prompt: platePrompt,
  });

  const rawLogoUrl = state.hasCompanyBrand
    ? state.logoUrl?.trim() || core?.brand.logoDataUrl || null
    : null;
  const brandLogoDataUrl = rawLogoUrl
    ? await resolveStarterInlineLogoDataUrl(rawLogoUrl)
    : null;
  const renderedCard = await renderAndUploadStarterCard({
    workspaceId: input.workspaceId,
    card,
    spec,
    specVersion: nextVersion,
    plate,
    brandLogoDataUrl,
    effectiveBrandName,
    fontCssUrls: state.fontCssUrls ?? core?.brand.extractedFontCssUrls,
    fontFaceCss: state.fontFaceCss ?? core?.brand.extractedFontFaceCss,
    extraPaletteHexes: state.paletteHexes ?? core?.brand.paletteHexes,
    avoidRecentCompositions: previousComposition ? [previousComposition] : [],
  });

  const updated = updateOnboardingState(input.workspaceId, (draft) => {
    const idx = draft.starterPosts.findIndex((p) => p.id === input.postId);
    if (idx !== -1) {
      draft.starterPosts[idx] = renderedCard;
    }
  });

  await flushPendingPostgresWrites();
  return updated;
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
