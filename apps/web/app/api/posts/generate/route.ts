import { randomUUID } from "node:crypto";
import {
  ensureFakeOnboardingJobRunnerRegistered,
  runPostGenerateWorkflow,
  runVisualGenerateWorkflow,
} from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  prependWorkspacePost,
  recordProductEventsBatch,
  updateWorkspaceCoreState,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import { withCorrelationContext } from "@brandtopost/observability";
import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { capturePostHogServerEvent } from "@/lib/posthog-server";
import { getCurrentSessionUser } from "@/lib/session";

export const maxDuration = 60;

const InspirationMediaCardSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("editorial-dark-quote"),
    badge: z.string(),
    portrait: z.string(),
    kicker: z.string(),
    headline: z.string(),
    sub: z.string(),
    footer: z.string(),
  }),
  z.object({
    kind: z.literal("candid-photo"),
    img: z.string(),
    caption: z.string(),
  }),
  z.object({
    kind: z.literal("article-card"),
    publication: z.string(),
    section: z.string(),
    headline: z.string(),
    dek: z.string(),
    img: z.string(),
  }),
  z.object({
    kind: z.literal("compare-card"),
    kicker: z.string(),
    headline: z.string(),
    leftLabel: z.string(),
    leftTitle: z.string(),
    leftSub: z.string(),
    rightLabel: z.string(),
    rightTitle: z.string(),
    rightSub: z.string(),
  }),
  z.object({
    kind: z.literal("carousel-preview"),
    slides: z.string(),
    kicker: z.string(),
    headline: z.string(),
    sub: z.string(),
    bg: z.string(),
  }),
  z.object({
    kind: z.literal("blueprint-card"),
    kicker: z.string(),
    title: z.string(),
    steps: z.array(z.object({ num: z.string(), label: z.string() })),
  }),
]);

const InspirationRemixInputSchema = z.object({
  author: z.string().trim().min(1).max(120),
  fullText: z.string().trim().min(5).max(6000),
  media: InspirationMediaCardSchema.optional(),
  usePostFormat: z.boolean(),
  useImageStyle: z.boolean(),
  customTopic: z.string().trim().max(400).optional(),
});

const GeneratePostRequestSchema = z
  .discriminatedUnion("mode", [
    z.object({
      mode: z.literal("ai"),
      postType: z.enum(["story", "contrarian", "howto", "win", "bts"]),
      topic: z.string().trim().max(400).default(""),
      proof: z.string().trim().max(260).optional(),
      voiceStyleId: z.string().min(1).max(100),
      brandBlend: z.boolean(),
      requestedVisualFormat: z.enum(["auto", "single", "pdf_deck", "none"]),
      customArtDirection: z.string().trim().max(240).optional(),
      brandAssetMode: z.enum(["none", "auto", "selected"]).optional(),
      selectedBrandAssetId: z.string().max(120).nullable().optional(),
      inspirationRemix: InspirationRemixInputSchema.optional(),
    }),
    z.object({
      mode: z.literal("manual"),
      bodyText: z.string().trim().min(5).max(3000),
      voiceStyleId: z.string().min(1).max(100),
      brandBlend: z.boolean(),
      requestedVisualFormat: z.enum(["auto", "single", "pdf_deck", "none"]),
      customArtDirection: z.string().trim().max(240).optional(),
      brandAssetMode: z.enum(["none", "auto", "selected"]).optional(),
      selectedBrandAssetId: z.string().max(120).nullable().optional(),
    }),
  ])
  .superRefine((val, ctx) => {
    if (
      val.mode === "ai" &&
      !val.inspirationRemix &&
      val.topic.trim().length < 3
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["topic"],
        message: "Topic must be at least 3 characters.",
      });
    }
  });

