import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

function setInvoice(overrides: { stripeInvoiceId?: string } = {}) {
  resolve(db.invoice.findUnique, {
    id: "inv_1",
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

  it.each([
    "draft",
    "paid",
    "void",
    null,
  ])("refuses to void when Stripe currently reports status %s", async (status) => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ status }) as never,
    );

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe(
      "Only open or uncollectible invoices can be voided",
    );
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it("corrects a stale row before refusing, instead of failing against Stripe", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ status: "paid" }) as never,
    );

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe(
      "Only open or uncollectible invoices can be voided",
    );
    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceStatus: "paid" }),
      }),
    );
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it.each([
    "open",
    "uncollectible",
  ])("voids a %s invoice with the admin-void idempotency key", async (status) => {
    setInvoice({ stripeInvoiceId: "in_42" });
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ id: "in_42", status }) as never,
    );

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.data).toEqual({ ok: true });
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
      "in_42",
      {},
      { idempotencyKey: "invoice-inv_1-admin-void" },
    );
  });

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
        stripeInvoiceCurrency: "usd",
        stripeInvoicePaidAt: null,
        stripeInvoiceDueDate: null,
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoicePdf: null,
        stripeInvoiceDescription: "Spring Drop",
      },
    });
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
