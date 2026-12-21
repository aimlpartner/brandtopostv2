import { PublicVoiceCompleteRequestSchema } from "@brandtopost/contracts";
import {
  completePublicVoiceUploadWorkflow,
  ensureFakeOnboardingJobRunnerRegistered,
} from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  hydrateByPublicTokenOrMcpFromPostgres,
} from "@brandtopost/db";
import { createLogger, withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

export const maxDuration = 60;

const logger = createLogger("web:api:public:voice:complete");

function toPublicCompletionError(err: unknown): string {
  const raw = err instanceof Error ? err.message : "";
  if (/no audible speech|empty/i.test(raw)) {
    return "We couldn't hear any speech in that recording — check your microphone and try again, or add a quick written summary.";
  }
  return "We couldn't process that recording right now. Please try again.";
}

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

      await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });
      ensureFakeOnboardingJobRunnerRegistered();

      try {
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

        await flushPendingPostgresWrites();
        return NextResponse.json(res);
      } catch (err) {
        logger.error({ err }, "Public voice recording completion failed");
        await flushPendingPostgresWrites().catch(() => undefined);
        return NextResponse.json(
          { error: toPublicCompletionError(err) },
          { status: 422 }
        );
      }
    }
  );
}
