import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import type { PaidPlanTier } from "@brandtopost/contracts";
import { classifyHttpStatus, withTimeoutAndRetry } from "./errors";
import type { BillingPort } from "./ports";

export function verifyStripeWebhookSignatureHeader(input: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
  toleranceSec?: number;
  nowEpochSec?: number;
}): boolean {
  if (!input.signatureHeader || !input.webhookSecret) {
    return false;
  }

  const parts = input.signatureHeader.split(",").map((s) => s.trim());
  let timestampStr: string | null = null;
  const v1Candidates: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === "t") {
      timestampStr = val;
    } else if (key === "v1" && val.length > 0) {
      v1Candidates.push(val);
    }
  }

  if (!timestampStr || v1Candidates.length === 0) {
    return false;
  }

  const tsNum = Number.parseInt(timestampStr, 10);
  if (Number.isNaN(tsNum) || tsNum <= 0) {
    return false;
  }

  const tolerance = input.toleranceSec ?? 300;
  const nowSec = input.nowEpochSec ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > tolerance) {
    return false;
  }

  const signedPayload = `${tsNum}.${input.rawBody}`;
  const expectedHex = createHmac("sha256", input.webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  return v1Candidates.some((candidate) => {
    const candBuf = Buffer.from(candidate, "utf8");
    return (
      candBuf.byteLength === expectedBuf.byteLength &&
      timingSafeEqual(candBuf, expectedBuf)
    );
  });
}

export function buildStripeSignatureHeaderForTests(input: {
  rawBody: string;
  webhookSecret: string;
  timestampSec?: number;
}): string {
  const ts = input.timestampSec ?? Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", input.webhookSecret)
    .update(`${ts}.${input.rawBody}`, "utf8")
    .digest("hex");
  return `t=${ts},v1=${v1}`;
}

export class StripeBillingAdapter implements BillingPort {
  async createCheckoutSession(
    input: {
      workspaceId: string;
      ownerEmail: string;
      plan: PaidPlanTier;
      successUrl: string;
      cancelUrl: string;
      stripeCustomerId?: string | null;
    },
    idempotencyKey: string
  ): Promise<{ sessionId: string; checkoutUrl: string }> {
    const env = getEnv();
    const priceId = env.STRIPE_PRO_PRICE_ID ?? "price_pro_live";

    const form = new URLSearchParams();
    form.set("mode", "subscription");
    form.set("success_url", input.successUrl);
    form.set("cancel_url", input.cancelUrl);
    form.set("client_reference_id", input.workspaceId);
    form.set("line_items[0][price]", priceId);
    form.set("line_items[0][quantity]", "1");
    form.set("metadata[workspaceId]", input.workspaceId);
    form.set("metadata[plan]", input.plan);
    form.set("subscription_data[metadata][workspaceId]", input.workspaceId);
    form.set("subscription_data[metadata][plan]", input.plan);

    if (input.stripeCustomerId) {
      form.set("customer", input.stripeCustomerId);
    } else {
      form.set("customer_email", input.ownerEmail);
    }

    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.STRIPE_SECRET_KEY ?? ""}`,
            "Content-Type": "application/x-www-form-urlencoded",
            "Idempotency-Key": idempotencyKey,
          },
          body: form.toString(),
          signal,
        });

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "stripe_checkout");
        }

        const json = (await res.json()) as { id: string; url: string };
        return {
          sessionId: json.id,
          checkoutUrl: json.url,
        };
      },
      {
        operationName: "stripe_create_checkout_session",
        timeoutMs: 8000,
      }
    );
  }

  async createCustomerPortalSession(input: {
    workspaceId: string;
    stripeCustomerId: string;
    returnUrl: string;
  }): Promise<{ portalUrl: string }> {
    const env = getEnv();
    const form = new URLSearchParams();
    form.set("customer", input.stripeCustomerId);
    form.set("return_url", input.returnUrl);

    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(
          "https://api.stripe.com/v1/billing_portal/sessions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.STRIPE_SECRET_KEY ?? ""}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: form.toString(),
            signal,
          }
        );

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "stripe_portal");
        }

        const json = (await res.json()) as { url: string };
        return { portalUrl: json.url };
      },
      {
        operationName: "stripe_create_portal_session",
        timeoutMs: 8000,
      }
    );
  }

  verifyWebhookSignature(input: {
    rawBody: string;
    signatureHeader: string;
    toleranceSec?: number;
    nowEpochSec?: number;
  }): boolean {
    const secret = getEnv().STRIPE_WEBHOOK_SECRET ?? "";
    return verifyStripeWebhookSignatureHeader({
      rawBody: input.rawBody,
      signatureHeader: input.signatureHeader,
      webhookSecret: secret,
      toleranceSec: input.toleranceSec,
      nowEpochSec: input.nowEpochSec,
    });
  }
}
