"use client";

import { MousePointerClick } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DeliverableClicks } from "@/features/deliverables/tracked-link-clicks";
import {
  clicksCountLabel,
  deliverableClicksLabel,
} from "@/features/deliverables/tracked-link-clicks";

export function ClicksBadge({
  clicks,
}: {
  clicks: Extract<DeliverableClicks, { tracked: true }>;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex shrink-0 cursor-default items-center gap-1 rounded-md border bg-muted/50 px-1.5 py-0.5 text-xs text-muted-foreground">
          <MousePointerClick
            className={`size-3.5 ${clicks.clicks > 0 ? "text-primary" : ""}`}
          />
          <span className="tabular-nums">
            {clicksCountLabel(clicks.clicks)}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{deliverableClicksLabel(clicks)}</TooltipContent>
    </Tooltip>
  );
}
