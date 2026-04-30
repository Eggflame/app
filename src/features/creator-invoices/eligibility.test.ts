import { describe, expect, it } from "vitest";
import { isCreatorEligibleForSelfBilling } from "./eligibility";

describe("isCreatorEligibleForSelfBilling", () => {
  const happy = {
    stripeAccountId: "acct_123",
    selfBillingAgreedAt: new Date("2026-01-01"),
    taxCountry: "NL",
  };

  it("returns eligible when all gates are satisfied", () => {
    expect(isCreatorEligibleForSelfBilling(happy)).toEqual({ eligible: true });
  });

  it("rejects creators with no Stripe Connect account", () => {
    expect(
      isCreatorEligibleForSelfBilling({ ...happy, stripeAccountId: null }),
    ).toEqual({
      eligible: false,
      reason: "Creator has no Stripe Connect account",
    });
  });

  it("rejects creators who have not agreed to self-billing", () => {
    expect(
      isCreatorEligibleForSelfBilling({ ...happy, selfBillingAgreedAt: null }),
    ).toEqual({
      eligible: false,
      reason: "Creator has not agreed to self-billing",
    });
  });

  it("rejects creators with no tax country", () => {
    expect(
      isCreatorEligibleForSelfBilling({ ...happy, taxCountry: null }),
    ).toEqual({
      eligible: false,
      reason: "Creator has not provided a tax country",
    });
  });
});
