import { defineConfig } from "@playwright/test";
import "dotenv/config";
import { TEST_DATABASE_URL } from "./e2e/global-setup";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  reporter: [["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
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
    command: "pnpm dev",
    url: "http://localhost:3001",
    reuseExistingServer: true,
    timeout: 30_000,
    env: {
      PORT: "3001",
      BETTER_AUTH_URL: "http://localhost:3001",
      DATABASE_URL: TEST_DATABASE_URL,
      DISABLE_RATE_LIMIT: "true",
      STRIPE_MOCK: "true",
      STRIPE_API_KEY: "sk_test_fake",
    },
  },
});
