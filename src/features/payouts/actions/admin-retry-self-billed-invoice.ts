"use server";

import { issueSelfBilledInvoice } from "@/features/creator-invoices/issue-self-billed-invoice";
import { setPayoutSelfBillingStatus } from "@/features/payouts/db";
import { retrySelfBilledInvoiceSchema } from "@/features/payouts/schema";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

/**
 * Retry self-billed invoice issuance for a payout whose Transfer already
 * succeeded but whose invoice step blew up (PRD #87, issue #99, user
 * stories #17 and #18).
 *
 * Pre-conditions:
 *  - `Payout.selfBillingStatus === "failed"`
 *  - `Payout.stripeTransferId` is set (Transfer landed)
 *
 * Idempotency: the issuance primitive (#96) keys every Stripe call off
 * `payout_<id>_*`, and persists `CreatorInvoice` keyed on `payoutId`. Double
 * clicks are safe — the second call short-circuits to the existing row.
 */
export const adminRetrySelfBilledInvoiceAction = adminActionClient
  .inputSchema(retrySelfBilledInvoiceSchema)
  .action(async ({ parsedInput }) => {
    const { payoutId } = parsedInput;

    const payout = await db.payout.findUnique({
      where: { id: payoutId },
      include: {
        lineItem: {
          include: { creator: { include: { organization: true } } },
        },
        campaign: true,
        creatorInvoice: true,
      },
    });

    if (!payout) {
      throw new ActionError("Payout not found");
    }
    if (!payout.stripeTransferId) {
      throw new ActionError(
        "Cannot retry: this payout has no successful Transfer yet",
      );
    }
    if (payout.selfBillingStatus !== "failed") {
      throw new ActionError(
        `Cannot retry: self-billing status is "${payout.selfBillingStatus}", not "failed"`,
      );
    }

    const creator = payout.lineItem?.creator;
    if (!creator?.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account connected");
    }
    const lineItem = payout.lineItem;
    if (!lineItem) {
      throw new ActionError("Payout has no associated line item");
    }
    if (payout.creatorCurrencyAmount == null || !payout.creatorCurrency) {
      throw new ActionError(
        "Creator-side settlement amount/currency is missing on this payout — cannot denominate the self-billed invoice. Backfill from the Stripe Transfer's destination_payment and retry.",
      );
    }

    // Persistence-layer idempotency: if a CreatorInvoice already exists,
    // reconcile status and exit. (Possible if the previous attempt persisted
    // the invoice row but failed to flip the status — defensive only.)
    if (payout.creatorInvoice) {
      await setPayoutSelfBillingStatus(payout.id, "issued");
      logger.info(
        { payoutId },
        "Retry: CreatorInvoice already existed; reconciled status to issued",
      );
      return { payoutId, status: "issued" as const };
    }

    const platform = await getPlatform();
    if (!platform) {
      throw new ActionError(
        "Platform settings missing — cannot issue self-billed invoice",
      );
    }

    // Bump the attempt counter BEFORE calling Stripe so the new
    // idempotency keys escape Stripe's 24h cache of any prior failed
    // response. Persisted so the keys remain stable across crashes
    // within the same attempt.
    const bumped = await db.payout.update({
      where: { id: payout.id },
      data: { selfBillingAttempt: { increment: 1 } },
      select: { selfBillingAttempt: true },
    });

    try {
      await issueSelfBilledInvoice({
        payout: {
          id: payout.id,
          selfBillingAttempt: bumped.selfBillingAttempt,
        },
        campaign: {
          id: payout.campaign.id,
          referenceId: payout.campaign.referenceId,
          name: payout.campaign.name,
        },
        creator: {
          id: creator.id,
          stripeAccountId: creator.stripeAccountId,
          stripeBuyerCustomerId: creator.stripeBuyerCustomerId,
          taxId: creator.taxId,
          taxCountry: creator.taxCountry,
        },
        lineItem: {
          description: lineItem.description,
          amountCents: payout.creatorCurrencyAmount,
          currency: payout.creatorCurrency,
        },
        platform: {
          legalName: platform.legalName,
          contactEmail: platform.contactEmail,
          taxId: platform.taxId,
          taxIdType: platform.taxIdType,
          address: platform.address ?? null,
        },
      });
      await setPayoutSelfBillingStatus(payout.id, "issued");
      logger.info(
        { payoutId, transferId: payout.stripeTransferId },
        "Retry: self-billed invoice issued successfully",
      );
      return { payoutId, status: "issued" as const };
    } catch (error) {
      logger.error(
        { error, payoutId, transferId: payout.stripeTransferId },
        "Retry: self-billed invoice issuance failed again",
      );
      // Status remains "failed" — leave it untouched so the row is still
      // retryable. Surface the error to the toast.
      throw new ActionError(
        "Retry failed: the self-billed invoice could not be issued. Check Stripe and try again.",
      );
    }
  });
