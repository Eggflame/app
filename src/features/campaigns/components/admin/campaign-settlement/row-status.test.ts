import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { basePayout, makeSettlementRow } from "./fixtures";
import { deliverableStatusPhrase, statusPhrase } from "./row-status";

describe("statusPhrase", () => {
  it("reads ready to release once the invoice is paid, regardless of the funds-available date", () => {
    expect(
      statusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          invoicePaid: true,
          eligible: true,
          fundsAvailableAt: new Date("2999-01-01T00:00:00.000Z"),
        }),
      ),
    ).toEqual({ label: "Ready to release", tone: "ready" });
  });

  it("falls back to awaiting payout when the invoice is paid but the payout is not eligible", () => {
    expect(
      statusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          invoicePaid: true,
          eligible: false,
        }),
      ),
    ).toEqual({ label: "Awaiting payout", tone: "muted" });
  });

  it("reads reversed when the transfer was fully taken back", () => {
    expect(
      statusPhrase(
        makeSettlementRow({
          payout: {
            ...basePayout,
            transferId: "tr_1",
            transferAmount: asCents(5000),
            transferAmountReversed: asCents(5000),
          },
        }),
      ),
    ).toEqual({ label: "Reversed", tone: "failure" });
  });

  it("reads partly reversed when part of the transfer was taken back", () => {
    expect(
      statusPhrase(
        makeSettlementRow({
          payout: {
            ...basePayout,
            transferId: "tr_1",
            transferAmount: asCents(5000),
            transferAmountReversed: asCents(1000),
          },
        }),
      ),
    ).toEqual({ label: "Partly reversed", tone: "muted" });
  });

  it("reads cancelled on a cancelled campaign, even when the payout would be ready", () => {
    expect(
      statusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          invoicePaid: true,
          eligible: true,
          campaignCancelled: true,
        }),
      ),
    ).toEqual({ label: "Cancelled", tone: "muted" });
  });
});

describe("deliverableStatusPhrase", () => {
  it("reads as needing attention while the deliverable is pending", () => {
    expect(
      deliverableStatusPhrase(
        makeSettlementRow({ deliverable: { id: "del_1", status: "pending" } }),
      ),
    ).toEqual({ label: "Awaiting sign-off", tone: "ready" });
  });

  it("ignores payout state once the deliverable is approved", () => {
    expect(
      deliverableStatusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "approved" },
          eligible: true,
        }),
      ),
    ).toEqual({ label: "Approved", tone: "muted" });
  });

  it("reads cancelled on a cancelled campaign, even while the deliverable is pending", () => {
    expect(
      deliverableStatusPhrase(
        makeSettlementRow({
          deliverable: { id: "del_1", status: "pending" },
          campaignCancelled: true,
        }),
      ),
    ).toEqual({ label: "Cancelled", tone: "muted" });
  });
});

describe("statusPhrase on an adjusted invoice", () => {
  it("shows an approved, unreleased payout as Blocked", () => {
    const row = makeSettlementRow({ invoicePaid: true, invoiceAdjusted: true });
    expect(statusPhrase(row)).toMatchObject({ label: "Blocked" });
  });
});
