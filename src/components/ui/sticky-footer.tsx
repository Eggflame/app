"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

export type StickyFooterVariant = "save" | "actions";

/**
 * Chrome per variant, kept as a pure function so it's covered by a unit test
 * without rendering React. `save` is a thin, transient bar for unsaved form
 * changes; `actions` is a heavier bordered panel for irreversible, whole-record
 * state transitions, so the two read as different things at a glance.
 */
export function stickyFooterVariantClassName(
  variant: StickyFooterVariant,
): string {
  return variant === "save"
    ? "border-t bg-background/85 py-3 backdrop-blur-sm"
    : "rounded-t-xl border bg-card px-4 py-3 shadow-md backdrop-blur-sm";
}

interface StickyFooterProps {
  variant: StickyFooterVariant;
  children: React.ReactNode;
  className?: string;
}

/**
 * Page chrome footer for create/edit pages and record-level action bars. Pins
 * to the viewport bottom while scrolled, releases when the content's end is
 * in view. Caller composes left/right slots inside.
 */
export function StickyFooter({
  variant,
  children,
  className,
}: StickyFooterProps) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-20 mt-8 flex items-center justify-between gap-4",
        stickyFooterVariantClassName(variant),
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
