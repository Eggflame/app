import { isCreatorEligibleForSelfBilling } from "@/features/creator-invoices/eligibility";
import { issueSelfBilledInvoice } from "@/features/creator-invoices/issue-self-billed-invoice";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { deriveStripeVerified } from "@/features/creators/stripe-verified";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  setPayoutSelfBillingStatus,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import {
  createStripeTransfer,
  extractStripeTransferFields,
  getBrandInvoiceEurSettlement,
  getInvoiceCharge,
  isCardPayment,
} from "@/features/payouts/stripe";
import { proportionalEurSplit } from "@/features/payouts/transfer-math";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Outcome of a payout release attempt. Both manual and auto callers consume
 * this — manual translates non-success outcomes into ActionErrors; auto logs
 * them and moves to the next payout in the loop.
 *
 * `kind === "released"` always means the Stripe Transfer succeeded. Self-billed
 * invoice issuance is best-effort: a Transfer-success / issuance-failure ends
 * up as `kind: "issuance_failed"` with `selfBillingStatus = "failed"` persisted
 * and an admin notification emitted via `emitAdminEvent`.
 */
export type ReleasePayoutResult =
  | {
      kind: "released";
      payoutId: string;
      transferId: string;
      amountCents: number;
    }
  | {
      kind: "deferred";
      payoutId: string;
      reason: string;
    }
  | {
      kind: "ineligible";
      payoutId: string;
      reason: string;
    }
  | {
      kind: "already_released";
      payoutId: string;
      transferId: string;
    }
  | {
      kind: "issuance_failed";
      payoutId: string;
      transferId: string;
      reason: string;
    };

/**
 * Shared payout-release core used by both the manual server action
 * (`adminReleaseSinglePayoutAction`) and the auto-mode webhook loop
 * (`handleInvoicePaid`) plus the campaign-completed sweep
 * (`releaseAutoPayoutsForCampaign`).
 *
 * Eligibility gates (identical for both paths):
 *   - Payout exists and has not already been released.
 *   - Campaign is `completed`. Auto-mode treats this as a deferral (the
 *     campaign-completed sweep retries later); manual-mode surfaces it as
 *     an error.
 *   - Creator has a Stripe Connect account and that account is currently
 *     verified (`getStripeAccountStatus`).
 *   - Creator passes `isCreatorEligibleForSelfBilling` (self-billing agreed,
 *     tax country present).
 *   - Line item amount is positive.
 *
 * Money path (identical for both):
 *   1. Resolve the brand-side invoice's EUR settlement. EUR brands skip the
 *      BalanceTransaction lookup (`eurReceived === brandInvoiceTotal`); non-EUR
 *      brands read the EUR-cents credited and the rate Stripe applied from
 *      the brand-invoice charge's `balance_transaction`. If the brand
 *      BalanceTransaction is not yet available (ACH/SEPA still settling),
 *      release defers.
 *   2. Per-line EUR = `round(eurReceived × lineItemBrandAmount / brandInvoiceTotal)`.
 *   3. Stripe Transfer in EUR with `expand: ['destination_payment']` and
 *      `source_transaction` only for card-paid brand invoices.
 *   4. Read back what Stripe credited on the creator's connected account
 *      (currency, amount, applied rate) via `readCreatorSettlement`.
 *   5. `issueSelfBilledInvoice` — flips `selfBillingStatus` to `issued`, or
 *      `failed` (with admin notification) on issuance error after a
 *      successful Transfer.
 *
 * Idempotency: every Stripe call uses a `payoutId`-derived key. Re-running
 * after a partial failure never duplicates a Transfer or CreatorInvoice.
 */
