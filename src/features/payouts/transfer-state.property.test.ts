import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asCents, type Cents } from "@/lib/money";
import {
  countReleasedPayouts,
  isPayoutReleased,
  isTransferFullyReversed,
} from "./transfer-state";

const cents = fc.oneof(
  fc.constantFrom(0, 1),
  fc.integer({ min: 0, max: 1_000_000_000 }),
);
const maybeCents = fc.option(
  cents.map((value) => asCents(value)),
  { nil: null },
);

const transferFacts = fc
  .record({
    stripeTransferId: fc.option(fc.stringMatching(/^tr_[0-9A-Za-z]{1,16}$/), {
      nil: null,
    }),
    stripeTransferAmount: maybeCents,
    reversedShare: fc.oneof(
      fc.constant(null),
      fc.constantFrom(0, 1, 0.5, 1.5),
      fc.double({ min: 0, max: 2, noNaN: true }),
    ),
    transferAmountReversed: maybeCents,
  })
  .map(({ reversedShare, ...facts }) => ({
    ...facts,
    transferAmountReversed:
      reversedShare !== null && facts.stripeTransferAmount !== null
        ? asCents(Math.floor(facts.stripeTransferAmount * reversedShare))
        : facts.transferAmountReversed,
  }));

type Facts = {
  stripeTransferId: string | null;
  stripeTransferAmount: Cents | null;
  transferAmountReversed: Cents | null;
};

const fullyReversed = (facts: Facts) =>
  facts.stripeTransferAmount !== null &&
  facts.stripeTransferAmount > 0 &&
  facts.transferAmountReversed !== null &&
  facts.transferAmountReversed >= facts.stripeTransferAmount;

describe("invariant: a fully reversed payout is never released", () => {
  it("counts a payout as released exactly while it has a transfer that is not fully reversed", () => {
    fc.assert(
      fc.property(transferFacts, (facts) => {
        expect(isTransferFullyReversed(facts)).toBe(fullyReversed(facts));
        expect(isPayoutReleased(facts)).toBe(
          facts.stripeTransferId !== null && !fullyReversed(facts),
        );
      }),
      { numRuns: 300 },
    );
  });

  it("keeps a partly reversed transfer released", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 1_000_000_000 }),
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        (amount, share) => {
          expect(
            isPayoutReleased({
              stripeTransferId: "tr_1",
              stripeTransferAmount: asCents(amount),
              transferAmountReversed: asCents(Math.floor(amount * share)),
            }),
          ).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("counts the released payouts of a list one by one", () => {
    fc.assert(
      fc.property(fc.array(transferFacts, { maxLength: 8 }), (list) => {
        const payouts = list.map((facts) => ({
          stripeTransferId: facts.stripeTransferId,
          transfer:
            facts.stripeTransferAmount === null
              ? null
              : {
                  amount: facts.stripeTransferAmount,
                  amountReversed: facts.transferAmountReversed,
                },
        }));
        expect(countReleasedPayouts(payouts)).toBe(
          list.filter(
            (facts) => facts.stripeTransferId !== null && !fullyReversed(facts),
          ).length,
        );
      }),
      { numRuns: 200 },
    );
  });
});
