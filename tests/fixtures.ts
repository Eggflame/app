/**
 * Playwright fixtures for the browser specs.
 *
 * Admin sign-in happens once per worker rather than once per spec file, and
 * every browser context gets the resulting cookies. The fake Stripe traffic
 * log and any armed faults are cleared before each test, so assertions can use
 * `lastRequest` / `requestCount` without filtering by payload and a fault
 * armed by one test cannot leak into the next. Seeded records survive, which
 * is why this is `clearTraffic()` and not `reset()`. `page.goto` and
 * `page.reload` resolve only after React hydrates the page, so a spec can
 * hover or click right after navigating without racing hydration.
 */

import { test as base, expect } from "@playwright/test";
import { FakeStripeClient } from "./fakes";
import {
  applySessionCookies,
  type SessionCookie,
  signInAsAdmin,
} from "./helpers/auth";
import { waitForHydration } from "./helpers/ui";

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

  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await waitForHydration(page);
      return response;
    };
    page.reload = async (options) => {
      const response = await reload(options);
      await waitForHydration(page);
      return response;
    };
    await use(page);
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
