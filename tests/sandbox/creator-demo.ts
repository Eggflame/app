import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import type { FakeStripeClient } from "../fakes";
import { seedBrand, seedCreatorWithVerifiedConnect } from "../helpers/seed";

export const CREATOR_DEMO_EMAIL = "noa@creator.test";
export const CREATOR_DEMO_PASSWORD = "HelloWorld123!";

const DAY_MS = 24 * 60 * 60 * 1000;

interface DeliverableSpec {
  description: string;
  amount: number;
  platform: "youtube" | "linkedin";
  deadlineInDays: number;
  publishedInDays?: number;
  approvedInDays?: number;
  paidInDays?: number;
}

export async function seedCreatorDemo(stripe: FakeStripeClient) {
  const now = new Date();
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const day = (offset: number) => new Date(today + offset * DAY_MS);

  const creator = await seedCreatorWithVerifiedConnect(stripe, {
    name: "Noa Fischer",
    channels: [
      { platform: "youtube", handle: "@noafischer" },
      { platform: "linkedin", handle: "noa-fischer" },
    ],
  });
  const channels = await db.channel.findMany({
    where: { creatorId: creator.creatorId },
  });
  await Promise.all(
    channels.map((channel) =>
      db.channel.update({
        where: { id: channel.id },
        data: {
          followerCount: channel.platform === "youtube" ? 48_200 : 12_900,
        },
      }),
    ),
  );
  const channelId = (platform: string) =>
    channels.find((channel) => channel.platform === platform)?.id ?? null;

  const noa = await auth.api.createUser({
    body: {
      name: "Noa Fischer",
      email: CREATOR_DEMO_EMAIL,
      password: CREATOR_DEMO_PASSWORD,
      role: "user",
    },
  });
  await db.user.update({
    where: { id: noa.user.id },
    data: { emailVerified: true },
  });
  await db.member.create({
    data: {
      organizationId: creator.organizationId,
      userId: noa.user.id,
      role: "owner",
      createdAt: day(-60),
    },
  });

  const customerId = await stripe.seedCustomer({ name: "Northwind Labs" });
  const brand = await seedBrand({
    name: "Northwind Labs",
    stripeCustomerId: customerId,
  });

  const seedCampaign = async (
    name: string,
    status: "active" | "completed",
    activatedInDays: number,
    specs: DeliverableSpec[],
  ) => {
    const campaign = await db.campaign.create({
      data: {
        name,
        status,
        currency: "EUR",
        brandId: brand.brandId,
        activatedAt: day(activatedInDays),
        completedAt: status === "completed" ? day(-20) : null,
      },
    });
    const amountCents = specs.reduce((sum, spec) => sum + spec.amount, 0);
    const invoiceStatus = status === "completed" ? "paid" : "open";
    const stripeInvoiceId = await stripe.seedInvoice({
      customer: customerId,
      amountCents,
      status: invoiceStatus,
    });
    await db.invoice.create({
      data: {
        stripeInvoiceId,
        brandId: brand.brandId,
        campaignId: campaign.id,
        currency: "EUR",
        stripeInvoiceStatus: invoiceStatus,
        stripeInvoiceAmountDue: amountCents,
        stripeInvoiceAmountPaid: invoiceStatus === "paid" ? amountCents : 0,
        stripeInvoiceCurrency: "eur",
        stripeInvoiceFinalizedAt: day(activatedInDays),
        stripeInvoicePaidAt: invoiceStatus === "paid" ? day(-35) : null,
      },
    });
    for (const spec of specs) {
      const lineItem = await db.campaignLineItem.create({
        data: {
          campaignId: campaign.id,
          creatorId: creator.creatorId,
          description: spec.description,
          amount: spec.amount,
        },
      });
      await db.deliverable.create({
        data: {
          lineItemId: lineItem.id,
          description: spec.description,
          status: spec.approvedInDays === undefined ? "pending" : "approved",
          approvedAt:
            spec.approvedInDays === undefined ? null : day(spec.approvedInDays),
          deadline: day(spec.deadlineInDays),
          channelId:
            spec.publishedInDays === undefined
              ? null
              : channelId(spec.platform),
          publishedAt:
            spec.publishedInDays === undefined
              ? null
              : day(spec.publishedInDays),
          publishedUrl:
            spec.publishedInDays === undefined
              ? null
              : `https://www.${spec.platform}.com/post/${lineItem.id}`,
        },
      });
      const payout = await db.payout.create({
        data: {
          campaignId: campaign.id,
          lineItemId: lineItem.id,
          currency: "EUR",
          ...(spec.paidInDays === undefined
            ? {}
            : {
                stripeTransferId: `tr_demo_${lineItem.id}`,
                stripeTransferAmount: spec.amount,
                stripeTransferCurrency: "eur",
                stripeTransferCreatedAt: day(spec.paidInDays),
                creatorCurrency: "eur",
                creatorCurrencyAmount: spec.amount,
                selfBillingStatus: "issued",
              }),
        },
      });
      if (spec.paidInDays !== undefined) {
        await db.selfBilledInvoice.create({
          data: {
            stripeInvoiceId: `in_demo_${lineItem.id}`,
            stripeAccountId: creator.stripeAccountId,
            payoutId: payout.id,
            campaignId: campaign.id,
            creatorId: creator.creatorId,
            stripeInvoiceNumber: "NF-0001",
            stripeInvoiceStatus: "paid",
            stripeInvoiceAmount: spec.amount,
            stripeInvoiceCurrency: "eur",
            stripeInvoiceTax: 0,
            stripeInvoicePaidAt: day(spec.paidInDays),
            stripeInvoiceHostedUrl: `https://fake.stripe.local/invoices/in_demo_${lineItem.id}`,
            stripeInvoicePdf: `https://fake.stripe.local/invoices/in_demo_${lineItem.id}.pdf`,
          },
        });
      }
    }
  };

  await seedCampaign("Northwind spring launch", "active", -30, [
    {
      description:
        "**Hook:** open with the latency chart.\n\nLink the [launch post](https://northwind.example/launch) in the description.",
      amount: 180_000,
      platform: "youtube",
      deadlineInDays: 9,
    },
    {
      description: "LinkedIn carousel with the three _benchmark_ results.",
      amount: 60_000,
      platform: "linkedin",
      deadlineInDays: -3,
    },
    {
      description: "Short follow-up video on the migration guide.",
      amount: 90_000,
      platform: "youtube",
      deadlineInDays: -6,
      publishedInDays: -7,
      approvedInDays: -5,
    },
  ]);
  await seedCampaign("Northwind webinar", "completed", -50, [
    {
      description: "Webinar recap post with the recording link.",
      amount: 75_000,
      platform: "linkedin",
      deadlineInDays: -40,
      publishedInDays: -41,
      approvedInDays: -38,
      paidInDays: -30,
    },
  ]);

  return { creatorId: creator.creatorId };
}
