"use server";

import { z } from "zod";
import { ActionError, adminActionClient } from "@/actions/client";
import { campaignService } from "./service";
import {
  createCampaignSchema,
  getCampaignsSchema,
  updateCampaignSchema,
} from "./schemas";

export const adminGetCampaignsAction = adminActionClient
  .inputSchema(
    getCampaignsSchema.extend({
      organizationId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { organizationId, ...filter } = parsedInput;
    return campaignService.list(organizationId, filter);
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
    const campaign = await campaignService.getById(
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
    return campaignService.create(organizationId, data);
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
    const campaign = await campaignService.update(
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
    const campaign = await campaignService.delete(
      parsedInput.id,
      parsedInput.organizationId,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    return campaign;
  });
