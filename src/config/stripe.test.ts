import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadStripeConfig(stripeApiKey: string | undefined) {
  vi.stubEnv("STRIPE_API_KEY", stripeApiKey);
  vi.resetModules();
  return import("./stripe");
}

describe("isTestStripeKey", () => {
  it("is true for a sk_test_ key", async () => {
    const { isTestStripeKey } = await loadStripeConfig("sk_test_abc123");
    expect(isTestStripeKey).toBe(true);
  });

  it("is false for a sk_live_ key", async () => {
    const { isTestStripeKey } = await loadStripeConfig("sk_live_abc123");
    expect(isTestStripeKey).toBe(false);
  });

  it("is false when no key is configured", async () => {
    const { isTestStripeKey } = await loadStripeConfig(undefined);
    expect(isTestStripeKey).toBe(false);
  });
});

describe("stripeDashboardUrl", () => {
  it("scopes URLs to the test account with a /test segment for a sk_test_ key", async () => {
    const { stripeDashboardUrl } = await loadStripeConfig("sk_test_abc123");
    expect(stripeDashboardUrl("/customers/cus_123")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5VFGzFOq7QAvF/test/customers/cus_123",
    );
  });

  it("scopes URLs to the live account without /test for a sk_live_ key", async () => {
    const { stripeDashboardUrl } = await loadStripeConfig("sk_live_abc123");
    expect(stripeDashboardUrl("/customers/cus_123")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5V8GqTKOoHWbv/customers/cus_123",
    );
  });

  it("accepts a path without a leading slash", async () => {
    const { stripeDashboardUrl } = await loadStripeConfig("sk_live_abc123");
    expect(stripeDashboardUrl("balance")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5V8GqTKOoHWbv/balance",
    );
  });

  it("points at the account home for an empty path", async () => {
    const { stripeDashboardUrl } = await loadStripeConfig("sk_test_abc123");
    expect(stripeDashboardUrl("")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5VFGzFOq7QAvF/test",
    );
  });
});
