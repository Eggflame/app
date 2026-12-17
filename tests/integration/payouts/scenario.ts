import { POST } from "@/app/api/stripe/webhook/route";
import type { PayInvoiceOptions } from "../../fakes/stripe";
import { prisma } from "../../helpers/db";
import {
  type SeedCreatorOptions,
  seedBrand,
  seedCampaign,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../../helpers/seed";
import { signStripePayload, stripeEvent } from "../../helpers/webhooks";
import { afterReplySettled } from "../after-reply";
import { PLATFORM_WEBHOOK_SECRET, withMongo } from "../env";
import { fake } from "../stripe";

/** A pending payout whose brand invoice is paid by card and whose deliverable is approved. */
export async function releasablePayout() {
  return await seedPayoutScenario(fake.client, {
    invoiceStatus: "paid",
    deliverableApproved: true,
  });
}

/**
 * Posts a signed platform event to the real webhook route and waits for the
 * work the route left to run after its reply, as the server would finish it.
 */
export async function deliverWebhook(
  type: string,
  object: Record<string, unknown>,
  event = stripeEvent(type, object),
) {
  const reply = await replyToWebhook(type, object, event);
  await afterReplySettled();
  return reply;
}

/** Posts a signed platform event and returns at the reply, before the work after it. */
export async function replyToWebhook(
  type: string,
  object: Record<string, unknown>,
  event = stripeEvent(type, object),
) {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signStripePayload(body, timestamp, PLATFORM_WEBHOOK_SECRET);
  const response = await POST(
    new Request("http://127.0.0.1/api/stripe/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": `t=${timestamp},v1=${signature}`,
      },
      body,
    }),
  );
  return { status: response.status, event };
}

export type CampaignOptions = {
  currency?: string;
  lineAmounts: number[];
  platformFeeCents?: number;
  creator?: SeedCreatorOptions;
};

/**
 * An active campaign with one approved payout per line item and an open brand
 * invoice for the whole total, in the brand's currency.
 */
export async function activeCampaign({
  currency = "EUR",
  lineAmounts,
  platformFeeCents = 0,
  creator: creatorOptions,
}: CampaignOptions) {
  const customer = await fake.client.seedCustomer();
  const brand = await seedBrand({ currency, stripeCustomerId: customer });
  const creator = await seedCreatorWithVerifiedConnect(
    fake.client,
    creatorOptions,
  );
  const campaign = await seedCampaign(
    brand.brandId,
    lineAmounts.map((amountCents) => ({
      creatorId: creator.creatorId,
      amountCents,
    })),
  );
  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: {
      status: "active",
      activatedAt: new Date(),
      platformFeeAmount: platformFeeCents,
    },
  });
  await prisma.deliverable.updateMany({
    where: { lineItemId: { in: campaign.lineItemIds } },
    data: { status: "approved" },
  });

  const totalCents =
    lineAmounts.reduce((sum, amount) => sum + amount, 0) + platformFeeCents;
  const stripeInvoiceId = await fake.client.seedInvoice({
    customer,
    amountCents: totalCents,
    currency,
  });
  await prisma.invoice.create({
    data: {
      stripeInvoiceId,
      brandId: brand.brandId,
      campaignId: campaign.campaignId,
      currency,
      stripeInvoiceStatus: "open",
    },
  });

  const payoutIds: string[] = [];
  for (const lineItemId of campaign.lineItemIds) {
    const payout = await prisma.payout.create({
      data: { campaignId: campaign.campaignId, lineItemId, currency },
    });
    payoutIds.push(payout.id);
  }

  return {
    brand,
    creator,
    campaign,
    stripeInvoiceId,
    payoutIds,
    totalCents,
  };
}

/** Pays the brand invoice on Stripe and lets the `invoice.paid` webhook mirror it. */
export async function payBrandInvoice(
  stripeInvoiceId: string,
  options: PayInvoiceOptions = {},
) {
  const refs = await fake.client.payInvoice(stripeInvoiceId, options);
  const { status } = await deliverWebhook("invoice.paid", {
    id: stripeInvoiceId,
    object: "invoice",
  });
  if (status !== 200) throw new Error(`invoice.paid answered ${status}`);
  return refs;
}

export async function payout(payoutId: string) {
  return await prisma.payout.findUniqueOrThrow({
    where: { id: payoutId },
    include: { selfBilledInvoice: true },
  });
}

export function transferRequests() {
  return fake.services.requests("POST /v1/transfers");
}

export function createdTransfers(payoutId: string) {
  return [...fake.services.stripe.store.transfers.values()].filter(
    (transfer) => transfer.metadata.payout_id === payoutId,
  );
}

/** The BSON type of each money field of a payout, as MongoDB stores it. */
export async function storedPayoutTypes(payoutId: string, fields: string[]) {
  return await withMongo(async (client) => {
    const { ObjectId } = await import("mongodb");
    const [row] = await client
      .db()
      .collection("payout")
      .aggregate([
        { $match: { _id: new ObjectId(payoutId) } },
        {
          $project: Object.fromEntries(
            fields.map((field) => [field, { $type: `$${field}` }]),
          ),
        },
      ])
      .toArray();
    return Object.fromEntries(fields.map((field) => [field, row?.[field]]));
  });
}
