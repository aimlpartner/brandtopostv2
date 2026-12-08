import {
  buildGroundedFallbackIdeas,
  buildIdeaContextKey,
  runSuggestPostIdeasWorkflow,
} from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  getOrCreateWorkspaceCoreState,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

const IdeasRequestSchema = z.object({
  voiceStyleId: z.string().min(1).max(100),
  brandBlend: z.boolean(),
  excludeLabels: z.array(z.string().max(80)).max(24).optional(),
  forceRefresh: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: z.infer<typeof IdeasRequestSchema>;
  try {
    const raw = await request.json();
    body = IdeasRequestSchema.parse(raw);
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message.slice(0, 180)
            : "Invalid idea suggestion request.",
      },
      { status: 400 }
    );
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const res = await runSuggestPostIdeasWorkflow({
          workspaceId: user.workspaceId,
          voiceStyleId: body.voiceStyleId,
          brandBlend: body.brandBlend,
          excludeLabels: body.excludeLabels,
          forceRefresh: body.forceRefresh,
        });

        if (!res.fromCache) {
          await flushPendingPostgresWrites();
        }

        return Response.json(
          {
            ideas: res.ideas,
            contextKey: res.contextKey,
            fromCache: res.fromCache,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      } catch {
        const core = getOrCreateWorkspaceCoreState({
          workspaceId: user.workspaceId,
          ownerUserId: user.userId,
          fullName: user.fullName,
        });
        const style =
          core.styles.find((s) => s.id === body.voiceStyleId) ?? core.styles[0];
        const effectiveBlend =
          Boolean(body.brandBlend) && core.brand.companyBrandEnabled;
        const fallbackIdeas = buildGroundedFallbackIdeas({
          core,
          voiceName: style?.name ?? "My own voice",
          brandBlend: effectiveBlend,
          excludeLabels: body.excludeLabels,
        });
        const contextKey = buildIdeaContextKey({
          ws: core,
          voiceStyleId: style?.id ?? body.voiceStyleId,
          brandBlend: effectiveBlend,
        });

        return Response.json(
          {
            ideas: fallbackIdeas,
            contextKey,
            fromCache: false,
            degraded: true,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    }
  );
}
