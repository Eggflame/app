import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { adminUpdateDraftInvoiceAction } from "@/features/invoices/actions/admin-update-draft-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

const DUE_DATE = new Date("2026-09-12T00:00:00.000Z");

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
    status: "draft",
    amount_due: 120_000,
    amount_paid: 0,
    currency: "eur",
    status_transitions: { paid_at: null },
    due_date: 1_800_000_000,
    hosted_invoice_url: null,
    invoice_pdf: null,
    lines: { data: [{ id: "il_1", description: "Spring Drop" }] },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    invoiceId: "inv_1",
    description: "Autumn Drop",
    dueDate: DUE_DATE,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  // Every retrieve() (the pre-guard sync, updateStripeDraftInvoice's lineId
  // lookup, and its trailing re-fetch) sees the same draft invoice by
  // default; individual tests override the sequence as needed.
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.update).mockResolvedValue(stripeInvoice() as never);
  vi.mocked(stripe.invoices.updateLineItem).mockResolvedValue({} as never);
  vi.mocked(db.invoice.update).mockImplementation((async (args: {
    where: { id: string };
    data: unknown;
  }) => ({
    id: args.where.id,
    ...(args.data as object),
  })) as never);
});

describe("adminUpdateDraftInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminUpdateDraftInvoiceAction(
      validInput({ invoiceId: "" }),
    );

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an empty description at the schema boundary", async () => {
    const result = await adminUpdateDraftInvoiceAction(
      validInput({ description: "" }),
    );

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an invalid due date at the schema boundary", async () => {
    const result = await adminUpdateDraftInvoiceAction(
      validInput({ dueDate: "not-a-date" }),
    );

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    resolve(db.invoice.findUnique, null);

    const result = await adminUpdateDraftInvoiceAction(
      validInput({ invoiceId: "inv_x" }),
    );

    expect(result?.serverError).toBe("Invoice not found");
    expect(stripe.invoices.update).not.toHaveBeenCalled();
  });

  it.each([
    "open",
    "paid",
    "void",
    "uncollectible",
    null,
  ])("refuses to edit when Stripe currently reports status %s", async (status) => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ status }) as never,
    );

    const result = await adminUpdateDraftInvoiceAction(validInput());

    expect(result?.serverError).toBe("Only draft invoices can be edited");
    expect(stripe.invoices.update).not.toHaveBeenCalled();
  });

  it("corrects a stale row before refusing, instead of failing against Stripe", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ status: "open" }) as never,
    );

    const result = await adminUpdateDraftInvoiceAction(validInput());

    expect(result?.serverError).toBe("Only draft invoices can be edited");
    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceStatus: "open" }),
      }),
    );
    expect(stripe.invoices.update).not.toHaveBeenCalled();
  });

  it("updates only the due date and line description on Stripe", async () => {
    setInvoice({ stripeInvoiceId: "in_42" });
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ id: "in_42" }) as never,
    );

    const result = await adminUpdateDraftInvoiceAction(validInput());

    expect(result?.data).toEqual({ ok: true });
    expect(stripe.invoices.update).toHaveBeenCalledWith("in_42", {
      due_date: Math.floor(DUE_DATE.getTime() / 1000),
    });
    expect(stripe.invoices.updateLineItem).toHaveBeenCalledWith(
      "in_42",
      "il_1",
      { description: "Autumn Drop" },
    );
  });

  it("skips the line update when the invoice has no line items", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ lines: { data: [] } }) as never,
    );

    const result = await adminUpdateDraftInvoiceAction(validInput());

    expect(result?.data).toEqual({ ok: true });
    expect(stripe.invoices.updateLineItem).not.toHaveBeenCalled();
  });

  it("strips fields outside the whitelist before they reach Stripe", async () => {
    await adminUpdateDraftInvoiceAction(
      validInput({ amount: 999, status: "paid" }),
    );

    expect(stripe.invoices.update).toHaveBeenCalledWith("in_1", {
      due_date: Math.floor(DUE_DATE.getTime() / 1000),
    });
    expect(db.invoice.update).toHaveBeenLastCalledWith({
      where: { id: "inv_1" },
      data: expect.not.objectContaining({ status: expect.anything() }),
    });
  });

  it("mirrors the re-retrieved Stripe invoice back onto the DB row", async () => {
    vi.mocked(stripe.invoices.retrieve)
      .mockResolvedValueOnce(stripeInvoice() as never)
      .mockResolvedValueOnce(stripeInvoice() as never)
      .mockResolvedValue(
        stripeInvoice({
          due_date: Math.floor(DUE_DATE.getTime() / 1000),
          lines: { data: [{ id: "il_1", description: "Autumn Drop" }] },
        }) as never,
      );

    await adminUpdateDraftInvoiceAction(validInput());

    expect(db.invoice.update).toHaveBeenLastCalledWith({
      where: { id: "inv_1" },
      data: {
        stripeInvoiceNumber: null,
        stripeInvoiceStatus: "draft",
        stripeInvoiceAmountDue: 120_000,
        stripeInvoiceAmountPaid: 0,
        stripeInvoiceCurrency: "eur",
        stripeInvoicePaidAt: null,
        stripeInvoiceDueDate: DUE_DATE,
        stripeInvoiceHostedUrl: null,
        stripeInvoicePdf: null,
        stripeInvoiceDescription: "Autumn Drop",
      },
    });
  });

  it("still corrects the row via sync, but does not run the mutation-specific write, when the Stripe update call fails", async () => {
    vi.mocked(stripe.invoices.update).mockRejectedValue(
      new Error("Stripe is down"),
    );

    await expect(adminUpdateDraftInvoiceAction(validInput())).rejects.toThrow(
      "Stripe is down",
    );
    expect(db.invoice.update).toHaveBeenCalledTimes(1);
  });

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminUpdateDraftInvoiceAction(validInput());

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });
});
