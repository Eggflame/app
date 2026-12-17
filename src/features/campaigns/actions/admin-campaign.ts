"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireShortLinkBaseUrl } from "@/config/app";
import {
  getBrandForDraftInvoice,
  getBrandPaymentSettings,
} from "@/features/brands/db";
import {
  activateCampaign,
  CAMPAIGN_BEING_SAVED_MESSAGE,
} from "@/features/campaigns/activate";
import { cancelCampaign } from "@/features/campaigns/cancel";
import {
  claimCampaignInvoiceWrite,
  createCampaign,
  type DraftInvoiceCampaign,
  deleteCampaign,
  deleteCampaignById,
  getAdminCampaignById,
  getCampaignForDraftInvoice,
  getCampaignLineItemIds,
  getCampaignWithBrand,
  hasForeignLineItem,
  isActivationInFlight,
  releaseCampaignInvoiceWrite,
  updateCampaign,
} from "@/features/campaigns/db";
import {
  deleteDraftInvoicesForCampaign,
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
  moveDraftInvoiceToBrand,
} from "@/features/campaigns/draft-invoice";
import {
  invoiceLineFromLineItem,
  invoiceTotalLimitMessage,
  lineItemsSubtotalCents,
} from "@/features/campaigns/invoice-totals";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { withPlatformFeeFromPercent } from "@/features/campaigns/platform-fee";
import {
  createCampaignSchema,
  transitionCampaignStatusSchema,
  type UpdateCampaignInput,
  updateCampaignSchema,
} from "@/features/campaigns/schema";
import {
  type CampaignStatus,
  canTransition,
} from "@/features/campaigns/status";
import {
  BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
  brandHasStripeCustomer,
} from "@/features/campaigns/stripe-customer-gate";
import { getCreatorsVatByIds } from "@/features/creators/db";
import { mintMissingCampaignTrackedLinks } from "@/features/deliverables/campaign-links";
import {
  deleteInvoiceById,
  deleteInvoicesByCampaignId,
  getLiveInvoiceForCampaign,
} from "@/features/invoices/db";
import {
  dueDateFor,
  paymentTermsDaysFor,
} from "@/features/invoices/payment-terms";
import {
  getStripeInvoice,
  voidStripeInvoice,
} from "@/features/invoices/stripe";
import { countPayoutsByCampaignId } from "@/features/payouts/db";
import { logger } from "@/lib/logger";
import { asCents, type Cents, toCents } from "@/lib/money";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

const CAMPAIGN_BEING_ACTIVATED_MESSAGE =
  "This campaign is being activated. Try again in a moment.";

/**
 * Removes the Stripe invoice of a campaign whose create-and-activate failed.
 * A draft is deleted. An invoice that was already finalized is voided and its
 * mirror row dropped, so the campaign can be deleted and no open invoice is
 * left behind in Stripe.
 */
async function removeInvoiceOfFailedCreate(campaignId: string) {
  const live = await getLiveInvoiceForCampaign(campaignId);
  const stripeInvoice = live
    ? await getStripeInvoice(live.stripeInvoiceId)
    : null;

  if (live && stripeInvoice && stripeInvoice.status !== "draft") {
    if (stripeInvoice.status === "open") {
      await voidStripeInvoice(
        live.stripeInvoiceId,
        stripeIdempotencyKey("invoice", live.id, {
          step: "create-and-activate-rollback-void",
        }),
      );
    } else {
      throw new Error(
        `Invoice is ${stripeInvoice.status} and cannot be voided`,
      );
    }
    await deleteInvoiceById(live.id);
    return;
  }

  await deleteDraftInvoicesForCampaign(campaignId);
}

