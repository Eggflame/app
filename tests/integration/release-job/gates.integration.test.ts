import { describe, expect, it } from "vitest";
import { assertReadOnly } from "@/scripts/read-only";
import { runGates } from "@/scripts/release-gates";
import { prisma } from "../../helpers/db";
import { releasablePayout } from "../payouts/scenario";

const MISSING_CAMPAIGN_ID = "0123456789abcdef01234567";

const problemsByGate = async () =>
  Object.fromEntries(
    (await runGates()).map(({ gate, problems }) => [gate, problems]),
  );

describe("release gates", () => {
  it("pass on a database whose payouts are whole", async () => {
    await releasablePayout();

    expect(await problemsByGate()).toEqual({
      references: 0,
      "duplicate-payouts": 0,
      "duplicate-payout-transfers": 0,
    });
  });

  it("fail the references gate for a payout whose campaign is gone", async () => {
    await releasablePayout();
    await prisma.payout.create({
      data: { campaignId: MISSING_CAMPAIGN_ID, currency: "EUR" },
    });

    expect(await problemsByGate()).toMatchObject({ references: 1 });
  });

  it("refuse a connection that has no database user", async () => {
    await expect(assertReadOnly()).rejects.toThrow(/may do more than read/);
  });
});
