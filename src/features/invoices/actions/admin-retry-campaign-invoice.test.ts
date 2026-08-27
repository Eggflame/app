import { addDays } from "date-fns";
import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminRetryCampaignInvoiceAction } from "@/features/invoices/actions/admin-retry-campaign-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-07-28T10:00:00.000Z");

function setCampaign(
  overrides: Partial<{
    status: string;
    platformFeeAmount: number;
    lineItems: { amount: number }[];
    brand: {
      stripeCustomerId: string | null;
      paymentTerms: number | null;
      autoFinalizeInvoices: boolean;
    };
  }> = {},
) {
  resolve(db.campaign.findUnique, {
    id: "cmp_1",
    status: "active",
    brandId: "brand_1",
    currency: "EUR",
    name: "Spring Drop",
    referenceId: null,
    platformFeeAmount: 5_000,
    lineItems: [{ amount: 100_000 }, { amount: 20_000 }],
    brand: {
      stripeCustomerId: "cus_1",
      paymentTerms: null,
      autoFinalizeInvoices: false,
    },
    ...overrides,
  });
}

function stripeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "in_draft",
    status: "draft",
    amount_due: 125_000,
    amount_paid: 0,
    currency: "eur",
    status_transitions: { paid_at: null },
    due_date: 1_800_000_000,
    hosted_invoice_url: null,
    invoice_pdf: null,
    lines: { data: [{ description: "Spring Drop" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW });
  setCampaign();
  resolve(db.invoice.findFirst, null);
  resolve(db.invoice.create, { id: "inv_1" });
  vi.mocked(stripe.invoices.create).mockResolvedValue(stripeInvoice() as never);
  resolve(stripe.invoiceItems.create, {});
  vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue(
    stripeInvoice({ id: "in_fin", status: "open" }) as never,
  );
  vi.mocked(stripe.invoices.sendInvoice).mockResolvedValue(
    stripeInvoice({ id: "in_fin", status: "open" }) as never,
  );
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    stripeInvoice({ id: "in_fin", status: "open" }) as never,
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe("adminRetryCampaignInvoiceAction", () => {
  it("rejects an empty campaign id at the schema boundary", async () => {
    const result = await adminRetryCampaignInvoiceAction({ campaignId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.campaign.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_x",
    });

    expect(result?.serverError).toBe("Campaign not found");
  });

  it("refuses draft campaigns and points to activation instead", async () => {
    setCampaign({ status: "draft" });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe(
      "Activate the campaign to create its invoice",
    );
    expect(db.invoice.findFirst).not.toHaveBeenCalled();
  });

  it("refuses when the campaign already has an invoice", async () => {
    resolve(db.invoice.findFirst, {
      id: "inv_existing",
    });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe("Campaign already has an invoice");
    expect(db.invoice.findFirst).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
      orderBy: { createdAt: "desc" },
    });
    expect(stripe.invoices.create).not.toHaveBeenCalled();
  });

  it("surfaces the no-line-items precondition", async () => {
    setCampaign({ lineItems: [] });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe(
      "Campaign needs at least one creator line item before activation",
    );
    expect(stripe.invoices.create).not.toHaveBeenCalled();
  });

  it("surfaces the missing-Stripe-customer precondition", async () => {
    setCampaign({
      brand: {
        stripeCustomerId: null,
        paymentTerms: null,
        autoFinalizeInvoices: false,
      },
    });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe(
      "Brand does not have a Stripe customer set up",
    );
  });

  it("surfaces the zero-total precondition", async () => {
    setCampaign({ lineItems: [{ amount: 0 }], platformFeeAmount: 0 });

    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.serverError).toBe("Total amount must be greater than 0");
  });

  it("recreates a draft-only invoice under the activation idempotency key", async () => {
    const result = await adminRetryCampaignInvoiceAction({
      campaignId: "cmp_1",
    });

    expect(result?.data).toEqual({ id: "inv_1" });
    expect(stripe.invoices.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
        currency: "eur",
        collection_method: "send_invoice",
        due_date: Math.floor(addDays(NOW, 30).getTime() / 1000),
        auto_advance: false,
      },
      { idempotencyKey: "campaign-cmp_1-activation-invoice" },
    );
    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
        invoice: "in_draft",
        amount: 125_000,
        currency: "eur",
        description: "Spring Drop",
      },
      { idempotencyKey: "campaign-cmp_1-activation-invoice-item" },
    );
    expect(stripe.invoices.finalizeInvoice).not.toHaveBeenCalled();
    expect(stripe.invoices.sendInvoice).not.toHaveBeenCalled();
    expect(db.invoice.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        stripeInvoiceId: "in_draft",
        brandId: "brand_1",
        campaignId: "cmp_1",
        currency: "EUR",
        stripeInvoiceStatus: "draft",
      }),
    });
  });

  it("finalizes and sends when the brand auto-finalizes invoices", async () => {
    setCampaign({
      brand: {
        stripeCustomerId: "cus_1",
        paymentTerms: null,
        autoFinalizeInvoices: true,
      },
    });

    await adminRetryCampaignInvoiceAction({ campaignId: "cmp_1" });

    expect(stripe.invoices.finalizeInvoice).toHaveBeenCalledWith(
      "in_draft",
      {},
      { idempotencyKey: "campaign-cmp_1-activation-invoice-finalize" },
    );
    expect(stripe.invoices.sendInvoice).toHaveBeenCalledWith(
      "in_fin",
      {},
      { idempotencyKey: "campaign-cmp_1-activation-invoice-send" },
    );
    expect(db.invoice.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        stripeInvoiceId: "in_fin",
        stripeInvoiceStatus: "open",
      }),
    });
  });

  it("uses the brand's payment terms for the due date", async () => {
    setCampaign({
      brand: {
        stripeCustomerId: "cus_1",
        paymentTerms: 14,
        autoFinalizeInvoices: false,
      },
    });

    await adminRetryCampaignInvoiceAction({ campaignId: "cmp_1" });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        due_date: Math.floor(addDays(NOW, 14).getTime() / 1000),
      }),
      expect.anything(),
    );
  });

  it("rethrows when the DB write fails after the Stripe invoice was created", async () => {
    vi.mocked(db.invoice.create).mockRejectedValue(new Error("db down"));

    await expect(
      adminRetryCampaignInvoiceAction({ campaignId: "cmp_1" }),
    ).rejects.toThrow("db down");
    expect(stripe.invoices.create).toHaveBeenCalled();
  });
});
