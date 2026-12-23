"use server";

import { randomUUID } from "node:crypto";
import { R2_KEYS } from "@brandtopost/config";
import { HexColorSchema, TASK_IDS } from "@brandtopost/contracts";
import {
  cleanDomainFromUrl,
  dismissBrainPerformancePatternWorkflow,
  ensureFakeOnboardingJobRunnerRegistered,
  extractCanonicalLinkedInSlug,
  getAllIcpLibraryCreators,
  parseCreatorFromLinkedInInput,
  promoteOutlierToBrainExemplarWorkflow,
  refreshBrandMediaAssetsWorkflow,
  runLearnFromWorkspaceAnalyticsWorkflow,
  runSyncWorkspaceAnalyticsWorkflow,
  toggleBrainPerformanceLearningWorkflow,
} from "@brandtopost/core";
import {
  buildCompiledVoiceFromSpec,
  findGlobalCachedCreatorVoice,
  flushPendingPostgresWrites,
  getExistingOnboardingState,
  getOrCreateWorkspaceCoreState,
  updateOnboardingState,
  updateWorkspaceCoreState,
  type BrainStoryCategory,
  type WorkspaceCoreState,
  type WritingStyleEntry,
} from "@brandtopost/db";
import {
  getCorrelationId,
  withCorrelationContext,
} from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
  type AuthenticatedSessionUser,
} from "@brandtopost/providers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

async function requireAuthenticatedUser(): Promise<AuthenticatedSessionUser> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

async function enqueueBrainChapterEmbed(
  workspaceId: string,
  chapterKey: string
): Promise<void> {
  ensureFakeOnboardingJobRunnerRegistered();
  const providers = getProviders();
  await providers.jobQueue.enqueue(
    TASK_IDS.brainEmbedChapter,
    {
      workspaceId,
      chapterKey,
      correlationId: getCorrelationId(),
    },
    {
      idempotencyKey: `embed:${workspaceId}:${chapterKey}:${Date.now()}`,
    }
  );
}

export async function getWorkspaceCoreStateAction(): Promise<WorkspaceCoreState> {
  const user = await requireAuthenticatedUser();
  return getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
}

// ============================================================================
// MY BRAIN (/brain) SERVER ACTIONS
// ============================================================================

const BrainStoryCategorySchema = z.enum([
  "Call Story",
  "Real Win",
  "Mistake",
  "Build Log",
  "Career Pivot",
]);

const CareerChapterRowSchema = z.object({
  period: z.string().trim().min(1).max(40),
  role: z.string().trim().min(1).max(80),
  lesson: z.string().trim().min(1).max(320),
});

const UpdateBrainIdentitySchema = z.object({
  displayName: z.string().trim().min(1).max(100),
  headline: z.string().trim().max(260),
  archetype: z.string().trim().max(80).optional(),
  language: z.string().trim().max(60).optional(),
  location: z.string().trim().max(80).optional(),
  cadence: z.string().trim().max(60).optional(),
  bio: z.string().trim().max(1200),
  currentChapter: z.string().trim().max(1200),
  credentials: z.array(z.string().trim().min(1).max(240)).max(12),
  activeGoals: z.array(z.string().trim().min(1).max(120)).max(8),
  careerChapters: z.array(CareerChapterRowSchema).max(10),
});

export async function updateBrainIdentityAction(
  rawInput: z.input<typeof UpdateBrainIdentitySchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrainIdentitySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brain.displayName = input.displayName;
        draft.brain.headline = input.headline;
        if (input.archetype) draft.brain.archetype = input.archetype;
        if (input.language) draft.brain.language = input.language;
        if (input.location) draft.brain.location = input.location;
        if (input.cadence) draft.brain.cadence = input.cadence;
        draft.brain.bio = input.bio;
        draft.brain.currentChapter = input.currentChapter;
        draft.brain.credentials = input.credentials;
        draft.brain.activeGoals = input.activeGoals;
        draft.brain.careerChapters = input.careerChapters;
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "identity");
      revalidatePath("/brain");
      revalidatePath("/posts");
      return next;
    }
  );
}

const UpdateBrainExemplarsSchema = z.object({
  exemplar1: z.string().trim().min(1).max(3000),
  exemplar2: z.string().trim().min(1).max(3000),
});

export async function updateBrainExemplarsAction(
  rawInput: z.input<typeof UpdateBrainExemplarsSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrainExemplarsSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brain.exemplar1 = input.exemplar1;
        draft.brain.exemplar2 = input.exemplar2;
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "voice-exemplars");
      revalidatePath("/brain");
      return next;
    }
  );
}

const AddContrarianTakeSchema = z.object({
  myth: z.string().trim().min(3).max(280),
  stance: z.string().trim().min(3).max(280),
});

export async function addContrarianTakeAction(
  rawInput: z.input<typeof AddContrarianTakeSchema>
): Promise<WorkspaceCoreState> {
  const input = AddContrarianTakeSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brain.contrarianTakes.unshift({
          id: randomUUID(),
          myth: input.myth,
          stance: input.stance,
        });
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "beliefs");
      revalidatePath("/brain");
      return next;
    }
  );
}

