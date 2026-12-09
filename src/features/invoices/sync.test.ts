import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import {
  syncInvoiceFromStripe,
  syncInvoiceFromStripeQuietly,
} from "@/features/invoices/sync";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

function freshStripeInvoice(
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

function setInvoiceRow(
  row: { id: string; campaignId: string; brandId?: string } | null,
) {
  resolve(db.invoice.findUnique, row);
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.invoice.update, { id: "inv_1" });
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    freshStripeInvoice() as never,
  );
});

describe("syncInvoiceFromStripe", () => {
  it("looks the invoice up by its Stripe id", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await syncInvoiceFromStripe("in_1");

    expect(db.invoice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeInvoiceId: "in_1" } }),
    );
  });

  it("re-fetches the current invoice from Stripe rather than trusting a payload", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await syncInvoiceFromStripe("in_1");

    expect(stripe.invoices.retrieve).toHaveBeenCalledWith("in_1");
  });

  it("mirrors every Stripe invoice field onto the row", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });

    await syncInvoiceFromStripe("in_1");

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: {
        stripeInvoiceNumber: null,
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmountDue: 120_000,
        stripeInvoiceAmountPaid: 120_000,
        stripeInvoiceTax: 0,
        stripeInvoiceCurrency: "eur",
        stripeInvoicePaidAt: new Date(1_700_000_000 * 1000),
        stripeInvoiceVoidedAt: null,
        stripeInvoiceDueDate: new Date(1_699_000_000 * 1000),
        stripeInvoiceFinalizedAt: null,
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoicePdf: "https://invoice.stripe.com/i/abc.pdf",
        stripeInvoiceDescription: "Spring Drop",
      },
    });
  });

  it("returns the updated row", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", stripeInvoiceStatus: "paid" });

    const result = await syncInvoiceFromStripe("in_1");

    expect(result).toEqual({ id: "inv_1", stripeInvoiceStatus: "paid" });
  });

  it("stays correct regardless of which lifecycle event triggered it, since it always re-fetches", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      freshStripeInvoice({ status: "void" }) as never,
    );

    await syncInvoiceFromStripe("in_1");

    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeInvoiceStatus: "void" }),
      }),
    );
  });

  it("warns and returns null when no invoice row matches", async () => {
    setInvoiceRow(null);

    const result = await syncInvoiceFromStripe("in_1");

    expect(result).toBeNull();
    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { stripeInvoiceId: "in_1" },
      "Received Stripe invoice webhook for unknown invoice",
    );
  });

  it("nulls paidAt, dueDate, hosted url and pdf when Stripe omits them", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      freshStripeInvoice({
        status: null,
        status_transitions: { paid_at: null },
        due_date: null,
        hosted_invoice_url: null,
        invoice_pdf: null,
      }) as never,
    );

    await syncInvoiceFromStripe("in_1");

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
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      freshStripeInvoice({
        lines: undefined,
        status_transitions: undefined,
      }) as never,
    );

    await syncInvoiceFromStripe("in_1");

    expect(db.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stripeInvoiceDescription: null,
          stripeInvoicePaidAt: null,
        }),
      }),
    );
  });

  it("passes missing amounts through as undefined rather than null", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      freshStripeInvoice({
        amount_due: undefined,
        amount_paid: undefined,
      }) as never,
    );

    await syncInvoiceFromStripe("in_1");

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

    await syncInvoiceFromStripe("in_1");
    await syncInvoiceFromStripe("in_1");

    const calls = vi.mocked(db.invoice.update).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toEqual(calls[1][0]);
  });

  it("propagates a lookup failure", async () => {
    vi.mocked(db.invoice.findUnique).mockRejectedValue(new Error("db down"));

    await expect(syncInvoiceFromStripe("in_1")).rejects.toThrow("db down");
    expect(db.invoice.update).not.toHaveBeenCalled();
  });

  it("propagates a Stripe retrieve failure", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(stripe.invoices.retrieve).mockRejectedValue(
      new Error("stripe down"),
    );

    await expect(syncInvoiceFromStripe("in_1")).rejects.toThrow(
      "Failed to retrieve invoice from Stripe",
    );
    expect(db.invoice.update).not.toHaveBeenCalled();
  });

  it("propagates an update failure", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(db.invoice.update).mockRejectedValue(new Error("write failed"));

    await expect(syncInvoiceFromStripe("in_1")).rejects.toThrow("write failed");
  });
});

describe("syncInvoiceFromStripeQuietly", () => {
  it("returns the synced row on success, same as syncInvoiceFromStripe", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", stripeInvoiceStatus: "paid" });

    const result = await syncInvoiceFromStripeQuietly("in_1");

    expect(result).toEqual({ id: "inv_1", stripeInvoiceStatus: "paid" });
  });

  it("swallows a Stripe failure, warns, and returns null instead of throwing", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(stripe.invoices.retrieve).mockRejectedValue(
      new Error("stripe down"),
    );

    const result = await syncInvoiceFromStripeQuietly("in_1");

    expect(result).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      { error: expect.any(Error), stripeInvoiceId: "in_1" },
      "Failed to refresh invoice from Stripe on page load; showing stored row",
    );
  });

  it("swallows a DB write failure and returns null instead of throwing", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(db.invoice.update).mockRejectedValue(new Error("write failed"));

    await expect(syncInvoiceFromStripeQuietly("in_1")).resolves.toBeNull();
  });

  it("still returns null (not an error) for an unknown invoice, same as syncInvoiceFromStripe", async () => {
    setInvoiceRow(null);

    const result = await syncInvoiceFromStripeQuietly("in_1");

    expect(result).toBeNull();
    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
  });
});
