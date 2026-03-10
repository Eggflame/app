import { db } from "@/lib/prisma";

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

export const countActiveSessions = async () => {
  return await db.session.count({
    where: { expiresAt: { gt: new Date() } },
  });
};
