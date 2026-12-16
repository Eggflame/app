import {
  deriveBrandVatTreatment,
  hasValidEuVatId,
  MISSING_EU_VAT_ID_MESSAGE,
} from "@/features/brands/vat-treatment";
import {
  claimCampaignActivation,
  flipCampaignStatus,
  getCampaignForActivation,
  getCampaignForDraftInvoice,
  getCampaignForPayoutSeeding,
  getCampaignWithBrandAndLineItems,
  isInvoiceWriteInFlight,
  releaseCampaignActivation,
} from "@/features/campaigns/db";
import {
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import {
  campaignInvoiceTotals,
  storedInvoiceLine,
} from "@/features/campaigns/invoice-totals";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { ensureDeliverablesForCampaign } from "@/features/deliverables/db";
import {
  getLiveInvoiceForCampaign,
  updateInvoiceStripeFields,
} from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  finalizeAndSendStripeInvoice,
  getStripeInvoice,
} from "@/features/invoices/stripe";
import { snapshotPayoutCurrency } from "@/features/payouts/currency-snapshot";
import { ensurePayoutRecords } from "@/features/payouts/db";
import type { Invoice } from "@/generated/prisma/client";
import { logger } from "@/lib/logger";
import { asCents, type Cents } from "@/lib/money";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

type ActivatedCampaign = NonNullable<
  Awaited<ReturnType<typeof loadActivatedCampaign>>
>;

const ALREADY_ACTIVATED = {
  kind: "failed",
  reason: "Campaign was already activated by another request.",
} as const;

const ACTIVATION_RUNNING = {
  kind: "failed",
  reason: "Activation is already running",
} as const;

export const CAMPAIGN_BEING_SAVED_MESSAGE =
  "This campaign is being saved. Try again in a moment.";

export type ActivationResult =
  | { kind: "activated"; campaign: ActivatedCampaign; invoice: Invoice }
  | { kind: "failed"; reason: string };

export type IssueInvoiceResult =
  | { kind: "issued"; invoice: Invoice }
  | { kind: "failed"; reason: string };

/**
 * Ensures a campaign's Stripe invoice exists (creating or syncing its draft),
 * then finalizes and sends it if it is still a draft. A live invoice that has
 * already left the draft state (open, paid, uncollectible) is returned as-is,
 * so a retry after a partial activation never finalizes twice.
 *
 * Shared by activation and by the retry action that recovers an active
 * campaign whose invoice never made it past the draft stage, so the two
 * paths can't drift.
 */
export async function issueCampaignInvoice(
  campaignId: string,
  dueDate: Date,
  attempt: Date,
): Promise<IssueInvoiceResult> {
  const campaign = await getCampaignForDraftInvoice(campaignId);
  if (!campaign) return { kind: "failed", reason: "Campaign not found" };

  let ensured: Awaited<ReturnType<typeof ensureDraftInvoice>>;
  try {
    ensured = await ensureDraftInvoice(campaign);
  } catch (error) {
    if (isStripeDraftInvoiceError(error)) {
      return { kind: "failed", reason: error.message };
    }
    throw error;
  }
  if (ensured.kind === "failed") return ensured;

  if (ensured.invoice.stripeInvoiceStatus !== "draft") {
    return { kind: "issued", invoice: ensured.invoice };
  }

  if (
    deriveBrandVatTreatment(campaign.brand) === "reverse_charge" &&
    !hasValidEuVatId(campaign.brand.taxId)
  ) {
    return { kind: "failed", reason: MISSING_EU_VAT_ID_MESSAGE };
  }

  const finalized = await finalizeAndSendStripeInvoice(
    ensured.invoice.stripeInvoiceId,
    dueDate,
    stripeIdempotencyKey("invoice", ensured.invoice.id, {
      step: `finalize-${attempt.getTime()}`,
    }),
  );
  const updated = await updateInvoiceStripeFields(
    ensured.invoice.id,
    extractStripeInvoiceFields(finalized),
  );
  return { kind: "issued", invoice: updated };
}

