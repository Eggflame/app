import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");

import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import {
  proportionalSplit,
  readCreatorSettlement,
  readInvoiceFundsAvailableAt,
  resolveBrandSideSettlement,
} from "./settlement";

function buildTransfer(
  destination_payment: Stripe.Transfer["destination_payment"],
): Stripe.Transfer {
  return {
    id: "tr_123",
    destination_payment,
  } as unknown as Stripe.Transfer;
}

describe("readCreatorSettlement", () => {
  it("returns the EUR amount unchanged for EUR-account creators (no FX)", async () => {
    const dest = {
      id: "py_eur",
      amount: 9_200,
      currency: "eur",
      balance_transaction: null,
    } as unknown as Stripe.Charge;

    const out = await readCreatorSettlement({
      transfer: buildTransfer(dest),
      stripeAccountId: "acct_eur",
    });

    expect(out).toEqual({
      creatorAmountCents: 9_200,
      creatorCurrency: "eur",
      exchangeRate: 1,
    });
  });

  it("reads USD landed amount + exchange rate from an inline balance transaction", async () => {
    const bt = {
      amount: 9_936,
      currency: "usd",
      exchange_rate: 1.08,
    } as unknown as Stripe.BalanceTransaction;
    const dest = {
      id: "py_usd",
      amount: 9_936,
      currency: "usd",
      balance_transaction: bt,
    } as unknown as Stripe.Charge;

    const out = await readCreatorSettlement({
      transfer: buildTransfer(dest),
      stripeAccountId: "acct_usd",
    });

    expect(out).toEqual({
      creatorAmountCents: 9_936,
      creatorCurrency: "usd",
      exchangeRate: 1.08,
    });
  });

  it("retrieves the balance transaction by id on the connected account when not expanded", async () => {
    vi.mocked(stripe.balanceTransactions.retrieve).mockResolvedValueOnce({
      amount: 9_936,
      currency: "usd",
      exchange_rate: 1.08,
    } as unknown as Stripe.Response<Stripe.BalanceTransaction>);

    const dest = {
      id: "py_usd",
      amount: 9_936,
      currency: "usd",
      balance_transaction: "txn_abc",
    } as unknown as Stripe.Charge;

    const out = await readCreatorSettlement({
      transfer: buildTransfer(dest),
      stripeAccountId: "acct_usd",
    });

    expect(stripe.balanceTransactions.retrieve).toHaveBeenCalledWith(
      "txn_abc",
      undefined,
      { stripeAccount: "acct_usd" },
    );
    expect(out.exchangeRate).toBe(1.08);
  });

  it("throws when destination_payment is missing (caller must expand)", async () => {
    await expect(
      readCreatorSettlement({
        transfer: buildTransfer(undefined),
        stripeAccountId: "acct_x",
      }),
    ).rejects.toThrow(/destination_payment/);
  });

  it("throws when destination_payment is an unexpanded id", async () => {
    await expect(
      readCreatorSettlement({
        transfer: buildTransfer("py_unexpanded" as unknown as Stripe.Charge),
        stripeAccountId: "acct_x",
      }),
    ).rejects.toThrow(/destination_payment/);
  });
});