export async function POST(request: NextRequest) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: z.infer<typeof GeneratePostRequestSchema>;
  try {
    const raw = await request.json();
    body = GeneratePostRequestSchema.parse(raw);
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message.slice(0, 200)
            : "Invalid post generation request.",
      },
      { status: 400 }
    );
  }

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
            ensureFakeOnboardingJobRunnerRegistered();

            let createdPost: WorkspacePostRecord;

            if (body.mode === "ai") {
              updateWorkspaceCoreState(user.workspaceId, (draft) => {
                draft.draftPrefill = null;
                draft.activeStyleId = body.voiceStyleId;
              });

              createdPost = await runPostGenerateWorkflow({
                workspaceId: user.workspaceId,
                postType: body.postType,
                topic: body.topic,
                proof: body.proof,
                voiceStyleId: body.voiceStyleId,
                brandBlend: body.brandBlend,
                requestedVisualFormat: body.requestedVisualFormat,
                customArtDirection: body.customArtDirection,
                brandAssetMode: body.brandAssetMode,
                selectedBrandAssetId: body.selectedBrandAssetId,
                inspirationRemix: body.inspirationRemix,
                onProgress: (evt) => {
                  send({ type: "progress", ...evt });
                },
              });
            } else {
              send({
                type: "progress",
                percent: 16,
                nextCeiling: 32,
                stage: "cleaning_copy",
                label: "Cleaning formatting & checking links…",
              });

              const core = getOrCreateWorkspaceCoreState({
                workspaceId: user.workspaceId,
                ownerUserId: user.userId,
                fullName: user.fullName,
              });
              const activeStyle =
                core.styles.find((s) => s.id === body.voiceStyleId) ??
                core.styles[0];
              const inspected = inspectAndCleanCaption(body.bodyText, {
                extraBannedPhrases: core.brain.bannedPhrases,
              });

              const firstLine = (
                inspected.cleanedBody.split("\n")[0] ?? body.bodyText
              ).slice(0, 84);
              const postId = randomUUID();
              const nowIso = new Date().toISOString();

              const manualPost: WorkspacePostRecord = {
                id: postId,
                workspaceId: user.workspaceId,
                status: "draft",
                statusLabel: "Draft",
                sourceKind: "manual",
                postType: "story",
                topic: firstLine,
                proof: "",
                voiceStyleId: activeStyle?.id ?? "own",
                voiceName: activeStyle?.name ?? "My own voice",
                brandBlendUsed:
                  body.brandBlend && core.brand.companyBrandEnabled,
                bodyText: inspected.cleanedBody || body.bodyText,
                firstCommentText: inspected.suggestedFirstComment ?? "",
                autoFirstComment: Boolean(inspected.suggestedFirstComment),
                scheduledForIso: null,
                visualFormat:
                  body.requestedVisualFormat === "none" ? "none" : "single",
                visualStatus:
                  body.requestedVisualFormat === "none" ? "none" : "queued",
                visualSpec: null,
                visualConceptLabel:
                  body.requestedVisualFormat === "none"
                    ? "Text-only post"
                    : "Generating Native 4:5 visual…",
                customArtDirection: body.customArtDirection ?? "",
                ...(body.brandAssetMode ? { brandAssetMode: body.brandAssetMode } : {}),
                ...(body.selectedBrandAssetId !== undefined
                  ? { selectedBrandAssetId: body.selectedBrandAssetId }
                  : {}),
                uploadedMediaDataUrl: null,
                finalAssetR2Key: null,
                qcScore: null,
                version: 1,
                createdAtIso: nowIso,
                updatedAtIso: nowIso,
              };

              prependWorkspacePost(user.workspaceId, manualPost);
              createdPost = manualPost;

              if (body.requestedVisualFormat !== "none") {
                send({
                  type: "progress",
                  percent: 36,
                  nextCeiling: 48,
                  stage: "planning_visual",
                  label: "Copy cleaned · Planning editorial visual…",
                  postId,
                  partialHook: firstLine,
                });

                const rendered = await runVisualGenerateWorkflow({
                  workspaceId: user.workspaceId,
                  postId,
                  requestedFormat: body.requestedVisualFormat,
                  customArtDirection: body.customArtDirection,
                  brandAssetMode: body.brandAssetMode,
                  selectedBrandAssetId: body.selectedBrandAssetId,
                  fromPostGenerate: true,
                  onProgress: (evt) => {
                    send({ type: "progress", ...evt });
                  },
                });
                if (rendered) {
                  createdPost = rendered;
                }
              }
            }

            if (
              !getOrCreateWorkspacePosts(user.workspaceId).some(
                (p) => p.id === createdPost.id
              )
            ) {
              prependWorkspacePost(user.workspaceId, createdPost);
            }

            await flushPendingPostgresWrites();

            void recordProductEventsBatch({
              workspaceId: user.workspaceId,
              userId: user.userId,
              events: [
                {
                  eventName: "post.created",
                  category: "activation",
                  path: "/posts",
                  featureArea: "posts",
                  sessionId: "server:posts-generate",
                  properties: {
                    mode: body.mode,
                    requestedVisualFormat: body.requestedVisualFormat,
                    brandBlend: body.brandBlend,
                  },
                },
              ],
            });
            capturePostHogServerEvent({
              distinctId: user.userId,
              workspaceId: user.workspaceId,
              event: "post.created",
              properties: {
                mode: body.mode,
                requestedVisualFormat: body.requestedVisualFormat,
                brandBlend: body.brandBlend,
              },
            });

            try {
              revalidatePath("/posts");
              revalidatePath("/calendar");
            } catch {
              // ignore revalidatePath outside static render scope
            }

            const ws = getOrCreateWorkspaceCoreState({
              workspaceId: user.workspaceId,
              ownerUserId: user.userId,
              fullName: user.fullName,
            });
            const rawPosts = getOrCreateWorkspacePosts(user.workspaceId);
            const posts = rawPosts.some((p) => p.id === createdPost.id)
              ? rawPosts
              : [createdPost, ...rawPosts];

            send({
              type: "done",
              ws,
              posts,
              createdPost,
            });
          } catch (err) {
            send({
              type: "error",
              error:
                err instanceof Error && err.message.trim().length > 0
                  ? err.message.slice(0, 220)
                  : "Post generation failed — please try again.",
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
