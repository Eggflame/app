import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  deriveOwedByCreator,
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
