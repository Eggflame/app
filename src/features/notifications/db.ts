import { db } from "@/lib/prisma";

export const getNotificationsForUser = async (
  userId: string,
  options: { unreadOnly?: boolean; limit?: number } = {},
) => {
  const { unreadOnly = false, limit = 50 } = options;
  return await db.notification.findMany({
    where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
};

export const getUnreadNotificationCount = async (userId: string) => {
  return await db.notification.count({
    where: { userId, readAt: null },
  });
};

export const markNotificationRead = async (id: string) => {
  return await db.notification.update({
    where: { id },
    data: { readAt: new Date() },
  });
};

export const markAllNotificationsRead = async (userId: string) => {
  return await db.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
};
