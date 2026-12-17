import {
  VoiceProfileV6Schema,
  type ScrapedPostDto,
  type ScrapedProfileDto,
  type VoiceProfileV6,
} from "@brandtopost/contracts";
import { createLogger } from "@brandtopost/observability";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "./client";
import type { CompiledClonedVoiceSnapshot } from "./onboarding-store";
import {
  deterministicUuidFromKey,
  isLivePostgresMode,
} from "./postgres-sync";
import { creatorPosts, creators, writingStyles } from "./schema";

const logger = createLogger("packages/db:creator-cache");

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface GlobalCachedCreatorVoice {
  creatorId: string;
  linkedinSlug: string;
  fullName: string;
  initials: string;
  headline: string;
  avatarUrl: string;
  avatarBg: string;
  followerCount: number;
  postsScrapedCount: number;
  styleMode: "contrarian" | "tactical" | "storyteller";
  compiledVoice: CompiledClonedVoiceSnapshot;
  scrapedAtMs: number;
}

const globalCreatorCacheRef = globalThis as unknown as {
  __btpGlobalCreatorsBySlug?: Map<string, GlobalCachedCreatorVoice>;
};

function getGlobalCreatorsMap(): Map<string, GlobalCachedCreatorVoice> {
  if (!globalCreatorCacheRef.__btpGlobalCreatorsBySlug) {
    globalCreatorCacheRef.__btpGlobalCreatorsBySlug = new Map<
      string,
      GlobalCachedCreatorVoice
    >();
  }
  return globalCreatorCacheRef.__btpGlobalCreatorsBySlug;
}

function deriveInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? "C";
    const last = parts[parts.length - 1]?.[0] ?? "V";
    return `${first}${last}`.toUpperCase();
  }
  return fullName.trim().slice(0, 2).toUpperCase() || "CV";
}

function deriveAvatarBg(slug: string): string {
  const palette = ["#134E8E", "#1B4332", "#7C2D12", "#18181B"] as const;
  const hash = slug
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return palette[hash % palette.length] ?? "#134E8E";
}

export function inferStyleModeFromVoiceSpec(
  spec: VoiceProfileV6
): "contrarian" | "tactical" | "storyteller" {
  if (spec.mobileFormatting.usesNumberedLists) {
    return "tactical";
  }
  const label = spec.vibeLabel.toLowerCase();
  if (
    label.includes("blunt") ||
    label.includes("contrarian") ||
    label.includes("sharp") ||
    label.includes("challenger")
  ) {
    return "contrarian";
  }
  return "storyteller";
}

export function buildCompiledVoiceFromSpec(input: {
  creatorName: string;
  postsCount: number;
  avgChars: number;
  oneLinePct: number;
  voiceProfileV6: VoiceProfileV6;
  topPostSample?: string;
}): CompiledClonedVoiceSnapshot {
  const spec = input.voiceProfileV6;
  const moves = spec.signatureMoves.slice(0, 3).map((m, idx) => ({
    label: `Signature Move ${idx + 1}`,
    desc: m,
  }));

  const hooks = [
    `Keep opening hook under ${spec.mobileFormatting.hookMaxChars} characters`,
    ...spec.signatureMoves.slice(0, 2),
  ];

  const rhythm = [
    `Max ${spec.mobileFormatting.maxLinesPerParagraph} lines per mobile block (${spec.mobileFormatting.targetCharsPerLine} chars/line)`,
    spec.mobileFormatting.usesNumberedLists
      ? "Uses crisp numbered breakdowns for multi-step points"
      : "Clean narrative line drops without bullet clutter",
    "Plain digits and concrete proof over vague adjectives",
  ];

  const banned =
    spec.hardRules.length > 0
      ? spec.hardRules
      : [
          "Never use em dashes (—)",
          "Zero emojis and zero hashtag spam",
        ];

  const cleanedTopSample = input.topPostSample?.trim();
  const samplePost =
    cleanedTopSample && cleanedTopSample.length >= 40
      ? cleanedTopSample.slice(0, 1200)
      : `Pattern distilled from ${input.creatorName}'s LinkedIn posts (${spec.vibeLabel}):\n\n1. Open with a sharp observation under ${spec.mobileFormatting.hookMaxChars} characters.\n2. Keep mobile blocks to ${spec.mobileFormatting.maxLinesPerParagraph} lines max.\n3. Close on one grounded takeaway backed by real work.`;

  return {
    sourceMeta: `Compiled from ${input.postsCount} LinkedIn posts via Apify · schema v6`,
    voiceProfileV6: spec,
    stats: {
      avgChars: `${Math.max(240, Math.round(input.avgChars))} chars`,
      oneLine: `${Math.min(95, Math.max(25, Math.round(input.oneLinePct)))}% 1-line`,
      hookMax: `< ${spec.mobileFormatting.hookMaxChars} chars`,
      clean: "0 emojis · 0 —",
    },
    hooks,
    rhythm,
    banned,
    moves:
      moves.length > 0
        ? moves
        : [
            {
              label: "Direct Opener",
              desc: "Lead with a concrete insight instead of a warm-up intro.",
            },
          ],
    samplePost,
  };
}

