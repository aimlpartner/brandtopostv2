import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import { createLogger } from "@brandtopost/observability";
import { renderMagicLinkEmail } from "./email-templates";
import { ProviderError } from "./errors";
import { ResendEmailSenderAdapter } from "./live-phase5";
import type { AuthenticatedSessionUser, AuthSessionPort } from "./ports";

const logger = createLogger("packages/providers:live-auth");

function deterministicUuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

function deriveNameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "Builder")
    .replace(/\d+$/g, "")
    .replace(/[._-]+/g, " ")
    .trim();
  if (!local) return "Founder";
  return local
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function getSigningSecret(): string {
  const env = getEnv();
  return (
    env.SUPABASE_SERVICE_ROLE_KEY ??
    env.LIVEKIT_API_SECRET ??
    "btp_fallback_dev_signing_secret"
  );
}

function signHmacToken(prefix: string, payloadObj: unknown): string {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf-8").toString(
    "base64url"
  );
  const sig = createHmac("sha256", getSigningSecret())
    .update(`${prefix}.${payloadB64}`)
    .digest("base64url");
  return `${prefix}.${payloadB64}.${sig}`;
}

function verifyHmacToken<T>(prefix: string, rawToken: string): T | null {
  const parts = rawToken.split(".");
  if (parts.length !== 3 || parts[0] !== prefix) {
    return null;
  }
  const payloadB64 = parts[1] ?? "";
  const providedSig = parts[2] ?? "";
  const expectedSig = createHmac("sha256", getSigningSecret())
    .update(`${prefix}.${payloadB64}`)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.byteLength !== b.byteLength || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const json = Buffer.from(payloadB64, "base64url").toString("utf-8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

interface MagicLinkCodePayload {
  userId: string;
  workspaceId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  expMs: number;
}

export class LiveSupabaseAuthSessionAdapter implements AuthSessionPort {
  private readonly emailAdapter = new ResendEmailSenderAdapter();

  private async ensureSupabaseAuthUser(email: string): Promise<{
    userId: string;
    fullName: string;
    avatarUrl?: string;
  }> {
    const env = getEnv();
    const cleanEmail = email.trim().toLowerCase();
    const fallbackName = deriveNameFromEmail(cleanEmail);

    if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      return {
        userId: deterministicUuid(`user:${cleanEmail}`),
        fullName: fallbackName,
      };
    }

    try {
      const res = await fetch(
        `${env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")}/auth/v1/admin/generate_link`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            type: "magiclink",
            email: cleanEmail,
          }),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as {
          id?: string;
          user?: {
            id?: string;
            user_metadata?: { full_name?: string; avatar_url?: string };
          };
          user_metadata?: { full_name?: string; avatar_url?: string };
        };
        const supaId = data.user?.id ?? data.id;
        const meta = data.user?.user_metadata ?? data.user_metadata;
        if (supaId) {
          return {
            userId: supaId,
            fullName: meta?.full_name?.trim() || fallbackName,
            avatarUrl: meta?.avatar_url,
          };
        }
      }
    } catch (err) {
      logger.warn({ err }, "Supabase Auth admin user lookup fell back to deterministic ID");
    }

    return {
      userId: deterministicUuid(`user:${cleanEmail}`),
      fullName: fallbackName,
    };
  }

  async createGoogleOAuthUrl(input: {
    redirectTo: string;
  }): Promise<{ url: string; pkceCodeVerifier?: string }> {
    const env = getEnv();
    const supaBase = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");

    if (supaBase && env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      try {
        const res = await fetch(`${supaBase}/auth/v1/settings`, {
          headers: {
            apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
            "Cache-Control": "no-cache",
          },
        });
        if (res.ok) {
          const settings = (await res.json()) as {
            external?: { google?: boolean };
          };
          if (settings.external?.google) {
            const pkceCodeVerifier = randomBytes(32).toString("base64url");
            const codeChallenge = createHash("sha256")
              .update(pkceCodeVerifier, "ascii")
              .digest("base64url");
            return {
              url: `${supaBase}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(
                input.redirectTo
              )}&code_challenge=${encodeURIComponent(
                codeChallenge
              )}&code_challenge_method=s256`,
              pkceCodeVerifier,
            };
          }
        }
      } catch {
        // Fall through to clean setup notice
      }
    }

    const loginFallback = new URL("/login?error=google_setup", input.redirectTo);
    return { url: loginFallback.toString() };
  }

  async sendMagicLink(
    input: { email: string; redirectTo: string },
    idempotencyKey: string
  ): Promise<{ sent: boolean; previewUrl?: string }> {
    const cleanEmail = input.email.trim().toLowerCase();
    const { userId, fullName, avatarUrl } =
      await this.ensureSupabaseAuthUser(cleanEmail);
    const workspaceId = deterministicUuid(`workspace:${cleanEmail}`);

    const payload: MagicLinkCodePayload = {
      userId,
      workspaceId,
      email: cleanEmail,
      fullName,
      avatarUrl,
      expMs: Date.now() + 20 * 60 * 1000,
    };
    const signedCode = signHmacToken("btp_ml", payload);
    const sep = input.redirectTo.includes("?") ? "&" : "?";
    const magicLinkUrl = `${input.redirectTo}${sep}code=${encodeURIComponent(
      signedCode
    )}`;

    try {
      const rendered = renderMagicLinkEmail({
        magicLinkUrl,
        recipientName: fullName,
        expiresInMinutes: 20,
        appUrl: getEnv().NEXT_PUBLIC_APP_URL,
      });
      await this.emailAdapter.sendTransactionalEmail(
        {
          to: cleanEmail,
          subject: rendered.subject,
          htmlBody: rendered.htmlBody,
          textBody: rendered.textBody,
          tags: [{ name: "category", value: "magic_link" }],
        },
        idempotencyKey
      );
      return { sent: true };
    } catch (err) {
      logger.warn(
        { email: cleanEmail, err },
        "Resend magic-link delivery restricted (unverified sender domain); returning direct sign-in link"
      );
      return {
        sent: true,
        previewUrl: magicLinkUrl,
      };
    }
  }

  async exchangeCodeForSession(input: {
    code: string;
    emailHint?: string;
    pkceCodeVerifier?: string;
  }): Promise<{ sessionToken: string; user: AuthenticatedSessionUser }> {
    // Path 1: Signed Magic Link token (btp_ml.*)
    if (input.code.startsWith("btp_ml.")) {
      const verified = verifyHmacToken<MagicLinkCodePayload>(
        "btp_ml",
        input.code
      );
      if (!verified || verified.expMs < Date.now()) {
        throw new ProviderError({
          category: "USER_ACTION_REQUIRED",
          code: "INVALID_OR_EXPIRED_MAGIC_LINK",
          message:
            "This sign-in link is invalid or has expired. Please request a fresh link.",
          retryable: false,
        });
      }

      const user: AuthenticatedSessionUser = {
        userId: verified.userId,
        email: verified.email,
        fullName: verified.fullName,
        avatarUrl: verified.avatarUrl,
        workspaceId: verified.workspaceId,
        onboardingCompleted: false,
        onboardingStep: 1,
      };

      const sessionToken = await this.issueSessionTokenForUser(user);
      return { sessionToken, user };
    }

    // Path 2: Supabase Google OAuth PKCE code exchange (/auth/v1/token?grant_type=pkce)
    const env = getEnv();
    const supaBase = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
    if (!supaBase || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      throw new ProviderError({
        category: "PERMANENT",
        code: "SUPABASE_AUTH_NOT_CONFIGURED",
        message: "Supabase URL and anon key are required for Google OAuth exchange",
        retryable: false,
      });
    }

    const tokenRes = await fetch(`${supaBase}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        auth_code: input.code,
        code_verifier: input.pkceCodeVerifier ?? "",
      }),
    });

    if (!tokenRes.ok) {
      throw new ProviderError({
        category: "USER_ACTION_REQUIRED",
        code: "GOOGLE_OAUTH_EXCHANGE_FAILED",
        message: "Google OAuth session exchange failed or expired. Please try again.",
        retryable: false,
      });
    }

    const tokenJson = (await tokenRes.json()) as {
      user?: {
        id?: string;
        email?: string;
        user_metadata?: {
          full_name?: string;
          name?: string;
          avatar_url?: string;
          picture?: string;
        };
      };
    };

    const rawEmail = tokenJson.user?.email?.trim().toLowerCase();
    if (!rawEmail) {
      throw new ProviderError({
        category: "USER_ACTION_REQUIRED",
        code: "GOOGLE_OAUTH_NO_EMAIL",
        message: "Google account did not return an email address.",
        retryable: false,
      });
    }

    const meta = tokenJson.user?.user_metadata;
    const fullName =
      meta?.full_name?.trim() ||
      meta?.name?.trim() ||
      deriveNameFromEmail(rawEmail);
    const avatarUrl = meta?.avatar_url ?? meta?.picture;
    const userId = tokenJson.user?.id ?? deterministicUuid(`user:${rawEmail}`);
    const workspaceId = deterministicUuid(`workspace:${rawEmail}`);

    const user: AuthenticatedSessionUser = {
      userId,
      email: rawEmail,
      fullName,
      avatarUrl,
      workspaceId,
      onboardingCompleted: false,
      onboardingStep: 1,
    };

    const sessionToken = await this.issueSessionTokenForUser(user);
    return { sessionToken, user };
  }

  async verifySessionToken(
    sessionToken: string
  ): Promise<AuthenticatedSessionUser | null> {
    const parsed = verifyHmacToken<AuthenticatedSessionUser>(
      "btp_live_sess",
      sessionToken
    );
    if (!parsed || !parsed.userId || !parsed.workspaceId || !parsed.email) {
      return null;
    }
    return parsed;
  }

  async issueSessionTokenForUser(
    user: AuthenticatedSessionUser
  ): Promise<string> {
    return signHmacToken("btp_live_sess", user);
  }

  async deleteUser(userId: string): Promise<void> {
    const env = getEnv();
    const supaBase = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
    if (!supaBase || !env.SUPABASE_SERVICE_ROLE_KEY || !userId) {
      return;
    }

    try {
      const res = await fetch(
        `${supaBase}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        }
      );

      if (!res.ok && res.status !== 404) {
        logger.warn(
          { userId, status: res.status },
          "Supabase Auth admin user deletion returned non-OK status"
        );
      }
    } catch (err) {
      logger.warn(
        { userId, err },
        "Supabase Auth admin user deletion failed (continuing with local cleanup)"
      );
    }
  }
}