const UpdateContrarianTakeSchema = z.object({
  id: z.string().min(1).max(80),
  myth: z.string().trim().min(3).max(280),
  stance: z.string().trim().min(3).max(280),
});

export async function updateContrarianTakeAction(
  rawInput: z.input<typeof UpdateContrarianTakeSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateContrarianTakeSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const target = draft.brain.contrarianTakes.find(
          (item) => item.id === input.id
        );
        if (target) {
          target.myth = input.myth;
          target.stance = input.stance;
        }
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "beliefs");
      revalidatePath("/brain");
      return next;
    }
  );
}

const RemoveContrarianTakeSchema = z.object({
  id: z.string().min(1).max(80),
});

export async function removeContrarianTakeAction(
  rawInput: z.input<typeof RemoveContrarianTakeSchema>
): Promise<WorkspaceCoreState> {
  const input = RemoveContrarianTakeSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brain.contrarianTakes = draft.brain.contrarianTakes.filter(
          (item) => item.id !== input.id
        );
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "beliefs");
      revalidatePath("/brain");
      return next;
    }
  );
}

const AddBrainStorySchema = z.object({
  category: BrainStoryCategorySchema,
  title: z.string().trim().min(3).max(240),
  detail: z.string().trim().min(1).max(160),
  lesson: z.string().trim().min(3).max(360),
});

export async function addBrainStoryAction(
  rawInput: z.input<typeof AddBrainStorySchema>
): Promise<WorkspaceCoreState> {
  const input = AddBrainStorySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const category: BrainStoryCategory = input.category;
        draft.brain.stories.unshift({
          id: randomUUID(),
          category,
          title: input.title,
          detail: input.detail,
          lesson: input.lesson,
        });
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "stories");
      revalidatePath("/brain");
      return next;
    }
  );
}

const UpdateBrainStorySchema = z.object({
  id: z.string().min(1).max(80),
  category: BrainStoryCategorySchema,
  title: z.string().trim().min(3).max(240),
  detail: z.string().trim().min(1).max(160),
  lesson: z.string().trim().min(3).max(360),
});

export async function updateBrainStoryAction(
  rawInput: z.input<typeof UpdateBrainStorySchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrainStorySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const story = draft.brain.stories.find((s) => s.id === input.id);
        if (story) {
          story.category = input.category;
          story.title = input.title;
          story.detail = input.detail;
          story.lesson = input.lesson;
        }
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "stories");
      revalidatePath("/brain");
      return next;
    }
  );
}

const DraftPostFromStorySchema = z.object({
  storyId: z.string().min(1).max(80),
});

export async function draftPostFromStoryAction(
  rawInput: z.input<typeof DraftPostFromStorySchema>
): Promise<{ state: WorkspaceCoreState; redirectTo: "/posts" }> {
  const input = DraftPostFromStorySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const story = draft.brain.stories.find((s) => s.id === input.storyId);
        if (story) {
          draft.draftPrefill = {
            source: "story_vault",
            postType: story.category === "Real Win" ? "win" : "story",
            topic: `${story.title}. Takeaway: ${story.lesson}`,
            proof: story.detail,
          };
        }
      });
      revalidatePath("/posts");
      return { state: next, redirectTo: "/posts" };
    }
  );
}

const UpdateBrainPillarSchema = z.object({
  code: z.string().trim().min(1).max(10),
  description: z.string().trim().min(3).max(400),
});

export async function updateBrainPillarAction(
  rawInput: z.input<typeof UpdateBrainPillarSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrainPillarSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const pillar = draft.brain.pillars.find((p) => p.code === input.code);
        if (pillar) {
          pillar.description = input.description;
        }
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "pillars");
      revalidatePath("/brain");
      return next;
    }
  );
}

const ToggleHardRuleSchema = z.object({
  ruleId: z.string().min(1).max(80),
});

export async function toggleHardRuleAction(
  rawInput: z.input<typeof ToggleHardRuleSchema>
): Promise<WorkspaceCoreState> {
  const input = ToggleHardRuleSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const rule = draft.brain.hardRules.find((r) => r.id === input.ruleId);
        if (rule) {
          rule.active = !rule.active;
        }
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "guardrails");
      revalidatePath("/brain");
      return next;
    }
  );
}

const BannedPhraseSchema = z.object({
  phrase: z.string().trim().min(1).max(80),
});

export async function addBannedPhraseAction(
  rawInput: z.input<typeof BannedPhraseSchema>
): Promise<WorkspaceCoreState> {
  const input = BannedPhraseSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const cleaned = input.phrase.replace(/^["']+|["']+$/g, "").trim();
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const exists = draft.brain.bannedPhrases.some(
          (p) => p.toLowerCase() === cleaned.toLowerCase()
        );
        if (!exists && cleaned.length > 0) {
          draft.brain.bannedPhrases.push(cleaned);
        }
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "guardrails");
      revalidatePath("/brain");
      return next;
    }
  );
}

