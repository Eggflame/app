import { describe, expect, it } from "vitest";
import { backfillDeliverableStatus, canApprove, canUnapprove } from "./status";

describe("canApprove", () => {
  it.each([
    ["draft", false],
    ["active", true],
    ["completed", false],
    ["cancelled", false],
  ])("campaign %s -> approvable: %s", (campaignStatus, expected) => {
    expect(canApprove({ campaignStatus })).toBe(expected);
  });
});

describe("canUnapprove", () => {
  it("allows while no payout transfer exists", () => {
    expect(
      canUnapprove({ payoutTransferId: null, transferAttempted: false }),
    ).toBe(true);
  });

  it("freezes once a payout transfer has fired", () => {
    expect(
      canUnapprove({ payoutTransferId: "tr_123", transferAttempted: true }),
    ).toBe(false);
  });
});

describe("backfillDeliverableStatus", () => {
  it.each([
    ["draft", "pending"],
    ["active", "pending"],
    ["completed", "approved"],
    ["cancelled", "pending"],
  ])("campaign %s -> deliverable %s", (campaignStatus, expected) => {
    expect(backfillDeliverableStatus(campaignStatus)).toBe(expected);
  });
});
