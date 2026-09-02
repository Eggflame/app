import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/features/payouts/settlement", () => ({
  readInvoiceFundsAvailableAt: vi.fn(),
}));

vi.mock("@/features/campaigns/void-revert", () => ({
  voidRevertCampaign: vi.fn(),
}));

vi.mock("@/lib/logger");

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { voidRevertCampaign } from "@/features/campaigns/void-revert";
import {
  handleInvoiceDeleted,
  handleInvoicePaid,
  handleInvoiceVoided,
} from "@/features/invoices/webhooks";
import { readInvoiceFundsAvailableAt } from "@/features/payouts/settlement";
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
  resolve(db.invoice.delete, {});
  resolve(reconcileCampaign, undefined);
  resolve(voidRevertCampaign, { kind: "reverted" });
  resolve(readInvoiceFundsAvailableAt, null);
  vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
    freshStripeInvoice() as never,
  );
});

describe("handleInvoicePaid", () => {
  it("syncs the invoice and reconciles the campaign", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid("in_1");

    expect(stripe.invoices.retrieve).toHaveBeenCalledWith("in_1");
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("syncs before reconciling", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    const order: string[] = [];
    vi.mocked(db.invoice.update).mockImplementation((async () => {
      order.push("update");
      return { id: "inv_1", campaignId: "cmp_1" };
    }) as never);
    vi.mocked(reconcileCampaign).mockImplementation((async () => {
      order.push("reconcile");
    }) as never);

    await handleInvoicePaid("in_1");

    expect(order).toEqual(["update", "reconcile"]);
  });

  it("stores when the funds land on the platform balance", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });
    const fundsAvailableAt = new Date("2026-09-09T00:00:00.000Z");
    resolve(readInvoiceFundsAvailableAt, fundsAvailableAt);

    await handleInvoicePaid("in_1");

    expect(readInvoiceFundsAvailableAt).toHaveBeenCalledWith("in_1");
    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: { fundsAvailableAt },
    });
    expect(
      vi.mocked(db.invoice.update).mock.invocationCallOrder.at(-1),
    ).toBeLessThan(
      vi.mocked(reconcileCampaign).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("leaves the field alone when the payment never hit the balance", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid("in_1");

    expect(db.invoice.update).toHaveBeenCalledTimes(1);
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("warns but still reconciles when the availability read fails", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(readInvoiceFundsAvailableAt).mockRejectedValue(
      new Error("stripe down"),
    );

    await handleInvoicePaid("in_1");

    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ invoiceId: "inv_1", stripeInvoiceId: "in_1" }),
      "Could not read funds availability for paid invoice",
    );
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("does nothing when no invoice row matches", async () => {
    setInvoiceRow(null);

    await handleInvoicePaid("in_1");

    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("is idempotent across redelivery of the same event", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });

    await handleInvoicePaid("in_1");
    await handleInvoicePaid("in_1");

    expect(reconcileCampaign).toHaveBeenCalledTimes(2);
  });

  it("propagates a sync failure and skips reconciliation", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(db.invoice.update).mockRejectedValue(new Error("write failed"));

    await expect(handleInvoicePaid("in_1")).rejects.toThrow("write failed");
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("propagates a reconciliation failure after the row is already updated", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("reconcile boom"));

    await expect(handleInvoicePaid("in_1")).rejects.toThrow("reconcile boom");
    expect(db.invoice.update).toHaveBeenCalledTimes(1);
  });
});

describe("handleInvoiceVoided", () => {
  it("mirrors the void from Stripe before reverting the campaign", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });

    await handleInvoiceVoided("in_1");

    expect(stripe.invoices.retrieve).toHaveBeenCalledWith("in_1");
    expect(voidRevertCampaign).toHaveBeenCalledWith("cmp_1");
    expect(
      vi.mocked(db.invoice.update).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(voidRevertCampaign).mock.invocationCallOrder[0]);
  });

  it("does nothing when no invoice row matches", async () => {
    setInvoiceRow(null);

    await handleInvoiceVoided("in_1");

    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(voidRevertCampaign).not.toHaveBeenCalled();
  });

  it("swallows a redelivery, since the routine reports it as skipped", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });
    resolve(voidRevertCampaign, {
      kind: "skipped",
      reason: "Campaign still has a live invoice",
    });

    await expect(handleInvoiceVoided("in_1")).resolves.toBeUndefined();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("logs an error instead of failing the webhook when the revert is refused", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    resolve(db.invoice.update, { id: "inv_1", campaignId: "cmp_1" });
    resolve(voidRevertCampaign, {
      kind: "failed",
      reason: "A payout has already been released to a creator.",
    });

    await expect(handleInvoiceVoided("in_1")).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "inv_1",
        campaignId: "cmp_1",
        reason: "A payout has already been released to a creator.",
      }),
      "Invoice voided but campaign could not return to draft",
    );
  });

  it("propagates a sync failure and never touches the campaign", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1" });
    vi.mocked(db.invoice.update).mockRejectedValue(new Error("write failed"));

    await expect(handleInvoiceVoided("in_1")).rejects.toThrow("write failed");
    expect(voidRevertCampaign).not.toHaveBeenCalled();
  });
});

describe("handleInvoiceDeleted", () => {
  it("looks the invoice up by its Stripe id", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1", brandId: "brand_1" });

    await handleInvoiceDeleted("in_1");

    expect(db.invoice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeInvoiceId: "in_1" } }),
    );
  });

  it("deletes the matched row and warns with campaign and brand ids", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1", brandId: "brand_1" });

    await handleInvoiceDeleted("in_1");

    expect(db.invoice.delete).toHaveBeenCalledWith({ where: { id: "inv_1" } });
    expect(logger.warn).toHaveBeenCalledWith(
      { invoiceId: "inv_1", campaignId: "cmp_1", brandId: "brand_1" },
      "Draft invoice deleted in Stripe; removed app row",
    );
  });

  it("never re-fetches from Stripe, since a deleted invoice can't be retrieved", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1", brandId: "brand_1" });

    await handleInvoiceDeleted("in_1");

    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
  });

  it("warns and does nothing when no invoice row matches", async () => {
    setInvoiceRow(null);

    await handleInvoiceDeleted("in_1");

    expect(db.invoice.delete).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { stripeInvoiceId: "in_1" },
      "Received invoice.deleted for unknown invoice",
    );
  });

  it("propagates a lookup failure", async () => {
    vi.mocked(db.invoice.findUnique).mockRejectedValue(new Error("db down"));

    await expect(handleInvoiceDeleted("in_1")).rejects.toThrow("db down");
    expect(db.invoice.delete).not.toHaveBeenCalled();
  });

  it("propagates a delete failure", async () => {
    setInvoiceRow({ id: "inv_1", campaignId: "cmp_1", brandId: "brand_1" });
    vi.mocked(db.invoice.delete).mockRejectedValue(new Error("delete failed"));

    await expect(handleInvoiceDeleted("in_1")).rejects.toThrow("delete failed");
  });
});
