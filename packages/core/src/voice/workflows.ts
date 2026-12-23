import { randomInt, randomUUID } from "node:crypto";
import { assembleSixLayerCaption } from "@brandtopost/ai";
import { getEnv, PLAN_QUOTAS, R2_KEYS } from "@brandtopost/config";
import {
  getUsPhoneValidationError,
  TASK_IDS,
  type DailyCallOutcome,
  type DailyCallPublishMode,
  type LiveKitWebhookPayload,
  type PreparedDailyPostContext,
  type PublicCallPreviewAction,
  type VisualFormat,
} from "@brandtopost/contracts";
import {
  findPublicMagicLinkByRawToken,
  findWorkspacePostAcrossStore,
  getExistingWorkspaceCoreState,
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  getWorkspaceOwnerEmail,
  hashSecretToken,
  hasProcessedWebhookEvent,
  listAllVoiceAndTeamStatesAcrossStore,
  markPublicMagicLinkUsed,
  markWebhookEventProcessed,
  prependWorkspacePost,
  recordUsageLedgerEntry,
  registerPublicMagicLink,
  updateVoiceAndTeamState,
  updateWorkspaceCoreState,
  updateWorkspacePostById,
  VOICE_INTERVIEW_PROMPTS,
  type VoiceAndTeamWorkspaceState,
  type VoiceAngleDraft,
  type VoiceRecordingSessionRecord,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { autoCleanCaptionText, inspectAndCleanCaption } from "@brandtopost/lint";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
  ProviderError,
  renderCallPreviewEmail,
} from "@brandtopost/providers";
import { evaluateCallMinutesQuotaForWorkspace } from "../billing/workflows";
import { evaluateUsCallDispatchPolicy } from "../policies/call-policy";
import {
  buildGroundedFallbackIdeas,
  runVisualGenerateWorkflow,
} from "../posts/workflows";
import {
  buildScheduledUtcIso,
  format24hTo12hLabel,
  recomputeWorkspaceScheduledCount,
} from "../publishing/workflows";
import {
  transitionDailyCallStatus,
  transitionPostStatus,
  type DailyCallStatus,
} from "../state-machines";

const logger = createLogger("packages/core:voice");

