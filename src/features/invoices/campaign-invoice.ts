import { PLATFORM_FEE_PERCENT } from "@/consts";
import { createInvoiceRecord } from "@/features/invoices/db";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { createPayoutRecord } from "@/features/payouts/db";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

type Invoice = Awaited<ReturnType<typeof createInvoiceRecord>>;

export async function maybeCreateCampaignInvoice(
  campaignId: string,
  opts?: { autoFinalize?: boolean; platformFeeRate?: number },
): Promise<{ invoice: Invoice | null; reason?: string }> {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: {
      brand: true,
      creator: true,
    },
  });

  if (!campaign) {
    return { invoice: null, reason: "Campaign not found" };
  }

  // Validate preconditions
  if (!campaign.budget || campaign.budget <= 0) {
    return { invoice: null, reason: "Campaign budget must be greater than 0" };
  }

  if (!campaign.creator) {
    return { invoice: null, reason: "Campaign has no creator assigned" };
  }

  if (!campaign.brand.stripeCustomerId) {
    return {
      invoice: null,
      reason: "Brand does not have a Stripe customer set up",
    };
  }

  if (!campaign.creator.stripeAccountId) {
    return {
      invoice: null,
      reason: "Creator does not have a Stripe account set up",
    };
  }

  const amountCents = Math.round(campaign.budget * 100);
  const description = `Invoice for campaign: ${campaign.name}`;

  const stripeInvoice = await createStripeInvoice({
    stripeCustomerId: campaign.brand.stripeCustomerId,
    amountCents,
    description,
    draftOnly: !opts?.autoFinalize,
  });

  const invoice = await createInvoiceRecord({
    stripeInvoiceId: stripeInvoice.id,
    brandId: campaign.brandId,
    campaignId: campaign.id,
  });

  // Create payout record (pending — no stripeTransferId yet)
  const feeRate = opts?.platformFeeRate ?? PLATFORM_FEE_PERCENT;
  await createPayoutRecord({
    campaignId: campaign.id,
    platformFeeRate: feeRate,
  });

  logger.info(
    {
      invoiceId: invoice.id,
      stripeInvoiceId: stripeInvoice.id,
      campaignId: campaign.id,
      brandId: campaign.brandId,
      platformFeeRate: feeRate,
      draftOnly: !opts?.autoFinalize,
    },
    "Campaign invoice and payout created",
  );

  return { invoice };
}
