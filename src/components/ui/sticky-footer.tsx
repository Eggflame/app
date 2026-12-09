"use client";

import type * as React from "react";
import { WarningIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

interface StickyFooterProps {
  children: React.ReactNode;
  /**
   * Which paradigm this footer belongs to: `save` for the batched-form
   * pattern (`FormShell`, create/edit forms), `actions` for whole-record
   * state transitions on a detail page. Both render identical chrome; this
   * is a label, not a style switch.
   */
  variant: "save" | "actions";
  /**
   * When set, the footer stays mounted and slides open or closed with the
   * same grid-rows reveal the editor toolbar uses. Leave unset for footers
   * that are always shown.
   */
  visible?: boolean;
  className?: string;
}

const FOOTER_CHROME =
  "flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t bg-background/85 py-3 backdrop-blur-sm";

/**
 * Page chrome footer for create/edit pages and record-level action bars. Pins
 * to the viewport bottom while scrolled, releases when the content's end is
 * in view. Caller composes left/right slots inside.
 */
export function StickyFooter({
  children,
  variant,
  visible,
  className,
}: StickyFooterProps) {
  if (visible === undefined) {
    return (
      <div
        data-variant={variant}
        className={cn("sticky bottom-0 z-20 mt-8", FOOTER_CHROME, className)}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      data-variant={variant}
      className={cn(
        "sticky bottom-0 z-20 grid transition-[grid-template-rows,margin,visibility] duration-200 ease-out motion-reduce:transition-none",
        visible
          ? "visible mt-8 grid-rows-[1fr]"
          : "invisible mt-0 grid-rows-[0fr]",
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={FOOTER_CHROME}>{children}</div>
      </div>
    </div>
  );
}

interface StickyFooterStatusProps {
  message?: React.ReactNode;
  blocking?: boolean;
}

export function StickyFooterStatus({
  message,
  blocking,
}: StickyFooterStatusProps) {
  return (
    <div className="mr-auto flex items-center gap-1.5 text-sm text-foreground">
      {message && blocking ? (
        <WarningIcon className="size-4 shrink-0 text-warning" aria-hidden />
      ) : null}
      {/* biome-ignore lint/nursery/noMisusedPromises: React 19 ReactNode includes a Promise, but this prop is never one */}
      {message ? <span>{message}</span> : null}
    </div>
  );
}
