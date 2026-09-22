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
