import { defineConfig, devices } from "@playwright/test";
import { inCI } from "./tests/setup/ci";
import { CONTEXT_OPTIONS, WORKERS } from "./tests/setup/sandbox";

/**
 * End-to-end suite. `pnpm test:e2e` is the whole story: `tests/setup/server.ts`
 * boots or reuses this worktree's sandbox build and gives each worker a fresh
 * database, fake Stripe, redirect service and app server, all with dummy
 * secrets and no external services. Set the worker count with `E2E_WORKERS`,
 * not `--workers`: the server starts one stack per worker.
 */
export default defineConfig({
  fullyParallel: true,
  forbidOnly: inCI(),
  // A failed test runs once more with a trace, and still fails the run when
  // the retry passes. Recording a trace on every first run cost about a
  // quarter of a CI shard's CPU (#817).
  retries: 1,
  failOnFlakyTests: true,
  maxFailures: inCI() ? 10 : 0,
  workers: WORKERS,
  reporter: inCI() ? [["list"], ["blob"]] : [["html", { open: "on-failure" }]],

  // Server actions round-trip through a production build and revalidate, so
  // the default 5s is too tight for almost every assertion. Specs override
  // this only where a flow is genuinely slower (release, finalize).
  timeout: 60_000,
  expect: { timeout: 15_000 },

  use: {
    ...CONTEXT_OPTIONS,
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
    // Every run starts its own stacks on fresh databases, so it waits for
    // this line rather than a URL the sandbox already serves.
    wait: { stdout: /\[e2e\] serving \d+ workers/ },
    // Covers the first MongoDB binary download plus a cold `next build`.
    timeout: 10 * 60 * 1000,
    stdout: "pipe",
    stderr: "pipe",
    gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
  },
});
