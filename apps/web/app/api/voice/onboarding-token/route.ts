import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

const TokenRequestSchema = z.object({
  contextSummary: z.string().max(400).default("30-second onboarding kickoff interview"),
  questions: z.array(z.string().trim().min(1).max(400)).max(5).optional(),
});

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "api:voice:onboarding-token" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = TokenRequestSchema.parse(rawBody);

    const tokenData = await getProviders().voiceAgent.createWebCallToken({
      workspaceId: user.workspaceId,
      sessionKind: "onboarding",
      contextSummary: parsed.contextSummary,
      founderName: user.fullName,
      questions: parsed.questions,
    });

    return NextResponse.json(tokenData);
  });
}
