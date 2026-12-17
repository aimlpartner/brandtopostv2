"use server";

import {
  flushPendingPostgresWrites,
  getExistingOnboardingState,
  updateOnboardingState,
  updateWorkspaceCoreState,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

const UpdateProfileDetailsSchema = z.object({
  displayName: z.string().trim().min(1, "Name is required").max(80),
  headline: z.string().trim().max(160),
  location: z.string().trim().max(100),
  cadence: z.string().trim().max(80),
  bio: z.string().trim().max(800),
  timezone: z.string().trim().min(2).max(80),
});

export async function updateProfileDetailsAction(
  rawInput: z.input<typeof UpdateProfileDetailsSchema>
): Promise<{
  ok: true;
  profile: z.infer<typeof UpdateProfileDetailsSchema>;
}> {
  const input = UpdateProfileDetailsSchema.parse(rawInput);
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      updateWorkspaceCoreState(user.workspaceId, (ws) => {
        ws.brain.displayName = input.displayName;
        ws.brain.headline = input.headline;
        ws.brain.location = input.location;
        ws.brain.cadence = input.cadence;
        ws.brain.bio = input.bio;
        ws.timezone = input.timezone;
      });

      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.fullName = input.displayName;
        });
      }

      await flushPendingPostgresWrites();

      revalidatePath("/profile");
      revalidatePath("/brain");
      revalidatePath("/posts");
      revalidatePath("/", "layout");

      return { ok: true as const, profile: input };
    }
  );
}
