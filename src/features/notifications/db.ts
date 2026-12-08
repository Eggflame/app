import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

const DEFAULT_LIST_LIMIT = 30;

export async function createNotification(
  data: Prisma.NotificationUncheckedCreateInput,
) {
  return await db.notification.create({ data });
}

export async function getOrganizationOwnerUserIds(organizationId: string) {
  // biome-ignore lint/plugin/no-unbounded-find-many: owners of one organization
  const owners = await db.member.findMany({
    where: { organizationId, role: "owner" },
    select: { userId: true },
  });
  return owners.map((o) => o.userId);
}

/**
 * Prisma's MongoDB connector does not match `readAt: null` against documents
 * that have the field unset (which is how we persist "unread". We just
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
  /** For entity="payout", the parent campaignId. Used to build the deep link. */
  campaignId: string | null;
};

export async function getAdminNotificationsForUser(
  userId: string,
  opts: { limit?: number | null } = {},
): Promise<{ items: AdminNotificationItem[]; unreadCount: number }> {
  const take =
    opts.limit === null ? undefined : (opts.limit ?? DEFAULT_LIST_LIMIT);
  const [rows, unreadCount] = await Promise.all([
    // biome-ignore lint/plugin/no-unbounded-find-many: #891 pages this list; the admin page asks for all
    db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      ...(take !== undefined ? { take } : {}),
    }),
    db.notification.count({ where: { userId, ...UNREAD_FILTER } }),
  ]);

  const payoutIds = rows.flatMap((r) =>
    r.entity === "payout" && r.entityId ? [r.entityId] : [],
  );

  const payouts = payoutIds.length
    ? // biome-ignore lint/plugin/no-unbounded-find-many: one row per given id
      await db.payout.findMany({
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
