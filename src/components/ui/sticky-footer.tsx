"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

interface StickyFooterProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Page chrome footer for create/edit pages and record-level action bars. Pins
 * to the viewport bottom while scrolled, releases when the content's end is
 * in view. Caller composes left/right slots inside.
 */
export function StickyFooter({ children, className }: StickyFooterProps) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-20 mt-8 flex items-center justify-between gap-4",
        "border-t bg-background/85 py-3 backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface StickyFooterStatusProps {
  message?: React.ReactNode;
}

export function StickyFooterStatus({ message }: StickyFooterStatusProps) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {message ? <span>{message}</span> : null}
    </div>
  );
}
