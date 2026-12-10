import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadStripeConfig(stripeApiKey: string | undefined) {
  vi.stubEnv("STRIPE_API_KEY", stripeApiKey);
  vi.resetModules();
  return await import("./stripe");
}

const key = fc.oneof(
  fc.constant(undefined),
  fc.string({ maxLength: 30 }),
  fc
    .tuple(
      fc.constantFrom(
        "sk_test_",
        "sk_live_",
        "rk_test_",
        "pk_test_",
        "SK_TEST_",
        " sk_test_",
        "sk_test",
      ),
      fc.stringMatching(/^[A-Za-z0-9]{0,20}$/),
    )
    .map(([prefix, rest]) => prefix + rest),
);

describe("Stripe dashboard mode", () => {
  it("is test mode exactly for a key that starts with sk_test_, whatever NODE_ENV says", async () => {
    await fc.assert(
      fc.asyncProperty(
        key,
        fc.constantFrom("production", "development", "test"),
        fc.stringMatching(/^\/?p[a-z_]{0,11}(\/[a-z0-9_]{1,12})?$/),
        async (apiKey, nodeEnv, path) => {
          vi.stubEnv("NODE_ENV", nodeEnv);
          const { isTestStripeKey, stripeDashboardUrl } =
            await loadStripeConfig(apiKey);
          const isTest = apiKey?.startsWith("sk_test_") ?? false;

          expect(isTestStripeKey).toBe(isTest);
          const segments = new URL(stripeDashboardUrl(path)).pathname
            .split("/")
            .filter(Boolean);
          expect(segments[1] === "test").toBe(isTest);
        },
      ),
      { numRuns: 100 },
    );
  });
});
