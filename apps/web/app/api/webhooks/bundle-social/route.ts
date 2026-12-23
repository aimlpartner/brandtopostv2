import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import { BundleSocialWebhookPayloadSchema } from "@brandtopost/contracts";
import { reconcileBundleSocialWebhookEvent } from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  hydrateWorkspaceForBundleWebhookFromPostgres,
} from "@brandtopost/db";
import {
  createCorrelationId,
  createLogger,
  withCorrelationContext,
} from "@brandtopost/observability";
import { NextResponse, type NextRequest } from "next/server";

const logger = createLogger("web:webhook:bundle-social");

function verifyWebhookSecretOrSignature(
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
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return true;
    }
    return false;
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
    request.headers.get("x-correlation-id") ??
    createCorrelationId("wh_bundle");

  return withCorrelationContext(
    {
      correlationId,
      actor: "webhook:bundle_social",
    },
    async () => {
      const env = getEnv();
      const rawBody = await request.text();

      const validAuth = verifyWebhookSecretOrSignature(
        rawBody,
        env.BUNDLE_SOCIAL_WEBHOOK_SECRET,
        env.PROVIDERS_MODE,
        request.headers.get("x-bundle-signature"),
        request.headers.get("x-webhook-secret")
      );

      if (!validAuth) {
        logger.warn({ correlationId }, "Rejected unauthorized bundle.social webhook");
        return NextResponse.json(
          { error: "Unauthorized webhook signature", correlationId },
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

      const validated = BundleSocialWebhookPayloadSchema.safeParse(parsedJson);
      if (!validated.success) {
        return NextResponse.json(
          {
            error: "Invalid bundle.social webhook payload",
            issues: validated.error.issues,
            correlationId,
          },
          { status: 400 }
        );
      }

      await hydrateWorkspaceForBundleWebhookFromPostgres({
        workspaceId: validated.data.workspaceId,
        postId: validated.data.postId,
        externalPostId: validated.data.externalPostId,
      });

      const reconciled = reconcileBundleSocialWebhookEvent(validated.data);
      await flushPendingPostgresWrites();
      logger.info(
        {
          event: validated.data.event,
          externalPostId: validated.data.externalPostId,
          matched: reconciled.matched,
        },
        "Processed bundle.social webhook event"
      );

      return NextResponse.json({
        received: true,
        ...reconciled,
        correlationId,
      });
    }
  );
}
