import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");
vi.mock("@/features/invoices/sync", () => ({
  syncInvoiceFromStripe: vi.fn(),
}));

import { cancelCampaign } from "@/features/campaigns/cancel";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

type InvoiceRow = {
  id: string;
  stripeInvoiceId: string;
  stripeInvoiceStatus: string | null;
};

type PayoutRow = {
  id: string;
  stripeTransferId: string | null;
  stripeTransferAmount?: number | null;
  transferAmountReversed?: number | null;
};

function buildInvoice(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "inv_1",
    stripeInvoiceId: "in_1",
    stripeInvoiceStatus: "open",
    ...overrides,
  };
}

function setCampaign(
  overrides: {
    status?: string;
    archivedAt?: Date | null;
    invoices?: InvoiceRow[];
    payouts?: PayoutRow[];
  } = {},
) {
  const invoices = overrides.invoices ?? [];
  vi.mocked(syncInvoiceFromStripe).mockImplementation(
    async (stripeInvoiceId) =>
      (invoices.find((i) => i.stripeInvoiceId === stripeInvoiceId) ??
        null) as never,
  );
  resolve(db.campaign.findUnique, {
    id: "cmp_1",
    status: overrides.status ?? "active",
    archivedAt: overrides.archivedAt ?? null,
    invoices,
    payouts: overrides.payouts ?? [],
  });
}

function voidedStripeInvoice() {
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
  } as unknown as Stripe.Invoice;
}

describe("cancelCampaign", () => {
  it("refuses an archived campaign before any Stripe or database write", async () => {
    setCampaign({
      archivedAt: new Date("2026-07-01"),
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "failed", reason: LOCKED_CAMPAIGN_MESSAGE });
    expect(syncInvoiceFromStripe).not.toHaveBeenCalled();
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });
});

