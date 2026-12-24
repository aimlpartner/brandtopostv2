import { z } from "zod";

const optionalNonEmpty = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().min(1).optional()
);

const optionalUrl = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().url().optional()
);

const LIVE_REQUIRED_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "DATABASE_URL",
  "DIRECT_DATABASE_URL",
  "BUNDLE_SOCIAL_API_KEY",
  "BUNDLE_SOCIAL_ORG_ID",
  "BUNDLE_SOCIAL_WEBHOOK_SECRET",
  "GEMINI_API_KEY",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_BROWSER_RUN_API_TOKEN",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
  "APIFY_API_TOKEN",
  "APIFY_LINKEDIN_POSTS_ACTOR_ID",
  "LIVEKIT_URL",
  "LIVEKIT_API_KEY",
  "LIVEKIT_API_SECRET",
  "LIVEKIT_US_SIP_TRUNK_ID",
  "LIVEKIT_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRO_PRICE_ID",
] as const;

export const EnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PROVIDERS_MODE: z.enum(["fake", "live"]).default("fake"),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
    MCP_BASE_URL: z.string().url().default("http://localhost:3000"),

    // 1. Supabase
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmpty,
    SUPABASE_SERVICE_ROLE_KEY: optionalNonEmpty,
    DATABASE_URL: optionalNonEmpty,
    DIRECT_DATABASE_URL: optionalNonEmpty,

    // 2. Inngest v3 (Durable Background Jobs & Cron)
    INNGEST_EVENT_KEY: optionalNonEmpty,
    INNGEST_SIGNING_KEY: optionalNonEmpty,
    INNGEST_APP_ID: z
      .preprocess(
        (val) =>
          typeof val === "string" && val.trim() === "" ? undefined : val,
        z.string().min(1).default("brandtopost")
      ),
    INNGEST_DEV: optionalNonEmpty,
    INNGEST_BASE_URL: optionalUrl,

    // 3. bundle.social
    BUNDLE_SOCIAL_API_KEY: optionalNonEmpty,
    BUNDLE_SOCIAL_ORG_ID: optionalNonEmpty,
    BUNDLE_SOCIAL_WEBHOOK_SECRET: optionalNonEmpty,

    // 4. Google Gemini API (1 Unified Key)
    GEMINI_API_KEY: optionalNonEmpty,

    // 5. Cloudflare Browser Run + R2 Storage
    CLOUDFLARE_ACCOUNT_ID: optionalNonEmpty,
    CLOUDFLARE_BROWSER_RUN_API_TOKEN: optionalNonEmpty,
    R2_ACCESS_KEY_ID: optionalNonEmpty,
    R2_SECRET_ACCESS_KEY: optionalNonEmpty,
    R2_BUCKET_NAME: z
      .preprocess(
        (val) =>
          typeof val === "string" && val.trim() === "" ? undefined : val,
        z.string().min(1).default("brandtopost-prod")
      ),

    // 6. Firecrawl Free (Optional Fallback Crawler)
    FIRECRAWL_API_KEY: optionalNonEmpty,

    // 7. Apify
    APIFY_API_TOKEN: optionalNonEmpty,
    APIFY_LINKEDIN_POSTS_ACTOR_ID: optionalNonEmpty,

    // 8. LiveKit Cloud
    LIVEKIT_URL: optionalNonEmpty,
    LIVEKIT_API_KEY: optionalNonEmpty,
    LIVEKIT_API_SECRET: optionalNonEmpty,
    LIVEKIT_US_SIP_TRUNK_ID: optionalNonEmpty,
    LIVEKIT_WEBHOOK_SECRET: optionalNonEmpty,
    LIVEKIT_AGENT_NAME: optionalNonEmpty,

    // 9. Deepgram
    DEEPGRAM_API_KEY: optionalNonEmpty,

    // 10. Resend & Stripe
    RESEND_API_KEY: optionalNonEmpty,
    EMAIL_FROM: z
      .preprocess(
        (val) =>
          typeof val === "string" && val.trim() === "" ? undefined : val,
        z.string().min(3).default("BrandToPost <hello@mail.brandtopost.com>")
      ),
    EMAIL_REPLY_TO: z
      .preprocess(
        (val) =>
          typeof val === "string" && val.trim() === "" ? undefined : val,
        z.string().min(3).default("support@brandtopost.com")
      ),
    STRIPE_SECRET_KEY: optionalNonEmpty,
    STRIPE_WEBHOOK_SECRET: optionalNonEmpty,
    STRIPE_PRO_PRICE_ID: optionalNonEmpty,

    // Observability
    NEXT_PUBLIC_SENTRY_DSN: optionalUrl,
    SENTRY_AUTH_TOKEN: optionalNonEmpty,
    NEXT_PUBLIC_POSTHOG_KEY: optionalNonEmpty,
    NEXT_PUBLIC_POSTHOG_HOST: optionalUrl,

    // Admin Control Plane
    ADMIN_EMAIL_ALLOWLIST: optionalNonEmpty,
  })
  .superRefine((env, ctx) => {
    if (env.PROVIDERS_MODE === "live") {
      for (const key of LIVE_REQUIRED_KEYS) {
        const value = env[key];
        if (!value || value.trim().length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when PROVIDERS_MODE=live`,
          });
        }
      }
    }
  });

export type AppEnv = z.infer<typeof EnvSchema>;

let cachedEnv: AppEnv | null = null;

export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  const normalizedEnv: Record<string, string | undefined> = { ...rawEnv };
  if (
    (!normalizedEnv.MCP_BASE_URL ||
      normalizedEnv.MCP_BASE_URL.trim().length === 0) &&
    normalizedEnv.NEXT_PUBLIC_APP_URL &&
    normalizedEnv.NEXT_PUBLIC_APP_URL.trim().length > 0
  ) {
    normalizedEnv.MCP_BASE_URL = normalizedEnv.NEXT_PUBLIC_APP_URL.trim();
  }
  const result = EnvSchema.safeParse(normalizedEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid BrandToPost environment configuration:\n${details}`
    );
  }
  return result.data;
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function getAdminEmailAllowlist(env: AppEnv = getEnv()): Set<string> {
  const raw = env.ADMIN_EMAIL_ALLOWLIST;
  if (!raw) return new Set<string>();
  return new Set(
    raw
      .split(/[,;\s]+/)
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0 && item.includes("@"))
  );
}
