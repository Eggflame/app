"use server";

import { issueSelfBilledInvoice } from "@/features/creator-invoices/issue-self-billed-invoice";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import {
  setPayoutSelfBillingStatus,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { createFxQuote, isSyntheticFxQuote } from "@/features/payouts/fx-quotes";
import { releaseSinglePayoutSchema } from "@/features/payouts/schema";
import {
  createStripeTransfer,
  extractStripeTransferFields,
  getInvoiceCharge,
  isCardPayment,
} from "@/features/payouts/stripe";
import {
  brandCentsToEurCents,
  eurCentsToCreatorCents,
} from "@/features/payouts/transfer-math";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

/**
 * Release a single payout to the creator.
 *
 * Manual mode only (PRD #87 user stories #6, #7, #14, #15, #16, #22, #29, #30;
 * issue #97). Auto-mode is tracked separately in #100.
 *
 * Flow:
 *   1. Gate: Campaign.status must be `completed` and creator must still be
 *      Stripe-verified.
 *   2. FX Quote A: brand currency → EUR, used to compute the EUR Transfer
 *      amount via `Math.round` per line item.
 *   3. FX Quote B: EUR → creator currency, locked at Transfer time so the
 *      creator's landing amount is predictable; passed as `fx_quote` on
 *      the Transfer.
 *   4. Transfer: source_transaction set only for card-paid brand invoices;
 *      ACH/SEPA settle later via webhook.
 *   5. Self-billed invoice: composed via the issuance primitive (#96).
 *      `selfBillingStatus` flips to `issued` on success, `failed` if the
 *      Transfer succeeded but the invoice step blew up (this slice only
 *      records the state — the notification/Retry button lives in #99).
 *
 * Every Stripe call uses a `payoutId`-derived idempotency key, so re-running
 * the action after a partial failure is safe end-to-end.
 */
export const adminReleaseSinglePayoutAction = adminActionClient
  .inputSchema(releaseSinglePayoutSchema)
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

    if (payout.campaign.status !== "completed") {
      throw new ActionError(
        "Campaign must be marked as completed before payouts can be released",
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
    const amountCents = lineItem.amount;
    if (amountCents <= 0) {
      throw new ActionError("Payout amount must be greater than zero");
    }

    // Verify creator's Stripe account is still verified
    const stripeStatus = await getStripeAccountStatus(creator.stripeAccountId);
    if (!stripeStatus.isDetailsSubmitted || !stripeStatus.canReceivePayouts) {
      throw new ActionError(
        `Creator "${creator.organization.name}" is not verified on Stripe. Outstanding requirements: ${stripeStatus.currentlyDue.join(", ") || "account not fully configured"}`,
      );
    }

    const brandCurrency = payout.currency || payout.campaign.currency || "EUR";
    const creatorCurrency = creator.currency || "EUR";

    // ── Step 1: brand → EUR FX quote and Transfer ─────────────────
    // If the Transfer already exists (mid-retry), skip straight to the
    // self-billed invoice step. Stripe's idempotency keys mean re-issuing
    // the same call would also be safe, but skipping here saves a
    // round-trip and avoids re-locking FX rates we don't need.
    let transferId = payout.stripeTransferId;
    let fxBrandToEurId: string | null = null;
    let fxBrandToEurRate: number | null = null;
    let fxEurToCreatorId: string | null = null;
    let fxEurToCreatorRate: number | null = null;
    let eurAmountCents: number | null = null;
    let creatorAmountCents: number | null = null;

    if (!transferId) {
      const brandToEurQuote = await createFxQuote({
        fromCurrency: brandCurrency,
        toCurrency: "EUR",
        idempotencyKey: `payout-${payout.id}-fx-brand-eur`,
      });
      fxBrandToEurId = isSyntheticFxQuote(brandToEurQuote)
        ? null
        : brandToEurQuote.id;
      fxBrandToEurRate = brandToEurQuote.rate;

      eurAmountCents = brandCentsToEurCents(
        amountCents,
        brandCurrency,
        brandToEurQuote.rate,
      );

      const eurToCreatorQuote = await createFxQuote({
        fromCurrency: "EUR",
        toCurrency: creatorCurrency,
        idempotencyKey: `payout-${payout.id}-fx-eur-creator`,
      });
      fxEurToCreatorId = isSyntheticFxQuote(eurToCreatorQuote)
        ? null
        : eurToCreatorQuote.id;
      fxEurToCreatorRate = eurToCreatorQuote.rate;
      creatorAmountCents = eurCentsToCreatorCents(
        eurAmountCents,
        creatorCurrency,
        eurToCreatorQuote.rate,
      );

      // Source transaction: only when the brand-side invoice was charged
      // to a card. ACH/SEPA settle later via webhook so we omit it.
      let sourceTransactionId: string | null = null;
      const brandInvoice = await db.invoice.findFirst({
        where: { campaignId: payout.campaignId },
        orderBy: { createdAt: "desc" },
      });
      if (brandInvoice?.stripeInvoiceId) {
        try {
          const charge = await getInvoiceCharge(brandInvoice.stripeInvoiceId);
          if (charge && isCardPayment(charge)) {
            sourceTransactionId = charge.id;
          }
        } catch (error) {
          logger.warn(
            { error, payoutId, stripeInvoiceId: brandInvoice.stripeInvoiceId },
            "Could not resolve brand-invoice charge; releasing without source_transaction",
          );
        }
      }

      const transfer = await createStripeTransfer({
        eurAmountCents,
        stripeAccountId: creator.stripeAccountId,
        campaignId: payout.campaignId,
        payoutId: payout.id,
        sourceTransactionId,
        fxQuoteId: fxEurToCreatorId,
        idempotencyKey: `payout-${payout.id}`,
      });
      transferId = transfer.id;

      await updatePayoutTransfer(
        payout.id,
        transfer.id,
        extractStripeTransferFields(transfer),
        {
          brandToEurFxQuoteId: fxBrandToEurId,
          brandToEurFxRate: fxBrandToEurRate,
          eurToCreatorFxQuoteId: fxEurToCreatorId,
          eurToCreatorFxRate: fxEurToCreatorRate,
          creatorCurrency,
          creatorCurrencyAmount: creatorAmountCents,
        },
      );
    }

    // ── Step 2: self-billed invoice (idempotent end-to-end) ───────
    if (!payout.creatorInvoice) {
      const platform = await getPlatform();
      if (!platform) {
        await setPayoutSelfBillingStatus(payout.id, "failed");
        throw new ActionError(
          "Platform settings missing — cannot issue self-billed invoice",
        );
      }
      try {
        await issueSelfBilledInvoice({
          payout: { id: payout.id },
          campaign: {
            id: payout.campaign.id,
            referenceId: payout.campaign.referenceId,
            name: payout.campaign.name,
            currency: payout.campaign.currency,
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
            amount: lineItem.amount,
          },
          platform: {
            legalName: platform.legalName,
            taxId: platform.taxId,
            taxIdType: platform.taxIdType,
            address: platform.address ?? null,
          },
        });
        await setPayoutSelfBillingStatus(payout.id, "issued");
      } catch (error) {
        logger.error(
          { error, payoutId, transferId },
          "Self-billed invoice issuance failed after successful Transfer",
        );
        await setPayoutSelfBillingStatus(payout.id, "failed");
        throw new ActionError(
          "Transfer succeeded but the self-billed invoice could not be issued. The payout is marked retryable.",
        );
      }
    } else {
      // The CreatorInvoice already exists — make sure the status reflects it.
      await setPayoutSelfBillingStatus(payout.id, "issued");
    }

    logger.info(
      {
        payoutId: payout.id,
        transferId,
        campaignId: payout.campaignId,
        creatorId: creator.id,
        amountCents,
        brandCurrency,
        eurAmountCents,
        creatorCurrency,
        creatorAmountCents,
      },
      "Single payout released to creator",
    );

    await sendPayoutReleasedEmail({
      creatorId: creator.id,
      campaignName: payout.campaign.name,
      amountCents,
    });

    return {
      payoutId: payout.id,
      transferId,
      amount: amountCents,
    };
  });