export async function removeBannedPhraseAction(
  rawInput: z.input<typeof BannedPhraseSchema>
): Promise<WorkspaceCoreState> {
  const input = BannedPhraseSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brain.bannedPhrases = draft.brain.bannedPhrases.filter(
          (p) => p !== input.phrase
        );
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "guardrails");
      revalidatePath("/brain");
      return next;
    }
  );
}

const UpsertBrainMemoryFileSchema = z.object({
  fileKey: z.string().trim().min(1).max(100),
  content: z.string().max(12000),
});

export async function upsertBrainMemoryFileAction(
  rawInput: z.input<typeof UpsertBrainMemoryFileSchema>
): Promise<{ state: WorkspaceCoreState; normalizedKey: string }> {
  const input = UpsertBrainMemoryFileSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      let normalizedKey = input.fileKey
        .replace(/[^a-zA-Z0-9/_.-]/g, "-")
        .replace(/\/+/g, "/");
      if (!normalizedKey.includes("/")) {
        normalizedKey = `notes/${normalizedKey}`;
      }
      if (!normalizedKey.endsWith(".md")) {
        normalizedKey = `${normalizedKey}.md`;
      }

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brain.memoryFiles[normalizedKey] = input.content;
      });
      await enqueueBrainChapterEmbed(user.workspaceId, normalizedKey);
      revalidatePath("/brain");
      return { state: next, normalizedKey };
    }
  );
}

export async function syncLinkedInBrainAction(): Promise<WorkspaceCoreState> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();
      const current = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
      const ob = getExistingOnboardingState(user.workspaceId);
      const slug = ob?.linkedinAccount?.linkedinSlug || current.brain.linkedinSlug;

      if (providers.mode === "live" && !ob?.linkedinAccount && !slug) {
        return current;
      }

      await providers.jobQueue.enqueue(
        TASK_IDS.onboardingScanLinkedin,
        {
          workspaceId: user.workspaceId,
          ...(slug ? { linkedinProfileUrl: `https://www.linkedin.com/in/${slug}` } : {}),
          correlationId: getCorrelationId(),
        },
        {
          idempotencyKey: `brain-sync:${user.workspaceId}:${Date.now()}`,
        }
      );

      if (providers.mode === "fake") {
        const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
          draft.brain.analyzedPostsCount += 2;
          const ownStyle = draft.styles.find((s) => s.id === "own");
          if (ownStyle) {
            ownStyle.tag = `${draft.brain.analyzedPostsCount} posts synced`;
          }
        });
        revalidatePath("/brain");
        revalidatePath("/styles");
        return next;
      }

      revalidatePath("/brain");
      revalidatePath("/styles");
      return getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
    }
  );
}

export async function refreshBrainPerformanceMemoryAction(): Promise<WorkspaceCoreState> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const ob = getExistingOnboardingState(user.workspaceId);
      const hasLiveLinkedIn = Boolean(
        ob?.linkedinAccount?.externalAccountId &&
          !ob.linkedinAccount.externalAccountId.startsWith("bs_acc_")
      );

      if (providers.mode === "fake" || hasLiveLinkedIn) {
        try {
          await runSyncWorkspaceAnalyticsWorkflow({
            workspaceId: user.workspaceId,
            days: 30,
          });
        } catch {
          // Fall through to direct learning pass on existing stored analytics
        }
      }

      await runLearnFromWorkspaceAnalyticsWorkflow({
        workspaceId: user.workspaceId,
        forceRefresh: true,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/brain");
      revalidatePath("/analytics");
      revalidatePath("/posts");
      return getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
    }
  );
}

const TogglePerformanceLearningSchema = z.object({
  enabled: z.boolean(),
});

export async function toggleBrainPerformanceLearningAction(
  rawInput: z.input<typeof TogglePerformanceLearningSchema>
): Promise<WorkspaceCoreState> {
  const input = TogglePerformanceLearningSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = toggleBrainPerformanceLearningWorkflow({
        workspaceId: user.workspaceId,
        enabled: input.enabled,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/brain");
      revalidatePath("/analytics");
      revalidatePath("/posts");
      return next;
    }
  );
}

const DismissPerformancePatternSchema = z.object({
  pattern: z.string().trim().min(2).max(200),
});

export async function dismissBrainPerformancePatternAction(
  rawInput: z.input<typeof DismissPerformancePatternSchema>
): Promise<WorkspaceCoreState> {
  const input = DismissPerformancePatternSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = dismissBrainPerformancePatternWorkflow({
        workspaceId: user.workspaceId,
        pattern: input.pattern,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/brain");
      revalidatePath("/posts");
      return next;
    }
  );
}

const PromoteOutlierExemplarSchema = z.object({
  externalPostId: z.string().trim().min(1).max(160),
  slot: z.union([z.literal(1), z.literal(2)]).optional(),
});

