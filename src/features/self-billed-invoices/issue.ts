// See docs/domain/self-billed-invoices.md
import { logger } from "@/lib/logger";
import { ensureNlVatTaxRate } from "@/lib/nl-vat-tax-rate";
import { stripeEpochToDate } from "@/lib/stripe";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";
import {
  createSelfBilledInvoice,
  findSelfBilledInvoiceByPayoutId,
  sumInvoiceTax,
  updateSelfBilledInvoice,
} from "./db";
import { selfBilledInvoiceFooter } from "./footer";
import { formatSelfBilledLineDescription } from "./line-description";
import {
  createBuyerInvoiceItem,
  createDraftSelfBilledInvoice,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";
import { deriveVatTreatment, type VatTreatment } from "./vat-treatment";

/**
 * Issues a self-billed invoice on a creator's connected Stripe account for a single payout.
 * Invoice is denominated in the creator's settlement currency, NOT the campaign currency.
 * Idempotency: each Stripe call uses a key of `payout_<id>_<step>`. Retrying the whole
 * flow replays cached successes per step and resumes at the first step that didn't reach Stripe.
 *
 * The flow is split in two halves so a script can stop at the draft for review:
 * `createSelfBilledInvoiceDraft` persists the row while the Stripe invoice is still a
 * draft, and `finalizeSelfBilledInvoiceDraft` finalizes it, marks it paid out of band
 * and fills in the number and links. `issueSelfBilledInvoice` runs both.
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
  taxIdTypes: string[];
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
  /** Overrides the treatment derived from the creator's tax data. */
  vatTreatment?: VatTreatment;
};

export type SelfBilledInvoiceDraft = {
  id: string;
  payoutId: string;
  stripeInvoiceId: string;
  stripeAccountId: string;
  stripeInvoiceStatus: string | null;
};

async function resolveInvoiceLine(
  vatTreatment: VatTreatment,
  amountCents: number,
  creator: Creator,
): Promise<{ amountCents: number; taxRateId: string | undefined }> {
  if (vatTreatment === "nl_vat") {
    const taxRateId = await ensureNlVatTaxRate({
      inclusive: false,
      stripeAccountId: creator.stripeAccountId,
      idempotencyKey: stripeIdempotencyKey("creator", creator.id, {
        step: "nl-vat-exclusive-tax-rate",
      }),
    });
    return { amountCents: Math.round(amountCents / 1.21), taxRateId };
  }
  if (vatTreatment === "nl_vat_inclusive") {
    const taxRateId = await ensureNlVatTaxRate({
      inclusive: true,
      stripeAccountId: creator.stripeAccountId,
      idempotencyKey: stripeIdempotencyKey("creator", creator.id, {
        step: "nl-vat-tax-rate",
      }),
    });
    return { amountCents, taxRateId };
  }
  return { amountCents, taxRateId: undefined };
}

export async function issueSelfBilledInvoice(
  input: IssueSelfBilledInvoiceInput,
): Promise<IssueSelfBilledInvoiceResult> {
  const draft = await createSelfBilledInvoiceDraft(input);
  return await finalizeSelfBilledInvoiceDraft(draft);
}

/**
 * Creates the invoice item and the draft Stripe invoice, then persists the row
 * with the draft status. Returns the existing row untouched when the payout
 * already has one, whatever its status.
 */
