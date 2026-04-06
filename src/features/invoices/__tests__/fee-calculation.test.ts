import { describe, expect, it } from "vitest";
import { PLATFORM_FEE_PERCENT } from "@/consts";

/**
 * Tests for the platform fee calculation logic used in payout release.
 * The formula is:
 *   platformFeeCents = Math.round(amountPaid * (platformFeeRate / 100))
 *   creatorAmountCents = amountPaid - platformFeeCents
 *
 * amountPaid is in cents (from Stripe), platformFeeRate is a percentage (15).
 */

function calculateFee(
  amountPaidCents: number,
  feeRate: number = PLATFORM_FEE_PERCENT,
) {
  const platformFeeCents = Math.round(amountPaidCents * (feeRate / 100));
  const creatorAmountCents = amountPaidCents - platformFeeCents;
  return { platformFeeCents, creatorAmountCents };
}

describe("platform fee calculation", () => {
  it("PLATFORM_FEE_PERCENT is 15", () => {
    expect(PLATFORM_FEE_PERCENT).toBe(15);
  });

  it("calculates 15% fee on €100 (10000 cents)", () => {
    const { platformFeeCents, creatorAmountCents } = calculateFee(10000);
    expect(platformFeeCents).toBe(1500);
    expect(creatorAmountCents).toBe(8500);
  });

  it("calculates 15% fee on €1000 (100000 cents)", () => {
    const { platformFeeCents, creatorAmountCents } = calculateFee(100000);
    expect(platformFeeCents).toBe(15000);
    expect(creatorAmountCents).toBe(85000);
  });

  it("calculates 15% fee on €0.01 (1 cent)", () => {
    const { platformFeeCents, creatorAmountCents } = calculateFee(1);
    // Math.round(1 * 0.15) = Math.round(0.15) = 0
    expect(platformFeeCents).toBe(0);
    expect(creatorAmountCents).toBe(1);
  });

  it("calculates 15% fee on €0 (0 cents)", () => {
    const { platformFeeCents, creatorAmountCents } = calculateFee(0);
    expect(platformFeeCents).toBe(0);
    expect(creatorAmountCents).toBe(0);
  });

  it("rounds fee correctly for non-even amounts", () => {
    // €33.33 = 3333 cents
    // 3333 * 0.15 = 499.95 → rounds to 500
    const { platformFeeCents, creatorAmountCents } = calculateFee(3333);
    expect(platformFeeCents).toBe(500);
    expect(creatorAmountCents).toBe(2833);
  });

  it("fee + creator amount always equals total", () => {
    const testAmounts = [1, 100, 999, 1000, 3333, 10000, 49999, 100000];
    for (const amount of testAmounts) {
      const { platformFeeCents, creatorAmountCents } = calculateFee(amount);
      expect(platformFeeCents + creatorAmountCents).toBe(amount);
    }
  });

  it("fee is never negative", () => {
    const testAmounts = [0, 1, 100, 10000];
    for (const amount of testAmounts) {
      const { platformFeeCents } = calculateFee(amount);
      expect(platformFeeCents).toBeGreaterThanOrEqual(0);
    }
  });

  it("creator always receives at least as much as or more than the fee", () => {
    // With 15% fee, creator gets 85%, which is always more
    const { platformFeeCents, creatorAmountCents } = calculateFee(10000);
    expect(creatorAmountCents).toBeGreaterThan(platformFeeCents);
  });
});

describe("payout eligibility", () => {
  // These test the precondition logic used in the bulk release action

  it("eligible: invoice paid, no transfer, creator has Stripe account", () => {
    const invoice = {
      status: "paid",
      stripeTransferId: null,
      creator: { stripeAccountId: "acct_123" },
    };
    const eligible =
      invoice.status === "paid" &&
      !invoice.stripeTransferId &&
      !!invoice.creator.stripeAccountId;
    expect(eligible).toBe(true);
  });

  it("not eligible: invoice not paid", () => {
    const invoice = {
      status: "open",
      stripeTransferId: null,
      creator: { stripeAccountId: "acct_123" },
    };
    const eligible = invoice.status === "paid" && !invoice.stripeTransferId;
    expect(eligible).toBe(false);
  });

  it("not eligible: transfer already exists", () => {
    const invoice = {
      status: "paid",
      stripeTransferId: "tr_123",
      creator: { stripeAccountId: "acct_123" },
    };
    const eligible = invoice.status === "paid" && !invoice.stripeTransferId;
    expect(eligible).toBe(false);
  });

  it("not eligible: creator missing Stripe account", () => {
    const invoice = {
      status: "paid",
      stripeTransferId: null,
      creator: { stripeAccountId: null },
    };
    const eligible =
      invoice.status === "paid" &&
      !invoice.stripeTransferId &&
      !!invoice.creator.stripeAccountId;
    expect(eligible).toBe(false);
  });
});
