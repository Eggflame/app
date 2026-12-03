import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/creators/buyer-customer", () => ({
  ensurePlatformBuyerCustomer: vi.fn(),
}));

vi.mock("@/features/payouts/db", () => ({
  getPayoutForIssuance: vi.fn(),
  setPayoutCreatorSettlement: vi.fn(),
  setPayoutSelfBillingStatus: vi.fn(),
}));

vi.mock("@/features/payouts/settlement", () => ({
  readCreatorSettlement: vi.fn(),
}));

vi.mock("@/features/payouts/stripe", () => ({
  getStripeTransferWithDestinationPayment: vi.fn(),
  tagTransferWithSelfBilledInvoice: vi.fn(),
}));

vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(),
}));

vi.mock("./db", () => ({
  findSelfBilledInvoiceByPayoutId: vi.fn(),
}));

vi.mock("./issue", () => ({
  createSelfBilledInvoiceDraft: vi.fn(),
  finalizeSelfBilledInvoiceDraft: vi.fn(),
  issueSelfBilledInvoice: vi.fn(),
}));

vi.mock("@/lib/logger");

import { ensurePlatformBuyerCustomer } from "@/features/creators/buyer-customer";
import {
  getPayoutForIssuance,
  setPayoutCreatorSettlement,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import {
  getStripeTransferWithDestinationPayment,
  tagTransferWithSelfBilledInvoice,
} from "@/features/payouts/stripe";
import { getPlatform } from "@/features/platform/db";
import { resolve } from "@/test/helpers";
import { findSelfBilledInvoiceByPayoutId } from "./db";
import {
  createSelfBilledInvoiceDraft,
  finalizeSelfBilledInvoiceDraft,
  issueSelfBilledInvoice,
} from "./issue";
import {
  draftForPayout,
  finalizeForPayout,
  issueForPayout,
} from "./issue-for-payout";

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
        taxIdTypes: [],
        taxCountry: null,
      },
    },
    ...overrides,
  };
}

function draftRow() {
  return {
    id: "sbi_1",
    payoutId: "po_1",
    stripeInvoiceId: "in_1",
    stripeAccountId: "acct_1",
    stripeInvoiceStatus: "draft",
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
  resolve(createSelfBilledInvoiceDraft, draftRow());
  resolve(finalizeSelfBilledInvoiceDraft, {
    selfBilledInvoiceId: "sbi_1",
    stripeInvoiceId: "in_1",
  });
  resolve(findSelfBilledInvoiceByPayoutId, draftRow());
});

