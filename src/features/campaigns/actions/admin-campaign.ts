"use server";

import { addDays } from "date-fns";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { getBrandPaymentSettings } from "@/features/brands/db";
import { activateCampaign } from "@/features/campaigns/activate";
import { cancelCampaign } from "@/features/campaigns/cancel";
import {
  createCampaign,
  deleteCampaign,
  deleteCampaignById,
  getAdminCampaignById,
  getCampaignStatus,
  getCampaignWithBrand,
  updateCampaign,
} from "@/features/campaigns/db";
import {
  createCampaignSchema,
  transitionCampaignStatusSchema,
  updateCampaignSchema,
} from "@/features/campaigns/schema";
import {
  type CampaignStatus,
  canTransition,
} from "@/features/campaigns/status";
import { ActionError, adminActionClient } from "@/lib/safe-action";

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
      const brand = await getBrandPaymentSettings(brandId);
      const paymentTerms = brand?.paymentTerms ?? DEFAULT_PAYMENT_TERMS_DAYS;
      const dueDate = addDays(new Date(), paymentTerms);

      const result = await activateCampaign(campaign.id, {
        autoFinalize: brand?.autoFinalizeInvoices ?? false,
        dueDate,
      });

      if (result.kind === "failed") {
        await deleteCampaignById(campaign.id);
        throw new ActionError(result.reason);
      }

      return { campaign: result.campaign };
    }

    return { campaign };
  });

export const adminUpdateCampaignAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      brandId: z.string(),
      data: updateCampaignSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const { data } = parsedInput;

    // Non-draft campaigns are locked: brand has already been invoiced, so any
    // mutation that affects the invoice (line items, platform fee, reference
    // ID) must be blocked.
    const touchesLockedFields =
      data.referenceId !== undefined ||
      data.lineItems !== undefined ||
      data.platformFeeAmount !== undefined;

    if (touchesLockedFields) {
      const existing = await getCampaignStatus(parsedInput.id);
      if (existing && existing.status !== "draft") {
        throw new ActionError(
          "Campaign is locked. Void the invoice to edit line items, fees, or reference ID.",
        );
      }
    }

    const campaign = await updateCampaign(
      parsedInput.id,
      parsedInput.brandId,
      data,
    );

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    revalidatePath("/admin", "layout");
    return campaign;
  });

export const adminDeleteCampaignAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      brandId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const existing = await getAdminCampaignById(parsedInput.id);

    if (!existing || existing.brandId !== parsedInput.brandId) {
      throw new ActionError("Campaign not found");
    }

    if (existing.status !== "draft") {
      throw new ActionError(
        "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.",
      );
    }

    const campaign = await deleteCampaign(parsedInput.id, parsedInput.brandId);

    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    revalidatePath("/admin", "layout");
    return campaign;
  });

export const adminTransitionCampaignStatusAction = adminActionClient
  .inputSchema(transitionCampaignStatusSchema)
  .action(async ({ parsedInput }) => {
    const existing = await getCampaignWithBrand(parsedInput.campaignId);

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

    // Activation owns its own atomic flip; for other transitions, fall through.
    if (parsedInput.newStatus === "active") {
      const paymentTerms = existing.brand.paymentTerms ?? 30;
      const dueDate = addDays(new Date(), paymentTerms);

      const result = await activateCampaign(parsedInput.campaignId, {
        autoFinalize: existing.brand.autoFinalizeInvoices,
        dueDate,
      });

      if (result.kind === "failed") {
        throw new ActionError(result.reason);
      }

      revalidatePath("/admin", "layout");
      return result.campaign;
    }

    // Cancellation owns its own unwind (void/delete invoice, drop pending
    // payouts) and refuses irreversible states; it does the status flip itself.
    if (parsedInput.newStatus === "cancelled") {
      const result = await cancelCampaign(parsedInput.campaignId);
      if (result.kind === "failed") {
        throw new ActionError(result.reason);
      }
      revalidatePath("/admin", "layout");
      return await getCampaignWithBrand(parsedInput.campaignId);
    }

    // `completed` is auto-derived by reconcileCampaign (all deliverables
    // approved + invoice paid); it is never a manual transition. Activation and
    // cancellation are handled above, so any other target is unreachable.
    throw new ActionError(
      `Cannot transition campaign to "${parsedInput.newStatus}"`,
    );
  });
