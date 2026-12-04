import { randomUUID } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import {
  ensureFakeOnboardingJobRunnerRegistered,
  handleMcpJsonRpcRequest,
  MCP_PROTOCOL_VERSION,
} from "@brandtopost/core";
import {
  hydrateByPublicTokenOrMcpFromPostgres,
  verifyMcpAccessToken,
  type McpTokenRecord,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

function buildUnauthorizedResponse(request: NextRequest): NextResponse {
  const origin =
    request.nextUrl.origin || getEnv().MCP_BASE_URL || getEnv().NEXT_PUBLIC_APP_URL;
  const resourceMetadataUrl = `${origin.replace(/\/$/, "")}/.well-known/oauth-protected-resource`;

  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32001,
        message:
          "Unauthorized: Provide an OAuth 2.1 Bearer token obtained via /.well-known/oauth-authorization-server",
      },
    },
    {
      status: 401,
      headers: {
        ...CORS_HEADERS,
        "WWW-Authenticate": `Bearer realm="BrandToPost MCP", resource_metadata="${resourceMetadataUrl}"`,
      },
    }
  );
}

async function authenticateBearerToken(
  request: NextRequest
): Promise<McpTokenRecord | null> {
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) return null;
  await hydrateByPublicTokenOrMcpFromPostgres({ rawMcpBearerToken: rawToken });
  return verifyMcpAccessToken(rawToken);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const token = await authenticateBearerToken(request);
  if (!token) {
    return buildUnauthorizedResponse(request);
  }

  return NextResponse.json(
    {
      server: "brandtopost-mcp",
      protocolVersion: MCP_PROTOCOL_VERSION,
      status: "ok",
      workspaceId: token.workspaceId,
      clientName: token.clientName,
    },
    { status: 200, headers: CORS_HEADERS }
  );
}

export async function DELETE(request: NextRequest) {
  const token = await authenticateBearerToken(request);
  if (!token) {
    return buildUnauthorizedResponse(request);
  }
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: NextRequest) {
  const token = await authenticateBearerToken(request);
  if (!token) {
    return buildUnauthorizedResponse(request);
  }

  return withCorrelationContext(
    {
      workspaceId: token.workspaceId,
      actor: `mcp:${token.clientId}`,
    },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();

      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error" },
          },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const sessionId =
        request.headers.get("mcp-session-id") ?? `mcp_sess_${randomUUID()}`;

      if (Array.isArray(rawBody)) {
        const responses = [];
        for (const item of rawBody) {
          const out = await handleMcpJsonRpcRequest({
            token,
            rawBody: item,
          });
          if (out.kind === "response") {
            responses.push(out.body);
          }
        }
        if (responses.length === 0) {
          return new NextResponse(null, {
            status: 202,
            headers: { ...CORS_HEADERS, "Mcp-Session-Id": sessionId },
          });
        }
        return NextResponse.json(responses, {
          status: 200,
          headers: { ...CORS_HEADERS, "Mcp-Session-Id": sessionId },
        });
      }

      const out = await handleMcpJsonRpcRequest({ token, rawBody });
      if (out.kind === "notification") {
        return new NextResponse(null, {
          status: 202,
          headers: { ...CORS_HEADERS, "Mcp-Session-Id": sessionId },
        });
      }

      return NextResponse.json(out.body, {
        status: 200,
        headers: { ...CORS_HEADERS, "Mcp-Session-Id": sessionId },
      });
    }
  );
}
