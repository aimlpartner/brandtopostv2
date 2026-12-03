import { registerMcpClientWorkflow } from "@brandtopost/core";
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
  return withCorrelationContext({ actor: "oauth:dcr" }, async () => {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          error: "invalid_client_metadata",
          error_description: "Expected JSON registration body.",
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const result = registerMcpClientWorkflow(rawBody);
    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          error_description: result.error_description,
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    return NextResponse.json(result.client, {
      status: 201,
      headers: CORS_HEADERS,
    });
  });
}
