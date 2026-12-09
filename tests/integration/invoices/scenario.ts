import { prisma } from "../../helpers/db";
import { seedBillableCampaign } from "../../helpers/seed";
import { fake } from "../stripe";

export function stripeInvoice(stripeInvoiceId: string) {
  const invoice = fake.services.stripe.store.invoices.get(stripeInvoiceId);
  if (!invoice) throw new Error(`No Stripe invoice ${stripeInvoiceId}`);
  return invoice;
}

/** Voids an open invoice the way the Stripe dashboard would, outside the app. */
export function voidInStripe(stripeInvoiceId: string) {
  const invoice = stripeInvoice(stripeInvoiceId);
  invoice.status = "void";
  invoice.voided_at = Math.floor(Date.now() / 1000);
}

/** The brand invoices Stripe holds for a customer. */
export function stripeInvoicesOf(customer: string) {
  return [...fake.services.stripe.store.invoices.values()].filter(
    (invoice) => invoice.customer === customer,
  );
}

export async function invoiceRow(stripeInvoiceId: string) {
  return await prisma.invoice.findUniqueOrThrow({ where: { stripeInvoiceId } });
}

export async function invoiceRows(campaignId: string) {
  return await prisma.invoice.findMany({
    where: { campaignId },
    orderBy: { createdAt: "asc" },
  });
}

/** The campaign with its invoices and payouts, without the timestamps a sync rewrites. */
export async function campaignState(campaignId: string) {
  const campaign = await prisma.campaign.findUniqueOrThrow({
    where: { id: campaignId },
    include: { invoices: true, payouts: true },
  });
  const { updatedAt: _updatedAt, invoices, payouts, ...rest } = campaign;
  return {
    campaign: rest,
    invoices: invoices.map(({ updatedAt: _u, ...invoice }) => invoice),
    payouts: payouts.map(({ updatedAt: _u, ...payout }) => payout),
  };
}

/**
 * An active campaign with no brand invoice, the state a deleted draft leaves
 * behind. The retry action issues its invoice.
 */
export async function activeCampaignWithoutInvoice(
  options: {
    amounts?: number[];
    brandPaymentTerms?: number | null;
    campaignPaymentTerms?: number | null;
  } = {},
) {
  const seeded = await seedBillableCampaign(fake.client, {
    amounts: options.amounts,
  });
  await prisma.brand.update({
    where: { id: seeded.brand.brandId },
    data: { paymentTerms: options.brandPaymentTerms ?? null },
  });
  await prisma.campaign.update({
    where: { id: seeded.campaign.campaignId },
    data: {
      status: "active",
      activatedAt: new Date(),
      paymentTermsDays: options.campaignPaymentTerms ?? null,
    },
  });
  return seeded;
}
