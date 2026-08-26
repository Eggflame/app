import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminFinalizeInvoiceAction } from "@/features/invoices/actions/admin-finalize-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

function setInvoice(overrides: { stripeInvoiceId?: string } = {}) {
  resolve(db.invoice.findUnique, {
    id: "inv_1",
    stripeInvoiceId: overrides.stripeInvoiceId ?? "in_1",
    stripeInvoiceStatus: "draft",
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
    due_date: 1_800_000_000,
    hosted_invoice_url: "https://invoice.stripe.com/i/abc",
    invoice_pdf: null,
    lines: { data: [{ description: "Spring Drop" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

function draftStripeInvoice(overrides: Record<string, unknown> = {}) {
  return stripeInvoice({ status: "draft", ...overrides });
}

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  // First retrieve() is the pre-guard sync; it must see "draft" so the
  // happy path clears the guard. Any later retrieve() (the trailing call
  // inside finalizeAndSendStripeInvoice) sees the finalized "open" invoice.
  vi.mocked(stripe.invoices.retrieve)
    .mockResolvedValueOnce(draftStripeInvoice() as never)
    .mockResolvedValue(stripeInvoice() as never);
  vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.sendInvoice).mockResolvedValue(
    stripeInvoice() as never,
  );
  // Echo the write back (id + data) so a guard reading the sync's return
  // value sees the status it just persisted, the way Prisma's update does.
  vi.mocked(db.invoice.update).mockImplementation((async (args: {
    where: { id: string };
    data: unknown;
  }) => ({
    id: args.where.id,
    ...(args.data as object),
  })) as never);
});

describe("adminFinalizeInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminFinalizeInvoiceAction({ invoiceId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    resolve(db.invoice.findUnique, null);

    const result = await adminFinalizeInvoiceAction({ invoiceId: "inv_x" });

    expect(result?.serverError).toBe("Invoice not found");
    expect(stripe.invoices.finalizeInvoice).not.toHaveBeenCalled();
  });

  it.each([
    "open",
    "paid",
    "void",
    "uncollectible",
    null,
  ])("refuses to finalize when Stripe currently reports status %s", async (status) => {
    vi.mocked(stripe.invoices.retrieve)
      .mockReset()
      .mockResolvedValue(stripeInvoice({ status }) as never);

    const result = await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Only draft invoices can be finalized");
    expect(stripe.invoices.finalizeInvoice).not.toHaveBeenCalled();
  });

  it("corrects a stale draft row before refusing, instead of failing against Stripe", async () => {
    vi.mocked(stripe.invoices.retrieve)
      .mockReset()
      .mockResolvedValue(stripeInvoice({ status: "open" }) as never);

    const result = await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Only draft invoices can be finalized");
    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceStatus: "open" }),
      }),
    );
    expect(stripe.invoices.finalizeInvoice).not.toHaveBeenCalled();
  });

  it("finalizes and sends with suffixed admin-finalize idempotency keys", async () => {
    setInvoice({ stripeInvoiceId: "in_42" });

    const result = await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.data).toEqual({ ok: true });
    expect(stripe.invoices.finalizeInvoice).toHaveBeenCalledWith(
      "in_42",
      {},
      { idempotencyKey: "invoice-inv_1-admin-finalize-finalize" },
    );
    expect(stripe.invoices.sendInvoice).toHaveBeenCalledWith(
      "in_1",
      {},
      { idempotencyKey: "invoice-inv_1-admin-finalize-send" },
    );
    expect(stripe.invoices.retrieve).toHaveBeenCalledWith("in_1");
  });

  it("mirrors the re-retrieved Stripe invoice back onto the DB row", async () => {
    vi.mocked(stripe.invoices.retrieve)
      .mockReset()
      .mockResolvedValueOnce(draftStripeInvoice() as never)
      .mockResolvedValue(
        stripeInvoice({
          status: "open",
          amount_due: 99_000,
          currency: "gbp",
          invoice_pdf: "https://files.stripe.com/inv.pdf",
        }) as never,
      );

    await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(db.invoice.update).toHaveBeenLastCalledWith({
      where: { id: "inv_1" },
      data: {
        stripeInvoiceNumber: null,
        stripeInvoiceStatus: "open",
        stripeInvoiceAmountDue: 99_000,
        stripeInvoiceAmountPaid: 0,
        stripeInvoiceCurrency: "gbp",
        stripeInvoicePaidAt: null,
        stripeInvoiceDueDate: new Date(1_800_000_000 * 1000),
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoicePdf: "https://files.stripe.com/inv.pdf",
        stripeInvoiceDescription: "Spring Drop",
      },
    });
  });

  it("writes to the DB only after Stripe has finalized and sent", async () => {
    await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    const finalizeOrder = vi.mocked(stripe.invoices.finalizeInvoice).mock
      .invocationCallOrder[0];
    const sendOrder = vi.mocked(stripe.invoices.sendInvoice).mock
      .invocationCallOrder[0];
    const updateCalls = vi.mocked(db.invoice.update).mock.invocationCallOrder;
    const finalUpdateOrder = updateCalls[updateCalls.length - 1];
    expect(finalizeOrder).toBeLessThan(sendOrder);
    expect(sendOrder).toBeLessThan(finalUpdateOrder);
  });

  it("still corrects the row via sync, but does not run the mutation-specific write, when the Stripe finalize call fails", async () => {
    vi.mocked(stripe.invoices.finalizeInvoice).mockRejectedValue(
      new Error("Stripe is down"),
    );

    await expect(
      adminFinalizeInvoiceAction({ invoiceId: "inv_1" }),
    ).rejects.toThrow("Stripe is down");
    expect(db.invoice.update).toHaveBeenCalledTimes(1);
  });

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });
});
