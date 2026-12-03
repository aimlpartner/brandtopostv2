"use server";

import { randomUUID } from "node:crypto";
import { DailyCallPublishModeSchema } from "@brandtopost/contracts";
import {
  acceptVoiceAngleToPostsWorkflow,
  completeDailyCallAndAutopostWorkflow,
  confirmPhoneVerificationCodeWorkflow,
  ensureFakeOnboardingJobRunnerRegistered,
  mintExecVoiceLinkWorkflow,
  runVoiceFanOutPostsWorkflow,
  saveDailyCallScheduleWorkflow,
  startPhoneVerificationCallWorkflow,
} from "@brandtopost/core";
import {
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
  updateVoiceAndTeamState,
  type VoiceAndTeamWorkspaceState,
  type WorkspaceCoreState,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import type { AuthenticatedSessionUser } from "@brandtopost/providers";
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
  rawPhone: z.string().trim().min(7).max(25),
});

export async function startPhoneVerifyCallAction(
  rawInput: z.input<typeof StartPhoneVerifySchema>
): Promise<{
  ok: boolean;
  error?: string;
  devPreviewCode?: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const input = StartPhoneVerifySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const res = await startPhoneVerificationCallWorkflow({
        workspaceId: user.workspaceId,
        rawPhone: input.rawPhone,
      });
      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        ok: res.ok,
        error: res.error,
        devPreviewCode: res.devPreviewCode,
        snapshot,
      };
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
  const input = ConfirmPhoneCodeSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const res = confirmPhoneVerificationCodeWorkflow({
        workspaceId: user.workspaceId,
        code: input.code,
        tcpaConsented: input.tcpaConsented,
      });
      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        verified: res.verified,
        error: res.error,
        snapshot,
      };
    }
  );
}

const SaveDailyCallScheduleSchema = z.object({
  enabled: z.boolean(),
  rawPhone: z.string().trim().min(7).max(25),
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
  const input = SaveDailyCallScheduleSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const res = saveDailyCallScheduleWorkflow({
        workspaceId: user.workspaceId,
        ...input,
      });
      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        ok: res.ok,
        error: res.error,
        snapshot,
      };
    }
  );
}

export async function triggerTestCallAction(): Promise<{
  ok: boolean;
  error?: string;
  previewCancelUrl?: string | null;
  recordingId?: string;
  snapshot: VoiceWorkspaceSnapshot;
}> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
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

      ensureFakeOnboardingJobRunnerRegistered();
      const res = await completeDailyCallAndAutopostWorkflow({
        workspaceId: user.workspaceId,
        recipientEmail: user.email,
      });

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

      revalidatePath("/voice");
      const snapshot = await getVoiceWorkspaceSnapshotAction();
      return {
        recordingId: rec.id,
        snapshot,
      };
    }
  );
}
