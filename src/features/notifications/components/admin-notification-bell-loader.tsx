import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getAdminNotificationsForUser } from "@/features/notifications/db";

type Props = {
  userId: string;
};

export async function AdminNotificationBellLoader({ userId }: Props) {
  const { items, unreadCount } = await getAdminNotificationsForUser(userId);
  return (
    <NotificationBell initialItems={items} initialUnreadCount={unreadCount} />
  );
}
