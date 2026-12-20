import { runVisualGenerateWorkflow } from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  getWorkspaceBehaviorSummary,
  recordProductEventsBatch,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { capturePostHogServerEvent } from "@/lib/posthog-server";
import { getCurrentSessionUser } from "@/lib/session";

export const maxDuration = 60;

const VisualStreamRequestSchema = z.object({
  action: z.enum(["regenerate", "switch"]),
  targetFormat: z.enum(["single", "pdf_deck", "none"]).optional(),
  customArtDirection: z.string().trim().max(240).optional(),
  brandAssetMode: z.enum(["none", "auto", "selected"]).optional(),
  selectedBrandAssetId: z.string().max(120).nullable().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ postId: string }> }
) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { postId } = await context.params;
  if (!postId || postId.length > 100) {
    return Response.json({ error: "Post not found" }, { status: 404 });
  }

  let body: z.infer<typeof VisualStreamRequestSchema>;
  try {
    const raw = await request.json();
    body = VisualStreamRequestSchema.parse(raw);
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message.slice(0, 200)
            : "Invalid visual update request.",
      },
      { status: 400 }
    );
  }

  const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
    (p) => p.id === postId
  );
  if (!existing) {
    return Response.json({ error: "Post not found" }, { status: 404 });
  }

  const targetFormat: "single" | "pdf_deck" | "none" =
    body.action === "switch"
      ? body.targetFormat ?? "single"
      : existing.visualFormat === "pdf_deck"
        ? "pdf_deck"
        : "single";

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`${JSON.stringify(payload)}\n`)
          );
        } catch {
          // client aborted stream
        }
      };

      await withCorrelationContext(
        { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
        async () => {
          try {
            let updatedPost: WorkspacePostRecord | null = existing;

            if (targetFormat === "none") {
              send({
                type: "progress",
                percent: 65,
                nextCeiling: 92,
                stage: "clearing_visual",
                label: "Removing visual…",
                postId,
              });
            }

            updatedPost = await runVisualGenerateWorkflow({
              workspaceId: user.workspaceId,
              postId,
              requestedFormat: targetFormat,
              customArtDirection:
                body.customArtDirection ?? existing.customArtDirection,
              brandAssetMode: body.brandAssetMode ?? existing.brandAssetMode,
              selectedBrandAssetId:
                body.selectedBrandAssetId !== undefined
                  ? body.selectedBrandAssetId
                  : existing.selectedBrandAssetId,
              fromPostGenerate: false,
              onProgress: (evt) => {
                send({ type: "progress", ...evt });
              },
            });

            await flushPendingPostgresWrites();

            void (async () => {
              try {
                await recordProductEventsBatch({
                  workspaceId: user.workspaceId,
                  userId: user.userId,
                  events: [
                    {
                      eventName: "visual.regenerated",
                      category: "engagement",
                      path: "/posts",
                      featureArea: "posts",
                      sessionId: "server:visual-regen",
                      properties: {
                        action: body.action,
                        targetFormat,
                      },
                    },
                  ],
                });
                capturePostHogServerEvent({
                  distinctId: user.userId,
                  workspaceId: user.workspaceId,
                  event: "visual.regenerated",
                  properties: {
                    action: body.action,
                    targetFormat,
                  },
                });
                const summary = await getWorkspaceBehaviorSummary(user.workspaceId);
                if (summary.visualRegens24h === 3) {
                  await recordProductEventsBatch({
                    workspaceId: user.workspaceId,
                    userId: user.userId,
                    events: [
                      {
                        eventName: "friction.retry_loop",
                        category: "friction",
                        path: "/posts",
                        featureArea: "posts",
                        sessionId: "server:visual-regen",
                        properties: {
                          kind: "visual_regeneration",
                          regens24h: summary.visualRegens24h,
                        },
                      },
                    ],
                  });
                }
              } catch {
                // non-blocking telemetry
              }
            })();

            try {
              revalidatePath("/posts");
            } catch {
              // ignore revalidatePath outside static render scope
            }

            const ws = getOrCreateWorkspaceCoreState({
              workspaceId: user.workspaceId,
              ownerUserId: user.userId,
              fullName: user.fullName,
            });
            const posts = getOrCreateWorkspacePosts(user.workspaceId);

            send({
              type: "done",
              ws,
              posts,
              updatedPost,
            });
          } catch (err) {
            send({
              type: "error",
              error:
                err instanceof Error && err.message.trim().length > 0
                  ? err.message.slice(0, 220)
                  : "Visual generation failed — please try again.",
            });
          } finally {
            try {
              controller.close();
            } catch {
              // ignore already closed
            }
          }
        }
      );
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
