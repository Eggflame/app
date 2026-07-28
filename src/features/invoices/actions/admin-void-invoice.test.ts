import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: { invoice: { findUnique: vi.fn(), update: vi.fn() } },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: { invoices: { voidInvoice: vi.fn() } },
  stripeEpochToDate: (seconds: number | null | undefined) =>
    typeof seconds === "number" ? new Date(seconds * 1000) : null,
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

function setInvoice(
  overrides: {
    stripeInvoiceStatus?: string | null;
    stripeInvoiceId?: string;
  } = {},
) {
  vi.mocked(db.invoice.findUnique).mockResolvedValue({
    id: "inv_1",
    stripeInvoiceId: overrides.stripeInvoiceId ?? "in_1",
    stripeInvoiceStatus:
      overrides.stripeInvoiceStatus === undefined
        ? "open"
        : overrides.stripeInvoiceStatus,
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

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  vi.mocked(stripe.invoices.voidInvoice).mockResolvedValue(
    voidedStripeInvoice() as never,
  );
  vi.mocked(db.invoice.update).mockResolvedValue({} as never);
});

describe("adminVoidInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminVoidInvoiceAction({ invoiceId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    vi.mocked(db.invoice.findUnique).mockResolvedValue(null);

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_x" });

    expect(result?.serverError).toBe("Invoice not found");
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it.each([
    "draft",
    "paid",
    "void",
    null,
  ])("refuses to void an invoice in status %s", async (status) => {
    setInvoice({ stripeInvoiceStatus: status });

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe(
      "Only open or uncollectible invoices can be voided",
    );
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
  });

  it.each([
    "open",
    "uncollectible",
  ])("voids a %s invoice with the admin-void idempotency key", async (status) => {
    setInvoice({ stripeInvoiceStatus: status, stripeInvoiceId: "in_42" });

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

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: {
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
    const updateOrder = vi.mocked(db.invoice.update).mock
      .invocationCallOrder[0];
    expect(voidOrder).toBeLessThan(updateOrder);
  });

  it("does not touch the DB when the Stripe void fails", async () => {
    vi.mocked(stripe.invoices.voidInvoice).mockRejectedValue(
      new Error("Stripe is down"),
    );

    await expect(
      adminVoidInvoiceAction({ invoiceId: "inv_1" }),
    ).rejects.toThrow("Stripe is down");
    expect(db.invoice.update).not.toHaveBeenCalled();
  });
});
