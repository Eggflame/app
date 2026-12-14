import { describe, expect, it } from "vitest";
import {
  deriveHeaderStatus,
  deriveOptimisticStatus,
  deriveRowAction,
  willAutoRelease,
} from "./derive-row-action";
import {
  basePayout,
  failedPayout,
  makeSettlementRow,
  reversedFailedPayout,
} from "./fixtures";

const makeRow = makeSettlementRow;

describe("deriveRowAction", () => {
  it("returns retry when the self-billed invoice failed, even on an inactive campaign", () => {
    const row = makeRow({
      payout: failedPayout,
    });
    expect(deriveRowAction(row, false)).toEqual({
      kind: "retry",
      payoutId: "po_1",
    });
  });

  it("the row action is not retry for a fully reversed payout", () => {
    const row = makeRow({ payout: reversedFailedPayout });
    expect(deriveRowAction(row, false)).toBeNull();
  });

  it("returns null when the campaign is inactive and nothing failed", () => {
    expect(deriveRowAction(makeRow(), false)).toBeNull();
  });

  it("returns null when there is no deliverable", () => {
    expect(deriveRowAction(makeRow({ deliverable: null }), true)).toBeNull();
  });

  it("returns approve when the deliverable is pending", () => {
    expect(
      deriveRowAction(
        makeRow({ deliverable: { id: "del_1", status: "pending" } }),
        true,
      ),
    ).toEqual({
      kind: "approve",
      deliverableId: "del_1",
      autoRelease: false,
    });
  });

  it("flags autoRelease when payout mode is auto and the invoice is paid", () => {
    const row = makeRow({
      deliverable: { id: "del_1", status: "pending" },
      payoutMode: "auto",
      invoicePaid: true,
    });
    expect(deriveRowAction(row, true)).toEqual({
      kind: "approve",
      deliverableId: "del_1",
      autoRelease: true,
    });
  });

  it("flags autoRelease even while the paid invoice's funds are still clearing", () => {
    const row = makeRow({
      deliverable: { id: "del_1", status: "pending" },
      payoutMode: "auto",
      invoicePaid: true,
      fundsAvailableAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    });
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

describe("deriveOptimisticStatus", () => {
  const idle = { approving: false, reverting: false };

  it("returns null when there is no deliverable", () => {
    expect(
      deriveOptimisticStatus(null, { approving: true, reverting: false }),
    ).toBeNull();
  });

  it("passes the server status through when idle", () => {
    expect(deriveOptimisticStatus("pending", idle)).toBe("pending");
    expect(deriveOptimisticStatus("approved", idle)).toBe("approved");
  });

  it("shows approved while an approval is in flight", () => {
    expect(
      deriveOptimisticStatus("pending", { approving: true, reverting: false }),
    ).toBe("approved");
  });

  it("shows pending while an un-approval is in flight", () => {
    expect(
      deriveOptimisticStatus("approved", { approving: false, reverting: true }),
    ).toBe("pending");
  });
});

describe("deriveHeaderStatus", () => {
  it("shows cancelled for a deliverable on a cancelled campaign", () => {
    expect(deriveHeaderStatus("pending", true)).toBe("cancelled");
    expect(deriveHeaderStatus(null, true)).toBe("cancelled");
  });

  it("keeps the deliverable status when the campaign is not cancelled", () => {
    expect(deriveHeaderStatus("pending", false)).toBe("pending");
    expect(deriveHeaderStatus("approved", false)).toBe("approved");
    expect(deriveHeaderStatus(null, false)).toBeUndefined();
  });
});

describe("willAutoRelease on an adjusted invoice", () => {
  it("is false, so approving promises no transfer", () => {
    expect(
      willAutoRelease({
        payoutMode: "auto",
        invoicePaid: true,
        invoiceAdjusted: true,
      }),
    ).toBe(false);
  });
});
