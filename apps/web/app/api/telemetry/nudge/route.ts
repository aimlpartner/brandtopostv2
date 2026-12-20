import {
  evaluateContextualNudgeForWorkspace,
  recordNudgeInteractionWorkflow,
} from "@brandtopost/core";
import { flushPendingTelemetryWrites } from "@brandtopost/db";
import type { NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentSessionUser();
    if (!user) {
      return Response.json({ nudge: null });
    }

    const path =
      request.nextUrl.searchParams.get("path")?.slice(0, 160) || "/posts";
    const sessionId =
      request.nextUrl.searchParams.get("sessionId")?.slice(0, 80) ||
      "sess_default";

    const nudge = await evaluateContextualNudgeForWorkspace({
      workspaceId: user.workspaceId,
      userId: user.userId,
      path,
      sessionId,
    });
    await flushPendingTelemetryWrites();

    return Response.json({ nudge });
  } catch {
    return Response.json({ nudge: null });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentSessionUser();
    if (!user) {
      return new Response(null, { status: 204 });
    }

    const raw = (await request.json().catch(() => null)) as {
      deliveryId?: string;
      action?: string;
      sessionId?: string;
      path?: string;
    } | null;

    if (!raw || typeof raw !== "object") {
      return Response.json({ ok: false }, { status: 400 });
    }

    await recordNudgeInteractionWorkflow({
      workspaceId: user.workspaceId,
      userId: user.userId,
      sessionId: typeof raw.sessionId === "string" ? raw.sessionId : "sess_default",
      path: typeof raw.path === "string" ? raw.path : "/posts",
      rawInput: {
        deliveryId: raw.deliveryId,
        action: raw.action,
      },
    });

    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 200 });
  }
}
