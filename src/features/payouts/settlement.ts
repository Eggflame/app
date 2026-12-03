// See docs/domain/billing.md § Settlement math
import type Stripe from "stripe";
import { getCampaignLineItemsForInvoiceTotals } from "@/features/campaigns/db";
import {
  campaignInvoiceTotals,
  invoiceLineFromLineItem,
} from "@/features/campaigns/invoice-totals";
import { getLatestInvoiceForCampaign } from "@/features/invoices/db";
import { isStripeHeldSettlementCurrency } from "@/features/payouts/settlement-currency";
import {
  getStripeBalanceTransaction,
  getStripeChargeWithBalanceTransaction,
  getStripeInvoiceWithPayments,
} from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";

/**
 * Brand-side settlement: everything we need to know *before* creating the
 * Stripe Transfer. Resolves the per-payout amount in the settlement currency
 * and whether we can pin the Transfer to a card charge via `source_transaction`.
 *
 * Matched-currency path (brand currency ∈ {EUR, USD}): no BalanceTransaction
 * lookup; `received == brandInvoiceTotal`, the proportional split degenerates
 * to `lineItemBrandAmount`, and the Transfer is created in the brand currency.
 *
 * Unmatched path (e.g. GBP brand): Stripe converts to EUR on the platform
 * balance; read the BalanceTransaction to learn what was actually received and
 * create the Transfer in EUR.
 *
 * Returns a tagged union so the orchestrator can map deferred/ineligible
 * states to its own `ReleasePayoutResult` shape without re-implementing the
 * decision tree.
 */
export type BrandSideSettlement =
  | {
      kind: "resolved";
      amountCents: number;
      /** Currency the Transfer should be created in (the settlement currency). */
      currency: string;
      sourceTransactionId: string | null;
      /** Charge amount in `currency`, the ceiling for transfers tied to the charge. Null without a source. */
      sourceAmountCents: number | null;
    }
  | { kind: "deferred"; reason: string }
  | { kind: "ineligible"; reason: string };

export async function resolveBrandSideSettlement({
  payoutId,
  campaignId,
  brandCurrency,
  lineItemBrandAmountCents,
}: {
  payoutId: string;
  campaignId: string;
  brandCurrency: string;
  lineItemBrandAmountCents: number;
}): Promise<BrandSideSettlement> {
  const brandInvoice = await getLatestInvoiceForCampaign(campaignId);
  if (!brandInvoice?.stripeInvoiceId) {
    return {
      kind: "deferred",
      reason: "Brand-side Stripe invoice not yet available",
    };
  }

  // Must match the brand-side Stripe invoice composition in
  // `checkPreconditions`, which excludes creator VAT, or the platform-fee
  // portion of the received amount would be misattributed to creators.
  const campaignData = await getCampaignLineItemsForInvoiceTotals(campaignId);
  const brandInvoiceTotal = campaignInvoiceTotals({
    lines: (campaignData?.lineItems ?? []).map(invoiceLineFromLineItem),
    platformFeeAmount: campaignData?.platformFeeAmount ?? 0,
  }).total;

  if (brandInvoiceTotal <= 0) {
    return {
      kind: "ineligible",
      reason: "Campaign has no positive brand-invoice total",
    };
  }

  const brandCurrencyUpper = brandCurrency.toUpperCase();
  const invoicePaid = brandInvoice.stripeInvoiceStatus === "paid";
  let receivedCents: number;
  let settlementCurrency: string;
  if (isStripeHeldSettlementCurrency(brandCurrencyUpper)) {
    receivedCents = brandInvoiceTotal;
    settlementCurrency = brandCurrencyUpper;
  } else if (!invoicePaid) {
    return {
      kind: "deferred",
      reason: `The brand invoice is in ${brandCurrencyUpper}, which Stripe converts when the brand pays. The payout amount is unknown until then, so this payout cannot be released early`,
    };
  } else {
    let settlement: Awaited<ReturnType<typeof readBrandInvoiceSettlement>>;
    try {
      settlement = await readBrandInvoiceSettlement(
        brandInvoice.stripeInvoiceId,
      );
    } catch (error) {
      logger.error(
        { error, payoutId, stripeInvoiceId: brandInvoice.stripeInvoiceId },
        "Failed to read brand-invoice settlement",
      );
      return {
        kind: "deferred",
        reason: "Could not read brand-invoice settlement from Stripe",
      };
    }
    if (!settlement) {
      return {
        kind: "deferred",
        reason:
          "Brand-invoice charge has not settled yet. Retry once the BalanceTransaction is available",
      };
    }
    receivedCents = settlement.receivedCents;
    settlementCurrency = settlement.currency;
  }

  const amountCents = proportionalSplit({
    receivedCents,
    brandInvoiceTotalCents: brandInvoiceTotal,
    lineItemBrandAmountCents,
  });

  if (amountCents <= 0) {
    return {
      kind: "ineligible",
      reason: "The share of the received amount for this payout is 0",
    };
  }

  // `source_transaction` only when the brand-side invoice was charged to a card;
  // ACH/SEPA settle later via webhook, so we defer pinning the Transfer to a charge.
  let sourceTransactionId: string | null = null;
  let sourceAmountCents: number | null = null;
  try {
    const charge = invoicePaid
      ? await readInvoiceCharge(brandInvoice.stripeInvoiceId)
      : null;
    if (charge && isCardPayment(charge)) {
      sourceTransactionId = charge.id;
      const chargeBalanceTransaction =
        await resolveChargeBalanceTransaction(charge);
      sourceAmountCents = chargeBalanceTransaction?.amount ?? charge.amount;
    }
  } catch (error) {
    logger.warn(
      { error, payoutId, stripeInvoiceId: brandInvoice.stripeInvoiceId },
      "Could not resolve brand-invoice charge; releasing without source_transaction",
    );
  }

  return {
    kind: "resolved",
    amountCents,
    currency: settlementCurrency,
    sourceTransactionId,
    sourceAmountCents,
  };
}

