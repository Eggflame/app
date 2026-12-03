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
import {
  createSelfBilledInvoiceDraft,
  finalizeSelfBilledInvoiceDraft,
  issueSelfBilledInvoice,
} from "./issue";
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
  it("creates the draft invoice before its item and attaches the item to that draft", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, { id: "in_1", status: "draft" });
    resolve(createSelfBilledInvoice, draftRow("in_1"));

    await createSelfBilledInvoiceDraft(baseInput());

    const draftOrder = vi.mocked(createDraftSelfBilledInvoice).mock
      .invocationCallOrder[0];
    const itemOrder = vi.mocked(createBuyerInvoiceItem).mock
      .invocationCallOrder[0];
    expect(draftOrder).toBeLessThan(itemOrder ?? 0);
    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "in_1",
        idempotencyKey: "payout-po_1-invoice-item",
      }),
    );
  });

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

  it("resumes a persisted draft: skips the item and draft steps and finalizes it", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, draftRow("in_draft"));
    resolve(finalizeSelfBilledInvoice, { id: "in_draft", status: "open" });
    resolve(paySelfBilledInvoiceOutOfBand, {
      id: "in_draft",
      status: "paid",
      number: "EFA-003",
    });

    const result = await issueSelfBilledInvoice(baseInput());

    expect(createBuyerInvoiceItem).not.toHaveBeenCalled();
    expect(createDraftSelfBilledInvoice).not.toHaveBeenCalled();
    expect(createSelfBilledInvoice).not.toHaveBeenCalled();
    expect(finalizeSelfBilledInvoice).toHaveBeenCalledWith({
      stripeAccountId: "acct_1",
      invoiceId: "in_draft",
      idempotencyKey: "payout-po_1-invoice-finalize",
    });
    expect(updateSelfBilledInvoice).toHaveBeenCalledWith(
      "sbi_1",
      expect.objectContaining({
        stripeInvoiceNumber: "EFA-003",
        stripeInvoiceStatus: "paid",
      }),
    );
    expect(result).toEqual({
      selfBilledInvoiceId: "sbi_1",
      stripeInvoiceId: "in_draft",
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

  it.each([50_000, 10_000, 12_345, 3, 9])(
    "posts the landed %i cents with the inclusive Dutch VAT rate for nl_vat, so the total equals the transfer",
    async (landed) => {
      resolve(findSelfBilledInvoiceByPayoutId, null);
      resolve(ensureNlVatTaxRate, "txr_nl_inclusive");
      resolve(createDraftSelfBilledInvoice, { id: "in_vat" });
      resolve(finalizeSelfBilledInvoice, { id: "in_vat", status: "paid" });
      resolve(createSelfBilledInvoice, draftRow("in_vat", "sbi_vat"));

      const input = baseInput();
      await issueSelfBilledInvoice({
        ...input,
        lineItem: { ...input.lineItem, amountCents: landed },
        vatTreatment: "nl_vat",
      });

      expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
        inclusive: true,
        stripeAccountId: "acct_1",
        idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
      });
      expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
        expect.objectContaining({
          taxRateId: "txr_nl_inclusive",
          lineItem: expect.objectContaining({ amountCents: landed }),
          idempotencyKey: "payout-po_1-invoice-item",
        }),
      );
      expect(createDraftSelfBilledInvoice).toHaveBeenCalledWith(
        expect.objectContaining({
          footer:
            "Self-billing. Invoice issued by the customer on behalf of the supplier.",
          amountTaxDisplay: "exclude_tax",
          metadata: expect.objectContaining({ vat_treatment: "nl_vat" }),
          idempotencyKey: "payout-po_1-invoice",
        }),
      );
    },
  );

  it("ensures the inclusive Dutch VAT rate and keeps the landed amount for nl_vat_inclusive", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(ensureNlVatTaxRate, "txr_nl_inclusive");
    resolve(createDraftSelfBilledInvoice, { id: "in_vat_inclusive" });
    resolve(finalizeSelfBilledInvoice, {
      id: "in_vat_inclusive",
      status: "paid",
    });
    resolve(
      createSelfBilledInvoice,
      draftRow("in_vat_inclusive", "sbi_vat_inclusive"),
    );

    await issueSelfBilledInvoice({
      ...baseInput(),
      vatTreatment: "nl_vat_inclusive",
    });

    expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
      inclusive: true,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });
    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({
        taxRateId: "txr_nl_inclusive",
        lineItem: expect.objectContaining({ amountCents: 50_000 }),
      }),
    );
    expect(createDraftSelfBilledInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        footer:
          "Self-billing. Invoice issued by the customer on behalf of the supplier.",
        amountTaxDisplay: "exclude_tax",
        metadata: expect.objectContaining({
          vat_treatment: "nl_vat_inclusive",
        }),
      }),
    );
  });

  it("derives reverse_charge from the creator's tax data without touching tax rates", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(createDraftSelfBilledInvoice, { id: "in_1" });
    resolve(finalizeSelfBilledInvoice, { id: "in_1", status: "paid" });
    resolve(createSelfBilledInvoice, draftRow("in_1"));

    await issueSelfBilledInvoice({
      ...baseInput(),
      creator: {
        id: "cr_1",
        stripeAccountId: "acct_1",
        taxIdTypes: ["de_vat"],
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
    expect(updateSelfBilledInvoice).not.toHaveBeenCalled();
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

  it("keeps the landed amount and the inclusive tax rate for nl_vat_inclusive", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, null);
    resolve(ensureNlVatTaxRate, "txr_nl_inclusive");
    resolve(createDraftSelfBilledInvoice, {
      id: "in_draft_inclusive",
      status: "draft",
      amount_due: 50_000,
      currency: "eur",
    });
    resolve(createSelfBilledInvoice, draftRow("in_draft_inclusive"));

    await createSelfBilledInvoiceDraft({
      ...baseInput(),
      vatTreatment: "nl_vat_inclusive",
    });

    expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
      inclusive: true,
      stripeAccountId: "acct_1",
      idempotencyKey: "creator-cr_1-nl-vat-tax-rate",
    });
    expect(createBuyerInvoiceItem).toHaveBeenCalledWith(
      expect.objectContaining({
        taxRateId: "txr_nl_inclusive",
        lineItem: expect.objectContaining({ amountCents: 50_000 }),
      }),
    );
  });

  it("returns the existing row without calling Stripe", async () => {
    resolve(findSelfBilledInvoiceByPayoutId, draftRow("in_existing"));

    const draft = await createSelfBilledInvoiceDraft(baseInput());

    expect(draft).toEqual(draftRow("in_existing"));
    expect(createBuyerInvoiceItem).not.toHaveBeenCalled();
    expect(createDraftSelfBilledInvoice).not.toHaveBeenCalled();
    expect(createSelfBilledInvoice).not.toHaveBeenCalled();
  });
});