export async function promoteOutlierToExemplarAction(
  rawInput: z.input<typeof PromoteOutlierExemplarSchema>
): Promise<WorkspaceCoreState> {
  const input = PromoteOutlierExemplarSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = promoteOutlierToBrainExemplarWorkflow({
        workspaceId: user.workspaceId,
        externalPostId: input.externalPostId,
        slot: input.slot,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/brain");
      revalidatePath("/posts");
      return next;
    }
  );
}

// ============================================================================
// COMPANY BRAND DNA (/company) SERVER ACTIONS
// ============================================================================

const ToggleCompanyBrandSchema = z.object({
  enabled: z.boolean(),
});

export async function toggleCompanyBrandAction(
  rawInput: z.input<typeof ToggleCompanyBrandSchema>
): Promise<WorkspaceCoreState> {
  const input = ToggleCompanyBrandSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.companyBrandEnabled = input.enabled;
        draft.suggestedIdeas = null;
      });
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/brain");
      revalidatePath("/styles");
      revalidatePath("/posts");
      revalidatePath("/", "layout");
      return next;
    }
  );
}

const RecrawlBrandSiteSchema = z.object({
  websiteUrl: z.string().trim().min(3).max(260),
});

export async function recrawlBrandSiteAction(
  rawInput: z.input<typeof RecrawlBrandSiteSchema>
): Promise<WorkspaceCoreState> {
  const input = RecrawlBrandSiteSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();
      const normalizedUrl = input.websiteUrl.startsWith("http")
        ? input.websiteUrl
        : `https://${input.websiteUrl}`;
      const domain = cleanDomainFromUrl(normalizedUrl, "brandtopost.com");
      const rawBrandName = domain.split(".")[0] ?? "Brand";
      const brandName =
        rawBrandName.length > 1
          ? rawBrandName.charAt(0).toUpperCase() + rawBrandName.slice(1)
          : "Brand";

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.companyBrandEnabled = true;
        draft.brand.websiteUrl = normalizedUrl;
        draft.brand.brandName = brandName;
        draft.brand.crawlStatus = "crawling";
        draft.suggestedIdeas = null;
      });
      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.hasCompanyBrand = true;
          ob.websiteUrl = normalizedUrl;
          ob.brandName = brandName;
          ob.siteCrawlStatus = "running";
        });
      }

      await flushPendingPostgresWrites();

      await providers.jobQueue.enqueue(
        TASK_IDS.onboardingCrawlBrandSite,
        {
          workspaceId: user.workspaceId,
          websiteUrl: normalizedUrl,
          correlationId: getCorrelationId(),
        },
        {
          idempotencyKey: `brand-recrawl:${user.workspaceId}:${normalizedUrl}:${Date.now()}`,
        }
      );

      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/brain");
      revalidatePath("/posts");
      revalidatePath("/", "layout");
      return next;
    }
  );
}

const AddCrawledBrandPageSchema = z.object({
  pathOrUrl: z.string().trim().min(1).max(200),
  scope: z.string().trim().max(140).optional(),
});

export async function addCrawledBrandPageAction(
  rawInput: z.input<typeof AddCrawledBrandPageSchema>
): Promise<WorkspaceCoreState> {
  const input = AddCrawledBrandPageSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();

      let normalizedPath = input.pathOrUrl;
      if (normalizedPath.startsWith("http")) {
        try {
          const parsed = new URL(normalizedPath);
          normalizedPath = parsed.pathname || "/";
        } catch {
          normalizedPath = "/custom";
        }
      } else if (!normalizedPath.startsWith("/")) {
        normalizedPath = `/${normalizedPath}`;
      }

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const exists = draft.brand.crawledPages.some(
          (p) => p.path.toLowerCase() === normalizedPath.toLowerCase()
        );
        if (!exists) {
          draft.brand.crawledPages.push({
            path: normalizedPath,
            scope:
              input.scope && input.scope.length > 0
                ? input.scope
                : "Custom product / documentation page",
            tokens: "1,080",
            status: "Indexed ✓",
          });
        }
      });

      await providers.jobQueue.enqueue(
        TASK_IDS.onboardingCrawlBrandSite,
        {
          workspaceId: user.workspaceId,
          websiteUrl: `${next.brand.websiteUrl.replace(/\/$/, "")}${normalizedPath}`,
          correlationId: getCorrelationId(),
        },
        {
          idempotencyKey: `brand-crawl-page:${user.workspaceId}:${normalizedPath}:${Date.now()}`,
        }
      );

      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const UpdateBrandOverviewSchema = z.object({
  brandName: z.string().trim().min(1).max(80).optional(),
  categoryOneLiner: z.string().trim().max(600),
  whyNow: z.string().trim().max(600),
  elevatorPitch: z.string().trim().max(1000),
  foundingOrigin: z.string().trim().max(1000),
  softCtas: z.string().trim().max(800),
  firstCommentCtas: z.string().trim().max(800),
});