/**
 * Reads what Stripe credited on the creator's connected account post-FX.
 * Requires the Transfer to have been created with `expand: ['destination_payment']`.
 * BalanceTransaction is fetched with `stripeAccount` because it lives on the destination account.
 */
export async function readCreatorSettlement({
  transfer,
  stripeAccountId,
}: {
  transfer: Stripe.Transfer;
  stripeAccountId: string;
}): Promise<{
  creatorAmountCents: number;
  creatorCurrency: string;
  exchangeRate: number;
}> {
  const dest = transfer.destination_payment;
  if (!dest || typeof dest === "string") {
    throw new Error(
      `Transfer ${transfer.id} is missing an expanded destination_payment`,
    );
  }
  const creatorCurrency = dest.currency;
  const creatorAmountCents = dest.amount;

  // `exchange_rate` is null when no conversion happened (same-currency creators).
  const btRef = (
    dest as unknown as {
      balance_transaction?: Stripe.BalanceTransaction | string | null;
    }
  ).balance_transaction;
  let exchangeRate = 1;
  if (typeof btRef === "string") {
    const bt = await getStripeBalanceTransaction(btRef, {
      stripeAccountId,
    });
    exchangeRate = bt.exchange_rate ?? 1;
  } else if (btRef) {
    exchangeRate = btRef.exchange_rate ?? 1;
  }

  return {
    creatorAmountCents,
    creatorCurrency,
    exchangeRate,
  };
}

/**
 * Per-line-item amount = floor(received * lineItemBrandAmount / brandInvoiceTotal).
 * Each payout is released on its own, so rounding down is what keeps the parts
 * from adding up to more than was received; the leftover cents stay on the
 * platform balance.
 */
