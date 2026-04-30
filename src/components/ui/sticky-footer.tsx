"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface StickyFooterProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Page chrome footer for create/edit pages. Sticks to the viewport bottom
 * within its scrollable parent. Caller composes left/right slots inside.
 */
export function StickyFooter({ children, className }: StickyFooterProps) {
  return (
    <div
      className={cn(
        "sticky bottom-0 left-0 right-0 z-20 flex items-center justify-between gap-4 border-t bg-background py-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface StickyFooterStatusProps {
  saved?: boolean;
  message?: React.ReactNode;
}

export function StickyFooterStatus({ saved, message }: StickyFooterStatusProps) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {saved ? (
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Saved locally
        </span>
      ) : null}
      {saved && message ? <span>·</span> : null}
      {message ? <span>{message}</span> : null}
    </div>
  );
}