export async function releasePayoutCore({
  payoutId,
}: {
  payoutId: string;
}): Promise<ReleasePayoutResult> {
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
    return {
      kind: "ineligible",
      payoutId,
      reason: "Payout not found",
    };
  }

  if (payout.stripeTransferId && payout.creatorInvoice) {
    return {
      kind: "already_released",
      payoutId,
      transferId: payout.stripeTransferId,
    };
  }

  if (payout.campaign.status !== "completed") {
    return {
      kind: "deferred",
      payoutId,
      reason:
        "Campaign must be marked as completed before payouts can be released",
    };
  }

  const creator = payout.lineItem?.creator;
  if (!creator?.stripeAccountId) {
    return {
      kind: "ineligible",
      payoutId,
      reason: "Creator does not have a Stripe account connected",
    };
  }

  const lineItem = payout.lineItem;
  if (!lineItem) {
    return {
      kind: "ineligible",
      payoutId,
      reason: "Payout has no associated line item",
    };
  }
  const amountCents = lineItem.amount;
  if (amountCents <= 0) {
    return {
      kind: "ineligible",
      payoutId,
      reason: "Payout amount must be greater than zero",
    };
  }

  // Verify creator's Stripe account is still verified.
  let stripeStatus: Awaited<ReturnType<typeof getStripeAccountStatus>>;
  try {
    stripeStatus = await getStripeAccountStatus(creator.stripeAccountId);
  } catch (error) {
    logger.error(
      { error, payoutId, creatorId: creator.id },
      "Failed to verify creator Stripe account",
    );
    return {
      kind: "ineligible",
      payoutId,
      reason: `Could not verify creator "${creator.organization.name}" on Stripe`,
    };
  }
  if (!deriveStripeVerified(stripeStatus)) {
    return {
      kind: "ineligible",
      payoutId,
      reason: `Creator "${creator.organization.name}" is not verified on Stripe. Outstanding requirements: ${stripeStatus.currentlyDue.join(", ") || "account not fully configured"}`,
    };
  }

  const eligibility = isCreatorEligibleForSelfBilling({
    stripeAccountId: creator.stripeAccountId,
    selfBillingAgreedAt: creator.selfBillingAgreedAt,
    taxCountry: creator.taxCountry,
  });
  if (!eligibility.eligible) {
    return {
      kind: "ineligible",
      payoutId,
      reason: eligibility.reason,
    };
  }

  const brandCurrency = (
    payout.currency ||
    payout.campaign.currency ||
    "EUR"
  ).toUpperCase();

  // ── Step 1: brand-invoice EUR settlement + Transfer ──────────────
  // If the Transfer already exists (mid-retry), skip straight to the
  // self-billed invoice step. Stripe's idempotency keys mean re-issuing
  // the same call would also be safe, but skipping here saves a round-trip.
  let transferId = payout.stripeTransferId;
  let eurAmountCents: number | null = null;
  let brandToEurFxRate: number | null = null;
  let creatorAmountCents: number | null = payout.creatorCurrencyAmount;
  let creatorCurrency: string | null = payout.creatorCurrency;

  if (!transferId) {
    // Find the brand-side invoice and its charge. We need both the EUR
    // settlement (for non-EUR brands) and the charge id (for the
    // source_transaction rule on card-paid invoices).
    const brandInvoice = await db.invoice.findFirst({
      where: { campaignId: payout.campaignId },
      orderBy: { createdAt: "desc" },
    });
    if (!brandInvoice?.stripeInvoiceId) {
      return {
        kind: "deferred",
        payoutId,
        reason: "Brand-side Stripe invoice not yet available",
      };
    }

    // Compute EUR received from the brand. EUR brands skip the lookup
    // entirely: nothing was converted, the EUR received equals the brand
    // invoice total (which equals the sum of brand-currency line items).
    const brandInvoiceTotal = await db.campaignLineItem
      .aggregate({
        where: { campaignId: payout.campaignId },
        _sum: { amount: true },
      })
      .then((agg) => agg._sum.amount ?? 0);

    if (brandInvoiceTotal <= 0) {
      return {
        kind: "ineligible",
        payoutId,
        reason: "Campaign has no positive line-item total",
      };
    }

    let eurReceivedCents: number;
    if (brandCurrency === "EUR") {
      eurReceivedCents = brandInvoiceTotal;
      brandToEurFxRate = 1;
    } else {
      let settlement: Awaited<ReturnType<typeof getBrandInvoiceEurSettlement>>;
      try {
        settlement = await getBrandInvoiceEurSettlement(
          brandInvoice.stripeInvoiceId,
        );
      } catch (error) {
        logger.error(
          { error, payoutId, stripeInvoiceId: brandInvoice.stripeInvoiceId },
          "Failed to read brand-invoice EUR settlement",
        );
        return {
          kind: "deferred",
          payoutId,
          reason: "Could not read brand-invoice settlement from Stripe",
        };
      }
      if (!settlement) {
        return {
          kind: "deferred",
          payoutId,
          reason:
            "Brand-invoice charge has not settled yet — retry once the BalanceTransaction is available",
        };
      }
      eurReceivedCents = settlement.eurReceivedCents;
      brandToEurFxRate = settlement.exchangeRate;
    }

    eurAmountCents = proportionalEurSplit({
      eurReceivedCents,
      brandInvoiceTotalCents: brandInvoiceTotal,
      lineItemBrandAmountCents: amountCents,
    });

    // Source transaction: only when the brand-side invoice was charged
    // to a card. ACH/SEPA settle later via webhook so we omit it.
    let sourceTransactionId: string | null = null;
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

    const transfer = await createStripeTransfer({
      eurAmountCents,
      stripeAccountId: creator.stripeAccountId,
      campaignId: payout.campaignId,
      payoutId: payout.id,
      sourceTransactionId,
      idempotencyKey: `payout-${payout.id}`,
    });
    transferId = transfer.id;

    // Read back what Stripe credited on the creator's side post-FX.
    try {
      const settlement = await readCreatorSettlement({
        transfer,
        stripeAccountId: creator.stripeAccountId,
      });
      creatorAmountCents = settlement.creatorAmountCents;
      creatorCurrency = settlement.creatorCurrency;
    } catch (error) {
      // Persist what we have; the Transfer succeeded. Settlement reader
      // failure is non-fatal here — admins can backfill if needed.
      logger.warn(
        { error, payoutId, transferId },
        "Could not read creator settlement after successful Transfer",
      );
    }

    await updatePayoutTransfer(
      payout.id,
      transfer.id,
      extractStripeTransferFields(transfer),
      {
        brandToEurFxRate,
        creatorCurrency,
        creatorCurrencyAmount: creatorAmountCents,
      },
    );
  }

  // ── Step 2: self-billed invoice (idempotent end-to-end) ───────
  if (!payout.creatorInvoice) {
    // The self-billed invoice is denominated in the creator's settlement
    // currency. Both fields are populated by the Transfer step above; for a
    // mid-retry where the Transfer landed previously but issuance failed,
    // they're loaded from the Payout row at the top of this function.
    if (creatorAmountCents == null || !creatorCurrency) {
      await setPayoutSelfBillingStatus(payout.id, "failed");
      await emitSelfBillingFailed({
        payoutId: payout.id,
        campaignName: payout.campaign.name,
        reason: "Creator-side settlement amount/currency unknown",
      });
      return {
        kind: "issuance_failed",
        payoutId: payout.id,
        transferId,
        reason:
          "Creator-side settlement amount/currency unknown — cannot denominate the self-billed invoice",
      };
    }

    const platform = await getPlatform();
    if (!platform) {
      await setPayoutSelfBillingStatus(payout.id, "failed");
      await emitSelfBillingFailed({
        payoutId: payout.id,
        campaignName: payout.campaign.name,
        reason: "Platform settings missing",
      });
      return {
        kind: "issuance_failed",
        payoutId: payout.id,
        transferId,
        reason: "Platform settings missing — cannot issue self-billed invoice",
      };
    }
    try {
      await issueSelfBilledInvoice({
        payout: {
          id: payout.id,
          selfBillingAttempt: payout.selfBillingAttempt,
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
          amountCents: creatorAmountCents,
          currency: creatorCurrency,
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
    } catch (error) {
      logger.error(
        { error, payoutId, transferId },
        "Self-billed invoice issuance failed after successful Transfer",
      );
      await setPayoutSelfBillingStatus(payout.id, "failed");
      await emitSelfBillingFailed({
        payoutId: payout.id,
        campaignName: payout.campaign.name,
        reason: "Self-billed invoice issuance failed",
      });
      return {
        kind: "issuance_failed",
        payoutId: payout.id,
        transferId,
        reason:
          "Transfer succeeded but the self-billed invoice could not be issued. The payout is marked retryable.",
      };
    }
  } else {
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
    "Payout released to creator",
  );

  await sendPayoutReleasedEmail({
    creatorId: creator.id,
    campaignName: payout.campaign.name,
    payoutId: payout.id,
    creatorAmountCents,
    creatorCurrency,
    fallbackEurAmountCents:
      eurAmountCents ?? payout.stripeTransferAmount ?? amountCents,
  });

  return {
    kind: "released",
    payoutId: payout.id,
    transferId,
    amountCents,
  };
}

/**
 * Auto-mode bulk trigger: release every pending payout for a campaign
 * whose creator is on `payoutMode: "auto"`. Used by both the
 * `invoice.paid` webhook and the campaign-status `completed` sweep.
 *
 * Each payout goes through the SAME `releasePayoutCore` as manual mode:
 * same eligibility gates, same FX/Transfer/self-billed-invoice flow, same
 * failure-notification surface. Outcomes are logged but never thrown — a
 * single failing payout must not block the rest of the loop.
 */
export async function releaseAutoPayoutsForCampaign(
  campaignId: string,
): Promise<ReleasePayoutResult[]> {
  const payouts = await db.payout.findMany({
    where: { campaignId, stripeTransferId: null },
    include: {
      lineItem: {
        select: {
          id: true,
          creator: { select: { id: true, payoutMode: true } },
        },
      },
    },
  });

  if (payouts.length === 0) {
    logger.info({ campaignId }, "No pending payouts to auto-release");
    return [];
  }

  const results: ReleasePayoutResult[] = [];
  for (const payout of payouts) {
    const creator = payout.lineItem?.creator;
    if (!creator) {
      logger.warn(
        { payoutId: payout.id },
        "Skipping payout: no creator on line item",
      );
      continue;
    }
    if (creator.payoutMode !== "auto") {
      logger.info(
        { payoutId: payout.id, creatorId: creator.id },
        "Skipping payout: creator payoutMode is manual",
      );
      continue;
    }

    try {
      const result = await releasePayoutCore({ payoutId: payout.id });
      results.push(result);
      switch (result.kind) {
        case "released":
          logger.info(
            {
              payoutId: result.payoutId,
              transferId: result.transferId,
              campaignId,
            },
            "Automatic payout released to creator",
          );
          break;
        case "already_released":
          logger.info(
            { payoutId: result.payoutId },
            "Auto-release skipped: payout already released",
          );
          break;
        case "deferred":
          logger.info(
            { payoutId: result.payoutId, reason: result.reason },
            "Auto-release deferred",
          );
          break;
        case "ineligible":
          logger.warn(
            { payoutId: result.payoutId, reason: result.reason },
            "Auto-release skipped: payout ineligible",
          );
          break;
        case "issuance_failed":
          logger.error(
            {
              payoutId: result.payoutId,
              transferId: result.transferId,
              reason: result.reason,
            },
            "Auto-release: Transfer succeeded but self-billed invoice issuance failed",
          );
          break;
      }
    } catch (error) {
      logger.error(
        { error, payoutId: payout.id, campaignId },
        "Auto-release threw unexpectedly; continuing with remaining payouts",
      );
    }
  }
  return results;
}

async function emitSelfBillingFailed({
  payoutId,
  campaignName,
  reason,
}: {
  payoutId: string;
  campaignName: string;
  reason: string;
}) {
  await emitAdminEvent({
    type: "self_billing_failed",
    title: `Self-billed invoice issuance failed for ${campaignName}`,
    body: `${reason}. The Transfer succeeded; the payout is marked retryable.`,
    entity: "payout",
    entityId: payoutId,
  });
}