export function formatDurationLabel(durationSec: number): string {
  const safe = Math.max(1, Math.round(durationSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) {
    return `${secs}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export type UsPhoneValidationResult =
  | { ok: true; phoneE164: string }
  | { ok: false; error: string };

export function validateUsPhoneInput(rawInput: string): UsPhoneValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Enter a 10-digit US (+1) phone number (e.g. (415) 890-4321).",
    };
  }

  // Reject explicit non-US international country codes immediately
  if (trimmed.startsWith("+") && !trimmed.startsWith("+1")) {
    return {
      ok: false,
      error:
        "BrandToPost supports strictly US (+1) phone numbers right now (e.g. (415) 890-4321).",
    };
  }

  const digits = trimmed.replace(/\D/g, "");
  let candidate: string | null = null;
  if (digits.length === 10) {
    candidate = `+1${digits}`;
  } else if (digits.length === 11 && digits.startsWith("1")) {
    candidate = `+${digits}`;
  }

  if (!candidate) {
    return {
      ok: false,
      error:
        "Enter a valid 10-digit US (+1) phone number (e.g. (415) 890-4321).",
    };
  }

  const validationErr = getUsPhoneValidationError(candidate);
  if (validationErr) {
    return { ok: false, error: validationErr };
  }

  return { ok: true, phoneE164: candidate };
}

export function normalizeUsPhoneToE164(rawInput: string): string | null {
  const res = validateUsPhoneInput(rawInput);
  return res.ok ? res.phoneE164 : null;
}

export function formatUsPhoneNational(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length === 10) {
    return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  }
  return phoneE164;
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function getLocalDateAndWeekdayInZone(
  utcDate: Date,
  ianaTimezone: string
): { dateIso: string; isoWeekday: number } {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: ianaTimezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
    });
    const parts = formatter.formatToParts(utcDate);
    const year = parts.find((p) => p.type === "year")?.value ?? "2026";
    const month = parts.find((p) => p.type === "month")?.value ?? "01";
    const day = parts.find((p) => p.type === "day")?.value ?? "01";
    const wkShort = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
    return {
      dateIso: `${year}-${month}-${day}`,
      isoWeekday: WEEKDAY_MAP[wkShort] ?? 1,
    };
  } catch {
    const iso = utcDate.toISOString().slice(0, 10);
    const jsDay = utcDate.getUTCDay();
    return {
      dateIso: iso,
      isoWeekday: jsDay === 0 ? 7 : jsDay,
    };
  }
}

/**
 * Computes the next DST-aware UTC fire timestamp for a user's local call time
 * and active ISO weekdays (1=Mon..7=Sun) in their workspace IANA timezone.
 */
export function computeNextDailyCallUtcIso(input: {
  localCallTime: string;
  activeDays: ReadonlyArray<number>;
  ianaTimezone: string;
  afterUtc?: Date;
}): string {
  const after = input.afterUtc ?? new Date();
  const validDays =
    input.activeDays.length > 0 ? input.activeDays : [1, 2, 3, 4, 5];

  for (let dayOffset = 0; dayOffset <= 8; dayOffset += 1) {
    const probeUtc = new Date(after.getTime() + dayOffset * 86_400_000);
    const localInfo = getLocalDateAndWeekdayInZone(probeUtc, input.ianaTimezone);
    if (!validDays.includes(localInfo.isoWeekday)) {
      continue;
    }

    const candidateIso = buildScheduledUtcIso(
      localInfo.dateIso,
      input.localCallTime,
      input.ianaTimezone
    );
    if (new Date(candidateIso).getTime() > after.getTime() + 1000) {
      return candidateIso;
    }
  }

  return new Date(after.getTime() + 86_400_000).toISOString();
}

export async function runVoiceVerifyPhoneJobWorkflow(input: {
  workspaceId: string;
  verificationId: string;
  phoneE164: string;
  code: string;
  idempotencyKey: string;
  founderName?: string;
}): Promise<{ dispatched: boolean; livekitCallId: string }> {
  const providers = getProviders();
  const res = await providers.voiceAgent.dispatchVerificationCall(
    {
      phoneE164: input.phoneE164,
      code: input.code,
      workspaceId: input.workspaceId,
      founderName: input.founderName,
    },
    input.idempotencyKey
  );
  logger.info(
    { workspaceId: input.workspaceId, verificationId: input.verificationId },
    "Dispatched 10-second US voice verification call"
  );
  return { dispatched: true, livekitCallId: res.livekitCallId };
}

export async function startPhoneVerificationCallWorkflow(input: {
  workspaceId: string;
  rawPhone: string;
}): Promise<{
  ok: boolean;
  error?: string;
  errorCode?: string;
  phoneE164?: string;
  verificationId?: string;
  livekitCallId?: string;
  devPreviewCode?: string;
}> {
  const validated = validateUsPhoneInput(input.rawPhone);
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.error,
    };
  }
  const normalized = validated.phoneE164;

  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });
  const providers = getProviders();
  const code = String(randomInt(1000, 9999));
  const codeHash = hashSecretToken(code);
  const verificationId = randomUUID();
  const now = new Date();
  const expiresAtIso = new Date(now.getTime() + 10 * 60_000).toISOString();

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.phoneE164 = normalized;
    draft.callSchedule.phoneVerified = false;
    draft.callSchedule.verifications.unshift({
      id: verificationId,
      phoneE164: normalized,
      codeHash,
      devPreviewCode: providers.mode === "fake" ? code : undefined,
      expiresAtIso,
      verifiedAtIso: null,
    });
    draft.callSchedule.updatedAtIso = now.toISOString();
  });

  const idempotencyKey = `verify:${input.workspaceId}:${verificationId}`;

  if (providers.mode === "live") {
    try {
      const res = await runVoiceVerifyPhoneJobWorkflow({
        workspaceId: input.workspaceId,
        verificationId,
        phoneE164: normalized,
        code,
        idempotencyKey,
        founderName: core.brain.displayName,
      });
      return {
        ok: true,
        phoneE164: normalized,
        verificationId,
        livekitCallId: res.livekitCallId,
      };
    } catch (err) {
      updateVoiceAndTeamState(input.workspaceId, (draft) => {
        draft.callSchedule.verifications =
          draft.callSchedule.verifications.filter(
            (v) => v.id !== verificationId
          );
        draft.callSchedule.updatedAtIso = new Date().toISOString();
      });
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not place verification call via LiveKit SIP.",
        errorCode: err instanceof ProviderError ? err.code : undefined,
      };
    }
  }

  await providers.jobQueue.enqueue(
    TASK_IDS.voiceVerifyPhone,
    {
      workspaceId: input.workspaceId,
      correlationId: getCorrelationId(),
      verificationId,
      phoneE164: normalized,
      code,
      idempotencyKey,
    },
    { idempotencyKey }
  );

  return {
    ok: true,
    phoneE164: normalized,
    verificationId,
    devPreviewCode: code,
  };
}

export function confirmPhoneVerificationCodeWorkflow(input: {
  workspaceId: string;
  code: string;
  tcpaConsented: boolean;
  ipAddress?: string;
  userAgent?: string;
}): {
  verified: boolean;
  error?: string;
  state: VoiceAndTeamWorkspaceState;
} {
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const candidateHash = hashSecretToken(input.code.trim());
  const now = new Date();

  const matching = state.callSchedule.verifications.find(
    (v) =>
      v.phoneE164 === state.callSchedule.phoneE164 &&
      !v.verifiedAtIso &&
      new Date(v.expiresAtIso).getTime() >= now.getTime() &&
      v.codeHash === candidateHash
  );

  if (!matching) {
    return {
      verified: false,
      error: "Invalid or expired 4-digit verification code.",
      state,
    };
  }

  const nextState = updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const target = draft.callSchedule.verifications.find(
      (v) => v.id === matching.id
    );
    if (target) {
      target.verifiedAtIso = now.toISOString();
    }
    draft.callSchedule.phoneVerified = true;
    draft.callSchedule.tcpaConsented = input.tcpaConsented;
    if (input.tcpaConsented) {
      draft.callSchedule.consents.unshift({
        id: randomUUID(),
        phoneE164: draft.callSchedule.phoneE164,
        consentTextVersion: "tcpa-us-v1",
        ipAddress: input.ipAddress ?? "127.0.0.1",
        userAgent: input.userAgent ?? "BrandToPost Web",
        consentedAtIso: now.toISOString(),
        revokedAtIso: null,
      });
    }
    draft.callSchedule.version += 1;
    draft.callSchedule.updatedAtIso = now.toISOString();
  });

  return { verified: true, state: nextState };
}

export function saveDailyCallScheduleWorkflow(input: {
  workspaceId: string;
  enabled: boolean;
  rawPhone: string;
  tcpaConsented: boolean;
  localCallTime: string;
  activeDays: number[];
  retryDelayMins: 0 | 15 | 30 | 60;
  localPublishTime: string;
  publishMode: DailyCallPublishMode;
  autoVisual: boolean;
  ipAddress?: string;
  userAgent?: string;
}): {
  ok: boolean;
  error?: string;
  state: VoiceAndTeamWorkspaceState;
} {
  const current = getOrCreateVoiceAndTeamState(input.workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });

  const phoneValidation = validateUsPhoneInput(input.rawPhone);
  if (!phoneValidation.ok) {
    return {
      ok: false,
      error: phoneValidation.error,
      state: current,
    };
  }
  const normalizedPhone = phoneValidation.phoneE164;

  const callHour = Number.parseInt(input.localCallTime.split(":")[0] ?? "8", 10);
  if (callHour < 8 || callHour >= 21) {
    return {
      ok: false,
      error:
        "US TCPA safety requires automated calls strictly between 08:00 AM and 09:00 PM local time.",
      state: current,
    };
  }

  const phoneChanged = normalizedPhone !== current.callSchedule.phoneE164;
  const isVerified = !phoneChanged && current.callSchedule.phoneVerified;

  if (input.enabled && !isVerified) {
    return {
      ok: false,
      error: "Verify your US +1 phone number via the 10s voice call before enabling Daily Calls.",
      state: current,
    };
  }

  if (input.enabled && !input.tcpaConsented) {
    return {
      ok: false,
      error: "Check the TCPA automated AI call consent box to enable Daily Calls.",
      state: current,
    };
  }

  const sanitizedDays = Array.from(
    new Set(input.activeDays.filter((d) => d >= 1 && d <= 7))
  ).sort((a, b) => a - b);
  if (input.enabled && sanitizedDays.length === 0) {
    return {
      ok: false,
      error: "Select at least one active day (Mon–Sun) or toggle Daily Calls off.",
      state: current,
    };
  }

  const now = new Date();
  const nextCallAtIso = input.enabled
    ? computeNextDailyCallUtcIso({
        localCallTime: input.localCallTime,
        activeDays: sanitizedDays,
        ianaTimezone: core.timezone,
        afterUtc: now,
      })
    : null;

  const updated = updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.enabled = input.enabled;
    draft.callSchedule.phoneE164 = normalizedPhone;
    draft.callSchedule.phoneVerified = isVerified;
    draft.callSchedule.tcpaConsented = input.tcpaConsented;
    draft.callSchedule.localCallTime = input.localCallTime;
    draft.callSchedule.activeDays =
      sanitizedDays.length > 0 ? sanitizedDays : [1, 2, 3, 4, 5];
    draft.callSchedule.retryDelayMins = input.retryDelayMins;
    draft.callSchedule.localPublishTime = input.localPublishTime;
    draft.callSchedule.publishMode = input.publishMode;
    draft.callSchedule.autoVisual = input.autoVisual;
    draft.callSchedule.nextCallAtIso = nextCallAtIso;

    const hasActiveConsent = draft.callSchedule.consents.some(
      (c) => c.phoneE164 === normalizedPhone && !c.revokedAtIso
    );
    if (input.tcpaConsented && !hasActiveConsent) {
      draft.callSchedule.consents.unshift({
        id: randomUUID(),
        phoneE164: normalizedPhone,
        consentTextVersion: "tcpa-us-v1",
        ipAddress: input.ipAddress ?? "127.0.0.1",
        userAgent: input.userAgent ?? "BrandToPost Web",
        consentedAtIso: now.toISOString(),
        revokedAtIso: null,
      });
    } else if (!input.tcpaConsented) {
      for (const c of draft.callSchedule.consents) {
        if (!c.revokedAtIso) {
          c.revokedAtIso = now.toISOString();
        }
      }
    }

    draft.callSchedule.version += 1;
    draft.callSchedule.updatedAtIso = now.toISOString();
  });

  return { ok: true, state: updated };
}

export function stripVoiceCallTitlePrefix(raw: string): string {
  let clean = raw.replace(/\s+/g, " ").trim();
  while (/^(?:daily ai call|test call)\s*[·:—-]\s*/i.test(clean)) {
    clean = clean.replace(/^(?:daily ai call|test call)\s*[·:—-]\s*/i, "").trim();
  }
  return clean;
}

function isBrokenCallFragmentPost(post: WorkspacePostRecord): boolean {
  const body = post.bodyText.trim();
  if (body.length < 45) return true;
  const cleanTopic = stripVoiceCallTitlePrefix(post.topic);
  if (cleanTopic.length < 12) return true;
  if (
    /^(can you\b|could you\b|would you\b|you'?re calling|who is this|who'?s calling|what post\b|what\??$|huh\??$|hello\??$|repeat\b|pardon\b|sorry\??$|wait what\b)/i.test(
      cleanTopic
    )
  ) {
    return true;
  }
  return false;
}

function buildSpokenPostSummary(topic: string, bodyText: string): string {
  const cleaned = bodyText
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) {
    return topic.slice(0, 480);
  }
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const summary = sentences.slice(0, 2).join(" ") || cleaned;
  return summary.slice(0, 480);
}

function looksLikeOnlyClarifyingQuestions(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 8) return true;
  const sentences = cleaned
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    words.length < 22 &&
    sentences.length > 0 &&
    sentences.every((s) => s.endsWith("?"))
  ) {
    return true;
  }
  return false;
}

export async function prepareDailyCallPostContextWorkflow(input: {
  workspaceId: string;
  nowUtc?: Date;
}): Promise<PreparedDailyPostContext> {
  const nowUtc = input.nowUtc ?? new Date();
  const providers = getProviders();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const sched = state.callSchedule;
  const localInfo = getLocalDateAndWeekdayInZone(nowUtc, core.timezone);
  const pub12 = format24hTo12hLabel(sched.localPublishTime);

  const posts = getOrCreateWorkspacePosts(input.workspaceId).filter(
    (p) =>
      (p.status === "scheduled" ||
        p.status === "draft" ||
        p.status === "planned") &&
      !isBrokenCallFragmentPost(p)
  );

  const scheduledPosts = posts
    .filter((p) => p.status === "scheduled")
    .sort((a, b) => {
      const aToday = a.calendarDateIso === localInfo.dateIso ? 0 : 1;
      const bToday = b.calendarDateIso === localInfo.dateIso ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;
      return (a.scheduledForIso ?? a.createdAtIso).localeCompare(
        b.scheduledForIso ?? b.createdAtIso
      );
    });

  let chosen =
    scheduledPosts[0] ??
    posts.find((p) => p.status === "draft" || p.status === "planned");

  if (!chosen) {
    const activeStyle =
      core.styles.find((s) => s.id === core.activeStyleId) ?? core.styles[0];
    const fallbackIdea =
      core.suggestedIdeas?.items[0] ??
      buildGroundedFallbackIdeas({
        core,
        voiceName: activeStyle?.name ?? "My own voice",
        brandBlend: core.brand.companyBrandEnabled,
      })[0];

    const topic =
      fallbackIdea?.topic?.trim() || "One practical lesson from this week's work";
    const proof =
      fallbackIdea?.proof?.trim() ||
      core.brand.categoryOneLiner.trim() ||
      "Grounded perspective from recent customer work";

    let bodyText = `${topic}.\n\n${proof}.\n\nSpecific details from real work beat generic templates every time.`;
    let firstCommentText = "";

    try {
      const assembled = await Promise.race([
        assembleSixLayerCaption({
          gateway: providers.llmGateway,
          workspaceId: input.workspaceId,
          postType: fallbackIdea?.type ?? "story",
          topic,
          proof,
          authorDisplayName: core.brain.displayName,
          authorBio: core.brain.bio,
          activeGoals: core.brain.activeGoals,
          voiceStyleName: activeStyle?.name ?? "My own voice",
          voiceHooks: activeStyle?.hooks ?? [],
          voiceRhythm: activeStyle?.rhythm ?? [],
          voiceExemplars: [core.brain.exemplar1, core.brain.exemplar2].filter(
            (ex) => Boolean(ex && ex.trim().length > 0)
          ),
          brandBlend: core.brand.companyBrandEnabled,
          brandName: core.brand.brandName,
          brandOneLiner: core.brand.categoryOneLiner,
          brandWebsiteUrl: core.brand.websiteUrl,
          brandFirstCommentCta: core.brand.firstCommentCtas,
          bannedPhrases: core.brain.bannedPhrases,
          performanceMemory: core.brain.performanceMemory,
        }),
        new Promise<null>((resolveTimeout) =>
          setTimeout(() => resolveTimeout(null), 4000)
        ),
      ]);
      if (assembled) {
        bodyText = assembled.draft.fullBodyText;
        firstCommentText = assembled.draft.suggestedFirstComment ?? "";
      }
    } catch {
      // Keep deterministic fallback bodyText so dialing is never delayed or blocked
    }

    const postId = randomUUID();
    chosen = {
      id: postId,
      workspaceId: input.workspaceId,
      status: "draft",
      statusLabel: "Draft · Prepared for today's AI call",
      sourceKind: "daily_call",
      postType: fallbackIdea?.type ?? "story",
      topic,
      proof,
      voiceStyleId: activeStyle?.id ?? "own",
      voiceName: activeStyle?.name ?? "My own voice",
      brandBlendUsed: core.brand.companyBrandEnabled,
      bodyText,
      firstCommentText,
      autoFirstComment: Boolean(firstCommentText),
      scheduledForIso: null,
      visualFormat: "none",
      visualStatus: "none",
      visualSpec: null,
      visualConceptLabel: "Text-only post",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: null,
      qcScore: null,
      version: 1,
      createdAtIso: nowUtc.toISOString(),
      updatedAtIso: nowUtc.toISOString(),
    };
    prependWorkspacePost(input.workspaceId, chosen);
  }

  const cleanChosenTopic =
    stripVoiceCallTitlePrefix(chosen.topic) || chosen.topic.trim();

  return {
    postId: chosen.id,
    topic: cleanChosenTopic.slice(0, 240),
    spokenSummary: buildSpokenPostSummary(cleanChosenTopic, chosen.bodyText),
    status:
      chosen.status === "scheduled" || chosen.status === "planned"
        ? chosen.status
        : "draft",
    publishTimeLabel: pub12,
    ...(core.brand.companyBrandEnabled && core.brand.brandName.trim()
      ? { brandName: core.brand.brandName.trim().slice(0, 120) }
      : {}),
  };
}

export async function runVoiceDispatchCallWorkflow(input: {
  workspaceId: string;
  callAttemptId: string;
  phoneE164: string;
  idempotencyKey: string;
  nowUtc?: Date;
}): Promise<{
  dispatched: boolean;
  reason?: string;
  livekitCallId?: string;
}> {
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });
  const sched = state.callSchedule;
  const nowUtc = input.nowUtc ?? new Date();

  const ledgerCallQuota = evaluateCallMinutesQuotaForWorkspace(
    input.workspaceId,
    nowUtc
  );
  const quotaLimit =
    sched.callMinutesLimit || PLAN_QUOTAS.pro.monthlyCallMinutesLimit;
  if (!ledgerCallQuota.allowed || sched.callMinutesUsedThisMonth >= quotaLimit) {
    return {
      dispatched: false,
      reason: "MONTHLY_CALL_MINUTES_QUOTA_EXCEEDED",
    };
  }

  const hasActiveUnrevokedConsent = sched.consents.some(
    (c) => c.phoneE164 === input.phoneE164 && !c.revokedAtIso
  );

  const policy = evaluateUsCallDispatchPolicy({
    phoneE164: input.phoneE164,
    phoneVerified: sched.phoneVerified && sched.phoneE164 === input.phoneE164,
    hasActiveUnrevokedConsent,
    workspaceTimezone: core.timezone,
    nowUtc,
    callAttemptsToday: sched.callAttemptsToday,
  });

  if (!policy.allowed) {
    return {
      dispatched: false,
      reason: policy.reason,
    };
  }

  const session = state.recordings.find((r) => r.id === input.callAttemptId);
  const currentDailyStatus: DailyCallStatus =
    session?.dailyCallStatus ?? "scheduled";
  const transitioned = transitionDailyCallStatus({
    sessionId: input.callAttemptId,
    workspaceId: input.workspaceId,
    currentStatus: currentDailyStatus,
    nextStatus: "dialing",
    attemptNum: session?.callAttemptNum ?? 1,
    actor: "system:voice_dispatcher",
  });

  const preparedPost = await prepareDailyCallPostContextWorkflow({
    workspaceId: input.workspaceId,
    nowUtc,
  });

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.callAttemptsToday += 1;
    const target = draft.recordings.find((r) => r.id === input.callAttemptId);
    if (target) {
      target.status = "in_progress";
      target.dailyCallStatus = transitioned.nextStatus;
      target.linkedPostId = preparedPost.postId;
      target.title = `Daily AI Call · ${stripVoiceCallTitlePrefix(preparedPost.topic).slice(0, 44)}`;
    }
  });

  const providers = getProviders();
  const res = await providers.voiceAgent.dispatchOutboundUsCall(
    {
      phoneE164: input.phoneE164,
      callAttemptId: input.callAttemptId,
      workspaceId: input.workspaceId,
      founderName: core.brain.displayName,
      mode: "daily_phone_call",
      contextSummary: `Daily LinkedIn check-in for ${core.brain.displayName} about: ${preparedPost.topic}`,
      preparedPost,
    },
    input.idempotencyKey
  );

  return {
    dispatched: true,
    livekitCallId: res.livekitCallId,
  };
}

export async function startLiveTestCallWorkflow(input: {
  workspaceId: string;
  nowUtc?: Date;
}): Promise<{
  ok: boolean;
  error?: string;
  recordingId?: string;
  livekitCallId?: string;
}> {
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });
  const sched = state.callSchedule;
  const nowUtc = input.nowUtc ?? new Date();

  if (!sched.phoneVerified) {
    return {
      ok: false,
      error:
        "Verify your +1 US phone number first via the 10-second verification call.",
    };
  }

  const phoneCheck = validateUsPhoneInput(sched.phoneE164);
  if (!phoneCheck.ok) {
    return {
      ok: false,
      error: phoneCheck.error,
    };
  }

  if (!sched.tcpaConsented) {
    return {
      ok: false,
      error: "Check the TCPA automated AI call consent box first.",
    };
  }

  const ledgerCallQuota = evaluateCallMinutesQuotaForWorkspace(
    input.workspaceId,
    nowUtc
  );
  const quotaLimit =
    sched.callMinutesLimit || PLAN_QUOTAS.pro.monthlyCallMinutesLimit;
  if (
    !ledgerCallQuota.allowed ||
    sched.callMinutesUsedThisMonth >= quotaLimit
  ) {
    return {
      ok: false,
      error: "Monthly AI call minutes quota reached. Upgrade to continue.",
    };
  }

  const sessionId = randomUUID();
  const formattedPhone = formatUsPhoneNational(phoneCheck.phoneE164);
  const speaker = core.brain.displayName.split(" ")[0] || "Founder";
  const preparedPost = await prepareDailyCallPostContextWorkflow({
    workspaceId: input.workspaceId,
    nowUtc,
  });

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.recordings.unshift({
      id: sessionId,
      workspaceId: input.workspaceId,
      mode: "daily_phone_call",
      title: `Test call · ${formattedPhone}`,
      speaker,
      source: "Test call · LiveKit SIP",
      prompts: [],
      durationSec: 0,
      durationLabel: "0s",
      status: "in_progress",
      dailyCallStatus: "dialing",
      callAttemptNum: 1,
      audioR2Key: null,
      transcript: "",
      angles: [],
      linkedPostId: preparedPost.postId,
      previewCancelUrl: null,
      createdAtIso: nowUtc.toISOString(),
    });
    draft.callSchedule.updatedAtIso = nowUtc.toISOString();
  });

  try {
    const providers = getProviders();
    const res = await providers.voiceAgent.dispatchOutboundUsCall(
      {
        phoneE164: phoneCheck.phoneE164,
        callAttemptId: sessionId,
        workspaceId: input.workspaceId,
        founderName: core.brain.displayName,
        mode: "daily_phone_call",
        contextSummary: `Daily LinkedIn check-in for ${core.brain.displayName} about: ${preparedPost.topic}`,
        preparedPost,
      },
      `test-call:${input.workspaceId}:${sessionId}`
    );

    updateVoiceAndTeamState(input.workspaceId, (draft) => {
      draft.callSchedule.callAttemptsToday += 1;
      draft.callSchedule.lastCallBanner = `Connected to ${formattedPhone} via LiveKit SIP (call ${res.livekitCallId.slice(0, 14)}) — checking in about today's post.`;
      draft.callSchedule.updatedAtIso = new Date().toISOString();
    });

    return {
      ok: true,
      recordingId: sessionId,
      livekitCallId: res.livekitCallId,
    };
  } catch (err) {
    updateVoiceAndTeamState(input.workspaceId, (draft) => {
      const target = draft.recordings.find((r) => r.id === sessionId);
      if (target) {
        target.status = "failed";
        target.dailyCallStatus = "failed";
      }
      draft.callSchedule.lastCallBanner = null;
      draft.callSchedule.updatedAtIso = new Date().toISOString();
    });

    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to place LiveKit SIP test call.",
    };
  }
}

