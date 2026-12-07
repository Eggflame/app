import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

vi.mock("@/features/invoices/db", () => ({
  createInvoiceRecord: vi.fn(),
  deleteInvoiceById: vi.fn(),
  getDraftInvoicesForCampaign: vi.fn(),
  getLiveInvoiceForCampaign: vi.fn(),
  updateInvoiceStripeFields: vi.fn(),
}));

vi.mock("@/features/invoices/stripe", () => ({
  createStripeDraftInvoice: vi.fn(),
  deleteStripeDraftInvoice: vi.fn(),
  extractStripeInvoiceFields: vi.fn(() => ({
    stripeInvoiceStatus: "draft",
    stripeInvoiceAmountDue: 50_000,
  })),
  syncStripeDraftInvoice: vi.fn(),
}));

vi.mock("@/lib/nl-vat-tax-rate", () => ({
  ensureNlVatTaxRate: vi.fn(),
}));

import type { DraftInvoiceCampaign } from "@/features/campaigns/db";
import {
  deleteDraftInvoicesForCampaign,
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import {
  createInvoiceRecord,
  deleteInvoiceById,
  getDraftInvoicesForCampaign,
  getLiveInvoiceForCampaign,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import {
  createStripeDraftInvoice,
  deleteStripeDraftInvoice,
  syncStripeDraftInvoice,
} from "@/features/invoices/stripe";
import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { reject, resolve } from "@/test/helpers";

function buildBrand(overrides: Record<string, unknown> = {}) {
  return {
    stripeCustomerId: "cus_1",
    billingAddress: null,
    paymentTerms: null,
    ...overrides,
  };
}

function buildLineItem(amount = 50_000) {
  return {
    amount,
    creator: { taxIdTypes: [], taxCountry: null },
  };
}

function buildCampaign(
  overrides: Record<string, unknown> = {},
): DraftInvoiceCampaign {
  return {
    id: "cmp_1",
    brandId: "br_1",
    currency: "EUR",
    name: "Spring Drop",
    referenceId: "REF-1",
    platformFeeAmount: 0,
    paymentTermsDays: null,
    status: "draft",
    brand: buildBrand(),
    lineItems: [buildLineItem(50_000)],
    ...overrides,
  } as unknown as DraftInvoiceCampaign;
}

const baseSpec = {
  stripeCustomerId: "cus_1",
  currency: "EUR",
  description: "Spring Drop",
  amountCents: 50_000,
  reference: "REF-1",
  daysUntilDue: 30,
  taxRateId: undefined,
};

describe("ensureDraftInvoice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("an invoice whose total passes the limit is refused before Stripe is called", async () => {
    resolve(getLiveInvoiceForCampaign, null);

    const result = await ensureDraftInvoice(
      buildCampaign({
        brand: buildBrand({ billingAddress: { country: "NL" } }),
        lineItems: [buildLineItem(99_999_999)],
        platformFeeAmount: 1,
      }),
    );

    expect(result).toEqual({
      kind: "failed",
      reason: "Invoice total can be at most 999,999.99",
    });
    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(syncStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("an invoice whose total passes the limit only with VAT is refused before Stripe is called", async () => {
    resolve(getLiveInvoiceForCampaign, null);

    const result = await ensureDraftInvoice(
      buildCampaign({
        brand: buildBrand({ billingAddress: { country: "NL" } }),
        lineItems: [buildLineItem(82_644_628)],
      }),
    );

    expect(result).toEqual({
      kind: "failed",
      reason: "Invoice total can be at most 999,999.99",
    });
    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(syncStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("passes the brand's payment terms as the placeholder due window", async () => {
    resolve(getLiveInvoiceForCampaign, null);
    resolve(createStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(createInvoiceRecord, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "draft",
    });

    await ensureDraftInvoice(
      buildCampaign({ brand: buildBrand({ paymentTerms: 14 }) }),
    );

    expect(createStripeDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ daysUntilDue: 14 }),
    );
  });

  it("passes the campaign's payment terms over the brand's", async () => {
    resolve(getLiveInvoiceForCampaign, null);
    resolve(createStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(createInvoiceRecord, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "draft",
    });

    await ensureDraftInvoice(
      buildCampaign({
        paymentTermsDays: 7,
        brand: buildBrand({ paymentTerms: 14 }),
      }),
    );

    expect(createStripeDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ daysUntilDue: 7 }),
    );
  });

  it("creates a draft invoice when the campaign has no live invoice", async () => {
    resolve(getLiveInvoiceForCampaign, null);
    resolve(createStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(createInvoiceRecord, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "draft",
      stripeInvoiceAmountDue: 50_000,
    });

    const result = await ensureDraftInvoice(buildCampaign());

    expect(createStripeDraftInvoice).toHaveBeenCalledWith(baseSpec);
    expect(syncStripeDraftInvoice).not.toHaveBeenCalled();
    expect(createInvoiceRecord).toHaveBeenCalledWith({
      stripeInvoiceId: "in_1",
      brandId: "br_1",
      campaignId: "cmp_1",
      currency: "EUR",
      stripeInvoiceStatus: "draft",
      stripeInvoiceAmountDue: 50_000,
    });
    expect(result).toEqual({
      kind: "synced",
      invoice: {
        id: "inv_1",
        stripeInvoiceId: "in_1",
        stripeInvoiceStatus: "draft",
        stripeInvoiceAmountDue: 50_000,
      },
    });
  });

  it("syncs the existing Stripe invoice when a draft row already exists", async () => {
    resolve(getLiveInvoiceForCampaign, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "draft",
    });
    resolve(syncStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(updateInvoiceStripeFields, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "draft",
      stripeInvoiceAmountDue: 50_000,
    });

    const result = await ensureDraftInvoice(buildCampaign());

    expect(syncStripeDraftInvoice).toHaveBeenCalledWith("in_1", baseSpec);
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(updateInvoiceStripeFields).toHaveBeenCalledWith("inv_1", {
      stripeInvoiceStatus: "draft",
      stripeInvoiceAmountDue: 50_000,
    });
    expect(createInvoiceRecord).not.toHaveBeenCalled();
    expect(result).toEqual({
      kind: "synced",
      invoice: {
        id: "inv_1",
        stripeInvoiceId: "in_1",
        stripeInvoiceStatus: "draft",
        stripeInvoiceAmountDue: 50_000,
      },
    });
  });

  it("leaves a non-draft live invoice untouched and makes no Stripe calls", async () => {
    const live = {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "open",
    };
    resolve(getLiveInvoiceForCampaign, live);

    const result = await ensureDraftInvoice(buildCampaign());

    expect(result).toEqual({ kind: "synced", invoice: live });
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(syncStripeDraftInvoice).not.toHaveBeenCalled();
    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createInvoiceRecord).not.toHaveBeenCalled();
    expect(updateInvoiceStripeFields).not.toHaveBeenCalled();
  });

  it("charges no tax rate and prints the reverse-charge footer for a non-Dutch EU brand", async () => {
    resolve(getLiveInvoiceForCampaign, null);
    resolve(createStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(createInvoiceRecord, { id: "inv_1" });

    await ensureDraftInvoice(
      buildCampaign({
        brand: buildBrand({
          billingAddress: { country: "DE" },
          taxId: "DE123456789",
        }),
      }),
    );

    expect(ensureNlVatTaxRate).not.toHaveBeenCalled();
    expect(createStripeDraftInvoice).toHaveBeenCalledWith({
      ...baseSpec,
      taxRateId: undefined,
      footer:
        "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient. Customer VAT ID: DE123456789",
    });
  });

  it("omits the VAT ID line from the footer when the brand has none", async () => {
    resolve(getLiveInvoiceForCampaign, {
      id: "inv_1",
      stripeInvoiceId: "in_1",
      stripeInvoiceStatus: "draft",
    });
    resolve(syncStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(updateInvoiceStripeFields, { id: "inv_1" });

    await ensureDraftInvoice(
      buildCampaign({
        brand: buildBrand({ billingAddress: { country: "DE" }, taxId: null }),
      }),
    );

    expect(syncStripeDraftInvoice).toHaveBeenCalledWith(
      "in_1",
      expect.objectContaining({
        footer:
          "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient.",
        taxRateId: undefined,
      }),
    );
  });

  it("applies the platform's NL VAT tax rate for a Dutch brand", async () => {
    resolve(getLiveInvoiceForCampaign, null);
    resolve(ensureNlVatTaxRate, "txr_nl_vat");
    resolve(createStripeDraftInvoice, { id: "in_1", status: "draft" });
    resolve(createInvoiceRecord, { id: "inv_1", stripeInvoiceId: "in_1" });

    await ensureDraftInvoice(
      buildCampaign({
        brand: buildBrand({ billingAddress: { country: "NL" } }),
      }),
    );

    expect(ensureNlVatTaxRate).toHaveBeenCalledWith({
      inclusive: false,
      idempotencyKey: "platform-nl-vat-tax-rate",
    });
    expect(createStripeDraftInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ taxRateId: "txr_nl_vat" }),
    );
  });

  it("returns failed without touching Stripe when the brand has no Stripe customer", async () => {
    const result = await ensureDraftInvoice(
      buildCampaign({ brand: buildBrand({ stripeCustomerId: null }) }),
    );

    expect(result).toEqual({
      kind: "failed",
      reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
    });
    expect(getLiveInvoiceForCampaign).not.toHaveBeenCalled();
    expect(createStripeDraftInvoice).not.toHaveBeenCalled();
    expect(syncStripeDraftInvoice).not.toHaveBeenCalled();
  });

  it("wraps a Stripe failure as StripeDraftInvoiceError and writes nothing to the DB", async () => {
    resolve(getLiveInvoiceForCampaign, null);
    reject(createStripeDraftInvoice, new Error("stripe down"));

    const error = await ensureDraftInvoice(buildCampaign()).catch((e) => e);

    expect(isStripeDraftInvoiceError(error)).toBe(true);
    expect(error.message).toBe(
      "Stripe could not save the draft invoice: stripe down",
    );
    expect(createInvoiceRecord).not.toHaveBeenCalled();
    expect(updateInvoiceStripeFields).not.toHaveBeenCalled();
  });
});

describe("deleteDraftInvoicesForCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes every draft in Stripe before deleting its DB row", async () => {
    resolve(getDraftInvoicesForCampaign, [
      { id: "inv_1", stripeInvoiceId: "in_1" },
      { id: "inv_2", stripeInvoiceId: "in_2" },
    ]);
    resolve(deleteStripeDraftInvoice, undefined);
    resolve(deleteInvoiceById, undefined);

    await deleteDraftInvoicesForCampaign("cmp_1");

    expect(deleteStripeDraftInvoice).toHaveBeenNthCalledWith(1, "in_1");
    expect(deleteInvoiceById).toHaveBeenNthCalledWith(1, "inv_1");
    expect(deleteStripeDraftInvoice).toHaveBeenNthCalledWith(2, "in_2");
    expect(deleteInvoiceById).toHaveBeenNthCalledWith(2, "inv_2");

    const firstDeleteOrder = vi.mocked(deleteStripeDraftInvoice).mock
      .invocationCallOrder[0];
    const firstDbOrder =
      vi.mocked(deleteInvoiceById).mock.invocationCallOrder[0];
    expect(firstDeleteOrder).toBeLessThan(firstDbOrder);
  });

  it("wraps a Stripe delete failure and skips the DB delete", async () => {
    resolve(getDraftInvoicesForCampaign, [
      { id: "inv_1", stripeInvoiceId: "in_1" },
    ]);
    reject(deleteStripeDraftInvoice, new Error("stripe down"));

    const error = await deleteDraftInvoicesForCampaign("cmp_1").catch((e) => e);

    expect(isStripeDraftInvoiceError(error)).toBe(true);
    expect(deleteInvoiceById).not.toHaveBeenCalled();
  });

  it("does nothing when the campaign has no draft invoices", async () => {
    resolve(getDraftInvoicesForCampaign, []);

    await deleteDraftInvoicesForCampaign("cmp_1");

    expect(deleteStripeDraftInvoice).not.toHaveBeenCalled();
    expect(deleteInvoiceById).not.toHaveBeenCalled();
  });
});
