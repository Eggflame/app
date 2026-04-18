import { db } from "@/lib/prisma";

export const getChannelsByCreatorId = async (creatorId: string) => {
  return await db.channel.findMany({
    where: { creatorId },
    orderBy: { createdAt: "asc" },
  });
};

export const getChannelById = async (id: string) => {
  return await db.channel.findUnique({ where: { id } });
};
