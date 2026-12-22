"use server";

import { randomUUID } from "node:crypto";
import { CALENDAR_TIMEZONE_OPTIONS } from "@brandtopost/config";
import { DailyCallPublishModeSchema } from "@brandtopost/contracts";
import {
  acceptVoiceAngleToPostsWorkflow,
  completeDailyCallAndAutopostWorkflow,
  computeNextDailyCallUtcIso,
  confirmPhoneVerificationCodeWorkflow,
  ensureFakeOnboardingJobRunnerRegistered,
  mintExecVoiceLinkWorkflow,
  runVoiceFanOutPostsWorkflow,
  saveDailyCallScheduleWorkflow,
  startLiveTestCallWorkflow,
  startPhoneVerificationCallWorkflow,
} from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
  updateVoiceAndTeamState,
  updateWorkspaceCoreState,
  type VoiceAndTeamWorkspaceState,
  type WorkspaceCoreState,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import {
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

export interface VoiceWorkspaceSnapshot {
  ws: WorkspaceCoreState;
  voiceTeam: VoiceAndTeamWorkspaceState;
}

export async function getVoiceWorkspaceSnapshotAction(): Promise<VoiceWorkspaceSnapshot> {
  const user = await requireAuthenticatedUser();
  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const voiceTeam = getOrCreateVoiceAndTeamState(user.workspaceId);
  return { ws, voiceTeam };
}

const FanOutTranscriptSchema = z.object({
  voiceSessionId: z.string().min(1).optional(),
  title: z.string().trim().min(2).max(140),
  transcriptText: z.string().trim().min(10).max(12000),
  durationSec: z.number().int().positive().max(600).default(92),
});

export async function fanOutTranscriptAction(
  rawInput: z.input<typeof FanOutTranscriptSchema>
): Promise<{
  snapshot: VoiceWorkspaceSnapshot;
  recordingId: string;
}> {
  const input = FanOutTranscriptSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const sessionId = input.voiceSessionId ?? randomUUID();
      const rec = await runVoiceFanOutPostsWorkflow({
        workspaceId: user.workspaceId,
        voiceSessionId: sessionId,
        transcriptText: input.transcriptText,
        title: input.title,
        speakerName: user.fullName.split(" ")[0] ?? "Arjun",
        sourceLabel: "Live interview",
        durationSec: input.durationSec,
      });

      await flushPendingPostgresWrites();
      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        snapshot,
        recordingId: rec.id,
      };
    }
  );
}

const UpdateTranscriptSchema = z.object({
  recordingId: z.string().min(1),
  transcriptText: z.string().trim().min(5).max(12000),
});

export async function updateVoiceTranscriptAction(
  rawInput: z.input<typeof UpdateTranscriptSchema>
): Promise<VoiceWorkspaceSnapshot> {
  const input = UpdateTranscriptSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      updateVoiceAndTeamState(user.workspaceId, (draft) => {
        const target = draft.recordings.find((r) => r.id === input.recordingId);
        if (target) {
          target.transcript = input.transcriptText;
        }
      });
      await flushPendingPostgresWrites();
      revalidatePath("/voice");
      return getVoiceWorkspaceSnapshotAction();
    }
  );
}

const AcceptVoiceDraftSchema = z.object({
  recordingId: z.string().min(1),
  angleId: z.string().min(1),
});

export async function acceptVoiceDraftAction(
  rawInput: z.input<typeof AcceptVoiceDraftSchema>
): Promise<{ ok: boolean; postId?: string }> {
  const input = AcceptVoiceDraftSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const res = await acceptVoiceAngleToPostsWorkflow({
        workspaceId: user.workspaceId,
        recordingId: input.recordingId,
        angleId: input.angleId,
        generateVisual: true,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/posts");
      revalidatePath("/voice");
      return {
        ok: Boolean(res?.post),
        postId: res?.post.id,
      };
    }
  );
}

const StartPhoneVerifySchema = z.object({
  rawPhone: z.string().trim().min(1).max(32),
});

