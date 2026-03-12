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
import { ActionError, authActionClient } from "@/lib/server-actions";

export const getCampaignsAction = authActionClient
  .inputSchema(getCampaignsSchema)
  .action(async ({ parsedInput, ctx }) => {
    const campaigns = await getCampaignsByOrganization(
      ctx.organization.id,
      parsedInput,
    );

    return campaigns;
  });

export const getCampaignAction = authActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      expand: z.array(z.enum(["brand", "creator", "deliverables"])).optional(),
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const campaign = await getCampaignById(
      parsedInput.id,
      ctx.organization.id,
      { expand: parsedInput.expand },
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    return campaign;
  });

export const createCampaignAction = authActionClient
  .inputSchema(createCampaignSchema)
  .action(async ({ parsedInput, ctx }) => {
    const campaign = await createCampaign(
      ctx.organization.id,
      parsedInput,
    );

    return campaign;
  });

export const updateCampaignAction = authActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      data: updateCampaignSchema,
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const campaign = await updateCampaign(
      parsedInput.id,
      ctx.organization.id,
      parsedInput.data,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found or you don't have permission");
    }

    return campaign;
  });

export const deleteCampaignAction = authActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const campaign = await deleteCampaign(
      parsedInput.id,
      ctx.organization.id,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found or you don't have permission");
    }

    return campaign;
  });
