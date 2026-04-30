"use server";

import { addDays } from "date-fns";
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
} from "@/features/campaigns/schema";
import {
  type CampaignStatus,
  canTransition,
} from "@/features/campaigns/status";
import { maybeCreateCampaignInvoice } from "@/features/invoices/campaign-invoice";
import { releaseAutoPayoutsForCampaign } from "@/features/payouts/release-payout";
import { logger } from "@/lib/logger";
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
    const shouldActivate = data.status === "active";

    // Always create as draft first, then activate if requested
    const campaign = await createCampaign(brandId, {
      ...data,
      status: "draft",
    });

    if (shouldActivate) {
      const brand = await db.brand.findUnique({
        where: { id: brandId },
        select: { paymentTerms: true, autoFinalizeInvoices: true },
      });
      const paymentTerms = brand?.paymentTerms ?? 30;
      const dueDate = addDays(new Date(), paymentTerms);

      const { invoice, reason } = await maybeCreateCampaignInvoice(
        campaign.id,
        { autoFinalize: brand?.autoFinalizeInvoices ?? false, dueDate },
      );

      if (!invoice) {
        // Clean up the draft campaign since activation failed
        await db.campaign.delete({ where: { id: campaign.id } });
        throw new ActionError(reason ?? "Failed to activate campaign");
      }

      // Atomic update: only activate if still in draft (prevents concurrent duplication)
      const result = await db.campaign.updateMany({
        where: { id: campaign.id, status: "draft" },
        data: { status: "active" },
      });

      if (result.count === 0) {
        throw new ActionError(
          "Campaign was already activated by another request.",
        );
      }

      const activated = await db.campaign.findUnique({
        where: { id: campaign.id },
        include: {
          brand: { include: { organization: true } },
          lineItems: true,
        },
      });

      return { campaign: activated };
    }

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
    const existing = await getCampaignById(
      parsedInput.id,
      parsedInput.organizationId,
    );

    if (!existing) {
      throw new ActionError("Campaign not found");
    }

    if (existing.status !== "draft") {
      throw new ActionError(
        "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.",
      );
    }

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
      include: { brand: true },
    });

    if (!existing) {
      throw new ActionError("Campaign not found");
    }

    if (
      !canTransition(
        existing.status as CampaignStatus,
        parsedInput.newStatus as CampaignStatus,
      )
    ) {
      throw new ActionError(
        `Cannot transition campaign from "${existing.status}" to "${parsedInput.newStatus}"`,
      );
    }

    // Activation flow: create invoice + payout records before transitioning
    if (parsedInput.newStatus === "active") {
      const paymentTerms = existing.brand.paymentTerms ?? 30;
      const dueDate = addDays(new Date(), paymentTerms);

      const { invoice, reason } = await maybeCreateCampaignInvoice(
        parsedInput.campaignId,
        { autoFinalize: existing.brand.autoFinalizeInvoices, dueDate },
      );

      if (!invoice) {
        throw new ActionError(reason ?? "Failed to create campaign invoice");
      }
    }

    // Atomic update: include current status in where clause to prevent
    // concurrent requests from both succeeding
    const updated = await db.campaign.updateMany({
      where: { id: parsedInput.campaignId, status: existing.status },
      data: { status: parsedInput.newStatus },
    });

    if (updated.count === 0) {
      throw new ActionError(
        "Campaign status was changed by another request. Please refresh and try again.",
      );
    }

    // Auto-mode payout sweep: when a campaign transitions to `completed`,
    // any pending payouts whose creator is on `payoutMode: "auto"` and
    // whose brand-side invoice is already paid should fire through the
    // shared release core. Without this, an `invoice.paid` event that
    // arrived before the campaign was completed would leave the auto
    // payout deferred forever (#100).
    if (parsedInput.newStatus === "completed") {
      const paidInvoice = await db.invoice.findFirst({
        where: {
          campaignId: parsedInput.campaignId,
          stripeInvoiceStatus: "paid",
        },
        select: { id: true },
      });
      if (paidInvoice) {
        try {
          await releaseAutoPayoutsForCampaign(parsedInput.campaignId);
        } catch (error) {
          logger.error(
            { error, campaignId: parsedInput.campaignId },
            "Auto-release sweep on campaign completion threw; admin can release manually",
          );
        }
      }
    }

    return await db.campaign.findUnique({
      where: { id: parsedInput.campaignId },
      include: { brand: true },
    });
  });
