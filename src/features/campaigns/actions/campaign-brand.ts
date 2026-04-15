"use server";

import { z } from "zod";
import {
  createCampaign,
  deleteCampaign,
  getCampaignById,
  getCampaignsByOrganization,
  updateCampaign,
} from "@/features/campaigns/db";
import {
  createCampaignSchema,
  getCampaignsSchema,
  updateCampaignSchema,
} from "@/features/campaigns/schemas";
import { ActionError, brandActionClient } from "@/lib/safe-action";

// --- campaign actions (brand) ---

export const getCampaignsAction = brandActionClient
  .inputSchema(getCampaignsSchema)
  .action(async ({ parsedInput, ctx }) => {
    const campaigns = await getCampaignsByOrganization(ctx.organization.id, {
      ...parsedInput,
      organizationType: "brand",
    });

    return campaigns;
  });

export const getCampaignAction = brandActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      expand: z.array(z.enum(["brand"])).optional(),
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const campaign = await getCampaignById(
      parsedInput.id,
      ctx.organization.id,
      { expand: parsedInput.expand, organizationType: "brand" },
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    return campaign;
  });

export const createCampaignAction = brandActionClient
  .inputSchema(createCampaignSchema)
  .action(async ({ parsedInput, ctx }) => {
    const brandId = ctx.organization.id;
    const campaign = await createCampaign(brandId, parsedInput);

    return campaign;
  });

export const updateCampaignAction = brandActionClient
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

export const deleteCampaignAction = brandActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const existing = await getCampaignById(parsedInput.id, ctx.organization.id);

    if (!existing) {
      throw new ActionError("Campaign not found or you don't have permission");
    }

    if (existing.status !== "draft") {
      throw new ActionError(
        "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.",
      );
    }

    const campaign = await deleteCampaign(parsedInput.id, ctx.organization.id);

    if (!campaign) {
      throw new ActionError("Campaign not found or you don't have permission");
    }

    return campaign;
  });