export async function runDailyCallDispatcherCronWorkflow(input?: {
  nowUtc?: Date;
}): Promise<{ checkedCount: number; enqueuedCount: number }> {
  const nowUtc = input?.nowUtc ?? new Date();
  const providers = getProviders();
  const allStates = listAllVoiceAndTeamStatesAcrossStore();
  let enqueuedCount = 0;

  for (const wsState of allStates) {
    const sched = wsState.callSchedule;
    if (!sched.enabled || !sched.phoneVerified || !sched.nextCallAtIso) {
      continue;
    }
    if (new Date(sched.nextCallAtIso).getTime() > nowUtc.getTime()) {
      continue;
    }

    const core = getOrCreateWorkspaceCoreState({
      workspaceId: wsState.workspaceId,
      ownerUserId: wsState.workspaceId,
      fullName: "Arjun Mehta",
    });

    const sessionId = randomUUID();
    const nextFireIso = computeNextDailyCallUtcIso({
      localCallTime: sched.localCallTime,
      activeDays: sched.activeDays,
      ianaTimezone: core.timezone,
      afterUtc: nowUtc,
    });

    updateVoiceAndTeamState(wsState.workspaceId, (draft) => {
      draft.callSchedule.nextCallAtIso = nextFireIso;
      draft.callSchedule.version += 1;
      draft.recordings.unshift({
        id: sessionId,
        workspaceId: wsState.workspaceId,
        mode: "daily_phone_call",
        title: "Daily AI Call",
        speaker: core.brain.displayName.split(" ")[0] ?? "Founder",
        source: "Daily AI Phone Call",
        prompts: [...(VOICE_INTERVIEW_PROMPTS[0]?.questions ?? [])],
        durationSec: 0,
        durationLabel: "Dialing…",
        status: "pending",
        dailyCallStatus: "scheduled",
        callAttemptNum: 1,
        audioR2Key: null,
        transcript: "",
        angles: [],
        linkedPostId: null,
        previewCancelUrl: null,
        createdAtIso: nowUtc.toISOString(),
      });
    });

    const idempotencyKey = `call:${wsState.workspaceId}:${sessionId}:attempt1`;
    await providers.jobQueue.enqueue(
      TASK_IDS.voiceDispatchCall,
      {
        workspaceId: wsState.workspaceId,
        correlationId: getCorrelationId(),
        callAttemptId: sessionId,
        phoneE164: sched.phoneE164,
        expectedScheduleVersion: sched.version + 1,
        idempotencyKey,
      },
      { idempotencyKey }
    );
    enqueuedCount += 1;
  }

  return {
    checkedCount: allStates.length,
    enqueuedCount,
  };
}

