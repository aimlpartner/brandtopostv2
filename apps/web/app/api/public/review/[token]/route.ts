import { PublicTeamReviewActionSchema } from "@brandtopost/contracts";
import { actOnPublicTeamReviewByToken } from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  hydrateByPublicTokenOrMcpFromPostgres,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  return withCorrelationContext(
    { actor: "public:team_review" },
    async () => {
      const { token } = await context.params;
      const rawBody = await request.json().catch(() => ({}));
      const parsed = PublicTeamReviewActionSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid team review payload", issues: parsed.error.issues },
          { status: 400 }
        );
      }

      await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });

      const res = actOnPublicTeamReviewByToken(token, parsed.data);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error ?? "Invalid or expired review link" },
          { status: 404 }
        );
      }

      await flushPendingPostgresWrites();
      return NextResponse.json(res);
    }
  );
}
