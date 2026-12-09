import { describe, expect, it } from "vitest";
import {
  type PayoutRow,
  summarizeWork,
  toWorkRows,
  type WorkRow,
} from "@/features/creator-app/work";
import { asCents } from "@/lib/money";

const now = new Date("2026-09-22T12:00:00Z");

function workRow(
  status: WorkRow["status"],
  amount: number,
  currency = "EUR",
): WorkRow {
  return {
    id: `li_${amount}`,
    campaignName: "Launch",
    brandName: "Acme",
    deliverable: "Video",
    deadline: null,
    isOverdue: false,
    amount: { amount: asCents(amount), currency },
    status,
  };
}

function payoutRow(paidAt: Date, amount: number, currency = "EUR"): PayoutRow {
  return {
    id: `po_${amount}`,
    paidAt,
    campaignName: "Launch",
    brandName: "Acme",
    amount: { amount: asCents(amount), currency },
    invoicePdf: null,
  };
}

describe("summarizeWork", () => {
  it("counts unpaid work as in progress, totalled per currency", () => {
    const summary = summarizeWork(
      [
        workRow({ kind: "pending" }, 50_000),
        workRow({ kind: "processing" }, 75_000),
        workRow({ kind: "processing" }, 10_000, "usd"),
        workRow({ kind: "paid", paidAt: now, invoicePdf: null }, 99_000),
      ],
      [],
      now,
    );

    expect(summary.inProgress).toEqual({
      count: 3,
      totals: [
        { amount: 125_000, currency: "EUR" },
        { amount: 10_000, currency: "USD" },
      ],
    });
  });

  it("counts only payouts released this year as paid out", () => {
    const summary = summarizeWork(
      [],
      [
        payoutRow(new Date("2026-08-14T00:00:00Z"), 120_000),
        payoutRow(new Date("2025-12-30T00:00:00Z"), 80_000),
      ],
      now,
    );

    expect(summary.paidOut).toEqual({
      count: 1,
      totals: [{ amount: 120_000, currency: "EUR" }],
    });
  });
});

describe("toWorkRows", () => {
  it("maps deliverable deadline and marks unpublished items past deadline as overdue", () => {
    const rows = toWorkRows(
      [
        {
          id: "li_overdue",
          description: "Video",
          amount: 50_000,
          campaign: {
            id: "cmp_1",
            name: "Launch",
            status: "active",
            currency: "EUR",
            brand: { organization: { name: "Acme" } },
          },
          deliverable: {
            description: "Video brief",
            status: "pending",
            deadline: new Date("2026-09-21T00:00:00.000Z"),
            publishedUrl: null,
          },
          payouts: [],
        },
        {
          id: "li_published",
          description: "Post",
          amount: 30_000,
          campaign: {
            id: "cmp_1",
            name: "Launch",
            status: "active",
            currency: "EUR",
            brand: { organization: { name: "Acme" } },
          },
          deliverable: {
            description: "Post brief",
            status: "approved",
            deadline: new Date("2026-09-20T00:00:00.000Z"),
            publishedUrl: "https://linkedin.com/posts/1",
          },
          payouts: [],
        },
      ],
      now,
    );

    expect(rows[0]).toMatchObject({
      id: "li_overdue",
      deadline: new Date("2026-09-21T00:00:00.000Z"),
      isOverdue: true,
    });
    expect(rows[1]).toMatchObject({
      id: "li_published",
      deadline: new Date("2026-09-20T00:00:00.000Z"),
      isOverdue: false,
    });
  });
});
