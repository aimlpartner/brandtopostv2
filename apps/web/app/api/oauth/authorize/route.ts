import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import { OAuthAuthorizeRequestSchema } from "@brandtopost/contracts";
import {
  isAllowedMcpRedirectUri,
  issueMcpAuthorizationCodeWorkflow,
} from "@brandtopost/core";
import {
  findMcpOAuthClient,
  hydrateByPublicTokenOrMcpFromPostgres,
  hydrateWorkspaceFromPostgres,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders, type AuthenticatedSessionUser } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "../../../../lib/session";

const OAUTH_CONSENT_CSRF_TTL_MS = 15 * 60 * 1000;

function getOAuthConsentCsrfSecret(): string {
  const env = getEnv();
  return (
    env.SUPABASE_SERVICE_ROLE_KEY ??
    env.LIVEKIT_API_SECRET ??
    "btp_oauth_consent_csrf_dev_secret"
  );
}

export function issueOAuthConsentCsrfToken(input: {
  userId: string;
  workspaceId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  nowMs?: number;
}): string {
  const issuedAtMs = input.nowMs ?? Date.now();
  const payload = JSON.stringify({
    u: input.userId,
    w: input.workspaceId,
    c: input.clientId,
    r: input.redirectUri,
    ch: input.codeChallenge,
    iat: issuedAtMs,
  });
  const payloadB64 = Buffer.from(payload, "utf-8").toString("base64url");
  const sig = createHmac("sha256", getOAuthConsentCsrfSecret())
    .update(`btp_oauth_csrf.${payloadB64}`)
    .digest("base64url");
  return `btp_oauth_csrf.${payloadB64}.${sig}`;
}

function verifyOAuthConsentCsrfToken(input: {
  rawToken: string | undefined;
  userId: string;
  workspaceId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  nowMs?: number;
}): boolean {
  if (!input.rawToken) return false;
  const parts = input.rawToken.split(".");
  if (parts.length !== 3 || parts[0] !== "btp_oauth_csrf") {
    return false;
  }
  const payloadB64 = parts[1] ?? "";
  const providedSig = parts[2] ?? "";
  const expectedSig = createHmac("sha256", getOAuthConsentCsrfSecret())
    .update(`btp_oauth_csrf.${payloadB64}`)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.byteLength !== b.byteLength || !timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8")
    ) as {
      u?: string;
      w?: string;
      c?: string;
      r?: string;
      ch?: string;
      iat?: number;
    };
    const nowMs = input.nowMs ?? Date.now();
    if (
      typeof parsed.iat !== "number" ||
      nowMs - parsed.iat > OAUTH_CONSENT_CSRF_TTL_MS ||
      parsed.iat > nowMs + 60_000
    ) {
      return false;
    }
    return (
      parsed.u === input.userId &&
      parsed.w === input.workspaceId &&
      parsed.c === input.clientId &&
      parsed.r === input.redirectUri &&
      parsed.ch === input.codeChallenge
    );
  } catch {
    return false;
  }
}

function isSameOriginPostRequest(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }
  const env = getEnv();
  const allowedOrigins = new Set<string>([request.nextUrl.origin]);
  for (const candidate of [env.NEXT_PUBLIC_APP_URL, env.MCP_BASE_URL]) {
    try {
      allowedOrigins.add(new URL(candidate).origin);
    } catch {
      // Ignore malformed env fallback
    }
  }
  const forwardedHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (forwardedHost) {
    const proto = request.headers.get("x-forwarded-proto") ?? "https";
    allowedOrigins.add(`${proto}://${forwardedHost}`);
  }
  return allowedOrigins.has(originHeader);
}

async function resolveRequestUser(
  request: NextRequest
): Promise<AuthenticatedSessionUser | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const verified = await getProviders().auth.verifySessionToken(token);
  if (!verified) return null;
  const hydrated = await hydrateWorkspaceFromPostgres(
    verified.workspaceId,
    verified
  );
  return hydrated ?? verified;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function extractAuthorizeParams(url: URL): Record<string, string | undefined> {
  return {
    response_type: url.searchParams.get("response_type") ?? undefined,
    client_id: url.searchParams.get("client_id") ?? undefined,
    redirect_uri: url.searchParams.get("redirect_uri") ?? undefined,
    code_challenge: url.searchParams.get("code_challenge") ?? undefined,
    code_challenge_method:
      url.searchParams.get("code_challenge_method") ?? undefined,
    state: url.searchParams.get("state") ?? undefined,
    scope: url.searchParams.get("scope") ?? undefined,
  };
}

