import {
  type BrandVatTreatment,
  deriveBrandVatTreatment,
} from "@/features/brands/vat-treatment";
import {
  flipCampaignStatus,
  getCampaignForActivation,
  getCampaignWithBrandAndLineItems,
} from "@/features/campaigns/db";
import {
  campaignInvoiceTotals,
  invoiceLineFromLineItem,
} from "@/features/campaigns/invoice-totals";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { ensureDeliverablesForCampaign } from "@/features/deliverables/db";
import {
  countInvoicesForCampaign,
  createInvoiceRecord,
} from "@/features/invoices/db";
import {
  createStripeInvoice,
  extractStripeInvoiceFields,
} from "@/features/invoices/stripe";
import { snapshotPayoutCurrency } from "@/features/payouts/currency-snapshot";
import { createPayoutRecord } from "@/features/payouts/db";
import { logger } from "@/lib/logger";
import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

type Invoice = Awaited<ReturnType<typeof createInvoiceRecord>>;
type ActivatedCampaign = NonNullable<
  Awaited<ReturnType<typeof loadActivatedCampaign>>
>;

export type ActivationResult =
  | { kind: "activated"; campaign: ActivatedCampaign; invoice: Invoice }
  | { kind: "failed"; reason: string };

/**
 * Atomically activates a draft campaign: validates preconditions, creates the
 * brand-side Stripe invoice + DB record, seeds payout rows, and flips status
 * `draft → active`. Recovery contract: if the Stripe invoice succeeds but the
 * DB persist fails, the function throws — the Stripe invoice's idempotency key
 * makes a retry reuse the same invoice.
 * User-fixable preconditions (brand without Stripe customer, zero total
 * amount, creator not verified) return `{ kind: "failed", reason }` instead.
 */
export async function activateCampaign(
  campaignId: string,
  opts: { dueDate: Date },
): Promise<ActivationResult> {
  const campaign = await getCampaignForActivation(campaignId);

  if (!campaign) return { kind: "failed", reason: "Campaign not found" };
  if (campaign.status !== "draft") {
    return {
      kind: "failed",
      reason: `Campaign cannot be activated from status "${campaign.status}"`,
    };
  }

  const preconditions = checkPreconditions(campaign);
  if (preconditions.kind === "failed") return preconditions;

  const verification = await verifyCreators(campaign.lineItems);
  if (verification.kind === "failed") return verification;

  const invoice = await createCampaignActivationInvoice(
    {
      id: campaign.id,
      brandId: campaign.brandId,
      currency: campaign.currency,
      name: campaign.name,
      referenceId: campaign.referenceId,
      stripeCustomerId: preconditions.stripeCustomerId,
      amountCents: preconditions.totalAmountCents,
    },
    {
      dueDate: opts.dueDate,
      brandVatTreatment: deriveBrandVatTreatment(campaign.brand),
    },
  );

  await Promise.all(
    campaign.lineItems.map((lineItem) =>
      createPayoutRecord({
        campaignId: campaign.id,
        lineItemId: lineItem.id,
        currency: snapshotPayoutCurrency(campaign),
      }),
    ),
  );

  const createdDeliverables = await ensureDeliverablesForCampaign(campaign.id);
  if (createdDeliverables > 0) {
    logger.warn(
      { campaignId: campaign.id, createdDeliverables },
      "Activation safety net created missing deliverables",
    );
  }

  const flipped = await flipCampaignStatus(campaign.id, "draft", "active");
  if (flipped === 0) {
    return {
      kind: "failed",
      reason: "Campaign was already activated by another request.",
    };
  }

  const activated = await loadActivatedCampaign(campaign.id);
  if (!activated) {
    throw new Error("Activated campaign vanished between flip and re-read");
  }

  logger.info(
    {
      invoiceId: invoice.id,
      stripeInvoiceId: invoice.stripeInvoiceId,
      campaignId: campaign.id,
      brandId: campaign.brandId,
      totalAmountCents: preconditions.totalAmountCents,
      lineItemCount: campaign.lineItems.length,
    },
    "Campaign activated: invoice and payouts created",
  );

  return { kind: "activated", campaign: activated, invoice };
}

