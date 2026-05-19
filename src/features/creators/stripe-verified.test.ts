import { describe, expect, it } from "vitest";
import { deriveStripeVerified } from "./stripe-verified";

describe("deriveStripeVerified", () => {
  it("returns true when both capabilities are active and nothing is due", () => {
    expect(
      deriveStripeVerified({
        isMerchantActive: true,
        isRecipientActive: true,
        currentlyDue: [],
      }),
    ).toBe(true);
  });

  it("returns false when merchant capability is not active", () => {
    expect(
      deriveStripeVerified({
        isMerchantActive: false,
        isRecipientActive: true,
        currentlyDue: [],
      }),
    ).toBe(false);
  });

  it("returns false when recipient capability is not active", () => {
    expect(
      deriveStripeVerified({
        isMerchantActive: true,
        isRecipientActive: false,
        currentlyDue: [],
      }),
    ).toBe(false);
  });

  it("returns false when both capabilities are active but a requirement is pending", () => {
    expect(
      deriveStripeVerified({
        isMerchantActive: true,
        isRecipientActive: true,
        currentlyDue: ["business_profile.url"],
      }),
    ).toBe(false);
  });

  it("returns false for empty / nullish input", () => {
    expect(
      deriveStripeVerified({
        isMerchantActive: false,
        isRecipientActive: false,
        currentlyDue: null,
      }),
    ).toBe(false);
    expect(
      deriveStripeVerified({
        isMerchantActive: false,
        isRecipientActive: false,
        currentlyDue: undefined,
      }),
    ).toBe(false);
  });

  it("ignores nullish entries in currentlyDue", () => {
    expect(
      deriveStripeVerified({
        isMerchantActive: true,
        isRecipientActive: true,
        currentlyDue: [null, undefined, ""],
      }),
    ).toBe(true);
  });
});
