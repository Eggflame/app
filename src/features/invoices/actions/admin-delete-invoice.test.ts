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
  db: { invoice: { findUnique: vi.fn(), delete: vi.fn() } },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: { invoices: { del: vi.fn() } },
  stripeEpochToDate: (seconds: number | null | undefined) =>
    typeof seconds === "number" ? new Date(seconds * 1000) : null,
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminDeleteInvoiceAction } from "@/features/invoices/actions/admin-delete-invoice";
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

beforeEach(() => {
  vi.clearAllMocks();
  setInvoice();
  vi.mocked(stripe.invoices.del).mockResolvedValue({} as never);
  vi.mocked(db.invoice.delete).mockResolvedValue({} as never);
});

describe("adminDeleteInvoiceAction", () => {
  it("rejects an empty invoice id at the schema boundary", async () => {
    const result = await adminDeleteInvoiceAction({ invoiceId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.invoice.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown invoice", async () => {
    vi.mocked(db.invoice.findUnique).mockResolvedValue(null);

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
  ])("refuses to delete an invoice in status %s", async (status) => {
    setInvoice({ stripeInvoiceStatus: status });

    const result = await adminDeleteInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Only draft invoices can be deleted");
    expect(stripe.invoices.del).not.toHaveBeenCalled();
    expect(db.invoice.delete).not.toHaveBeenCalled();
  });

  it("deletes the Stripe draft and then the DB row", async () => {
    setInvoice({ stripeInvoiceId: "in_42" });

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
