import { grossCents } from "@/features/campaigns/invoice-totals";
import {
  isCampaignLocked,
  lockedReleaseMessage,
} from "@/features/campaigns/lock";
import { getCreatorStripeAccount } from "@/features/creators/stripe-account";
import { claimDeliverableForRelease } from "@/features/deliverables/db";
import { getLatestInvoiceForCampaign } from "@/features/invoices/db";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  balanceShortfallText,
  computeBalanceShortfall,
} from "@/features/payouts/balance-shortfall";
import {
  getPayoutForRelease,
  getReleasedTransferTotalCents,
  recordPayoutTransferAttempt,
  recordPayoutTransferRefusal,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import {
  creatorPayoutEligibility,
  INVOICE_ADJUSTED_REASON,
  isInvoiceRefundedOrCredited,
  storedInvoiceAdjustments,
} from "@/features/payouts/eligibility";
import { recordTransferOnPayout } from "@/features/payouts/record-transfer";
import { resolveBrandSideSettlement } from "@/features/payouts/settlement";
import {
  createStripeTransfer,
  findTransferForPayout,
  getStripeAvailableBalance,
} from "@/features/payouts/stripe";
import {
  isDeterministicRefusal,
  isReplayedServerError,
  transferIdempotencyKey,
  transferKeyExpiresAfter,
} from "@/features/payouts/transfer-refusal";
import { SelfBilledInvoiceExistsError } from "@/features/self-billed-invoices/db";
import {
  issueForPayout,
  SelfBillingInFlightError,
} from "@/features/self-billed-invoices/issue-for-payout";
import { deriveVatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { describeStripeFailureOrRef, isStripeError } from "@/lib/action-errors";
import { formatDateTime } from "@/lib/format";
import { logger } from "@/lib/logger";
import { asCents, type Cents, MAX_AMOUNT_CENTS, toMajor } from "@/lib/money";

// See docs/domain/billing.md and docs/domain/self-billed-invoices.md

/**
 * `released` means the Stripe Transfer succeeded. Issuance is best-effort:
 * a Transfer-success / issuance-failure surfaces as `issuance_failed` with `selfBillingStatus = "failed"`.
 */
export type ReleasePayoutResult =
  | {
      kind: "released";
      payoutId: string;
      transferId: string;
      amountCents: Cents;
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
    }
  | {
      kind: "transfer_failed";
      payoutId: string;
      reason: string;
    };

export function hasTransfer(
  result: ReleasePayoutResult,
): result is Extract<ReleasePayoutResult, { transferId: string }> {
  return (
    result.kind === "released" ||
    result.kind === "already_released" ||
    result.kind === "issuance_failed"
  );
}

type LoadedPayout = Awaited<ReturnType<typeof loadPayoutRow>>;
type RawPayout = NonNullable<LoadedPayout>;
type RawLineItem = NonNullable<RawPayout["lineItem"]>;
type RawCreator = NonNullable<RawLineItem["creator"]>;
type ValidatedPayout = Omit<RawPayout, "lineItem"> & {
  lineItem: Omit<RawLineItem, "creator"> & {
    creator: Omit<RawCreator, "stripeAccountId"> & { stripeAccountId: string };
  };
};
type Loaded = { kind: "continue"; payout: RawPayout };
type Eligible = { kind: "continue"; payout: ValidatedPayout };
type Prepared = {
  kind: "continue";
  payout: ValidatedPayout;
  amountCents: Cents;
  /** Currency the Transfer should be created in. */
  currency: string;
  sourceTransactionId: string | null;
};
type Transferred = {
  payout: ValidatedPayout;
  transferId: string;
  amountCents: Cents | null;
  creatorAmountCents: Cents | null;
  creatorCurrency: string | null;
};

/**
 * Shared payout-release flow used by manual and auto-mode paths.
 * The Transfer is created in the same currency Stripe holds the brand-invoice
 * funds in (brand currency for held settlement currencies, EUR fallback for the
 * unmatched path). Per-line amount is `floor(received * lineItemBrandAmount / brandInvoiceTotal)`.
 * `source_transaction` is only set for card-paid brand invoices; ACH/SEPA defer until settlement.
 * Idempotency: every Stripe call uses a `payoutId`-derived key.
 */
export async function releasePayout({
  payoutId,
  allowUnpaidInvoice = false,
}: {
  payoutId: string;
  allowUnpaidInvoice?: boolean;
}): Promise<ReleasePayoutResult> {
  const loaded = await load(payoutId);
  if (loaded.kind !== "continue") return loaded;

  const gated = await checkReleaseGates(loaded, allowUnpaidInvoice);
  if (gated.kind !== "continue") return gated;

  const checked = checkPreconditions(gated);
  if (checked.kind !== "continue") return checked;

  const eligible = await checkEligibility(checked);
  if (eligible.kind !== "continue") return eligible;

  let transferred: Transferred;
  if (eligible.payout.stripeTransferId) {
    transferred = {
      payout: eligible.payout,
      transferId: eligible.payout.stripeTransferId,
      amountCents: null,
      creatorAmountCents: asCents(eligible.payout.creatorCurrencyAmount),
      creatorCurrency: eligible.payout.creatorCurrency,
    };
  } else {
    const existing = await adoptExistingTransfer(eligible);
    if (existing) {
      if ("kind" in existing) return existing;
      transferred = existing;
    } else {
      const prepared = await prepareTransfer(eligible);
      if (prepared.kind !== "continue") return prepared;
      const executed = await executeTransfer(prepared);
      if ("kind" in executed) return executed;
      transferred = executed;
    }
  }

  const issued = await issueInvoice(transferred);
  if (issued.kind !== "continue") return issued;

  return {
    kind: "released",
    payoutId: transferred.payout.id,
    transferId: transferred.transferId,
    amountCents: asCents(transferred.payout.lineItem.amount),
  };
}

function loadPayoutRow(payoutId: string) {
  return getPayoutForRelease(payoutId);
}

async function load(payoutId: string): Promise<Loaded | ReleasePayoutResult> {
  const payout = await loadPayoutRow(payoutId);
  if (!payout) {
    return { kind: "ineligible", payoutId, reason: "Payout not found" };
  }
  if (payout.stripeTransferId && payout.selfBilledInvoice) {
    return {
      kind: "already_released",
      payoutId,
      transferId: payout.stripeTransferId,
    };
  }
  return { kind: "continue", payout };
}

async function checkReleaseGates(
  loaded: Loaded,
  allowUnpaidInvoice: boolean,
): Promise<Loaded | ReleasePayoutResult> {
  const { payout } = loaded;
  if (isCampaignLocked(payout.campaign)) {
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: lockedReleaseMessage(payout.campaign),
    };
  }
  const paidInvoice = payout.campaign.invoices[0];
  if (paidInvoice?.stripeInvoiceStatus === "paid") {
    return isInvoiceRefundedOrCredited(storedInvoiceAdjustments(paidInvoice))
      ? invoiceAdjusted(payout.id)
      : loaded;
  }
  if (allowUnpaidInvoice) {
    const latestInvoice = await getLatestInvoiceForCampaign(payout.campaignId);
    if (latestInvoice?.stripeInvoiceStatus === "open") {
      return isInvoiceRefundedOrCredited(
        storedInvoiceAdjustments(latestInvoice),
      )
        ? invoiceAdjusted(payout.id)
        : loaded;
    }
  }
  return {
    kind: "deferred",
    payoutId: payout.id,
    reason: "The brand invoice must be paid before this payout can be released",
  };
}

function invoiceAdjusted(payoutId: string): ReleasePayoutResult {
  return {
    kind: "ineligible",
    payoutId,
    reason: INVOICE_ADJUSTED_REASON,
  };
}

function deliverableNotApproved(payoutId: string) {
  return {
    kind: "deferred" as const,
    payoutId,
    reason: "Deliverable must be approved before this payout can be released",
  };
}

function checkPreconditions(loaded: Loaded): Eligible | ReleasePayoutResult {
  const { payout } = loaded;
  if (!payout.lineItem) {
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: "Payout has no associated line item",
    };
  }
  if (payout.lineItem.deliverable?.status !== "approved") {
    return deliverableNotApproved(payout.id);
  }
  if (!payout.lineItem.creator?.stripeAccountId) {
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: "Creator does not have a Stripe account connected",
    };
  }
  if (payout.lineItem.amount <= 0) {
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: "Payout amount must be greater than zero",
    };
  }
  return { kind: "continue", payout: payout as ValidatedPayout };
}

