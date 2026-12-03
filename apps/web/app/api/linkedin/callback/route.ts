import { TASK_IDS } from "@brandtopost/contracts";
import { ensureFakeOnboardingJobRunnerRegistered } from "@brandtopost/core";
import { updateOnboardingState } from "@brandtopost/db";
import { getCorrelationId, withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

const CallbackQuerySchema = z.object({
  teamId: z.string().min(1),
});

export async function GET(request: NextRequest) {
  return withCorrelationContext({ actor: "api:linkedin:callback" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const parsed = CallbackQuerySchema.safeParse({
      teamId: request.nextUrl.searchParams.get("teamId") ?? "",
    });
    if (!parsed.success) {
      return NextResponse.redirect(
        new URL("/onboarding?li_error=missing_team", request.url)
      );
    }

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

    ensureFakeOnboardingJobRunnerRegistered();
    await providers.jobQueue.enqueue(
      TASK_IDS.onboardingScanLinkedin,
      {
        workspaceId: user.workspaceId,
        correlationId: getCorrelationId(),
      },
      { idempotencyKey: `onboarding_li_scan:${user.workspaceId}` }
    );

    return NextResponse.redirect(new URL("/onboarding", request.url));
  });
}
