import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { isEuCountry } from "./eu-countries";
import { formatSelfBilledLineDescription } from "./line-description";

/**
 * Issues a self-billed invoice on a creator's connected Stripe account for
 * a single payout. Implements PRD #87 §Solution.
 *
 * Flow:
 *  1. Lazy-create a Customer on the connected account that represents
 *     Eggflame (legal entity from the Platform row). Cache the resulting
 *     Customer id on `Creator.stripeBuyerCustomerId`.
 *  2. Create a Stripe Invoice on the connected account with
 *     `issuer: { type: "self" }` and `paid_out_of_band: true`. The invoice
 *     is denominated in the creator's settlement currency (what Stripe
 *     credited via the Transfer's `destination_payment`), NOT the campaign
 *     currency. Line item description is `[<campaign-reference>] <description>`.
 *  3. Add a footer note for VAT correctness (reverse-charge for EU
 *     VAT-registered businesses; "Outside scope of EU VAT" for everyone
 *     else).
 *  4. Finalize and mark the invoice paid out-of-band.
 *  5. Persist a `CreatorInvoice` row with the denormalized Stripe fields.
 *
 * Idempotency keys derive from `payoutId` AND `selfBillingAttempt` —
 * a counter the retry action bumps before each attempt. This escapes
 * Stripe's 24h cache of a prior failed response while keeping keys
 * stable across crashes within a single attempt.
 *
 * NOTE: This slice ships the primitive only. Wiring into the payout-release
 * action is tracked in #97.
 */

export type IssueSelfBilledInvoiceResult = {
  creatorInvoiceId: string;
  stripeInvoiceId: string;
};

/**
 * Footer text for self-billed invoices.
 *
 * EU VAT-registered businesses (creator has a tax id and an EU
 * `taxCountry`): reverse-charge mention plus the legal "Self-billing"
 * statement required by EU VAT Directive art. 224.
 *
 * Everyone else (non-EU, or no tax id): "Outside scope of EU VAT" so the
 * document is unambiguous for the creator's bookkeeping.
 */
export function selfBilledInvoiceFooter({
  taxId,
  taxCountry,
}: {
  taxId?: string | null;
  taxCountry?: string | null;
}): string {
  const isEuVatRegisteredBusiness = Boolean(taxId) && isEuCountry(taxCountry);
  if (isEuVatRegisteredBusiness) {
    return "Self-billing — invoice issued by the customer on behalf of the supplier. VAT reverse charge: VAT to be accounted for by the recipient (Article 196 of Council Directive 2006/112/EC).";
  }
  return "Outside scope of EU VAT.";
}

type Platform = {
  legalName: string;
  contactEmail: string | null;
  taxId: string | null;
  taxIdType: string | null;
  address: {
    line1: string;
    line2: string | null;
    city: string;
    state: string | null;
    postalCode: string;
    country: string;
  } | null;
};

type Creator = {
  id: string;
  stripeAccountId: string | null;
  stripeBuyerCustomerId: string | null;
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
  /** ISO 4217, lowercase or uppercase — Stripe expects lowercase. */
  currency: string;
};

type Payout = {
  id: string;
  /**
   * Monotonic counter bumped each time the platform deliberately
   * starts a fresh issuance attempt for this payout (typically a
   * retry after a previous failure). Used as a suffix on every
   * Stripe idempotency key so we escape Stripe's 24h cache of a
   * prior failed response. Starts at 0 for the first attempt.
   */
  selfBillingAttempt: number;
};

export type IssueSelfBilledInvoiceInput = {
  payout: Payout;
  campaign: Campaign;
  creator: Creator;
  lineItem: LineItem;
  platform: Platform;
};

const idempotency = (payout: Payout, suffix: string) =>
  `payout_${payout.id}_a${payout.selfBillingAttempt}_${suffix}`;

/**
 * Lazy-create the Customer on the connected account that represents
 * Eggflame. Caches the id on `Creator.stripeBuyerCustomerId`.
 */
async function ensureBuyerCustomer({
  creator,
  platform,
  payout,
}: {
  creator: Creator;
  platform: Platform;
  payout: Payout;
}): Promise<string> {
  if (!creator.stripeAccountId) {
    throw new Error(
      `Cannot issue self-billed invoice: creator ${creator.id} has no stripeAccountId`,
    );
  }
  if (!platform.contactEmail) {
    throw new Error(
      "Cannot issue self-billed invoice: Platform.contactEmail is not set. Configure it in Admin → Settings — Stripe requires the buyer customer to have an email before invoices can be issued.",
    );
  }

  if (creator.stripeBuyerCustomerId) {
    // The cached customer may pre-date the contactEmail requirement;
    // ensure the email is set every time so retries against pre-existing
    // customers don't get rejected with "Missing email".
    await stripe.customers.update(
      creator.stripeBuyerCustomerId,
      { email: platform.contactEmail },
      { stripeAccount: creator.stripeAccountId },
    );
    return creator.stripeBuyerCustomerId;
  }

  const customer = await stripe.customers.create(
    {
      name: platform.legalName,
      email: platform.contactEmail,
      ...(platform.address
        ? {
            address: {
              line1: platform.address.line1,
              line2: platform.address.line2 ?? undefined,
              city: platform.address.city,
              state: platform.address.state ?? undefined,
              postal_code: platform.address.postalCode,
              country: platform.address.country,
            },
          }
        : {}),
      ...(platform.taxId && platform.taxIdType
        ? {
            tax_id_data: [
              {
                type: platform.taxIdType as Stripe.CustomerCreateParams.TaxIdDatum["type"],
                value: platform.taxId,
              },
            ],
          }
        : {}),
      metadata: { eggflame_role: "platform_buyer" },
    },
    {
      stripeAccount: creator.stripeAccountId,
      idempotencyKey: idempotency(payout, "buyer_customer"),
    },
  );

  await db.creator.update({
    where: { id: creator.id },
    data: { stripeBuyerCustomerId: customer.id },
  });

  return customer.id;
}