export async function startPhoneVerifyCallAction(
  rawInput: z.input<typeof StartPhoneVerifySchema>
): Promise<{
  ok: boolean;
  error?: string;
  errorCode?: string;
  livekitCallId?: string;
  devPreviewCode?: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const user = await requireAuthenticatedUser();
  const parsed = StartPhoneVerifySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Enter a valid 10-digit US (+1) phone number.",
      snapshot: await getVoiceWorkspaceSnapshotAction(),
    };
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        ensureFakeOnboardingJobRunnerRegistered();
        const res = await startPhoneVerificationCallWorkflow({
          workspaceId: user.workspaceId,
          rawPhone: parsed.data.rawPhone,
        });
        await flushPendingPostgresWrites();
        revalidatePath("/voice");
        const snapshot = await getVoiceWorkspaceSnapshotAction();
        return {
          ok: res.ok,
          error: res.error,
          errorCode: res.errorCode,
          livekitCallId: res.livekitCallId,
          devPreviewCode: res.devPreviewCode,
          snapshot,
        };
      } catch (err) {
        await flushPendingPostgresWrites();
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not start phone verification call.",
          snapshot: await getVoiceWorkspaceSnapshotAction(),
        };
      }
    }
  );
}

const ConfirmPhoneCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{4,6}$/),
  tcpaConsented: z.boolean().default(true),
});

export async function confirmPhoneVerifyCodeAction(
  rawInput: z.input<typeof ConfirmPhoneCodeSchema>
): Promise<{
  verified: boolean;
  error?: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const user = await requireAuthenticatedUser();
  const parsed = ConfirmPhoneCodeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      verified: false,
      error: "Enter the 4-digit code spoken on your verification call.",
      snapshot: await getVoiceWorkspaceSnapshotAction(),
    };
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const res = confirmPhoneVerificationCodeWorkflow({
          workspaceId: user.workspaceId,
          code: parsed.data.code,
          tcpaConsented: parsed.data.tcpaConsented,
        });
        await flushPendingPostgresWrites();
        revalidatePath("/voice");
        const snapshot = await getVoiceWorkspaceSnapshotAction();
        return {
          verified: res.verified,
          error: res.error,
          snapshot,
        };
      } catch (err) {
        return {
          verified: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not verify phone code.",
          snapshot: await getVoiceWorkspaceSnapshotAction(),
        };
      }
    }
  );
}

const SaveDailyCallScheduleSchema = z.object({
  enabled: z.boolean(),
  rawPhone: z.string().trim().min(1).max(32),
  tcpaConsented: z.boolean(),
  localCallTime: z.string().regex(/^\d{2}:\d{2}$/),
  activeDays: z.array(z.number().int().min(1).max(7)),
  retryDelayMins: z.union([
    z.literal(0),
    z.literal(15),
    z.literal(30),
    z.literal(60),
  ]),
  localPublishTime: z.string().regex(/^\d{2}:\d{2}$/),
  publishMode: DailyCallPublishModeSchema,
  autoVisual: z.boolean(),
});

export async function saveDailyCallScheduleAction(
  rawInput: z.input<typeof SaveDailyCallScheduleSchema>
): Promise<{
  ok: boolean;
  error?: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const user = await requireAuthenticatedUser();
  const parsed = SaveDailyCallScheduleSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check your US (+1) phone number and schedule settings.",
      snapshot: await getVoiceWorkspaceSnapshotAction(),
    };
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const res = saveDailyCallScheduleWorkflow({
          workspaceId: user.workspaceId,
          ...parsed.data,
        });
        await flushPendingPostgresWrites();
        revalidatePath("/voice");
        const snapshot = await getVoiceWorkspaceSnapshotAction();
        return {
          ok: res.ok,
          error: res.error,
          snapshot,
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not save daily call schedule.",
          snapshot: await getVoiceWorkspaceSnapshotAction(),
        };
      }
    }
  );
}

