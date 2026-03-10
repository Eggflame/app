"use server";

import { z } from "zod";
import {
  createCampaign,
  deleteCampaign,
  updateCampaign,
} from "@/features/campaigns/db";
import {
  getCampaignById,
  getCampaignsByOrganization,
} from "@/features/campaigns/db";
import {
  createCampaignSchema,
  getCampaignsSchema,
  updateCampaignSchema,
} from "@/features/campaigns/schemas/campaigns";
import { ActionError, adminActionClient } from "@/lib/server-actions";

export const adminGetCampaignsAction = adminActionClient
  .inputSchema(
    getCampaignsSchema.extend({
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...filter } = parsedInput;

    const campaigns = await getCampaignsByOrganization(organizationId, filter);

    return campaigns;
  });

export const adminGetCampaignAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      expand: z.array(z.enum(["brand", "creator", "deliverables"])).optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const campaign = await getCampaignById(
      parsedInput.id,
      parsedInput.organizationId,
      { expand: parsedInput.expand },
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    return campaign;
  });

export const adminCreateCampaignAction = adminActionClient
  .inputSchema(
    createCampaignSchema.extend({
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...data } = parsedInput;

    const campaign = await createCampaign(organizationId, data);

    return campaign;
  });

export const adminUpdateCampaignAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      data: updateCampaignSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const campaign = await updateCampaign(
      parsedInput.id,
      parsedInput.organizationId,
      parsedInput.data,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    return campaign;
  });

export const adminDeleteCampaignAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const campaign = await deleteCampaign(
      parsedInput.id,
      parsedInput.organizationId,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    return campaign;
  });