/**
 * Atomically activates a draft campaign: validates preconditions, issues the
 * brand-side Stripe invoice (reusing its already-synced draft), seeds payout
 * rows (one per line item, reused on a retry, from the campaign as re-read
 * right before the flip), and flips status `draft → active`.
 * User-fixable preconditions (brand without Stripe customer, no creator line
 * item, zero total amount, creator not verified) return
 * `{ kind: "failed", reason }` instead.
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

  const claimedAt = new Date();
  const claimed = await claimCampaignActivation(campaign.id, claimedAt);
  if (claimed === 0) {
    const current = await getCampaignForDraftInvoice(campaign.id);
    return current && isInvoiceWriteInFlight(current)
      ? { kind: "failed", reason: CAMPAIGN_BEING_SAVED_MESSAGE }
      : ACTIVATION_RUNNING;
  }

  let result: ActivationResult;
  try {
    result = await runClaimedActivation(
      campaign,
      preconditions.totalAmountCents,
      opts,
      claimedAt,
    );
  } catch (error) {
    await releaseCampaignActivation(campaign.id, claimedAt);
    throw error;
  }
  if (result.kind === "failed") {
    await releaseCampaignActivation(campaign.id, claimedAt);
  }
  return result;
}

async function checkInvoiceStillDraft(
  campaignId: string,
): Promise<{ kind: "continue" } | { kind: "failed"; reason: string }> {
  const live = await getLiveInvoiceForCampaign(campaignId);
  if (!live) return { kind: "continue" };
  const stripeInvoice = await getStripeInvoice(live.stripeInvoiceId);
  if (stripeInvoice.status === "draft") return { kind: "continue" };
  return {
    kind: "failed",
    reason: `The brand invoice in Stripe is no longer a draft (status: ${stripeInvoice.status}). Void it in Stripe or create a new draft before activating.`,
  };
}

async function runClaimedActivation(
  campaign: CampaignWithRelations,
  totalAmountCents: Cents,
  opts: { dueDate: Date },
  attempt: Date,
): Promise<ActivationResult> {
  const verification = await verifyCreators(campaign.lineItems);
  if (verification.kind === "failed") return verification;

  const draftCheck = await checkInvoiceStillDraft(campaign.id);
  if (draftCheck.kind === "failed") return draftCheck;

  const issued = await issueCampaignInvoice(campaign.id, opts.dueDate, attempt);
  if (issued.kind === "failed") return issued;

  const createdDeliverables = await ensureDeliverablesForCampaign(campaign.id);
  if (createdDeliverables > 0) {
    logger.warn(
      { campaignId: campaign.id, createdDeliverables },
      "Activation safety net created missing deliverables",
    );
  }

  const current = await getCampaignForPayoutSeeding(campaign.id);
  if (!current) return { kind: "failed", reason: "Campaign not found" };
  if (current.status === "active") return ALREADY_ACTIVATED;
  if (current.status !== "draft") {
    return {
      kind: "failed",
      reason: `Campaign cannot be activated from status "${current.status}"`,
    };
  }

  await ensurePayoutRecords({
    campaignId: current.id,
    lineItemIds: current.lineItems.map((lineItem) => lineItem.id),
    currency: snapshotPayoutCurrency(current),
  });

  const flipped = await flipCampaignStatus(campaign.id, "draft", "active");
  if (flipped === 0) return ALREADY_ACTIVATED;

  const activated = await loadActivatedCampaign(campaign.id);
  if (!activated) {
    throw new Error("Activated campaign vanished between flip and re-read");
  }

  logger.info(
    {
      invoiceId: issued.invoice.id,
      stripeInvoiceId: issued.invoice.stripeInvoiceId,
      campaignId: campaign.id,
      brandId: campaign.brandId,
      totalAmountCents,
      lineItemCount: campaign.lineItems.length,
    },
    "Campaign activated: invoice and payouts created",
  );

  return { kind: "activated", campaign: activated, invoice: issued.invoice };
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
  | { kind: "continue"; totalAmountCents: Cents; stripeCustomerId: string }
  | { kind: "failed"; reason: string } {
  const stripeCustomerId = campaign.brand.stripeCustomerId;
  if (!stripeCustomerId) {
    return {
      kind: "failed",
      reason: "Brand does not have a Stripe customer set up",
    };
  }
  if (campaign.lineItems.length === 0) {
    return {
      kind: "failed",
      reason: "Add at least one creator line item to activate",
    };
  }
  const totalAmountCents = campaignInvoiceTotals({
    lines: campaign.lineItems.map(storedInvoiceLine),
    platformFeeAmount: asCents(campaign.platformFeeAmount),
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
