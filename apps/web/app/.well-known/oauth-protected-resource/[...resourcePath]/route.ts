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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ resourcePath: string[] }> }
) {
  const { resourcePath } = await context.params;
  const origin =
    request.nextUrl.origin ||
    getEnv().MCP_BASE_URL ||
    getEnv().NEXT_PUBLIC_APP_URL;
  const joinedPath =
    Array.isArray(resourcePath) && resourcePath.length > 0
      ? `/${resourcePath.join("/")}`
      : undefined;

  return NextResponse.json(
    buildOAuthProtectedResourceMetadata(origin, joinedPath),
    {
      status: 200,
      headers: CORS_HEADERS,
    }
  );
}
