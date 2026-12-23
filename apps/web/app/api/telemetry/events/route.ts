import { TelemetryBatchInputSchema } from "@brandtopost/contracts";
import {
  flushPendingTelemetryWrites,
  recordProductEventsBatch,
  touchUserLastSeen,
} from "@brandtopost/db";
import type { NextRequest } from "next/server";
import { getVerifiedSessionCookieUser } from "@/lib/session";

export async function POST(request: NextRequest) {
  try {
    const user = await getVerifiedSessionCookieUser();
    if (!user) {
      return new Response(null, { status: 204 });
    }

    const raw = await request.json().catch(() => null);
    const parsed = TelemetryBatchInputSchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json(
        { ok: false, error: "Invalid telemetry batch" },
        { status: 400 }
      );
    }

    void touchUserLastSeen(user.userId);
    const res = await recordProductEventsBatch({
      workspaceId: user.workspaceId,
      userId: user.userId,
      events: parsed.data.events,
    });
    await flushPendingTelemetryWrites();

    return Response.json({ ok: true, accepted: res.accepted });
  } catch {
    // Non-blocking safeguard: telemetry endpoints must never fail user UX loudly
    return Response.json({ ok: true, accepted: 0 });
  }
}
