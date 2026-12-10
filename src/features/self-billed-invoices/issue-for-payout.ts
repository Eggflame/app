// See docs/domain/self-billed-invoices.md
import { ensurePlatformBuyerCustomer } from "@/features/creators/buyer-customer";
import {
  claimPayoutSelfBilling,
  getPayoutForIssuance,
  getPayoutSelfBillingState,
  releasePayoutSelfBilling,
  setPayoutCreatorSettlement,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import {
  getStripeTransferWithDestinationPayment,
  tagTransferWithSelfBilledInvoice,
} from "@/features/payouts/stripe";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";
import { asCents, type Cents } from "@/lib/money";
import { findSelfBilledInvoiceByPayoutId } from "./db";
import {
  createSelfBilledInvoiceDraft,
  finalizeSelfBilledInvoiceDraft,
  type IssueSelfBilledInvoiceInput,
  issueSelfBilledInvoice,
} from "./issue";
import { isVatTreatment, type VatTreatment } from "./vat-treatment";

export type IssueForPayoutResult = {
  stripeInvoiceId: string;
  transferId: string;
};

export class SelfBillingInFlightError extends Error {
  constructor(payoutId: string) {
    super(
      `Payout ${payoutId}: the self-billed invoice is already being issued. Try again in a moment.`,
    );
    this.name = "SelfBillingInFlightError";
  }
}

type IssuanceContext = {
  input: IssueSelfBilledInvoiceInput;
  transferId: string;
  stripeAccountId: string;
};

/**
 * Orchestrates the post-Transfer self-billed-invoice issuance for one payout.
 * Loads the payout, validates preconditions, ensures the platform-buyer
 * customer, issues the invoice, flips `selfBillingStatus` to `issued`, and
 * best-effort tags the Transfer with the resulting invoice id.
 *
 * Throws on missing preconditions (no Transfer, no creator-side settlement,
 * no platform settings, etc.), on Stripe failure, and with
 * `SelfBillingInFlightError` while another call holds the payout's
 * self-billing claim. Callers translate to
 * their own error shape. Tagging failures are logged, not rethrown, since they
 * are metadata-only and must not roll back an issued invoice.
 */
export async function issueForPayout({
  payoutId,
  vatTreatment,
}: {
  payoutId: string;
  vatTreatment?: VatTreatment;
}): Promise<IssueForPayoutResult> {
  return await withSelfBillingClaim(payoutId, async () => {
    const { input, transferId, stripeAccountId } = await loadIssuanceContext(
      payoutId,
      vatTreatment,
    );
    const { stripeInvoiceId } = await issueSelfBilledInvoice(input);
    await markIssued({
      payoutId,
      transferId,
      stripeInvoiceId,
      stripeAccountId,
    });
    return { stripeInvoiceId, transferId };
  });
}

async function withSelfBillingClaim<T>(
  payoutId: string,
  run: () => Promise<T>,
): Promise<T> {
  const claimedAt = new Date();
  if (!(await claimPayoutSelfBilling(payoutId, claimedAt))) {
    if (!(await getPayoutSelfBillingState(payoutId))) {
      throw new Error(`Payout ${payoutId} not found`);
    }
    throw new SelfBillingInFlightError(payoutId);
  }
  try {
    return await run();
  } finally {
    await releasePayoutSelfBilling(payoutId, claimedAt);
  }
}

/**
 * Same preconditions as `issueForPayout`, but stops once the Stripe invoice
 * exists as a draft so it can be reviewed on the connected account. The
 * payout keeps `selfBillingStatus = "pending"` until `finalizeForPayout`.
 */
export async function draftForPayout({
  payoutId,
  vatTreatment,
}: {
  payoutId: string;
  vatTreatment?: VatTreatment;
}): Promise<IssueForPayoutResult> {
  return await withSelfBillingClaim(payoutId, async () => {
    const { input, transferId } = await loadIssuanceContext(
      payoutId,
      vatTreatment,
    );
    const draft = await createSelfBilledInvoiceDraft(input);
    return { stripeInvoiceId: draft.stripeInvoiceId, transferId };
  });
}

/** Finishes what `draftForPayout` left open: finalize, pay, flip status, tag. */
export async function finalizeForPayout({
  payoutId,
}: {
  payoutId: string;
}): Promise<IssueForPayoutResult> {
  return await withSelfBillingClaim(payoutId, () => finalizeClaimed(payoutId));
}

async function finalizeClaimed(
  payoutId: string,
): Promise<IssueForPayoutResult> {
  const payout = await getPayoutForIssuance(payoutId);
  if (!payout) {
    throw new Error(`Payout ${payoutId} not found`);
  }
  if (!payout.stripeTransferId) {
    throw new Error(
      `Payout ${payoutId} has no stripeTransferId; cannot finalize self-billed invoice`,
    );
  }
  const draft = await findSelfBilledInvoiceByPayoutId(payoutId);
  if (!draft) {
    throw new Error(`Payout ${payoutId} has no self-billed invoice draft`);
  }
  const transferId = payout.stripeTransferId;
  const { stripeInvoiceId } = await finalizeSelfBilledInvoiceDraft(draft);
  await markIssued({
    payoutId,
    transferId,
    stripeInvoiceId,
    stripeAccountId: draft.stripeAccountId,
  });
  return { stripeInvoiceId, transferId };
}

async function loadIssuanceContext(
  payoutId: string,
  vatTreatment: VatTreatment | undefined,
): Promise<IssuanceContext> {
  const payout = await getPayoutForIssuance(payoutId);
  if (!payout) {
    throw new Error(`Payout ${payoutId} not found`);
  }
  if (!payout.stripeTransferId) {
    throw new Error(
      `Payout ${payoutId} has no stripeTransferId; cannot issue self-billed invoice`,
    );
  }
  const creator = payout.lineItem?.creator;
  if (!creator?.stripeAccountId) {
    throw new Error(`Payout ${payoutId} creator has no stripeAccountId`);
  }
  const settlement =
    payout.creatorCurrencyAmount != null && payout.creatorCurrency
      ? {
          creatorCurrencyAmount: asCents(payout.creatorCurrencyAmount),
          creatorCurrency: payout.creatorCurrency,
        }
      : await backfillCreatorSettlement({
          payoutId,
          transferId: payout.stripeTransferId,
          stripeAccountId: creator.stripeAccountId,
        });
  const override =
    payout.vatTreatmentOverride && isVatTreatment(payout.vatTreatmentOverride)
      ? payout.vatTreatmentOverride
      : undefined;
  const lineItem = payout.lineItem;
  if (!lineItem) {
    throw new Error(`Payout ${payoutId} has no line item`);
  }

  const platform = await getPlatform();
  if (!platform) {
    throw new Error(
      "Platform settings missing; cannot issue self-billed invoice",
    );
  }

  const buyerCustomerId = await ensurePlatformBuyerCustomer({
    creator: {
      id: creator.id,
      stripeAccountId: creator.stripeAccountId,
      stripeBuyerCustomerId: creator.stripeBuyerCustomerId,
    },
    platform: {
      legalName: platform.legalName,
      contactEmail: platform.contactEmail,
      taxId: platform.taxId,
      taxIdType: platform.taxIdType,
      address: platform.address ?? null,
    },
  });

  return {
    transferId: payout.stripeTransferId,
    stripeAccountId: creator.stripeAccountId,
    input: {
      payout: { id: payout.id },
      campaign: {
        id: payout.campaign.id,
        referenceId: payout.campaign.referenceId,
        name: payout.campaign.name,
      },
      creator: {
        id: creator.id,
        stripeAccountId: creator.stripeAccountId,
        taxIdTypes: creator.taxIdTypes,
        taxCountry: creator.taxCountry,
      },
      lineItem: {
        description: lineItem.description,
        amountCents: settlement.creatorCurrencyAmount,
        currency: settlement.creatorCurrency,
      },
      buyerCustomerId,
      vatTreatment: vatTreatment ?? override,
    },
  };
}

async function backfillCreatorSettlement({
  payoutId,
  transferId,
  stripeAccountId,
}: {
  payoutId: string;
  transferId: string;
  stripeAccountId: string;
}): Promise<{ creatorCurrency: string; creatorCurrencyAmount: Cents }> {
  let settlement: Awaited<ReturnType<typeof readCreatorSettlement>>;
  try {
    const transfer = await getStripeTransferWithDestinationPayment(transferId);
    settlement = await readCreatorSettlement({ transfer, stripeAccountId });
  } catch (error) {
    throw new Error(
      `Payout ${payoutId} is missing creator-side settlement amount/currency; could not read the creator settlement from Stripe transfer ${transferId}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const fxFields = {
    creatorCurrency: settlement.creatorCurrency,
    creatorCurrencyAmount: settlement.creatorAmountCents,
  };
  await setPayoutCreatorSettlement(payoutId, fxFields);
  return fxFields;
}

async function markIssued({
  payoutId,
  transferId,
  stripeInvoiceId,
  stripeAccountId,
}: {
  payoutId: string;
  transferId: string;
  stripeInvoiceId: string;
  stripeAccountId: string;
}): Promise<void> {
  await setPayoutSelfBillingStatus(payoutId, "issued");

  try {
    await tagTransferWithSelfBilledInvoice({
      transferId,
      stripeInvoiceId,
      stripeAccountId,
    });
  } catch (error) {
    logger.error(
      { error, payoutId, transferId, stripeInvoiceId },
      "Failed to tag Stripe Transfer with self-billed invoice metadata",
    );
  }
}
