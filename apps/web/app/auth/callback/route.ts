import {
  bootstrapFakeWorkspace,
  hydrateWorkspaceFromPostgres,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  AUTH_NEXT_COOKIE_NAME,
  sanitizeInternalRedirectPath,
} from "../../../lib/route-gate";
import { SESSION_COOKIE_NAME } from "../../../lib/session";

const CallbackQuerySchema = z.object({
  code: z.string().min(1),
});

export async function GET(request: NextRequest) {
  return withCorrelationContext({ actor: "auth:callback" }, async () => {
    const parsed = CallbackQuerySchema.safeParse({
      code: request.nextUrl.searchParams.get("code") ?? "",
    });

    if (!parsed.success) {
      return NextResponse.redirect(
        new URL("/login?error=missing_code", request.url)
      );
    }

    const providers = getProviders();
    const pkceVerifier = request.cookies.get("btp_pkce_verifier")?.value;
    const { sessionToken: initialToken, user } =
      await providers.auth.exchangeCodeForSession({
        code: parsed.data.code,
        pkceCodeVerifier: pkceVerifier,
      });

    const ws = bootstrapFakeWorkspace({
      workspaceId: user.workspaceId,
      ownerUserId: user.userId,
      fullName: user.fullName,
    });

    const hydrated = await hydrateWorkspaceFromPostgres(user.workspaceId, {
      ...user,
      onboardingCompleted: user.onboardingCompleted || ws.onboardingCompleted,
      onboardingStep: ws.onboardingStep,
    });

    const effectiveUser = hydrated ?? {
      ...user,
      onboardingCompleted: user.onboardingCompleted || ws.onboardingCompleted,
      onboardingStep: ws.onboardingStep,
    };

    const finalToken =
      effectiveUser.onboardingCompleted !== user.onboardingCompleted ||
      effectiveUser.onboardingStep !== user.onboardingStep
        ? await providers.auth.issueSessionTokenForUser(effectiveUser)
        : initialToken;

    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";
    const safeNext =
      sanitizeInternalRedirectPath(request.nextUrl.searchParams.get("next")) ??
      sanitizeInternalRedirectPath(
        request.cookies.get(AUTH_NEXT_COOKIE_NAME)?.value
      );
    const defaultDestination = effectiveUser.onboardingCompleted
      ? "/posts"
      : "/onboarding";
    const destination = safeNext ?? defaultDestination;
    const response = NextResponse.redirect(new URL(destination, request.url));
    response.cookies.set(SESSION_COOKIE_NAME, finalToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    response.cookies.delete("btp_pkce_verifier");
    response.cookies.delete(AUTH_NEXT_COOKIE_NAME);
    return response;
  });
}
