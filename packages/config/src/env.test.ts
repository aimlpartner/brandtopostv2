import { describe, expect, it } from "vitest";
import { parseEnv, R2_KEYS } from "./index";

describe("@brandtopost/config", () => {
  it("parses cleanly with zero vendor keys when PROVIDERS_MODE=fake", () => {
    const env = parseEnv({
      NODE_ENV: "test",
      PROVIDERS_MODE: "fake",
      GEMINI_API_KEY: "",
    });
    expect(env.PROVIDERS_MODE).toBe("fake");
    expect(env.NEXT_PUBLIC_APP_URL).toBe("http://localhost:3000");
    expect(env.MCP_BASE_URL).toBe("http://localhost:3000");
    expect(env.R2_BUCKET_NAME).toBe("brandtopost-prod");
    expect(env.GEMINI_API_KEY).toBeUndefined();
  });

  it("inherits NEXT_PUBLIC_APP_URL for MCP_BASE_URL when MCP_BASE_URL is omitted", () => {
    const env = parseEnv({
      NODE_ENV: "test",
      PROVIDERS_MODE: "fake",
      NEXT_PUBLIC_APP_URL: "https://brandtopost.com",
      MCP_BASE_URL: "",
    });
    expect(env.MCP_BASE_URL).toBe("https://brandtopost.com");
  });

  it("fails immediately with clear Zod errors when PROVIDERS_MODE=live and keys are missing", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        PROVIDERS_MODE: "live",
      })
    ).toThrowError(/GEMINI_API_KEY is required when PROVIDERS_MODE=live/);
  });

  it("passes when PROVIDERS_MODE=live and all required vendor keys are provided", () => {
    const env = parseEnv({
      NODE_ENV: "production",
      PROVIDERS_MODE: "live",
      NEXT_PUBLIC_APP_URL: "https://app.brandtopost.com",
      MCP_BASE_URL: "https://mcp.brandtopost.com",
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      DATABASE_URL: "postgresql://postgres:pw@db.supabase.co:6543/postgres",
      DIRECT_DATABASE_URL: "postgresql://postgres:pw@db.supabase.co:5432/postgres",
      INNGEST_EVENT_KEY: "inn_evt_123",
      INNGEST_SIGNING_KEY: "signkey-prod-123",
      BUNDLE_SOCIAL_API_KEY: "bs_key",
      BUNDLE_SOCIAL_ORG_ID: "bs_org",
      BUNDLE_SOCIAL_WEBHOOK_SECRET: "bs_whsec",
      GEMINI_API_KEY: "AIza_test",
      CLOUDFLARE_ACCOUNT_ID: "cf_acc",
      CLOUDFLARE_BROWSER_RUN_API_TOKEN: "cf_token",
      R2_ACCESS_KEY_ID: "r2_id",
      R2_SECRET_ACCESS_KEY: "r2_secret",
      R2_BUCKET_NAME: "brandtopost-prod",
      APIFY_API_TOKEN: "apify_tok",
      APIFY_LINKEDIN_POSTS_ACTOR_ID: "actor_123",
      LIVEKIT_URL: "wss://proj.livekit.cloud",
      LIVEKIT_API_KEY: "lk_key",
      LIVEKIT_API_SECRET: "lk_sec",
      LIVEKIT_US_SIP_TRUNK_ID: "ST_123",
      LIVEKIT_WEBHOOK_SECRET: "lk_wh",
      DEEPGRAM_API_KEY: "dg_key",
      RESEND_API_KEY: "re_key",
      EMAIL_FROM: "BrandToPost <hello@brandtopost.com>",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      STRIPE_PRO_PRICE_ID: "price_123",
    });

    expect(env.PROVIDERS_MODE).toBe("live");
    expect(env.GEMINI_API_KEY).toBe("AIza_test");
    expect(env.INNGEST_APP_ID).toBe("brandtopost");
  });

  it("constructs private R2 object keys deterministically", () => {
    expect(R2_KEYS.postFinalPng("ws-1", "post-9", 2)).toBe(
      "workspaces/ws-1/posts/post-9/v2/final.png"
    );
    expect(R2_KEYS.voiceRawAudio("ws-1", "sess-4", "webm")).toBe(
      "workspaces/ws-1/voice/sess-4/raw.webm"
    );
  });
});