/**
 * Creates the brand-side Stripe invoice + DB record for a campaign, keyed on an
 * `activation-invoice-${attempt}` idempotency key so a retry after a partial
 * failure reuses the same Stripe invoice instead of duplicating it. Shared by
 * activation and by the retry action that recovers an activated campaign whose
 * invoice was never persisted.
 *
 * The attempt counter is the number of invoice rows the campaign already has,
 * so a campaign re-activated after its invoice was voided asks Stripe for a
 * genuinely new invoice instead of replaying the voided one.
 */
export async function createCampaignActivationInvoice(
  campaign: {
    id: string;
    brandId: string;
    currency: string;
    name: string;
    referenceId: string | null;
    stripeCustomerId: string;
    amountCents: number;
  },
  opts: { dueDate: Date; brandVatTreatment: BrandVatTreatment },
): Promise<Invoice> {
  const attempt = await countInvoicesForCampaign(campaign.id);
  const taxRateId =
    opts.brandVatTreatment === "nl_vat"
      ? await ensureNlVatTaxRate({
          inclusive: false,
          idempotencyKey: "platform-nl-vat-tax-rate",
        })
      : undefined;
  const stripeInvoice = await createStripeInvoice({
    stripeCustomerId: campaign.stripeCustomerId,
    amountCents: campaign.amountCents,
    currency: campaign.currency,
    description: campaign.name,
    dueDate: opts.dueDate,
    reference: campaign.referenceId,
    taxRateId,
    idempotencyKey: stripeIdempotencyKey("campaign", campaign.id, {
      step: `activation-invoice-${attempt}`,
    }),
  });

  try {
    return await createInvoiceRecord({
      stripeInvoiceId: stripeInvoice.id,
      brandId: campaign.brandId,
      campaignId: campaign.id,
      currency: campaign.currency,
      ...extractStripeInvoiceFields(stripeInvoice),
    });
  } catch (error) {
    logger.error(
      { error, stripeInvoiceId: stripeInvoice.id, campaignId: campaign.id },
      "Stripe invoice created but DB record creation failed. Retry is safe via idempotency key",
    );
    throw error;
  }
}

function loadActivatedCampaign(id: string) {
  return getCampaignWithBrandAndLineItems(id);
}

export type CampaignWithRelations = NonNullable<
  Awaited<ReturnType<typeof getCampaignForActivation>>
>;

/**
 * Shared by activation and the retry action that recovers an activated
 * campaign whose invoice was never persisted, so the two paths can't drift.
 */
export function checkPreconditions(
  campaign: CampaignWithRelations,
):
  | { kind: "continue"; totalAmountCents: number; stripeCustomerId: string }
  | { kind: "failed"; reason: string } {
  const stripeCustomerId = campaign.brand.stripeCustomerId;
  if (!stripeCustomerId) {
    return {
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    };
  }
  const totalAmountCents = campaignInvoiceTotals({
    lines: campaign.lineItems.map(invoiceLineFromLineItem),
    platformFeeAmount: campaign.platformFeeAmount,
  }).total;
  if (totalAmountCents <= 0) {
    return { kind: "failed", reason: "Total amount must be greater than 0" };
  }
  return { kind: "continue", totalAmountCents, stripeCustomerId };
}

type LineItemWithCreator = {
  creatorId: string;
  creator: {
    stripeAccountId: string | null;
    organization: { name: string };
  } | null;
};

async function verifyCreators(
  lineItems: LineItemWithCreator[],
): Promise<{ kind: "continue" } | { kind: "failed"; reason: string }> {
  for (const lineItem of lineItems) {
    if (!lineItem.creator?.stripeAccountId) {
      return {
        kind: "failed",
        reason: `Creator "${lineItem.creator?.organization.name ?? lineItem.creatorId}" does not have a Stripe account`,
      };
    }
    const stripeAccount = await getCreatorStripeAccount(
      lineItem.creator.stripeAccountId,
    );
    if (!stripeAccount.isVerified) {
      return {
        kind: "failed",
        reason: `Creator "${lineItem.creator.organization.name}" is not fully verified on Stripe`,
      };
    }
  }
  return { kind: "continue" };
}
