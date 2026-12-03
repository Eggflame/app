import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  handleBalanceAvailable,
  handleTransferReversed,
  handleTransferUpdate,
} from "@/features/payouts/webhooks";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { reject, resolve } from "@/test/helpers";

const CREATED = 1_700_000_000;

function transfer(overrides: Record<string, unknown> = {}): Stripe.Transfer {
  return {
    id: "tr_1",
    amount: 90_000,
    currency: "eur",
    created: CREATED,
    metadata: { payout_id: "po_1", campaign_id: "cmp_1" },
    ...overrides,
  } as unknown as Stripe.Transfer;
}

function setPayoutByTransfer(row: { id: string } | null) {
  resolve(db.payout.findFirst, row);
}

function setPayoutById(
  row: { id: string; stripeTransferId: string | null } | null,
) {
  resolve(db.payout.findUnique, row);
}

describe("handleTransferUpdate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.payout.update, { id: "po_1" });
  });

  it("looks the payout up by transfer id first", async () => {
    setPayoutByTransfer({ id: "po_1" });

    await handleTransferUpdate(transfer());

    expect(db.payout.findFirst).toHaveBeenCalledWith({
      where: { stripeTransferId: "tr_1" },
    });
    expect(db.payout.findUnique).not.toHaveBeenCalled();
  });

  it("mirrors amount, currency and created date onto the matched payout", async () => {
    setPayoutByTransfer({ id: "po_1" });

    await handleTransferUpdate(transfer());

    expect(db.payout.update).toHaveBeenCalledWith({
      where: { id: "po_1" },
      data: {
        stripeTransferAmount: 90_000,
        stripeTransferCurrency: "eur",
        stripeTransferCreatedAt: new Date(CREATED * 1000),
      },
    });
    expect(db.payout.update).toHaveBeenCalledTimes(1);
  });

  it("does not rewrite stripeTransferId on the matched path", async () => {
    setPayoutByTransfer({ id: "po_1" });

    await handleTransferUpdate(transfer());

    const data = vi.mocked(db.payout.update).mock.calls[0][0].data as Record<
      string,
      unknown
    >;
    expect("stripeTransferId" in data).toBe(false);
  });

  it("back-links an unlinked payout named by transfer metadata", async () => {
    setPayoutByTransfer(null);
    setPayoutById({ id: "po_1", stripeTransferId: null });

    await handleTransferUpdate(transfer());

    expect(db.payout.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "po_1" } }),
    );
    expect(db.payout.update).toHaveBeenCalledWith({
      where: { id: "po_1" },
      data: {
        stripeTransferId: "tr_1",
        stripeTransferAmount: 90_000,
        stripeTransferCurrency: "eur",
        stripeTransferCreatedAt: new Date(CREATED * 1000),
      },
    });
    expect(logger.info).toHaveBeenCalledWith(
      { payoutId: "po_1", transferId: "tr_1" },
      "Linked transfer to payout via metadata",
    );
  });

  it("refuses to steal a payout that already points at a different transfer", async () => {
    setPayoutByTransfer(null);
    setPayoutById({ id: "po_1", stripeTransferId: "tr_other" });

    await handleTransferUpdate(transfer());

    expect(db.payout.update).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { transferId: "tr_1" },
      "Received transfer event for unknown payout",
    );
  });

  it("warns and stops when another payout already holds the transfer", async () => {
    setPayoutByTransfer(null);
    setPayoutById({ id: "po_1", stripeTransferId: null });
    reject(
      db.payout.update,
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
    );

    await handleTransferUpdate(transfer());

    expect(logger.warn).toHaveBeenCalledWith(
      { payoutId: "po_1", transferId: "tr_1" },
      "Transfer is already linked to another payout",
    );
  });

  it("skips the metadata lookup entirely when payout_id is absent", async () => {
    setPayoutByTransfer(null);

    await handleTransferUpdate(
      transfer({ metadata: { campaign_id: "cmp_1" } }),
    );

    expect(db.payout.findUnique).not.toHaveBeenCalled();
    expect(db.payout.update).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { transferId: "tr_1" },
      "Received transfer event for unknown payout",
    );
  });

  it("no-ops when metadata points at a payout that does not exist", async () => {
    setPayoutByTransfer(null);
    setPayoutById(null);

    await handleTransferUpdate(transfer());

    expect(db.payout.update).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("throws when the transfer payload carries no metadata object at all", async () => {
    setPayoutByTransfer(null);

    await expect(
      handleTransferUpdate(transfer({ metadata: undefined })),
    ).rejects.toThrow(TypeError);
    expect(db.payout.update).not.toHaveBeenCalled();
  });

  it("converges: back-link first, then plain field sync on redelivery", async () => {
    setPayoutByTransfer(null);
    setPayoutById({ id: "po_1", stripeTransferId: null });
    await handleTransferUpdate(transfer());
    expect(db.payout.update).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    resolve(db.payout.update, { id: "po_1" });
    setPayoutByTransfer({ id: "po_1" });
    await handleTransferUpdate(transfer({ amount: 91_000 }));

    expect(db.payout.findUnique).not.toHaveBeenCalled();
    expect(db.payout.update).toHaveBeenCalledWith({
      where: { id: "po_1" },
      data: expect.objectContaining({ stripeTransferAmount: 91_000 }),
    });
  });

  it("propagates a lookup failure so Stripe retries", async () => {
    vi.mocked(db.payout.findFirst).mockRejectedValue(new Error("db down"));

    await expect(handleTransferUpdate(transfer())).rejects.toThrow("db down");
  });

  it("propagates a write failure on the matched path", async () => {
    setPayoutByTransfer({ id: "po_1" });
    vi.mocked(db.payout.update).mockRejectedValue(new Error("write failed"));

    await expect(handleTransferUpdate(transfer())).rejects.toThrow(
      "write failed",
    );
  });

  it("propagates a write failure on the back-link path", async () => {
    setPayoutByTransfer(null);
    setPayoutById({ id: "po_1", stripeTransferId: null });
    vi.mocked(db.payout.update).mockRejectedValue(new Error("link failed"));

    await expect(handleTransferUpdate(transfer())).rejects.toThrow(
      "link failed",
    );
  });
});

