"use server";

import { z } from "zod";
import {
  createCampaign,
  createDeliverable,
  deleteCampaign,
  deleteDeliverable,
  getCampaignById,
  getCampaignsByOrganization,
  getDeliverableById,
  getDeliverablesByOrganization,
  updateCampaign,
  updateDeliverable,
} from "@/features/campaigns/db";
import {
  createCampaignSchema,
  createDeliverableSchema,
  getCampaignsSchema,
  getDeliverablesSchema,
  transitionCampaignStatusSchema,
  updateCampaignSchema,
  updateDeliverableSchema,
} from "@/features/campaigns/schema";
import { canTransition } from "@/features/campaigns/status";
import { maybeCreateCampaignInvoice } from "@/features/invoices/campaign-invoice";
import { db } from "@/lib/prisma";
import {
  ActionError,
  adminActionClient,
  brandActionClient,
  creatorActionClient,
} from "@/lib/server-actions";

// --- campaign actions (brand) ---

export const getCampaignsAction = brandActionClient
  .inputSchema(getCampaignsSchema)
  .action(async ({ parsedInput, ctx }) => {
    const campaigns = await getCampaignsByOrganization(
      ctx.organization.id,
      parsedInput,
    );

    return campaigns;
  });

export const getCampaignAction = brandActionClient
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
    const campaign = await deleteCampaign(parsedInput.id, ctx.organization.id);

    if (!campaign) {
      throw new ActionError("Campaign not found or you don't have permission");
    }

    return campaign;
  });

// --- deliverable actions (creator) ---

export const getDeliverablesAction = creatorActionClient
  .inputSchema(getDeliverablesSchema)
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverables = await getDeliverablesByOrganization(
      creatorId,
      parsedInput,
    );

    return deliverables;
  });

export const getDeliverableAction = creatorActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await getDeliverableById(parsedInput.id, creatorId, {
      expand: parsedInput.expand,
    });

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });

export const createDeliverableAction = creatorActionClient
  .inputSchema(createDeliverableSchema)
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await createDeliverable(creatorId, parsedInput);

    return deliverable;
  });

export const updateDeliverableAction = creatorActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      data: updateDeliverableSchema,
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await updateDeliverable(
      parsedInput.id,
      creatorId,
      parsedInput.data,
    );

    if (!deliverable) {
      throw new ActionError(
        "Deliverable not found or you don't have permission",
      );
    }

    return deliverable;
  });

export const deleteDeliverableAction = creatorActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const creatorId = ctx.organization.id;
    const deliverable = await deleteDeliverable(parsedInput.id, creatorId);

    if (!deliverable) {
      throw new ActionError(
        "Deliverable not found or you don't have permission",
      );
    }

    return deliverable;
  });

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
      brandId: z.string(),
      autoFinalize: z.boolean().optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { brandId, autoFinalize, ...data } = parsedInput;

    const campaign = await createCampaign(brandId, data);

    const result = await maybeCreateCampaignInvoice(campaign.id, {
      autoFinalize,
    });

    return {
      campaign,
      invoice: result.invoice,
      invoiceReason: result.reason,
    };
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
      include: { brand: true, creator: true },
    });
  });

// --- admin deliverable actions ---

export const adminGetDeliverablesAction = adminActionClient
  .inputSchema(
    getDeliverablesSchema.extend({
      creatorId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { creatorId, ...filter } = parsedInput;

    const deliverables = await getDeliverablesByOrganization(creatorId, filter);

    return deliverables;
  });

export const adminGetDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      creatorId: z.string(),
      expand: z.array(z.enum(["campaign", "creator", "channel"])).optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await getDeliverableById(
      parsedInput.id,
      parsedInput.creatorId,
      { expand: parsedInput.expand },
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });

export const adminCreateDeliverableAction = adminActionClient
  .inputSchema(
    createDeliverableSchema.extend({
      creatorId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { creatorId, ...data } = parsedInput;

    const deliverable = await createDeliverable(creatorId, data);

    return deliverable;
  });

export const adminUpdateDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      creatorId: z.string(),
      data: updateDeliverableSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await updateDeliverable(
      parsedInput.id,
      parsedInput.creatorId,
      parsedInput.data,
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });

export const adminDeleteDeliverableAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      creatorId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const deliverable = await deleteDeliverable(
      parsedInput.id,
      parsedInput.creatorId,
    );

    if (!deliverable) {
      throw new ActionError("Deliverable not found");
    }

    return deliverable;
  });
