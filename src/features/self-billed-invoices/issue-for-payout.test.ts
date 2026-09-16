import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/creators/buyer-customer", () => ({
  ensurePlatformBuyerCustomer: vi.fn(),
}));

vi.mock("@/features/payouts/db", () => ({
  getPayoutForIssuance: vi.fn(),
  setPayoutSelfBillingStatus: vi.fn(),
}));

vi.mock("@/features/payouts/stripe", () => ({
  tagTransferWithSelfBilledInvoice: vi.fn(),
}));

vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(),
}));

vi.mock("./issue", () => ({
  issueSelfBilledInvoice: vi.fn(),
}));

vi.mock("@/lib/logger");

import { ensurePlatformBuyerCustomer } from "@/features/creators/buyer-customer";
import {
  getPayoutForIssuance,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import { tagTransferWithSelfBilledInvoice } from "@/features/payouts/stripe";
import { getPlatform } from "@/features/platform/db";
import { resolve } from "@/test/helpers";
import { issueSelfBilledInvoice } from "./issue";
import { issueForPayout } from "./issue-for-payout";

function loadedPayout(overrides: Record<string, unknown> = {}) {
  return {
    id: "po_1",
    stripeTransferId: "tr_1",
    creatorCurrency: "EUR",
    creatorCurrencyAmount: 50_000,
    campaign: {
      id: "cmp_1",
      referenceId: "REF-1",
      name: "Spring Drop",
    },
    lineItem: {
      description: "Reel post",
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        stripeBuyerCustomerId: "cus_buyer_1",
        taxId: null,
        taxCountry: null,
      },
    },
    ...overrides,
  };
}

function loadedPlatform() {
  return {
    legalName: "Eggflame BV",
    contactEmail: "billing@eggflame.com",
    taxId: "NL000",
    taxIdType: "eu_vat",
    address: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(getPayoutForIssuance, loadedPayout());
  resolve(getPlatform, loadedPlatform());
  resolve(ensurePlatformBuyerCustomer, "cus_buyer_1");
  resolve(issueSelfBilledInvoice, {
    selfBilledInvoiceId: "sbi_1",
    stripeInvoiceId: "in_1",
  });
});

describe("issueForPayout", () => {
  it("returns successfully and keeps status issued when transfer-tagging fails (tag is metadata-only)", async () => {
    vi.mocked(tagTransferWithSelfBilledInvoice).mockRejectedValue(
      new Error("Stripe is down"),
    );

    const result = await issueForPayout({ payoutId: "po_1" });

    expect(setPayoutSelfBillingStatus).toHaveBeenCalledWith("po_1", "issued");
    expect(result.stripeInvoiceId).toBe("in_1");
  });

  it("forwards tax rates and footer override to the issuer", async () => {
    await issueForPayout({
      payoutId: "po_1",
      taxRateIds: ["txr_nl"],
      footer: "Self-billing only.",
    });

    expect(issueSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        taxRateIds: ["txr_nl"],
        footer: "Self-billing only.",
      }),
    );
  });

  it("throws and does no work if the payout has no stripeTransferId", async () => {
    resolve(getPayoutForIssuance, loadedPayout({ stripeTransferId: null }));

    await expect(issueForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /stripeTransferId/,
    );
    expect(ensurePlatformBuyerCustomer).not.toHaveBeenCalled();
    expect(issueSelfBilledInvoice).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
  });

  it("throws if creator-side settlement amount/currency is missing", async () => {
    resolve(
      getPayoutForIssuance,
      loadedPayout({ creatorCurrencyAmount: null }),
    );

    await expect(issueForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /settlement/,
    );
    expect(ensurePlatformBuyerCustomer).not.toHaveBeenCalled();
  });

  it("throws if Platform settings are missing", async () => {
    resolve(getPlatform, null);

    await expect(issueForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /Platform settings/,
    );
    expect(ensurePlatformBuyerCustomer).not.toHaveBeenCalled();
  });

  it("propagates issuance failures and does not flip status to issued", async () => {
    vi.mocked(issueSelfBilledInvoice).mockRejectedValue(
      new Error("Stripe rejected the invoice"),
    );

    await expect(issueForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /Stripe rejected/,
    );
    expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
    expect(tagTransferWithSelfBilledInvoice).not.toHaveBeenCalled();
  });

  it("ensures the buyer customer, issues the invoice, flips status to issued, and tags the transfer", async () => {
    const result = await issueForPayout({ payoutId: "po_1" });

    expect(ensurePlatformBuyerCustomer).toHaveBeenCalledOnce();
    expect(issueSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        payout: { id: "po_1" },
        buyerCustomerId: "cus_buyer_1",
        lineItem: expect.objectContaining({
          amountCents: 50_000,
          currency: "EUR",
        }),
      }),
    );
    expect(setPayoutSelfBillingStatus).toHaveBeenCalledWith("po_1", "issued");
    expect(tagTransferWithSelfBilledInvoice).toHaveBeenCalledWith({
      transferId: "tr_1",
      stripeInvoiceId: "in_1",
      stripeAccountId: "acct_1",
    });
    expect(result).toEqual({
      stripeInvoiceId: "in_1",
      transferId: "tr_1",
    });
  });
});