describe("proportionalSplit", () => {
  it("matched-currency passthrough: received == brandTotal collapses to identity", () => {
    expect(
      proportionalSplit({
        receivedCents: 10_000,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 3_333,
      }),
    ).toBe(3_333);
  });

  it("unmatched-currency, single line item: returns the full received amount", () => {
    expect(
      proportionalSplit({
        receivedCents: 9_200,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 10_000,
      }),
    ).toBe(9_200);
  });

  it("unmatched-currency, multi-line: splits proportionally and rounds each part down", () => {
    expect(
      proportionalSplit({
        receivedCents: 9_200,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 3_333,
      }),
    ).toBe(3_066);
    expect(
      proportionalSplit({
        receivedCents: 9_200,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 3_334,
      }),
    ).toBe(3_067);
  });

  it("rounds a half cent down, so the leftover cent stays on the platform", () => {
    expect(
      proportionalSplit({
        receivedCents: 1,
        brandInvoiceTotalCents: 2,
        lineItemBrandAmountCents: 1,
      }),
    ).toBe(0);
  });

  it("rounding drift across line items is bounded by the received cap", () => {
    const received = 9_201;
    const total = 9_999;
    const a = proportionalSplit({
      receivedCents: received,
      brandInvoiceTotalCents: total,
      lineItemBrandAmountCents: 3_333,
    });
    const b = proportionalSplit({
      receivedCents: received,
      brandInvoiceTotalCents: total,
      lineItemBrandAmountCents: 3_333,
    });
    const c = proportionalSplit({
      receivedCents: received,
      brandInvoiceTotalCents: total,
      lineItemBrandAmountCents: 3_333,
    });
    expect([a, b, c]).toEqual([3_067, 3_067, 3_067]);
    expect(a + b + c).toBe(9_201);
  });

  it("two equal lines and 80.01 received pay out 40.00 each, never 80.02", () => {
    const part = proportionalSplit({
      receivedCents: 8_001,
      brandInvoiceTotalCents: 10_000,
      lineItemBrandAmountCents: 5_000,
    });
    expect(part).toBe(4_000);
    expect(part + part).toBeLessThanOrEqual(8_001);
  });

  function randomSplits(count: number) {
    let seed = 428;
    const next = (max: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4_294_967_296) * max);
    };
    return Array.from({ length: count }, () => {
      const lines = Array.from(
        { length: 1 + next(8) },
        () => 1 + next(500_000),
      );
      const fee = next(2) === 0 ? 0 : next(200_000);
      const total = lines.reduce((sum, line) => sum + line, fee);
      const received = next(2 * total);
      const parts = lines.map((line) =>
        proportionalSplit({
          receivedCents: received,
          brandInvoiceTotalCents: total,
          lineItemBrandAmountCents: line,
        }),
      );
      return { lines, fee, total, received, parts };
    });
  }

  it("the parts never add up to more than was received", () => {
    for (const split of randomSplits(5_000)) {
      const paid = split.parts.reduce((sum, part) => sum + part, 0);
      expect(paid, JSON.stringify(split)).toBeLessThanOrEqual(split.received);
    }
  });

  it("each part is within 1 cent of its exact proportional share", () => {
    for (const { lines, total, received, parts } of randomSplits(5_000)) {
      parts.forEach((part, i) => {
        const exactTimesTotal = received * lines[i];
        expect(Math.abs(part * total - exactTimesTotal)).toBeLessThan(total);
      });
    }
  });

  it("rounds down exactly when the product of two amounts is past float precision", () => {
    expect(
      proportionalSplit({
        receivedCents: 200_000_002,
        brandInvoiceTotalCents: 200_000_001,
        lineItemBrandAmountCents: 200_000_000,
      }),
    ).toBe(200_000_000);
  });

  it("throws on invalid inputs", () => {
    expect(() =>
      proportionalSplit({
        receivedCents: 100,
        brandInvoiceTotalCents: 0,
        lineItemBrandAmountCents: 50,
      }),
    ).toThrow();
    expect(() =>
      proportionalSplit({
        receivedCents: Number.NaN,
        brandInvoiceTotalCents: 100,
        lineItemBrandAmountCents: 50,
      }),
    ).toThrow();
    expect(() =>
      proportionalSplit({
        receivedCents: 100,
        brandInvoiceTotalCents: 100,
        lineItemBrandAmountCents: -1,
      }),
    ).toThrow();
    expect(() =>
      proportionalSplit({
        receivedCents: 100.5,
        brandInvoiceTotalCents: 100,
        lineItemBrandAmountCents: 50,
      }),
    ).toThrow();
  });
});

