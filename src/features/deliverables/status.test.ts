import { describe, expect, it } from "vitest";
import { canApprove, canEditDescription, canUnapprove } from "./status";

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
    expect(canUnapprove({ payoutTransferId: null })).toBe(true);
  });

  it("freezes once a payout transfer has fired", () => {
    expect(canUnapprove({ payoutTransferId: "tr_123" })).toBe(false);
  });
});

describe("canEditDescription", () => {
  it.each([
    ["pending", true],
    ["approved", false],
  ])("deliverable %s -> editable: %s", (status, expected) => {
    expect(canEditDescription({ status })).toBe(expected);
  });
});
