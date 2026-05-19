"use client";

import { ArrowRight, Bell, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  adminListNotificationsAction,
  adminMarkAllNotificationsReadAction,
  adminMarkNotificationReadAction,
  type ListAdminNotificationsResult,
} from "@/features/notifications/actions";
import type { AdminNotificationItem } from "@/features/notifications/db";
import { notificationHref } from "@/features/notifications/routing";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 60_000;

type Props = {
  initialItems: AdminNotificationItem[];
  initialUnreadCount: number;
};

export function NotificationBell({ initialItems, initialUnreadCount }: Props) {
  const [items, setItems] = useState(initialItems);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [open, setOpen] = useState(false);
  const router = useRouter();

  const list = useAction(adminListNotificationsAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      applyResult(data);
    },
  });

  const applyResult = (data: ListAdminNotificationsResult) => {
    setItems(data.items);
    setUnreadCount(data.unreadCount);
  };

  const markOne = useAction(adminMarkNotificationReadAction);
  const markAll = useAction(adminMarkAllNotificationsReadAction);

  const refresh = useCallback(() => {
    list.execute({});
  }, [list]);

  useEffect(() => {
    const id = setInterval(refresh, POLL_INTERVAL_MS);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const handleClick = async (n: AdminNotificationItem) => {
    const href = notificationHref(n);
    if (!n.readAt) {
      setItems((prev) =>
        prev.map((p) => (p.id === n.id ? { ...p, readAt: new Date() } : p)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      // Await so the mark-read request isn't aborted by the navigation
      // that follows — otherwise a reload shows the row unread again.
      await markOne.executeAsync({ id: n.id });
    }
    if (href) {
      setOpen(false);
      router.push(href);
    }
  };

  const handleMarkAll = () => {
    if (unreadCount === 0) return;
    const now = new Date();
    setItems((prev) => prev.map((p) => (p.readAt ? p : { ...p, readAt: now })));
    setUnreadCount(0);
    markAll.execute({});
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : "Notifications"
          }
        >
          <Bell className="h-[1.2rem] w-[1.2rem]" />
          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -top-1 -right-1 h-4 min-w-4 rounded-full px-1 text-[10px] tabular-nums"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <div className="text-sm font-medium">Notifications</div>
          <Button
            variant="ghost"
            size="sm"
            disabled={unreadCount === 0 || markAll.isExecuting}
            onClick={handleMarkAll}
          >
            <Check className="mr-1 h-3.5 w-3.5" />
            Mark all read
          </Button>
        </div>
        <div className="max-h-96 overflow-y-auto">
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
                        "mt-1.5 h-2 w-2 shrink-0 rounded-full",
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
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
