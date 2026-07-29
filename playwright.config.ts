import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./tests/setup/sandbox";

/**
 * End-to-end suite. `pnpm test:e2e` is the whole story: it boots an in-memory
 * MongoDB replica set, pushes the Prisma schema, seeds the admin, builds the
 * app and serves the production build, all with dummy secrets and no external
 * services.
 *
 * The sandbox is provisioned by `tests/setup/server.ts` rather than a
 * `globalSetup`, because Playwright starts and awaits `webServer` before
 * global setup runs, and the app needs its database first.
 */
export default defineConfig({
  // Serial on purpose: all specs share one app, one database and one fake
  // Stripe server, which keeps global state (fault queue, recorded traffic).
  // Parallel workers would bleed into each other.
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }]]
    : [["html", { open: "on-failure" }]],

  // Server actions round-trip through a production build and revalidate, so
  // the default 5s is too tight for almost every assertion. Specs override
  // this only where a flow is genuinely slower (release, finalize).
  expect: { timeout: 15_000 },

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },

  projects: [
    {
      name: "browser",
      testDir: "./tests/e2e",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // HTTP-level specs driving the booted app through Playwright's
      // `request` fixture; no browser is launched, so no device here.
      name: "api",
      testDir: "./tests/api",
    },
  ],

  webServer: {
    command: "pnpm exec tsx tests/setup/server.ts",
    url: `${BASE_URL}/login`,
    // Covers the first MongoDB binary download plus a cold `next build`.
    timeout: 10 * 60 * 1000,
    reuseExistingServer: !process.env.CI,
    stdout: "pipe",
    stderr: "pipe",
  },
});
