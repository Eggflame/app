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
  transitionCampaignStatusSchema,
  updateCampaignSchema,
} from "@/features/campaigns/schemas";
import { canTransition } from "@/features/campaigns/status";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

// --- admin campaign actions ---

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
      expand: z.array(z.enum(["brand"])).optional(),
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
      brandId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { brandId, ...data } = parsedInput;

    const campaign = await createCampaign(brandId, data);

    return { campaign };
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
    // Enforce: referenceId can only be changed in draft status
    if (parsedInput.data.referenceId !== undefined) {
      const existing = await db.campaign.findUnique({
        where: { id: parsedInput.id },
        select: { status: true },
      });
      if (existing && existing.status !== "draft") {
        throw new ActionError(
          "Reference ID can only be modified while the campaign is in draft status",
        );
      }
    }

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

export const adminTransitionCampaignStatusAction = adminActionClient
  .inputSchema(transitionCampaignStatusSchema)
  .action(async ({ parsedInput }) => {
    const existing = await db.campaign.findUnique({
      where: { id: parsedInput.campaignId },
    });

    if (!existing) {
      throw new ActionError("Campaign not found");
    }

    if (!canTransition(existing.status, parsedInput.newStatus)) {
      throw new ActionError(
        `Cannot transition campaign from "${existing.status}" to "${parsedInput.newStatus}"`,
      );
    }

    return await db.campaign.update({
      where: { id: parsedInput.campaignId },
      data: { status: parsedInput.newStatus },
      include: { brand: true },
    });
  });
