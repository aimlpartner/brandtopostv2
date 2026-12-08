"use server";

import { randomUUID } from "node:crypto";
import { getEnv, R2_KEYS } from "@brandtopost/config";
import {
  HexColorSchema,
  IcpRoleSchema,
  TASK_IDS,
} from "@brandtopost/contracts";
import {
  buildStarterPostCardsForState,
  ensureFakeOnboardingJobRunnerRegistered,
  extractCanonicalLinkedInSlug,
  getAllCuratedCreators,
  getAllIcpLibraryCreators,
  ICP_CATALOG,
  parseCreatorFromLinkedInInput,
  runGenerateStarterPostsWorkflow,
  runRegenerateStarterCardVisualWorkflow,
  searchCuratedCreators,
  transitionPostStatus,
  type CuratedCreatorVoice,
} from "@brandtopost/core";
import {
  buildCompiledVoiceFromSpec,
  findGlobalCachedCreatorVoice,
  flushPendingPostgresWrites,
  getOrCreateOnboardingState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  listGlobalCachedCreatorVoices,
  prependWorkspacePost,
  updateOnboardingState,
  updateWorkspaceCoreState,
  type OnboardingWorkspaceState,
} from "@brandtopost/db";
import { getCorrelationId, withCorrelationContext } from "@brandtopost/observability";
import { getProviders, type AuthenticatedSessionUser } from "@brandtopost/providers";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSessionUser, SESSION_COOKIE_NAME } from "@/lib/session";

async function requireAuthenticatedUser(): Promise<AuthenticatedSessionUser> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

const SaveIcpSchema = z.object({
  icpRole: IcpRoleSchema,
  customRoleLabel: z.string().max(80).optional(),
  advanceStep: z.boolean().default(true),
});

export async function saveOnboardingIcpAction(
  rawInput: z.input<typeof SaveIcpSchema>
): Promise<OnboardingWorkspaceState> {
  const input = SaveIcpSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const cfg = ICP_CATALOG[input.icpRole];
      return updateOnboardingState(user.workspaceId, (draft) => {
        const icpChanged = draft.icpRole !== input.icpRole;
        draft.icpRole = input.icpRole;
        draft.customRoleLabel = (input.customRoleLabel ?? "").trim();

        if (icpChanged) {
          draft.hasCompanyBrand = cfg.defaultWebsite;
          draft.websiteUrl =
            getProviders().mode === "live" || !cfg.defaultWebsite
              ? ""
              : cfg.sitePlaceholder;
          const defaultGoals = cfg.defaultWebsite
            ? cfg.goalsWebsite
            : cfg.goalsPersonal;
          draft.selectedGoals = defaultGoals.slice(0, 2);
          draft.selectedVibes = cfg.vibes.slice(0, 2).map((v) => v.title);
          draft.selectedPeeves = cfg.peeves.slice(0, 3);
          draft.spokenAnswer1 = "";
          draft.spokenAnswer2 = "";
          draft.selectedVoiceId = "own";
        }

        if (input.advanceStep) {
          draft.onboardingStep = 2;
        }
      });
    }
  );
}

const SaveGoalsSchema = z.object({
  goals: z.array(z.string().min(1).max(120)).min(1).max(8),
});

export async function saveOnboardingGoalsAction(
  rawInput: z.input<typeof SaveGoalsSchema>
): Promise<OnboardingWorkspaceState> {
  const input = SaveGoalsSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () =>
      updateOnboardingState(user.workspaceId, (draft) => {
        draft.selectedGoals = input.goals;
        draft.onboardingStep = 3;
      })
  );
}