export async function updateBrandOverviewAction(
  rawInput: z.input<typeof UpdateBrandOverviewSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrandOverviewSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        if (input.brandName) draft.brand.brandName = input.brandName;
        draft.brand.categoryOneLiner = input.categoryOneLiner;
        draft.brand.whyNow = input.whyNow;
        draft.brand.elevatorPitch = input.elevatorPitch;
        draft.brand.foundingOrigin = input.foundingOrigin;
        draft.brand.softCtas = input.softCtas;
        draft.brand.firstCommentCtas = input.firstCommentCtas;
        draft.suggestedIdeas = null;
      });
      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          if (input.brandName) ob.brandName = input.brandName;
          if (input.categoryOneLiner.trim().length > 0) {
            ob.extractedOfferSummary = input.categoryOneLiner.slice(0, 380);
          }
          if (next.brand.brandName || next.brand.websiteUrl) {
            ob.hasCompanyBrand = true;
          }
        });
      }
      await enqueueBrainChapterEmbed(user.workspaceId, "brand-overview");
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      revalidatePath("/", "layout");
      return next;
    }
  );
}

const UpdateBrandPrimaryHexSchema = z.object({
  primaryHex: HexColorSchema,
});

export async function updateBrandPrimaryHexAction(
  rawInput: z.input<typeof UpdateBrandPrimaryHexSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrandPrimaryHexSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.primaryHex = input.primaryHex.toUpperCase();
      });
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const UpdateBrandVisualKitSchema = z.object({
  primaryHex: HexColorSchema,
  secondaryHex: HexColorSchema,
  paperHex: HexColorSchema,
  inkHex: HexColorSchema,
  displayFont: z.string().trim().min(1).max(64),
  bodyFont: z.string().trim().min(1).max(64),
});

export async function updateBrandVisualKitAction(
  rawInput: z.input<typeof UpdateBrandVisualKitSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrandVisualKitSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.primaryHex = input.primaryHex.toUpperCase();
        draft.brand.secondaryHex = input.secondaryHex.toUpperCase();
        draft.brand.paperHex = input.paperHex.toUpperCase();
        draft.brand.inkHex = input.inkHex.toUpperCase();
        draft.brand.extractedDisplayFont = input.displayFont;
        draft.brand.extractedBodyFont = input.bodyFont;
      });
      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.primaryHex = input.primaryHex.toUpperCase();
          ob.secondaryHex = input.secondaryHex.toUpperCase();
          ob.paperHex = input.paperHex.toUpperCase();
          ob.inkHex = input.inkHex.toUpperCase();
          ob.displayFont = input.displayFont;
          ob.bodyFont = input.bodyFont;
        });
      }
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const UploadBrandLogoSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.enum(["image/svg+xml", "image/png"]),
  dataUrl: z
    .string()
    .min(20)
    .max(2_900_000)
    .refine(
      (val) =>
        val.startsWith("data:image/svg+xml") || val.startsWith("data:image/png"),
      "Only SVG and PNG logo data URLs are allowed"
    ),
});

export async function uploadBrandLogoAction(
  rawInput: z.input<typeof UploadBrandLogoSchema>
): Promise<WorkspaceCoreState> {
  const input = UploadBrandLogoSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const commaIdx = input.dataUrl.indexOf(",");
      if (commaIdx < 0) {
        throw new Error("Invalid data URL payload");
      }
      const header = input.dataUrl.slice(0, commaIdx);
      const rawPayload = input.dataUrl.slice(commaIdx + 1);
      const bodyBuffer = header.includes(";base64")
        ? Buffer.from(rawPayload, "base64")
        : Buffer.from(decodeURIComponent(rawPayload), "utf8");

      if (bodyBuffer.byteLength > 2 * 1024 * 1024) {
        throw new Error("Brand logo must be 2MB or smaller");
      }

      const r2Key =
        input.mimeType === "image/svg+xml"
          ? R2_KEYS.brandLogoSvg(user.workspaceId)
          : R2_KEYS.brandLogoPng(user.workspaceId);

      await providers.storage.putObject({
        key: r2Key,
        body: bodyBuffer,
        contentType: input.mimeType,
      });

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.logoSvgR2Key = r2Key;
        draft.brand.logoDataUrl = input.dataUrl;
      });

      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      revalidatePath("/", "layout");
      return next;
    }
  );
}

const ToggleBrandMediaAssetSchema = z.object({
  assetId: z.string().min(1).max(120),
  enabled: z.boolean(),
});

export async function toggleBrandMediaAssetAction(
  rawInput: z.input<typeof ToggleBrandMediaAssetSchema>
): Promise<WorkspaceCoreState> {
  const input = ToggleBrandMediaAssetSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.mediaAssets = (draft.brand.mediaAssets ?? []).map((item) =>
          item.id === input.assetId ? { ...item, enabled: input.enabled } : item
        );
      });
      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.mediaAssets = structuredClone(next.brand.mediaAssets ?? []);
        });
      }
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const UpdateBrandMediaAssetLabelSchema = z.object({
  assetId: z.string().min(1).max(120),
  label: z.string().trim().min(1).max(80),
});

