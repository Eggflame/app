import { describe, expect, it } from "vitest";
import { getReleasedPayouts } from "@/features/creator-app/db";
import { prisma } from "../../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
} from "../../helpers/seed";

async function payout(
  campaignId: string,
  lineItemId: string | null,
  released: { transferId: string; createdAt: string } | null,
) {
  const row = await prisma.payout.create({
    data: {
      campaignId,
      ...(lineItemId ? { lineItemId } : {}),
      ...(released
        ? {
            stripeTransferId: released.transferId,
            createdAt: new Date(released.createdAt),
          }
        : {}),
    },
  });
  return row.id;
}

const transfer = () => `tr_test_${Math.random().toString(36).slice(2)}`;

describe("getReleasedPayouts", () => {
  it("lists the creator's released payouts, newest first, and no one else's", async () => {
    const brand = await seedBrand();
    const creator = await seedCreator();
    const other = await seedCreator();
    const first = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
      { creatorId: other.creatorId },
    ]);
    const second = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
      { creatorId: creator.creatorId },
    ]);
    await setCampaignStatus(first.campaignId, "active");
    await setCampaignStatus(second.campaignId, "completed");

    const older = await payout(first.campaignId, first.lineItemIds[0], {
      transferId: transfer(),
      createdAt: "2026-10-01T00:00:00.000Z",
    });
    const newer = await payout(second.campaignId, second.lineItemIds[0], {
      transferId: transfer(),
      createdAt: "2026-11-01T00:00:00.000Z",
    });
    await payout(second.campaignId, second.lineItemIds[1], null);
    await payout(first.campaignId, first.lineItemIds[1], {
      transferId: transfer(),
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    await payout(first.campaignId, null, {
      transferId: transfer(),
      createdAt: "2026-12-02T00:00:00.000Z",
    });

    const rows = await getReleasedPayouts(creator.creatorId);

    expect(rows.map((row) => row.id)).toEqual([newer, older]);
    expect(rows[0].campaign.id).toBe(second.campaignId);
  });

  it("lists nothing for a creator with no line items", async () => {
    const creator = await seedCreator();

    expect(await getReleasedPayouts(creator.creatorId)).toEqual([]);
  });
});