async function checkEligibility(
  checked: Eligible,
): Promise<Eligible | ReleasePayoutResult> {
  const { payout } = checked;
  const creator = payout.lineItem.creator;
  const stripeAccountId = creator.stripeAccountId;

  let stripeAccount: Awaited<ReturnType<typeof getCreatorStripeAccount>>;
  try {
    stripeAccount = await getCreatorStripeAccount(stripeAccountId);
  } catch (error) {
    logger.error(
      { error, payoutId: payout.id, creatorId: creator.id },
      "Failed to verify creator Stripe account",
    );
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: `Could not verify creator "${creator.organization.name}" on Stripe`,
    };
  }

  const verdict = creatorPayoutEligibility({ creator, stripeAccount });
  if (!verdict.eligible) {
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: verdict.reason,
    };
  }

  return checked;
}

async function prepareTransfer(
  eligible: Eligible,
): Promise<Prepared | ReleasePayoutResult> {
  const { payout } = eligible;
  const brandCurrency = payout.currency || payout.campaign.currency || "EUR";

  const settlement = await resolveBrandSideSettlement({
    payoutId: payout.id,
    campaignId: payout.campaignId,
    brandCurrency,
    lineItemBrandAmountCents: grossCents(
      asCents(payout.lineItem.amount),
      deriveVatTreatment(payout.lineItem.creator),
    ),
  });
  if (settlement.kind !== "resolved") {
    return {
      kind: settlement.kind,
      payoutId: payout.id,
      reason: settlement.reason,
    };
  }
  if (settlement.amountCents > MAX_AMOUNT_CENTS) {
    return {
      kind: "ineligible",
      payoutId: payout.id,
      reason: `Payout amount can be at most ${toMajor(MAX_AMOUNT_CENTS).toLocaleString("en-US")}`,
    };
  }

  return {
    kind: "continue",
    payout,
    amountCents: settlement.amountCents,
    currency: settlement.currency,
    sourceTransactionId: await tieToChargeIfItFits({
      payoutId: payout.id,
      campaignId: payout.campaignId,
      amountCents: settlement.amountCents,
      currency: settlement.currency,
      sourceTransactionId: settlement.sourceTransactionId,
      sourceAmountCents: settlement.sourceAmountCents,
    }),
  };
}

