import { bootstrapFakeWorkspace } from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME } from "@/lib/session";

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

    const { sessionToken, user } =
      await getProviders().auth.exchangeCodeForSession({
        code: parsed.data.code,
      });

    const ws = bootstrapFakeWorkspace({
      workspaceId: user.workspaceId,
      ownerUserId: user.userId,
      fullName: user.fullName,
    });
    const onboardingCompleted = user.onboardingCompleted || ws.onboardingCompleted;

    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";
    const destination = onboardingCompleted ? "/posts" : "/onboarding";
    const response = NextResponse.redirect(new URL(destination, request.url));
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return response;
  });
}