export async function connectLinkedInOneClickAction(): Promise<OnboardingWorkspaceState> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const env = getEnv();

      if (providers.mode === "live") {
        // Live UI routes directly to /api/linkedin/connect via <a> navigation;
        // never call Next.js Server Action redirect() to an external OAuth origin.
        return getOrCreateOnboardingState({
          workspaceId: user.workspaceId,
          ownerUserId: user.userId,
          fullName: user.fullName,
        });
      }

      const authStart = await providers.socialPublisher.createAuthUrl({
        workspaceId: user.workspaceId,
        redirectUri: `${env.NEXT_PUBLIC_APP_URL}/api/linkedin/callback`,
      });
      const connected = await providers.socialPublisher.completeAuth({
        workspaceId: user.workspaceId,
        externalTeamId: authStart.externalTeamId,
      });

      const nextState = updateOnboardingState(user.workspaceId, (draft) => {
        draft.linkedinAccount = connected;
        draft.linkedinScanStatus = "running";
      });

      ensureFakeOnboardingJobRunnerRegistered();
      await providers.jobQueue.enqueue(
        TASK_IDS.onboardingScanLinkedin,
        {
          workspaceId: user.workspaceId,
          correlationId: getCorrelationId(),
        },
        { idempotencyKey: `onboarding_li_scan:${user.workspaceId}` }
      );

      return nextState;
    }
  );
}

export async function skipLinkedInConnectAction(): Promise<OnboardingWorkspaceState> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () =>
      updateOnboardingState(user.workspaceId, (draft) => {
        if (!draft.linkedinAccount) {
          draft.linkedinScanStatus = "skipped";
        }
        draft.onboardingStep = 4;
      })
  );
}

const SaveBrandScopeSchema = z.object({
  hasCompanyBrand: z.boolean(),
  websiteUrl: z.string().max(240).optional(),
});

export async function saveBrandScopeAction(
  rawInput: z.input<typeof SaveBrandScopeSchema>
): Promise<OnboardingWorkspaceState> {
  const input = SaveBrandScopeSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const rawUrl = input.websiteUrl?.trim() ?? "";
      const normalizedUrl = !input.hasCompanyBrand
        ? ""
        : rawUrl
          ? rawUrl.startsWith("http")
            ? rawUrl
            : `https://${rawUrl}`
          : providers.mode === "live"
            ? ""
            : "https://brandtopost.com";

      const nextState = updateOnboardingState(user.workspaceId, (draft) => {
        const urlChanged =
          draft.websiteUrl.trim().toLowerCase() !== normalizedUrl.toLowerCase();
        draft.hasCompanyBrand = input.hasCompanyBrand;
        draft.websiteUrl = normalizedUrl;
        if (!input.hasCompanyBrand) {
          draft.brandName = "";
          draft.logoUrl = "";
          draft.extractedOfferSummary = "";
          draft.siteCrawlStatus = "skipped";
        } else {
          if (urlChanged || draft.siteCrawlStatus !== "ready") {
            draft.extractedOfferSummary = "";
          }
          draft.siteCrawlStatus = normalizedUrl ? "running" : "skipped";
        }
        draft.onboardingStep = 5;
      });

      if (input.hasCompanyBrand && normalizedUrl) {
        ensureFakeOnboardingJobRunnerRegistered();
        await providers.jobQueue.enqueue(
          TASK_IDS.onboardingCrawlBrandSite,
          {
            workspaceId: user.workspaceId,
            websiteUrl: normalizedUrl,
            correlationId: getCorrelationId(),
          },
          {
            idempotencyKey: `onboarding_crawl:${user.workspaceId}:${normalizedUrl}:v${nextState.version}`,
          }
        );
      }

      await flushPendingPostgresWrites();
      return nextState;
    }
  );
}

const SaveGuardrailsSchema = z.object({
  vibes: z.array(z.string().min(1).max(120)).min(1).max(8),
  peeves: z.array(z.string().min(1).max(120)).max(25),
});

export async function saveVoiceGuardrailsAction(
  rawInput: z.input<typeof SaveGuardrailsSchema>
): Promise<OnboardingWorkspaceState> {
  const input = SaveGuardrailsSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () =>
      updateOnboardingState(user.workspaceId, (draft) => {
        draft.selectedVibes = input.vibes;
        draft.selectedPeeves = input.peeves;
        draft.onboardingStep = 6;
      })
  );
}

const SaveKickoffStorySchema = z.object({
  spokenAnswer1: z.string().max(600).default(""),
  spokenAnswer2: z.string().max(600).default(""),
});

