import { randomInt, randomUUID } from "node:crypto";
import { assembleSixLayerCaption } from "@brandtopost/ai";
import { getEnv, PLAN_QUOTAS, R2_KEYS } from "@brandtopost/config";
import {
  getUsPhoneValidationError,
  TASK_IDS,
  type DailyCallPublishMode,
  type LiveKitWebhookPayload,
  type PublicCallPreviewAction,
  type VisualFormat,
} from "@brandtopost/contracts";
import {
  findPublicMagicLinkByRawToken,
  findWorkspacePostAcrossStore,
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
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
} from "@brandtopost/providers";
import { evaluateCallMinutesQuotaForWorkspace } from "../billing/workflows";
import { evaluateUsCallDispatchPolicy } from "../policies/call-policy";
import { runVisualGenerateWorkflow } from "../posts/workflows";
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

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.callAttemptsToday += 1;
    const target = draft.recordings.find((r) => r.id === input.callAttemptId);
    if (target) {
      target.status = "in_progress";
      target.dailyCallStatus = transitioned.nextStatus;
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
      contextSummary: `2-minute founder LinkedIn interview for ${core.brain.displayName}`,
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
      linkedPostId: null,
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
        contextSummary: `2-minute founder LinkedIn test interview for ${core.brain.displayName}`,
      },
      `test-call:${input.workspaceId}:${sessionId}`
    );

    updateVoiceAndTeamState(input.workspaceId, (draft) => {
      draft.callSchedule.callAttemptsToday += 1;
      draft.callSchedule.lastCallBanner = `Connected to ${formattedPhone} via LiveKit SIP (call ${res.livekitCallId.slice(0, 14)}) — speak with your AI Ghostwriter to draft today's post.`;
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
        brandBlend: core.brand.companyBrandEnabled,
        brandName: core.brand.brandName,
        brandOneLiner: core.brand.categoryOneLiner,
        brandWebsiteUrl: core.brand.websiteUrl,
        brandFirstCommentCta: core.brand.firstCommentCtas,
        bannedPhrases: core.brain.bannedPhrases,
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

  const hasCustomTranscript = Boolean(input.transcriptText?.trim());
  const rawTranscript =
    input.transcriptText?.trim() ||
    "A prospect asked today why our onboarding feels so fast.\n\nThe honest answer: we deleted 6 pointless setup questions and let people talk for 2 minutes instead.\n\nMost friction in B2B software is not technical. It is asking users to fill forms they never wanted to type.";
  const durationSec = input.durationSec ?? 96;

  const cleanedForSummary = rawTranscript
    .replace(/\b(um+|uh+|erm+|you know,)\b/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  const sentences = cleanedForSummary
    .split(/\n+|\.\s+/)
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter((s) => s.length > 4);

  const derivedTopic = hasCustomTranscript
    ? (sentences[0]?.slice(0, 96) ?? "2-minute founder phone interview")
    : "Why deleting 6 setup questions made onboarding feel 3x faster";
  const derivedProof = hasCustomTranscript
    ? (sentences[1] ??
      sentences[sentences.length - 1] ??
      "Captured via 2-min Daily AI Phone Call")
    : (rawTranscript.split("\n")[0] ??
      "Replaced forms with a 2-minute spoken capture");
  const derivedTitle = hasCustomTranscript
    ? `Daily AI Call · ${derivedTopic.slice(0, 44)}`
    : "Daily AI Call · Onboarding friction";

  const activeStyle =
    core.styles.find((s) => s.id === core.activeStyleId) ?? core.styles[0];
  const assembled = await assembleSixLayerCaption({
    gateway: providers.llmGateway,
    workspaceId: input.workspaceId,
    postType: "story",
    topic: derivedTopic,
    proof: derivedProof,
    authorDisplayName: core.brain.displayName,
    authorBio: core.brain.bio,
    activeGoals: core.brain.activeGoals,
    voiceStyleName: activeStyle?.name ?? "My own voice",
    voiceHooks: activeStyle?.hooks ?? [],
    voiceRhythm: activeStyle?.rhythm ?? [],
    brandBlend: core.brand.companyBrandEnabled,
    brandName: core.brand.brandName,
    brandOneLiner: core.brand.categoryOneLiner,
    brandWebsiteUrl: core.brand.websiteUrl,
    brandFirstCommentCta: core.brand.firstCommentCtas,
    bannedPhrases: core.brain.bannedPhrases,
  });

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

  const postId = randomUUID();
  const initialPost: WorkspacePostRecord = {
    id: postId,
    workspaceId: input.workspaceId,
    status: "scheduled",
    statusLabel:
      sched.publishMode === "email_preview_15m"
        ? `15m Preview Window · ${pub12}`
        : `Auto-Scheduled · ${pub12}`,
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

  let finalPost = initialPost;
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

  let previewCancelUrl: string | null = null;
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

    const minted = registerPublicMagicLink({
      workspaceId: input.workspaceId,
      kind: "call_preview_cancel",
      targetId: postId,
      recipientName: core.brain.displayName,
      senderName: "BrandToPost AI Ghostwriter",
      ttlHours: 24,
    });
    previewCancelUrl = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/p/${minted.rawToken}`;

    await providers.email.sendTransactionalEmail(
      {
        to: input.recipientEmail ?? "arjun@brandtopost.com",
        subject: `15-Min Preview: Your LinkedIn post for ${pub12}`,
        htmlBody: `<p>Your morning AI phone interview is ready to publish at <strong>${pub12}</strong>.</p><pre>${finalPost.bodyText}</pre><p><a href="${previewCancelUrl}">Preview, edit, or cancel within 15 minutes</a></p>`,
      },
      `email:call_preview:${postId}`
    );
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

  const recordingRecord: VoiceRecordingSessionRecord = {
    id: sessionId,
    workspaceId: input.workspaceId,
    mode: "daily_phone_call",
    title: derivedTitle,
    speaker: `${core.brain.displayName.split(" ")[0] ?? "Arjun"} (Phone)`,
    source: `AI Phone Call · Auto-post ${pub12}`,
    prompts: [...(VOICE_INTERVIEW_PROMPTS[0]?.questions ?? [])],
    durationSec,
    durationLabel: formatDurationLabel(durationSec),
    status: "completed",
    dailyCallStatus: finalCallStatus,
    callAttemptNum: existingRec?.callAttemptNum ?? 1,
    audioR2Key: null,
    transcript: rawTranscript,
    angles: [
      {
        id: randomUUID(),
        label: "AUTO-SCHEDULED POST",
        postType: "story",
        hook: assembled.draft.hook,
        body: finalPost.bodyText,
        suggestedVisualFormat:
          finalPost.visualFormat === "custom_upload"
            ? "single"
            : finalPost.visualFormat,
      },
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

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.callSchedule.callMinutesUsedThisMonth += Math.max(
      1,
      Math.ceil(durationSec / 60)
    );
    draft.callSchedule.lastCallBanner =
      sched.publishMode === "email_preview_15m"
        ? `Done — post drafted & 15m preview email sent (publishes ${pub12} unless cancelled).`
        : `Done — call transcribed and post auto-scheduled to LinkedIn for ${pub12} (added to Posts & Calendar).`;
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
  const providers = getProviders();
  const token = await providers.voiceAgent.createWebCallToken({
    workspaceId: input.workspaceId,
    sessionKind: "studio",
    contextSummary: prompt.title,
  });

  const sessionId = randomUUID();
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

  const created: WorkspacePostRecord = {
    id: postId,
    workspaceId: input.workspaceId,
    status: "draft",
    statusLabel: `Draft · From ${rec.source}`,
    sourceKind: rec.mode === "exec_magic_link" ? "exec_link" : "voice_self",
    postType: angle.postType,
    topic: rec.title,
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
      postType: angle.postType,
      topic: rec.title,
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

  const ext = input.mimeType.includes("mp4") || input.mimeType.includes("m4a")
    ? "m4a"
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

  const dg = await providers.transcriber.transcribeAudioUrl(
    signedDownload.downloadUrl
  );

  const state = getOrCreateVoiceAndTeamState(input.workspaceId);
  const existing = state.recordings.find((r) => r.id === input.voiceSessionId);
  const speaker = existing?.speaker ?? "Executive";

  const cleanTranscript =
    input.spokenTranscriptHint && input.spokenTranscriptHint.trim().length > 15
      ? input.spokenTranscriptHint.trim()
      : dg.text.replace(/\s*\[source:[^\]]+\]\s*$/, "").trim();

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
    durationSec: input.durationSecHint ?? dg.durationSec,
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

  markPublicMagicLinkUsed(input.rawToken);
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
