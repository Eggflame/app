"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface MetricChipProps {
  icon: LucideIcon;
  /** Tabular-numeral text shown in the chip, e.g. "5 clicks". */
  label: ReactNode;
  /** Detail shown in the tooltip on hover; omit when the label says it all. */
  tooltip?: ReactNode;
  /** Tints the icon with the brand color, e.g. when the metric is non-zero. */
  active?: boolean;
  className?: string;
}

/**
 * Bordered, muted count chip with an icon and a tooltip for detail. The
 * shared shape behind every inline metric (clicks, views, ...); feature code
 * only supplies the icon, label, and tooltip content.
 */
export function MetricChip({
  icon: Icon,
  label,
  tooltip,
  active = false,
  className,
}: MetricChipProps) {
  const chip = (
    <span
      className={cn(
        "inline-flex shrink-0 cursor-default items-center gap-1 rounded-md border bg-muted/50 px-1.5 py-0.5 text-muted-foreground text-xs",
        className,
      )}
    >
      <Icon className={cn("size-3.5", active && "text-primary")} />
      <span className="tabular-nums">{label}</span>
    </span>
  );
  if (tooltip === undefined) return chip;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