export async function saveKickoffStoryAction(
  rawInput: z.input<typeof SaveKickoffStorySchema>
): Promise<OnboardingWorkspaceState> {
  const input = SaveKickoffStorySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () =>
      updateOnboardingState(user.workspaceId, (draft) => {
        draft.spokenAnswer1 = input.spokenAnswer1.trim();
        draft.spokenAnswer2 = input.spokenAnswer2.trim();
        draft.onboardingStep = 7;
      })
  );
}

const SearchCreatorsSchema = z.object({
  query: z.string().max(80).default(""),
});

export async function searchCreatorLibraryAction(
  rawInput: z.input<typeof SearchCreatorsSchema>
): Promise<CuratedCreatorVoice[]> {
  const input = SearchCreatorsSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();
  const state = getOrCreateOnboardingState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });

  const customVoices: CuratedCreatorVoice[] = state.clonedStyles.map((s) => ({
    id: s.id,
    name: s.name,
    initials: s.initials,
    avatarBg: s.avatarBg,
    avatarUrl: s.avatarUrl,
    shortTag: s.shortTag,
    styleMode: s.styleMode,
    niche: s.niche,
    isCustomCloned: true,
    sourceUrl: s.sourceUrl,
  }));

  const globalCachedVoices: CuratedCreatorVoice[] =
    listGlobalCachedCreatorVoices().map((c) => ({
      id: `cached_${c.linkedinSlug}`,
      name: c.fullName,
      initials: c.initials,
      avatarBg: c.avatarBg,
      avatarUrl: c.avatarUrl,
      shortTag: c.compiledVoice.voiceProfileV6.vibeLabel,
      styleMode: c.styleMode,
      niche: `${c.linkedinSlug} ${c.headline}`,
      isCustomCloned: true,
      sourceUrl: `https://www.linkedin.com/in/${c.linkedinSlug}`,
      voiceProfileV6: c.compiledVoice.voiceProfileV6,
    }));

  const dedupedCustomAndGlobal = [...customVoices];
  const seenNames = new Set(customVoices.map((v) => v.name.toLowerCase()));
  for (const gVoice of globalCachedVoices) {
    if (!seenNames.has(gVoice.name.toLowerCase())) {
      seenNames.add(gVoice.name.toLowerCase());
      dedupedCustomAndGlobal.push(gVoice);
    }
  }

  return searchCuratedCreators(input.query, dedupedCustomAndGlobal);
}

const CloneCreatorStyleSchema = z.object({
  linkedinUrl: z.string().min(2).max(240),
});

