"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  createCampaign,
  deleteCampaignById,
  getCampaignForDraftInvoice,
  getCampaignWithBrandAndLineItems,
} from "@/features/campaigns/db";
import {
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { amountLimitMessage } from "@/features/campaigns/schema";
import {
  BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
  brandHasStripeCustomer,
} from "@/features/campaigns/stripe-customer-gate";
import { asCents, toMajor } from "@/lib/money";
import { clampName, NAME_MAX_LENGTH } from "@/lib/name-length";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const COPY_SUFFIX = " (copy)";

export const adminDuplicateCampaignAction = adminActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const source = await getCampaignWithBrandAndLineItems(parsedInput.id);

    if (!source) {
      throw new ActionError("Campaign not found");
    }

    if (!brandHasStripeCustomer(source.brand)) {
      throw new ActionError(BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE);
    }

    const amounts = {
      platformFeeAmount: toMajor(asCents(source.platformFeeAmount)),
      platformFeePercent: source.platformFeePercent,
      lineItems: source.lineItems.map((item) => ({
        description: item.description,
        amount: toMajor(asCents(item.amount)),
        creatorId: item.creatorId,
      })),
    };
    const overLimit = amountLimitMessage(
      { ...amounts, platformFeePercent: null },
      deriveBrandVatTreatment(source.brand),
    );
    if (overLimit) throw new ActionError(overLimit);

    const campaign = await createCampaign(source.brandId, {
      name: `${clampName(source.name, NAME_MAX_LENGTH - COPY_SUFFIX.length)}${COPY_SUFFIX}`,
      brief: source.brief ?? undefined,
      status: "draft",
      paymentTermsDays: source.paymentTermsDays,
      ...amounts,
    });

    try {
      const draftCampaign = await getCampaignForDraftInvoice(campaign.id);
      if (!draftCampaign) {
        throw new Error("Campaign vanished immediately after creation");
      }
      const ensured = await ensureDraftInvoice(draftCampaign);
      if (ensured.kind === "failed") {
        throw new ActionError(ensured.reason);
      }
    } catch (error) {
      await deleteCampaignById(campaign.id);
      if (isStripeDraftInvoiceError(error)) {
        throw new ActionError(error.message);
      }
      throw error;
    }

    redirect(`/admin/campaigns/${campaign.id}`);
  });
