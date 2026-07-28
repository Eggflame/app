import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    invoice: { findUnique: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: {},
  stripeEpochToDate: (seconds: number | null | undefined) =>
    typeof seconds === "number" ? new Date(seconds * 1000) : null,
}));

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { handleInvoicePaid } from "@/features/invoices/webhooks";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

function paidStripeInvoice(
  overrides: Record<string, unknown> = {},
): Stripe.Invoice {
  return {
    id: "in_1",
    status: "paid",
    amount_due: 120_000,
    amount_paid: 120_000,
    currency: "eur",
    status_transitions: { paid_at: 1_700_000_000 },
    due_date: 1_699_000_000,
    hosted_invoice_url: "https://invoice.stripe.com/i/abc",
    invoice_pdf: "https://invoice.stripe.com/i/abc.pdf",
    lines: { data: [{ description: "Spring Drop" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

function setInvoiceRow(row: { id: string; campaignId: string } | null) {
  vi.mocked(db.invoice.findUnique).mockResolvedValue(row as never);
}

describe("handleInvoicePaid", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.invoice.update).mockResolvedValue({ id: "inv_1" } as never);
    vi.mocked(reconcileCampaign).mockResolvedValue(undefined as never);
  });

  it("looks the invoice up by its Stripe id", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(paidStripeInvoice());

    expect(db.invoice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeInvoiceId: "in_1" } }),
    );
  });

  it("mirrors every Stripe invoice field onto the row, then reconciles", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(paidStripeInvoice());

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: {
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmountDue: 120_000,
        stripeInvoiceAmountPaid: 120_000,
        stripeInvoiceCurrency: "eur",
        stripeInvoicePaidAt: new Date(1_700_000_000 * 1000),
        stripeInvoiceDueDate: new Date(1_699_000_000 * 1000),
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoicePdf: "https://invoice.stripe.com/i/abc.pdf",
        stripeInvoiceDescription: "Spring Drop",
      },
    });
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("writes the update before reconciling", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    const order: string[] = [];
    vi.mocked(db.invoice.update).mockImplementation((async () => {
      order.push("update");
      return { id: "inv_1" };
    }) as never);
    vi.mocked(reconcileCampaign).mockImplementation((async () => {
      order.push("reconcile");
    }) as never);

    await handleInvoicePaid(paidStripeInvoice());

    expect(order).toEqual(["update", "reconcile"]);
  });

  it("warns and does nothing when no invoice row matches", async () => {
    setInvoiceRow(null);

    await handleInvoicePaid(paidStripeInvoice());

    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { stripeInvoiceId: "in_1" },
      "Received invoice.paid for unknown invoice",
    );
  });

  it("nulls paidAt, dueDate, hosted url and pdf when Stripe omits them", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(
      paidStripeInvoice({
        status: null,
        status_transitions: { paid_at: null },
        due_date: null,
        hosted_invoice_url: null,
        invoice_pdf: null,
      }),
    );

    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stripeInvoiceStatus: null,
          stripeInvoicePaidAt: null,
          stripeInvoiceDueDate: null,
          stripeInvoiceHostedUrl: null,
          stripeInvoicePdf: null,
        }),
      }),
    );
  });

  it("survives a payload with no lines and no status_transitions", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(
      paidStripeInvoice({ lines: undefined, status_transitions: undefined }),
    );

    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stripeInvoiceDescription: null,
          stripeInvoicePaidAt: null,
        }),
      }),
    );
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("nulls the description when the first line has none", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(
      paidStripeInvoice({ lines: { data: [{ description: null }] } }),
    );

    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceDescription: null }),
      }),
    );
  });

  it("nulls the description when lines are present but empty", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(paidStripeInvoice({ lines: { data: [] } }));

    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceDescription: null }),
      }),
    );
  });

  it("passes missing amounts through as undefined rather than null", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid(
      paidStripeInvoice({ amount_due: undefined, amount_paid: undefined }),
    );

    const data = vi.mocked(db.invoice.update).mock.calls[0][0].data as Record<
      string,
      unknown
    >;
    expect(data.stripeInvoiceAmountDue).toBeUndefined();
    expect(data.stripeInvoiceAmountPaid).toBeUndefined();
    expect("stripeInvoiceAmountDue" in data).toBe(true);
  });

  it("is idempotent across redelivery of the same event", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    const event = paidStripeInvoice();

    await handleInvoicePaid(event);
    await handleInvoicePaid(event);

    const calls = vi.mocked(db.invoice.update).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toEqual(calls[1][0]);
    expect(reconcileCampaign).toHaveBeenCalledTimes(2);
  });

  it("propagates a lookup failure so Stripe retries", async () => {
    vi.mocked(db.invoice.findUnique).mockRejectedValue(new Error("db down"));

    await expect(handleInvoicePaid(paidStripeInvoice())).rejects.toThrow(
      "db down",
    );
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("propagates an update failure and skips reconciliation", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(db.invoice.update).mockRejectedValue(new Error("write failed"));

    await expect(handleInvoicePaid(paidStripeInvoice())).rejects.toThrow(
      "write failed",
    );
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("propagates a reconciliation failure after the row is already updated", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("reconcile boom"));

    await expect(handleInvoicePaid(paidStripeInvoice())).rejects.toThrow(
      "reconcile boom",
    );
    expect(db.invoice.update).toHaveBeenCalledTimes(1);
  });
});
