import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminDeleteInvoiceAction } from "@/features/invoices/actions/admin-delete-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

function setInvoice(overrides: { stripeInvoiceId?: string } = {}) {
  resolve(db.invoice.findUnique, {
    id: "inv_1",
    stripeInvoiceId: overrides.stripeInvoiceId ?? "in_1",
    stripeInvoiceStatus: "draft",
  });
}

function draftStripeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "in_1",
    status: "draft",
    amount_due: 120_000,
    amount_paid: 0,
    currency: "eur",
    status_transitions: { paid_at: null },
    due_date: null,
    hosted_invoice_url: null,
    invoice_pdf: null,
    lines: { data: [{ description: "Spring Drop" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    draftStripeInvoice() as never,
  );
  resolve(stripe.invoices.del, {});
  resolve(db.invoice.delete, {});
  vi.mocked(db.invoice.update).mockImplementation((async (args: {
    where: { id: string };
    data: unknown;
  }) => ({
    id: args.where.id,
    ...(args.data as object),
  })) as never);
});

describe("adminDeleteInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminDeleteInvoiceAction({ invoiceId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    resolve(db.invoice.findUnique, null);

    const result = await adminDeleteInvoiceAction({ invoiceId: "inv_x" });

    expect(result?.serverError).toBe("Invoice not found");
    expect(stripe.invoices.del).not.toHaveBeenCalled();
  });

  it.each([
    "open",
    "paid",
    "void",
    "uncollectible",
    null,
  ])("refuses to delete when Stripe currently reports status %s", async (status) => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      draftStripeInvoice({ status }) as never,
    );

    const result = await adminDeleteInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Only draft invoices can be deleted");
    expect(stripe.invoices.del).not.toHaveBeenCalled();
    expect(db.invoice.delete).not.toHaveBeenCalled();
  });

  it("corrects a stale row before refusing, instead of failing against Stripe", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      draftStripeInvoice({ status: "open" }) as never,
    );

    const result = await adminDeleteInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Only draft invoices can be deleted");
    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceStatus: "open" }),
      }),
    );
    expect(stripe.invoices.del).not.toHaveBeenCalled();
  });

  it("deletes the Stripe draft and then the DB row", async () => {
    setInvoice({ stripeInvoiceId: "in_42" });
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      draftStripeInvoice({ id: "in_42" }) as never,
    );

    const result = await adminDeleteInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.data).toEqual({ ok: true });
    expect(stripe.invoices.del).toHaveBeenCalledWith("in_42");
    expect(db.invoice.delete).toHaveBeenCalledWith({ where: { id: "inv_1" } });

    const stripeOrder = vi.mocked(stripe.invoices.del).mock
      .invocationCallOrder[0];
    const dbOrder = vi.mocked(db.invoice.delete).mock.invocationCallOrder[0];
    expect(stripeOrder).toBeLessThan(dbOrder);
  });

  it("sends no idempotency key on the Stripe delete", async () => {
    await adminDeleteInvoiceAction({ invoiceId: "inv_1" });

    expect(vi.mocked(stripe.invoices.del).mock.calls[0]).toHaveLength(1);
  });

  it("keeps the DB row when the Stripe delete fails", async () => {
    vi.mocked(stripe.invoices.del).mockRejectedValue(
      new Error("No such invoice"),
    );

    await expect(
      adminDeleteInvoiceAction({ invoiceId: "inv_1" }),
    ).rejects.toThrow("No such invoice");
    expect(db.invoice.delete).not.toHaveBeenCalled();
  });
});
