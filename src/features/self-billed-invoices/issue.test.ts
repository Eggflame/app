import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({
  findSelfBilledInvoiceByPayoutId: vi.fn(),
  createSelfBilledInvoice: vi.fn(),
  updateSelfBilledInvoice: vi.fn(),
}));

vi.mock("./stripe", () => ({
  createBuyerInvoiceItem: vi.fn(),
  createDraftSelfBilledInvoice: vi.fn(),
  finalizeSelfBilledInvoice: vi.fn(),
  paySelfBilledInvoiceOutOfBand: vi.fn(),
}));

vi.mock("@/lib/nl-vat-tax-rate", () => ({
  ensureNlVatTaxRate: vi.fn(),
}));

vi.mock("@/lib/logger");

import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { resolve } from "@/test/helpers";
import {
  createSelfBilledInvoice,
  findSelfBilledInvoiceByPayoutId,
  updateSelfBilledInvoice,
} from "./db";
import { createSelfBilledInvoiceDraft, issueSelfBilledInvoice } from "./issue";
import {
  createBuyerInvoiceItem,
  createDraftSelfBilledInvoice,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";

function draftRow(stripeInvoiceId: string, id = "sbi_1") {
  return {
    id,
    payoutId: "po_1",
    stripeInvoiceId,
    stripeAccountId: "acct_1",
    stripeInvoiceStatus: "draft",
  };
}

function baseInput() {
  return {
    payout: { id: "po_1" },
    campaign: { id: "cmp_1", referenceId: "REF-1", name: "Spring Drop" },
    creator: {
      id: "cr_1",
      stripeAccountId: "acct_1",
      taxIdTypes: [],
      taxCountry: null,
    },
    lineItem: {
      description: "Reel post",
      amountCents: 50_000,
      currency: "EUR",
    },
    buyerCustomerId: "cus_buyer_1",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("issueSelfBilledInvoice", () => {
  it("runs the full Stripe sequence and persists the row with per-step idempotency keys keyed on payoutId", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, {
      id: "in_1",
      status: "draft",
      amount_due: 50_000,
      currency: "eur",
    });
    resolve(finalizeSelfBilledInvoice, {
      id: "in_1",
      status: "open",
      number: "EFA-001",
    });
    resolve(paySelfBilledInvoiceOutOfBand, {
      id: "in_1",
      status: "paid",
      number: "EFA-001",
      amount_due: 50_000,
      currency: "eur",
      hosted_invoice_url: "https://stripe/host",
      invoice_pdf: "https://stripe/pdf",
      status_transitions: { paid_at: 1_700_000_000 },
    });
    resolve(createSelfBilledInvoice, draftRow("in_1"));

    const result = await issueSelfBilledInvoice(baseInput());

    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeAccountId: "acct_1",
        customerId: "cus_buyer_1",
        invoiceId: "in_1",
        lineItem: {
          description: "[Spring Drop] Reel post",
          amountCents: 50_000,
          currency: "EUR",
        },
        taxRateId: undefined,
        idempotencyKey: "payout-po_1-invoice-item",
      }),
    );
    expect(createDraftSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "payout-po_1-invoice",
        footer:
          "Self-billing. Invoice issued by the customer on behalf of the supplier.",
        amountTaxDisplay: undefined,
        metadata: {
          payout_id: "po_1",
          campaign_id: "cmp_1",
          creator_id: "cr_1",
          vat_treatment: "none",
        },
      }),
    );
    expect(finalizeSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "in_1",
        idempotencyKey: "payout-po_1-invoice-finalize",
      }),
    );
    expect(paySelfBilledInvoiceOutOfBand).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "in_1",
        idempotencyKey: "payout-po_1-invoice-pay",
      }),
    );
    expect(createSelfBilledInvoice).toHaveBeenCalledWith({
      stripeInvoiceId: "in_1",
      stripeAccountId: "acct_1",
      payoutId: "po_1",
      campaignId: "cmp_1",
      creatorId: "cr_1",
      stripeInvoiceNumber: null,
      stripeInvoiceStatus: "draft",
      stripeInvoiceAmount: 50_000,
      stripeInvoiceCurrency: "eur",
      stripeInvoiceHostedUrl: null,
      stripeInvoicePdf: null,
      stripeInvoicePaidAt: null,
      stripeInvoiceTax: null,
    });
    expect(updateSelfBilledInvoice).toHaveBeenCalledWith("sbi_1", {
      stripeInvoiceNumber: "EFA-001",
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmount: 50_000,
      stripeInvoiceCurrency: "eur",
      stripeInvoiceHostedUrl: "https://stripe/host",
      stripeInvoicePdf: "https://stripe/pdf",
      stripeInvoicePaidAt: new Date(1_700_000_000 * 1000),
      stripeInvoiceTax: 0,
    });
    expect(result).toEqual({
      selfBilledInvoiceId: "sbi_1",
      stripeInvoiceId: "in_1",
    });
  });

  it("skips the pay step when finalize returns a paid invoice (zero-amount auto-pay)", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, {
      id: "in_zero",
    });
    resolve(finalizeSelfBilledInvoice, {
      id: "in_zero",
      status: "paid",
      number: "EFA-002",
      amount_due: 0,
      currency: "eur",
      hosted_invoice_url: "https://stripe/host-zero",
      invoice_pdf: "https://stripe/pdf-zero",
      status_transitions: { paid_at: 1_700_000_000 },
    });
    resolve(createSelfBilledInvoice, draftRow("in_zero", "sbi_zero"));

    await issueSelfBilledInvoice({
      ...baseInput(),
      lineItem: { description: "Free post", amountCents: 0, currency: "EUR" },
    });

    expect(paySelfBilledInvoiceOutOfBand).not.toHaveBeenCalled();
    expect(updateSelfBilledInvoice).toHaveBeenCalledWith(
      "sbi_zero",
      expect.objectContaining({
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmount: 0,
        stripeInvoiceHostedUrl: "https://stripe/host-zero",
      }),
    );
  });

  it("throws if Stripe returns an invoice without an id", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, {
      id: undefined,
    });

    await expect(issueSelfBilledInvoice(baseInput())).rejects.toThrow(/no id/i);
    expect(finalizeSelfBilledInvoice).not.toHaveBeenCalled();
    expect(createSelfBilledInvoice).not.toHaveBeenCalled();
  });
});

describe("createSelfBilledInvoiceDraft", () => {
  it("stops after persisting the draft row, leaving finalize and pay untouched", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(ensureNlVatTaxRate, "txr_nl");
    resolve(createDraftSelfBilledInvoice, {
      id: "in_draft",
      status: "draft",
      amount_due: 50_000,
      currency: "eur",
    });
    resolve(createSelfBilledInvoice, draftRow("in_draft"));

    const draft = await createSelfBilledInvoiceDraft({
      ...baseInput(),
      vatTreatment: "nl_vat",
    });

    expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
      inclusive: true,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });
    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({
        taxRateId: "txr_nl",
        lineItem: expect.objectContaining({ amountCents: 50_000 }),
      }),
    );
    expect(createSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeInvoiceId: "in_draft",
        stripeInvoiceStatus: "draft",
        stripeInvoiceNumber: null,
        stripeInvoiceHostedUrl: null,
      }),
    );
    expect(finalizeSelfBilledInvoice).not.toHaveBeenCalled();
    expect(paySelfBilledInvoiceOutOfBand).not.toHaveBeenCalled();
    expect(updateSelfBilledInvoice).not.toHaveBeenCalled();
    expect(draft).toEqual(draftRow("in_draft"));
  });
});