describe("handleBalanceAvailable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(reconcileCampaign, undefined);
  });

  it("reconciles every campaign with an unreleased auto-mode payout on a paid invoice, once each", async () => {
    resolve(db.payout.findMany, [
      { campaignId: "cmp_1" },
      { campaignId: "cmp_2" },
      { campaignId: "cmp_1" },
    ]);

    await handleBalanceAvailable();

    expect(db.payout.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { stripeTransferId: null },
          { stripeTransferId: { isSet: false } },
        ],
        lineItem: { is: { creator: { is: { payoutMode: "auto" } } } },
        campaign: {
          is: {
            status: { not: "cancelled" },
            OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
            invoices: {
              some: {
                stripeInvoiceStatus: "paid",
              },
            },
          },
        },
      },
      select: { campaignId: true },
    });
    expect(reconcileCampaign).toHaveBeenCalledTimes(2);
    expect(reconcileCampaign).toHaveBeenNthCalledWith(1, "cmp_1");
    expect(reconcileCampaign).toHaveBeenNthCalledWith(2, "cmp_2");
  });

  it("does nothing when no payout is waiting on funds", async () => {
    resolve(db.payout.findMany, []);

    await handleBalanceAvailable();

    expect(reconcileCampaign).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("propagates a reconciliation failure", async () => {
    resolve(db.payout.findMany, [{ campaignId: "cmp_1" }]);
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("reconcile boom"));

    await expect(handleBalanceAvailable()).rejects.toThrow("reconcile boom");
  });
});

