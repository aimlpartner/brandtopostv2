import js from "@eslint/js";
import tseslint from "typescript-eslint";
import boundaries from "eslint-plugin-boundaries";

const VENDOR_SDK_REGEX =
  "^(@supabase/|@google/genai($|/)|@google/generative-ai($|/)|@ai-sdk/|ai($|/)|livekit-server-sdk($|/)|@livekit/|@deepgram/|apify-client($|/)|@mendable/firecrawl-js($|/)|@firecrawl/|@aws-sdk/|resend($|/)|stripe($|/))";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/dist/**",
      "**/.turbo/**",
      "**/.inngest/**",
      "**/coverage/**",
      "**/drizzle/**",
      "**/public/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/*.html",
      "**/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      boundaries,
    },
    settings: {
      "boundaries/include": ["packages/*/src/**/*", "apps/**/*"],
      "boundaries/elements": [
        { type: "config", pattern: "packages/config/src/**/*" },
        { type: "contracts", pattern: "packages/contracts/src/**/*" },
        { type: "observability", pattern: "packages/observability/src/**/*" },
        { type: "providers", pattern: "packages/providers/src/**/*" },
        { type: "db", pattern: "packages/db/src/**/*" },
        { type: "lint", pattern: "packages/lint/src/**/*" },
        { type: "render", pattern: "packages/render/src/**/*" },
        { type: "ui", pattern: "packages/ui/src/**/*" },
        { type: "ai", pattern: "packages/ai/src/**/*" },
        { type: "core", pattern: "packages/core/src/**/*" },
        { type: "app", pattern: "apps/**/*" },
      ],
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: [
            { from: "config", allow: ["config"] },
            { from: "contracts", allow: ["contracts", "config"] },
            {
              from: "observability",
              allow: ["observability", "config", "contracts"],
            },
            {
              from: "providers",
              allow: ["providers", "config", "contracts", "observability"],
            },
            {
              from: "db",
              allow: ["db", "config", "contracts", "observability"],
            },
            { from: "lint", allow: ["lint", "config", "contracts"] },
            { from: "render", allow: ["render", "config", "contracts"] },
            { from: "ui", allow: ["ui", "config", "contracts"] },
            {
              from: "ai",
              allow: [
                "ai",
                "config",
                "contracts",
                "observability",
                "providers",
                "lint",
                "render",
              ],
            },
            {
              from: "core",
              allow: [
                "core",
                "config",
                "contracts",
                "observability",
                "db",
                "lint",
                "render",
                "providers",
                "ai",
              ],
            },
            {
              from: "app",
              allow: [
                "app",
                "config",
                "contracts",
                "observability",
                "providers",
                "db",
                "lint",
                "render",
                "ui",
                "ai",
                "core",
              ],
            },
          ],
        },
      ],
    },
  },
  {
    files: ["apps/**/*.ts", "apps/**/*.tsx", "packages/**/*.ts", "packages/**/*.tsx"],
    ignores: [
      "packages/providers/**/*.ts",
      "packages/providers/**/*.tsx",
      "apps/voice-agent/src/worker.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: VENDOR_SDK_REGEX,
              message:
                "Engineering Rule 3: Vendor SDK imports are strictly forbidden outside packages/providers. Consume @brandtopost/providers port interfaces instead.",
            },
          ],
        },
      ],
    },
  }
);
