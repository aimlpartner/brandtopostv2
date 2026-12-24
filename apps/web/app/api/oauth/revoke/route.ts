import { OAuthRevokeRequestSchema } from "@brandtopost/contracts";
import { revokeMcpOAuthTokenWorkflow } from "@brandtopost/core";
import { hydrateByPublicTokenOrMcpFromPostgres } from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "oauth:revoke" }, async () => {
    const contentType = request.headers.get("content-type") ?? "";
    let rawObj: Record<string, unknown> = {};

    try {
      if (contentType.includes("application/json")) {
        rawObj = (await request.json()) as Record<string, unknown>;
      } else {
        const text = await request.text();
        const params = new URLSearchParams(text);
        params.forEach((value, key) => {
          rawObj[key] = value;
        });
      }
    } catch {
      return NextResponse.json(
        { error: "invalid_request" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const parsed = OAuthRevokeRequestSchema.safeParse(rawObj);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "invalid_request" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    await hydrateByPublicTokenOrMcpFromPostgres({
      rawMcpAnyToken: parsed.data.token,
    });
    revokeMcpOAuthTokenWorkflow(parsed.data.token);
    return NextResponse.json({ ok: true }, { status: 200, headers: CORS_HEADERS });
  });
}
