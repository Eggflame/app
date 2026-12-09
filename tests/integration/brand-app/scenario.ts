import type { CampaignStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../helpers/db";
import { uniqueSuffix } from "../../helpers/seed";

export const at = (iso: string) => new Date(iso);

export interface CampaignSeed {
  name: string;
  status: CampaignStatus;
  createdAt?: Date;
  targetDate?: Date | null;
  activatedAt?: Date | null;
  completedAt?: Date | null;
  archivedAt?: Date | null;
}

/** Creates a campaign of the brand with explicit dates, so the order of the brand app's lists is decided by the seed. */
export async function campaignOf(brandId: string, seed: CampaignSeed) {
  const campaign = await prisma.campaign.create({
    data: {
      brandId,
      name: seed.name,
      status: seed.status,
      currency: "EUR",
      platformFeeAmount: 12_345,
      internalNotes: "Admin only",
      createdAt: seed.createdAt ?? at("2026-09-01T00:00:00.000Z"),
      targetDate: seed.targetDate ?? null,
      activatedAt:
        seed.activatedAt === undefined
          ? seed.status === "draft"
            ? null
            : at("2026-10-01T00:00:00.000Z")
          : seed.activatedAt,
      completedAt: seed.completedAt ?? null,
      archivedAt: seed.archivedAt ?? null,
    },
  });
  return campaign.id;
}

export interface LineItemSeed {
  creatorId: string;
  createdAt: Date;
  description?: string;
  channelId?: string | null;
  publishedUrl?: string | null;
  publishedAt?: Date | null;
  deadline?: Date | null;
  link?: { clickCount: number; filteredClickCount: number } | null;
}

/** Creates a line item with its deliverable and, when asked, a tracked link. */
export async function lineItemOf(campaignId: string, seed: LineItemSeed) {
  const description = seed.description ?? "Post about the launch";
  const lineItem = await prisma.campaignLineItem.create({
    data: {
      campaignId,
      creatorId: seed.creatorId,
      description,
      amount: 98_765,
      createdAt: seed.createdAt,
      deliverable: {
        create: {
          description,
          createdAt: seed.createdAt,
          channelId: seed.channelId ?? null,
          publishedUrl: seed.publishedUrl ?? null,
          publishedAt: seed.publishedAt ?? null,
          deadline: seed.deadline ?? null,
        },
      },
    },
    include: { deliverable: { select: { id: true } } },
  });
  const deliverableId = lineItem.deliverable?.id ?? "";
  const linkId = seed.link
    ? (
        await prisma.trackedLink.create({
          data: {
            deliverableId,
            slug: `b${uniqueSuffix().replace(/[^0-9a-z]/g, "")}`,
            destinationUrl: "https://shop.example.test/launch",
            clickCount: seed.link.clickCount,
            filteredClickCount: seed.link.filteredClickCount,
          },
        })
      ).id
    : null;
  return { lineItemId: lineItem.id, deliverableId, linkId };
}

/** Records the clicks of one tracked link on one UTC day. */
export async function dailyClicks(
  trackedLinkId: string,
  day: string,
  filteredClickCount: number,
) {
  await prisma.trackedLinkDailyClicks.create({
    data: {
      trackedLinkId,
      day: at(day),
      clickCount: filteredClickCount + 100,
      filteredClickCount,
    },
  });
}

export interface InvoiceSeed {
  status: string | null;
  createdAt?: Date;
  dueDate?: Date | null;
  finalizedAt?: Date | null;
  number?: string | null;
  amountDue?: number;
}

/** Mirrors a Stripe invoice of the campaign in the database. */
export async function invoiceOf(
  brandId: string,
  campaignId: string,
  seed: InvoiceSeed,
) {
  const invoice = await prisma.invoice.create({
    data: {
      stripeInvoiceId: `in_${uniqueSuffix()}`,
      brandId,
      campaignId,
      currency: "EUR",
      stripeInvoiceStatus: seed.status,
      stripeInvoiceNumber: seed.number ?? null,
      stripeInvoiceAmountDue: seed.amountDue ?? 10_000,
      stripeInvoiceAmountPaid: 4_200,
      stripeInvoiceTax: 1_900,
      stripeInvoiceCurrency: "eur",
      stripeInvoiceDueDate: seed.dueDate ?? null,
      stripeInvoiceFinalizedAt: seed.finalizedAt ?? null,
      stripeInvoiceHostedUrl: `https://invoice.example.test/${seed.number ?? "none"}`,
      createdAt: seed.createdAt ?? at("2026-10-01T00:00:00.000Z"),
    },
  });
  return invoice.id;
}
