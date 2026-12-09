import { defineConfig, devices } from "@playwright/test";
import { READY_PATH } from "./tests/setup/proxy";
import { CONTEXT_OPTIONS, WORKERS } from "./tests/setup/sandbox";

/**
 * End-to-end suite. `pnpm test:e2e` is the whole story: it boots an in-memory
 * MongoDB replica set, pushes the Prisma schema, seeds the admin, builds the
 * app and serves the production build, all with dummy secrets and no external
 * services. Each worker gets its own database, fake Stripe, redirect service
 * and app server (see `tests/setup/sandbox.ts`), so tests run fully parallel.
 * Set the worker count with `E2E_WORKERS`, not `--workers`: the sandbox
 * starts one stack per worker.
 *
 * The sandbox is provisioned by `tests/setup/server.ts` rather than a
 * `globalSetup`, because Playwright starts and awaits `webServer` before
 * global setup runs, and the app needs its database first.
 */
export default defineConfig({
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // A failed test runs once more with a trace, and still fails the run when
  // the retry passes. Recording a trace on every first run cost about a
  // quarter of a CI shard's CPU (#817).
  retries: 1,
  failOnFlakyTests: true,
  maxFailures: process.env.CI ? 10 : 0,
  workers: WORKERS,
  reporter: process.env.CI
    ? [["list"], ["blob"]]
    : [["html", { open: "on-failure" }]],

  // Server actions round-trip through a production build and revalidate, so
  // the default 5s is too tight for almost every assertion. Specs override
  // this only where a flow is genuinely slower (release, finalize).
  timeout: 60_000,
  expect: { timeout: 15_000 },

  use: {
    ...CONTEXT_OPTIONS,
    reducedMotion: "reduce",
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
    url: `${CONTEXT_OPTIONS.baseURL}${READY_PATH}`,
    // Covers the first MongoDB binary download plus a cold `next build`.
    timeout: 10 * 60 * 1000,
    reuseExistingServer: !process.env.CI,
    stdout: "pipe",
    stderr: "pipe",
    gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
  },
});
