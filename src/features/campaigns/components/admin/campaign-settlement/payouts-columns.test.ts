import { describe, expect, it } from "vitest";
import { makeSettlementRow } from "./fixtures";
import { releaseGate } from "./payouts-columns";

describe("releaseGate", () => {
  it.each([
    [null, { eligible: true }],
    [
      "This campaign is cancelled. Payouts can't be released.",
      {
        eligible: false,
        reason: "This campaign is cancelled. Payouts can't be released.",
      },
    ],
  ])(
    "with release lock %s gates a releasable payout to %o",
    (releaseLock, expected) => {
      const row = makeSettlementRow({ invoicePaid: true, eligible: true });

      expect(releaseGate(row, releaseLock)).toEqual(expected);
    },
  );
});