export async function handleDailyCallNoAnswerWorkflow(input: {
  workspaceId: string;
  sessionId: string;
  nowUtc?: Date;
}): Promise<{
  outcome: "retry_scheduled" | "missed_today";
  retryAtIso?: string;
}> {
  const nowUtc = input.nowUtc ?? new Date();
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const session = state.recordings.find((r) => r.id === input.sessionId);
  const currentStatus: DailyCallStatus = session?.dailyCallStatus ?? "dialing";
  const attemptNum = session?.callAttemptNum ?? 1;

  const toNoAnswer = transitionDailyCallStatus({
    sessionId: input.sessionId,
    workspaceId: input.workspaceId,
    currentStatus,
    nextStatus: "no_answer",
    attemptNum,
    actor: "system:voice_dispatcher",
  });

  const retryMins = state.callSchedule.retryDelayMins;
  const canRetry = retryMins > 0 && attemptNum <= 2;

  if (canRetry) {
    const toRescheduled = transitionDailyCallStatus({
      sessionId: input.sessionId,
      workspaceId: input.workspaceId,
      currentStatus: toNoAnswer.nextStatus,
      nextStatus: "scheduled",
      attemptNum,
      maxRetries: 2,
      actor: "system:voice_dispatcher",
    });

    const nextAttemptNum = attemptNum + 1;
    const retryDate = new Date(nowUtc.getTime() + retryMins * 60_000);
    const retryAtIso = retryDate.toISOString();

    updateVoiceAndTeamState(input.workspaceId, (draft) => {
      const target = draft.recordings.find((r) => r.id === input.sessionId);
      if (target) {
        target.status = "no_answer";
        target.dailyCallStatus = toRescheduled.nextStatus;
        target.callAttemptNum = nextAttemptNum;
      }
    });

    const idempotencyKey = `call:${input.workspaceId}:${input.sessionId}:attempt${nextAttemptNum}`;
    await getProviders().jobQueue.enqueue(
      TASK_IDS.voiceDispatchCall,
      {
        workspaceId: input.workspaceId,
        correlationId: getCorrelationId(),
        callAttemptId: input.sessionId,
        phoneE164: state.callSchedule.phoneE164,
        expectedScheduleVersion: state.callSchedule.version,
        idempotencyKey,
      },
      {
        idempotencyKey,
        delayUntil: retryDate,
      }
    );

    return { outcome: "retry_scheduled", retryAtIso };
  }

  const toMissed = transitionDailyCallStatus({
    sessionId: input.sessionId,
    workspaceId: input.workspaceId,
    currentStatus: toNoAnswer.nextStatus,
    nextStatus: "missed_today",
    attemptNum,
    actor: "system:voice_dispatcher",
  });

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const target = draft.recordings.find((r) => r.id === input.sessionId);
    if (target) {
      target.status = "no_answer";
      target.dailyCallStatus = toMissed.nextStatus;
    }
  });

  return { outcome: "missed_today" };
}

export function handleSpokenOptOutWorkflow(input: {
  workspaceId: string;
  sessionId?: string;
  phoneE164?: string;
}): VoiceAndTeamWorkspaceState {
  const nowIso = new Date().toISOString();
  const updated = updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.enabled = false;
    draft.callSchedule.tcpaConsented = false;
    draft.callSchedule.nextCallAtIso = null;
    draft.callSchedule.lastCallBanner =
      'Spoken "stop calling" opt-out honored — Daily AI Calls paused and TCPA consent revoked.';
    for (const consent of draft.callSchedule.consents) {
      if (
        !consent.revokedAtIso &&
        (!input.phoneE164 || consent.phoneE164 === input.phoneE164)
      ) {
        consent.revokedAtIso = nowIso;
      }
    }
    if (input.sessionId) {
      const rec = draft.recordings.find((r) => r.id === input.sessionId);
      if (rec) {
        rec.status = "failed";
        rec.dailyCallStatus = "failed";
      }
    }
    draft.callSchedule.version += 1;
    draft.callSchedule.updatedAtIso = nowIso;
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "voice_sessions",
    payload: { optedOut: true, sessionId: input.sessionId ?? null },
  });

  return updated;
}

export async function runVoiceFanOutPostsWorkflow(input: {
  workspaceId: string;
  voiceSessionId: string;
  transcriptText: string;
  title?: string;
  speakerName?: string;
  sourceLabel?: string;
  durationSec?: number;
}): Promise<VoiceRecordingSessionRecord> {
  const providers = getProviders();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });
  const activeStyle =
    core.styles.find((s) => s.id === core.activeStyleId) ?? core.styles[0];

  const cleanedTranscript = input.transcriptText
    .replace(/\b(um+|uh+|erm+|you know,)\b/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  const sentences = cleanedTranscript
    .split(/\n+|\.\s+/)
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter((s) => s.length > 4);

  const primaryTopic =
    sentences[0] ?? "What stood out from a real conversation this week";
  const primaryProof =
    sentences[1] ??
    sentences[sentences.length - 1] ??
    "Grounded specifics beat recycled templates";

  const angleConfigs: Array<{
    label: string;
    postType: "story" | "contrarian" | "howto";
    visualFormat: Exclude<VisualFormat, "custom_upload">;
  }> = [
    {
      label: "ANGLE 01 · STORY POST",
      postType: "story",
      visualFormat: "single",
    },
    {
      label: "ANGLE 02 · CONTRARIAN TAKE",
      postType: "contrarian",
      visualFormat: "single",
    },
    {
      label: "ANGLE 03 · 5-SLIDE CAROUSEL",
      postType: "howto",
      visualFormat: "pdf_deck",
    },
  ];

  const angles: VoiceAngleDraft[] = await Promise.all(
    angleConfigs.map(async (cfg) => {
      const assembled = await assembleSixLayerCaption({
        gateway: providers.llmGateway,
        workspaceId: input.workspaceId,
        postType: cfg.postType,
        topic: primaryTopic,
        proof: primaryProof,
        authorDisplayName: core.brain.displayName,
        authorBio: core.brain.bio,
        activeGoals: core.brain.activeGoals,
        voiceStyleName: activeStyle?.name ?? "My own voice",
        voiceHooks: activeStyle?.hooks ?? [],
        voiceRhythm: activeStyle?.rhythm ?? [],
        voiceExemplars: [core.brain.exemplar1, core.brain.exemplar2].filter(
          (ex) => Boolean(ex && ex.trim().length > 0)
        ),
        brandBlend: core.brand.companyBrandEnabled,
        brandName: core.brand.brandName,
        brandOneLiner: core.brand.categoryOneLiner,
        brandWebsiteUrl: core.brand.websiteUrl,
        brandFirstCommentCta: core.brand.firstCommentCtas,
        bannedPhrases: core.brain.bannedPhrases,
        performanceMemory: core.brain.performanceMemory,
      });

      return {
        id: randomUUID(),
        label: cfg.label,
        postType: cfg.postType,
        hook: assembled.draft.hook,
        body: assembled.draft.fullBodyText,
        suggestedVisualFormat: cfg.visualFormat,
      };
    })
  );

  const durSec = input.durationSec ?? 96;
  const durLabel = formatDurationLabel(durSec);
  const nowIso = new Date().toISOString();

  let savedRecord: VoiceRecordingSessionRecord | null = null;
  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const existing = draft.recordings.find(
      (r) => r.id === input.voiceSessionId
    );
    if (existing) {
      existing.status = "completed";
      existing.transcript = cleanedTranscript;
      existing.durationSec = durSec;
      existing.durationLabel = durLabel;
      if (input.title) existing.title = input.title;
      if (input.speakerName) existing.speaker = input.speakerName;
      if (input.sourceLabel) existing.source = input.sourceLabel;
      existing.angles = angles;
      savedRecord = structuredClone(existing);
    } else {
      const created: VoiceRecordingSessionRecord = {
        id: input.voiceSessionId,
        workspaceId: input.workspaceId,
        mode: "browser_self",
        title: input.title ?? primaryTopic.slice(0, 44),
        speaker:
          input.speakerName ??
          (core.brain.displayName.split(" ")[0] ?? "Arjun"),
        source: input.sourceLabel ?? "Live interview",
        prompts: [...(VOICE_INTERVIEW_PROMPTS[0]?.questions ?? [])],
        durationSec: durSec,
        durationLabel: durLabel,
        status: "completed",
        callAttemptNum: 1,
        audioR2Key: null,
        transcript: cleanedTranscript,
        angles,
        linkedPostId: null,
        previewCancelUrl: null,
        createdAtIso: nowIso,
      };
      draft.recordings.unshift(created);
      savedRecord = structuredClone(created);
    }
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "voice_sessions",
    payload: {
      voiceSessionId: input.voiceSessionId,
      status: "completed",
      anglesCount: angles.length,
    },
  });

  return savedRecord!;
}