export async function createSelfBilledInvoiceDraft(
  input: IssueSelfBilledInvoiceInput,
): Promise<SelfBilledInvoiceDraft> {
  const { payout, campaign, creator, lineItem, buyerCustomerId } = input;

  // Idempotency at the persistence layer: if we already have a row for
  // this payout, return it. The Stripe-side idempotency keys protect the
  // intermediate steps if we crashed before persisting.
  const existing = await findSelfBilledInvoiceByPayoutId(payout.id);
  if (existing) return existing;

  const stripeAccountId = creator.stripeAccountId;
  const currency = lineItem.currency.toLowerCase();
  const description = formatSelfBilledLineDescription(campaign, lineItem);
  const vatTreatment = input.vatTreatment ?? deriveVatTreatment(creator);
  const { amountCents, taxRateId } = await resolveInvoiceLine(
    vatTreatment,
    lineItem.amountCents,
    creator,
  );
  const key = (step: string) =>
    stripeIdempotencyKey("payout", payout.id, { step });

  await createBuyerInvoiceItem({
    stripeAccountId,
    customerId: buyerCustomerId,
    lineItem: { ...lineItem, amountCents, description },
    taxRateId,
    idempotencyKey: key("invoice-item"),
  });

  const invoice = await createDraftSelfBilledInvoice({
    stripeAccountId,
    customerId: buyerCustomerId,
    currency,
    footer: selfBilledInvoiceFooter(vatTreatment),
    metadata: {
      payout_id: payout.id,
      campaign_id: campaign.id,
      creator_id: creator.id,
      vat_treatment: vatTreatment,
    },
    idempotencyKey: key("invoice"),
  });

  if (!invoice.id) {
    throw new Error("Stripe invoice creation returned no id");
  }

  const created = await createSelfBilledInvoice({
    stripeInvoiceId: invoice.id,
    stripeAccountId,
    payoutId: payout.id,
    campaignId: campaign.id,
    creatorId: creator.id,
    stripeInvoiceNumber: null,
    stripeInvoiceStatus: invoice.status ?? "draft",
    stripeInvoiceAmount: invoice.amount_due ?? null,
    stripeInvoiceCurrency: invoice.currency ?? null,
    stripeInvoiceHostedUrl: null,
    stripeInvoicePdf: null,
    stripeInvoicePaidAt: null,
    stripeInvoiceTax: null,
  });

  logger.info(
    {
      payoutId: payout.id,
      stripeInvoiceId: invoice.id,
      stripeAccountId,
      vatTreatment,
    },
    "Created self-billed creator invoice draft",
  );

  return created;
}

/**
 * Finalizes a persisted draft and marks it paid out of band. A row that is no
 * longer a draft is returned as is, so re-running is safe.
 */
export async function finalizeSelfBilledInvoiceDraft(
  draft: SelfBilledInvoiceDraft,
): Promise<IssueSelfBilledInvoiceResult> {
  const result = {
    selfBilledInvoiceId: draft.id,
    stripeInvoiceId: draft.stripeInvoiceId,
  };
  if (draft.stripeInvoiceStatus !== "draft") return result;

  const { stripeAccountId, stripeInvoiceId: invoiceId } = draft;
  const key = (step: string) =>
    stripeIdempotencyKey("payout", draft.payoutId, { step });

  const finalized = await finalizeSelfBilledInvoice({
    stripeAccountId,
    invoiceId,
    idempotencyKey: key("invoice-finalize"),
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
          idempotencyKey: key("invoice-pay"),
        });

  await updateSelfBilledInvoice(draft.id, {
    stripeInvoiceNumber: paid.number ?? finalized.number ?? null,
    stripeInvoiceStatus: paid.status ?? finalized.status ?? null,
    stripeInvoiceAmount: paid.amount_due ?? finalized.amount_due ?? null,
    stripeInvoiceCurrency: paid.currency ?? finalized.currency ?? null,
    stripeInvoiceHostedUrl:
      paid.hosted_invoice_url ?? finalized.hosted_invoice_url ?? null,
    stripeInvoicePdf: paid.invoice_pdf ?? finalized.invoice_pdf ?? null,
    stripeInvoicePaidAt: stripeEpochToDate(paid.status_transitions?.paid_at),
    stripeInvoiceTax: sumInvoiceTax({
      total_taxes: paid.total_taxes ?? finalized.total_taxes,
    }),
  });

  logger.info(
    {
      payoutId: draft.payoutId,
      stripeInvoiceId: invoiceId,
      stripeAccountId,
    },
    "Issued self-billed creator invoice",
  );

  return result;
}
