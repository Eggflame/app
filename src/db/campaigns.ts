import { db } from "@/lib/prisma";
import type { CampaignSchemaOptions } from "@/schemas/campaigns";

export const getCampaigns = async () => {
  const campaigns = await db.campaign.findMany();
  return campaigns;
};

export const getCampaignsByOrganization = async (
  organizationId: string,
  options: CampaignSchemaOptions,
) => {
  const organization = await db.organization.findUnique({
    where: {
      id: organizationId,
    },
  });

  if (!organization) {
    throw new Error("Organization not found");
  }

  const campaigns = await db.campaign.findMany({
    where: {
      brandId: organization.type === "brand" ? organizationId : undefined,
      creatorId: organization.type === "creator" ? organizationId : undefined,
    },
    include: {
      brand: options.expand?.includes("brand"),
      creator: options.expand?.includes("creator"),
    },
    take: options.pageSize,
    cursor: options.cursor ? { id: options.cursor } : undefined,
    ...(options.sort &&
      options.order && {
        orderBy: {
          [options.sort]: options.order,
        },
      }),
  });

  return campaigns;
};