describe("finalizeSelfBilledInvoiceDraft", () => {
  it("returns the row as is when it is no longer a draft", async () => {
    const result = await finalizeSelfBilledInvoiceDraft({
      ...draftRow("in_paid"),
      stripeInvoiceStatus: "paid",
    });

    expect(result).toEqual({
      selfBilledInvoiceId: "sbi_1",
      stripeInvoiceId: "in_paid",
    });
    expect(finalizeSelfBilledInvoice).not.toHaveBeenCalled();
    expect(paySelfBilledInvoiceOutOfBand).not.toHaveBeenCalled();
    expect(updateSelfBilledInvoice).not.toHaveBeenCalled();
  });

  it("writes the summed total_taxes to stripeInvoiceTax", async () => {
    resolve(finalizeSelfBilledInvoice, {
      id: "in_vat",
      status: "open",
      total_taxes: [{ amount: 10_500 }],
    });
    resolve(paySelfBilledInvoiceOutOfBand, {
      id: "in_vat",
      status: "paid",
      number: "EFA-004",
      total_taxes: [{ amount: 10_500 }],
    });

    await finalizeSelfBilledInvoiceDraft(draftRow("in_vat"));

    expect(updateSelfBilledInvoice).toHaveBeenCalledWith(
      "sbi_1",
      expect.objectContaining({ stripeInvoiceTax: 10_500 }),
    );
  });

  it("writes 0 to stripeInvoiceTax when the invoice has no tax", async () => {
    resolve(finalizeSelfBilledInvoice, { id: "in_1", status: "paid" });

    await finalizeSelfBilledInvoiceDraft(draftRow("in_1"));

    expect(updateSelfBilledInvoice).toHaveBeenCalledWith(
      "sbi_1",
      expect.objectContaining({ stripeInvoiceTax: 0 }),
    );
  });
});