describe("issueForPayout", () => {
  describe("missing creator settlement", () => {
    const transfer = { id: "tr_1", destination_payment: { id: "py_1" } };

    beforeEach(() => {
      resolve(
        getPayoutForIssuance,
        loadedPayout({ creatorCurrency: null, creatorCurrencyAmount: null }),
      );
      resolve(getStripeTransferWithDestinationPayment, transfer);
      resolve(readCreatorSettlement, {
        creatorAmountCents: 48_000,
        creatorCurrency: "eur",
        exchangeRate: 1,
      });
    });

    it("reads the transfer from Stripe, persists the settlement and issues in it", async () => {
      await issueForPayout({ payoutId: "po_1" });

      expect(getStripeTransferWithDestinationPayment).toHaveBeenCalledWith(
        "tr_1",
      );
      expect(readCreatorSettlement).toHaveBeenCalledWith({
        transfer,
        stripeAccountId: "acct_1",
      });
      expect(setPayoutCreatorSettlement).toHaveBeenCalledWith("po_1", {
        creatorCurrency: "eur",
        creatorCurrencyAmount: 48_000,
      });
      expect(issueSelfBilledInvoice).toHaveBeenCalledWith(
        expect.objectContaining({
          lineItem: expect.objectContaining({
            amountCents: 48_000,
            currency: "eur",
          }),
        }),
      );
      const [persisted] = vi.mocked(setPayoutCreatorSettlement).mock
        .invocationCallOrder;
      const [issued] = vi.mocked(issueSelfBilledInvoice).mock
        .invocationCallOrder;
      expect(persisted).toBeLessThan(issued ?? 0);
    });

    it("backfills for a draft too", async () => {
      await draftForPayout({ payoutId: "po_1" });

      expect(setPayoutCreatorSettlement).toHaveBeenCalledTimes(1);
      expect(createSelfBilledInvoiceDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          lineItem: expect.objectContaining({
            amountCents: 48_000,
            currency: "eur",
          }),
        }),
      );
    });

    it("fails with a clear reason and writes nothing when Stripe cannot give the settlement", async () => {
      vi.mocked(readCreatorSettlement).mockRejectedValue(
        new Error("Transfer tr_1 is missing an expanded destination_payment"),
      );

      await expect(issueForPayout({ payoutId: "po_1" })).rejects.toThrow(
        /could not read the creator settlement from Stripe transfer tr_1: .*destination_payment/,
      );
      expect(setPayoutCreatorSettlement).not.toHaveBeenCalled();
      expect(issueSelfBilledInvoice).not.toHaveBeenCalled();
    });

    it("does not read Stripe when the payout already has its settlement", async () => {
      resolve(getPayoutForIssuance, loadedPayout());

      await issueForPayout({ payoutId: "po_1" });

      expect(getStripeTransferWithDestinationPayment).not.toHaveBeenCalled();
      expect(setPayoutCreatorSettlement).not.toHaveBeenCalled();
    });
  });

  describe("VAT treatment", () => {
    it("issues with the stored override on a retry that passes no treatment", async () => {
      resolve(
        getPayoutForIssuance,
        loadedPayout({
          vatTreatmentOverride: "nl_vat_inclusive",
          lineItem: {
            description: "Reel post",
            creator: {
              id: "cr_1",
              stripeAccountId: "acct_1",
              stripeBuyerCustomerId: "cus_buyer_1",
              taxIdTypes: ["eu_vat"],
              taxCountry: "NL",
            },
          },
        }),
      );

      await issueForPayout({ payoutId: "po_1" });

      expect(issueSelfBilledInvoice).toHaveBeenCalledWith({
        payout: { id: "po_1" },
        campaign: { id: "cmp_1", referenceId: "REF-1", name: "Spring Drop" },
        creator: {
          id: "cr_1",
          stripeAccountId: "acct_1",
          taxIdTypes: ["eu_vat"],
          taxCountry: "NL",
        },
        lineItem: {
          description: "Reel post",
          amountCents: 50_000,
          currency: "EUR",
        },
        buyerCustomerId: "cus_buyer_1",
        vatTreatment: "nl_vat_inclusive",
      });
    });

    it("applies the stored override to a draft", async () => {
      resolve(
        getPayoutForIssuance,
        loadedPayout({ vatTreatmentOverride: "nl_vat_inclusive" }),
      );

      await draftForPayout({ payoutId: "po_1" });

      expect(createSelfBilledInvoiceDraft).toHaveBeenCalledWith(
        expect.objectContaining({ vatTreatment: "nl_vat_inclusive" }),
      );
    });

    it("leaves the treatment to derivation when the payout has no override", async () => {
      resolve(
        getPayoutForIssuance,
        loadedPayout({ vatTreatmentOverride: null }),
      );

      await issueForPayout({ payoutId: "po_1" });

      expect(issueSelfBilledInvoice).toHaveBeenCalledWith(
        expect.objectContaining({ vatTreatment: undefined }),
      );
    });
  });

  it("returns successfully and keeps status issued when transfer-tagging fails (tag is metadata-only)", async () => {
    vi.mocked(tagTransferWithSelfBilledInvoice).mockRejectedValue(
      new Error("Stripe is down"),
    );

    const result = await issueForPayout({ payoutId: "po_1" });

    expect(setPayoutSelfBillingStatus).toHaveBeenCalledWith("po_1", "issued");
    expect(result.stripeInvoiceId).toBe("in_1");
  });

  it("forwards the VAT treatment override to the issuer", async () => {
    await issueForPayout({ payoutId: "po_1", vatTreatment: "nl_vat" });

    expect(issueSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ vatTreatment: "nl_vat" }),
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

describe("draftForPayout", () => {
  it("creates the draft with the same preconditions and leaves the payout pending", async () => {
    const result = await draftForPayout({
      payoutId: "po_1",
      vatTreatment: "nl_vat",
    });

    expect(ensurePlatformBuyerCustomer).toHaveBeenCalledOnce();
    expect(createSelfBilledInvoiceDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        payout: { id: "po_1" },
        buyerCustomerId: "cus_buyer_1",
        vatTreatment: "nl_vat",
      }),
    );
    expect(issueSelfBilledInvoice).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
    expect(tagTransferWithSelfBilledInvoice).not.toHaveBeenCalled();
    expect(result).toEqual({ stripeInvoiceId: "in_1", transferId: "tr_1" });
  });

  it("throws and does no work if the payout has no stripeTransferId", async () => {
    resolve(getPayoutForIssuance, loadedPayout({ stripeTransferId: null }));

    await expect(draftForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /stripeTransferId/,
    );
    expect(createSelfBilledInvoiceDraft).not.toHaveBeenCalled();
  });
});

describe("finalizeForPayout", () => {
  it("finalizes the persisted draft, flips status to issued, and tags the transfer", async () => {
    const result = await finalizeForPayout({ payoutId: "po_1" });

    expect(finalizeSelfBilledInvoiceDraft).toHaveBeenCalledWith(draftRow());
    expect(ensurePlatformBuyerCustomer).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).toHaveBeenCalledWith("po_1", "issued");
    expect(tagTransferWithSelfBilledInvoice).toHaveBeenCalledWith({
      transferId: "tr_1",
      stripeInvoiceId: "in_1",
      stripeAccountId: "acct_1",
    });
    expect(result).toEqual({ stripeInvoiceId: "in_1", transferId: "tr_1" });
  });

  it("throws when the payout has no self-billed invoice row", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);

    await expect(finalizeForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /no self-billed invoice draft/,
    );
    expect(finalizeSelfBilledInvoiceDraft).not.toHaveBeenCalled();
    expect(setPayoutSelfBillingStatus).not.toHaveBeenCalled();
  });

  it("throws when the payout has no stripeTransferId", async () => {
    resolve(getPayoutForIssuance, loadedPayout({ stripeTransferId: null }));

    await expect(finalizeForPayout({ payoutId: "po_1" })).rejects.toThrow(
      /stripeTransferId/,
    );
    expect(finalizeSelfBilledInvoiceDraft).not.toHaveBeenCalled();
  });
});
