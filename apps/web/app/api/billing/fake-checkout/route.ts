import { getEnv } from "@brandtopost/config";
import { PaidPlanTierSchema } from "@brandtopost/contracts";
import { applyWorkspacePlanTierWorkflow } from "@brandtopost/core";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "../../../../lib/session";

export async function GET(request: NextRequest) {
  if (getEnv().PROVIDERS_MODE !== "fake") {
    return NextResponse.json(
      { error: "Fake checkout route is only enabled in PROVIDERS_MODE=fake" },
      { status: 404 }
    );
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = token
    ? await getProviders().auth.verifySessionToken(token)
    : null;

  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const rawPlan = request.nextUrl.searchParams.get("plan") ?? "pro";
      const parsedPlan = PaidPlanTierSchema.safeParse(rawPlan);
      const targetPlan = parsedPlan.success ? parsedPlan.data : "pro";

      applyWorkspacePlanTierWorkflow({
        workspaceId: user.workspaceId,
        plan: targetPlan,
        stripeCustomerId: `cus_fake_${user.workspaceId.slice(0, 8)}`,
        stripeSubscriptionId: `sub_fake_${user.workspaceId.slice(0, 8)}_${targetPlan}`,
        actor: `user:${user.userId}:fake_checkout`,
      });

      return NextResponse.redirect(
        new URL(`/analytics?billing=${targetPlan}`, request.url)
      );
    }
  );
}
