import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import { LiveKitWebhookPayloadSchema } from "@brandtopost/contracts";
import { reconcileLiveKitWebhookEvent } from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  hydrateWorkspaceFromPostgres,
} from "@brandtopost/db";
import {
  createCorrelationId,
  createLogger,
  withCorrelationContext,
} from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

const logger = createLogger("web:webhook:livekit");

function verifyLiveKitWebhookAuth(
  rawBody: string,
  secret: string | undefined,
  mode: "fake" | "live",
  providedSignature: string | null,
  providedSecret: string | null
): boolean {
  if (!secret || secret.trim().length === 0) {
    return mode === "fake";
  }

  if (providedSecret) {
    const a = Buffer.from(providedSecret);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  if (providedSignature) {
    const expectedHex = createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    const cleanSig = providedSignature.replace(/^sha256=/i, "").trim();
    const a = Buffer.from(cleanSig);
    const b = Buffer.from(expectedHex);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  return mode === "fake";
}

export async function POST(request: NextRequest) {
  const correlationId =
    request.headers.get("x-correlation-id") ?? createCorrelationId("wh_lk");

  return withCorrelationContext(
    {
      correlationId,
      actor: "webhook:livekit",
    },
    async () => {
      const env = getEnv();
      const rawBody = await request.text();

      const validAuth = verifyLiveKitWebhookAuth(
        rawBody,
        env.LIVEKIT_WEBHOOK_SECRET,
        env.PROVIDERS_MODE,
        request.headers.get("x-livekit-signature"),
        request.headers.get("x-webhook-secret")
      );

      if (!validAuth) {
        logger.warn({ correlationId }, "Rejected unauthorized LiveKit webhook");
        return NextResponse.json(
          { error: "Unauthorized LiveKit webhook signature", correlationId },
          { status: 401 }
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        return NextResponse.json(
          { error: "Malformed JSON body", correlationId },
          { status: 400 }
        );
      }

      const validated = LiveKitWebhookPayloadSchema.safeParse(parsedJson);
      if (!validated.success) {
        return NextResponse.json(
          {
            error: "Invalid LiveKit webhook payload",
            issues: validated.error.issues,
            correlationId,
          },
          { status: 400 }
        );
      }

      if (validated.data.workspaceId) {
        await hydrateWorkspaceFromPostgres(validated.data.workspaceId);
      }

      const reconciled = await reconcileLiveKitWebhookEvent(validated.data);
      await flushPendingPostgresWrites();
      logger.info(
        {
          event: validated.data.event,
          workspaceId: validated.data.workspaceId,
          deduplicated: reconciled.deduplicated,
        },
        "Processed LiveKit webhook event"
      );

      return NextResponse.json({
        received: true,
        ...reconciled,
        correlationId,
      });
    }
  );
}
