"use server";

import { getEnv } from "@brandtopost/config";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  AUTH_NEXT_COOKIE_NAME,
  sanitizeInternalRedirectPath,
} from "../../../lib/route-gate";

const MagicLinkInputSchema = z.object({
  email: z.string().email("Enter a valid email address"),
});

async function resolveAppOrigin(): Promise<string> {
  try {
    const hdrs = await headers();
    const origin = hdrs.get("origin");
    if (origin && origin.startsWith("http")) {
      return origin.replace(/\/$/, "");
    }
    const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
    if (host) {
      const proto = hdrs.get("x-forwarded-proto") ?? "http";
      return `${proto}://${host}`.replace(/\/$/, "");
    }
  } catch {
    // Fallback outside request context
  }
  return getEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
}

export async function startGoogleOAuthAction(
  formData?: FormData
): Promise<void> {
  const rawNext = formData?.get("next");
  const safeNext = sanitizeInternalRedirectPath(
    typeof rawNext === "string" ? rawNext : null
  );

  const appOrigin = await resolveAppOrigin();
  const oauthResult = await withCorrelationContext(
    { actor: "anonymous:login" },
    async () => {
      return getProviders().auth.createGoogleOAuthUrl({
        redirectTo: `${appOrigin}/auth/callback`,
      });
    }
  );

  const cookieStore = await cookies();
  if (safeNext) {
    cookieStore.set(AUTH_NEXT_COOKIE_NAME, safeNext, {
      httpOnly: true,
      sameSite: "lax",
      secure: appOrigin.startsWith("https://"),
      path: "/",
      maxAge: 600,
    });
  } else {
    cookieStore.delete(AUTH_NEXT_COOKIE_NAME);
  }

  if (oauthResult.pkceCodeVerifier) {
    cookieStore.set("btp_pkce_verifier", oauthResult.pkceCodeVerifier, {
      httpOnly: true,
      sameSite: "lax",
      secure: oauthResult.url.startsWith("https://"),
      path: "/",
      maxAge: 600,
    });
  }

  if (safeNext && oauthResult.url.includes("/login?error=google_setup")) {
    const fallbackUrl = new URL(oauthResult.url);
    fallbackUrl.searchParams.set("next", safeNext);
    redirect(`${fallbackUrl.pathname}${fallbackUrl.search}`);
  }

  redirect(oauthResult.url);
}

export async function sendMagicLinkAction(formData: FormData): Promise<void> {
  const rawEmail = formData.get("email");
  const rawNext = formData.get("next");
  const safeNext = sanitizeInternalRedirectPath(
    typeof rawNext === "string" ? rawNext : null
  );
  const nextSuffix = safeNext ? `&next=${encodeURIComponent(safeNext)}` : "";

  const parsed = MagicLinkInputSchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail.trim() : "",
  });

  if (!parsed.success) {
    redirect(`/login?error=invalid_email${nextSuffix}`);
  }

  const appOrigin = await resolveAppOrigin();
  const cookieStore = await cookies();
  if (safeNext) {
    cookieStore.set(AUTH_NEXT_COOKIE_NAME, safeNext, {
      httpOnly: true,
      sameSite: "lax",
      secure: appOrigin.startsWith("https://"),
      path: "/",
      maxAge: 1200,
    });
  } else {
    cookieStore.delete(AUTH_NEXT_COOKIE_NAME);
  }

  const destination = await withCorrelationContext(
    { actor: `anonymous:${parsed.data.email}` },
    async () => {
      const minuteBucket = Math.floor(Date.now() / 60_000);
      const idempotencyKey = `magic_link:${parsed.data.email.toLowerCase()}:${minuteBucket}:${safeNext ?? ""}`;
      const callbackUrl = safeNext
        ? `${appOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`
        : `${appOrigin}/auth/callback`;
      const res = await getProviders().auth.sendMagicLink(
        {
          email: parsed.data.email,
          redirectTo: callbackUrl,
        },
        idempotencyKey
      );

      if (res.previewUrl) {
        return `/login?sent=1&preview=${encodeURIComponent(res.previewUrl)}${nextSuffix}`;
      }
      return `/login?sent=1${nextSuffix}`;
    }
  );

  redirect(destination);
}
