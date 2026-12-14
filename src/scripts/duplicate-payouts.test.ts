import { describe, expect, it, vi } from "vitest";
import {
  DUPLICATE_PAYOUTS_PIPELINE,
  toDuplicatePayoutReports,
} from "@/scripts/duplicate-payouts";

vi.mock("@/lib/prisma");

describe("DUPLICATE_PAYOUTS_PIPELINE", () => {
  it("groups before any sort, so the whole collection is never sorted", () => {
    const stages = DUPLICATE_PAYOUTS_PIPELINE.map(
      (stage) => Object.keys(stage)[0],
    );
    expect(stages).not.toContain("$sort");
    expect(stages[0]).toBe("$match");
    expect(stages[1]).toBe("$group");
  });
});

describe("toDuplicatePayoutReports", () => {
  it("lists each line item's payouts oldest first with transfer and self-billing state", () => {
    expect(
      toDuplicatePayoutReports([
        {
          _id: { $oid: "li_1" },
          campaignId: { $oid: "cmp_1" },
          payouts: [
            {
              id: { $oid: "po_2" },
              createdAt: { $date: "2026-05-02T00:00:00.000Z" },
              stripeTransferId: "tr_1",
              selfBillingStatus: "issued",
            },
            {
              id: { $oid: "po_1" },
              createdAt: { $date: "2026-05-01T00:00:00.000Z" },
              selfBillingStatus: "pending",
            },
          ],
        },
      ]),
    ).toEqual([
      {
        lineItemId: "li_1",
        campaignId: "cmp_1",
        payouts: [
          {
            id: "po_1",
            createdAt: "2026-05-01T00:00:00.000Z",
            hasTransfer: false,
            stripeTransferId: null,
            selfBillingStatus: "pending",
          },
          {
            id: "po_2",
            createdAt: "2026-05-02T00:00:00.000Z",
            hasTransfer: true,
            stripeTransferId: "tr_1",
            selfBillingStatus: "issued",
          },
        ],
      },
    ]);
  });
});
