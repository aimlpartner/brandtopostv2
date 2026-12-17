import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["postgres", "pino", "inngest"],
  transpilePackages: [
    "@brandtopost/ai",
    "@brandtopost/config",
    "@brandtopost/contracts",
    "@brandtopost/core",
    "@brandtopost/db",
    "@brandtopost/jobs",
    "@brandtopost/lint",
    "@brandtopost/observability",
    "@brandtopost/providers",
    "@brandtopost/render",
    "@brandtopost/ui",
  ],
  async rewrites() {
    return [
      {
        source: "/demo/onboarding",
        destination: "/brandtopost_onboarding_skeleton.html",
      },
      {
        source: "/demo/workspace",
        destination: "/brandtopost_app_skeleton.html",
      },
      {
        source: "/mcp",
        destination: "/api/mcp",
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