export async function cloneCreatorStyleAction(
  rawInput: z.input<typeof CloneCreatorStyleSchema>
): Promise<{
  ok: boolean;
  error?: string;
  creatorName?: string;
  state: OnboardingWorkspaceState;
}> {
  const user = await requireAuthenticatedUser();
  const parsedSchema = CloneCreatorStyleSchema.safeParse(rawInput);

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const currentState = getOrCreateOnboardingState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });

      if (!parsedSchema.success) {
        return {
          ok: false,
          error: "Paste a valid LinkedIn profile URL (linkedin.com/in/creator)",
          state: currentState,
        };
      }

      const parsedCreator = parseCreatorFromLinkedInInput(
        parsedSchema.data.linkedinUrl
      );
      if (!parsedCreator) {
        return {
          ok: false,
          error: "Enter a valid LinkedIn profile URL (linkedin.com/in/creator-name)",
          state: currentState,
        };
      }

      const linkedinSlug = extractCanonicalLinkedInSlug(
        parsedCreator.normalizedUrl
      );
      const existingCustom = currentState.clonedStyles.find(
        (c) =>
          extractCanonicalLinkedInSlug(c.sourceUrl) === linkedinSlug ||
          c.name.toLowerCase() === parsedCreator.name.toLowerCase()
      );
      if (existingCustom) {
        const nextState = updateOnboardingState(user.workspaceId, (draft) => {
          draft.selectedVoiceId = existingCustom.id;
        });
        return {
          ok: true,
          creatorName: existingCustom.name,
          state: nextState,
        };
      }

      const cachedGlobal = await findGlobalCachedCreatorVoice(linkedinSlug);
      const palette = ["#134E8E", "#1B4332", "#7C2D12", "#18181B"] as const;
      const modes = ["contrarian", "tactical", "storyteller"] as const;
      const hash = parsedCreator.name
        .split("")
        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

      const styleId = randomUUID();
      const chosenBg =
        cachedGlobal?.avatarBg ?? palette[hash % palette.length] ?? "#134E8E";
      const chosenMode =
        cachedGlobal?.styleMode ?? modes[hash % modes.length] ?? "tactical";
      const providers = getProviders();

      const nextState = updateOnboardingState(user.workspaceId, (draft) => {
        draft.clonedStyles.unshift({
          id: styleId,
          workspaceId: user.workspaceId,
          name: cachedGlobal ? cachedGlobal.fullName : parsedCreator.name,
          initials: cachedGlobal
            ? cachedGlobal.initials
            : parsedCreator.initials,
          avatarBg: chosenBg,
          avatarUrl: cachedGlobal ? cachedGlobal.avatarUrl : "",
          shortTag: cachedGlobal
            ? cachedGlobal.compiledVoice.voiceProfileV6.vibeLabel
            : providers.mode === "fake"
              ? "Cloned via link ✓"
              : "Cloning via Apify…",
          styleMode: chosenMode,
          niche: parsedCreator.idSlug,
          status:
            cachedGlobal || providers.mode === "fake" ? "ready" : "analyzing",
          sourceUrl: parsedCreator.normalizedUrl,
          compiledVoice: cachedGlobal?.compiledVoice,
        });
        draft.selectedVoiceId = styleId;
      });

      if (!cachedGlobal) {
        ensureFakeOnboardingJobRunnerRegistered();
        await providers.jobQueue.enqueue(
          TASK_IDS.styleCloneFromUrl,
          {
            workspaceId: user.workspaceId,
            styleId,
            linkedinProfileUrl: parsedCreator.normalizedUrl,
            correlationId: getCorrelationId(),
          },
          {
            idempotencyKey: `clone_style:${user.workspaceId}:${linkedinSlug || parsedCreator.idSlug}`,
          }
        );
      }

      const refreshedState = getOrCreateOnboardingState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });

      return {
        ok: true,
        creatorName: cachedGlobal ? cachedGlobal.fullName : parsedCreator.name,
        state: refreshedState.version >= nextState.version ? refreshedState : nextState,
      };
    }
  );
}

const UpdateBrainSynthesisSchema = z.object({
  brandName: z.string().max(120).optional(),
  logoUrl: z.string().max(1_600_000).optional(),
  primaryHex: HexColorSchema.optional(),
  secondaryHex: HexColorSchema.optional(),
  paperHex: HexColorSchema.optional(),
  inkHex: HexColorSchema.optional(),
  displayFont: z.string().max(80).optional(),
  bodyFont: z.string().max(80).optional(),
  visualTheme: z
    .enum([
      "Bold Brand Color",
      "Light Editorial Paper",
      "Dark Minimal Obsidian",
    ])
    .optional(),
  selectedVoiceId: z.string().min(1).max(120).optional(),
  extractedOfferSummary: z.string().max(400).optional(),
  roleVibeOverride: z.string().max(200).optional(),
  voiceTakeOverride: z.string().max(600).optional(),
});

export async function getOnboardingStatusAction(): Promise<OnboardingWorkspaceState> {
  const user = await requireAuthenticatedUser();
  return getOrCreateOnboardingState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
}

