import type { Address } from "../../generated/prisma/client";
import type {
  CampaignStatus,
  ChannelPlatform,
} from "../../generated/prisma/enums";
import type { FakeStripeClient } from "../fakes";
import { prisma } from "./db";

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
  billingAddress?: Address | null;
  taxId?: string | null;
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
      billingAddress: options.billingAddress ?? undefined,
      taxId: options.taxId ?? undefined,
    },
  });

  return {
    brandId: brand.id,
    organizationId: organization.id,
    name,
    billingEmail,
  };
}

export interface SeededMember {
  userId: string;
  email: string;
}

export async function seedOrganizationMember(
  organizationId: string,
  role: "owner" | "admin" | "member",
): Promise<SeededMember> {
  const email = `${role}-${uniqueSuffix()}@example.com`;

  const user = await prisma.user.create({
    data: { name: `Seed ${role}`, email, emailVerified: true, role: "user" },
  });

  await prisma.member.create({
    data: { organizationId, userId: user.id, role, createdAt: new Date() },
  });

  return { userId: user.id, email };
}

export interface SeedCreatorChannel {
  platform: ChannelPlatform;
  handle: string;
}

export interface SeedCreatorOptions {
  name?: string;
  currency?: string;
  taxCountry?: string;
  taxIdTypes?: string[];
  stripeAccountId?: string | null;
  stripeVerified?: boolean;
  selfBillingAgreedAt?: Date | null;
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
      taxIdTypes: options.taxIdTypes ?? [],
      stripeAccountId: options.stripeAccountId ?? null,
      stripeVerified: options.stripeVerified ?? false,
      selfBillingAgreedAt:
        options.selfBillingAgreedAt === undefined
          ? new Date()
          : options.selfBillingAgreedAt,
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

export interface SeedCreatorOwnerOptions {
  hasPassword?: boolean;
}

export async function seedCreatorOwner(
  organizationId: string,
  options: SeedCreatorOwnerOptions = {},
): Promise<{ userId: string; email: string }> {
  const suffix = uniqueSuffix();
  const email = `seed-owner-${suffix}@example.com`;
  const user = await prisma.user.create({
    data: {
      email,
      name: `Seed Owner ${suffix}`,
      role: "user",
      emailVerified: true,
      members: {
        create: { organizationId, role: "owner", createdAt: new Date() },
      },
      accounts: options.hasPassword
        ? {
            create: {
              accountId: `seed-owner-${suffix}`,
              providerId: "credential",
              password: "seeded",
            },
          }
        : undefined,
    },
  });
  return { userId: user.id, email };
}

export interface SeededChannel {
  channelId: string;
  platform: ChannelPlatform;
  handle: string;
}

export async function seedChannel(
  creatorId: string,
  options: Partial<SeedCreatorChannel> = {},
): Promise<SeededChannel> {
  const suffix = uniqueSuffix();
  const platform = options.platform ?? ("instagram" as ChannelPlatform);
  const handle = options.handle ?? `@seed-channel-${suffix}`;

  const channel = await prisma.channel.create({
    data: { creatorId, platform, handle },
  });

  return { channelId: channel.id, platform, handle };
}

export async function seedCreatorWithVerifiedConnect(
  stripe: FakeStripeClient,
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
  options: { name?: string; brief?: string } = {},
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
      brief: options.brief,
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

export interface SeedBillableCampaignOptions {
  /** One line item per entry; defaults to a single 50 000 cent item. */
  amounts?: number[];
  brand?: Omit<SeedBrandOptions, "stripeCustomerId">;
}

export interface SeededBillableCampaign {
  brand: SeededBrand;
  creator: SeededCreator & { stripeAccountId: string };
  campaign: SeededCampaign;
  customerId: string;
}

/**
 * A *draft* campaign whose brand and creator are both wired up on Stripe, i.e.
 * exactly the precondition `activateCampaign` demands. Specs that need an
 * activated campaign drive the UI from here, so activation stays under test.
 */
export async function seedBillableCampaign(
  stripe: FakeStripeClient,
  options: SeedBillableCampaignOptions = {},
): Promise<SeededBillableCampaign> {
  const customerId = await stripe.seedCustomer();
  const brand = await seedBrand({
    ...options.brand,
    stripeCustomerId: customerId,
  });
  const creator = await seedCreatorWithVerifiedConnect(stripe);
  const campaign = await seedCampaign(
    brand.brandId,
    (options.amounts ?? [50_000]).map((amountCents) => ({
      creatorId: creator.creatorId,
      amountCents,
    })),
  );

  return { brand, creator, campaign, customerId };
}

/**
 * The subset of a seeded creator a payout scenario needs. Deliberately not an
 * intersection with `SeededCreator & { stripeAccountId: string }`: callers
 * pass creators that are *not* verified on Stripe, and the scenario makes no
 * claim either way.
 */
export interface ScenarioCreator {
  creatorId: string;
  name: string;
  stripeAccountId: string | null;
}

export interface SeedPayoutScenarioOptions {
  invoiceStatus?: "open" | "paid" | "void";
  deliverableApproved?: boolean;
  creator?: ScenarioCreator;
  amountCents?: number;
  brand?: Omit<SeedBrandOptions, "stripeCustomerId">;
  campaign?: { name?: string; brief?: string };
}

export interface SeededPayoutScenario {
  brand: SeededBrand;
  creator: ScenarioCreator;
  campaign: SeededCampaign;
  lineItemId: string;
  payoutId: string;
  stripeInvoiceId: string;
}

/**
 * A pending payout on an active campaign, written straight to the database.
 * The brand invoice is also planted in the fake Stripe, because the platform
 * webhook and the admin invoice surfaces re-fetch the invoice by its Stripe id
 * rather than trusting stored state.
 *
 * `activatedAt` is set because `activateCampaign` always writes it; an active
 * campaign without it is a state no production path can produce.
 */
export async function seedPayoutScenario(
  stripe: FakeStripeClient,
  options: SeedPayoutScenarioOptions = {},
): Promise<SeededPayoutScenario> {
  const amountCents = options.amountCents ?? 50_000;
  const customerId = await stripe.seedCustomer();
  const brand = await seedBrand({
    ...options.brand,
    stripeCustomerId: customerId,
  });
  const creator =
    options.creator ?? (await seedCreatorWithVerifiedConnect(stripe));
  const campaign = await seedCampaign(
    brand.brandId,
    [{ creatorId: creator.creatorId, amountCents }],
    options.campaign,
  );
  await prisma.campaign.update({
    where: { id: campaign.campaignId },
    data: { status: "active", activatedAt: new Date() },
  });

  const invoiceStatus = options.invoiceStatus ?? "open";
  const stripeInvoiceId = await stripe.seedInvoice({
    customer: customerId,
    amountCents,
    status: invoiceStatus,
  });
  await prisma.invoice.create({
    data: {
      stripeInvoiceId,
      brandId: brand.brandId,
      campaignId: campaign.campaignId,
      currency: campaign.currency,
      stripeInvoiceStatus: invoiceStatus,
      ...(invoiceStatus === "paid"
        ? {
            stripeInvoiceAmountDue: amountCents,
            stripeInvoiceAmountPaid: amountCents,
            stripeInvoiceCurrency: "eur",
            stripeInvoicePaidAt: new Date(),
          }
        : {}),
    },
  });

  const lineItemId = campaign.lineItemIds[0];
  if (options.deliverableApproved) {
    await prisma.deliverable.update({
      where: { lineItemId },
      data: { status: "approved" },
    });
  }

  const payout = await prisma.payout.create({
    data: {
      campaignId: campaign.campaignId,
      lineItemId,
      currency: campaign.currency,
    },
  });

  return {
    brand,
    creator,
    campaign,
    lineItemId,
    payoutId: payout.id,
    stripeInvoiceId,
  };
}

export async function setCampaignStatus(
  campaignId: string,
  status: CampaignStatus,
): Promise<void> {
  await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      status,
      activatedAt: status === "draft" ? null : new Date(),
      completedAt: status === "completed" ? new Date() : null,
    },
  });
}

