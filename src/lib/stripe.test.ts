import { describe, expect, it } from "vitest";
import { stripeBaseUrlOverrides, stripeInvoiceTaxCents } from "./stripe";

describe("stripeBaseUrlOverrides", () => {
  it("returns no overrides when STRIPE_API_BASE_URL is unset", () => {
    expect(stripeBaseUrlOverrides({})).toEqual({});
  });

  it("throws when set alongside a live Stripe key", () => {
    expect(() =>
      stripeBaseUrlOverrides({
        STRIPE_API_BASE_URL: "http://localhost:4242",
        STRIPE_API_KEY: "sk_live_abc123",
      }),
    ).toThrow("STRIPE_API_BASE_URL must not be set with a live Stripe key.");
  });

  it("throws for a non-http(s) protocol", () => {
    expect(() =>
      stripeBaseUrlOverrides({ STRIPE_API_BASE_URL: "ftp://localhost:4242" }),
    ).toThrow(/must be an http or https URL/);
  });

  it("throws an error naming STRIPE_API_BASE_URL for a malformed value", () => {
    expect(() =>
      stripeBaseUrlOverrides({ STRIPE_API_BASE_URL: "not a url" }),
    ).toThrow(/STRIPE_API_BASE_URL/);
  });

  it("uses the explicit port when present", () => {
    expect(
      stripeBaseUrlOverrides({ STRIPE_API_BASE_URL: "http://localhost:4242" }),
    ).toEqual({ host: "localhost", port: 4242, protocol: "http" });
  });

  it("defaults to port 80 for http with no explicit port", () => {
    expect(
      stripeBaseUrlOverrides({ STRIPE_API_BASE_URL: "http://localhost" }),
    ).toEqual({ host: "localhost", port: 80, protocol: "http" });
  });

  it("defaults to port 443 for https with no explicit port", () => {
    expect(
      stripeBaseUrlOverrides({ STRIPE_API_BASE_URL: "https://localhost" }),
    ).toEqual({ host: "localhost", port: 443, protocol: "https" });
  });
});

describe("stripeInvoiceTaxCents", () => {
  it("sums every total_taxes amount", () => {
    expect(
      stripeInvoiceTaxCents({
        total_taxes: [{ amount: 7_000 }, { amount: 3_500 }],
      }),
    ).toBe(10_500);
  });

  it("is 0 when there are no taxes", () => {
    expect(stripeInvoiceTaxCents({ total_taxes: [] })).toBe(0);
    expect(stripeInvoiceTaxCents({ total_taxes: null })).toBe(0);
  });
});
