import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { extractStripeTransferFields } from "./stripe";

function buildTransfer(overrides: Record<string, unknown>): Stripe.Transfer {
  return {
    id: "tr_123",
    amount: 50_000,
    currency: "eur",
    created: 1_700_000_000,
    ...overrides,
  } as unknown as Stripe.Transfer;
}

describe("extractStripeTransferFields", () => {
  it("maps amount, currency and created into the mirror columns", () => {
    expect(extractStripeTransferFields(buildTransfer({}))).toEqual({
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      stripeTransferCreatedAt: new Date(1_700_000_000_000),
    });
  });

  it("returns exactly the three mirror columns", () => {
    expect(
      Object.keys(extractStripeTransferFields(buildTransfer({}))).sort(),
    ).toEqual([
      "stripeTransferAmount",
      "stripeTransferCreatedAt",
      "stripeTransferCurrency",
    ]);
  });

  it("converts the created epoch from seconds to milliseconds", () => {
    expect(
      extractStripeTransferFields(
        buildTransfer({ created: 1_609_459_200 }),
      ).stripeTransferCreatedAt.toISOString(),
    ).toBe("2021-01-01T00:00:00.000Z");
  });

  it("maps epoch 0 to the Unix epoch (no null guard on created)", () => {
    expect(
      extractStripeTransferFields(buildTransfer({ created: 0 }))
        .stripeTransferCreatedAt,
    ).toEqual(new Date(0));
  });

  it("forwards a zero amount", () => {
    expect(
      extractStripeTransferFields(buildTransfer({ amount: 0 }))
        .stripeTransferAmount,
    ).toBe(0);
  });

  it.each(["eur", "usd", "gbp"])(
    "forwards currency %s verbatim",
    (currency) => {
      expect(
        extractStripeTransferFields(buildTransfer({ currency }))
          .stripeTransferCurrency,
      ).toBe(currency);
    },
  );

  it("ignores unrelated transfer fields such as id and metadata", () => {
    expect(
      extractStripeTransferFields(
        buildTransfer({ id: "tr_other", metadata: { payout_id: "po_1" } }),
      ),
    ).toEqual({
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      stripeTransferCreatedAt: new Date(1_700_000_000_000),
    });
  });
});
