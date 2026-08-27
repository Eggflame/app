import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminCreateInvoiceAction } from "@/features/invoices/actions/admin-create-invoice";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const NOW = new Date("2026-07-28T10:00:00.000Z");

function setCampaign(
  overrides: Partial<{
    referenceId: string | null;
    brand: { id: string; stripeCustomerId: string | null } | null;
  }> = {},
) {
  resolve(db.campaign.findUnique, {
    id: "cmp_1",
    name: "Spring Drop",
    currency: "EUR",
    referenceId:
      overrides.referenceId === undefined ? null : overrides.referenceId,
    brand:
      overrides.brand === undefined
        ? { id: "brand_1", stripeCustomerId: "cus_1" }
        : overrides.brand,
    lineItems: [],
  });
}

function stripeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "in_fin",
    status: "open",
    amount_due: 125_050,
    amount_paid: 0,
    currency: "eur",
    status_transitions: { paid_at: null },
    due_date: 1_755_216_000,
    hosted_invoice_url: "https://invoice.stripe.com/i/abc",
    invoice_pdf: null,
    lines: { data: [{ description: "Manual invoice" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW });
  setCampaign();
  vi.mocked(stripe.invoices.create).mockResolvedValue(
    stripeInvoice({ id: "in_draft", status: "draft" }) as never,
  );
  resolve(stripe.invoiceItems.create, {});
  vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.sendInvoice).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    stripeInvoice() as never,
  );
  resolve(db.invoice.create, { id: "inv_1" });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("adminCreateInvoiceAction", () => {
  it("rejects an empty campaign id at the schema boundary", async () => {
    const result = await adminCreateInvoiceAction({
      campaignId: "",
      amount: 100,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.campaign.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    0, -5, 0.5,
  ])("rejects amount %s below one major unit", async (amount) => {
    const result = await adminCreateInvoiceAction({
      campaignId: "cmp_1",
      amount,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(stripe.invoices.create).not.toHaveBeenCalled();
  });

  it("rejects an unknown campaign", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await adminCreateInvoiceAction({
      campaignId: "cmp_x",
      amount: 100,
    });

    expect(result?.serverError).toBe("Campaign not found");
    expect(stripe.invoices.create).not.toHaveBeenCalled();
  });

  it("rejects a campaign without a brand", async () => {
    setCampaign({ brand: null });

    const result = await adminCreateInvoiceAction({
      campaignId: "cmp_1",
      amount: 100,
    });

    expect(result?.serverError).toBe("Campaign has no brand assigned");
    expect(stripe.invoices.create).not.toHaveBeenCalled();
  });

  it("rejects a brand without a Stripe customer", async () => {
    setCampaign({ brand: { id: "brand_1", stripeCustomerId: null } });

    const result = await adminCreateInvoiceAction({
      campaignId: "cmp_1",
      amount: 100,
    });

    expect(result?.serverError).toBe(
      "Brand does not have a Stripe customer set up",
    );
    expect(stripe.invoices.create).not.toHaveBeenCalled();
  });

  it("creates, finalizes, and sends the Stripe invoice with manual-invoice idempotency keys", async () => {
    setCampaign({ referenceId: "PO-77" });
    const dueDate = new Date("2026-08-15T00:00:00.000Z");

    const result = await adminCreateInvoiceAction({
      campaignId: "cmp_1",
      amount: 1250.5,
      description: "Manual invoice",
      dueDate,
    });

    expect(result?.data).toEqual({ id: "inv_1", stripeInvoiceId: "in_fin" });
    expect(stripe.invoices.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
        currency: "eur",
        collection_method: "send_invoice",
        due_date: Math.floor(dueDate.getTime() / 1000),
        auto_advance: false,
        custom_fields: [{ name: "Reference Number", value: "PO-77" }],
      },
      { idempotencyKey: "campaign-cmp_1-manual-invoice" },
    );
    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
        invoice: "in_draft",
        amount: 125_050,
        currency: "eur",
        description: "Manual invoice",
      },
      { idempotencyKey: "campaign-cmp_1-manual-invoice-item" },
    );
    expect(stripe.invoices.finalizeInvoice).toHaveBeenCalledWith(
      "in_draft",
      {},
      { idempotencyKey: "campaign-cmp_1-manual-invoice-finalize" },
    );
    expect(stripe.invoices.sendInvoice).toHaveBeenCalledWith(
      "in_fin",
      {},
      { idempotencyKey: "campaign-cmp_1-manual-invoice-send" },
    );
  });

  it("defaults the due date to thirty days out when omitted", async () => {
    await adminCreateInvoiceAction({ campaignId: "cmp_1", amount: 100 });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        due_date: Math.floor(NOW.getTime() / 1000) + 30 * 24 * 60 * 60,
      }),
      expect.anything(),
    );
  });

  it("falls back to the campaign name when description is empty", async () => {
    await adminCreateInvoiceAction({
      campaignId: "cmp_1",
      amount: 100,
      description: "",
    });

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Spring Drop" }),
      expect.anything(),
    );
  });

  it("omits custom fields when the campaign has no reference", async () => {
    await adminCreateInvoiceAction({ campaignId: "cmp_1", amount: 100 });

    const params = vi.mocked(stripe.invoices.create).mock.calls[0][0];
    expect(params).not.toHaveProperty("custom_fields");
  });

  it("trims the reference before putting it on the invoice", async () => {
    setCampaign({ referenceId: "  PO-9  " });

    await adminCreateInvoiceAction({ campaignId: "cmp_1", amount: 100 });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        custom_fields: [{ name: "Reference Number", value: "PO-9" }],
      }),
      expect.anything(),
    );
  });

  it("mirrors the finalized Stripe invoice onto the DB record", async () => {
    await adminCreateInvoiceAction({
      campaignId: "cmp_1",
      amount: 1250.5,
      description: "Manual invoice",
    });

    expect(db.invoice.create).toHaveBeenCalledWith({
      data: {
        stripeInvoiceId: "in_fin",
        brandId: "brand_1",
        campaignId: "cmp_1",
        currency: "EUR",
        stripeInvoiceNumber: null,
        stripeInvoiceStatus: "open",
        stripeInvoiceAmountDue: 125_050,
        stripeInvoiceAmountPaid: 0,
        stripeInvoiceCurrency: "eur",
        stripeInvoicePaidAt: null,
        stripeInvoiceDueDate: new Date(1_755_216_000 * 1000),
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoicePdf: null,
        stripeInvoiceDescription: "Manual invoice",
      },
    });
  });

  it("does not touch the DB when the Stripe create fails", async () => {
    vi.mocked(stripe.invoices.create).mockRejectedValue(
      new Error("Stripe is down"),
    );

    await expect(
      adminCreateInvoiceAction({ campaignId: "cmp_1", amount: 100 }),
    ).rejects.toThrow("Stripe is down");
    expect(db.invoice.create).not.toHaveBeenCalled();
  });

  it("logs for reconciliation and rethrows when the DB write fails after Stripe succeeded", async () => {
    vi.mocked(db.invoice.create).mockRejectedValue(new Error("db down"));

    await expect(
      adminCreateInvoiceAction({ campaignId: "cmp_1", amount: 100 }),
    ).rejects.toThrow("db down");
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeInvoiceId: "in_fin",
        campaignId: "cmp_1",
      }),
      "Stripe invoice created but DB record creation failed. Manual reconciliation needed",
    );
  });
});
