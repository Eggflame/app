import { db } from "@/lib/prisma";
import { campaignRepository } from "./repository";
import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "./schemas";

export class CampaignError extends Error {
  constructor(
    message: string,
    public code: "NOT_FOUND" | "FORBIDDEN",
  ) {
    super(message);
  }
}

async function resolveOrganization(organizationId: string) {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });

  if (!organization) {
    throw new CampaignError("Organization not found", "NOT_FOUND");
  }

  return organization;
}

export const campaignService = {
  async list(organizationId: string, options: CampaignSchemaOptions) {
    const org = await resolveOrganization(organizationId);
    return campaignRepository.findByOrganization(org.id, org.type, options);
  },

  async getById(
    id: string,
    organizationId: string,
    options?: Pick<CampaignSchemaOptions, "expand">,
  ) {
    const org = await resolveOrganization(organizationId);
    return campaignRepository.findByIdAndOrganization(
      id,
      org.id,
      org.type,
      options,
    );
  },

  async create(organizationId: string, data: CreateCampaignInput) {
    return campaignRepository.create(organizationId, data);
  },

  async update(
    id: string,
    organizationId: string,
    data: UpdateCampaignInput,
  ) {
    const org = await resolveOrganization(organizationId);

    const existing = await campaignRepository.findByIdAndOrganization(
      id,
      org.id,
      org.type,
    );

    if (!existing) {
      return null;
    }

    return campaignRepository.update(id, data);
  },

  async delete(id: string, organizationId: string) {
    const org = await resolveOrganization(organizationId);

    const existing = await campaignRepository.findByIdAndOrganization(
      id,
      org.id,
      org.type,
    );

    if (!existing) {
      return null;
    }

    await campaignRepository.delete(id);
    return existing;
  },
};