function computeBaselineMedianEngagement(posts: ScrapedPostDto[]): number {
  if (posts.length === 0) return 100;
  const scores = posts
    .map((p) => p.likesCount + p.commentsCount * 2 + p.repostsCount * 3)
    .sort((a, b) => a - b);
  const mid = Math.floor(scores.length / 2);
  const median = scores[mid] ?? 100;
  return Math.max(10, median);
}

export function listGlobalCachedCreatorVoices(): GlobalCachedCreatorVoice[] {
  return Array.from(getGlobalCreatorsMap().values()).sort(
    (a, b) => b.scrapedAtMs - a.scrapedAtMs
  );
}

export async function findGlobalCachedCreatorVoice(
  linkedinSlug: string
): Promise<GlobalCachedCreatorVoice | null> {
  const normalizedSlug = linkedinSlug.trim().toLowerCase();
  if (!normalizedSlug) return null;

  const map = getGlobalCreatorsMap();
  const inMem = map.get(normalizedSlug);
  if (inMem && Date.now() - inMem.scrapedAtMs < CACHE_TTL_MS) {
    return structuredClone(inMem);
  }

  if (!isLivePostgresMode()) {
    return null;
  }

  try {
    const db = getDb();
    const creatorRows = await db
      .select()
      .from(creators)
      .where(eq(creators.linkedinSlug, normalizedSlug))
      .limit(1);
    const creator = creatorRows[0];
    if (!creator || !creator.lastScrapedAt) {
      return null;
    }

    const scrapedAtMs = creator.lastScrapedAt.getTime();
    if (Date.now() - scrapedAtMs >= CACHE_TTL_MS) {
      return null;
    }

    const styleRows = await db
      .select()
      .from(writingStyles)
      .where(
        and(
          eq(writingStyles.creatorId, creator.id),
          isNull(writingStyles.workspaceId)
        )
      )
      .limit(1);
    const styleRow = styleRows[0];
    if (!styleRow) {
      return null;
    }

    const parsedSpec = VoiceProfileV6Schema.safeParse(styleRow.voiceSpecV6);
    if (!parsedSpec.success) {
      return null;
    }

    const compiledVoice = buildCompiledVoiceFromSpec({
      creatorName: creator.fullName,
      postsCount: 50,
      avgChars: 780,
      oneLinePct: 64,
      voiceProfileV6: parsedSpec.data,
      topPostSample: styleRow.samplePost,
    });

    const hydrated: GlobalCachedCreatorVoice = {
      creatorId: creator.id,
      linkedinSlug: normalizedSlug,
      fullName: creator.fullName,
      initials: deriveInitials(creator.fullName),
      headline: creator.headline ?? "",
      avatarUrl: creator.avatarUrl ?? "",
      avatarBg: deriveAvatarBg(normalizedSlug),
      followerCount: creator.followerCount ?? 0,
      postsScrapedCount: 50,
      styleMode: inferStyleModeFromVoiceSpec(parsedSpec.data),
      compiledVoice,
      scrapedAtMs,
    };

    map.set(normalizedSlug, hydrated);
    return structuredClone(hydrated);
  } catch (err) {
    logger.warn(
      { err, linkedinSlug: normalizedSlug },
      "Failed reading global creator cache from Postgres; continuing cleanly"
    );
    return null;
  }
}

