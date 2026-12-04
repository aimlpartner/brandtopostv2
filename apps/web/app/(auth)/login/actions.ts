"use server";

import { getEnv } from "@brandtopost/config";
import { withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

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

export async function startGoogleOAuthAction(): Promise<void> {
  const oauthResult = await withCorrelationContext(
    { actor: "anonymous:login" },
    async () => {
      const appOrigin = await resolveAppOrigin();
      return getProviders().auth.createGoogleOAuthUrl({
        redirectTo: `${appOrigin}/auth/callback`,
      });
    }
  );

  if (oauthResult.pkceCodeVerifier) {
    const cookieStore = await cookies();
    cookieStore.set("btp_pkce_verifier", oauthResult.pkceCodeVerifier, {
      httpOnly: true,
      sameSite: "lax",
      secure: oauthResult.url.startsWith("https://"),
      path: "/",
      maxAge: 600,
    });
  }

  redirect(oauthResult.url);
}

export async function sendMagicLinkAction(formData: FormData): Promise<void> {
  const rawEmail = formData.get("email");
  const parsed = MagicLinkInputSchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail.trim() : "",
  });

  if (!parsed.success) {
    redirect("/login?error=invalid_email");
  }

  const destination = await withCorrelationContext(
    { actor: `anonymous:${parsed.data.email}` },
    async () => {
      const appOrigin = await resolveAppOrigin();
      const minuteBucket = Math.floor(Date.now() / 60_000);
      const idempotencyKey = `magic_link:${parsed.data.email.toLowerCase()}:${minuteBucket}`;
      const res = await getProviders().auth.sendMagicLink(
        {
          email: parsed.data.email,
          redirectTo: `${appOrigin}/auth/callback`,
        },
        idempotencyKey
      );

      if (res.previewUrl) {
        return `/login?sent=1&preview=${encodeURIComponent(res.previewUrl)}`;
      }
      return "/login?sent=1";
    }
  );

  redirect(destination);
}
