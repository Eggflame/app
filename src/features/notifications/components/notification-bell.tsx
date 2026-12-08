import { getAdminNotificationsForUser } from "@/features/notifications/db";
import { NotificationBellPopover } from "./notification-bell-popover";

type Props = {
  userId: string;
};

export async function NotificationBell({ userId }: Props) {
  const notifications = await getAdminNotificationsForUser(userId);
  const { items, unreadCount } = notifications;
  return <NotificationBellPopover items={items} unreadCount={unreadCount} />;
}