export interface SeededDeliverables {
  brand: SeededBrand;
  creator: SeededCreator;
  channel: SeededChannel;
  campaign: SeededCampaign;
  trackedDeliverableId: string;
  untrackedDeliverableId: string;
  slug: string;
}

export async function seedDeliverables(
  status: CampaignStatus,
): Promise<SeededDeliverables> {
  const brand = await seedBrand();
  const creator = await seedCreator();
  const channel = await seedChannel(creator.creatorId, { platform: "youtube" });
  const campaign = await seedCampaign(
    brand.brandId,
    [
      { creatorId: creator.creatorId, description: "## Tracked\n\nShow it." },
      { creatorId: creator.creatorId, description: "Untracked" },
    ],
    { brief: "## Brief" },
  );
  await setCampaignStatus(campaign.campaignId, status);

  const [tracked, untracked] = await Promise.all(
    campaign.lineItemIds.map((lineItemId) =>
      prisma.deliverable.findUniqueOrThrow({
        where: { lineItemId },
        select: { id: true },
      }),
    ),
  );
  const slug = `t${uniqueSuffix().replace(/[^0-9a-z]/g, "")}`;

  await prisma.deliverable.update({
    where: { id: tracked.id },
    data: {
      channelId: channel.channelId,
      publishedUrl: "https://www.youtube.com/watch?v=seeded",
      trackedLink: {
        create: {
          slug,
          destinationUrl: "https://example.com/product",
          clickCount: 10,
          filteredClickCount: 7,
        },
      },
    },
  });

  return {
    brand,
    creator,
    channel,
    campaign,
    trackedDeliverableId: tracked.id,
    untrackedDeliverableId: untracked.id,
    slug,
  };
}
