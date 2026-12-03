"use server";

import {
  addInspirationTopicWorkflow,
  ensureFakeOnboardingJobRunnerRegistered,
  importInspirationCreatorWorkflow,
  remixInspirationPostToDraftPrefillWorkflow,
  toggleSaveInspirationSwipeWorkflow,
} from "@brandtopost/core";
import {
  getOrCreateWorkspaceInspirationState,
  type WorkspaceInspirationState,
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

const FollowCreatorInputSchema = z.object({
  linkedinUrl: z.string().trim().min(5).max(300),
});

export async function followCreatorAction(
  rawInput: z.input<typeof FollowCreatorInputSchema>
): Promise<{
  ok: boolean;
  error?: string;
  addedCreatorName?: string;
  state: WorkspaceInspirationState;
}> {
  const parsed = FollowCreatorInputSchema.safeParse(rawInput);
  const user = await requireAuthenticatedUser();

  if (!parsed.success) {
    return {
      ok: false,
      error: "Paste a valid LinkedIn creator URL (linkedin.com/in/creator).",
      state: getOrCreateWorkspaceInspirationState(user.workspaceId),
    };
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const normalizedUrl = parsed.data.linkedinUrl.startsWith("http")
        ? parsed.data.linkedinUrl
        : `https://${parsed.data.linkedinUrl}`;
      const res = await importInspirationCreatorWorkflow({
        workspaceId: user.workspaceId,
        linkedinProfileUrl: normalizedUrl,
      });
      revalidatePath("/inspiration");
      return res;
    }
  );
}

const ToggleSwipeInputSchema = z.object({
  postId: z.string().min(1).max(120),
});

export async function toggleSaveSwipeAction(
  rawInput: z.input<typeof ToggleSwipeInputSchema>
): Promise<{ saved: boolean; state: WorkspaceInspirationState }> {
  const input = ToggleSwipeInputSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const res = toggleSaveInspirationSwipeWorkflow({
        workspaceId: user.workspaceId,
        postId: input.postId,
      });
      revalidatePath("/inspiration");
      return res;
    }
  );
}

const AddTopicInputSchema = z.object({
  topic: z.string().trim().min(2).max(48),
});

export async function addInspirationTopicAction(
  rawInput: z.input<typeof AddTopicInputSchema>
): Promise<WorkspaceInspirationState> {
  const input = AddTopicInputSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const state = addInspirationTopicWorkflow({
        workspaceId: user.workspaceId,
        topic: input.topic,
      });
      revalidatePath("/inspiration");
      return state;
    }
  );
}

export async function remixInspirationPostAction(
  rawInput: z.input<typeof ToggleSwipeInputSchema>
): Promise<{ matched: boolean; author?: string; outlier?: number }> {
  const input = ToggleSwipeInputSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const res = remixInspirationPostToDraftPrefillWorkflow({
        workspaceId: user.workspaceId,
        postId: input.postId,
      });
      revalidatePath("/posts");
      return res;
    }
  );
}
