import type { Apikey } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export const updateApiKey = async (id: string, data: Partial<Apikey>) => {
  return await db.apikey.update({
    where: {
      id,
    },
    data,
  });
};

export const deleteApiKey = async (id: string) => {
  return await db.apikey.delete({
    where: {
      id,
    },
  });
};

export const getApiKeysByUserIds = async (userIds: string[]) => {
  return await db.apikey.findMany({
    where: { userId: { in: userIds } },
    include: {
      user: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
};
