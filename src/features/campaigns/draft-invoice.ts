import {
  brandReverseChargeFooter,
  deriveBrandVatTreatment,
} from "@/features/brands/vat-treatment";
import type { DraftInvoiceCampaign } from "@/features/campaigns/db";
import {
  campaignInvoiceTotals,
  invoiceTotalLimitMessage,
  storedInvoiceLine,
} from "@/features/campaigns/invoice-totals";
import {
  BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
  brandHasStripeCustomer,
} from "@/features/campaigns/stripe-customer-gate";
import {
  createInvoiceRecord,
  deleteInvoiceById,
  getDraftInvoicesForCampaign,
  getLiveInvoiceForCampaign,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import { paymentTermsDaysFor } from "@/features/invoices/payment-terms";
import {
  createStripeDraftInvoice,
  deleteStripeDraftInvoice,
  extractStripeInvoiceFields,
  type StripeDraftInvoiceSpec,
  syncStripeDraftInvoice,
} from "@/features/invoices/stripe";
import type { Invoice } from "@/generated/prisma/client";
import { logger } from "@/lib/logger";
import { asCents } from "@/lib/money";
import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

/** Wraps a Stripe failure encountered while saving a draft invoice, so callers can tell it apart from a DB error. */
export class StripeDraftInvoiceError extends Error {
  constructor(cause: unknown) {
    const underlyingMessage =
      cause instanceof Error ? cause.message : String(cause);
    super(`Stripe could not save the draft invoice: ${underlyingMessage}`);
    this.name = "StripeDraftInvoiceError";
    this.cause = cause;
  }
}

export function isStripeDraftInvoiceError(
  error: unknown,
): error is StripeDraftInvoiceError {
  return error instanceof StripeDraftInvoiceError;
}

export type EnsureDraftInvoiceResult =
  | { kind: "synced"; invoice: Invoice }
  | { kind: "failed"; reason: string };

/** Builds the Stripe invoice spec for a campaign's current total, brand VAT treatment and payment terms. Shared by the draft sync and the replacement invoice so both bill identically. */
export async function buildStripeInvoiceSpec(
  campaign: DraftInvoiceCampaign,
  stripeCustomerId: string,
): Promise<StripeDraftInvoiceSpec> {
  const total = campaignInvoiceTotals({
    lines: campaign.lineItems.map(storedInvoiceLine),
    platformFeeAmount: asCents(campaign.platformFeeAmount),
  }).total;
  const vatTreatment = deriveBrandVatTreatment(campaign.brand);
  const taxRateId =
    vatTreatment === "nl_vat"
      ? await ensureNlVatTaxRate({
          inclusive: false,
          idempotencyKey: stripeIdempotencyKey("platform", "nl-vat-tax-rate"),
        })
      : undefined;

  return {
    stripeCustomerId,
    currency: campaign.currency,
    description: campaign.name,
    amountCents: total,
    reference: campaign.referenceId,
    daysUntilDue: paymentTermsDaysFor(campaign, campaign.brand),
    taxRateId,
    footer:
      vatTreatment === "reverse_charge"
        ? brandReverseChargeFooter(campaign.brand.taxId)
        : undefined,
  };
}

/**
 * Keeps a campaign's draft invoice in sync with its current state: brand,
 * total, and reference. Safe to call repeatedly (on every campaign save) and
 * from activation retries, because a live invoice that has already left the
 * draft state (open, paid, uncollectible) is never touched - a finalized
 * invoice is never edited.
 *
 * The live-invoice lookup runs before the Stripe tax-rate lookup so a
 * campaign with nothing to sync makes no Stripe calls at all.
 */
export async function ensureDraftInvoice(
  campaign: DraftInvoiceCampaign,
): Promise<EnsureDraftInvoiceResult> {
  if (!brandHasStripeCustomer(campaign.brand)) {
    return { kind: "failed", reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE };
  }

  const live = await getLiveInvoiceForCampaign(campaign.id);
  if (live && live.stripeInvoiceStatus !== "draft") {
    return { kind: "synced", invoice: live };
  }

  const overLimit = invoiceTotalLimitMessage({
    brand: campaign.brand,
    lines: campaign.lineItems.map(storedInvoiceLine),
    platformFeeAmount: asCents(campaign.platformFeeAmount),
  });
  if (overLimit) return { kind: "failed", reason: overLimit };

  let fresh: Awaited<ReturnType<typeof createStripeDraftInvoice>>;
  try {
    const spec = await buildStripeInvoiceSpec(
      campaign,
      campaign.brand.stripeCustomerId,
    );

    fresh = live
      ? await syncStripeDraftInvoice(live.stripeInvoiceId, spec)
      : await createStripeDraftInvoice(spec);
  } catch (error) {
    throw new StripeDraftInvoiceError(error);
  }

  if (live) {
    const updated = await updateInvoiceStripeFields(
      live.id,
      extractStripeInvoiceFields(fresh),
    );
    return { kind: "synced", invoice: updated };
  }

  const created = await createInvoiceRecord({
    stripeInvoiceId: fresh.id,
    brandId: campaign.brandId,
    campaignId: campaign.id,
    currency: campaign.currency,
    ...extractStripeInvoiceFields(fresh),
  });
  return { kind: "synced", invoice: created };
}

/**
 * Moves a draft campaign's invoice onto the brand in `campaign`: creates the
 * new brand's Stripe draft first, then deletes the old drafts, so a failed
 * create leaves the old draft in place. When an old delete fails, the new
 * draft is deleted again and the save fails.
 */
export async function moveDraftInvoiceToBrand(
  campaign: DraftInvoiceCampaign,
): Promise<EnsureDraftInvoiceResult> {
  if (!brandHasStripeCustomer(campaign.brand)) {
    return { kind: "failed", reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE };
  }

  const overLimit = invoiceTotalLimitMessage({
    brand: campaign.brand,
    lines: campaign.lineItems.map(storedInvoiceLine),
    platformFeeAmount: asCents(campaign.platformFeeAmount),
  });
  if (overLimit) return { kind: "failed", reason: overLimit };

  let fresh: Awaited<ReturnType<typeof createStripeDraftInvoice>>;
  try {
    fresh = await createStripeDraftInvoice(
      await buildStripeInvoiceSpec(campaign, campaign.brand.stripeCustomerId),
    );
  } catch (error) {
    throw new StripeDraftInvoiceError(error);
  }

  const oldDrafts = await getDraftInvoicesForCampaign(campaign.id);
  for (const draft of oldDrafts) {
    try {
      await deleteStripeDraftInvoice(draft.stripeInvoiceId);
    } catch (error) {
      await deleteStripeDraftInvoice(fresh.id).catch((cleanupError) => {
        logger.error(
          { error: cleanupError, campaignId: campaign.id },
          "Failed to remove the new brand's Stripe draft after a failed brand switch",
        );
      });
      throw new StripeDraftInvoiceError(error);
    }
    await deleteInvoiceById(draft.id);
  }

  const created = await createInvoiceRecord({
    stripeInvoiceId: fresh.id,
    brandId: campaign.brandId,
    campaignId: campaign.id,
    currency: campaign.currency,
    ...extractStripeInvoiceFields(fresh),
  });
  return { kind: "synced", invoice: created };
}

/** Deletes every draft invoice a campaign has, in Stripe first, then the mirror row - so a mid-way failure never leaves a DB row with no Stripe invoice behind it. */
export async function deleteDraftInvoicesForCampaign(
  campaignId: string,
): Promise<void> {
  const drafts = await getDraftInvoicesForCampaign(campaignId);
  for (const draft of drafts) {
    try {
      await deleteStripeDraftInvoice(draft.stripeInvoiceId);
    } catch (error) {
      throw new StripeDraftInvoiceError(error);
    }
    await deleteInvoiceById(draft.id);
  }
}
