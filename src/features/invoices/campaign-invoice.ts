import { getStripeAccountStatus } from "@/features/creators/stripe";
import { deriveStripeVerified } from "@/features/creators/stripe-verified";
import { createInvoiceRecord } from "@/features/invoices/db";
import {
  createStripeInvoice,
  extractStripeInvoiceFields,
} from "@/features/invoices/stripe";
import { snapshotPayoutCurrency } from "@/features/payouts/currency-snapshot";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

type Invoice = Awaited<ReturnType<typeof createInvoiceRecord>>;

/**
 * Creates an invoice for a campaign based on the sum of its line items.
 * Also creates payout records for each creator-linked line item.
 *
 * Validates that all creator-linked line items reference Stripe-verified
 * creators before proceeding.
 */
export async function maybeCreateCampaignInvoice(
  campaignId: string,
  opts?: { autoFinalize?: boolean; dueDate?: Date },
): Promise<{ invoice: Invoice | null; reason?: string }> {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: {
      brand: { include: { organization: true } },
      lineItems: {
        include: { creator: { include: { organization: true } } },
      },
    },
  });

  if (!campaign) {
    return { invoice: null, reason: "Campaign not found" };
  }

  if (campaign.lineItems.length === 0) {
    return {
      invoice: null,
      reason: "Campaign needs at least one creator line item before activation",
    };
  }

  if (!campaign.brand.stripeCustomerId) {
    return {
      invoice: null,
      reason: "Brand does not have a Stripe customer set up",
    };
  }

  const lineItemsTotal = campaign.lineItems.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const totalAmountCents = lineItemsTotal + campaign.platformFeeAmount;

  if (totalAmountCents <= 0) {
    return { invoice: null, reason: "Total amount must be greater than 0" };
  }

  // All line items now require a creator (schema-enforced).
  const creatorLineItems = campaign.lineItems;
  for (const lineItem of creatorLineItems) {
    if (!lineItem.creator?.stripeAccountId) {
      return {
        invoice: null,
        reason: `Creator "${lineItem.creator?.organization.name ?? lineItem.creatorId}" does not have a Stripe account`,
      };
    }

    const status = await getStripeAccountStatus(
      lineItem.creator.stripeAccountId,
    );
    if (!deriveStripeVerified(status)) {
      return {
        invoice: null,
        reason: `Creator "${lineItem.creator.organization.name}" is not fully verified on Stripe`,
      };
    }
  }

  const description = `Invoice for campaign: ${campaign.name}`;
  const metadata: Record<string, string> = {};
  if (campaign.referenceId) {
    metadata.referenceId = campaign.referenceId;
  }

  const stripeInvoice = await createStripeInvoice({
    stripeCustomerId: campaign.brand.stripeCustomerId,
    amountCents: totalAmountCents,
    currency: campaign.currency,
    description,
    dueDate: opts?.dueDate,
    draftOnly: !opts?.autoFinalize,
    ...(Object.keys(metadata).length > 0 && { metadata }),
    idempotencyKey: `campaign-${campaignId}-activation-invoice`,
  });

  let invoice: Invoice;
  try {
    invoice = await createInvoiceRecord({
      stripeInvoiceId: stripeInvoice.id,
      brandId: campaign.brandId,
      campaignId: campaign.id,
      currency: campaign.currency,
      ...extractStripeInvoiceFields(stripeInvoice),
    });
  } catch (error) {
    logger.error(
      { error, stripeInvoiceId: stripeInvoice.id, campaignId: campaign.id },
      "Stripe invoice created but DB record creation failed — manual reconciliation needed",
    );
    throw error;
  }

  // Create payout records for each creator-linked line item.
  // `currency` is snapshotted from the campaign so the payout record
  // carries the brand-currency amount independently from any later
  // Campaign edits (Campaign.currency itself is also immutable post-create).
  for (const lineItem of creatorLineItems) {
    await db.payout.create({
      data: {
        campaignId: campaign.id,
        lineItemId: lineItem.id,
        currency: snapshotPayoutCurrency(campaign),
      },
    });
  }

  logger.info(
    {
      invoiceId: invoice.id,
      stripeInvoiceId: stripeInvoice.id,
      campaignId: campaign.id,
      brandId: campaign.brandId,
      totalAmountCents,
      lineItemCount: campaign.lineItems.length,
      creatorPayouts: creatorLineItems.length,
      autoFinalize: opts?.autoFinalize ?? false,
    },
    "Campaign invoice and payout records created",
  );

  return { invoice };
}
