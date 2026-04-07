import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

export const getUsersPaginated = async (options: {
  cursor?: string | null;
  pageSize?: number;
  order?: "asc" | "desc" | null;
}) => {
  const take = options.pageSize ?? 20;
  return await db.user.findMany({
    take: take + 1,
    ...(options.cursor ? { skip: 1, cursor: { id: options.cursor } } : {}),
    orderBy: { createdAt: options.order ?? "desc" },
  });
};

export const getUserById = async (id: string) => {
  return await db.user.findUnique({ where: { id } });
};

export const deleteUser = async (id: string) => {
  return await db.user.delete({ where: { id } });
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
  const [user, apikeys] = await Promise.all([
    db.user.findUnique({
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
      },
    }),
    db.apikey.findMany({
      where: { referenceId: id },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  if (!user) return null;
  return { ...user, apikeys };
};

export const countActiveSessions = async () => {
  return await db.session.count({
    where: { expiresAt: { gt: new Date() } },
  });
};

export const updateUser = async (id: string, data: Prisma.UserUpdateInput) => {
  return await db.user.update({
    where: { id },
    data,
  });
};

export const deleteSessionByToken = async (token: string) => {
  return await db.session.delete({
    where: { token },
  });
};

export const deleteSessionsByUserId = async (userId: string) => {
  return await db.session.deleteMany({
    where: { userId },
  });
};

export const hasPassword = async (userId: string) => {
  const account = await db.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  });
  return !!account?.password;
};

export const checkEmailVerified = async (email: string) => {
  const user = await db.user.findUnique({
    where: { email },
    select: { emailVerified: true },
  });
  return !!user?.emailVerified;
};
