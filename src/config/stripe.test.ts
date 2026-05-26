import { afterEach, describe, expect, it, vi } from "vitest";
import { stripeDashboardUrl } from "./stripe";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("stripeDashboardUrl", () => {
  it("scopes URLs to the test account with a /test segment when NODE_ENV is not production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(stripeDashboardUrl("/customers/cus_123")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5VFGzFOq7QAvF/test/customers/cus_123",
    );
  });

  it("scopes URLs to the live account without /test when NODE_ENV is production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(stripeDashboardUrl("/customers/cus_123")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5V8GqTKOoHWbv/customers/cus_123",
    );
  });

  it("accepts a path without a leading slash", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(stripeDashboardUrl("balance")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5V8GqTKOoHWbv/balance",
    );
  });

  it("treats test mode the same for any non-production NODE_ENV (e.g. 'test')", () => {
    vi.stubEnv("NODE_ENV", "test");
    expect(stripeDashboardUrl("/connect/accounts/acct_999")).toBe(
      "https://dashboard.stripe.com/acct_1Sx5VFGzFOq7QAvF/test/connect/accounts/acct_999",
    );
  });
});