export async function updateBrandMediaAssetLabelAction(
  rawInput: z.input<typeof UpdateBrandMediaAssetLabelSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateBrandMediaAssetLabelSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.mediaAssets = (draft.brand.mediaAssets ?? []).map((item) =>
          item.id === input.assetId ? { ...item, label: input.label } : item
        );
      });
      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.mediaAssets = structuredClone(next.brand.mediaAssets ?? []);
        });
      }
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const RemoveBrandMediaAssetSchema = z.object({
  assetId: z.string().min(1).max(120),
});

export async function removeBrandMediaAssetAction(
  rawInput: z.input<typeof RemoveBrandMediaAssetSchema>
): Promise<WorkspaceCoreState> {
  const input = RemoveBrandMediaAssetSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const current = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
      const existing = (current.brand.mediaAssets ?? []).find(
        (item) => item.id === input.assetId
      );
      if (
        existing?.r2Key &&
        existing.r2Key.startsWith(`workspaces/${user.workspaceId}/`)
      ) {
        await providers.storage.deleteObject(existing.r2Key).catch(() => undefined);
      }

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.mediaAssets = (draft.brand.mediaAssets ?? []).filter(
          (item) => item.id !== input.assetId
        );
      });
      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.mediaAssets = structuredClone(next.brand.mediaAssets ?? []);
        });
      }
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const RefreshBrandMediaAssetsSchema = z.object({
  websiteUrl: z.string().trim().max(260).optional(),
});

export async function refreshBrandMediaAssetsAction(
  rawInput?: z.input<typeof RefreshBrandMediaAssetsSchema>
): Promise<{
  state: WorkspaceCoreState;
  addedCount: number;
  totalCount: number;
  crawledUrl: string;
  pagesCrawledCount: number;
}> {
  const input = RefreshBrandMediaAssetsSchema.parse(rawInput ?? {});
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const result = await refreshBrandMediaAssetsWorkflow({
        workspaceId: user.workspaceId,
        websiteUrl: input.websiteUrl || undefined,
      });
      revalidatePath("/company");
      revalidatePath("/posts");
      const state = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
      return {
        state,
        addedCount: result.addedCount,
        totalCount: result.assets.length,
        crawledUrl: result.crawledUrl,
        pagesCrawledCount: result.pagesCrawledCount,
      };
    }
  );
}

const AddVerifiedBrandStatSchema = z.object({
  metric: z.string().trim().min(1).max(90),
  context: z.string().trim().min(3).max(240),
});

export async function addVerifiedBrandStatAction(
  rawInput: z.input<typeof AddVerifiedBrandStatSchema>
): Promise<WorkspaceCoreState> {
  const input = AddVerifiedBrandStatSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.verifiedStats.unshift({
          id: randomUUID(),
          metric: input.metric,
          context: input.context,
        });
        draft.suggestedIdeas = null;
      });
      await enqueueBrainChapterEmbed(user.workspaceId, "brand-proof");
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

const SaveBrandKnowledgeDocSchema = z.object({
  docKey: z.string().trim().min(1).max(100),
  content: z.string().max(12000),
});

export async function saveBrandKnowledgeDocAction(
  rawInput: z.input<typeof SaveBrandKnowledgeDocSchema>
): Promise<WorkspaceCoreState> {
  const input = SaveBrandKnowledgeDocSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.brandDocs[input.docKey] = input.content;
        draft.suggestedIdeas = null;
      });
      await enqueueBrainChapterEmbed(user.workspaceId, input.docKey);
      await flushPendingPostgresWrites();
      revalidatePath("/company");
      revalidatePath("/posts");
      return next;
    }
  );
}

// ============================================================================
// WRITING STYLES (/styles) SERVER ACTIONS
// ============================================================================

const CloneWritingStyleFromUrlSchema = z.object({
  urlInput: z.string().trim().min(2).max(260),
});