export async function completeDailyCallAndAutopostWorkflow(input: {
  workspaceId: string;
  sessionId?: string;
  transcriptText?: string;
  durationSec?: number;
  recipientEmail?: string;
  nowUtc?: Date;
  callOutcome?: DailyCallOutcome;
}): Promise<{
  post: WorkspacePostRecord;
  recording: VoiceRecordingSessionRecord;
  previewCancelUrl: string | null;
}> {
  const providers = getProviders();
  const env = getEnv();
  const nowUtc = input.nowUtc ?? new Date();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const sched = state.callSchedule;
  const sessionId = input.sessionId ?? randomUUID();

  const existingRec = state.recordings.find((r) => r.id === sessionId);
  let callStatus: DailyCallStatus = existingRec?.dailyCallStatus ?? "scheduled";

  if (callStatus === "scheduled") {
    callStatus = transitionDailyCallStatus({
      sessionId,
      workspaceId: input.workspaceId,
      currentStatus: callStatus,
      nextStatus: "dialing",
      attemptNum: 1,
      actor: "system:voice_agent",
    }).nextStatus;
  }
  if (callStatus === "dialing") {
    callStatus = transitionDailyCallStatus({
      sessionId,
      workspaceId: input.workspaceId,
      currentStatus: callStatus,
      nextStatus: "in_progress",
      attemptNum: 1,
      actor: "system:voice_agent",
    }).nextStatus;
  }
  if (callStatus === "in_progress") {
    callStatus = transitionDailyCallStatus({
      sessionId,
      workspaceId: input.workspaceId,
      currentStatus: callStatus,
      nextStatus: "completed",
      attemptNum: 1,
      actor: "system:voice_agent",
    }).nextStatus;
  }
  const toDrafting = transitionDailyCallStatus({
    sessionId,
    workspaceId: input.workspaceId,
    currentStatus: callStatus,
    nextStatus: "drafting",
    attemptNum: 1,
    actor: "system:voice_agent",
  });

  const activeStyle =
    core.styles.find((s) => s.id === core.activeStyleId) ?? core.styles[0];
  const durationSec = input.durationSec ?? 96;
  const rawStoredTranscript =
    input.transcriptText?.trim() ||
    "A prospect asked today why our onboarding feels so fast.\n\nThe honest answer: we deleted 6 pointless setup questions and let people talk for 2 minutes instead.\n\nMost friction in B2B software is not technical. It is asking users to fill forms they never wanted to type.";

  const localInfo = getLocalDateAndWeekdayInZone(nowUtc, core.timezone);
  const candidatePubIso = buildScheduledUtcIso(
    localInfo.dateIso,
    sched.localPublishTime,
    core.timezone
  );
  const minPreviewWindowMs =
    sched.publishMode === "email_preview_15m" ? 15 * 60_000 : 60_000;
  const scheduledForMs = Math.max(
    new Date(candidatePubIso).getTime(),
    nowUtc.getTime() + minPreviewWindowMs
  );
  const scheduledForIso = new Date(scheduledForMs).toISOString();
  const pub12 = format24hTo12hLabel(sched.localPublishTime);
  const pubHour = Number.parseInt(sched.localPublishTime.split(":")[0] ?? "9", 10);
  const scheduledStatusLabel =
    sched.publishMode === "email_preview_15m"
      ? `15m Preview Window · ${pub12}`
      : `Auto-Scheduled · ${pub12}`;

  const assembleCaptionForTopic = (params: {
    postType: "story" | "contrarian" | "howto" | "win" | "bts";
    topic: string;
    proof: string;
  }) =>
    assembleSixLayerCaption({
      gateway: providers.llmGateway,
      workspaceId: input.workspaceId,
      postType: params.postType,
      topic: params.topic,
      proof: params.proof,
      authorDisplayName: core.brain.displayName,
      authorBio: core.brain.bio,
      activeGoals: core.brain.activeGoals,
      voiceStyleName: activeStyle?.name ?? "My own voice",
      voiceHooks: activeStyle?.hooks ?? [],
      voiceRhythm: activeStyle?.rhythm ?? [],
      voiceExemplars: [core.brain.exemplar1, core.brain.exemplar2].filter(
        (ex) => Boolean(ex && ex.trim().length > 0)
      ),
      brandBlend: core.brand.companyBrandEnabled,
      brandName: core.brand.brandName,
      brandOneLiner: core.brand.categoryOneLiner,
      brandWebsiteUrl: core.brand.websiteUrl,
      brandFirstCommentCta: core.brand.firstCommentCtas,
      bannedPhrases: core.brain.bannedPhrases,
      performanceMemory: core.brain.performanceMemory,
    });

  // Step 1: Persist any captured customer problems into My Brain and draft "later" posts
  const customerProblems = input.callOutcome?.customerProblems ?? [];
  const savedForLaterAngles: VoiceAngleDraft[] = [];

  if (customerProblems.length > 0) {
    updateWorkspaceCoreState(input.workspaceId, (draft) => {
      for (const prob of customerProblems) {
        const cleanTitle = prob.problemSummary.trim().slice(0, 140);
        if (!cleanTitle) continue;
        const alreadyExists = draft.brain.stories.some(
          (s) => s.title.trim().toLowerCase() === cleanTitle.toLowerCase()
        );
        if (!alreadyExists) {
          draft.brain.stories.unshift({
            id: randomUUID(),
            category: "Call Story",
            title: cleanTitle,
            detail:
              prob.customerContext?.trim() ||
              "Captured on Daily AI Phone Call",
            lesson: "Customer pain point captured for LinkedIn content",
          });
        }
      }
    });

    for (const prob of customerProblems) {
      if (prob.postTiming === "today") continue;
      const probTopic = prob.problemSummary.trim().slice(0, 180);
      const probProof =
        prob.customerContext?.trim() ||
        "Customer problem captured on Daily AI Phone Call";
      const probAssembled = await assembleCaptionForTopic({
        postType: "story",
        topic: probTopic,
        proof: probProof,
      });
      const laterPostId = randomUUID();
      const laterPost: WorkspacePostRecord = {
        id: laterPostId,
        workspaceId: input.workspaceId,
        status: "planned",
        statusLabel: "Planned · Customer problem (saved for later)",
        sourceKind: "daily_call",
        postType: "story",
        topic: probTopic,
        proof: probProof,
        voiceStyleId: activeStyle?.id ?? "own",
        voiceName: activeStyle?.name ?? "My own voice",
        brandBlendUsed: core.brand.companyBrandEnabled,
        bodyText: probAssembled.draft.fullBodyText,
        firstCommentText: probAssembled.draft.suggestedFirstComment ?? "",
        autoFirstComment: Boolean(probAssembled.draft.suggestedFirstComment),
        scheduledForIso: null,
        visualFormat: "none",
        visualStatus: "none",
        visualSpec: null,
        visualConceptLabel: "Text-only post",
        customArtDirection: "",
        uploadedMediaDataUrl: null,
        finalAssetR2Key: null,
        qcScore: null,
        version: 1,
        createdAtIso: nowUtc.toISOString(),
        updatedAtIso: nowUtc.toISOString(),
      };
      prependWorkspacePost(input.workspaceId, laterPost);
      savedForLaterAngles.push({
        id: randomUUID(),
        label: "SAVED FOR LATER · CUSTOMER PROBLEM",
        postType: "story",
        hook: probAssembled.draft.hook,
        body: laterPost.bodyText,
        suggestedVisualFormat: "single",
      });
    }
  }

  // Step 2: Resolve today's post (customer problem for today, prepared post + additions, prepared post as-is, or transcript fallback)
  const preparedPostId =
    input.callOutcome?.preparedPostId ?? existingRec?.linkedPostId ?? null;
  const preparedPost = preparedPostId
    ? getOrCreateWorkspacePosts(input.workspaceId).find(
        (p) => p.id === preparedPostId
      )
    : undefined;
  const todayProblem = customerProblems.find((p) => p.postTiming === "today");
  const additionNotes = (input.callOutcome?.additionNotes ?? [])
    .map((n) => n.trim())
    .filter(Boolean);

  let finalPost: WorkspacePostRecord;
  let primaryHook = "";
  let bannerSummaryKind:
    | "today_problem"
    | "prepared_updated"
    | "prepared_kept"
    | "transcript_draft";

  if (todayProblem) {
    bannerSummaryKind = "today_problem";
    const problemTopic = todayProblem.problemSummary.trim().slice(0, 140);
    const problemProof =
      [todayProblem.customerContext?.trim(), ...additionNotes]
        .filter(Boolean)
        .join(" — ") ||
      "Captured from a real customer problem on today's call";
    const assembled = await assembleCaptionForTopic({
      postType: "story",
      topic: problemTopic,
      proof: problemProof,
    });
    primaryHook = assembled.draft.hook;

    const postId = randomUUID();
    const initialPost: WorkspacePostRecord = {
      id: postId,
      workspaceId: input.workspaceId,
      status: "scheduled",
      statusLabel: scheduledStatusLabel,
      sourceKind: "daily_call",
      postType: "story",
      topic: problemTopic,
      proof: problemProof,
      voiceStyleId: activeStyle?.id ?? "own",
      voiceName: activeStyle?.name ?? "My own voice",
      brandBlendUsed: core.brand.companyBrandEnabled,
      bodyText: assembled.draft.fullBodyText,
      firstCommentText: assembled.draft.suggestedFirstComment ?? "",
      autoFirstComment: Boolean(assembled.draft.suggestedFirstComment),
      scheduledForIso,
      calendarDateIso: localInfo.dateIso,
      calendarTimeLabel: pub12,
      calendarHour: pubHour,
      visualFormat: sched.autoVisual ? "single" : "none",
      visualStatus: sched.autoVisual ? "queued" : "none",
      visualSpec: null,
      visualConceptLabel: sched.autoVisual
        ? "Generating autonomous 4:5 plate…"
        : "Text-only post",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: null,
      qcScore: null,
      version: 1,
      createdAtIso: nowUtc.toISOString(),
      updatedAtIso: nowUtc.toISOString(),
    };
    prependWorkspacePost(input.workspaceId, initialPost);

    finalPost = initialPost;
    if (sched.autoVisual) {
      const withVisual = await runVisualGenerateWorkflow({
        workspaceId: input.workspaceId,
        postId,
        requestedFormat: "auto",
      });
      if (withVisual) {
        finalPost = withVisual;
      }
    }

    // Move previously prepared scheduled post for today to Planned so we don't double-publish today
    if (
      preparedPost &&
      preparedPost.status === "scheduled" &&
      preparedPost.calendarDateIso === localInfo.dateIso
    ) {
      updateWorkspacePostById(input.workspaceId, preparedPost.id, (draft) => {
        draft.status = "planned";
        draft.statusLabel =
          "Planned · Bumped to later for today's customer problem";
        draft.scheduledForIso = null;
        draft.calendarDateIso = null;
        draft.version += 1;
      });
    }
  } else if (preparedPost && additionNotes.length > 0) {
    bannerSummaryKind = "prepared_updated";
    const additionSummary = additionNotes.join(" ");
    const assembled = await assembleCaptionForTopic({
      postType: preparedPost.postType,
      topic: preparedPost.topic,
      proof: additionSummary,
    });
    primaryHook = assembled.draft.hook;

    const updated = updateWorkspacePostById(
      input.workspaceId,
      preparedPost.id,
      (draft) => {
        draft.status = "scheduled";
        draft.statusLabel = scheduledStatusLabel;
        draft.proof = additionSummary.slice(0, 220);
        draft.bodyText = assembled.draft.fullBodyText;
        draft.firstCommentText = assembled.draft.suggestedFirstComment ?? "";
        draft.autoFirstComment = Boolean(assembled.draft.suggestedFirstComment);
        draft.scheduledForIso = scheduledForIso;
        draft.calendarDateIso = localInfo.dateIso;
        draft.calendarTimeLabel = pub12;
        draft.calendarHour = pubHour;
        draft.visualFormat = sched.autoVisual
          ? preparedPost.visualFormat === "none"
            ? "single"
            : preparedPost.visualFormat
          : preparedPost.visualFormat;
        draft.visualStatus = sched.autoVisual
          ? "queued"
          : preparedPost.visualStatus;
        draft.version += 1;
      }
    );

    finalPost = updated ?? preparedPost;
    if (sched.autoVisual) {
      const withVisual = await runVisualGenerateWorkflow({
        workspaceId: input.workspaceId,
        postId: finalPost.id,
        requestedFormat: "auto",
      });
      if (withVisual) {
        finalPost = withVisual;
      }
    }
  } else if (preparedPost) {
    bannerSummaryKind = "prepared_kept";
    primaryHook =
      preparedPost.bodyText.split(/\n\s*\n/)[0]?.slice(0, 180) ??
      preparedPost.topic;

    const updated = updateWorkspacePostById(
      input.workspaceId,
      preparedPost.id,
      (draft) => {
        draft.status = "scheduled";
        draft.statusLabel = scheduledStatusLabel;
        draft.scheduledForIso = scheduledForIso;
        draft.calendarDateIso = localInfo.dateIso;
        draft.calendarTimeLabel = pub12;
        draft.calendarHour = pubHour;
        if (sched.autoVisual && draft.visualFormat === "none") {
          draft.visualFormat = "single";
          draft.visualStatus = "queued";
          draft.visualConceptLabel = "Generating autonomous 4:5 plate…";
        }
        draft.version += 1;
      }
    );

    finalPost = updated ?? preparedPost;
    if (
      sched.autoVisual &&
      (preparedPost.visualFormat === "none" ||
        preparedPost.visualStatus === "none")
    ) {
      const withVisual = await runVisualGenerateWorkflow({
        workspaceId: input.workspaceId,
        postId: finalPost.id,
        requestedFormat: "auto",
      });
      if (withVisual) {
        finalPost = withVisual;
      }
    }
  } else {
    bannerSummaryKind = "transcript_draft";
    const candidateTranscript =
      input.callOutcome?.userTranscriptText?.trim() ||
      input.transcriptText?.trim() ||
      "";
    const useGroundedFallback =
      Boolean(input.callOutcome) &&
      (!candidateTranscript ||
        looksLikeOnlyClarifyingQuestions(candidateTranscript));

    let derivedTopic: string;
    let derivedProof: string;

    if (useGroundedFallback) {
      const fallbackIdea =
        core.suggestedIdeas?.items[0] ??
        buildGroundedFallbackIdeas({
          core,
          voiceName: activeStyle?.name ?? "My own voice",
          brandBlend: core.brand.companyBrandEnabled,
        })[0];
      derivedTopic =
        fallbackIdea?.topic ??
        "Why deleting 6 setup questions made onboarding feel 3x faster";
      derivedProof =
        fallbackIdea?.proof ||
        core.brand.categoryOneLiner ||
        "Captured via Daily AI Phone Call";
    } else {
      const hasCustomTranscript = Boolean(candidateTranscript);
      const effectiveRaw =
        candidateTranscript || rawStoredTranscript;
      const cleanedForSummary = effectiveRaw
        .replace(/\b(um+|uh+|erm+|you know,)\b/gi, "")
        .replace(/[ \t]{2,}/g, " ")
        .trim();
      const sentences = cleanedForSummary
        .split(/\n+|\.\s+/)
        .map((s) => s.trim().replace(/\.$/, ""))
        .filter((s) => s.length > 4);

      derivedTopic = hasCustomTranscript
        ? (sentences[0]?.slice(0, 96) ?? "2-minute founder phone interview")
        : "Why deleting 6 setup questions made onboarding feel 3x faster";
      derivedProof = hasCustomTranscript
        ? (sentences[1] ??
          sentences[sentences.length - 1] ??
          "Captured via 2-min Daily AI Phone Call")
        : (effectiveRaw.split("\n")[0] ??
          "Replaced forms with a 2-minute spoken capture");
    }

    const assembled = await assembleCaptionForTopic({
      postType: "story",
      topic: derivedTopic,
      proof: derivedProof,
    });
    primaryHook = assembled.draft.hook;

    const postId = randomUUID();
    const initialPost: WorkspacePostRecord = {
      id: postId,
      workspaceId: input.workspaceId,
      status: "scheduled",
      statusLabel: scheduledStatusLabel,
      sourceKind: "daily_call",
      postType: "story",
      topic: derivedTopic,
      proof: "Captured via 2-min Daily AI Phone Call",
      voiceStyleId: activeStyle?.id ?? "own",
      voiceName: activeStyle?.name ?? "My own voice",
      brandBlendUsed: core.brand.companyBrandEnabled,
      bodyText: assembled.draft.fullBodyText,
      firstCommentText: assembled.draft.suggestedFirstComment ?? "",
      autoFirstComment: Boolean(assembled.draft.suggestedFirstComment),
      scheduledForIso,
      calendarDateIso: localInfo.dateIso,
      calendarTimeLabel: pub12,
      calendarHour: pubHour,
      visualFormat: sched.autoVisual ? "single" : "none",
      visualStatus: sched.autoVisual ? "queued" : "none",
      visualSpec: null,
      visualConceptLabel: sched.autoVisual
        ? "Generating autonomous 4:5 plate…"
        : "Text-only post",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: null,
      qcScore: null,
      version: 1,
      createdAtIso: nowUtc.toISOString(),
      updatedAtIso: nowUtc.toISOString(),
    };

    prependWorkspacePost(input.workspaceId, initialPost);

    finalPost = initialPost;
    if (sched.autoVisual) {
      const withVisual = await runVisualGenerateWorkflow({
        workspaceId: input.workspaceId,
        postId,
        requestedFormat: "auto",
      });
      if (withVisual) {
        finalPost = withVisual;
      }
    }
  }

  const postId = finalPost.id;
  const minted = registerPublicMagicLink({
    workspaceId: input.workspaceId,
    kind: "call_preview_cancel",
    targetId: postId,
    recipientName: core.brain.displayName,
    senderName: "BrandToPost AI Assistant",
    ttlHours: 24,
  });
  const baseAppUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const previewCancelUrl = `${baseAppUrl}/p/${minted.rawToken}`;

  let finalCallStatus: DailyCallStatus;
  if (sched.publishMode === "email_preview_15m") {
    finalCallStatus = transitionDailyCallStatus({
      sessionId,
      workspaceId: input.workspaceId,
      currentStatus: toDrafting.nextStatus,
      nextStatus: "awaiting_preview",
      attemptNum: 1,
      actor: "system:voice_agent",
    }).nextStatus;
  } else {
    finalCallStatus = transitionDailyCallStatus({
      sessionId,
      workspaceId: input.workspaceId,
      currentStatus: toDrafting.nextStatus,
      nextStatus: "scheduled_publish",
      attemptNum: 1,
      actor: "system:voice_agent",
    }).nextStatus;
  }

  const shouldSendLinkEmail =
    sched.publishMode === "email_preview_15m" ||
    Boolean(input.callOutcome?.sendPostLinkAfterCall);
  const targetEmail =
    input.recipientEmail ||
    getWorkspaceOwnerEmail(input.workspaceId) ||
    (providers.mode === "fake" ? "arjun@brandtopost.com" : null);

  let emailedPostLink = false;
  if (shouldSendLinkEmail && targetEmail) {
    const workspacePostsUrl = `${baseAppUrl}/posts`;
    const renderedEmail = renderCallPreviewEmail({
      publishMode: sched.publishMode,
      publishTimeLabel: pub12,
      authorName: core.brain.displayName,
      postBody: finalPost.bodyText,
      previewCancelUrl,
      workspacePostsUrl,
      postTypeLabel: finalPost.postType,
      appUrl: baseAppUrl,
    });

    try {
      await providers.email.sendTransactionalEmail(
        {
          to: targetEmail,
          subject: renderedEmail.subject,
          htmlBody: renderedEmail.htmlBody,
          textBody: renderedEmail.textBody,
          tags: [
            {
              name: "category",
              value:
                sched.publishMode === "email_preview_15m"
                  ? "call_preview_15m"
                  : "call_post_link",
            },
          ],
        },
        `email:call_preview:${postId}`
      );
      emailedPostLink = true;
    } catch (err) {
      logger.warn(
        { err, workspaceId: input.workspaceId, postId },
        "Failed to send post-call preview link email"
      );
    }
  }

  const publishIdempotencyKey = `publish:${postId}:v${finalPost.version}`;
  await providers.jobQueue.enqueue(
    TASK_IDS.publishSchedulePost,
    {
      workspaceId: input.workspaceId,
      correlationId: getCorrelationId(),
      id: postId,
      expectedVersion: finalPost.version,
      idempotencyKey: publishIdempotencyKey,
    },
    {
      idempotencyKey: publishIdempotencyKey,
      delayUntil: new Date(scheduledForIso),
    }
  );

  recomputeWorkspaceScheduledCount(input.workspaceId);

  const cleanFinalTopic =
    stripVoiceCallTitlePrefix(finalPost.topic) || finalPost.topic.trim();
  const derivedTitle = `Daily AI Call · ${cleanFinalTopic.slice(0, 44)}`;
  const recordingRecord: VoiceRecordingSessionRecord = {
    id: sessionId,
    workspaceId: input.workspaceId,
    mode: "daily_phone_call",
    title: derivedTitle,
    speaker: `${core.brain.displayName.split(" ")[0] ?? "Founder"} (Phone)`,
    source: `AI Phone Call · Auto-post ${pub12}`,
    prompts: [...(VOICE_INTERVIEW_PROMPTS[0]?.questions ?? [])],
    durationSec,
    durationLabel: formatDurationLabel(durationSec),
    status: "completed",
    dailyCallStatus: finalCallStatus,
    callAttemptNum: existingRec?.callAttemptNum ?? 1,
    audioR2Key: null,
    transcript: rawStoredTranscript,
    angles: [
      {
        id: randomUUID(),
        label: "AUTO-SCHEDULED POST",
        postType: finalPost.postType,
        hook: primaryHook || finalPost.topic,
        body: finalPost.bodyText,
        suggestedVisualFormat:
          finalPost.visualFormat === "custom_upload"
            ? "single"
            : finalPost.visualFormat,
      },
      ...savedForLaterAngles,
    ],
    linkedPostId: postId,
    previewCancelUrl,
    createdAtIso: nowUtc.toISOString(),
  };

  recordUsageLedgerEntry({
    workspaceId: input.workspaceId,
    metric: "call_seconds",
    quantity: durationSec,
    idempotencyKey: `call_seconds:${input.workspaceId}:${sessionId}`,
    nowUtc,
  });

  const laterProblemCount = customerProblems.filter(
    (p) => p.postTiming !== "today"
  ).length;
  const laterSuffix =
    laterProblemCount > 0
      ? ` Saved ${laterProblemCount} customer problem ${laterProblemCount === 1 ? "post" : "posts"} for later.`
      : "";
  const linkSuffix = emailedPostLink
    ? " Sent post link by email."
    : "";

  const baseBanner =
    bannerSummaryKind === "today_problem"
      ? `Done — drafted today's post from your customer problem for ${pub12}.`
      : bannerSummaryKind === "prepared_updated"
        ? `Done — updated today's prepared post with your notes for ${pub12}.`
        : bannerSummaryKind === "prepared_kept"
          ? `Done — kept today's prepared post scheduled for ${pub12}.`
          : sched.publishMode === "email_preview_15m"
            ? `Done — post drafted & 15m preview email sent (publishes ${pub12} unless cancelled).`
            : `Done — call transcribed and post auto-scheduled to LinkedIn for ${pub12} (added to Posts & Calendar).`;

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.callMinutesUsedThisMonth += Math.max(
      1,
      Math.ceil(durationSec / 60)
    );
    draft.callSchedule.lastCallBanner = `${baseBanner}${laterSuffix}${linkSuffix}`;
    const idx = draft.recordings.findIndex((r) => r.id === sessionId);
    if (idx >= 0) {
      draft.recordings[idx] = recordingRecord;
    } else {
      draft.recordings.unshift(recordingRecord);
    }
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "voice_sessions",
    payload: { voiceSessionId: sessionId, postId, status: "completed" },
  });
  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "posts",
    payload: { postId, status: "scheduled" },
  });

  return {
    post: finalPost,
    recording: recordingRecord,
    previewCancelUrl,
  };
}

