// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { PageTitle } from "@/components/shared/page-title";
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
        <PageTitle>Notifications</PageTitle>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {unreadCount === 0 ? "All caught up." : `${unreadCount} unread`}
        </p>
      </header>
      <NotificationsDataTable data={items} />
    </div>
  );
}

export default NotificationsPage;
