// See docs/domain/self-billed-invoices.md
import { ensurePlatformBuyerCustomer } from "@/features/creators/buyer-customer";
import {
  getPayoutForIssuance,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import { tagTransferWithSelfBilledInvoice } from "@/features/payouts/stripe";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";
import { issueSelfBilledInvoice } from "./issue";
import type { VatTreatment } from "./vat-treatment";

export type IssueForPayoutResult = {
  stripeInvoiceId: string;
  transferId: string;
};

/**
 * Orchestrates the post-Transfer self-billed-invoice issuance for one payout.
 * Loads the payout, validates preconditions, ensures the platform-buyer
 * customer, issues the invoice, flips `selfBillingStatus` to `issued`, and
 * best-effort tags the Transfer with the resulting invoice id.
 *
 * Throws on missing preconditions (no Transfer, no creator-side settlement,
 * no platform settings, etc.) and on Stripe failure. Callers translate to
 * their own error shape. Tagging failures are logged, not rethrown — they
 * are metadata-only and must not roll back an issued invoice.
 */
export async function issueForPayout({
  payoutId,
  vatTreatment,
}: {
  payoutId: string;
  vatTreatment?: VatTreatment;
}): Promise<IssueForPayoutResult> {
  const payout = await getPayoutForIssuance(payoutId);
  if (!payout) {
    throw new Error(`Payout ${payoutId} not found`);
  }
  if (!payout.stripeTransferId) {
    throw new Error(
      `Payout ${payoutId} has no stripeTransferId; cannot issue self-billed invoice`,
    );
  }
  if (payout.creatorCurrencyAmount == null || !payout.creatorCurrency) {
    throw new Error(
      `Payout ${payoutId} is missing creator-side settlement amount/currency; cannot denominate the self-billed invoice`,
    );
  }
  const creator = payout.lineItem?.creator;
  if (!creator?.stripeAccountId) {
    throw new Error(`Payout ${payoutId} creator has no stripeAccountId`);
  }
  const lineItem = payout.lineItem;
  if (!lineItem) {
    throw new Error(`Payout ${payoutId} has no line item`);
  }
  const transferId = payout.stripeTransferId;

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

  const { stripeInvoiceId } = await issueSelfBilledInvoice({
    payout: { id: payout.id },
    campaign: {
      id: payout.campaign.id,
      referenceId: payout.campaign.referenceId,
      name: payout.campaign.name,
    },
    creator: {
      id: creator.id,
      stripeAccountId: creator.stripeAccountId,
      taxId: creator.taxId,
      taxCountry: creator.taxCountry,
    },
    lineItem: {
      description: lineItem.description,
      amountCents: payout.creatorCurrencyAmount,
      currency: payout.creatorCurrency,
    },
    buyerCustomerId,
    vatTreatment,
  });

  await setPayoutSelfBillingStatus(payout.id, "issued");

  try {
    await tagTransferWithSelfBilledInvoice({
      transferId,
      stripeInvoiceId,
      stripeAccountId: creator.stripeAccountId,
    });
  } catch (error) {
    logger.error(
      { error, payoutId: payout.id, transferId, stripeInvoiceId },
      "Failed to tag Stripe Transfer with self-billed invoice metadata",
    );
  }

  return { stripeInvoiceId, transferId };
}