describe("handleTransferReversed", () => {
  const NOW = new Date("2026-12-03T10:00:00.000Z");
  const EARLIER = new Date("2026-12-01T09:00:00.000Z");

  function payoutRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "po_1",
      campaignId: "cmp_1",
      stripeTransferId: "tr_1",
      stripeTransferAmount: 90_000,
      stripeTransferCurrency: "eur",
      transferAmountReversed: null,
      transferReversedAt: null,
      campaign: { id: "cmp_1", name: "Spring Drop" },
      ...overrides,
    };
  }

  function freshTransfer(amountReversed: number) {
    resolve(stripe.transfers.retrieve, {
      id: "tr_1",
      amount: 90_000,
      currency: "eur",
      amount_reversed: amountReversed,
      reversed: amountReversed >= 90_000,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    resolve(db.payout.update, { id: "po_1" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("re-reads the transfer from Stripe and writes the absolute reversed amount", async () => {
    resolve(db.payout.findFirst, payoutRow());
    freshTransfer(90_000);

    await handleTransferReversed("tr_1");

    expect(stripe.transfers.retrieve).toHaveBeenCalledWith("tr_1");
    expect(db.payout.update).toHaveBeenCalledWith({
      where: { id: "po_1" },
      data: { transferAmountReversed: 90_000, transferReversedAt: NOW },
    });
  });

  it("notifies admins with the campaign link on the first reversal", async () => {
    resolve(db.payout.findFirst, payoutRow());
    freshTransfer(30_000);

    await handleTransferReversed("tr_1");

    expect(emitAdminEvent).toHaveBeenCalledTimes(1);
    expect(emitAdminEvent).toHaveBeenCalledWith({
      type: "generic",
      title: "Creator transfer reversed for Spring Drop",
      body: expect.stringContaining("€300.00"),
      entity: "campaign",
      entityId: "cmp_1",
    });
  });

  it("keeps the first reversal time when the reversal grows", async () => {
    resolve(
      db.payout.findFirst,
      payoutRow({
        transferAmountReversed: 30_000,
        transferReversedAt: EARLIER,
      }),
    );
    freshTransfer(90_000);

    await handleTransferReversed("tr_1");

    expect(db.payout.update).toHaveBeenCalledWith({
      where: { id: "po_1" },
      data: { transferAmountReversed: 90_000, transferReversedAt: EARLIER },
    });
    expect(emitAdminEvent).toHaveBeenCalledTimes(1);
  });

  it("does nothing on redelivery when the stored value already matches", async () => {
    resolve(
      db.payout.findFirst,
      payoutRow({
        transferAmountReversed: 90_000,
        transferReversedAt: EARLIER,
      }),
    );
    freshTransfer(90_000);

    await handleTransferReversed("tr_1");

    expect(db.payout.update).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("converges on the current Stripe value when a stale event arrives late", async () => {
    resolve(
      db.payout.findFirst,
      payoutRow({
        transferAmountReversed: 90_000,
        transferReversedAt: EARLIER,
      }),
    );
    freshTransfer(90_000);

    await handleTransferReversed("tr_1");

    expect(db.payout.update).not.toHaveBeenCalled();
  });

  it("records a zero reversal without a timestamp or notification", async () => {
    resolve(db.payout.findFirst, payoutRow());
    freshTransfer(0);

    await handleTransferReversed("tr_1");

    expect(db.payout.update).toHaveBeenCalledWith({
      where: { id: "po_1" },
      data: { transferAmountReversed: 0, transferReversedAt: null },
    });
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("acknowledges a transfer that is not ours without calling Stripe", async () => {
    resolve(db.payout.findFirst, null);

    await handleTransferReversed("tr_unknown");

    expect(stripe.transfers.retrieve).not.toHaveBeenCalled();
    expect(db.payout.update).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { transferId: "tr_unknown" },
      "Received transfer.reversed for unknown transfer",
    );
  });

  it("propagates a Stripe failure so Stripe retries", async () => {
    resolve(db.payout.findFirst, payoutRow());
    vi.mocked(stripe.transfers.retrieve).mockRejectedValue(new Error("down"));

    await expect(handleTransferReversed("tr_1")).rejects.toThrow("down");
    expect(db.payout.update).not.toHaveBeenCalled();
  });
});
