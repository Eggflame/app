import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type BrandPostRow,
  type BrandPostSort,
  sortBrandPosts,
} from "@/features/brand-app/campaign/view-model";
import type { CampaignRow } from "@/features/campaigns/components/admin/columns";
import { columns as campaignColumns } from "@/features/campaigns/components/admin/columns";
import { columns as invoiceColumns } from "@/features/invoices/components/admin/columns";
import {
  type AdminPayoutRow,
  columns as payoutColumns,
} from "@/features/payouts/components/admin/columns";
import { expectComparatorLaws } from "@/test/comparator-laws";

type SortFn<T> = (a: { original: T }, b: { original: T }, id: string) => number;

function sortFnOf<T>(
  columns: readonly { id?: string; sortFn?: unknown }[],
  id: string,
): (a: T, b: T) => number {
  const column = columns.find((candidate) => candidate.id === id);
  if (typeof column?.sortFn !== "function") {
    throw new Error(`Column ${id} has no sort function`);
  }
  const sortFn = column.sortFn as SortFn<T>;
  return (a, b) => sortFn({ original: a }, { original: b }, id);
}

const campaignStatus = fc.constantFrom(
  "draft",
  "active",
  "completed",
  "cancelled",
);
const waitingOn = fc.oneof(
  fc.record({
    kind: fc.constantFrom("release" as const, "review" as const),
    count: fc.integer({ min: 1, max: 20 }),
  }),
  fc.constant({ kind: "invoice" as const }),
  fc.constant({ kind: "fix-invoice" as const }),
  fc.constant({ kind: "fix-self-billing" as const }),
);
const activity = fc.option(
  fc.date({
    min: new Date("2020-01-01"),
    max: new Date("2030-01-01"),
    noInvalidDate: true,
  }),
  { nil: null },
);

const campaignRow = fc.record({
  status: campaignStatus,
  archived: fc.boolean(),
  waitingOn,
  lastActivity: activity,
});

const invoiceRow = fc.record({
  status: fc.oneof(
    fc.constantFrom("draft", "open", "uncollectible", "paid", "void"),
    fc.string({ maxLength: 8 }),
  ),
});

const payoutRow = fc.record({
  campaign: fc.record({
    status: campaignStatus,
    archivedAt: fc.option(fc.constant(new Date("2026-01-01")), { nil: null }),
  }),
  payout: fc.record({
    stripeTransferId: fc.option(fc.constant("tr_1"), { nil: null }),
  }),
  invoice: fc.option(
    fc.record({ statusKey: fc.constantFrom("paid", "open", "void", "draft") }),
    { nil: null },
  ),
  deliverable: fc.option(
    fc.record({
      status: fc.constantFrom("approved", "pending", "submitted", "rejected"),
    }),
    { nil: null },
  ),
});

describe("table sort comparators", () => {
  it("order campaigns by status with a total preorder", () => {
    expectComparatorLaws(
      sortFnOf<CampaignRow>(campaignColumns, "status"),
      campaignRow.map((row) => row as never),
    );
  });

  it("order campaigns by what they wait on with a total preorder", () => {
    expectComparatorLaws(
      sortFnOf<CampaignRow>(campaignColumns, "waitingOn"),
      campaignRow.map((row) => row as never),
    );
  });

  it("order invoices by status with a total preorder, unknown statuses last", () => {
    const compare = sortFnOf<{ status: string }>(invoiceColumns, "status");

    expectComparatorLaws(compare, invoiceRow);
    fc.assert(
      fc.property(invoiceRow, (row) => {
        if (
          ["draft", "open", "uncollectible", "paid", "void"].includes(
            row.status,
          )
        ) {
          return;
        }
        expect(compare(row, { status: "void" })).toBeGreaterThan(0);
      }),
    );
  });

  it("order payouts by status with a total preorder", () => {
    expectComparatorLaws(
      sortFnOf<AdminPayoutRow>(payoutColumns, "payoutStatus"),
      payoutRow.map((row) => row as never),
    );
  });
});

describe("invoice status comparator with built-in names", () => {
  it("a status named like an Object.prototype member sorts like any unknown status", () => {
    const compare = sortFnOf<{ status: string }>(invoiceColumns, "status");
    expect(
      Number.isNaN(compare({ status: "toString" }, { status: "draft" })),
    ).toBe(false);
  });
});

describe("brand post sorting", () => {
  const post = fc.record({
    creatorName: fc.stringMatching(/^[a-z]{1,3}$/),
    publishedAtIso: fc.option(
      fc
        .date({
          min: new Date("2024-01-01"),
          max: new Date("2026-01-01"),
          noInvalidDate: true,
        })
        .map((date) => date.toISOString()),
      { nil: null },
    ),
    clicks: fc.option(fc.integer({ min: 0, max: 5 }), { nil: null }),
  });
  const posts = fc.array(post, { maxLength: 12 });
  const sort: fc.Arbitrary<BrandPostSort> = fc.record({
    column: fc.constantFrom("creator", "publishedAt", "clicks"),
    direction: fc.constantFrom("asc", "desc"),
  });

  type Post = Pick<BrandPostRow, "creatorName" | "publishedAtIso" | "clicks">;
  const keyOf = (column: BrandPostSort["column"], row: Post) =>
    JSON.stringify([
      column === "creator"
        ? row.creatorName
        : column === "clicks"
          ? row.clicks
          : row.publishedAtIso,
      row.publishedAtIso,
    ]);

  it("gives the same order for any input order", () => {
    fc.assert(
      fc.property(posts, sort, fc.integer(), (rows, order, seed) => {
        const shuffled = [...rows].sort(
          (a, b) =>
            ((a.creatorName.charCodeAt(0) * 31 + seed) % 7) -
            ((b.creatorName.charCodeAt(0) * 31 + seed) % 7),
        );
        const left = sortBrandPosts(rows, order).map((row) =>
          keyOf(order.column, row),
        );
        const right = sortBrandPosts(shuffled, order).map((row) =>
          keyOf(order.column, row),
        );

        expect(right).toEqual(left);
      }),
      { numRuns: 200 },
    );
  });

  it("keeps every post and is idempotent", () => {
    fc.assert(
      fc.property(posts, sort, (rows, order) => {
        const sorted = sortBrandPosts(rows, order);

        expect(sorted).toHaveLength(rows.length);
        expect(sortBrandPosts(sorted, order)).toEqual(sorted);
      }),
      { numRuns: 200 },
    );
  });

  it("puts missing publish dates and missing clicks last in both directions", () => {
    fc.assert(
      fc.property(posts, sort, (rows, order) => {
        const sorted = sortBrandPosts(rows, order);
        const missing = (row: Post) =>
          order.column === "clicks"
            ? row.clicks === null
            : order.column === "publishedAt"
              ? row.publishedAtIso === null
              : false;
        const firstMissing = sorted.findIndex(missing);

        if (firstMissing !== -1) {
          expect(sorted.slice(firstMissing).every(missing)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});
