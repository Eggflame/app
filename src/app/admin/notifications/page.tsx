import type { Metadata } from "next";
import { NotificationsDataTable } from "@/features/notifications/components/admin/data-table";
import { getAdminNotificationsForUser } from "@/features/notifications/db";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Notifications" };

async function NotificationsPage() {
  const { user } = await requireAdmin();
  const { items, unreadCount } = await getAdminNotificationsForUser(user.id, {
    limit: null,
  });

  return (
    <div className="container mx-auto space-y-6">
      <header>
        <h1 className="text-[22px] font-semibold tracking-tight">
          Notifications
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {unreadCount === 0 ? "All caught up." : `${unreadCount} unread`}
        </p>
      </header>
      <NotificationsDataTable data={items} />
    </div>
  );
}

export default NotificationsPage;
