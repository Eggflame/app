import { db } from "@/lib/prisma";

const DEFAULT_LIST_LIMIT = 30;

/**
 * Prisma's MongoDB connector does not match `readAt: null` against documents
 * that have the field unset (which is how we persist "unread" — we just
 * never write the column). Use the field-state filter to match unread rows
 * consistently across find/count/update.
 */
const UNREAD_FILTER = { readAt: { isSet: false } } as const;

export type AdminNotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  entity: string | null;
  entityId: string | null;
  readAt: Date | null;
  createdAt: Date;
  /** For entity="payout", the parent campaignId — used to build the deep link. */
  campaignId: string | null;
};

export async function getAdminNotificationsForUser(
  userId: string,
  opts: { limit?: number | null } = {},
): Promise<{ items: AdminNotificationItem[]; unreadCount: number }> {
  const take =
    opts.limit === null ? undefined : (opts.limit ?? DEFAULT_LIST_LIMIT);
  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      ...(take !== undefined ? { take } : {}),
    }),
    db.notification.count({ where: { userId, ...UNREAD_FILTER } }),
  ]);

  const payoutIds = rows
    .filter((r) => r.entity === "payout" && r.entityId)
    .map((r) => r.entityId as string);

  const payouts = payoutIds.length
    ? await db.payout.findMany({
        where: { id: { in: payoutIds } },
        select: { id: true, campaignId: true },
      })
    : [];
  const payoutToCampaign = new Map(payouts.map((p) => [p.id, p.campaignId]));

  const items: AdminNotificationItem[] = rows.map((r) => ({
    id: r.id,
    type: r.type as string,
    title: r.title,
    body: r.body,
    entity: r.entity,
    entityId: r.entityId,
    readAt: r.readAt,
    createdAt: r.createdAt,
    campaignId:
      r.entity === "payout" && r.entityId
        ? (payoutToCampaign.get(r.entityId) ?? null)
        : null,
  }));

  return { items, unreadCount };
}

export async function markAdminNotificationRead(
  userId: string,
  notificationId: string,
): Promise<void> {
  await db.notification.updateMany({
    where: { id: notificationId, userId, ...UNREAD_FILTER },
    data: { readAt: new Date() },
  });
}

export async function markAllAdminNotificationsRead(
  userId: string,
): Promise<void> {
  await db.notification.updateMany({
    where: { userId, ...UNREAD_FILTER },
    data: { readAt: new Date() },
  });
}

export async function bulkMarkAdminNotificationsRead(
  userId: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await db.notification.updateMany({
    where: { id: { in: ids }, userId, ...UNREAD_FILTER },
    data: { readAt: new Date() },
  });
}

export async function bulkDeleteAdminNotifications(
  userId: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await db.notification.deleteMany({
    where: { id: { in: ids }, userId },
  });
}
