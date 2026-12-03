import { queryWorkspaceInspirationFeedWorkflow } from "@brandtopost/core";
import { withCorrelationContext } from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSessionUser } from "../../../lib/session";

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const sp = request.nextUrl.searchParams;
      const result = queryWorkspaceInspirationFeedWorkflow(user.workspaceId, {
        q: sp.get("q") ?? undefined,
        topic: sp.get("topic") ?? "All",
        days: sp.get("days") ?? 30,
        sort: sp.get("sort") ?? "newest",
        signal: sp.get("signal") ?? undefined,
        followingOnly: sp.get("followingOnly") ?? false,
      });

      return NextResponse.json(result, { status: 200 });
    }
  );
}
