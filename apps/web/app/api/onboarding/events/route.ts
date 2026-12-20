import { getEnv } from "@brandtopost/config";
import { subscribeWorkspaceRealtimeEvents } from "@brandtopost/providers";
import { connection, NextResponse } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

export async function GET() {
  await connection();
  // In serverless live mode (Vercel), process-local EventEmitter SSE streams cannot
  // receive events from separate Inngest/API lambdas and would otherwise hold a
  // function open for 60s until timeout, reconnecting every 3s forever.
  // Returning 204 No Content instructs the browser EventSource to cleanly stop
  // reconnecting per the WHATWG EventSource specification.
  if (getEnv().PROVIDERS_MODE === "live") {
    return new Response(null, {
      status: 204,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ type: "connected", workspaceId: user.workspaceId })}\n\n`
        )
      );

      cleanup = subscribeWorkspaceRealtimeEvents(user.workspaceId, (event) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          // Client disconnected
        }
      });

      closeTimer = setTimeout(() => {
        if (cleanup) cleanup();
        cleanup = null;
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }, 25_000);
    },
    cancel() {
      if (closeTimer) clearTimeout(closeTimer);
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
