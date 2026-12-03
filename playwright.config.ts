import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Ensure local loopback E2E requests connect directly to the local Next.js server
if (!process.env.NO_PROXY) {
  process.env.NO_PROXY = "127.0.0.1,localhost";
}

const EDGE_EXE_WIN =
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CHROME_EXE_WIN =
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const resolvedChannel = process.env.CI
  ? undefined
  : existsSync(CHROME_EXE_WIN)
    ? "chrome"
    : existsSync(EDGE_EXE_WIN)
      ? "msedge"
      : undefined;

const E2E_PORT = 3099;
const BASE_URL = `http://localhost:${E2E_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    channel: resolvedChannel,
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node apps/web/node_modules/next/dist/bin/next start apps/web -p ${E2E_PORT}`,
    port: E2E_PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
    env: {
      NODE_ENV: "production",
      PROVIDERS_MODE: "fake",
      NEXT_PUBLIC_APP_URL: BASE_URL,
      MCP_BASE_URL: BASE_URL,
      NO_PROXY: "127.0.0.1,localhost",
    },
  },
});