export async function cloneWritingStyleFromUrlAction(
  rawInput: z.input<typeof CloneWritingStyleFromUrlSchema>
): Promise<{
  state: WorkspaceCoreState;
  styleId: string;
  alreadyExisted: boolean;
}> {
  const input = CloneWritingStyleFromUrlSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();
      const parsed = parseCreatorFromLinkedInInput(input.urlInput);
      if (!parsed) {
        throw new Error("Enter a valid LinkedIn profile URL or creator name");
      }

      const current = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });

      const existing = current.styles.find(
        (s) =>
          s.id === parsed.idSlug ||
          s.id === `custom_${parsed.idSlug}` ||
          s.name.toLowerCase() === parsed.name.toLowerCase()
      );

      if (existing) {
        const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
          draft.activeStyleId = existing.id;
        });
        revalidatePath("/styles");
        revalidatePath("/posts");
        return {
          state: next,
          styleId: existing.id,
          alreadyExisted: true,
        };
      }

      const linkedinSlug = extractCanonicalLinkedInSlug(parsed.normalizedUrl);
      const embeddedMatch = getAllIcpLibraryCreators().find(
        (c) => c.linkedinSlug === linkedinSlug
      );
      const cachedGlobal = embeddedMatch
        ? {
            creatorId: embeddedMatch.id,
            linkedinSlug: embeddedMatch.linkedinSlug,
            fullName: embeddedMatch.name,
            initials: embeddedMatch.initials,
            headline: embeddedMatch.headline,
            avatarUrl: embeddedMatch.avatarUrl,
            avatarBg: embeddedMatch.avatarBg,
            followerCount: 0,
            postsScrapedCount: embeddedMatch.postsAnalyzedCount,
            styleMode: embeddedMatch.styleMode,
            compiledVoice: buildCompiledVoiceFromSpec({
              creatorName: embeddedMatch.name,
              postsCount: embeddedMatch.postsAnalyzedCount,
              avgChars: embeddedMatch.avgChars,
              oneLinePct: embeddedMatch.oneLinePct,
              voiceProfileV6: embeddedMatch.voiceProfileV6!,
              topPostSample: embeddedMatch.samplePost,
            }),
            scrapedAtMs: Date.now(),
          }
        : await findGlobalCachedCreatorVoice(linkedinSlug);
      const styleId = embeddedMatch ? embeddedMatch.id : `custom_${parsed.idSlug}`;
      const newStyle: WritingStyleEntry = cachedGlobal
        ? {
            id: styleId,
            name: cachedGlobal.fullName,
            initials: cachedGlobal.initials,
            avatarBg: cachedGlobal.avatarBg,
            avatarUrl: cachedGlobal.avatarUrl,
            tag: "Cached creator ✓",
            type: "Custom",
            status: "ready",
            sourceMeta: cachedGlobal.compiledVoice.sourceMeta,
            stats: cachedGlobal.compiledVoice.stats,
            hooks: cachedGlobal.compiledVoice.hooks,
            rhythm: cachedGlobal.compiledVoice.rhythm,
            banned: cachedGlobal.compiledVoice.banned,
            moves: cachedGlobal.compiledVoice.moves,
            samplePost: cachedGlobal.compiledVoice.samplePost,
          }
        : {
            id: styleId,
            name: parsed.name,
            initials: parsed.initials,
            avatarBg: "#134E8E",
            avatarUrl: "",
            tag:
              providers.mode === "fake"
                ? "Cloned via Apify ✓"
                : "Analyzing via Apify…",
            type: "Custom",
            status: providers.mode === "fake" ? "ready" : "analyzing",
            sourceMeta: "Importing LinkedIn posts via Apify · schema v6",
            stats: {
              avgChars: "830 chars",
              oneLine: "63% 1-line",
              hookMax: "< 54 chars",
              clean: "0 emojis · 0 —",
            },
            hooks: [
              `Open with ${parsed.name}'s signature 1-line pattern interrupt`,
              "Anchor the premise in one concrete metric or test before line 3",
              "Zero throat-clearing warm-up sentences",
            ],
            rhythm: [
              "Short 1–2 line mobile blocks wrapped cleanly at 50 chars",
              "Alternating crisp claim + plain-digit operator proof",
              "Quiet 1-sentence grounded takeaway at the close",
            ],
            banned: [
              "Never use em dashes (—)",
              "Zero emojis & zero footer #hashtags",
              'No "Delve", "Tapestry", or engagement-pod questions',
            ],
            moves: [
              {
                label: "Pattern-Interrupt Hook",
                desc: `Drop straight into a sharp observation distilled from ${parsed.name}'s top outlier posts.`,
              },
              {
                label: "Concrete Proof Bridge",
                desc: "Pair the claim immediately with real numbers instead of abstract adjectives.",
              },
              {
                label: "Grounded Operator Close",
                desc: "Land on one memorable principle without begging for likes or comments.",
              },
            ],
            samplePost: `Most B2B teams overcomplicate LinkedIn.\n\nHere is the pattern extracted from ${parsed.name}'s top-performing posts:\n\n1. Cut the warm-up intro completely.\n2. Anchor every opinion in 1 real test (we saw 17 of 20 accounts lose reach on daily templates).\n3. Speak for 2 minutes right after a call — 6 demos in 7 days.\n\nClarity and real proof beat frequency every single week.`,
          };

      let next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.styles.push(newStyle);
        draft.activeStyleId = styleId;
      });

      if (!cachedGlobal) {
        await providers.jobQueue.enqueue(
          TASK_IDS.styleCloneFromUrl,
          {
            workspaceId: user.workspaceId,
            styleId,
            linkedinProfileUrl: parsed.normalizedUrl,
            correlationId: getCorrelationId(),
          },
          {
            idempotencyKey: `style-clone:${user.workspaceId}:${styleId}`,
          }
        );
        next = getOrCreateWorkspaceCoreState({
          workspaceId: user.workspaceId,
          ownerUserId: user.userId,
          fullName: user.fullName,
        });
      }

      broadcastWorkspaceRealtimeEvent({
        workspaceId: user.workspaceId,
        table: "writing_styles",
        payload: {
          styleId,
          status: cachedGlobal ? "ready" : newStyle.status,
        },
      });

      revalidatePath("/styles");
      revalidatePath("/posts");
      return {
        state: next,
        styleId,
        alreadyExisted: false,
      };
    }
  );
}