export const adminCreateCampaignAction = adminActionClient
  .inputSchema(createCampaignSchema.safeExtend({ brandId: z.string() }))
  .action(async ({ parsedInput }) => {
    const { brandId, ...input } = parsedInput;
    const data = withPlatformFeeFromPercent(input);
    const shouldActivate = data.status === "active";

    const brand = await getBrandForDraftInvoice(brandId);
    if (!brand || !brandHasStripeCustomer(brand)) {
      throw new ActionError(BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE);
    }

    // Always create as draft first, then activate if requested
    const campaign = await createCampaign(brandId, {
      ...data,
      status: "draft",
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

    if (shouldActivate) {
      const paymentSettings = await getBrandPaymentSettings(brandId);

      const result = await activateCampaign(campaign.id, {
        dueDate: dueDateFor(data, paymentSettings),
      });

      if (result.kind === "failed") {
        try {
          await removeInvoiceOfFailedCreate(campaign.id);
        } catch (error) {
          logger.error(
            { error, campaignId: campaign.id },
            "Failed to remove the Stripe invoice while rolling back a failed create-and-activate",
          );
        }
        await deleteCampaignById(campaign.id);
        throw new ActionError(result.reason);
      }
    }

    redirect(`/admin/campaigns/${campaign.id}`);
  });

/**
 * Rebuilds the campaign's incoming line items with each creator's VAT fields,
 * so the draft invoice's VAT treatment stays correct without an extra round
 * trip per line item.
 */
type DraftInvoiceSnapshot = Omit<
  DraftInvoiceCampaign,
  "platformFeeAmount" | "lineItems"
> & {
  platformFeeAmount: Cents;
  lineItems: (Omit<DraftInvoiceCampaign["lineItems"][number], "amount"> & {
    amount: Cents;
  })[];
};

async function buildLineItemsForSnapshot(
  incoming: NonNullable<UpdateCampaignInput["lineItems"]>,
): Promise<DraftInvoiceSnapshot["lineItems"]> {
  const creators = await getCreatorsVatByIds(
    incoming.map((item) => item.creatorId),
  );
  const creatorsById = new Map(
    creators.map((creator) => [creator.id, creator]),
  );

  return incoming.map((item) => {
    const creator = creatorsById.get(item.creatorId);
    if (!creator) {
      throw new ActionError(`Creator ${item.creatorId} not found`);
    }
    return {
      amount: toCents(item.amount),
      creatorId: item.creatorId,
      creator: {
        taxIdTypes: creator.taxIdTypes,
        taxCountry: creator.taxCountry,
      },
    };
  });
}

/** The desired post-update campaign state, for syncing the draft invoice before the DB write lands. */
async function buildDraftInvoiceSnapshot(
  existing: DraftInvoiceCampaign,
  data: UpdateCampaignInput,
  newBrand: NonNullable<
    Awaited<ReturnType<typeof getBrandForDraftInvoice>>
  > | null,
): Promise<DraftInvoiceSnapshot> {
  const lineItems =
    data.lineItems === undefined
      ? existing.lineItems.map((item) => ({
          ...item,
          amount: asCents(item.amount),
        }))
      : await buildLineItemsForSnapshot(data.lineItems);

  return {
    ...existing,
    name: data.name ?? existing.name,
    referenceId:
      data.referenceId === undefined ? existing.referenceId : data.referenceId,
    platformFeeAmount:
      typeof data.platformFeeAmount === "number"
        ? toCents(data.platformFeeAmount)
        : asCents(existing.platformFeeAmount),
    paymentTermsDays:
      data.paymentTermsDays === undefined
        ? existing.paymentTermsDays
        : data.paymentTermsDays,
    lineItems,
    ...(newBrand && {
      brandId: newBrand.id,
      currency: newBrand.currency,
      brand: {
        stripeCustomerId: newBrand.stripeCustomerId,
        billingAddress: newBrand.billingAddress,
        taxId: newBrand.taxId,
        paymentTerms: newBrand.paymentTerms,
      },
    }),
  };
}

function lineItemKeys(items: { creatorId: string; amount: number }[]) {
  return items.map((item) => `${item.creatorId}:${item.amount}`).sort();
}

/**
 * The edit form submits its whole state, so a defined field is not a changed
 * one. Only a real difference in an invoice-affecting value counts, which
 * keeps brief-only and internal-notes-only saves away from Stripe.
 */
function invoiceFieldsChanged(
  existing: DraftInvoiceCampaign,
  data: UpdateCampaignInput,
): boolean {
  if (data.name !== undefined && data.name !== existing.name) return true;
  if (
    data.referenceId !== undefined &&
    (data.referenceId || null) !== (existing.referenceId || null)
  ) {
    return true;
  }
  if (
    data.platformFeeAmount !== undefined &&
    toCents(data.platformFeeAmount) !== existing.platformFeeAmount
  ) {
    return true;
  }
  if (
    data.paymentTermsDays !== undefined &&
    paymentTermsDaysFor(data, existing.brand) !==
      paymentTermsDaysFor(existing, existing.brand)
  ) {
    return true;
  }
  if (data.lineItems !== undefined) {
    const incoming = lineItemKeys(
      data.lineItems.map((item) => ({
        creatorId: item.creatorId,
        amount: toCents(item.amount),
      })),
    );
    const current = lineItemKeys(existing.lineItems);
    return (
      incoming.length !== current.length ||
      incoming.some((key, index) => key !== current[index])
    );
  }
  return false;
}

/**
 * Keeps a draft campaign's Stripe draft invoice in sync with an incoming
 * edit before the DB write lands, so a Stripe failure never leaves a saved
 * change unbilled. Runs only under the save's claim, for edits that change
 * the brand or an invoice-affecting value (see `draftInvoiceSyncNeeded`).
 *
 * A brand switch onto a brand missing a Stripe customer, or a brand that no
 * longer exists, is left for `updateCampaign`'s own lookup to report so the
 * two error paths never drift; this only gates the case that would otherwise
 * reach Stripe with no customer to bill.
 */
async function syncDraftInvoiceForUpdate(
  existing: DraftInvoiceCampaign,
  parsedInput: { brandId: string; data: UpdateCampaignInput },
): Promise<void> {
  const brandChanged = parsedInput.brandId !== existing.brandId;

  let newBrand: NonNullable<
    Awaited<ReturnType<typeof getBrandForDraftInvoice>>
  > | null = null;
  if (brandChanged) {
    const brand = await getBrandForDraftInvoice(parsedInput.brandId);
    if (!brand) return;
    if (!brandHasStripeCustomer(brand)) {
      throw new ActionError(BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE);
    }
    newBrand = brand;
  }

  const snapshot = await buildDraftInvoiceSnapshot(
    existing,
    parsedInput.data,
    newBrand,
  );
  const overLimit = invoiceTotalLimitMessage({
    brand: snapshot.brand,
    lines: snapshot.lineItems.map(invoiceLineFromLineItem),
    platformFeeAmount: snapshot.platformFeeAmount,
  });
  if (overLimit) throw new ActionError(overLimit);

  try {
    const ensured = brandChanged
      ? await moveDraftInvoiceToBrand(snapshot)
      : await ensureDraftInvoice(snapshot);
    if (ensured.kind === "failed") {
      throw new ActionError(ensured.reason);
    }
  } catch (error) {
    if (isStripeDraftInvoiceError(error)) {
      throw new ActionError(error.message);
    }
    throw error;
  }
}

function draftInvoiceSyncNeeded(
  existing: DraftInvoiceCampaign,
  parsedInput: { brandId: string; data: UpdateCampaignInput },
): boolean {
  return (
    existing.status === "draft" &&
    (parsedInput.brandId !== existing.brandId ||
      invoiceFieldsChanged(existing, parsedInput.data))
  );
}

const LINE_ITEM_NOT_IN_CAMPAIGN_MESSAGE =
  "A line item does not belong to this campaign.";

async function claimDraftSave(campaignId: string): Promise<Date | null> {
  const claimedAt = new Date();
  if (await claimCampaignInvoiceWrite(campaignId, "draft", claimedAt)) {
    return claimedAt;
  }
  const current = await getCampaignForDraftInvoice(campaignId);
  if (current?.status !== "draft") return null;
  throw new ActionError(
    isActivationInFlight(current)
      ? CAMPAIGN_BEING_ACTIVATED_MESSAGE
      : CAMPAIGN_BEING_SAVED_MESSAGE,
  );
}

export const adminUpdateCampaignAction = adminActionClient
  .inputSchema(
    z.object({
      id: z.string(),
      brandId: z.string(),
      data: updateCampaignSchema,
    }),
  )
  .action(async ({ parsedInput }) => {
    const existing = await getCampaignForDraftInvoice(parsedInput.id);
    if (!existing) {
      throw new ActionError("Campaign not found");
    }
    if (
      parsedInput.data.lineItems !== undefined &&
      hasForeignLineItem(
        await getCampaignLineItemIds(existing.id),
        parsedInput.data,
      )
    ) {
      throw new ActionError(LINE_ITEM_NOT_IN_CAMPAIGN_MESSAGE);
    }

    const data = withPlatformFeeFromPercent(parsedInput.data, {
      platformFeePercent: existing.platformFeePercent,
      subtotalCents: lineItemsSubtotalCents(
        existing.lineItems.map((item) => ({
          amountCents: asCents(item.amount),
        })),
      ),
    });

    const update = { brandId: parsedInput.brandId, data };
    const mintsLinks = linksFollowSave(existing, data);
    if (mintsLinks) requireShortLinkBaseUrl();

    const claimedAt = draftInvoiceSyncNeeded(existing, update)
      ? await claimDraftSave(existing.id)
      : null;
    let campaign: Awaited<ReturnType<typeof saveCampaign>>;
    try {
      if (claimedAt) await syncDraftInvoiceForUpdate(existing, update);
      campaign = await saveCampaign(parsedInput.id, update);
    } finally {
      if (claimedAt) await releaseCampaignInvoiceWrite(existing.id, claimedAt);
    }
    if (mintsLinks) await mintMissingCampaignTrackedLinks(campaign.id);
    return campaign;
  });

/**
 * Every save of an unlocked campaign with a destination tops up the links, not
 * only a save that changes it, so a save after a failed mint heals and a line
 * item added to a draft gets its link in the same save.
 */
function linksFollowSave(
  existing: DraftInvoiceCampaign,
  data: UpdateCampaignInput,
): boolean {
  if (isCampaignLocked(existing)) return false;
  const destination =
    data.destinationUrl === undefined
      ? existing.destinationUrl
      : data.destinationUrl;
  return Boolean(destination);
}

async function saveCampaign(
  id: string,
  update: { brandId: string; data: UpdateCampaignInput },
) {
  const result = await updateCampaign(id, update.brandId, update.data);

  if (result.kind === "not_found") {
    throw new ActionError("Campaign not found");
  }
  if (result.kind === "activating") {
    throw new ActionError(CAMPAIGN_BEING_ACTIVATED_MESSAGE);
  }
  if (result.kind === "campaign_locked") {
    throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
  }
  if (result.kind === "locked") {
    throw new ActionError(
      "Campaign is locked. Void the invoice to edit line items, fees, or reference ID.",
    );
  }
  if (result.kind === "line_item_not_in_campaign") {
    throw new ActionError(LINE_ITEM_NOT_IN_CAMPAIGN_MESSAGE);
  }
  if (result.kind === "brand_locked") {
    throw new ActionError(
      "Brand can only be changed while the campaign is a draft.",
    );
  }
  if (result.kind === "brand_not_found") {
    throw new ActionError("Brand not found");
  }

  return result.campaign;
}

const ONLY_DRAFTS_DELETABLE_MESSAGE =
  "Only draft campaigns can be deleted. Active or completed campaigns cannot be removed.";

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
      throw new ActionError(ONLY_DRAFTS_DELETABLE_MESSAGE);
    }

    const payoutCount = await countPayoutsByCampaignId(parsedInput.id);
    if (payoutCount > 0) {
      throw new ActionError(
        `This campaign has ${payoutCount} ${payoutCount === 1 ? "payout" : "payouts"} and cannot be deleted.`,
      );
    }

    const claimedAt = await claimDraftSave(parsedInput.id);
    if (!claimedAt) throw new ActionError(ONLY_DRAFTS_DELETABLE_MESSAGE);
    try {
      return await deleteClaimedDraft(parsedInput.id, parsedInput.brandId);
    } finally {
      await releaseCampaignInvoiceWrite(parsedInput.id, claimedAt);
    }
  });

