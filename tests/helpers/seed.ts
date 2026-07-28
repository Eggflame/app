import type { ChannelPlatform } from "../../generated/prisma/enums";
import { FakeStripeClient } from "../fakes";
import { prisma } from "./db";

export { prisma };

let counter = 0;

export function uniqueSuffix(): string {
  counter += 1;
  return `${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 6)}`;
}

export interface SeededOrganization {
  organizationId: string;
  name: string;
}

export interface SeedBrandOptions {
  name?: string;
  currency?: string;
  stripeCustomerId?: string | null;
  billingEmail?: string;
  paymentTerms?: number;
}

export interface SeededBrand extends SeededOrganization {
  brandId: string;
  billingEmail: string;
}

export async function seedBrand(
  options: SeedBrandOptions = {},
): Promise<SeededBrand> {
  const suffix = uniqueSuffix();
  const name = options.name ?? `Seed Brand ${suffix}`;
  const billingEmail =
    options.billingEmail ?? `brand-billing-${suffix}@example.com`;

  const organization = await prisma.organization.create({
    data: { name, slug: `seed-brand-${suffix}`, createdAt: new Date() },
  });

  const brand = await prisma.brand.create({
    data: {
      organizationId: organization.id,
      currency: options.currency ?? "EUR",
      stripeCustomerId: options.stripeCustomerId ?? null,
      billingEmail,
      paymentTerms: options.paymentTerms ?? 30,
    },
  });

  return {
    brandId: brand.id,
    organizationId: organization.id,
    name,
    billingEmail,
  };
}

export interface SeedCreatorChannel {
  platform: ChannelPlatform;
  handle: string;
}

export interface SeedCreatorOptions {
  name?: string;
  currency?: string;
  taxCountry?: string;
  stripeAccountId?: string | null;
  stripeVerified?: boolean;
  channels?: SeedCreatorChannel[];
}

export interface SeededCreator extends SeededOrganization {
  creatorId: string;
}

export async function seedCreator(
  options: SeedCreatorOptions = {},
): Promise<SeededCreator> {
  const suffix = uniqueSuffix();
  const name = options.name ?? `Seed Creator ${suffix}`;
  const channels = options.channels ?? [
    { platform: "youtube" as ChannelPlatform, handle: `@seed-${suffix}` },
  ];

  const organization = await prisma.organization.create({
    data: { name, slug: `seed-creator-${suffix}`, createdAt: new Date() },
  });

  const creator = await prisma.creator.create({
    data: {
      organizationId: organization.id,
      currency: options.currency ?? "EUR",
      taxCountry: options.taxCountry ?? "DE",
      stripeAccountId: options.stripeAccountId ?? null,
      stripeVerified: options.stripeVerified ?? false,
      channels: {
        create: channels.map((channel) => ({
          platform: channel.platform,
          handle: channel.handle,
        })),
      },
    },
  });

  return { creatorId: creator.id, organizationId: organization.id, name };
}

export async function seedCreatorWithVerifiedConnect(
  stripe: FakeStripeClient = new FakeStripeClient(),
  options: SeedCreatorOptions = {},
): Promise<SeededCreator & { stripeAccountId: string }> {
  const stripeAccountId = await stripe.seedConnectAccount({ verified: true });
  const creator = await seedCreator({
    ...options,
    stripeAccountId,
    stripeVerified: true,
  });
  return { ...creator, stripeAccountId };
}

export interface SeedCampaignLineItem {
  creatorId: string;
  description?: string;
  amountCents?: number;
}

export interface SeededCampaign {
  campaignId: string;
  name: string;
  currency: string;
  lineItemIds: string[];
}

export async function seedCampaign(
  brandId: string,
  lineItems: SeedCampaignLineItem[],
  options: { name?: string } = {},
): Promise<SeededCampaign> {
  const suffix = uniqueSuffix();
  const name = options.name ?? `Seed Campaign ${suffix}`;

  const brand = await prisma.brand.findUniqueOrThrow({
    where: { id: brandId },
    select: { currency: true },
  });

  const campaign = await prisma.campaign.create({
    data: {
      name,
      status: "draft",
      currency: brand.currency,
      brandId,
      lineItems: {
        create: lineItems.map((item, index) => {
          const description = item.description ?? `Line item ${index + 1}`;
          return {
            description,
            amount: item.amountCents ?? 50_000,
            creatorId: item.creatorId,
            deliverable: { create: { description } },
          };
        }),
      },
    },
    include: { lineItems: { select: { id: true } } },
  });

  return {
    campaignId: campaign.id,
    name,
    currency: campaign.currency,
    lineItemIds: campaign.lineItems.map((item) => item.id),
  };
}
