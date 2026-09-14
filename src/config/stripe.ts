import "server-only";

export const STRIPE_PLATFORM_ACCOUNT_IDS = {
  test: "acct_1Sx5VFGzFOq7QAvF",
  live: "acct_1Sx5V8GqTKOoHWbv",
} as const;

export const STRIPE_API_VERSION = "2026-03-25.dahlia" as const;

/**
 * Whether the configured Stripe secret key is a test key, derived from its
 * `sk_test_` / `sk_live_` prefix rather than `NODE_ENV`. A production build
 * running against a test key (e.g. the sandbox deployment) still has
 * `NODE_ENV=production`, so the key prefix is the only reliable signal.
 */
export const isTestStripeKey =
  process.env.STRIPE_API_KEY?.startsWith("sk_test_") ?? false;

export function stripeDashboardUrl(path: string): string {
  const accountId = isTestStripeKey
    ? STRIPE_PLATFORM_ACCOUNT_IDS.test
    : STRIPE_PLATFORM_ACCOUNT_IDS.live;
  const normalized = path.startsWith("/") ? path.slice(1) : path;
  const segments = [
    accountId,
    isTestStripeKey ? "test" : "",
    normalized,
  ].filter(Boolean);
  return `https://dashboard.stripe.com/${segments.join("/")}`;
}
