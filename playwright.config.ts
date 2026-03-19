import "dotenv/config";
import { defineConfig } from "@playwright/test";

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : 1,
  reporter: [["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:3001",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "tests",
      dependencies: ["setup"],
      use: {
        storageState: "e2e/.auth/admin.json",
      },
    },
  ],
  webServer: {
    command: isCI ? "node .next/standalone/server.js" : "pnpm dev",
    url: "http://localhost:3001",
    reuseExistingServer: !isCI,
    timeout: isCI ? 120_000 : 30_000,
    env: {
      PORT: "3001",
      BETTER_AUTH_URL: "http://localhost:3001",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      DISABLE_RATE_LIMIT: "true",
    },
  },
});