export async function createWebVoiceSessionWorkflow(input: {
  workspaceId: string;
  promptId: string;
}): Promise<{
  sessionId: string;
  roomName: string;
  participantToken: string;
  wsUrl: string;
  questions: [string, string, string];
}> {
  const prompt =
    VOICE_INTERVIEW_PROMPTS.find((p) => p.id === input.promptId) ??
    VOICE_INTERVIEW_PROMPTS[0]!;
  const sessionId = randomUUID();
  const founderName =
    getExistingWorkspaceCoreState(input.workspaceId)?.brain.displayName ??
    "Founder";
  const providers = getProviders();
  const interviewStyle: "guided_3q" | "freestyle" =
    prompt.id === "free" ? "freestyle" : "guided_3q";
  const token = await providers.voiceAgent.createWebCallToken({
    workspaceId: input.workspaceId,
    sessionKind: "studio",
    contextSummary: prompt.title,
    founderName,
    questions: [...prompt.questions],
    sessionId,
    promptId: prompt.id,
    interviewStyle,
  });

  return {
    sessionId,
    roomName: token.roomName,
    participantToken: token.participantToken,
    wsUrl: token.wsUrl,
    questions: prompt.questions,
  };
}

export async function acceptVoiceAngleToPostsWorkflow(input: {
  workspaceId: string;
  recordingId: string;
  angleId: string;
  generateVisual?: boolean;
}): Promise<{ post: WorkspacePostRecord } | null> {
  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const rec = state.recordings.find((r) => r.id === input.recordingId);
  const angle = rec?.angles.find((a) => a.id === input.angleId) ?? rec?.angles[0];
  if (!rec || !angle) return null;

  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });
  const activeStyle =
    core.styles.find((s) => s.id === core.activeStyleId) ?? core.styles[0];
  const inspected = inspectAndCleanCaption(angle.body, {
    extraBannedPhrases: core.brain.bannedPhrases,
  });

  const postId = randomUUID();
  const nowIso = new Date().toISOString();
  const wantVisual = input.generateVisual ?? true;

  const cleanRecTopic = stripVoiceCallTitlePrefix(rec.title) || rec.title;
  const created: WorkspacePostRecord = {
    id: postId,
    workspaceId: input.workspaceId,
    status: "draft",
    statusLabel: `Draft · From ${rec.source}`,
    sourceKind: rec.mode === "exec_magic_link" ? "exec_link" : "voice_self",
    postType: angle.postType,
    topic: cleanRecTopic,
    proof: angle.hook,
    voiceStyleId: activeStyle?.id ?? "own",
    voiceName: activeStyle?.name ?? "My own voice",
    brandBlendUsed: core.brand.companyBrandEnabled,
    bodyText: inspected.cleanedBody,
    firstCommentText: inspected.suggestedFirstComment ?? "",
    autoFirstComment: Boolean(inspected.suggestedFirstComment),
    scheduledForIso: null,
    visualFormat: wantVisual ? angle.suggestedVisualFormat : "none",
    visualStatus: wantVisual ? "queued" : "none",
    visualSpec: null,
    visualConceptLabel: wantVisual
      ? "Generating autonomous 4:5 visual…"
      : "Text-only post",
    customArtDirection: "",
    uploadedMediaDataUrl: null,
    finalAssetR2Key: null,
    qcScore: null,
    version: 1,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  prependWorkspacePost(input.workspaceId, created);

  // Also prefill composer reference so /posts feels cohesive
  updateWorkspaceCoreState(input.workspaceId, (draft) => {
    draft.draftPrefill = {
      source: "voice",
      postType: angle.postType,
      topic: cleanRecTopic,
      proof: angle.hook,
      requestedVisualFormat: angle.suggestedVisualFormat,
    };
  });

  let finalPost = created;
  if (wantVisual) {
    const withVisual = await runVisualGenerateWorkflow({
      workspaceId: input.workspaceId,
      postId,
      requestedFormat: angle.suggestedVisualFormat,
    });
    if (withVisual) {
      finalPost = withVisual;
    }
  }

  return { post: finalPost };
}

