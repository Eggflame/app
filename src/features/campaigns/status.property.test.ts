import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isPayoutReleased } from "@/features/payouts/transfer-state";
import { asCents } from "@/lib/money";
import { isCampaignComplete } from "./status";

const payout = fc
  .record({
    transferred: fc.boolean(),
    amount: fc.integer({ min: 1, max: 1_000_000 }),
    reversed: fc.constantFrom("none", "partly", "fully"),
  })
  .map(({ transferred, amount, reversed }) => ({
    stripeTransferId: transferred ? "tr_1" : null,
    stripeTransferAmount: transferred ? asCents(amount) : null,
    transferAmountReversed: !transferred
      ? null
      : reversed === "fully"
        ? asCents(amount)
        : reversed === "partly"
          ? asCents(amount - 1)
          : null,
  }));

const lineItem = fc.record({
  deliverable: fc.constantFrom("approved", "pending"),
  payouts: fc.array(payout, { maxLength: 2 }),
});

const campaign = fc.record({
  invoicePaid: fc.boolean(),
  lines: fc.array(lineItem, { maxLength: 5 }),
});

type Campaign = typeof campaign extends fc.Arbitrary<infer T> ? T : never;

function complete({ invoicePaid, lines }: Campaign) {
  return isCampaignComplete({
    invoicePaid,
    deliverableStatuses: lines.map((line) => line.deliverable),
    lineItemPayoutsReleased: lines.map((line) =>
      line.payouts.map(isPayoutReleased),
    ),
  });
}

describe("invariant: a campaign is complete only when it is paid, approved, and every line item has a released payout", () => {
  it("completes exactly when every rule holds", () => {
    fc.assert(
      fc.property(campaign, (chosen) => {
        const expected =
          chosen.invoicePaid &&
          chosen.lines.length > 0 &&
          chosen.lines.every(
            (line) =>
              line.deliverable === "approved" &&
              line.payouts.length > 0 &&
              line.payouts.every(
                (facts) =>
                  facts.stripeTransferId !== null &&
                  facts.transferAmountReversed !== facts.stripeTransferAmount,
              ),
          );
        expect(complete(chosen)).toBe(expected);
      }),
      { numRuns: 300 },
    );
  });

  it("never completes while any payout is fully reversed", () => {
    const withReversal = campaign.chain((chosen) =>
      fc
        .record({
          line: fc.nat({ max: Math.max(chosen.lines.length - 1, 0) }),
          amount: fc.integer({ min: 1, max: 1_000_000 }),
        })
        .map(({ line, amount }) => {
          const lines =
            chosen.lines.length > 0
              ? chosen.lines
              : [{ deliverable: "approved" as const, payouts: [] }];
          return {
            ...chosen,
            lines: lines.map((item, index) =>
              index === line
                ? {
                    ...item,
                    payouts: [
                      ...item.payouts,
                      {
                        stripeTransferId: "tr_reversed",
                        stripeTransferAmount: asCents(amount),
                        transferAmountReversed: asCents(amount),
                      },
                    ],
                  }
                : item,
            ),
          };
        }),
    );
    fc.assert(
      fc.property(withReversal, (chosen) => {
        expect(complete(chosen)).toBe(false);
      }),
      { numRuns: 300 },
    );
  });
});