/**
 * Stripe refuses a Transfer tied to a charge once the tied Transfers add up to
 * more than the charge. A payout that would cross that line is paid from the
 * platform balance instead. See docs/domain/billing.md § Release flow.
 */
export async function tieToChargeIfItFits({
  payoutId,
  campaignId,
  amountCents,
  currency,
  sourceTransactionId,
  sourceAmountCents,
}: {
  payoutId: string;
  campaignId: string;
  amountCents: Cents;
  currency: string;
  sourceTransactionId: string | null;
  sourceAmountCents: Cents | null | undefined;
}): Promise<string | null> {
  if (!sourceTransactionId || sourceAmountCents == null) {
    return sourceTransactionId;
  }
  const releasedCents = await getReleasedTransferTotalCents({
    campaignId,
    currency,
    excludePayoutId: payoutId,
  });
  return releasedCents + amountCents > sourceAmountCents
    ? null
    : sourceTransactionId;
}

/**
 * A payout with a recorded attempt may have a Transfer on Stripe that never
 * reached the database, and its idempotency key may have expired. Look before
 * creating. See docs/domain/billing.md § Release flow.
 */
async function adoptExistingTransfer(
  eligible: Eligible,
): Promise<Transferred | ReleasePayoutResult | null> {
  const { payout } = eligible;
  if (!payout.transferAttemptedAt) return null;
  const stripeAccountId = payout.lineItem.creator.stripeAccountId;

  let transfer: Awaited<ReturnType<typeof findTransferForPayout>>;
  try {
    transfer = await findTransferForPayout({
      destination: stripeAccountId,
      payoutId: payout.id,
      attemptedAt: payout.transferAttemptedAt,
    });
  } catch (error) {
    if (!isStripeError(error)) throw error;
    const { ref, message } = describeStripeFailureOrRef(
      error,
      "Looking up an earlier Stripe Transfer failed",
    );
    logger.error(
      { error, ref, payoutId: payout.id, stripeAccountId },
      "Looking up an earlier Stripe Transfer failed",
    );
    return { kind: "transfer_failed", payoutId: payout.id, reason: message };
  }
  if (!transfer) return null;

  logger.warn(
    { payoutId: payout.id, transferId: transfer.id, stripeAccountId },
    "Linked a Stripe Transfer from an earlier attempt that was never recorded",
  );
  return await recordTransfer({ payout, transfer, amountCents: null });
}

