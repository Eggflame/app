import { ArrowRight, Bell } from "lucide-react";
import Link from "next/link";
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import { EmptyState } from "@/components/shared/empty-state";
import { NotificationsList } from "@/features/notifications/components/notifications-list";
import type { AdminNotificationItem } from "@/features/notifications/db";

export function NotificationsCard({
  items,
}: {
  items: AdminNotificationItem[];
}) {
  return (
    <DashboardSection
      className="flex flex-1 flex-col"
      title="Notifications"
      action={
        <Link
          href="/admin/notifications"
          className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
        >
          View all
          <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyState
          variant="panel"
          icon={Bell}
          message="No notifications yet."
        />
      ) : (
        <NotificationsList items={items} />
      )}
    </DashboardSection>
  );
}
