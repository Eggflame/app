import type { CampaignStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../helpers/db";
import {
  type SeedCreatorOptions,
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
} from "../../helpers/seed";

/** A well-formed ObjectId that no seeded row has. */
export const MISSING_ID = "65a0c0ffee0000000000beef";

export const ARCHIVED_AT = new Date("2026-03-01T00:00:00.000Z");

export const LOCKED_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";

export interface CampaignWithDeliverablesOptions {
  count?: number;
  archived?: boolean;
  creator?: SeedCreatorOptions;
}

/** A campaign in the given status with `count` deliverables of one creator. */
export async function campaignWithDeliverables(
  status: CampaignStatus,
  options: CampaignWithDeliverablesOptions = {},
) {
  const brand = await seedBrand();
  const creator = await seedCreator(options.creator);
  const campaign = await seedCampaign(
    brand.brandId,
    Array.from({ length: options.count ?? 2 }, () => ({
      creatorId: creator.creatorId,
    })),
  );
  await setCampaignStatus(campaign.campaignId, status);
  if (options.archived) {
    await prisma.campaign.update({
      where: { id: campaign.campaignId },
      data: { archivedAt: ARCHIVED_AT },
    });
  }
  const deliverableIds = await Promise.all(
    campaign.lineItemIds.map(async (lineItemId) => {
      const row = await prisma.deliverable.findUniqueOrThrow({
        where: { lineItemId },
        select: { id: true },
      });
      return row.id;
    }),
  );
  return { brand, creator, campaign, deliverableIds };
}

/** Every deliverable, in id order, for before-and-after comparisons. */
export async function allDeliverables() {
  return await prisma.deliverable.findMany({ orderBy: { id: "asc" } });
}

/** Every tracked link with its daily clicks, in id order. */
export async function allTrackedLinks() {
  return await prisma.trackedLink.findMany({
    orderBy: { id: "asc" },
    include: { dailyClicks: { orderBy: { day: "asc" } } },
  });
}

export async function deliverableRow(id: string) {
  return await prisma.deliverable.findUniqueOrThrow({ where: { id } });
}

/** Seeds a link with counters and two days of clicks on the deliverable. */
export async function seedTrackedLink(
  deliverableId: string,
  slug: string,
  destinationUrl = "https://brand.test/launch",
) {
  return await prisma.trackedLink.create({
    data: {
      deliverableId,
      slug,
      destinationUrl,
      clickCount: 12,
      filteredClickCount: 9,
      dailyClicks: {
        create: [
          {
            day: new Date("2026-02-01T00:00:00.000Z"),
            clickCount: 5,
            filteredClickCount: 4,
          },
          {
            day: new Date("2026-02-02T00:00:00.000Z"),
            clickCount: 7,
            filteredClickCount: 5,
          },
        ],
      },
    },
  });
}
