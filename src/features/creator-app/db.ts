import { safeChannelUrl } from "@/features/creators/channel-url";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { db } from "@/lib/prisma";

export const getCreatorForMember = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  return await db.creator.findFirst({
    where: {
      organization: { members: { some: { userId } } },
      ...(activeOrganizationId ? { organizationId: activeOrganizationId } : {}),
    },
    include: { organization: true },
  });
};

export const creatorHasChannels = async (creatorId: string) => {
  const count = await db.channel.count({ where: { creatorId } });
  return count > 0;
};

export const saveCreatorOnboarding = async ({
  creatorId,
  organizationId,
  creatorName,
  country,
  channels,
}: {
  creatorId: string;
  organizationId: string;
  creatorName: string;
  country: string;
  channels: { platform: ChannelPlatform; handle: string; url: string | null }[];
}) => {
  await db.$transaction([
    db.organization.update({
      where: { id: organizationId },
      data: { name: creatorName },
    }),
    db.creator.update({
      where: { id: creatorId },
      data: { taxCountry: country },
    }),
    db.channel.deleteMany({ where: { creatorId } }),
    db.channel.createMany({
      data: channels.map((channel) => ({ ...channel, creatorId })),
    }),
  ]);
};

const campaignSummary = {
  select: {
    id: true,
    name: true,
    status: true,
    currency: true,
    brand: { select: { organization: { select: { name: true } } } },
  },
} as const;

export const getCreatorWorkItems = async (creatorId: string) => {
  return await db.campaignLineItem.findMany({
    where: {
      creatorId,
      campaign: { status: { notIn: ["draft", "cancelled"] } },
    },
    select: {
      id: true,
      description: true,
      amount: true,
      campaign: campaignSummary,
      deliverable: {
        select: {
          description: true,
          status: true,
          deadline: true,
          publishedUrl: true,
        },
      },
      payouts: {
        select: {
          stripeTransferId: true,
          stripeTransferCreatedAt: true,
          createdAt: true,
          selfBilledInvoice: { select: { stripeInvoicePdf: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
};

export const getReleasedPayouts = async (creatorId: string) => {
  return await db.payout.findMany({
    where: { lineItem: { is: { creatorId } }, stripeTransferId: { not: null } },
    select: {
      id: true,
      createdAt: true,
      currency: true,
      stripeTransferAmount: true,
      stripeTransferCurrency: true,
      stripeTransferCreatedAt: true,
      creatorCurrencyAmount: true,
      creatorCurrency: true,
      campaign: campaignSummary,
      lineItem: { select: { amount: true } },
      selfBilledInvoice: { select: { stripeInvoicePdf: true } },
    },
    orderBy: { createdAt: "desc" },
  });
};

export const getCreatorChannels = async (creatorId: string) => {
  const channels = await db.channel.findMany({
    where: { creatorId },
    select: {
      id: true,
      platform: true,
      handle: true,
      url: true,
      followerCount: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return channels.map((channel) => ({
    id: channel.id,
    platform: channel.platform,
    handle: channel.handle,
    url: safeChannelUrl(channel.url),
    followerCount: channel.followerCount ?? undefined,
  }));
};
