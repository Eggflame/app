"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

export type StickyFooterVariant = "save" | "actions";

/**
 * Both variants render the same flush border-t bar: a floating rounded card
 * for `actions` read as visually inconsistent with the `save` bar right next
 * to it in the same app. `variant` stays as a prop so call sites still
 * document which paradigm a footer belongs to, and content/emphasis are free
 * to diverge later, but the structural chrome never should.
 */
export function stickyFooterVariantClassName(
  variant: StickyFooterVariant,
): string {
  switch (variant) {
    case "save":
    case "actions":
      return "border-t bg-background/85 py-3 backdrop-blur-sm";
  }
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
