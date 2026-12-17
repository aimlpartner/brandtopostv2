import { TASK_IDS } from "@brandtopost/contracts";
import { ensureFakeOnboardingJobRunnerRegistered } from "@brandtopost/core";
import {
  getOrCreateWorkspaceCoreState,
  updateOnboardingState,
  updateWorkspaceCoreState,
} from "@brandtopost/db";
import {
  createLogger,
  getCorrelationId,
  withCorrelationContext,
} from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

const logger = createLogger("api:linkedin:callback");

const CallbackQuerySchema = z.object({
  teamId: z.string().min(1),
});

function sanitizeReturnTo(raw: string | null, onboardingCompleted: boolean): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return onboardingCompleted ? "/brain" : "/onboarding";
}

export async function GET(request: NextRequest) {
  return withCorrelationContext({ actor: "api:linkedin:callback" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const returnTo = sanitizeReturnTo(
      request.nextUrl.searchParams.get("returnTo"),
      user.onboardingCompleted
    );
    const sep = returnTo.includes("?") ? "&" : "?";

    const parsed = CallbackQuerySchema.safeParse({
      teamId: request.nextUrl.searchParams.get("teamId") ?? "",
    });
    if (!parsed.success) {
      return NextResponse.redirect(
        new URL(`${returnTo}${sep}li_error=missing_team`, request.url)
      );
    }

    try {
      const providers = getProviders();
      const connected = await providers.socialPublisher.completeAuth({
        workspaceId: user.workspaceId,
        externalTeamId: parsed.data.teamId,
      });

      updateOnboardingState(user.workspaceId, (draft) => {
        draft.linkedinAccount = connected;
        draft.linkedinScanStatus = "running";
        draft.onboardingStep = Math.max(draft.onboardingStep, 3);
      });

      getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: connected.displayName || user.fullName,
      });
      updateWorkspaceCoreState(user.workspaceId, (wsDraft) => {
        wsDraft.linkedinConnected = true;
        wsDraft.brain.displayName = connected.displayName;
        wsDraft.brain.linkedinSlug = connected.linkedinSlug;
        if (connected.avatarUrl) {
          wsDraft.brain.avatarUrl = connected.avatarUrl;
        }
        if (connected.headline) {
          wsDraft.brain.headline = connected.headline;
        }
      });

      ensureFakeOnboardingJobRunnerRegistered();
      await providers.jobQueue.enqueue(
        TASK_IDS.onboardingScanLinkedin,
        {
          workspaceId: user.workspaceId,
          correlationId: getCorrelationId(),
        },
        {
          idempotencyKey: `onboarding_li_scan:${user.workspaceId}:${Date.now()}`,
        }
      );

      return NextResponse.redirect(new URL(returnTo, request.url));
    } catch (err) {
      logger.warn({ err, workspaceId: user.workspaceId }, "LinkedIn OAuth callback failed or cancelled");
      return NextResponse.redirect(
        new URL(`${returnTo}${sep}li_error=not_connected`, request.url)
      );
    }
  });
}
