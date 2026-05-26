import { getAdminNotificationsForUser } from "@/features/notifications/db";
import { NotificationBellPopover } from "./notification-bell-popover";

type Props = {
  userId: string;
};

export async function NotificationBell({ userId }: Props) {
  const { items, unreadCount } = await getAdminNotificationsForUser(userId);
  return <NotificationBellPopover items={items} unreadCount={unreadCount} />;
}
