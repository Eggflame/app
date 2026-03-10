import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export const updateUser = async (id: string, data: Prisma.UserUpdateInput) => {
  return await db.user.update({
    where: { id },
    data,
  });
};

export const countUsers = async () => {
  return await db.user.count();
};

export const getRecentUsers = async (take: number = 5) => {
  return await db.user.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, name: true, email: true, createdAt: true },
  });
};

export const getAdminUserWithRelations = async (id: string) => {
  return await db.user.findUnique({
    where: { id },
    include: {
      members: {
        include: {
          organization: {
            select: { id: true, name: true, type: true },
          },
        },
      },
      sessions: {
        where: { expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      },
      apikeys: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
};
