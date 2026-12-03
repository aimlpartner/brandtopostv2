import { getEnv } from "@brandtopost/config";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

export async function GET(request: NextRequest) {
  return withCorrelationContext({ actor: "api:linkedin:connect" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const env = getEnv();
    const { url } = await getProviders().socialPublisher.createAuthUrl({
      workspaceId: user.workspaceId,
      redirectUri: `${env.NEXT_PUBLIC_APP_URL}/api/linkedin/callback`,
    });

    return NextResponse.redirect(url);
  });
}
