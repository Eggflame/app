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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const campaigns = await getCampaignsByOrganization(
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const campaign = await getCampaignById(
      parsedInput.id,
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const campaign = await createCampaign(
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const campaign = await updateCampaign(
      parsedInput.id,
      session.activeOrganizationId,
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
    const { session } = ctx;

    if (!session.activeOrganizationId) {
      throw new ActionError("No active organization found");
    }

    const campaign = await deleteCampaign(
      parsedInput.id,
      session.activeOrganizationId,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found or you don't have permission");
    }

    return campaign;
  });