export async function triggerTestCallAction(): Promise<{
  ok: boolean;
  error?: string;
  previewCancelUrl?: string | null;
  recordingId?: string;
  livekitCallId?: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const state = getOrCreateVoiceAndTeamState(user.workspaceId);
        if (!state.callSchedule.phoneVerified) {
          return {
            ok: false,
            error:
              "Verify your +1 US phone number first via the 10-second verification call.",
            snapshot: await getVoiceWorkspaceSnapshotAction(),
          };
        }
        if (!state.callSchedule.tcpaConsented) {
          return {
            ok: false,
            error: "Check the TCPA automated AI call consent box first.",
            snapshot: await getVoiceWorkspaceSnapshotAction(),
          };
        }

        if (getProviders().mode === "live") {
          const liveRes = await startLiveTestCallWorkflow({
            workspaceId: user.workspaceId,
          });
          await flushPendingPostgresWrites();
          revalidatePath("/voice");
          return {
            ok: liveRes.ok,
            error: liveRes.error,
            recordingId: liveRes.recordingId,
            livekitCallId: liveRes.livekitCallId,
            snapshot: await getVoiceWorkspaceSnapshotAction(),
          };
        }

        ensureFakeOnboardingJobRunnerRegistered();
        const res = await completeDailyCallAndAutopostWorkflow({
          workspaceId: user.workspaceId,
          recipientEmail: user.email,
        });

        await flushPendingPostgresWrites();
        revalidatePath("/voice");
        revalidatePath("/posts");
        revalidatePath("/calendar");

        const snapshot = await getVoiceWorkspaceSnapshotAction();
        return {
          ok: true,
          previewCancelUrl: res.previewCancelUrl,
          recordingId: res.recording.id,
          snapshot,
        };
      } catch (err) {
        await flushPendingPostgresWrites();
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Unable to place test call.",
          snapshot: await getVoiceWorkspaceSnapshotAction(),
        };
      }
    }
  );
}

const CreateExecVoiceLinkSchema = z.object({
  recipientName: z.string().trim().min(1).max(100),
  questionsText: z.string().trim().min(5).max(1200),
});

export async function createExecVoiceLinkAction(
  rawInput: z.input<typeof CreateExecVoiceLinkSchema>
): Promise<{
  url: string;
  rawToken: string;
  voiceSessionId: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const input = CreateExecVoiceLinkSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const minted = mintExecVoiceLinkWorkflow({
        workspaceId: user.workspaceId,
        recipientName: input.recipientName,
        questionsText: input.questionsText,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        ...minted,
        snapshot,
      };
    }
  );
}

const SimulateExecReplySchema = z.object({
  recipientName: z.string().trim().min(1).max(100),
  voiceSessionId: z.string().optional(),
});

export async function simulateExecVoiceReplyAction(
  rawInput: z.input<typeof SimulateExecReplySchema>
): Promise<{
  recordingId: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const input = SimulateExecReplySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const transcript = `The biggest surprise this week was realizing clients did not want another dashboard. They wanted one clean weekly answer delivered without logging into another tool.\n\nCutting 3 extra approval steps saved our team 6 hours every Friday.`;
      const rec = await runVoiceFanOutPostsWorkflow({
        workspaceId: user.workspaceId,
        voiceSessionId: input.voiceSessionId ?? randomUUID(),
        transcriptText: transcript,
        title: `${input.recipientName} · Phone reply`,
        speakerName: input.recipientName,
        sourceLabel: "No-login phone link",
        durationSec: 112,
      });

      await flushPendingPostgresWrites();
      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        recordingId: rec.id,
        snapshot,
      };
    }
  );
}

const UpdateVoiceTimezoneSchema = z.object({
  timezone: z
    .string()
    .trim()
    .refine(
      (tz) => CALENDAR_TIMEZONE_OPTIONS.some((opt) => opt.iana === tz),
      "Unsupported IANA timezone"
    ),
});

export async function updateVoiceTimezoneAction(
  rawInput: z.input<typeof UpdateVoiceTimezoneSchema>
): Promise<VoiceWorkspaceSnapshot> {
  const input = UpdateVoiceTimezoneSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.timezone = input.timezone;
      });
      updateVoiceAndTeamState(user.workspaceId, (draft) => {
        if (draft.callSchedule.enabled) {
          draft.callSchedule.nextCallAtIso = computeNextDailyCallUtcIso({
            localCallTime: draft.callSchedule.localCallTime,
            activeDays: draft.callSchedule.activeDays,
            ianaTimezone: input.timezone,
          });
          draft.callSchedule.version += 1;
          draft.callSchedule.updatedAtIso = new Date().toISOString();
        }
      });

      await flushPendingPostgresWrites();
      revalidatePath("/voice");
      revalidatePath("/calendar");
      return getVoiceWorkspaceSnapshotAction();
    }
  );
}
