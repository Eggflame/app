import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    campaign: { findUnique: vi.fn(), updateMany: vi.fn() },
    invoice: { delete: vi.fn(), update: vi.fn() },
    payout: { deleteMany: vi.fn() },
  },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: {
    invoices: { del: vi.fn(), voidInvoice: vi.fn() },
  },
  stripeEpochToDate: (seconds: number | null | undefined) =>
    typeof seconds === "number" ? new Date(seconds * 1000) : null,
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { cancelCampaign } from "@/features/campaigns/cancel";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

type InvoiceRow = {
  id: string;
  stripeInvoiceId: string;
  stripeInvoiceStatus: string | null;
};

type PayoutRow = { id: string; stripeTransferId: string | null };

function buildInvoice(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "inv_1",
    stripeInvoiceId: "in_1",
    stripeInvoiceStatus: "open",
    ...overrides,
  };
}

function setCampaign(
  overrides: {
    status?: string;
    invoices?: InvoiceRow[];
    payouts?: PayoutRow[];
  } = {},
) {
  vi.mocked(db.campaign.findUnique).mockResolvedValue({
    id: "cmp_1",
    status: overrides.status ?? "active",
    invoices: overrides.invoices ?? [],
    payouts: overrides.payouts ?? [],
  } as never);
}

function voidedStripeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "in_1",
    status: "void",
    amount_due: 120_000,
    amount_paid: 0,
    currency: "eur",
    status_transitions: { paid_at: null },
    due_date: null,
    hosted_invoice_url: "https://invoice.stripe.com/i/abc",
    invoice_pdf: null,
    lines: { data: [{ description: "Spring Drop" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

describe("cancelCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.campaign.updateMany).mockResolvedValue({ count: 1 } as never);
    vi.mocked(db.invoice.delete).mockResolvedValue({} as never);
    vi.mocked(db.invoice.update).mockResolvedValue({} as never);
    vi.mocked(db.payout.deleteMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(stripe.invoices.del).mockResolvedValue({} as never);
    vi.mocked(stripe.invoices.voidInvoice).mockResolvedValue(
      voidedStripeInvoice() as never,
    );
  });

  it("fails when the campaign does not exist", async () => {
    vi.mocked(db.campaign.findUnique).mockResolvedValue(null);

    const result = await cancelCampaign("missing");

    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it.each([
    "draft",
    "completed",
    "cancelled",
  ])("refuses to cancel from status %s", async (status) => {
    setCampaign({ status });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason: `Campaign cannot be cancelled from status "${status}"`,
    });
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
    expect(stripe.invoices.del).not.toHaveBeenCalled();
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it("refuses when any invoice is already paid", async () => {
    setCampaign({
      invoices: [
        buildInvoice({ id: "inv_open" }),
        buildInvoice({ id: "inv_paid", stripeInvoiceStatus: "paid" }),
      ],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toMatchObject({ kind: "failed" });
    if (result.kind === "failed") {
      expect(result.reason).toContain("already been paid");
    }
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("refuses when any payout already has a Stripe transfer", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [
        { id: "po_1", stripeTransferId: null },
        { id: "po_2", stripeTransferId: "tr_1" },
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toMatchObject({ kind: "failed" });
    if (result.kind === "failed") {
      expect(result.reason).toContain("already been released");
    }
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("deletes a draft Stripe invoice and its DB row", async () => {
    setCampaign({
      invoices: [
        buildInvoice({
          id: "inv_draft",
          stripeInvoiceId: "in_draft",
          stripeInvoiceStatus: "draft",
        }),
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(stripe.invoices.del).toHaveBeenCalledWith("in_draft");
    expect(db.invoice.delete).toHaveBeenCalledWith({
      where: { id: "inv_draft" },
    });
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it("swallows a Stripe draft-delete failure and still cancels", async () => {
    setCampaign({
      invoices: [
        buildInvoice({
          id: "inv_draft",
          stripeInvoiceId: "in_draft",
          stripeInvoiceStatus: "draft",
        }),
      ],
    });
    vi.mocked(stripe.invoices.del).mockRejectedValue(
      new Error("No such invoice"),
    );

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ stripeInvoiceId: "in_draft" }),
      expect.stringContaining("already deleted"),
    );
    expect(db.invoice.delete).toHaveBeenCalledWith({
      where: { id: "inv_draft" },
    });
    expect(db.campaign.updateMany).toHaveBeenCalledOnce();
  });

  it.each([
    "open",
    "uncollectible",
  ])("voids a %s invoice with the campaign-cancel idempotency key", async (status) => {
    setCampaign({
      invoices: [
        buildInvoice({
          id: "inv_42",
          stripeInvoiceId: "in_42",
          stripeInvoiceStatus: status,
        }),
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
      "in_42",
      {},
      { idempotencyKey: "invoice-inv_42-campaign-cancel-void" },
    );
    expect(stripe.invoices.del).not.toHaveBeenCalled();
    expect(db.invoice.delete).not.toHaveBeenCalled();
  });

  it("mirrors the voided Stripe invoice fields back onto the DB row", async () => {
    setCampaign({ invoices: [buildInvoice({ id: "inv_42" })] });

    await cancelCampaign("cmp_1");

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_42" },
      data: expect.objectContaining({
        stripeInvoiceStatus: "void",
        stripeInvoiceAmountDue: 120_000,
        stripeInvoiceAmountPaid: 0,
        stripeInvoiceCurrency: "eur",
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoiceDescription: "Spring Drop",
      }),
    });
  });

  it.each([
    "void",
    null,
    "unknown_status",
  ])("makes no Stripe call for invoice status %s", async (stripeInvoiceStatus) => {
    setCampaign({ invoices: [buildInvoice({ stripeInvoiceStatus })] });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(stripe.invoices.del).not.toHaveBeenCalled();
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.invoice.delete).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
  });

  it("unwinds every invoice on the campaign", async () => {
    setCampaign({
      invoices: [
        buildInvoice({
          id: "inv_draft",
          stripeInvoiceId: "in_draft",
          stripeInvoiceStatus: "draft",
        }),
        buildInvoice({
          id: "inv_open",
          stripeInvoiceId: "in_open",
          stripeInvoiceStatus: "open",
        }),
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(stripe.invoices.del).toHaveBeenCalledWith("in_draft");
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
      "in_open",
      {},
      { idempotencyKey: "invoice-inv_open-campaign-cancel-void" },
    );
  });

  it("deletes pending payout rows", async () => {
    setCampaign({
      payouts: [
        { id: "po_1", stripeTransferId: null },
        { id: "po_2", stripeTransferId: null },
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(db.payout.deleteMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
    });
  });

  it("skips the payout delete when the campaign has no payouts", async () => {
    setCampaign({ payouts: [] });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
  });

  it("flips status with a compare-and-set guarded on the current status", async () => {
    setCampaign();

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "cancelled" },
    });
  });

  it("fails when the compare-and-set updates zero rows (concurrent change)", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });
    vi.mocked(db.campaign.updateMany).mockResolvedValue({ count: 0 } as never);

    const result = await cancelCampaign("cmp_1");

    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("changed by another request"),
    });
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledOnce();
    expect(db.payout.deleteMany).toHaveBeenCalledOnce();
  });

  it("unwinds invoices and payouts before flipping the status", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });

    await cancelCampaign("cmp_1");

    const voidOrder = vi.mocked(stripe.invoices.voidInvoice).mock
      .invocationCallOrder[0];
    const deleteOrder = vi.mocked(db.payout.deleteMany).mock
      .invocationCallOrder[0];
    const flipOrder = vi.mocked(db.campaign.updateMany).mock
      .invocationCallOrder[0];
    expect(voidOrder).toBeLessThan(deleteOrder);
    expect(deleteOrder).toBeLessThan(flipOrder);
  });
});
