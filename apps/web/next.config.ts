import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  skipTrailingSlashRedirect: true,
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
  async headers() {
    const noCacheSwHeaders = [
      {
        key: "Cache-Control",
        value: "no-store, no-cache, must-revalidate, max-age=0",
      },
      {
        key: "Content-Type",
        value: "application/javascript; charset=utf-8",
      },
    ];
    return [
      {
        source: "/sw.js",
        headers: noCacheSwHeaders,
      },
      {
        source: "/service-worker.js",
        headers: noCacheSwHeaders,
      },
    ];
  },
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
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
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
