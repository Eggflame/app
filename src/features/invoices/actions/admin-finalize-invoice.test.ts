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
  stripe: {
    invoices: {
      finalizeInvoice: vi.fn(),
      sendInvoice: vi.fn(),
      retrieve: vi.fn(),
    },
  },
  stripeEpochToDate: (seconds: number | null | undefined) =>
    typeof seconds === "number" ? new Date(seconds * 1000) : null,
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminFinalizeInvoiceAction } from "@/features/invoices/actions/admin-finalize-invoice";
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
        ? "draft"
        : overrides.stripeInvoiceStatus,
  } as never);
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

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.sendInvoice).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    stripeInvoice() as never,
  );
  vi.mocked(db.invoice.update).mockResolvedValue({} as never);
});

describe("adminFinalizeInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminFinalizeInvoiceAction({ invoiceId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    vi.mocked(db.invoice.findUnique).mockResolvedValue(null);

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
  ])("refuses to finalize an invoice in status %s", async (status) => {
    setInvoice({ stripeInvoiceStatus: status });

    const result = await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Only draft invoices can be finalized");
    expect(stripe.invoices.finalizeInvoice).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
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
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({
        status: "open",
        amount_due: 99_000,
        currency: "gbp",
        invoice_pdf: "https://files.stripe.com/inv.pdf",
      }) as never,
    );

    await adminFinalizeInvoiceAction({ invoiceId: "inv_1" });

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: {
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
    const updateOrder = vi.mocked(db.invoice.update).mock
      .invocationCallOrder[0];
    expect(finalizeOrder).toBeLessThan(sendOrder);
    expect(sendOrder).toBeLessThan(updateOrder);
  });

  it("does not touch the DB when the Stripe finalize fails", async () => {
    vi.mocked(stripe.invoices.finalizeInvoice).mockRejectedValue(
      new Error("Stripe is down"),
    );

    await expect(
      adminFinalizeInvoiceAction({ invoiceId: "inv_1" }),
    ).rejects.toThrow("Stripe is down");
    expect(db.invoice.update).not.toHaveBeenCalled();
  });
});
