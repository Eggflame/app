import {
  deriveBrandVatTreatment,
  hasValidEuVatId,
  MISSING_EU_VAT_ID_MESSAGE,
} from "@/features/brands/vat-treatment";
import { getCampaignForDraftInvoice } from "@/features/campaigns/db";
import { buildStripeInvoiceSpec } from "@/features/campaigns/draft-invoice";
import {
  invoiceTotalLimitMessage,
  storedInvoiceLine,
} from "@/features/campaigns/invoice-totals";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { canIssueReplacementInvoice } from "@/features/campaigns/replacement-gate";
import {
  BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
  brandHasStripeCustomer,
} from "@/features/campaigns/stripe-customer-gate";
import {
  createInvoiceRecord,
  getLatestInvoiceForCampaign,
} from "@/features/invoices/db";
import { dueDateFor } from "@/features/invoices/payment-terms";
import { sendInvoiceToExtraRecipients } from "@/features/invoices/recipient-emails";
import {
  createStripeDraftInvoice,
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import { hasReleasedPayoutForCampaign } from "@/features/payouts/db";
import type { Invoice } from "@/generated/prisma/client";
import { logger } from "@/lib/logger";
import { asCents } from "@/lib/money";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

export type IssueReplacementInvoiceResult =
  | { kind: "issued"; invoice: Invoice }
  | { kind: "failed"; reason: string };

/**
 * Bills the brand again for an active campaign whose only invoice was voided
 * or marked uncollectible after an early payout release. Stripe calls carry
 * keys scoped to the dead invoice's id, so a retry after a partial failure
 * reuses the same Stripe invoice instead of billing twice; the old invoice
 * row stays as history and payouts and deliverables are left alone.
 */
export async function issueReplacementInvoice(
  campaignId: string,
): Promise<IssueReplacementInvoiceResult> {
  const campaign = await getCampaignForDraftInvoice(campaignId);
  if (!campaign) return { kind: "failed", reason: "Campaign not found" };

  const latest = await getLatestInvoiceForCampaign(campaignId);
  if (!latest) {
    return {
      kind: "failed",
      reason: "The campaign has no invoice to replace.",
    };
  }
  const current =
    (await syncInvoiceFromStripe(latest.stripeInvoiceId)) ?? latest;

  const gate = canIssueReplacementInvoice({
    status: campaign.status,
    archived: campaign.archivedAt != null,
    hasReleasedPayout: await hasReleasedPayoutForCampaign(campaignId),
    latestInvoiceStatus: current.stripeInvoiceStatus,
  });
  if (!gate.ok) return { kind: "failed", reason: gate.reason };

  if (!brandHasStripeCustomer(campaign.brand)) {
    return { kind: "failed", reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE };
  }
  if (
    deriveBrandVatTreatment(campaign.brand) === "reverse_charge" &&
    !hasValidEuVatId(campaign.brand.taxId)
  ) {
    return { kind: "failed", reason: MISSING_EU_VAT_ID_MESSAGE };
  }

  const overLimit = invoiceTotalLimitMessage({
    brand: campaign.brand,
    lines: campaign.lineItems.map(storedInvoiceLine),
    platformFeeAmount: asCents(campaign.platformFeeAmount),
  });
  if (overLimit) return { kind: "failed", reason: overLimit };

  const key = stripeIdempotencyKey("campaign", campaignId, {
    step: `replacement-${current.id}`,
  });
  const spec = await buildStripeInvoiceSpec(
    campaign,
    campaign.brand.stripeCustomerId,
  );
  const draft = await createStripeDraftInvoice(spec, key);
  const finalized = await finalizeAndSendStripeInvoice(
    draft.id,
    dueDateFor(campaign, campaign.brand, new Date(draft.created * 1000)),
    key,
  );
  const invoice = await createInvoiceRecord({
    stripeInvoiceId: finalized.id,
    brandId: campaign.brandId,
    campaignId: campaign.id,
    currency: campaign.currency,
    ...extractStripeInvoiceFields(finalized),
  });
  await sendInvoiceToExtraRecipients(invoice.id);

  await reconcileCampaign(campaignId);

  logger.info(
    {
      campaignId,
      replacedInvoiceId: current.id,
      invoiceId: invoice.id,
      stripeInvoiceId: invoice.stripeInvoiceId,
    },
    "Replacement brand invoice issued",
  );
  return { kind: "issued", invoice };
}