export async function updateBrainSynthesisAction(
  rawInput: z.input<typeof UpdateBrainSynthesisSchema>
): Promise<OnboardingWorkspaceState> {
  const input = UpdateBrainSynthesisSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () =>
      updateOnboardingState(user.workspaceId, (draft) => {
        if (input.brandName !== undefined) draft.brandName = input.brandName.trim();
        if (input.logoUrl !== undefined) draft.logoUrl = input.logoUrl.trim();
        if (input.primaryHex) draft.primaryHex = input.primaryHex;
        if (input.secondaryHex) draft.secondaryHex = input.secondaryHex;
        if (input.paperHex) draft.paperHex = input.paperHex;
        if (input.inkHex) draft.inkHex = input.inkHex;
        if (input.displayFont !== undefined) draft.displayFont = input.displayFont.trim();
        if (input.bodyFont !== undefined) draft.bodyFont = input.bodyFont.trim();
        if (input.visualTheme) draft.visualTheme = input.visualTheme;
        if (input.selectedVoiceId) draft.selectedVoiceId = input.selectedVoiceId;
        if (input.extractedOfferSummary !== undefined) {
          draft.extractedOfferSummary = input.extractedOfferSummary;
        }
        if (input.roleVibeOverride !== undefined) {
          draft.roleVibeOverride = input.roleVibeOverride;
        }
        if (input.voiceTakeOverride !== undefined) {
          draft.voiceTakeOverride = input.voiceTakeOverride;
        }
      })
  );
}

export async function finalizeBrainAndGenerateStarterAction(
  rawInput?: z.input<typeof UpdateBrainSynthesisSchema>
): Promise<OnboardingWorkspaceState> {
  const user = await requireAuthenticatedUser();
  if (rawInput) {
    await updateBrainSynthesisAction(rawInput);
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();

      if (providers.mode === "live") {
        await runGenerateStarterPostsWorkflow({
          workspaceId: user.workspaceId,
        });
        return updateOnboardingState(user.workspaceId, (draft) => {
          draft.onboardingStep = 8;
        });
      }

      const initialCards = buildStarterPostCardsForState(user.workspaceId);
      const nextState = updateOnboardingState(user.workspaceId, (draft) => {
        draft.starterPosts = initialCards;
        draft.starterPostsStatus = "running";
        draft.onboardingStep = 8;
      });

      ensureFakeOnboardingJobRunnerRegistered();
      await providers.jobQueue.enqueue(
        TASK_IDS.onboardingGenerateStarterPosts,
        {
          workspaceId: user.workspaceId,
          correlationId: getCorrelationId(),
        }
      );

      return nextState;
    }
  );
}

const RetryVisualSchema = z.object({
  postId: z.string().uuid(),
});

export async function retryStarterVisualAction(
  rawInput: z.input<typeof RetryVisualSchema>
): Promise<OnboardingWorkspaceState> {
  const input = RetryVisualSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      if (providers.mode === "live") {
        return runRegenerateStarterCardVisualWorkflow({
          workspaceId: user.workspaceId,
          postId: input.postId,
        });
      }

      const pngBuf = await providers.browserRun.renderHtmlToPng(
        "<html><body>Retried Visual</body></html>",
        { width: 1080, height: 1350, deviceScaleFactor: 2 }
      );
      await providers.storage.putObject({
        key: R2_KEYS.postFinalPng(user.workspaceId, input.postId, 2),
        body: pngBuf,
        contentType: "image/png",
      });

      return updateOnboardingState(user.workspaceId, (draft) => {
        const card = draft.starterPosts.find((p) => p.id === input.postId);
        if (card) {
          card.visualStatus = "ready";
        }
      });
    }
  );
}

const JumpStepSchema = z.object({
  step: z.number().int().min(1).max(8),
});

export async function setOnboardingStepAction(
  rawInput: z.input<typeof JumpStepSchema>
): Promise<OnboardingWorkspaceState> {
  const input = JumpStepSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const isLive = getProviders().mode === "live";
      const next = updateOnboardingState(user.workspaceId, (draft) => {
        draft.onboardingStep = input.step;
        if (input.step === 8 && draft.starterPosts.length === 0 && !isLive) {
          draft.starterPosts = buildStarterPostCardsForState(user.workspaceId);
          draft.starterPostsStatus = "ready";
        }
      });
      await flushPendingPostgresWrites();
      return next;
    }
  );
}

