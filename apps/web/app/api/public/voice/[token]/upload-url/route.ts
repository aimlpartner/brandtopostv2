import { PublicVoiceUploadUrlRequestSchema } from "@brandtopost/contracts";
import { createPublicVoiceUploadUrlWorkflow } from "@brandtopost/core";
import { hydrateByPublicTokenOrMcpFromPostgres } from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  return withCorrelationContext(
    { actor: "public:exec_voice:upload_url" },
    async () => {
      const { token } = await context.params;
      const rawBody = await request.json().catch(() => ({}));
      const parsed = PublicVoiceUploadUrlRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid upload request", issues: parsed.error.issues },
          { status: 400 }
        );
      }

      await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });

      const res = await createPublicVoiceUploadUrlWorkflow({
        rawToken: token,
        mimeType: parsed.data.mimeType,
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: res.error ?? "Invalid or expired link" },
          { status: 404 }
        );
      }

      return NextResponse.json(res);
    }
  );
}
