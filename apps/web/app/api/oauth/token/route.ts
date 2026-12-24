import { exchangeMcpOAuthTokenWorkflow } from "@brandtopost/core";
import { hydrateByPublicTokenOrMcpFromPostgres } from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "oauth:token" }, async () => {
    const contentType = request.headers.get("content-type") ?? "";
    let bodyObj: Record<string, unknown> = {};

    try {
      if (contentType.includes("application/json")) {
        bodyObj = (await request.json()) as Record<string, unknown>;
      } else {
        const rawText = await request.text();
        const params = new URLSearchParams(rawText);
        params.forEach((value, key) => {
          bodyObj[key] = value;
        });
      }
    } catch {
      return NextResponse.json(
        {
          error: "invalid_request",
          error_description: "Malformed OAuth token request body.",
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    await hydrateByPublicTokenOrMcpFromPostgres({
      mcpClientId:
        typeof bodyObj.client_id === "string" ? bodyObj.client_id : undefined,
      rawMcpAuthCode:
        typeof bodyObj.code === "string" ? bodyObj.code : undefined,
      rawMcpRefreshToken:
        typeof bodyObj.refresh_token === "string"
          ? bodyObj.refresh_token
          : undefined,
    });

    const result = exchangeMcpOAuthTokenWorkflow(bodyObj);
    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          error_description: result.error_description,
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    return NextResponse.json(result.tokenResponse, {
      status: 200,
      headers: CORS_HEADERS,
    });
  });
}