const CompleteOnboardingSchema = z.object({
  selectedPostId: z.string().uuid().optional(),
  mode: z.enum(["schedule", "edit", "enter_workspace"]).default("enter_workspace"),
});

export async function completeOnboardingAction(
  rawInput: z.input<typeof CompleteOnboardingSchema>
): Promise<void> {
  const input = CompleteOnboardingSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();
  let redirectTarget = "/posts";

  await withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const env = getEnv();
      const isLive = providers.mode === "live";

      const updatedState = updateOnboardingState(user.workspaceId, (draft) => {
        if (input.selectedPostId && input.mode === "schedule" && !isLive) {
          const target = draft.starterPosts.find(
            (p) => p.id === input.selectedPostId
          );
          if (target && target.status === "draft") {
            const transitioned = transitionPostStatus({
              postId: target.id,
              workspaceId: user.workspaceId,
              currentStatus: target.status,
              nextStatus: "scheduled",
              currentVersion: target.version,
              expectedVersion: target.version,
              actor: `user:${user.userId}`,
            });
            target.status = transitioned.nextStatus;
            target.version = transitioned.nextVersion;
          }
        }
        draft.onboardingCompleted = true;
        draft.onboardingStep = 8;
      });

      // Sync onboarding answers + starter posts + chosen creator voice into workspace core & posts store
      const selectedIcpCreator = getAllIcpLibraryCreators().find(
        (c) => c.id === updatedState.selectedVoiceId
      );
      const selectedArchetype = getAllCuratedCreators().find(
        (c) => c.id === updatedState.selectedVoiceId
      );
      const selectedCustomClone = updatedState.clonedStyles.find(
        (c) => c.id === updatedState.selectedVoiceId
      );
      const resolvedVoiceName =
        selectedIcpCreator?.name ??
        selectedCustomClone?.name ??
        selectedArchetype?.name ??
        "My own voice";

      getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: updatedState.linkedinAccount?.displayName ?? user.fullName,
      });

      updateWorkspaceCoreState(user.workspaceId, (ws) => {
        // Materialize any custom cloned voices from onboarding
        for (const cloned of updatedState.clonedStyles) {
          if (!ws.styles.some((s) => s.id === cloned.id) && cloned.compiledVoice) {
            ws.styles.push({
              id: cloned.id,
              name: cloned.name,
              initials: cloned.initials,
              avatarBg: cloned.avatarBg,
              avatarUrl: cloned.avatarUrl,
              tag: cloned.shortTag || "Cloned creator ✓",
              type: "Custom",
              status: cloned.status,
              sourceMeta: cloned.compiledVoice.sourceMeta,
              stats: cloned.compiledVoice.stats,
              hooks: cloned.compiledVoice.hooks,
              rhythm: cloned.compiledVoice.rhythm,
              banned: cloned.compiledVoice.banned,
              moves: cloned.compiledVoice.moves,
              samplePost: cloned.compiledVoice.samplePost,
            });
          }
        }

        // Materialize chosen ICP library creator into workspace styles
        if (
          selectedIcpCreator &&
          selectedIcpCreator.voiceProfileV6 &&
          !ws.styles.some((s) => s.id === selectedIcpCreator.id)
        ) {
          const compiled = buildCompiledVoiceFromSpec({
            creatorName: selectedIcpCreator.name,
            postsCount: selectedIcpCreator.postsAnalyzedCount,
            avgChars: selectedIcpCreator.avgChars,
            oneLinePct: selectedIcpCreator.oneLinePct,
            voiceProfileV6: selectedIcpCreator.voiceProfileV6,
            topPostSample: selectedIcpCreator.samplePost,
          });
          ws.styles.push({
            id: selectedIcpCreator.id,
            name: selectedIcpCreator.name,
            initials: selectedIcpCreator.initials,
            avatarBg: selectedIcpCreator.avatarBg,
            avatarUrl: selectedIcpCreator.avatarUrl,
            tag: selectedIcpCreator.shortTag,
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

        ws.activeStyleId = updatedState.selectedVoiceId || "own";
        ws.linkedinConnected = Boolean(updatedState.linkedinAccount);
        ws.brain.displayName =
          updatedState.linkedinAccount?.displayName ??
          (updatedState.fullName && updatedState.fullName !== "Arjun Mehta"
            ? updatedState.fullName
            : user.fullName);
        if (updatedState.linkedinAccount?.linkedinSlug) {
          ws.brain.linkedinSlug = updatedState.linkedinAccount.linkedinSlug;
        }
        if (updatedState.linkedinAccount?.avatarUrl) {
          ws.brain.avatarUrl = updatedState.linkedinAccount.avatarUrl;
        }
        if (updatedState.linkedinAccount?.headline && !ws.brain.headline) {
          ws.brain.headline = updatedState.linkedinAccount.headline;
        }
        if (updatedState.linkedinAccount) {
          ws.brain.analyzedPostsCount = updatedState.analyzedPostsCount;
        }
        if (updatedState.selectedGoals.length > 0) {
          ws.brain.activeGoals = [...updatedState.selectedGoals];
        }
        ws.brand.companyBrandEnabled = updatedState.hasCompanyBrand;
        if (updatedState.hasCompanyBrand) {
          const staleDefaultUrl =
            isLive &&
            /brandtopost\.com/i.test(updatedState.websiteUrl) &&
            updatedState.siteCrawlStatus !== "ready";
          if (updatedState.brandName?.trim()) {
            ws.brand.brandName = updatedState.brandName.trim();
          }
          if (updatedState.logoUrl?.trim() && !ws.brand.logoSvgR2Key) {
            ws.brand.logoDataUrl = updatedState.logoUrl.trim();
          }
          if (updatedState.displayFont?.trim()) {
            ws.brand.extractedDisplayFont = updatedState.displayFont.trim();
          }
          if (updatedState.bodyFont?.trim()) {
            ws.brand.extractedBodyFont = updatedState.bodyFont.trim();
          }
          if (updatedState.fontCssUrls?.length) {
            ws.brand.extractedFontCssUrls = [...updatedState.fontCssUrls];
          }
          if (updatedState.fontFaceCss) {
            ws.brand.extractedFontFaceCss = updatedState.fontFaceCss;
          }
          if (updatedState.secondaryHex) {
            ws.brand.secondaryHex = updatedState.secondaryHex;
          }
          if (updatedState.paperHex) {
            ws.brand.paperHex = updatedState.paperHex;
          }
          if (updatedState.inkHex) {
            ws.brand.inkHex = updatedState.inkHex;
          }
          if (updatedState.paletteHexes?.length) {
            ws.brand.paletteHexes = [...updatedState.paletteHexes];
          }
          if (updatedState.websiteUrl && !staleDefaultUrl) {
            ws.brand.websiteUrl = updatedState.websiteUrl;
            const cleanDom = updatedState.websiteUrl
              .replace(/^https?:\/\//i, "")
              .replace(/^(?:www|uat|staging|stage|dev|app|beta)\./i, "")
              .replace(/\/.*$/, "");
            const root = cleanDom.split(".")[0] ?? "";
            if (root.length > 1 && !ws.brand.brandName) {
              ws.brand.brandName = root.charAt(0).toUpperCase() + root.slice(1);
            }
          }
          if (updatedState.extractedOfferSummary && !ws.brand.categoryOneLiner) {
            ws.brand.categoryOneLiner = updatedState.extractedOfferSummary;
          }
          ws.brand.crawlStatus =
            updatedState.siteCrawlStatus === "running"
              ? "crawling"
              : updatedState.siteCrawlStatus === "ready"
                ? "ready"
                : updatedState.siteCrawlStatus === "failed"
                  ? "failed"
                  : "idle";
        } else if (isLive) {
          if (/brandtopost\.com/i.test(ws.brand.websiteUrl)) {
            ws.brand.websiteUrl = "";
          }
          if (ws.brand.brandName.toLowerCase() === "brandtopost") {
            ws.brand.brandName = "";
          }
          ws.brand.crawlStatus = "idle";
        }
        if (updatedState.primaryHex) {
          ws.brand.primaryHex = updatedState.primaryHex;
        }
      });

      const existingPosts = getOrCreateWorkspacePosts(user.workspaceId);
      if (existingPosts.length === 0 && updatedState.starterPosts.length > 0) {
        const nowIso = new Date().toISOString();
        const hasValidBrandWebsite =
          updatedState.hasCompanyBrand &&
          Boolean(updatedState.websiteUrl.trim()) &&
          !(isLive && /brandtopost\.com/i.test(updatedState.websiteUrl));

        for (let i = updatedState.starterPosts.length - 1; i >= 0; i -= 1) {
          const sp = updatedState.starterPosts[i]!;
          const postType = i === 0 ? "contrarian" : i === 2 ? "howto" : "story";
          const resolvedAssetKey = isLive
            ? (sp.finalAssetR2Key ?? null)
            : (sp.finalAssetR2Key ??
              (sp.visualStatus === "ready"
                ? R2_KEYS.postFinalPng(user.workspaceId, sp.id, sp.version || 1)
                : null));
          prependWorkspacePost(user.workspaceId, {
            id: sp.id,
            workspaceId: user.workspaceId,
            status: sp.status,
            statusLabel:
              sp.status === "scheduled" ? "Scheduled" : "Starter Draft",
            sourceKind: "onboarding",
            postType,
            topic: sp.lines[0] ?? sp.tag,
            proof: updatedState.spokenAnswer1 || sp.tag,
            voiceStyleId: updatedState.selectedVoiceId || "own",
            voiceName: resolvedVoiceName,
            brandBlendUsed: updatedState.hasCompanyBrand,
            bodyText: sp.bodyText,
            firstCommentText: hasValidBrandWebsite
              ? `Learn more: ${updatedState.websiteUrl}`
              : "",
            autoFirstComment: hasValidBrandWebsite,
            scheduledForIso: null,
            visualFormat: sp.visualFormat,
            visualStatus:
              resolvedAssetKey || sp.cleanPlateR2Key
                ? sp.visualStatus
                : isLive
                  ? "degraded_text_only"
                  : sp.visualStatus,
            visualSpec: sp.visualSpec ?? null,
            visualConceptLabel: sp.tag,
            customArtDirection: "",
            uploadedMediaDataUrl: null,
            finalAssetR2Key: resolvedAssetKey,
            qcScore: sp.qcScore ?? (resolvedAssetKey ? 9 : null),
            version: sp.version,
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
          });
        }
      }

      if (input.selectedPostId && input.mode === "schedule" && !isLive) {
        const scheduledPost = updatedState.starterPosts.find(
          (p) => p.id === input.selectedPostId
        );
        if (scheduledPost) {
          const idempotencyKey = `publish:${scheduledPost.id}:v${scheduledPost.version}`;
          await providers.jobQueue.enqueue(
            TASK_IDS.publishSchedulePost,
            {
              id: scheduledPost.id,
              workspaceId: user.workspaceId,
              expectedVersion: scheduledPost.version,
              idempotencyKey,
              correlationId: getCorrelationId(),
            },
            { idempotencyKey }
          );
        }
      }

      if (input.selectedPostId && input.mode === "edit") {
        redirectTarget = `/posts?edit=${encodeURIComponent(input.selectedPostId)}`;
      } else if (input.selectedPostId && input.mode === "schedule" && isLive) {
        redirectTarget = `/posts?schedule=${encodeURIComponent(input.selectedPostId)}`;
      }

      await flushPendingPostgresWrites();

      const refreshedToken = await providers.auth.issueSessionTokenForUser({
        ...user,
        onboardingCompleted: true,
        onboardingStep: 8,
      });

      const cookieStore = await cookies();
      const isHttps =
        env.NODE_ENV === "production" &&
        env.NEXT_PUBLIC_APP_URL.startsWith("https://");
      cookieStore.set(SESSION_COOKIE_NAME, refreshedToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttps,
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
  );

  redirect(redirectTarget);
}