export async function GET(request: NextRequest) {
  return withCorrelationContext({ actor: "oauth:authorize" }, async () => {
    const rawParams = extractAuthorizeParams(request.nextUrl);
    const validated = OAuthAuthorizeRequestSchema.safeParse(rawParams);
    if (!validated.success) {
      return NextResponse.json(
        {
          error: "invalid_request",
          error_description:
            "OAuth 2.1 PKCE requires response_type=code, valid redirect_uri, code_challenge (>=43 chars), and code_challenge_method=S256.",
        },
        { status: 400 }
      );
    }

    const user = await resolveRequestUser(request);
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set(
        "next",
        `${request.nextUrl.pathname}${request.nextUrl.search}`
      );
      return NextResponse.redirect(loginUrl, 302);
    }

    await hydrateByPublicTokenOrMcpFromPostgres({
      mcpClientId: validated.data.client_id,
    });

    const registered = findMcpOAuthClient(validated.data.client_id);
    if (registered) {
      if (!registered.redirectUris.includes(validated.data.redirect_uri)) {
        return NextResponse.json(
          {
            error: "invalid_redirect_uri",
            error_description:
              "redirect_uri does not match registered redirect_uris for this client_id.",
          },
          { status: 400 }
        );
      }
    } else if (!isAllowedMcpRedirectUri(validated.data.redirect_uri)) {
      return NextResponse.json(
        {
          error: "invalid_redirect_uri",
          error_description:
            "Unregistered MCP client redirect_uri must use https://, localhost loopback, or a desktop app scheme.",
        },
        { status: 400 }
      );
    }

    const clientLabel =
      registered?.clientName ?? `MCP Client (${validated.data.client_id})`;
    const csrfToken = issueOAuthConsentCsrfToken({
      userId: user.userId,
      workspaceId: user.workspaceId,
      clientId: validated.data.client_id,
      redirectUri: validated.data.redirect_uri,
      codeChallenge: validated.data.code_challenge,
    });

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Authorize ${escapeHtml(clientLabel)} · BrandToPost MCP</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #F7F6F2; color: #121210; font-family: Inter, -apple-system, sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { width: 100%; max-width: 440px; background: #FFFFFF; border: 1px solid #E2E0D8; border-radius: 16px; padding: 28px; box-shadow: 0 4px 20px rgba(18,18,16,0.04); }
    .eyebrow { font-family: monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #134E8E; font-weight: 600; }
    h1 { font-size: 20px; font-weight: 600; margin-top: 8px; line-height: 1.3; }
    .sub { font-size: 13px; color: #7A7872; margin-top: 6px; line-height: 1.5; }
    .perms { margin-top: 20px; border-top: 1px solid #E2E0D8; border-bottom: 1px solid #E2E0D8; padding: 14px 0; font-size: 12.5px; color: #4A4945; display: flex; flex-direction: column; gap: 10px; }
    .perm-row { display: flex; gap: 8px; align-items: flex-start; }
    .ok { color: #047857; font-weight: 700; }
    .warn { color: #B45309; font-weight: 700; }
    .actions { margin-top: 22px; display: flex; gap: 10px; }
    button { flex: 1; padding: 10px 14px; border-radius: 10px; font-size: 13px; font-weight: 500; cursor: pointer; border: 1px solid #E2E0D8; background: #FFFFFF; color: #121210; }
    button.primary { background: #121210; color: #F7F6F2; border-color: #121210; }
    button.primary:hover { background: #134E8E; border-color: #134E8E; }
  </style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">OAuth 2.1 + PKCE (S256)</div>
    <h1>Connect ${escapeHtml(clientLabel)} to BrandToPost</h1>
    <p class="sub">Signed in as <strong>${escapeHtml(user.fullName)}</strong> (${escapeHtml(user.email)})</p>
    <div class="perms">
      <div class="perm-row"><span class="ok">✓</span><span>Read your My Brain chapters, Brand DNA, and LinkedIn analytics</span></div>
      <div class="perm-row"><span class="ok">✓</span><span>Create anti-slop LinkedIn drafts and safe Planned calendar slots</span></div>
      <div class="perm-row"><span class="warn">!</span><span>Never publishes live or deletes without your explicit confirmation</span></div>
    </div>
    <form method="POST" action="/api/oauth/authorize">
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}" />
      <input type="hidden" name="response_type" value="code" />
      <input type="hidden" name="client_id" value="${escapeHtml(validated.data.client_id)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(validated.data.redirect_uri)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(validated.data.code_challenge)}" />
      <input type="hidden" name="code_challenge_method" value="S256" />
      <input type="hidden" name="state" value="${escapeHtml(validated.data.state ?? "")}" />
      <input type="hidden" name="scope" value="${escapeHtml(validated.data.scope ?? "")}" />
      <div class="actions">
        <button type="submit" name="decision" value="deny">Cancel</button>
        <button type="submit" name="decision" value="approve" class="primary">Approve &amp; Connect</button>
      </div>
    </form>
  </main>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  });
}

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "oauth:authorize_post" }, async () => {
    if (!isSameOriginPostRequest(request)) {
      return NextResponse.json(
        {
          error: "invalid_origin",
          error_description: "Cross-origin OAuth consent submission blocked.",
        },
        { status: 403 }
      );
    }

    const user = await resolveRequestUser(request);
    if (!user) {
      return NextResponse.json(
        { error: "unauthorized", error_description: "Session required." },
        { status: 401 }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    const rawFields: Record<string, string | undefined> = {};

    if (contentType.includes("application/json")) {
      const json = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      for (const [k, v] of Object.entries(json)) {
        if (typeof v === "string" && v.length > 0) {
          rawFields[k] = v;
        }
      }
    } else {
      const formData = await request.formData();
      formData.forEach((value, key) => {
        if (typeof value === "string" && value.length > 0) {
          rawFields[key] = value;
        }
      });
    }

    const validated = OAuthAuthorizeRequestSchema.safeParse(rawFields);
    if (!validated.success) {
      return NextResponse.json(
        {
          error: "invalid_request",
          error_description:
            "OAuth 2.1 PKCE requires response_type=code, valid redirect_uri, code_challenge (>=43 chars), and code_challenge_method=S256.",
        },
        { status: 400 }
      );
    }

    const csrfValid = verifyOAuthConsentCsrfToken({
      rawToken: rawFields.csrf_token,
      userId: user.userId,
      workspaceId: user.workspaceId,
      clientId: validated.data.client_id,
      redirectUri: validated.data.redirect_uri,
      codeChallenge: validated.data.code_challenge,
    });
    if (!csrfValid) {
      return NextResponse.json(
        {
          error: "invalid_csrf_token",
          error_description:
            "Consent form CSRF verification failed or expired. Reload the authorization page and try again.",
        },
        { status: 403 }
      );
    }

    await hydrateByPublicTokenOrMcpFromPostgres({
      mcpClientId: validated.data.client_id,
    });

    if (rawFields.decision === "deny") {
      const registered = findMcpOAuthClient(validated.data.client_id);
      const allowedDenyRedirect = registered
        ? registered.redirectUris.includes(validated.data.redirect_uri)
        : isAllowedMcpRedirectUri(validated.data.redirect_uri);
      if (allowedDenyRedirect) {
        const denyUrl = new URL(validated.data.redirect_uri);
        denyUrl.searchParams.set("error", "access_denied");
        if (validated.data.state) {
          denyUrl.searchParams.set("state", validated.data.state);
        }
        return NextResponse.redirect(denyUrl.toString(), 303);
      }
      return NextResponse.json({ error: "access_denied" }, { status: 403 });
    }

    const issued = issueMcpAuthorizationCodeWorkflow({
      rawParams: rawFields,
      workspaceId: user.workspaceId,
      userId: user.userId,
    });

    if (!issued.ok) {
      return NextResponse.json(
        { error: issued.error, error_description: issued.error_description },
        { status: 400 }
      );
    }

    return NextResponse.redirect(issued.redirectTo, 303);
  });
}
