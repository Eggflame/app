/**
 * Playwright fixtures for the browser specs.
 *
 * Admin sign-in happens once per worker rather than once per spec file, and
 * every browser context gets the resulting cookies. The fake Stripe traffic
 * log and any armed faults are cleared before each test, so assertions can use
 * `lastRequest` / `requestCount` without filtering by payload and a fault
 * armed by one test cannot leak into the next. Seeded records survive, which
 * is why this is `clearTraffic()` and not `reset()`.
 */

import { test as base, expect } from "@playwright/test";
import { FakeStripeClient } from "./fakes";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "./helpers/auth";

interface TestFixtures {
  stripe: FakeStripeClient;
}

interface WorkerFixtures {
  adminCookies: SessionCookie[];
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  adminCookies: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the destructuring pattern to resolve fixture dependencies.
    async ({}, use) => {
      await use(await signInAsAdmin());
    },
    { scope: "worker" },
  ],

  context: async ({ context, adminCookies }, use) => {
    await applySessionCookies(context, adminCookies);
    await use(context);
  },

  stripe: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the destructuring pattern to resolve fixture dependencies.
    async ({}, use) => {
      const stripe = new FakeStripeClient();
      await stripe.clearTraffic();
      await use(stripe);
    },
    { auto: true },
  ],
});

export { expect };