describe("resolveBrandSideSettlement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function mockBrandInvoice(
    lineItemTotal: number,
    platformFeeAmount: number,
    chargeBalanceTransaction: Partial<Stripe.BalanceTransaction> | null,
    creator: { taxIdTypes: string[]; taxCountry: string | null } = {
      taxIdTypes: [],
      taxCountry: null,
    },
    invoiceStatus = "paid",
  ) {
    resolve(db.invoice.findFirst, {
      stripeInvoiceId: "in_brand_1",
      stripeInvoiceStatus: invoiceStatus,
    });
    resolve(db.campaign.findUnique, {
      platformFeeAmount,
      lineItems:
        lineItemTotal > 0
          ? [
              {
                amount: lineItemTotal,
                creator,
              },
            ]
          : [],
    });
    const charge = {
      id: "ch_test",
      payment_method_details: { type: "card" },
      balance_transaction: chargeBalanceTransaction,
    } as unknown as Stripe.Charge;
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue({
      payments: {
        data: [
          {
            is_default: true,
            status: "paid",
            payment: {
              type: "payment_intent",
              payment_intent: { latest_charge: charge },
            },
          },
        ],
      },
    } as never);
    vi.mocked(stripe.charges.retrieve).mockResolvedValue(charge as never);
  }

  it("EUR brand: skips BalanceTransaction read, transfer in EUR, line-item exactly", async () => {
    mockBrandInvoice(444_800, 123_400, null);

    const result = await resolveBrandSideSettlement({
      payoutId: "po_eur",
      campaignId: "camp_eur",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(321_400);
    expect(result.currency).toBe("EUR");
    expect(stripe.balanceTransactions.retrieve).not.toHaveBeenCalled();
  });

  it("Dutch brand: settlement denominator ignores the invoice's 21% VAT", async () => {
    // Line items sum to 444_800 + platform fee 123_400 = 568_200 pre-tax total.
    // A Dutch brand's real Stripe invoice would carry 21% VAT on top of that
    // (119_322), but resolveBrandSideSettlement recomputes the total from line
    // items and never reads the invoice's stored amount or tax, so the payout
    // split must land on the same pre-tax numbers as a non-Dutch brand.
    mockBrandInvoice(444_800, 123_400, null);
    resolve(db.invoice.findFirst, {
      stripeInvoiceId: "in_brand_nl",
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmountDue: 687_522,
      stripeInvoiceTax: 119_322,
    });

    const result = await resolveBrandSideSettlement({
      payoutId: "po_nl",
      campaignId: "camp_nl",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(321_400);
    expect(result.currency).toBe("EUR");
  });

  it("EUR brand, nl_vat creator: pays the line amount plus creator VAT while the brand total excludes it", async () => {
    mockBrandInvoice(150_000, 49_500, null, {
      taxIdTypes: ["nl_kvk", "nl_vat"],
      taxCountry: "NL",
    });

    const result = await resolveBrandSideSettlement({
      payoutId: "po_nl_creator",
      campaignId: "camp_nl_creator",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 181_500,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(181_500);
    expect(result.currency).toBe("EUR");
  });

  it("USD brand: skips BalanceTransaction read, transfer in USD, line-item exactly", async () => {
    mockBrandInvoice(444_800, 123_400, null);

    const result = await resolveBrandSideSettlement({
      payoutId: "po_usd",
      campaignId: "camp_usd",
      brandCurrency: "USD",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(321_400);
    expect(result.currency).toBe("USD");
    expect(stripe.balanceTransactions.retrieve).not.toHaveBeenCalled();
  });

  it("EUR brand, open invoice: resolves the line amount from the balance, with no charge lookup", async () => {
    mockBrandInvoice(444_800, 123_400, null, undefined, "open");

    const result = await resolveBrandSideSettlement({
      payoutId: "po_eur",
      campaignId: "camp_eur",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result).toEqual({
      kind: "resolved",
      amountCents: 321_400,
      currency: "EUR",
      sourceTransactionId: null,
      sourceAmountCents: null,
    });
    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
    expect(stripe.charges.retrieve).not.toHaveBeenCalled();
  });

  it("EUR brand, paid by card: pins the Transfer to the charge", async () => {
    mockBrandInvoice(444_800, 123_400, null);

    const result = await resolveBrandSideSettlement({
      payoutId: "po_eur",
      campaignId: "camp_eur",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result).toMatchObject({
      kind: "resolved",
      sourceTransactionId: "ch_test",
    });
  });

  it("EUR brand, paid by card: reports the charge amount as the ceiling for tied Transfers", async () => {
    mockBrandInvoice(444_800, 123_400, { amount: 568_200, currency: "eur" });

    const result = await resolveBrandSideSettlement({
      payoutId: "po_eur",
      campaignId: "camp_eur",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result).toMatchObject({
      sourceTransactionId: "ch_test",
      sourceAmountCents: 568_200,
    });
  });

  it("GBP brand, open invoice: defers because the received amount is unknown until the brand pays", async () => {
    mockBrandInvoice(444_800, 123_400, null, undefined, "open");

    const result = await resolveBrandSideSettlement({
      payoutId: "po_gbp",
      campaignId: "camp_gbp",
      brandCurrency: "GBP",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result).toEqual({
      kind: "deferred",
      reason:
        "The brand invoice is in GBP, which Stripe converts when the brand pays. The payout amount is unknown until then, so this payout cannot be released early",
    });
    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
  });

  it("GBP brand (unmatched): reads BalanceTransaction and creates Transfer in EUR", async () => {
    // Brand pays £5,682 = £4,448 line items + £1,234 platform fee.
    // Stripe converts GBP → EUR on the platform balance: BT.amount = €4,890.25.
    // This single creator's line item is £3,214.
    // floor(489_025 * 321_400 / 568_200) = 276_614 EUR cents.
    mockBrandInvoice(444_800, 123_400, {
      amount: 489_025,
      currency: "eur",
      exchange_rate: 0.860657,
    });

    const result = await resolveBrandSideSettlement({
      payoutId: "po_gbp",
      campaignId: "camp_gbp",
      brandCurrency: "GBP",
      lineItemBrandAmountCents: 321_400,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(276_614);
    expect(result.currency).toBe("EUR");
  });

  it("GBP brand with two equal lines: each payout gets 40.00 of the 80.01 received", async () => {
    mockBrandInvoice(10_000, 0, {
      amount: 8_001,
      currency: "eur",
      exchange_rate: 0.8001,
    });

    const result = await resolveBrandSideSettlement({
      payoutId: "po_half",
      campaignId: "camp_half",
      brandCurrency: "GBP",
      lineItemBrandAmountCents: 5_000,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(4_000);
    expect(result.currency).toBe("EUR");
  });

  it("splits against the brand total, which excludes creator VAT", async () => {
    // Brand invoice total is 300_000 (200_000 subtotal + 100_000 fee).
    // The creator is a Dutch VAT-registered business, but creator VAT is not billed to the brand.
    // Stripe converts to EUR on the platform balance: BT.amount = 150_000 (half of the total).
    // This creator's line item, gross of VAT, is 242_000 (200_000 + 42_000).
    // 150_000 * 242_000 / 300_000 = 121_000 EUR cents.
    mockBrandInvoice(
      200_000,
      100_000,
      {
        amount: 150_000,
        currency: "eur",
        exchange_rate: 0.5,
      },
      { taxIdTypes: ["nl_kvk", "nl_vat"], taxCountry: "NL" },
    );

    const result = await resolveBrandSideSettlement({
      payoutId: "po_vat",
      campaignId: "camp_vat",
      brandCurrency: "GBP",
      lineItemBrandAmountCents: 242_000,
    });

    expect(result.kind).toBe("resolved");
    if (result.kind !== "resolved") return;
    expect(result.amountCents).toBe(121_000);
    expect(result.currency).toBe("EUR");
  });

  it("ineligible when the share rounds down to zero cents", async () => {
    mockBrandInvoice(2, 0, {
      amount: 1,
      currency: "eur",
      exchange_rate: 0.5,
    });

    const result = await resolveBrandSideSettlement({
      payoutId: "po_zero",
      campaignId: "camp_zero",
      brandCurrency: "GBP",
      lineItemBrandAmountCents: 1,
    });

    expect(result).toEqual({
      kind: "ineligible",
      reason: "The share of the received amount for this payout is 0",
    });
  });

  it("ineligible when neither line items nor platform fee are positive", async () => {
    mockBrandInvoice(0, 0, null);
    const result = await resolveBrandSideSettlement({
      payoutId: "po_3",
      campaignId: "camp_3",
      brandCurrency: "EUR",
      lineItemBrandAmountCents: 0,
    });
    expect(result.kind).toBe("ineligible");
  });
});

describe("readInvoiceFundsAvailableAt", () => {
  function mockInvoiceCharge(
    balance_transaction: Stripe.BalanceTransaction | string | null,
  ) {
    const charge = {
      id: "ch_test",
      payment_method_details: { type: "card" },
      balance_transaction,
    } as unknown as Stripe.Charge;
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue({
      payments: {
        data: [
          {
            is_default: true,
            status: "paid",
            payment: {
              type: "payment_intent",
              payment_intent: { latest_charge: charge },
            },
          },
        ],
      },
    } as never);
    vi.mocked(stripe.charges.retrieve).mockResolvedValue(charge as never);
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("converts the balance transaction's available_on to a Date", async () => {
    mockInvoiceCharge({
      available_on: 1_757_376_000,
    } as unknown as Stripe.BalanceTransaction);

    await expect(readInvoiceFundsAvailableAt("in_1")).resolves.toEqual(
      new Date(1_757_376_000 * 1000),
    );
  });

  it("retrieves the balance transaction by id when it is not expanded", async () => {
    mockInvoiceCharge("txn_abc");
    vi.mocked(stripe.balanceTransactions.retrieve).mockResolvedValueOnce({
      available_on: 1_757_376_000,
    } as unknown as Stripe.Response<Stripe.BalanceTransaction>);

    await expect(readInvoiceFundsAvailableAt("in_1")).resolves.toEqual(
      new Date(1_757_376_000 * 1000),
    );
    expect(stripe.balanceTransactions.retrieve).toHaveBeenCalledWith(
      "txn_abc",
      undefined,
      undefined,
    );
  });

  it("returns null for an out-of-band payment with no charge", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue({
      payments: { data: [] },
    } as never);

    await expect(readInvoiceFundsAvailableAt("in_1")).resolves.toBeNull();
    expect(stripe.charges.retrieve).not.toHaveBeenCalled();
  });
});