function isSourceAmountRefusal(error: {
  type: string;
  message?: string;
}): boolean {
  return (
    error.type === "StripeInvalidRequestError" &&
    /must not exceed the source amount/i.test(error.message ?? "")
  );
}

async function executeTransfer(
  prepared: Prepared,
): Promise<
  | Transferred
  | Extract<ReleasePayoutResult, { kind: "transfer_failed" | "deferred" }>
> {
  const { payout, amountCents, currency, sourceTransactionId } = prepared;
  const creator = payout.lineItem.creator;
  const stripeAccountId = creator.stripeAccountId;
  const refusals = payout.transferRefusals ?? 0;

  if (!(await claimDeliverableForRelease(payout.lineItem.id))) {
    return deliverableNotApproved(payout.id);
  }
  await recordPayoutTransferAttempt(payout.id);

  let transfer: Awaited<ReturnType<typeof createStripeTransfer>>;
  try {
    transfer = await createStripeTransfer({
      amountCents,
      currency,
      stripeAccountId,
      campaignId: payout.campaignId,
      payoutId: payout.id,
      sourceTransactionId,
      idempotencyKey: transferIdempotencyKey(payout.id, refusals),
    });
  } catch (error) {
    if (!isStripeError(error)) throw error;
    if (isReplayedServerError(error)) {
      return await waitForStripeKey(payout, refusals, error);
    }
    const refused = isDeterministicRefusal(error);
    if (refused) {
      await recordPayoutTransferRefusal(payout.id, refusals);
    }
    if (refused && isSourceAmountRefusal(error)) {
      logger.warn(
        {
          error,
          payoutId: payout.id,
          amountCents,
          currency,
          sourceTransactionId,
        },
        "Stripe Transfer refused: it would exceed the source charge. The next attempt is paid from the platform balance",
      );
      return {
        kind: "transfer_failed",
        payoutId: payout.id,
        reason:
          "Stripe refused the transfer because it exceeds the card charge. Retry the release: it will be paid from the platform balance",
      };
    }
    if (refused && error.code === "balance_insufficient") {
      const availableCents = await getStripeAvailableBalance(currency);
      const shortfall = computeBalanceShortfall({
        availableCents,
        neededCents: amountCents,
        currency,
      }) ?? { availableCents, shortfallCents: amountCents, currency };
      const reason = balanceShortfallText(
        shortfall,
        payout.campaign.invoices[0]?.fundsAvailableAt ?? null,
      );
      logger.warn(
        {
          error,
          payoutId: payout.id,
          amountCents,
          currency,
          stripeAccountId,
        },
        "Stripe Transfer deferred: platform balance insufficient",
      );
      return { kind: "deferred", payoutId: payout.id, reason };
    }
    const { ref, message } = describeStripeFailureOrRef(
      error,
      "Stripe Transfer creation failed",
      refused ? error.message : undefined,
    );
    logger.error(
      {
        error,
        ref,
        payoutId: payout.id,
        amountCents,
        currency,
        stripeAccountId,
      },
      "Stripe Transfer creation failed",
    );
    return {
      kind: "transfer_failed",
      payoutId: payout.id,
      reason: message,
    };
  }

  return await recordTransfer({ payout, transfer, amountCents });
}

