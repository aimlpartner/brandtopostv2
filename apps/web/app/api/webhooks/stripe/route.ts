import { StripeWebhookPayloadSchema } from "@brandtopost/contracts";
import { reconcileStripeWebhookEventWorkflow } from "@brandtopost/core";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "webhook:stripe" }, async () => {
    const rawBody = await request.text();
    const sigHeader = request.headers.get("stripe-signature") ?? "";

    const verified = getProviders().billing.verifyWebhookSignature({
      rawBody,
      signatureHeader: sigHeader,
    });

    if (!verified) {
      return NextResponse.json(
        { error: "Invalid Stripe webhook signature" },
        { status: 401 }
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Malformed JSON webhook body" },
        { status: 400 }
      );
    }

    const validated = StripeWebhookPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      return NextResponse.json(
        {
          error: "Unsupported or invalid Stripe webhook event schema",
          issues: validated.error.issues,
        },
        { status: 400 }
      );
    }

    const result = reconcileStripeWebhookEventWorkflow(validated.data);
    return NextResponse.json(
      {
        received: true,
        ...result,
      },
      { status: 200 }
    );
  });
}
