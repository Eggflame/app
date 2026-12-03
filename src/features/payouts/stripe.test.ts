import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { extractStripeTransferFields, findTransferForPayout } from "./stripe";

function buildTransfer(overrides: Record<string, unknown>): Stripe.Transfer {
  return {
    id: "tr_123",
    amount: 50_000,
    currency: "eur",
    created: 1_700_000_000,
    ...overrides,
  } as unknown as Stripe.Transfer;
}

describe("extractStripeTransferFields", () => {
  it("maps amount, currency and created into the mirror columns", () => {
    expect(extractStripeTransferFields(buildTransfer({}))).toEqual({
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      stripeTransferCreatedAt: new Date(1_700_000_000_000),
    });
  });

  it("returns exactly the three mirror columns", () => {
    expect(
      Object.keys(extractStripeTransferFields(buildTransfer({}))).sort(),
    ).toEqual([
      "stripeTransferAmount",
      "stripeTransferCreatedAt",
      "stripeTransferCurrency",
    ]);
  });

  it("converts the created epoch from seconds to milliseconds", () => {
    expect(
      extractStripeTransferFields(
        buildTransfer({ created: 1_609_459_200 }),
      ).stripeTransferCreatedAt.toISOString(),
    ).toBe("2021-01-01T00:00:00.000Z");
  });

  it("maps epoch 0 to the Unix epoch (no null guard on created)", () => {
    expect(
      extractStripeTransferFields(buildTransfer({ created: 0 }))
        .stripeTransferCreatedAt,
    ).toEqual(new Date(0));
  });

  it("forwards a zero amount", () => {
    expect(
      extractStripeTransferFields(buildTransfer({ amount: 0 }))
        .stripeTransferAmount,
    ).toBe(0);
  });

  it.each(["eur", "usd", "gbp"])(
    "forwards currency %s verbatim",
    (currency) => {
      expect(
        extractStripeTransferFields(buildTransfer({ currency }))
          .stripeTransferCurrency,
      ).toBe(currency);
    },
  );

  it("ignores unrelated transfer fields such as id and metadata", () => {
    expect(
      extractStripeTransferFields(
        buildTransfer({ id: "tr_other", metadata: { payout_id: "po_1" } }),
      ),
    ).toEqual({
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      stripeTransferCreatedAt: new Date(1_700_000_000_000),
    });
  });
});

describe("findTransferForPayout", () => {
  const attemptedAt = new Date("2026-11-01T10:00:00.000Z");
  const attemptedAtSeconds = Math.floor(attemptedAt.getTime() / 1000);

  function clientListing(transfers: Stripe.Transfer[]) {
    const list = vi.fn(() => ({
      async *[Symbol.asyncIterator]() {
        yield* transfers;
      },
    }));
    return { client: { transfers: { list } } as unknown as Stripe, list };
  }

  it("lists the destination's transfers from one day before the attempt", async () => {
    const { client, list } = clientListing([]);

    await findTransferForPayout(
      { destination: "acct_1", payoutId: "po_1", attemptedAt },
      client,
    );

    expect(list).toHaveBeenCalledExactlyOnceWith({
      destination: "acct_1",
      created: { gte: attemptedAtSeconds - 86_400 },
      limit: 100,
      expand: ["data.destination_payment"],
    });
  });

  it("returns the transfer tagged with the payout and skips others", async () => {
    const { client } = clientListing([
      buildTransfer({ id: "tr_other", metadata: { payout_id: "po_2" } }),
      buildTransfer({ id: "tr_untagged", metadata: {} }),
      buildTransfer({ id: "tr_mine", metadata: { payout_id: "po_1" } }),
    ]);

    const found = await findTransferForPayout(
      { destination: "acct_1", payoutId: "po_1", attemptedAt },
      client,
    );

    expect(found?.id).toBe("tr_mine");
  });

  it("ignores a fully reversed transfer but keeps a partly reversed one", async () => {
    const { client } = clientListing([
      buildTransfer({
        id: "tr_reversed",
        metadata: { payout_id: "po_1" },
        reversed: true,
        amount_reversed: 50_000,
      }),
      buildTransfer({
        id: "tr_partial",
        metadata: { payout_id: "po_1" },
        reversed: false,
        amount_reversed: 100,
      }),
    ]);

    const found = await findTransferForPayout(
      { destination: "acct_1", payoutId: "po_1", attemptedAt },
      client,
    );

    expect(found?.id).toBe("tr_partial");
  });

  it("returns null when no transfer is tagged with the payout", async () => {
    const { client } = clientListing([
      buildTransfer({ metadata: { payout_id: "po_2" } }),
    ]);

    expect(
      await findTransferForPayout(
        { destination: "acct_1", payoutId: "po_1", attemptedAt },
        client,
      ),
    ).toBeNull();
  });
});
