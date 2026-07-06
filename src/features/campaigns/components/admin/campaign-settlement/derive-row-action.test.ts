import { describe, expect, it } from "vitest";
import { deriveRowAction } from "./derive-row-action";
import type { SettlementRow } from "./types";

const basePayout: NonNullable<SettlementRow["payout"]> = {
  id: "po_1",
  transferId: null,
  transferUrl: null,
  transferAmount: null,
  transferCurrency: null,
  selfBilling: "pending",
  selfBilledUrl: null,
  selfBilledNumber: null,
};

function makeRow(overrides: Partial<SettlementRow> = {}): SettlementRow {
  return {
    lineItemId: "li_1",
    brief: "Post a reel",
    amountCents: 10_000,
    estimatedCents: null,
    creatorOrganizationId: "org_cr_1",
    creatorName: "Creator One",
    creatorCurrency: "usd",
    payoutMode: "manual",
    deliverable: { id: "del_1", status: "pending" },
    payout: basePayout,
    eligible: false,
    invoicePaid: false,
    ...overrides,
  };
}

describe("deriveRowAction", () => {
  it("returns retry when the self-billed invoice failed, even on an inactive campaign", () => {
    const row = makeRow({
      payout: { ...basePayout, selfBilling: "failed" },
    });
    expect(deriveRowAction(row, false)).toEqual({
      kind: "retry",
      payoutId: "po_1",
    });
  });

  it("returns null when the campaign is inactive and nothing failed", () => {
    expect(deriveRowAction(makeRow(), false)).toBeNull();
  });

  it("returns null when there is no deliverable", () => {
    expect(deriveRowAction(makeRow({ deliverable: null }), true)).toBeNull();
  });

  it("returns approve when the deliverable is pending", () => {
    expect(deriveRowAction(makeRow(), true)).toEqual({
      kind: "approve",
      deliverableId: "del_1",
      autoRelease: false,
    });
  });

  it("flags autoRelease when payout mode is auto and the invoice is paid", () => {
    const row = makeRow({ payoutMode: "auto", invoicePaid: true });
    expect(deriveRowAction(row, true)).toEqual({
      kind: "approve",
      deliverableId: "del_1",
      autoRelease: true,
    });
  });

  it("returns release when approved and eligible", () => {
    const row = makeRow({
      deliverable: { id: "del_1", status: "approved" },
      eligible: true,
    });
    expect(deriveRowAction(row, true)).toEqual({
      kind: "release",
      payoutId: "po_1",
    });
  });

  it("returns undo when approved, not eligible, and not yet released", () => {
    const row = makeRow({
      deliverable: { id: "del_1", status: "approved" },
      eligible: false,
    });
    expect(deriveRowAction(row, true)).toEqual({
      kind: "undo",
      deliverableId: "del_1",
    });
  });

  it("returns null once the payout has released and nothing is pending", () => {
    const row = makeRow({
      deliverable: { id: "del_1", status: "approved" },
      eligible: false,
      payout: {
        ...basePayout,
        transferId: "tr_1",
      },
    });
    expect(deriveRowAction(row, true)).toBeNull();
  });
});
