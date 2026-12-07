import type { Prisma } from "@/generated/prisma/client";
import type { ChannelPlatform } from "@/generated/prisma/enums";

export const tableCreatorSelect = {
  id: true,
  organization: { select: { name: true, logo: true } },
  channels: {
    select: { id: true, platform: true, handle: true },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.CreatorSelect;

export interface TableCreator {
  id: string;
  name: string;
  image: string | null;
  channels: { id: string; platform: ChannelPlatform; handle: string }[];
}

export function toTableCreator(
  creator: Prisma.CreatorGetPayload<{ select: typeof tableCreatorSelect }>,
): TableCreator {
  return {
    id: creator.id,
    name: creator.organization.name,
    image: creator.organization.logo,
    channels: creator.channels,
  };
}

export function uniqueCreators(
  creators: (TableCreator | null | undefined)[],
): TableCreator[] {
  const byId = new Map<string, TableCreator>();
  for (const creator of creators) {
    if (creator && !byId.has(creator.id)) byId.set(creator.id, creator);
  }
  return [...byId.values()];
}
