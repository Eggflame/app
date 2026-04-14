import { createInvoiceRecord } from "@/features/invoices/db";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

type Invoice = Awaited<ReturnType<typeof createInvoiceRecord>>;

/**
 * Creates an invoice for a campaign based on the sum of its line items.
 * Also creates payout records for each creator-linked line item.
 *
 * This function will be fully implemented when the campaign activation flow
 * is built. For now it validates basic preconditions.
 */
export async function maybeCreateCampaignInvoice(
  campaignId: string,
  opts?: { autoFinalize?: boolean },
): Promise<{ invoice: Invoice | null; reason?: string }> {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: {
      brand: true,
      lineItems: {
        include: { creator: true },
      },
    },
  });

  if (!campaign) {
    return { invoice: null, reason: "Campaign not found" };
  }

  if (campaign.lineItems.length === 0) {
    return { invoice: null, reason: "Campaign has no line items" };
  }

  if (!campaign.brand.stripeCustomerId) {
    return {
      invoice: null,
      reason: "Brand does not have a Stripe customer set up",
    };
  }

  const totalAmountCents = campaign.lineItems.reduce(
    (sum, item) => sum + item.amount,
    0,
  );

  if (totalAmountCents <= 0) {
    return { invoice: null, reason: "Total amount must be greater than 0" };
  }

  const description = `Invoice for campaign: ${campaign.name}`;

  const stripeInvoice = await createStripeInvoice({
    stripeCustomerId: campaign.brand.stripeCustomerId,
    amountCents: totalAmountCents,
    description,
    draftOnly: !opts?.autoFinalize,
  });

  const invoice = await createInvoiceRecord({
    stripeInvoiceId: stripeInvoice.id,
    brandId: campaign.brandId,
    campaignId: campaign.id,
  });

  // Create payout records for each creator-linked line item
  for (const lineItem of campaign.lineItems) {
    if (lineItem.creatorId && lineItem.creator?.stripeAccountId) {
      await db.payout.create({
        data: {
          campaignId: campaign.id,
          lineItemId: lineItem.id,
        },
      });
    }
  }

  logger.info(
    {
      invoiceId: invoice.id,
      stripeInvoiceId: stripeInvoice.id,
      campaignId: campaign.id,
      brandId: campaign.brandId,
      totalAmountCents,
      lineItemCount: campaign.lineItems.length,
      draftOnly: !opts?.autoFinalize,
    },
    "Campaign invoice and payout records created",
  );

  return { invoice };
}
