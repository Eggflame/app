"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { adminMarkNotificationReadAction } from "@/features/notifications/actions";
import type { AdminNotificationItem } from "@/features/notifications/db";
import { notificationHref } from "@/features/notifications/routing";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  items: AdminNotificationItem[];
  /** When true, body is shown in full instead of single-line truncated. */
  expanded?: boolean;
  emptyLabel?: string;
};

export function NotificationsList({
  items: initial,
  expanded = false,
  emptyLabel = "You're all caught up.",
}: Props) {
  const [items, setItems] = useState(initial);
  const router = useRouter();
  const markOne = useAction(adminMarkNotificationReadAction);

  const handleClick = async (n: AdminNotificationItem) => {
    const href = notificationHref(n);
    if (!n.readAt) {
      setItems((prev) =>
        prev.map((p) => (p.id === n.id ? { ...p, readAt: new Date() } : p)),
      );
      await markOne.executeAsync({ id: n.id });
    }
    if (href) router.push(href);
  };

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <ul className="divide-y rounded-lg border">
      {items.map((n) => {
        const href = notificationHref(n);
        const inner = (
          <div className="flex w-full gap-3 px-4 py-3 text-left hover:bg-muted/40">
            <span
              className={cn(
                "mt-2 h-2 w-2 shrink-0 rounded-full",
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
                <div
                  className={cn(
                    "mt-1 text-xs text-muted-foreground",
                    expanded ? "whitespace-pre-wrap" : "truncate",
                  )}
                >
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
                {inner}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => handleClick(n)}
                className="block w-full"
              >
                {inner}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
