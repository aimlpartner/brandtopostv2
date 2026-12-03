import { PublicVoiceCompleteRequestSchema } from "@brandtopost/contracts";
import {
  completePublicVoiceUploadWorkflow,
  ensureFakeOnboardingJobRunnerRegistered,
} from "@brandtopost/core";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  return withCorrelationContext(
    { actor: "public:exec_voice:complete" },
    async () => {
      const { token } = await context.params;
      const rawBody = await request.json().catch(() => ({}));
      const parsed = PublicVoiceCompleteRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid completion payload", issues: parsed.error.issues },
          { status: 400 }
        );
      }

      ensureFakeOnboardingJobRunnerRegistered();
      const res = await completePublicVoiceUploadWorkflow({
        rawToken: token,
        audioR2Key: parsed.data.audioR2Key,
        durationSec: parsed.data.durationSec,
        spokenTranscriptHint: parsed.data.spokenTranscriptHint,
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: res.error ?? "Unable to complete recording" },
          { status: 400 }
        );
      }

      return NextResponse.json(res);
    }
  );
}
