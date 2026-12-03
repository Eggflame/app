import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

vi.mock("@/features/campaigns/void-revert", () => ({
  voidRevertCampaign: vi.fn(),
}));

import { voidRevertCampaign } from "@/features/campaigns/void-revert";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

function setInvoice(overrides: { stripeInvoiceId?: string } = {}) {
  resolve(db.invoice.findUnique, {
    id: "inv_1",
    campaignId: "cmp_1",
    stripeInvoiceId: overrides.stripeInvoiceId ?? "in_1",
    stripeInvoiceStatus: "open",
  });
}

function stripeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "in_1",
    status: "open",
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

function voidedStripeInvoice(overrides: Record<string, unknown> = {}) {
  return stripeInvoice({ status: "void", ...overrides });
}

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  resolve(voidRevertCampaign, { kind: "reverted" });
  resolve(db.payout.findMany, []);
  // The pre-guard sync's retrieve() sees the current ("open") status; the
  // void mutation's own retrieve/result then reflects "void".
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.voidInvoice).mockResolvedValue(
    voidedStripeInvoice() as never,
  );
  vi.mocked(db.invoice.update).mockImplementation((async (args: {
    where: { id: string };
    data: unknown;
  }) => ({
    id: args.where.id,
    ...(args.data as object),
  })) as never);
});

describe("adminVoidInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminVoidInvoiceAction({ invoiceId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    resolve(db.invoice.findUnique, null);

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_x" });

    expect(result?.serverError).toBe("Invoice not found");
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it.each(["draft", "paid", "void", null])(
    "refuses to void when Stripe currently reports status %s",
    async (status) => {
      vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
        stripeInvoice({ status }) as never,
      );

      const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

      expect(result?.serverError).toBe(
        `Invoice is ${status ?? "unknown"} and cannot be voided`,
      );
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    },
  );

  it("corrects a stale row before refusing, instead of failing against Stripe", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ status: "paid" }) as never,
    );

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Invoice is paid and cannot be voided");
    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceStatus: "paid" }),
      }),
    );
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it("refuses before calling Stripe when a creator payout was already released", async () => {
    resolve(db.payout.findMany, [
      {
        stripeTransferId: null,
        stripeTransferAmount: null,
        transferAmountReversed: null,
      },
      {
        stripeTransferId: "tr_1",
        stripeTransferAmount: 50_000,
        transferAmountReversed: null,
      },
    ]);

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe(
      "This invoice cannot be voided because a creator payout was already released.",
    );
    expect(db.payout.findMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1" },
      select: {
        stripeTransferId: true,
        stripeTransferAmount: true,
        transferAmountReversed: true,
      },
    });
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(voidRevertCampaign).not.toHaveBeenCalled();
  });

  it("voids when the only released payout was fully reversed in Stripe", async () => {
    resolve(db.payout.findMany, [
      {
        stripeTransferId: "tr_1",
        stripeTransferAmount: 50_000,
        transferAmountReversed: 50_000,
      },
    ]);

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBeUndefined();
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledTimes(1);
  });

  it.each(["open", "uncollectible"])(
    "voids a %s invoice with the admin-void idempotency key",
    async (status) => {
      setInvoice({ stripeInvoiceId: "in_42" });
      vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
        stripeInvoice({ id: "in_42", status }) as never,
      );

      const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

      expect(result?.data).toEqual({ ok: true, reverted: true });
      expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
        "in_42",
        {},
        { idempotencyKey: "invoice-inv_1-admin-void" },
      );
    },
  );

  it("mirrors the voided Stripe invoice back onto the DB row", async () => {
    vi.mocked(stripe.invoices.voidInvoice).mockResolvedValue(
      voidedStripeInvoice({ currency: "usd", amount_due: 50_000 }) as never,
    );

    await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(db.invoice.update).toHaveBeenLastCalledWith({
      where: { id: "inv_1" },
      data: {
        stripeInvoiceNumber: null,
        stripeInvoiceStatus: "void",
        stripeInvoiceAmountDue: 50_000,
        stripeInvoiceAmountPaid: 0,
        stripeInvoiceTax: 0,
        stripeInvoiceCurrency: "usd",
        stripeInvoicePaidAt: null,
        stripeInvoiceVoidedAt: null,
        stripeInvoiceDueDate: null,
        stripeInvoiceFinalizedAt: null,
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoicePdf: null,
        stripeInvoiceDescription: "Spring Drop",
      },
    });
  });

  it("returns the campaign to draft through the shared void-revert routine", async () => {
    await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(voidRevertCampaign).toHaveBeenCalledWith("cmp_1");
    const voidOrder = vi.mocked(stripe.invoices.voidInvoice).mock
      .invocationCallOrder[0];
    const revertOrder =
      vi.mocked(voidRevertCampaign).mock.invocationCallOrder[0];
    expect(voidOrder).toBeLessThan(revertOrder);
  });

  it("reports the campaign was left alone when the revert is a no-op", async () => {
    resolve(voidRevertCampaign, {
      kind: "skipped",
      reason: "Campaign is cancelled",
    });

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.data).toEqual({ ok: true, reverted: false });
  });

  it("surfaces why the campaign could not return to draft", async () => {
    resolve(voidRevertCampaign, {
      kind: "failed",
      reason: "A payout has already been released to a creator.",
    });

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe(
      "Invoice voided, but the campaign could not return to draft. A payout has already been released to a creator.",
    );
  });

  it("writes to the DB only after Stripe has voided", async () => {
    await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    const voidOrder = vi.mocked(stripe.invoices.voidInvoice).mock
      .invocationCallOrder[0];
    const updateCalls = vi.mocked(db.invoice.update).mock.invocationCallOrder;
    const finalUpdateOrder = updateCalls[updateCalls.length - 1];
    expect(voidOrder).toBeLessThan(finalUpdateOrder);
  });

  it("still corrects the row via sync, but does not run the mutation-specific write, when the Stripe void call fails", async () => {
    vi.mocked(stripe.invoices.voidInvoice).mockRejectedValue(
      new Error("Stripe is down"),
    );

    await expect(
      adminVoidInvoiceAction({ invoiceId: "inv_1" }),
    ).rejects.toThrow("Stripe is down");
    expect(db.invoice.update).toHaveBeenCalledTimes(1);
  });
});