async function deleteClaimedDraft(id: string, brandId: string) {
  try {
    await deleteDraftInvoicesForCampaign(id);
  } catch (error) {
    if (isStripeDraftInvoiceError(error)) {
      throw new ActionError(error.message);
    }
    throw error;
  }
  await deleteInvoicesByCampaignId(id);

  const campaign = await deleteCampaign(id, brandId);
  if (!campaign) {
    throw new ActionError("Campaign not found");
  }
  return campaign;
}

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
      const result = await activateCampaign(parsedInput.campaignId, {
        dueDate: dueDateFor(existing, existing.brand),
      });

      if (result.kind === "failed") {
        throw new ActionError(result.reason);
      }
      return result.campaign;
    }

    // Cancellation owns its own unwind (void/delete invoice, drop pending
    // payouts) and refuses irreversible states; it does the status flip itself.
    if (parsedInput.newStatus === "cancelled") {
      const result = await cancelCampaign(parsedInput.campaignId);
      if (result.kind === "failed") {
        throw new ActionError(result.reason);
      }
      return await getCampaignWithBrand(parsedInput.campaignId);
    }

    // `completed` is auto-derived by reconcileCampaign (all deliverables
    // approved, invoice paid, and every payout released); it is never a
    // manual transition. Activation and cancellation are handled above, so
    // any other target is unreachable.
    throw new ActionError(
      `Cannot transition campaign to "${parsedInput.newStatus}"`,
    );
  });