export function mintExecVoiceLinkWorkflow(input: {
  workspaceId: string;
  recipientName: string;
  questionsText: string;
}): {
  url: string;
  rawToken: string;
  voiceSessionId: string;
} {
  const env = getEnv();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });
  const prompts = input.questionsText
    .split(/\n+/)
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, 4);

  const voiceSessionId = randomUUID();
  const nowIso = new Date().toISOString();

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.recordings.unshift({
      id: voiceSessionId,
      workspaceId: input.workspaceId,
      mode: "exec_magic_link",
      title: `${input.recipientName} · Awaiting reply`,
      speaker: input.recipientName,
      source: "No-login phone link",
      prompts:
        prompts.length > 0
          ? prompts
          : ["1. Share one quick lesson or win from this week."],
      durationSec: 0,
      durationLabel: "Pending",
      status: "pending",
      callAttemptNum: 1,
      audioR2Key: null,
      transcript: "",
      angles: [],
      linkedPostId: null,
      previewCancelUrl: null,
      createdAtIso: nowIso,
    });
  });

  const minted = registerPublicMagicLink({
    workspaceId: input.workspaceId,
    kind: "exec_voice",
    targetId: voiceSessionId,
    recipientName: input.recipientName,
    senderName: core.brain.displayName.split(" ")[0] ?? "Arjun",
    prompts:
      prompts.length > 0
        ? prompts
        : ["1. Share one quick lesson or win from this week."],
    ttlHours: 168,
  });

  const url = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/v/${minted.rawToken}`;
  return {
    url,
    rawToken: minted.rawToken,
    voiceSessionId,
  };
}

export async function createPublicVoiceUploadUrlWorkflow(input: {
  rawToken: string;
  mimeType: string;
}): Promise<{
  ok: boolean;
  error?: string;
  uploadUrl?: string;
  audioR2Key?: string;
  voiceSessionId?: string;
}> {
  const link = findPublicMagicLinkByRawToken(input.rawToken);
  if (!link || link.kind !== "exec_voice") {
    return { ok: false, error: "Invalid or unknown recording link." };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { ok: false, error: "This recording link has expired." };
  }
  if (link.usedAtIso) {
    return {
      ok: false,
      error: "This recording link has already been submitted.",
    };
  }

  const mimeLower = input.mimeType.toLowerCase();
  const ext =
    mimeLower.includes("mp4") || mimeLower.includes("m4a")
      ? "m4a"
      : mimeLower.includes("ogg")
        ? "ogg"
        : mimeLower.includes("wav")
          ? "wav"
          : mimeLower.includes("mpeg")
            ? "mp3"
            : "webm";
  const key = R2_KEYS.voiceRawAudio(link.workspaceId, link.targetId, ext);
  const presigned = await getProviders().storage.createPresignedUploadUrl({
    key,
    contentType: input.mimeType,
    expiresInSec: 900,
  });

  return {
    ok: true,
    uploadUrl: presigned.uploadUrl,
    audioR2Key: presigned.key,
    voiceSessionId: link.targetId,
  };
}

export async function runTranscribeExecLinkWorkflow(input: {
  workspaceId: string;
  voiceSessionId: string;
  audioR2Key: string;
  durationSecHint?: number;
  spokenTranscriptHint?: string;
}): Promise<VoiceRecordingSessionRecord> {
  const providers = getProviders();
  const signedDownload = await providers.storage.createPresignedDownloadUrl({
    key: input.audioR2Key,
    expiresInSec: 3600,
  });

  const hint = input.spokenTranscriptHint?.trim() ?? "";
  let spokenText = "";
  let transcribedDurationSec: number | undefined;

  try {
    const dg = await providers.transcriber.transcribeAudioUrl(
      signedDownload.downloadUrl
    );
    spokenText = dg.text.replace(/\s*\[source:[^\]]+\]\s*$/, "").trim();
    transcribedDurationSec = dg.durationSec;
  } catch (err) {
    if (hint.length < 10) {
      throw err;
    }
    logger.warn(
      { workspaceId: input.workspaceId, voiceSessionId: input.voiceSessionId, err },
      "Audio transcription failed; falling back to typed summary note"
    );
  }

  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const existing = state.recordings.find((r) => r.id === input.voiceSessionId);
  const speaker = existing?.speaker ?? "Executive";

  let cleanTranscript = "";
  if (spokenText && hint) {
    cleanTranscript = spokenText.toLowerCase().includes(hint.toLowerCase())
      ? spokenText
      : `${spokenText}\n\nAdditional notes: ${hint}`;
  } else if (spokenText) {
    cleanTranscript = spokenText;
  } else if (hint.length >= 10) {
    cleanTranscript = hint;
  }

  if (!cleanTranscript) {
    throw new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "EMPTY_VOICE_TRANSCRIPT",
      message: "Recording contained no audible speech",
      retryable: false,
    });
  }

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const rec = draft.recordings.find((r) => r.id === input.voiceSessionId);
    if (rec) {
      rec.audioR2Key = input.audioR2Key;
    }
  });

  return runVoiceFanOutPostsWorkflow({
    workspaceId: input.workspaceId,
    voiceSessionId: input.voiceSessionId,
    transcriptText: cleanTranscript,
    title: `${speaker} · Phone reply`,
    speakerName: speaker,
    sourceLabel: "No-login phone link",
    durationSec: input.durationSecHint ?? transcribedDurationSec ?? 60,
  });
}

export async function completePublicVoiceUploadWorkflow(input: {
  rawToken: string;
  audioR2Key: string;
  durationSec: number;
  spokenTranscriptHint?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  voiceSessionId?: string;
}> {
  const link = findPublicMagicLinkByRawToken(input.rawToken);
  if (!link || link.kind !== "exec_voice") {
    return { ok: false, error: "Invalid recording token." };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { ok: false, error: "Recording link has expired." };
  }
  if (link.usedAtIso) {
    return { ok: false, error: "Recording has already been submitted." };
  }

  updateVoiceAndTeamState(link.workspaceId, (draft) => {
    const rec = draft.recordings.find((r) => r.id === link.targetId);
    if (rec) {
      rec.audioR2Key = input.audioR2Key;
      rec.status = "in_progress";
      rec.durationSec = input.durationSec;
      rec.durationLabel = formatDurationLabel(input.durationSec);
    }
  });

  const providers = getProviders();
  const idempotencyKey = `transcribe:${link.workspaceId}:${link.targetId}`;
  try {
    await providers.jobQueue.enqueue(
      TASK_IDS.voiceTranscribeExecLink,
      {
        workspaceId: link.workspaceId,
        correlationId: getCorrelationId(),
        voiceSessionId: link.targetId,
        audioR2Key: input.audioR2Key,
        durationSecHint: input.durationSec,
        spokenTranscriptHint: input.spokenTranscriptHint,
      },
      { idempotencyKey }
    );

    // In fake mode without an active microtask runner, run inline so /v/[token] immediately populates /voice!
    if (providers.mode === "fake") {
      await runTranscribeExecLinkWorkflow({
        workspaceId: link.workspaceId,
        voiceSessionId: link.targetId,
        audioR2Key: input.audioR2Key,
        durationSecHint: input.durationSec,
        spokenTranscriptHint: input.spokenTranscriptHint,
      });
    }
  } catch (err) {
    updateVoiceAndTeamState(link.workspaceId, (draft) => {
      const rec = draft.recordings.find((r) => r.id === link.targetId);
      if (rec) {
        rec.status = "pending";
      }
    });
    throw err;
  }

  markPublicMagicLinkUsed(input.rawToken);

  return {
    ok: true,
    voiceSessionId: link.targetId,
  };
}

export function getPublicExecVoicePromptView(rawToken: string): {
  valid: boolean;
  expired?: boolean;
  alreadyUsed?: boolean;
  recipientName?: string;
  senderName?: string;
  prompts?: string[];
} {
  const link = findPublicMagicLinkByRawToken(rawToken);
  if (!link || link.kind !== "exec_voice") {
    return { valid: false };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { valid: false, expired: true };
  }
  return {
    valid: true,
    alreadyUsed: Boolean(link.usedAtIso),
    recipientName: link.recipientName,
    senderName: link.senderName,
    prompts: link.prompts,
  };
}

export function getPublicCallPreviewByToken(rawToken: string): {
  valid: boolean;
  expired?: boolean;
  recipientName?: string;
  post?: WorkspacePostRecord;
} {
  const link = findPublicMagicLinkByRawToken(rawToken);
  if (!link || link.kind !== "call_preview_cancel") {
    return { valid: false };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { valid: false, expired: true };
  }
  const posts = getOrCreateWorkspacePosts(link.workspaceId);
  const post =
    posts.find((p) => p.id === link.targetId) ??
    findWorkspacePostAcrossStore((p) => p.id === link.targetId);
  if (!post) {
    return { valid: false };
  }
  return {
    valid: true,
    recipientName: link.recipientName,
    post,
  };
}

export function actOnPublicCallPreviewByToken(
  rawToken: string,
  actionInput: PublicCallPreviewAction
): {
  ok: boolean;
  error?: string;
  post?: WorkspacePostRecord;
} {
  const link = findPublicMagicLinkByRawToken(rawToken);
  if (!link || link.kind !== "call_preview_cancel") {
    return { ok: false, error: "Invalid preview link." };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { ok: false, error: "This 15-minute preview window has expired." };
  }

  const posts = getOrCreateWorkspacePosts(link.workspaceId);
  const existing = posts.find((p) => p.id === link.targetId);
  if (!existing) {
    return { ok: false, error: "Post not found." };
  }
  if (existing.status === "published") {
    return {
      ok: false,
      error: "This post has already published to LinkedIn.",
      post: existing,
    };
  }

  if (actionInput.action === "cancel") {
    if (existing.status === "scheduled") {
      const toDraft = transitionPostStatus({
        postId: existing.id,
        workspaceId: link.workspaceId,
        currentStatus: existing.status,
        nextStatus: "draft",
        currentVersion: existing.version,
        expectedVersion: existing.version,
        actor: "public:call_preview_cancel",
      });

      const cancelledPost = updateWorkspacePostById(
        link.workspaceId,
        existing.id,
        (draft) => {
          draft.status = toDraft.nextStatus;
          draft.statusLabel = "Draft · Auto-publish cancelled via preview link";
          draft.scheduledForIso = null;
          draft.calendarDateIso = null;
          draft.version = toDraft.nextVersion;
        }
      );

      updateVoiceAndTeamState(link.workspaceId, (vDraft) => {
        const rec = vDraft.recordings.find((r) => r.linkedPostId === existing.id);
        if (rec && rec.dailyCallStatus === "awaiting_preview") {
          rec.dailyCallStatus = transitionDailyCallStatus({
            sessionId: rec.id,
            workspaceId: link.workspaceId,
            currentStatus: "awaiting_preview",
            nextStatus: "cancelled_by_user",
            attemptNum: rec.callAttemptNum,
            actor: "public:call_preview_cancel",
          }).nextStatus;
        }
      });

      markPublicMagicLinkUsed(rawToken);
      recomputeWorkspaceScheduledCount(link.workspaceId);
      broadcastWorkspaceRealtimeEvent({
        workspaceId: link.workspaceId,
        table: "posts",
        payload: { postId: existing.id, status: "draft" },
      });

      return { ok: true, post: cancelledPost ?? existing };
    }
    return { ok: true, post: existing };
  }

  // Update caption while keeping scheduled time intact
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: link.workspaceId,
    ownerUserId: link.workspaceId,
    fullName: "Arjun Mehta",
  });
  const cleaned = autoCleanCaptionText(
    actionInput.bodyText ?? existing.bodyText,
    core.brain.bannedPhrases
  );
  const updatedPost = updateWorkspacePostById(
    link.workspaceId,
    existing.id,
    (draft) => {
      draft.bodyText = cleaned.cleanedText;
    }
  );
  return { ok: true, post: updatedPost ?? existing };
}

export async function reconcileLiveKitWebhookEvent(
  payload: LiveKitWebhookPayload
): Promise<{
  deduplicated: boolean;
  handledEvent: LiveKitWebhookPayload["event"];
}> {
  if (hasProcessedWebhookEvent("livekit", payload.eventId)) {
    return { deduplicated: true, handledEvent: payload.event };
  }
  markWebhookEventProcessed("livekit", payload.eventId);

  switch (payload.event) {
    case "call.spoken_opt_out":
      handleSpokenOptOutWorkflow({
        workspaceId: payload.workspaceId,
        sessionId: payload.sessionId,
        phoneE164: payload.phoneE164,
      });
      break;
    case "call.no_answer":
      if (payload.sessionId) {
        await handleDailyCallNoAnswerWorkflow({
          workspaceId: payload.workspaceId,
          sessionId: payload.sessionId,
        });
      }
      break;
    case "call.completed":
      await completeDailyCallAndAutopostWorkflow({
        workspaceId: payload.workspaceId,
        sessionId: payload.sessionId,
        transcriptText: payload.transcriptText,
        durationSec: payload.durationSec,
        callOutcome: payload.callOutcome,
      });
      break;
    case "room.transcript_ready":
      if (payload.transcriptText && payload.transcriptText.trim().length > 5) {
        await runVoiceFanOutPostsWorkflow({
          workspaceId: payload.workspaceId,
          voiceSessionId: payload.sessionId ?? randomUUID(),
          transcriptText: payload.transcriptText,
          durationSec: payload.durationSec,
        });
      }
      break;
    case "verification.confirmed":
      if (payload.verificationCode) {
        confirmPhoneVerificationCodeWorkflow({
          workspaceId: payload.workspaceId,
          code: payload.verificationCode,
          tcpaConsented: true,
        });
      }
      break;
    case "call.failed":
      if (payload.sessionId) {
        updateVoiceAndTeamState(payload.workspaceId, (draft) => {
          const rec = draft.recordings.find((r) => r.id === payload.sessionId);
          if (rec) {
            rec.status = "failed";
            rec.dailyCallStatus = "failed";
          }
        });
      }
      break;
  }

  return { deduplicated: false, handledEvent: payload.event };
}

export async function runAudioRetentionPurgeCronWorkflow(input?: {
  nowUtc?: Date;
  retentionDays?: number;
}): Promise<{ purgedCount: number }> {
  const nowUtc = input?.nowUtc ?? new Date();
  const retentionMs = (input?.retentionDays ?? 30) * 86_400_000;
  const cutoffMs = nowUtc.getTime() - retentionMs;
  const providers = getProviders();
  let purgedCount = 0;

  for (const wsState of listAllVoiceAndTeamStatesAcrossStore()) {
    for (const rec of wsState.recordings) {
      if (
        rec.audioR2Key &&
        new Date(rec.createdAtIso).getTime() <= cutoffMs
      ) {
        await providers.storage.deleteObject(rec.audioR2Key);
        rec.audioR2Key = null;
        purgedCount += 1;
      }
    }
  }

  return { purgedCount };
}
