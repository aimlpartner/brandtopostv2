import { getEnv } from "@brandtopost/config";
import { createLogger, withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

const logger = createLogger("api:linkedin:connect");

function sanitizeReturnTo(raw: string | null, onboardingCompleted: boolean): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return onboardingCompleted ? "/brain" : "/onboarding";
}

export async function GET(request: NextRequest) {
  return withCorrelationContext({ actor: "api:linkedin:connect" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const returnTo = sanitizeReturnTo(
      request.nextUrl.searchParams.get("returnTo"),
      user.onboardingCompleted
    );

    try {
      const env = getEnv();
      const callbackUrl = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/linkedin/callback?returnTo=${encodeURIComponent(returnTo)}`;
      const { url } = await getProviders().socialPublisher.createAuthUrl({
        workspaceId: user.workspaceId,
        redirectUri: callbackUrl,
      });

      return NextResponse.redirect(url);
    } catch (err) {
      logger.error({ err, workspaceId: user.workspaceId }, "Failed to initiate LinkedIn OAuth via bundle.social");
      const sep = returnTo.includes("?") ? "&" : "?";
      return NextResponse.redirect(
        new URL(`${returnTo}${sep}li_error=connect_failed`, request.url)
      );
    }
  });
}
