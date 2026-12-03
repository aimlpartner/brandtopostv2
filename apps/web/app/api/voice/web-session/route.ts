import { createWebVoiceSessionWorkflow } from "@brandtopost/core";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

const WebVoiceSessionRequestSchema = z.object({
  promptId: z.string().trim().min(1).max(40).default("call"),
});

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "api:voice:web-session" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = WebVoiceSessionRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid voice session request", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const session = await createWebVoiceSessionWorkflow({
      workspaceId: user.workspaceId,
      promptId: parsed.data.promptId,
    });

    return NextResponse.json(session);
  });
}
