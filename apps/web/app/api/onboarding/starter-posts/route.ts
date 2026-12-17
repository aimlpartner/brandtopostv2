import { runGenerateStarterPostsWorkflow } from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  getOrCreateOnboardingState,
  updateOnboardingState,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { getCurrentSessionUser } from "@/lib/session";

export async function POST() {
  const user = await getCurrentSessionUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          // Client aborted stream
        }
      };

      await withCorrelationContext(
        { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
        async () => {
          try {
            const providers = getProviders();

            if (providers.mode === "live") {
              await runGenerateStarterPostsWorkflow({
                workspaceId: user.workspaceId,
                onProgress: (evt) => {
                  send({ type: "progress", ...evt });
                },
              });
            } else {
              send({
                type: "progress",
                percent: 25,
                nextCeiling: 85,
                stage: "drafting_copy",
                label: "Preparing 3 starter posts & visuals…",
              });
              await runGenerateStarterPostsWorkflow({
                workspaceId: user.workspaceId,
              });
            }

            const nextState = updateOnboardingState(
              user.workspaceId,
              (draft) => {
                draft.onboardingStep = 8;
              }
            );
            await flushPendingPostgresWrites();

            const hydrated = getOrCreateOnboardingState({
              workspaceId: user.workspaceId,
              ownerUserId: user.userId,
              fullName: user.fullName,
            });

            send({ type: "done", state: hydrated ?? nextState });
          } catch (err) {
            const message =
              err instanceof Error && err.message.trim().length > 0
                ? err.message
                : "Could not generate starter posts — please try again.";
            send({ type: "error", error: message.slice(0, 220) });
          } finally {
            try {
              controller.close();
            } catch {
              // ignore close error
            }
          }
        }
      );
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
