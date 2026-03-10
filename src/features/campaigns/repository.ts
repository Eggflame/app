import { db } from "@/lib/prisma";
import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "./schemas";

export const campaignRepository = {
  findAll() {
    return db.campaign.findMany();
  },

  findByOrganization(
    organizationId: string,
    organizationType: string,
    options: CampaignSchemaOptions,
  ) {
    return db.campaign.findMany({
      where: {
        brandId:
          organizationType === "brand" ? organizationId : undefined,
        creatorId:
          organizationType === "creator" ? organizationId : undefined,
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
  },

  findByIdAndOrganization(
    id: string,
    organizationId: string,
    organizationType: string,
    options?: Pick<CampaignSchemaOptions, "expand">,
  ) {
    return db.campaign.findFirst({
      where: {
        id,
        ...(organizationType === "brand"
          ? { brandId: organizationId }
          : { creatorId: organizationId }),
      },
      include: {
        brand: options?.expand?.includes("brand") ?? false,
        creator: options?.expand?.includes("creator") ?? false,
      },
    });
  },

  create(organizationId: string, data: CreateCampaignInput) {
    return db.campaign.create({
      data: {
        name: data.name,
        brief: data.brief,
        budget: data.budget,
        startDate: data.startDate,
        endDate: data.endDate,
        status: data.status ?? "draft",
        brandId: organizationId,
        creatorId: data.creatorId,
      },
      include: {
        brand: true,
        creator: true,
      },
    });
  },

  update(id: string, data: UpdateCampaignInput) {
    return db.campaign.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.brief !== undefined && { brief: data.brief }),
        ...(data.budget !== undefined && { budget: data.budget }),
        ...(data.startDate !== undefined && { startDate: data.startDate }),
        ...(data.endDate !== undefined && { endDate: data.endDate }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.creatorId !== undefined && { creatorId: data.creatorId }),
      },
      include: {
        brand: true,
        creator: true,
      },
    });
  },

  delete(id: string) {
    return db.campaign.delete({
      where: { id },
    });
  },
};
