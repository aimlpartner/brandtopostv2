import { PublicCallPreviewActionSchema } from "@brandtopost/contracts";
import { actOnPublicCallPreviewByToken } from "@brandtopost/core";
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
    { actor: "public:call_preview" },
    async () => {
      const { token } = await context.params;
      const rawBody = await request.json().catch(() => ({ action: "cancel" }));
      const parsed = PublicCallPreviewActionSchema.safeParse(
        typeof rawBody === "object" && rawBody !== null && "action" in rawBody
          ? rawBody
          : { action: "cancel" }
      );
      if (!parsed.success) {
        return NextResponse.json(
          {
            error: "Invalid call preview action",
            issues: parsed.error.issues,
          },
          { status: 400 }
        );
      }

      await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });

      const res = actOnPublicCallPreviewByToken(token, parsed.data);
      if (!res.ok) {
        return NextResponse.json(
          { error: res.error ?? "Invalid or expired preview link" },
          { status: 400 }
        );
      }

      await flushPendingPostgresWrites();
      return NextResponse.json(res);
    }
  );
}