const ActivateIcpLibraryCreatorSchema = z.object({
  creatorId: z.string().min(2).max(120),
  setAsDefault: z.boolean().optional().default(true),
});

export async function activateIcpLibraryCreatorAction(
  rawInput: z.input<typeof ActivateIcpLibraryCreatorSchema>
): Promise<{
  state: WorkspaceCoreState;
  styleId: string;
  alreadyExisted: boolean;
}> {
  const input = ActivateIcpLibraryCreatorSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const creator = getAllIcpLibraryCreators().find(
        (c) => c.id === input.creatorId
      );
      if (!creator || !creator.voiceProfileV6) {
        throw new Error("Creator voice not found in ICP library");
      }

      const compiled = buildCompiledVoiceFromSpec({
        creatorName: creator.name,
        postsCount: creator.postsAnalyzedCount,
        avgChars: creator.avgChars,
        oneLinePct: creator.oneLinePct,
        voiceProfileV6: creator.voiceProfileV6,
        topPostSample: creator.samplePost,
      });

      let alreadyExisted = false;
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        alreadyExisted = draft.styles.some((s) => s.id === creator.id);
        if (!alreadyExisted) {
          draft.styles.push({
            id: creator.id,
            name: creator.name,
            initials: creator.initials,
            avatarBg: creator.avatarBg,
            avatarUrl: creator.avatarUrl,
            tag: creator.shortTag,
            type: "Custom",
            status: "ready",
            sourceMeta: compiled.sourceMeta,
            stats: compiled.stats,
            hooks: compiled.hooks,
            rhythm: compiled.rhythm,
            banned: compiled.banned,
            moves: compiled.moves,
            samplePost: compiled.samplePost,
          });
        }
        if (input.setAsDefault) {
          draft.activeStyleId = creator.id;
        }
      });

      revalidatePath("/styles");
      revalidatePath("/posts");
      return {
        state: next,
        styleId: creator.id,
        alreadyExisted,
      };
    }
  );
}

const SetDefaultWritingStyleSchema = z.object({
  styleId: z.string().min(1).max(100),
});

export async function setDefaultWritingStyleAction(
  rawInput: z.input<typeof SetDefaultWritingStyleSchema>
): Promise<WorkspaceCoreState> {
  const input = SetDefaultWritingStyleSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const exists = draft.styles.some((s) => s.id === input.styleId);
        if (exists) {
          draft.activeStyleId = input.styleId;
        }
      });
      revalidatePath("/styles");
      revalidatePath("/posts");
      return next;
    }
  );
}

const UpdateWritingStyleRulesSchema = z.object({
  styleId: z.string().min(1).max(100),
  hooks: z.array(z.string().trim().min(1).max(220)).min(1).max(8),
  rhythm: z.array(z.string().trim().min(1).max(220)).min(1).max(8),
  banned: z.array(z.string().trim().min(1).max(220)).min(1).max(8),
  samplePost: z.string().trim().min(10).max(3000),
});

export async function updateWritingStyleRulesAction(
  rawInput: z.input<typeof UpdateWritingStyleRulesSchema>
): Promise<WorkspaceCoreState> {
  const input = UpdateWritingStyleRulesSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const target = draft.styles.find((s) => s.id === input.styleId);
        if (target) {
          target.hooks = input.hooks;
          target.rhythm = input.rhythm;
          target.banned = input.banned;
          target.samplePost = input.samplePost;
        }
      });
      revalidatePath("/styles");
      return next;
    }
  );
}

const RemoveClonedWritingStyleSchema = z.object({
  styleId: z.string().min(1).max(100),
});

export async function removeClonedWritingStyleAction(
  rawInput: z.input<typeof RemoveClonedWritingStyleSchema>
): Promise<WorkspaceCoreState> {
  const input = RemoveClonedWritingStyleSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.styles = draft.styles.filter(
          (s) => !(s.id === input.styleId && s.type === "Custom")
        );
        if (!draft.styles.some((s) => s.id === draft.activeStyleId)) {
          draft.activeStyleId = "own";
        }
      });
      revalidatePath("/styles");
      revalidatePath("/posts");
      return next;
    }
  );
}

export async function useWritingStyleInPostsAction(
  rawInput: z.input<typeof SetDefaultWritingStyleSchema>
): Promise<{ state: WorkspaceCoreState; redirectTo: "/posts" }> {
  const input = SetDefaultWritingStyleSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        const exists = draft.styles.some((s) => s.id === input.styleId);
        if (exists) {
          draft.activeStyleId = input.styleId;
        }
      });
      revalidatePath("/styles");
      revalidatePath("/posts");
      return { state: next, redirectTo: "/posts" };
    }
  );
}
