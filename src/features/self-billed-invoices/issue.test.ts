import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({
  findSelfBilledInvoiceByPayoutId: vi.fn(),
  createSelfBilledInvoice: vi.fn(),
}));

vi.mock("./stripe", () => ({
  createBuyerInvoiceItem: vi.fn(),
  createDraftSelfBilledInvoice: vi.fn(),
  finalizeSelfBilledInvoice: vi.fn(),
  paySelfBilledInvoiceOutOfBand: vi.fn(),
}));

vi.mock("./nl-vat-tax-rate", () => ({
  ensureNlVatTaxRate: vi.fn(),
}));

vi.mock("@/lib/logger");

import { resolve } from "@/test/helpers";
import { createSelfBilledInvoice, findSelfBilledInvoiceByPayoutId } from "./db";
import { issueSelfBilledInvoice } from "./issue";
import { ensureNlVatTaxRate } from "./nl-vat-tax-rate";
import {
  createBuyerInvoiceItem,
  createDraftSelfBilledInvoice,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";

function baseInput() {
  return {
    payout: { id: "po_1" },
    campaign: { id: "cmp_1", referenceId: "REF-1", name: "Spring Drop" },
    creator: {
      id: "cr_1",
      stripeAccountId: "acct_1",
      taxId: null,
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
    resolve(createSelfBilledInvoice, {
      id: "sbi_1",
    });

    const result = await issueSelfBilledInvoice(baseInput());

    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeAccountId: "acct_1",
        customerId: "cus_buyer_1",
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
        footer: "Outside scope of EU VAT.",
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
    expect(createSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeInvoiceId: "in_1",
        payoutId: "po_1",
        campaignId: "cmp_1",
        creatorId: "cr_1",
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmount: 50_000,
        stripeInvoiceHostedUrl: "https://stripe/host",
        stripeInvoicePaidAt: new Date(1_700_000_000 * 1000),
      }),
    );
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
    resolve(createSelfBilledInvoice, {
      id: "sbi_zero",
    });

    await issueSelfBilledInvoice({
      ...baseInput(),
      lineItem: { description: "Free post", amountCents: 0, currency: "EUR" },
    });

    expect(paySelfBilledInvoiceOutOfBand).not.toHaveBeenCalled();
    expect(createSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmount: 0,
        stripeInvoiceHostedUrl: "https://stripe/host-zero",
      }),
    );
  });

  it("ensures the Dutch VAT rate, taxes the item and uses the plain self-billing footer for nl_vat", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(ensureNlVatTaxRate, "txr_nl");
    resolve(createDraftSelfBilledInvoice, { id: "in_vat" });
    resolve(finalizeSelfBilledInvoice, { id: "in_vat", status: "paid" });
    resolve(createSelfBilledInvoice, { id: "sbi_vat" });

    await issueSelfBilledInvoice({ ...baseInput(), vatTreatment: "nl_vat" });

    expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
      creator: expect.objectContaining({
        id: "cr_1",
        stripeAccountId: "acct_1",
      }),
    });
    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({ taxRateId: "txr_nl" }),
    );
    expect(createDraftSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        footer:
          "Self-billing. Invoice issued by the customer on behalf of the supplier.",
        metadata: expect.objectContaining({ vat_treatment: "nl_vat" }),
      }),
    );
  });

  it("derives reverse_charge from the creator's tax data without touching tax rates", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, { id: "in_1" });
    resolve(finalizeSelfBilledInvoice, { id: "in_1", status: "paid" });
    resolve(createSelfBilledInvoice, { id: "sbi_1" });

    await issueSelfBilledInvoice({
      ...baseInput(),
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        taxId: "DE123",
        taxCountry: "DE",
      },
    });

    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createDraftSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        footer: expect.stringContaining("VAT reverse charge"),
        metadata: expect.objectContaining({ vat_treatment: "reverse_charge" }),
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

  it("returns the existing row without calling Stripe when a SelfBilledInvoice already exists for the payout", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, {
      id: "sbi_existing",
      stripeInvoiceId: "in_existing",
    });

    const result = await issueSelfBilledInvoice(baseInput());

    expect(result).toEqual({
      selfBilledInvoiceId: "sbi_existing",
      stripeInvoiceId: "in_existing",
    });
    expect(createBuyerInvoiceItem).not.toHaveBeenCalled();
    expect(createDraftSelfBilledInvoice).not.toHaveBeenCalled();
    expect(finalizeSelfBilledInvoice).not.toHaveBeenCalled();
    expect(paySelfBilledInvoiceOutOfBand).not.toHaveBeenCalled();
    expect(createSelfBilledInvoice).not.toHaveBeenCalled();
  });
});