describe("cancelCampaign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.campaign.updateMany, { count: 1 });
    resolve(db.invoice.delete, {});
    resolve(db.invoice.update, {});
    resolve(db.payout.deleteMany, { count: 0 });
    resolve(db.payout.findMany, []);
    resolve(stripe.invoices.del, {});
    vi.mocked(stripe.invoices.voidInvoice).mockResolvedValue(
      voidedStripeInvoice() as never,
    );
  });

  it("fails when the campaign does not exist", async () => {
    resolve(db.campaign.findUnique, null);

    const result = await cancelCampaign("missing");

    expect(result).toEqual({ kind: "failed", reason: "Campaign not found" });
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
  });

  it.each(["draft", "completed", "cancelled"])(
    "refuses to cancel from status %s",
    async (status) => {
      setCampaign({ status });

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({
        kind: "failed",
        reason: `Campaign cannot be cancelled from status "${status}"`,
      });
      expect(db.campaign.updateMany).not.toHaveBeenCalled();
      expect(stripe.invoices.del).not.toHaveBeenCalled();
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    },
  );

  it("refuses when any invoice is already paid", async () => {
    setCampaign({
      invoices: [
        buildInvoice({ id: "inv_open", stripeInvoiceId: "in_open" }),
        buildInvoice({
          id: "inv_paid",
          stripeInvoiceId: "in_paid",
          stripeInvoiceStatus: "paid",
        }),
      ],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("already been paid"),
    });
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("refuses when any payout already has a Stripe transfer", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [
        { id: "po_1", stripeTransferId: null },
        { id: "po_2", stripeTransferId: "tr_1" },
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("already been released"),
    });
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("does not refuse for a payout whose transfer was fully reversed", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [
        {
          id: "po_1",
          stripeTransferId: "tr_1",
          stripeTransferAmount: 50_000,
          transferAmountReversed: 50_000,
        },
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result.kind).not.toBe("failed");
  });

  it.each(["open", "uncollectible"])(
    "voids a %s invoice with the campaign-cancel idempotency key",
    async (status) => {
      setCampaign({
        invoices: [
          buildInvoice({
            id: "inv_42",
            stripeInvoiceId: "in_42",
            stripeInvoiceStatus: status,
          }),
        ],
      });

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({ kind: "cancelled" });
      expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
        "in_42",
        {},
        { idempotencyKey: "invoice-inv_42-campaign-cancel-void" },
      );
      expect(stripe.invoices.del).not.toHaveBeenCalled();
      expect(db.invoice.delete).not.toHaveBeenCalled();
    },
  );

  it("mirrors the voided Stripe invoice fields back onto the DB row", async () => {
    setCampaign({ invoices: [buildInvoice({ id: "inv_42" })] });

    await cancelCampaign("cmp_1");

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_42" },
      data: expect.objectContaining({
        stripeInvoiceStatus: "void",
        stripeInvoiceAmountDue: 120_000,
        stripeInvoiceAmountPaid: 0,
        stripeInvoiceCurrency: "eur",
        stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/abc",
        stripeInvoiceDescription: "Spring Drop",
      }),
    });
  });

  it.each(["void", null, "unknown_status"])(
    "makes no Stripe call for invoice status %s",
    async (stripeInvoiceStatus) => {
      setCampaign({ invoices: [buildInvoice({ stripeInvoiceStatus })] });

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({ kind: "cancelled" });
      expect(stripe.invoices.del).not.toHaveBeenCalled();
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
      expect(db.invoice.delete).not.toHaveBeenCalled();
      expect(db.invoice.update).not.toHaveBeenCalled();
    },
  );

  it("unwinds every invoice on the campaign", async () => {
    setCampaign({
      invoices: [
        buildInvoice({
          id: "inv_open",
          stripeInvoiceId: "in_open",
          stripeInvoiceStatus: "open",
        }),
        buildInvoice({
          id: "inv_uncollectible",
          stripeInvoiceId: "in_uncollectible",
          stripeInvoiceStatus: "uncollectible",
        }),
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
      "in_open",
      {},
      { idempotencyKey: "invoice-inv_open-campaign-cancel-void" },
    );
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledWith(
      "in_uncollectible",
      {},
      { idempotencyKey: "invoice-inv_uncollectible-campaign-cancel-void" },
    );
  });

  it("deletes pending payout rows", async () => {
    setCampaign({
      payouts: [
        { id: "po_1", stripeTransferId: null },
        { id: "po_2", stripeTransferId: null },
      ],
    });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(db.payout.deleteMany).toHaveBeenCalledWith({
      where: {
        campaignId: "cmp_1",
        AND: [
          {
            OR: [
              { stripeTransferId: null },
              { stripeTransferId: { isSet: false } },
            ],
          },
          {
            OR: [
              { transferAttemptedAt: null },
              { transferAttemptedAt: { isSet: false } },
            ],
          },
        ],
      },
    });
  });

  describe("a payout with an attempted but unrecorded transfer", () => {
    const attemptedAt = new Date("2026-07-01T10:00:00Z");
    const attemptedPayout = {
      id: "po_1",
      stripeTransferId: null,
      transferAttemptedAt: attemptedAt,
      lineItem: { creator: { stripeAccountId: "acct_1" } },
    };
    const foundTransfer = {
      id: "tr_found",
      amount: 50_000,
      currency: "eur",
      created: 1_782_900_000,
      reversed: false,
      metadata: { payout_id: "po_1" },
      destination_payment: { currency: "eur", amount: 49_500 },
    };

    function listTransfers(transfers: unknown[]) {
      vi.mocked(stripe.transfers.list).mockReturnValue({
        async *[Symbol.asyncIterator]() {
          yield* transfers;
        },
      } as never);
    }

    beforeEach(() => {
      setCampaign({
        invoices: [buildInvoice()],
        payouts: [{ id: "po_1", stripeTransferId: null }],
      });
      resolve(db.payout.findMany, [attemptedPayout]);
      resolve(db.payout.update, {});
    });

    it("links a transfer that exists on Stripe and refuses before any void", async () => {
      listTransfers([foundTransfer]);

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({
        kind: "failed",
        reason:
          "A payout has already been released to a creator. Reverse the transfer in Stripe before cancelling.",
      });
      expect(db.payout.update).toHaveBeenCalledExactlyOnceWith({
        where: { id: "po_1" },
        data: {
          stripeTransferId: "tr_found",
          stripeTransferAmount: 50_000,
          stripeTransferCurrency: "eur",
          stripeTransferCreatedAt: new Date(1_782_900_000 * 1000),
          creatorCurrency: "eur",
          creatorCurrencyAmount: 49_500,
        },
      });
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
      expect(db.payout.deleteMany).not.toHaveBeenCalled();
      expect(db.campaign.updateMany).not.toHaveBeenCalled();
    });

    it("refuses before any void when the lookup fails", async () => {
      vi.mocked(stripe.transfers.list).mockImplementation(() => {
        throw new Error("Stripe is down");
      });

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({
        kind: "failed",
        reason:
          "Could not confirm whether a creator payout was already sent. Try again.",
      });
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
      expect(db.payout.deleteMany).not.toHaveBeenCalled();
      expect(db.campaign.updateMany).not.toHaveBeenCalled();
    });

    it("cancels when Stripe holds no transfer for the payout", async () => {
      listTransfers([]);

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({ kind: "cancelled" });
      expect(stripe.invoices.voidInvoice).toHaveBeenCalledTimes(1);
      expect(
        vi.mocked(stripe.transfers.list).mock.invocationCallOrder[0],
      ).toBeLessThan(
        vi.mocked(stripe.invoices.voidInvoice).mock.invocationCallOrder[0],
      );
    });
  });

  it("skips the payout delete when the campaign has no payouts", async () => {
    setCampaign({ payouts: [] });

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
  });

  it("flips status with a compare-and-set guarded on the current status", async () => {
    setCampaign();

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({ kind: "cancelled" });
    expect(db.campaign.updateMany).toHaveBeenCalledWith({
      where: { id: "cmp_1", status: "active" },
      data: { status: "cancelled", cancelledAt: expect.any(Date) },
    });
  });

  it("fails when the compare-and-set updates zero rows (concurrent change)", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });
    resolve(db.campaign.updateMany, { count: 0 });

    const result = await cancelCampaign("cmp_1");

    expect(result).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("changed by another request"),
    });
    expect(stripe.invoices.voidInvoice).toHaveBeenCalledOnce();
    expect(db.payout.deleteMany).toHaveBeenCalledOnce();
  });

  it("unwinds invoices and payouts before flipping the status", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });

    await cancelCampaign("cmp_1");

    const voidOrder = vi.mocked(stripe.invoices.voidInvoice).mock
      .invocationCallOrder[0];
    const deleteOrder = vi.mocked(db.payout.deleteMany).mock
      .invocationCallOrder[0];
    const flipOrder = vi.mocked(db.campaign.updateMany).mock
      .invocationCallOrder[0];
    expect(voidOrder).toBeLessThan(deleteOrder);
    expect(deleteOrder).toBeLessThan(flipOrder);
  });

  describe("when Stripe disagrees with the stored invoice status", () => {
    const paidMessage =
      "This campaign's invoice has already been paid. Refund the brand in Stripe before cancelling.";

    function stripeSays(stripeInvoiceStatus: string) {
      vi.mocked(syncInvoiceFromStripe).mockResolvedValue({
        ...buildInvoice(),
        stripeInvoiceStatus,
      } as never);
    }

    it("skips the void and cancels when Stripe already voided the invoice", async () => {
      setCampaign({
        invoices: [buildInvoice({ stripeInvoiceStatus: "open" })],
        payouts: [{ id: "po_1", stripeTransferId: null }],
      });
      stripeSays("void");

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({ kind: "cancelled" });
      expect(syncInvoiceFromStripe).toHaveBeenCalledWith("in_1");
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
      expect(db.payout.deleteMany).toHaveBeenCalledWith({
        where: {
          campaignId: "cmp_1",
          AND: [
            {
              OR: [
                { stripeTransferId: null },
                { stripeTransferId: { isSet: false } },
              ],
            },
            {
              OR: [
                { transferAttemptedAt: null },
                { transferAttemptedAt: { isSet: false } },
              ],
            },
          ],
        },
      });
    });

    it("refuses when Stripe says the invoice was paid", async () => {
      setCampaign({
        invoices: [buildInvoice({ stripeInvoiceStatus: "open" })],
        payouts: [{ id: "po_1", stripeTransferId: null }],
      });
      stripeSays("paid");

      const result = await cancelCampaign("cmp_1");

      expect(result).toEqual({ kind: "failed", reason: paidMessage });
      expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
      expect(db.payout.deleteMany).not.toHaveBeenCalled();
      expect(db.campaign.updateMany).not.toHaveBeenCalled();
    });
  });

  it("returns a failure instead of throwing when Stripe refuses the void", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });
    vi.mocked(stripe.invoices.voidInvoice).mockRejectedValue(
      new Error("This invoice isn't open."),
    );

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason:
        "Stripe could not void the invoice: This invoice isn't open. Check the invoice in Stripe and try again.",
    });
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });

  it("returns a failure and touches nothing when the Stripe refresh fails", async () => {
    setCampaign({
      invoices: [buildInvoice()],
      payouts: [{ id: "po_1", stripeTransferId: null }],
    });
    vi.mocked(syncInvoiceFromStripe).mockRejectedValue(
      new Error("Stripe unavailable"),
    );

    const result = await cancelCampaign("cmp_1");

    expect(result).toEqual({
      kind: "failed",
      reason: "Could not load the invoice from Stripe. Try again.",
    });
    expect(stripe.invoices.voidInvoice).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(db.payout.deleteMany).not.toHaveBeenCalled();
    expect(db.campaign.updateMany).not.toHaveBeenCalled();
  });
});
