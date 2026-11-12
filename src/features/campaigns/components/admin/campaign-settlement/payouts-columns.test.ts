import { describe, expect, it } from "vitest";
import { makeSettlementRow } from "./fixtures";
import { releaseGate } from "./payouts-columns";

describe("releaseGate", () => {
  it.each([
    [false, { eligible: true }],
    [
      true,
      {
        eligible: false,
        reason: "Unarchive this campaign to release payouts.",
      },
    ],
  ])("with locked=%s gates a releasable payout to %o", (locked, expected) => {
    const row = makeSettlementRow({ invoicePaid: true, eligible: true });

    expect(releaseGate(row, locked)).toEqual(expected);
  });
});