export function proportionalSplit({
  receivedCents,
  brandInvoiceTotalCents,
  lineItemBrandAmountCents,
}: {
  receivedCents: number;
  brandInvoiceTotalCents: number;
  lineItemBrandAmountCents: number;
}): number {
  if (
    !Number.isSafeInteger(receivedCents) ||
    !Number.isSafeInteger(brandInvoiceTotalCents) ||
    !Number.isSafeInteger(lineItemBrandAmountCents)
  ) {
    throw new Error("proportionalSplit: amounts must be integer cents");
  }
  if (brandInvoiceTotalCents <= 0) {
    throw new Error(
      `proportionalSplit: brandInvoiceTotalCents must be > 0, got ${brandInvoiceTotalCents}`,
    );
  }
  if (lineItemBrandAmountCents < 0 || receivedCents < 0) {
    throw new Error("proportionalSplit: negative amount");
  }
  return Number(
    (BigInt(receivedCents) * BigInt(lineItemBrandAmountCents)) /
      BigInt(brandInvoiceTotalCents),
  );
}

function isCardPayment(charge: Stripe.Charge | null | undefined): boolean {
  if (!charge) return false;
  const type = charge.payment_method_details?.type;
  return type === "card" || type === "card_present";
}

async function readInvoiceCharge(
  stripeInvoiceId: string,
): Promise<Stripe.Charge | null> {
  // The 2025-03-31.basil API removed `invoice.charge` / `invoice.payment_intent`
  // in favour of `invoice.payments` (an InvoicePayment list). The charge id is
  // reached via the InvoicePayment's PaymentIntent.latest_charge, or directly
  // via InvoicePayment.payment.charge for legacy non-PI payments.
  const invoice = await getStripeInvoiceWithPayments(stripeInvoiceId);
  const chargeId = extractLatestChargeId(invoice.payments);
  if (!chargeId) return null;
  return await getStripeChargeWithBalanceTransaction(chargeId);
}

function extractLatestChargeId(
  payments: Stripe.ApiList<Stripe.InvoicePayment> | undefined,
): string | null {
  const entries = payments?.data ?? [];
  if (entries.length === 0) return null;
  const preferred =
    entries.find((e) => e.is_default && e.status !== "canceled") ??
    entries.find((e) => e.status !== "canceled") ??
    entries[0];
  const p = preferred.payment;
  const charge = p.charge;
  if (charge) return typeof charge === "string" ? charge : charge.id;
  const pi = p.payment_intent;
  if (!pi || typeof pi === "string") return null;
  const latest = pi.latest_charge;
  if (!latest) return null;
  return typeof latest === "string" ? latest : latest.id;
}

/**
 * Reads the platform-side BalanceTransaction for an unmatched-currency brand
 * invoice. Stripe converts the brand currency to one of the platform's held
 * settlement currencies; this returns what was credited and in which currency,
 * so the Transfer can be created in the same currency.
 */
async function readBrandInvoiceSettlement(
  stripeInvoiceId: string,
): Promise<{ receivedCents: number; currency: string } | null> {
  const charge = await readInvoiceCharge(stripeInvoiceId);
  const balanceTransaction = await resolveChargeBalanceTransaction(charge);
  if (!balanceTransaction) return null;
  return {
    receivedCents: balanceTransaction.amount,
    currency: balanceTransaction.currency.toUpperCase(),
  };
}

async function resolveChargeBalanceTransaction(
  charge: Stripe.Charge | null,
): Promise<Stripe.BalanceTransaction | null> {
  if (!charge) return null;
  const bt = (
    charge as unknown as {
      balance_transaction?: Stripe.BalanceTransaction | string | null;
    }
  ).balance_transaction;
  if (typeof bt === "string") return await getStripeBalanceTransaction(bt);
  return bt ?? null;
}

/**
 * When the funds behind a paid brand invoice become available on the platform
 * balance. Null when the invoice was paid out of band: there is no charge, so
 * there is nothing to wait for.
 */
export async function readInvoiceFundsAvailableAt(
  stripeInvoiceId: string,
): Promise<Date | null> {
  const charge = await readInvoiceCharge(stripeInvoiceId);
  const balanceTransaction = await resolveChargeBalanceTransaction(charge);
  if (!balanceTransaction) return null;
  return new Date(balanceTransaction.available_on * 1000);
}
