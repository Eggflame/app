import { describe, expect, it } from "vitest";
import { statusLabel } from "@/components/shared/status-registry";
import {
  type AdminPayoutRow,
  columns,
  rowReleasableGate,
} from "@/features/payouts/components/admin/columns";
import { asCents } from "@/lib/money";
import { selectCellLabel } from "@/test/helpers";

function makeRow(
  campaign: Partial<AdminPayoutRow["campaign"]>,
): AdminPayoutRow {
  return {
    id: "po_1",
    brand: { id: "br_1", name: "Northwind", slug: "northwind" },
    creator: { id: "cr_1", name: "Creator One", slug: "creator-one" },
    campaign: {
      id: "cmp_1",
      name: "Launch",
      status: "active",
      archivedAt: null,
      currency: "EUR",
      totalCents: asCents(10000),
      ...campaign,
    },
    lineItemAmountCents: asCents(10000),
    deliverable: { status: "approved" },
    feeShareCents: asCents(0),
    amountCents: asCents(10000),
    creatorAmountCents: asCents(10000),
    currency: "EUR",
    creatorCurrencyAmount: null,
    invoice: {
      statusKey: "paid",
      amountDueCents: asCents(10000),
      amountPaidCents: asCents(10000),
      paidAt: new Date("2026-01-01T00:00:00.000Z"),
      fundsAvailableAt: null,
      amountRefunded: null,
      amountCredited: null,
    },
    payout: {
      stripeTransferId: null,
      transferCreatedAt: null,
      transferAmount: null,
      transferAmountReversed: null,
    },
    selfBilledInvoice: null,
  };
}

describe("rowReleasableGate", () => {
  it.each([
    ["active", {}, { eligible: true }],
    [
      "archived",
      { archivedAt: new Date("2026-02-01T00:00:00.000Z") },
      {
        eligible: false,
        reason: "This campaign is archived. Unarchive it to release payouts.",
      },
    ],
    [
      "cancelled",
      { status: "cancelled" },
      {
        eligible: false,
        reason: "This campaign is cancelled. Payouts can't be released.",
      },
    ],
  ])("gates a ready payout on a %s campaign", (_label, campaign, expected) => {
    expect(rowReleasableGate(makeRow(campaign))).toEqual(expected);
  });

  it("gates a ready payout whose brand invoice was refunded", () => {
    const row = makeRow({});
    row.invoice = {
      ...(row.invoice as NonNullable<AdminPayoutRow["invoice"]>),
      amountRefunded: asCents(5_000),
    };

    expect(rowReleasableGate(row)).toEqual({
      eligible: false,
      reason:
        "The brand invoice was refunded or credited. Review the campaign before releasing payouts.",
    });
  });
});

describe("select column", () => {
  it("names each row checkbox after its creator and campaign", () => {
    expect(selectCellLabel(columns[0], makeRow({}))).toBe(
      "Select payout to Creator One for Launch",
    );
  });
});

describe("status column", () => {
  it('the payouts list shows a blocked payout as "Blocked", not "Ready to release"', () => {
    const column = columns.find((c) => c.id === "payoutStatus") as unknown as {
      accessorFn: (row: AdminPayoutRow) => "pending";
    };
    const row = makeRow({});
    row.invoice = {
      ...(row.invoice as NonNullable<AdminPayoutRow["invoice"]>),
      amountCredited: asCents(1_000),
    };

    expect(statusLabel("payout", column.accessorFn(row))).toBe("Blocked");
  });
});
