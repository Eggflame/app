// See docs/domain/self-billed-invoices.md
import { logger } from "@/lib/logger";
import { stripeEpochToDate } from "@/lib/stripe";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";
import { createSelfBilledInvoice, findSelfBilledInvoiceByPayoutId } from "./db";
import { selfBilledInvoiceFooter } from "./footer";
import { formatSelfBilledLineDescription } from "./line-description";
import {
  createBuyerInvoiceItem,
  createDraftSelfBilledInvoice,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";

/**
 * Issues a self-billed invoice on a creator's connected Stripe account for a single payout.
 * Invoice is denominated in the creator's settlement currency, NOT the campaign currency.
 * Idempotency: each Stripe call uses a key of `payout_<id>_<step>`. Retrying the whole
 * flow replays cached successes per step and resumes at the first step that didn't reach Stripe.
 *
 * Caller responsibility: obtain `buyerCustomerId` via
 * `ensurePlatformBuyerCustomer` (creators feature) before invoking.
 */
export type IssueSelfBilledInvoiceResult = {
  selfBilledInvoiceId: string;
  stripeInvoiceId: string;
};

type Creator = {
  id: string;
  stripeAccountId: string;
  taxId: string | null;
  taxCountry: string | null;
};

type Campaign = {
  id: string;
  referenceId: string | null;
  name: string;
};

type LineItem = {
  description: string;
  /** Cents in the creator's settlement currency (what Stripe credited via the Transfer). */
  amountCents: number;
  /** ISO 4217, lowercase or uppercase. Stripe expects lowercase. */
  currency: string;
};

type Payout = {
  id: string;
};

export type IssueSelfBilledInvoiceInput = {
  payout: Payout;
  campaign: Campaign;
  creator: Creator;
  lineItem: LineItem;
  buyerCustomerId: string;
  /** Stripe tax rate ids applied to the line item; omitted means no tax line. */
  taxRateIds?: string[];
  /** Replaces the footer derived from the creator's tax data. */
  footer?: string;
};

export async function issueSelfBilledInvoice(
  input: IssueSelfBilledInvoiceInput,
): Promise<IssueSelfBilledInvoiceResult> {
  const { payout, campaign, creator, lineItem, buyerCustomerId, taxRateIds } =
    input;

  // Idempotency at the persistence layer: if we already have a row for
  // this payout, return it. The Stripe-side idempotency keys protect the
  // intermediate steps if we crashed before persisting.
  const existing = await findSelfBilledInvoiceByPayoutId(payout.id);
  if (existing) {
    return {
      selfBilledInvoiceId: existing.id,
      stripeInvoiceId: existing.stripeInvoiceId,
    };
  }

  const stripeAccountId = creator.stripeAccountId;
  const currency = lineItem.currency.toLowerCase();
  const description = formatSelfBilledLineDescription(campaign, lineItem);
  const footer =
    input.footer ??
    selfBilledInvoiceFooter({
      taxId: creator.taxId,
      taxCountry: creator.taxCountry,
    });

  await createBuyerInvoiceItem({
    stripeAccountId,
    customerId: buyerCustomerId,
    amountCents: lineItem.amountCents,
    currency,
    description,
    taxRateIds,
    idempotencyKey: stripeIdempotencyKey("payout", payout.id, {
      step: "invoice-item",
    }),
  });

  const invoice = await createDraftSelfBilledInvoice({
    stripeAccountId,
    customerId: buyerCustomerId,
    currency,
    footer,
    metadata: {
      payout_id: payout.id,
      campaign_id: campaign.id,
      creator_id: creator.id,
    },
    idempotencyKey: stripeIdempotencyKey("payout", payout.id, {
      step: "invoice",
    }),
  });

  if (!invoice.id) {
    throw new Error("Stripe invoice creation returned no id");
  }
  const invoiceId = invoice.id;

  const finalized = await finalizeSelfBilledInvoice({
    stripeAccountId,
    invoiceId,
    idempotencyKey: stripeIdempotencyKey("payout", payout.id, {
      step: "invoice-finalize",
    }),
  });

  // Zero-amount invoices are auto-marked `paid` by Stripe on finalize;
  // calling `invoices.pay` on them throws "Invoice is already paid".
  // Skip the pay step in that case and treat `finalized` as the final state.
  const paid =
    finalized.status === "paid"
      ? finalized
      : await paySelfBilledInvoiceOutOfBand({
          stripeAccountId,
          invoiceId,
          idempotencyKey: stripeIdempotencyKey("payout", payout.id, {
            step: "invoice-pay",
          }),
        });

  const created = await createSelfBilledInvoice({
    stripeInvoiceId: invoiceId,
    stripeAccountId,
    payoutId: payout.id,
    campaignId: campaign.id,
    creatorId: creator.id,
    stripeInvoiceNumber: paid.number ?? finalized.number ?? null,
    stripeInvoiceStatus: paid.status ?? finalized.status ?? null,
    stripeInvoiceAmount: paid.amount_due ?? finalized.amount_due ?? null,
    stripeInvoiceCurrency: paid.currency ?? finalized.currency ?? null,
    stripeInvoiceHostedUrl:
      paid.hosted_invoice_url ?? finalized.hosted_invoice_url ?? null,
    stripeInvoicePdf: paid.invoice_pdf ?? finalized.invoice_pdf ?? null,
    stripeInvoicePaidAt: stripeEpochToDate(paid.status_transitions?.paid_at),
  });

  logger.info(
    {
      payoutId: payout.id,
      stripeInvoiceId: invoiceId,
      stripeAccountId,
    },
    "Issued self-billed creator invoice",
  );

  return {
    selfBilledInvoiceId: created.id,
    stripeInvoiceId: invoiceId,
  };
}
