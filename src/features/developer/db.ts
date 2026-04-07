import type { Apikey } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export const getApiKeysByUserIds = async (userIds: string[]) => {
  return await db.apikey.findMany({
    where: { referenceId: { in: userIds } },
    orderBy: { createdAt: "desc" },
  });
};

export const updateApiKey = async (id: string, data: Partial<Apikey>) => {
  return await db.apikey.update({
    where: { id },
    data,
  });
};

export const deleteApiKey = async (id: string) => {
  return await db.apikey.delete({
    where: { id },
  });
};
