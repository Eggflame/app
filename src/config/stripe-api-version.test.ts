import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { FAKE_STRIPE_API_VERSION } from "../../tests/fakes/stripe";
import { STRIPE_API_VERSION } from "./stripe-api-version";

describe("the Stripe API version", () => {
  it("matches the installed stripe package", () => {
    expect(
      STRIPE_API_VERSION,
      "Set STRIPE_API_VERSION in src/config/stripe-api-version.ts to the version of the installed stripe package, or install the package that ships the pinned version.",
    ).toBe(Stripe.API_VERSION);
  });

  it("matches the version the fake Stripe answers as", () => {
    expect(
      FAKE_STRIPE_API_VERSION,
      "Check the response shapes in tests/fakes/stripe/ against the pinned API version, then update FAKE_STRIPE_API_VERSION.",
    ).toBe(STRIPE_API_VERSION);
  });
});
