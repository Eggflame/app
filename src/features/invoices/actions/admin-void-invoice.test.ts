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
  it("refuses to void when Stripe reports no status", async () => {
    vi.mocked(stripe.invoices.retrieve).mockResolvedValue(
      stripeInvoice({ status: null }) as never,
    );

    const result = await adminVoidInvoiceAction({ invoiceId: "inv_1" });

    expect(result?.serverError).toBe("Invoice is unknown and cannot be voided");
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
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
});