export async function saveGlobalCachedCreatorVoice(input: {
  linkedinSlug: string;
  displayNameOverride?: string;
  profile: ScrapedProfileDto;
  posts: ScrapedPostDto[];
  voiceProfileV6: VoiceProfileV6;
  avgChars: number;
  oneLinePct: number;
}): Promise<GlobalCachedCreatorVoice> {
  const normalizedSlug = input.linkedinSlug.trim().toLowerCase();
  const creatorId = deterministicUuidFromKey(`creator:${normalizedSlug}`);
  const globalStyleId = deterministicUuidFromKey(
    `global_creator_style:${normalizedSlug}`
  );

  // Prefer human display name over generic placeholder like "Creator (slug)"
  const rawProfileName = input.profile.fullName.trim();
  const isGenericPlaceholder = /^creator\s*\(/i.test(rawProfileName);
  const resolvedFullName =
    (!isGenericPlaceholder && rawProfileName
      ? rawProfileName
      : input.displayNameOverride?.trim()) || rawProfileName || normalizedSlug;

  const sortedByEngagement = [...input.posts].sort(
    (a, b) =>
      b.likesCount +
      b.commentsCount * 2 +
      b.repostsCount * 3 -
      (a.likesCount + a.commentsCount * 2 + a.repostsCount * 3)
  );
  const topPost = sortedByEngagement[0];

  const compiledVoice = buildCompiledVoiceFromSpec({
    creatorName: resolvedFullName,
    postsCount: Math.max(input.posts.length, 1),
    avgChars: input.avgChars,
    oneLinePct: input.oneLinePct,
    voiceProfileV6: input.voiceProfileV6,
    topPostSample: topPost?.bodyText,
  });

  const cached: GlobalCachedCreatorVoice = {
    creatorId,
    linkedinSlug: normalizedSlug,
    fullName: resolvedFullName,
    initials: deriveInitials(resolvedFullName),
    headline: input.profile.headline ?? "",
    avatarUrl: input.profile.avatarUrl ?? "",
    avatarBg: deriveAvatarBg(normalizedSlug),
    followerCount: input.profile.followerCount ?? 0,
    postsScrapedCount: input.posts.length,
    styleMode: inferStyleModeFromVoiceSpec(input.voiceProfileV6),
    compiledVoice,
    scrapedAtMs: Date.now(),
  };

  getGlobalCreatorsMap().set(normalizedSlug, cached);

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const now = new Date();
      const baseline = computeBaselineMedianEngagement(input.posts);

      await db
        .insert(creators)
        .values({
          id: creatorId,
          linkedinSlug: normalizedSlug,
          fullName: resolvedFullName,
          headline: input.profile.headline ?? null,
          avatarUrl: input.profile.avatarUrl ?? null,
          followerCount: input.profile.followerCount ?? null,
          lastScrapedAt: now,
          baselineEngagement: baseline,
        })
        .onConflictDoUpdate({
          target: creators.linkedinSlug,
          set: {
            fullName: resolvedFullName,
            headline: input.profile.headline ?? null,
            avatarUrl: input.profile.avatarUrl ?? null,
            followerCount: input.profile.followerCount ?? null,
            lastScrapedAt: now,
            baselineEngagement: baseline,
          },
        });

      for (const post of input.posts) {
        const engagement =
          post.likesCount + post.commentsCount * 2 + post.repostsCount * 3;
        const outlierScore = Number((engagement / baseline).toFixed(2));
        const postId = deterministicUuidFromKey(
          `creator_post:${post.externalPostUrn}`
        );
        await db
          .insert(creatorPosts)
          .values({
            id: postId,
            creatorId,
            externalPostUrn: post.externalPostUrn,
            postUrl: post.postUrl ?? null,
            bodyText: post.bodyText,
            mediaJson: { kind: post.mediaKind, urls: [] },
            likesCount: post.likesCount,
            commentsCount: post.commentsCount,
            repostsCount: post.repostsCount,
            outlierScore,
            postedAt: new Date(post.postedAtIso),
          })
          .onConflictDoUpdate({
            target: creatorPosts.externalPostUrn,
            set: {
              bodyText: post.bodyText,
              likesCount: post.likesCount,
              commentsCount: post.commentsCount,
              repostsCount: post.repostsCount,
              outlierScore,
            },
          });
      }

      const voiceMarkdown = [
        `# ${resolvedFullName} — VoiceProfile v6 (${input.voiceProfileV6.vibeLabel})`,
        "",
        "## Hooks",
        ...compiledVoice.hooks.map((h) => `- ${h}`),
        "",
        "## Mobile Rhythm",
        ...compiledVoice.rhythm.map((r) => `- ${r}`),
        "",
        "## Hard Rules",
        ...compiledVoice.banned.map((b) => `- ${b}`),
      ].join("\n");

      await db
        .insert(writingStyles)
        .values({
          id: globalStyleId,
          workspaceId: null,
          creatorId,
          name: resolvedFullName,
          avatarUrl: input.profile.avatarUrl ?? null,
          status: "ready",
          voiceSpecV6: input.voiceProfileV6 as unknown as Record<string, unknown>,
          voiceMarkdown,
          samplePost: compiledVoice.samplePost,
        })
        .onConflictDoUpdate({
          target: writingStyles.id,
          set: {
            name: resolvedFullName,
            avatarUrl: input.profile.avatarUrl ?? null,
            status: "ready",
            voiceSpecV6: input.voiceProfileV6 as unknown as Record<
              string,
              unknown
            >,
            voiceMarkdown,
            samplePost: compiledVoice.samplePost,
          },
        });
    } catch (err) {
      logger.warn(
        { err, linkedinSlug: normalizedSlug },
        "Failed persisting global creator cache to Postgres; in-memory cache remains active"
      );
    }
  }

  return structuredClone(cached);
}
