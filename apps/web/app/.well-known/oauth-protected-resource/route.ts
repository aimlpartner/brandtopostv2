import { getEnv } from "@brandtopost/config";
import { buildOAuthProtectedResourceMetadata } from "@brandtopost/core";
import { NextResponse, type NextRequest } from "next/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const origin =
    request.nextUrl.origin || getEnv().MCP_BASE_URL || getEnv().NEXT_PUBLIC_APP_URL;
  const resourceParam = request.nextUrl.searchParams.get("resource") ?? undefined;
  return NextResponse.json(
    buildOAuthProtectedResourceMetadata(origin, resourceParam),
    {
      status: 200,
      headers: CORS_HEADERS,
    }
  );
}