async function waitForStripeKey(
  payout: ValidatedPayout,
  refusals: number,
  error: unknown,
): Promise<Extract<ReleasePayoutResult, { kind: "deferred" }>> {
  const stored = await getPayoutForRelease(payout.id);
  const retryAfter = transferKeyExpiresAfter({
    keyUsedAt: stored?.transferKeyUsedAt ?? payout.transferKeyUsedAt,
    attemptedAt: stored?.transferAttemptedAt ?? payout.transferAttemptedAt,
    refusals,
    now: new Date(),
  });
  logger.warn(
    { error, payoutId: payout.id, retryAfter },
    "Stripe Transfer waiting: Stripe replays a server error on this idempotency key",
  );
  return {
    kind: "deferred",
    payoutId: payout.id,
    reason: `The transfer is waiting for Stripe. Stripe answered it with a server error and gives the same answer until ${formatDateTime(retryAfter, { timeZoneName: "short" })}. Retry the release after that time. No transfer is sent twice.`,
  };
}

async function recordTransfer({
  payout,
  transfer,
  amountCents,
}: {
  payout: ValidatedPayout;
  transfer: Awaited<ReturnType<typeof createStripeTransfer>>;
  amountCents: Cents | null;
}): Promise<Transferred> {
  const { creatorAmountCents, creatorCurrency } = await recordTransferOnPayout({
    payoutId: payout.id,
    stripeAccountId: payout.lineItem.creator.stripeAccountId,
    transfer,
  });

  return {
    payout,
    transferId: transfer.id,
    amountCents,
    creatorAmountCents,
    creatorCurrency,
  };
}

async function issueInvoice(
  transferred: Transferred,
): Promise<{ kind: "continue" } | ReleasePayoutResult> {
  const { payout, transferId } = transferred;

  try {
    await issueForPayout({ payoutId: payout.id });
    return { kind: "continue" };
  } catch (error) {
    if (
      error instanceof SelfBilledInvoiceExistsError ||
      error instanceof SelfBillingInFlightError
    ) {
      logger.info(
        { payoutId: payout.id, transferId },
        "Self-billed invoice already started by an overlapping release",
      );
      return { kind: "already_released", payoutId: payout.id, transferId };
    }
    logger.error(
      { error, payoutId: payout.id, transferId },
      "Self-billed invoice issuance failed after successful Transfer",
    );
    return markIssuanceFailed(
      payout,
      transferId,
      "Self-billed invoice issuance failed",
      "Transfer succeeded but the self-billed invoice could not be issued. The payout is marked retryable.",
    );
  }
}

async function markIssuanceFailed(
  payout: NonNullable<LoadedPayout>,
  transferId: string,
  adminReason: string,
  resultReason: string,
): Promise<ReleasePayoutResult> {
  await setPayoutSelfBillingStatus(payout.id, "failed");
  await emitAdminEvent({
    type: "self_billing_failed",
    title: `Self-billed invoice issuance failed for ${payout.campaign.name}`,
    body: `${adminReason}. The Transfer succeeded; the payout is marked retryable.`,
    entity: "payout",
    entityId: payout.id,
  });
  return {
    kind: "issuance_failed",
    payoutId: payout.id,
    transferId,
    reason: resultReason,
  };
}

/**
 * Pretty-prints a `ReleasePayoutResult` to the logger. Lives next to the result
 * type so the switch stays exhaustive in one place; shared by every auto-release
 * caller (currently `reconcileCampaign`).
 */
export function logReleaseResult(
  result: ReleasePayoutResult,
  campaignId: string,
) {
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
    case "transfer_failed":
      logger.error(
        { payoutId: result.payoutId, reason: result.reason },
        "Auto-release: Stripe Transfer creation failed",
      );
      break;
  }
}
