import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { linkUnrecordedTransfers } from "@/features/payouts/unrecorded-transfers";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

const attemptedAt = new Date("2026-07-01T10:00:00Z");

function payoutRow(
  overrides: {
    id?: string;
    stripeTransferId?: string | null;
    transferAttemptedAt?: Date | null;
    stripeAccountId?: string | null;
  } = {},
) {
  return {
    id: overrides.id ?? "po_1",
    stripeTransferId: overrides.stripeTransferId ?? null,
    transferAttemptedAt:
      overrides.transferAttemptedAt === undefined
        ? attemptedAt
        : overrides.transferAttemptedAt,
    lineItem: {
      creator: {
        stripeAccountId:
          overrides.stripeAccountId === undefined
            ? "acct_1"
            : overrides.stripeAccountId,
      },
    },
  };
}

function transferFor(payoutId: string) {
  return {
    id: `tr_${payoutId}`,
    amount: 50_000,
    currency: "eur",
    created: 1_782_900_000,
    reversed: false,
    metadata: { payout_id: payoutId },
    destination_payment: { currency: "eur", amount: 49_500 },
  } as unknown as Stripe.Transfer;
}

function listTransfers(transfers: Stripe.Transfer[]) {
  vi.mocked(stripe.transfers.list).mockReturnValue({
    async *[Symbol.asyncIterator]() {
      yield* transfers;
    },
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.payout.update, {});
});

describe("linkUnrecordedTransfers", () => {
  it("looks only at payouts with an attempt and no recorded transfer", async () => {
    resolve(db.payout.findMany, [
      payoutRow({ id: "po_never", transferAttemptedAt: null }),
      payoutRow({ id: "po_recorded", stripeTransferId: "tr_1" }),
    ]);

    const result = await linkUnrecordedTransfers("cmp_1");

    expect(result).toEqual({ kind: "clear" });
    expect(db.payout.findMany).toHaveBeenCalledExactlyOnceWith({
      where: { campaignId: "cmp_1" },
      select: {
        id: true,
        stripeTransferId: true,
        transferAttemptedAt: true,
        lineItem: {
          select: { creator: { select: { stripeAccountId: true } } },
        },
      },
    });
    expect(stripe.transfers.list).not.toHaveBeenCalled();
  });

  it("links every transfer it finds and reports their ids", async () => {
    resolve(db.payout.findMany, [
      payoutRow({ id: "po_1" }),
      payoutRow({ id: "po_2" }),
    ]);
    listTransfers([transferFor("po_1"), transferFor("po_2")]);

    const result = await linkUnrecordedTransfers("cmp_1");

    expect(result).toEqual({
      kind: "linked",
      transferIds: ["tr_po_1", "tr_po_2"],
    });
    expect(db.payout.update).toHaveBeenCalledTimes(2);
  });

  it("still links the others when one lookup fails, and reports the link", async () => {
    resolve(db.payout.findMany, [
      payoutRow({ id: "po_1" }),
      payoutRow({ id: "po_2" }),
    ]);
    vi.mocked(stripe.transfers.list)
      .mockImplementationOnce(() => {
        throw new Error("Stripe is down");
      })
      .mockReturnValueOnce({
        async *[Symbol.asyncIterator]() {
          yield transferFor("po_2");
        },
      } as never);

    const result = await linkUnrecordedTransfers("cmp_1");

    expect(result).toEqual({ kind: "linked", transferIds: ["tr_po_2"] });
  });

  it("cannot confirm a payout whose creator has no Stripe account", async () => {
    resolve(db.payout.findMany, [payoutRow({ stripeAccountId: null })]);

    const result = await linkUnrecordedTransfers("cmp_1");

    expect(result).toEqual({ kind: "unconfirmed" });
    expect(stripe.transfers.list).not.toHaveBeenCalled();
  });

  it("cannot confirm when recording the found transfer fails", async () => {
    resolve(db.payout.findMany, [payoutRow()]);
    listTransfers([transferFor("po_1")]);
    vi.mocked(db.payout.update).mockRejectedValue(new Error("db down"));

    const result = await linkUnrecordedTransfers("cmp_1");

    expect(result).toEqual({ kind: "unconfirmed" });
  });
});
