"use server";

import { getEnv } from "@brandtopost/config";
import {
  ensureFakeOnboardingJobRunnerRegistered,
  rewriteSingleTeamDraftWorkflow,
  runTeamFanOutDraftsWorkflow,
  sendTeammateDraftLinkWorkflow,
  toggleTeammateSelectionWorkflow,
  updateTeamDraftBodyWorkflow,
  upsertTeammateProfileWorkflow,
} from "@brandtopost/core";
import {
  getOrCreateVoiceAndTeamState,
  type VoiceAndTeamWorkspaceState,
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

export interface TeamWorkspaceSnapshot {
  appUrl: string;
  voiceTeam: VoiceAndTeamWorkspaceState;
}

export async function getTeamWorkspaceSnapshotAction(): Promise<TeamWorkspaceSnapshot> {
  const user = await requireAuthenticatedUser();
  const env = getEnv();
  return {
    appUrl: env.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""),
    voiceTeam: getOrCreateVoiceAndTeamState(user.workspaceId),
  };
}

const GenerateTeamDraftsSchema = z.object({
  masterUpdate: z.string().trim().min(5).max(2000),
  memberIds: z.array(z.string().min(1)).optional(),
});

export async function generateTeamDraftsAction(
  rawInput: z.input<typeof GenerateTeamDraftsSchema>
): Promise<TeamWorkspaceSnapshot> {
  const input = GenerateTeamDraftsSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      await runTeamFanOutDraftsWorkflow({
        workspaceId: user.workspaceId,
        masterUpdate: input.masterUpdate,
        memberIds: input.memberIds,
      });
      revalidatePath("/team");
      return getTeamWorkspaceSnapshotAction();
    }
  );
}

const RewriteTeamDraftSchema = z.object({
  teamMemberId: z.string().min(1),
  masterUpdate: z.string().trim().max(2000).optional(),
});

export async function rewriteTeamDraftAction(
  rawInput: z.input<typeof RewriteTeamDraftSchema>
): Promise<TeamWorkspaceSnapshot> {
  const input = RewriteTeamDraftSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      await rewriteSingleTeamDraftWorkflow({
        workspaceId: user.workspaceId,
        teamMemberId: input.teamMemberId,
        masterUpdate: input.masterUpdate,
      });
      revalidatePath("/team");
      return getTeamWorkspaceSnapshotAction();
    }
  );
}

const UpdateTeamDraftSchema = z.object({
  draftId: z.string().min(1),
  bodyText: z.string().trim().min(5).max(3000),
});

export async function updateTeamDraftBodyAction(
  rawInput: z.input<typeof UpdateTeamDraftSchema>
): Promise<TeamWorkspaceSnapshot> {
  const input = UpdateTeamDraftSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      updateTeamDraftBodyWorkflow({
        workspaceId: user.workspaceId,
        draftId: input.draftId,
        bodyText: input.bodyText,
      });
      revalidatePath("/team");
      return getTeamWorkspaceSnapshotAction();
    }
  );
}

const SendTeammateLinkSchema = z.object({
  teamMemberId: z.string().min(1),
});

export async function sendTeammateLinkAction(
  rawInput: z.input<typeof SendTeammateLinkSchema>
): Promise<{
  shareUrl: string;
  snapshot: TeamWorkspaceSnapshot;
}> {
  const input = SendTeammateLinkSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const sent = await sendTeammateDraftLinkWorkflow({
        workspaceId: user.workspaceId,
        teamMemberId: input.teamMemberId,
      });
      revalidatePath("/team");
      const snapshot = await getTeamWorkspaceSnapshotAction();
      return {
        shareUrl: sent.shareUrl,
        snapshot,
      };
    }
  );
}

const UpsertTeammateSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  roleTitle: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal("")),
});

export async function upsertTeammateProfileAction(
  rawInput: z.input<typeof UpsertTeammateSchema>
): Promise<TeamWorkspaceSnapshot> {
  const input = UpsertTeammateSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      upsertTeammateProfileWorkflow({
        workspaceId: user.workspaceId,
        fullName: input.fullName,
        roleTitle: input.roleTitle,
        email: input.email || undefined,
      });
      revalidatePath("/team");
      return getTeamWorkspaceSnapshotAction();
    }
  );
}

const ToggleTeammateSchema = z.object({
  memberId: z.string().min(1),
});

export async function toggleTeammateSelectionAction(
  rawInput: z.input<typeof ToggleTeammateSchema>
): Promise<TeamWorkspaceSnapshot> {
  const input = ToggleTeammateSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      toggleTeammateSelectionWorkflow({
        workspaceId: user.workspaceId,
        memberId: input.memberId,
      });
      revalidatePath("/team");
      return getTeamWorkspaceSnapshotAction();
    }
  );
}