export async function issueSelfBilledInvoice(
  input: IssueSelfBilledInvoiceInput,
): Promise<IssueSelfBilledInvoiceResult> {
  const { payout, campaign, creator, lineItem, platform } = input;

  // Idempotency at the persistence layer: if we already have a row for
  // this payout, return it. The Stripe-side idempotency keys protect the
  // intermediate steps if we crashed before persisting.
  const existing = await db.creatorInvoice.findUnique({
    where: { payoutId: payout.id },
  });
  if (existing) {
    return {
      creatorInvoiceId: existing.id,
      stripeInvoiceId: existing.stripeInvoiceId,
    };
  }

  if (!creator.stripeAccountId) {
    throw new Error(
      `Cannot issue self-billed invoice: creator ${creator.id} has no stripeAccountId`,
    );
  }
  const stripeAccountId = creator.stripeAccountId;

  const buyerCustomerId = await ensureBuyerCustomer({
    creator,
    platform,
    payout,
  });

  const currency = lineItem.currency.toLowerCase();
  const description = formatSelfBilledLineDescription(campaign, lineItem);
  const footer = selfBilledInvoiceFooter({
    taxId: creator.taxId,
    taxCountry: creator.taxCountry,
  });

  // Step 1: pre-create the line item on the connected account so
  // it is picked up when we create the invoice.
  await stripe.invoiceItems.create(
    {
      customer: buyerCustomerId,
      currency,
      amount: lineItem.amountCents,
      description,
    },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey: idempotency(payout, "invoice_item"),
    },
  );

  // Step 2: create the invoice itself on the connected account.
  // `on_behalf_of` is intentionally omitted: the call is made WITH the
  // Stripe-Account header set to the connected account, which already
  // identifies that account as the issuer (re-confirmed by
  // `issuer: { type: "self" }`). Setting `on_behalf_of` to the same
  // account makes Stripe reject the request with
  // "The 'on_behalf_of' param cannot be set to your own account."
  const invoice = await stripe.invoices.create(
    {
      customer: buyerCustomerId,
      currency,
      collection_method: "send_invoice",
      days_until_due: 30,
      auto_advance: false,
      // In recent API versions the default is `exclude` for standalone
      // (non-subscription) invoices — without this flag, our pre-created
      // invoice items are never pulled in and the invoice finalizes at
      // €0 (then auto-marks `paid` because of the zero amount).
      pending_invoice_items_behavior: "include",
      footer,
      issuer: { type: "self" },
      metadata: {
        eggflame_payout_id: payout.id,
        eggflame_campaign_id: campaign.id,
        eggflame_creator_id: creator.id,
      },
    },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey: idempotency(payout, "invoice"),
    },
  );

  if (!invoice.id) {
    throw new Error("Stripe invoice creation returned no id");
  }
  const invoiceId = invoice.id;

  // Step 3: finalize.
  const finalized = await stripe.invoices.finalizeInvoice(
    invoiceId,
    {},
    {
      stripeAccount: stripeAccountId,
      idempotencyKey: idempotency(payout, "invoice_finalize"),
    },
  );

  // Step 4: mark paid out-of-band — funds moved via the Stripe Transfer.
  // Zero-amount invoices are auto-marked `paid` by Stripe on finalize;
  // calling `invoices.pay` on them throws "Invoice is already paid".
  // Skip the pay step in that case and treat `finalized` as the final
  // state.
  const paid =
    finalized.status === "paid"
      ? finalized
      : await stripe.invoices.pay(
          invoiceId,
          { paid_out_of_band: true },
          {
            stripeAccount: stripeAccountId,
            idempotencyKey: idempotency(payout, "invoice_pay"),
          },
        );

  // Step 5: persist denormalized Stripe state.
  const created = await db.creatorInvoice.create({
    data: {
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
      stripeInvoicePaidAt:
        typeof paid.status_transitions?.paid_at === "number"
          ? new Date(paid.status_transitions.paid_at * 1000)
          : null,
    },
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
    creatorInvoiceId: created.id,
    stripeInvoiceId: invoiceId,
  };
}
