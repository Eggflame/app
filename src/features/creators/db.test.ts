import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  deriveCreatorLastActivity,
  deriveOwedByCreator,
  getCreatorsForAdminTable,
  getOwedPayoutsForCreator,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.creator.findMany, []);
  resolve(db.payout.findMany, []);
});

describe("verifiedCreatorsOnly", () => {
  it("keeps only creators whose stripeVerified flag is true", () => {
    const input = [
      { id: "a", stripeVerified: true },
      { id: "b", stripeVerified: false },
      { id: "c", stripeVerified: true },
    ];
    expect(verifiedCreatorsOnly(input).map((c) => c.id)).toEqual(["a", "c"]);
  });

  it("preserves additional fields on the input shape", () => {
    const [out] = verifiedCreatorsOnly([
      { id: "a", stripeVerified: true, name: "Ada", extras: { followers: 1 } },
    ]);
    expect(out.name).toBe("Ada");
    expect(out.extras.followers).toBe(1);
  });

  it("returns an empty array when nothing matches", () => {
    expect(verifiedCreatorsOnly([{ id: "x", stripeVerified: false }])).toEqual(
      [],
    );
  });
});

describe("deriveOwedByCreator", () => {
  it("sums payouts per creator", () => {
    const owed = deriveOwedByCreator([
      { currency: "EUR", lineItem: { amount: 5000, creatorId: "cr_1" } },
      { currency: "EUR", lineItem: { amount: 2500, creatorId: "cr_1" } },
      { currency: "USD", lineItem: { amount: 1000, creatorId: "cr_2" } },
    ]);

    expect(owed.get("cr_1")).toEqual({ totalCents: 7500, currency: "EUR" });
    expect(owed.get("cr_2")).toEqual({ totalCents: 1000, currency: "USD" });
  });

  it("keeps only the largest currency bucket for a creator paid in multiple currencies", () => {
    const owed = deriveOwedByCreator([
      { currency: "EUR", lineItem: { amount: 1000, creatorId: "cr_1" } },
      { currency: "USD", lineItem: { amount: 9000, creatorId: "cr_1" } },
    ]);

    expect(owed.get("cr_1")).toEqual({ totalCents: 9000, currency: "USD" });
  });

  it("skips payouts without a linked line item", () => {
    const owed = deriveOwedByCreator([{ currency: "EUR", lineItem: null }]);

    expect(owed.size).toBe(0);
  });

  it("returns an empty map for no payouts", () => {
    expect(deriveOwedByCreator([]).size).toBe(0);
  });
});

describe("deriveCreatorLastActivity", () => {
  it("returns the latest timestamp across line items, deliverables, and payouts", () => {
    const result = deriveCreatorLastActivity([
      {
        createdAt: new Date("2026-01-01"),
        campaign: { status: "active" },
        deliverable: {
          approvedAt: new Date("2026-02-01"),
          publishedAt: new Date("2026-03-01"),
        },
        payouts: [{ createdAt: new Date("2026-04-01") }],
      },
    ]);

    expect(result).toEqual(new Date("2026-04-01"));
  });

  it("handles line items with no deliverable or payouts", () => {
    const result = deriveCreatorLastActivity([
      {
        createdAt: new Date("2026-01-01"),
        campaign: { status: "draft" },
        deliverable: null,
        payouts: [],
      },
    ]);

    expect(result).toEqual(new Date("2026-01-01"));
  });

  it("returns null when there are no line items", () => {
    expect(deriveCreatorLastActivity([])).toBeNull();
  });
});

describe("getCreatorsForAdminTable", () => {
  it("selects verification, region, channels, and line item activity", async () => {
    await getCreatorsForAdminTable();

    expect(vi.mocked(db.creator.findMany).mock.calls[0][0]).toMatchObject({
      select: {
        stripeVerified: true,
        currency: true,
        taxCountry: true,
        payoutMode: true,
        channels: { select: { platform: true } },
        campaignLineItems: {
          select: {
            createdAt: true,
            campaignId: true,
            campaign: { select: { status: true } },
            deliverable: { select: { approvedAt: true, publishedAt: true } },
            payouts: { select: { createdAt: true } },
          },
        },
      },
    });
  });

  it("returns the rows untouched", async () => {
    const rows = [{ id: "cr_1", currency: "EUR", campaignLineItems: [] }];
    resolve(db.creator.findMany, rows);

    expect(await getCreatorsForAdminTable()).toBe(rows);
  });
});

describe("getOwedPayoutsForCreator", () => {
  it("scopes the pending-release payout query to one creator", async () => {
    await getOwedPayoutsForCreator("cr_1");

    expect(vi.mocked(db.payout.findMany).mock.calls[0][0]).toMatchObject({
      where: {
        stripeTransferId: null,
        lineItem: { creatorId: "cr_1" },
        campaign: { invoices: { some: { stripeInvoiceStatus: "paid" } } },
      },
      select: {
        currency: true,
        lineItem: { select: { amount: true, creatorId: true } },
      },
    });
  });
});
