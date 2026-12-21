import { getEnv } from "@brandtopost/config";
import { deleteWorkspaceAndAccount } from "@brandtopost/db";
import { createLogger } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionUser, SESSION_COOKIE_NAME } from "@/lib/session";

const logger = createLogger("apps/web:api/account/delete");

const DeleteAccountPayloadSchema = z.object({
  confirmation: z.string().trim().min(1),
});

async function cancelStripeSubscriptionBestEffort(
  stripeSubscriptionId: string | null
): Promise<void> {
  if (!stripeSubscriptionId) return;
  const providers = getProviders();
  if (providers.mode !== "live") return;

  const secretKey = getEnv().STRIPE_SECRET_KEY;
  if (!secretKey) return;

  try {
    const res = await fetch(
      `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(
        stripeSubscriptionId
      )}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      }
    );
    if (!res.ok && res.status !== 404) {
      logger.warn(
        { stripeSubscriptionId, status: res.status },
        "Stripe subscription cancellation returned non-OK status during account deletion"
      );
    }
  } catch (err) {
    logger.warn(
      { stripeSubscriptionId, err },
      "Stripe subscription cancellation failed during account deletion"
    );
  }
}

async function handleDeleteAccount(request: NextRequest) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Not authenticated." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let parsedBody: z.infer<typeof DeleteAccountPayloadSchema>;
  try {
    const json = (await request.json()) as unknown;
    parsedBody = DeleteAccountPayloadSchema.parse(json);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Please type "DELETE" to confirm account deletion.' },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (parsedBody.confirmation.toUpperCase() !== "DELETE") {
    return NextResponse.json(
      { ok: false, error: 'Confirmation phrase must be "DELETE".' },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { stripeSubscriptionId } = await deleteWorkspaceAndAccount({
      workspaceId: user.workspaceId,
      userId: user.userId,
      email: user.email,
    });

    await Promise.allSettled([
      cancelStripeSubscriptionBestEffort(stripeSubscriptionId),
      getProviders().auth.deleteUser(user.userId),
    ]);

    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";

    const response = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );

    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 0,
    });
    response.cookies.delete("btp_pkce_verifier");
    return response;
  } catch (err) {
    logger.error(
      { workspaceId: user.workspaceId, userId: user.userId, err },
      "Account deletion failed"
    );
    return NextResponse.json(
      {
        ok: false,
        error: "Could not delete your account right now. Please try again.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleDeleteAccount(request);
}

export async function DELETE(request: NextRequest) {
  return handleDeleteAccount(request);
}
