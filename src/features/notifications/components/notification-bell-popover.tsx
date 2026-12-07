"use client";

import { ArrowRight, Bell, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import {
  adminMarkAllNotificationsReadAction,
  adminMarkNotificationReadAction,
} from "@/features/notifications/actions";
import type { AdminNotificationItem } from "@/features/notifications/db";
import { notificationHref } from "@/features/notifications/routing";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  items: AdminNotificationItem[];
  unreadCount: number;
};

export function NotificationBellPopover({ items, unreadCount }: Props) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { isMobile } = useSidebar();

  const markOne = useAction(adminMarkNotificationReadAction);
  const markAll = useAction(adminMarkAllNotificationsReadAction);

  const handleClick = async (n: AdminNotificationItem) => {
    const href = notificationHref(n);
    if (!n.readAt) {
      // Await so the mark-read request isn't aborted by the navigation
      // that follows. Otherwise a reload shows the row unread again.
      await markOne.executeAsync({ id: n.id });
    }
    if (href) {
      setOpen(false);
      router.push(href);
    }
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0) return;
    await markAll.executeAsync({});
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SidebarMenuButton
          tooltip={{ children: "Notifications", hidden: false }}
          className="relative w-8 justify-center overflow-visible"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : "Notifications"
          }
        >
          <Bell />
          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              aria-hidden="true"
              className="absolute -top-1 -right-1 h-4 min-w-4 rounded-full border-transparent bg-destructive px-1 text-destructive-foreground text-[10px] tabular-nums"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </Badge>
          )}
        </SidebarMenuButton>
      </PopoverTrigger>
      <PopoverContent
        side={isMobile ? "bottom" : "right"}
        align="start"
        collisionPadding={8}
        className="max-h-(--radix-popover-content-available-height) w-96 max-w-[calc(100vw-1rem)] p-0"
      >
        <div className="flex items-center justify-between border-b px-3 py-2">
          <div className="text-sm font-medium">Notifications</div>
          <Button
            variant="ghost"
            size="sm"
            disabled={unreadCount === 0 || markAll.isExecuting}
            onClick={handleMarkAll}
          >
            <Check className="mr-1 size-3.5" />
            Mark all read
          </Button>
        </div>
        <div className="max-h-96 min-h-0 flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-muted-foreground">
              You're all caught up.
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((n) => {
                const href = notificationHref(n);
                const body = (
                  <div className="flex w-full gap-2 px-3 py-2 text-left hover:bg-accent">
                    <span
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        n.readAt ? "bg-transparent" : "bg-primary",
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={cn(
                          "text-sm",
                          n.readAt ? "text-muted-foreground" : "font-medium",
                        )}
                      >
                        {n.title}
                      </div>
                      {n.body && (
                        <div className="mt-0.5 truncate text-xs text-muted-foreground">
                          {n.body}
                        </div>
                      )}
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {formatDateTime(n.createdAt)}
                      </div>
                    </div>
                  </div>
                );
                return (
                  <li key={n.id}>
                    {href ? (
                      <Link
                        href={href}
                        onClick={(e) => {
                          e.preventDefault();
                          handleClick(n);
                        }}
                        className="block"
                      >
                        {body}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleClick(n)}
                        className="block w-full"
                      >
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="border-t">
          <Link
            href="/admin/notifications"
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-1 px-3 py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            See all notifications
            <ArrowRight className="size-3" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
