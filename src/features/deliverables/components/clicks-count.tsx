import { MousePointerClick } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  clicksCountLabel,
  type DeliverableClicks,
  deliverableClicksLabel,
} from "@/features/deliverables/tracked-link-clicks";
import { cn } from "@/lib/utils";

export function ClicksCount({
  clicks,
  className,
}: {
  clicks: Extract<DeliverableClicks, { tracked: true }>;
  className?: string;
}) {
  const hasExcluded = clicks.excluded > 0;
  const label = (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-muted-foreground text-xs",
        hasExcluded &&
          "cursor-default underline decoration-dotted underline-offset-4",
        className,
      )}
    >
      <MousePointerClick aria-hidden className="size-3" />
      {clicksCountLabel(clicks.clicks)}
    </span>
  );

  if (!hasExcluded) return label;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{label}</TooltipTrigger>
      <TooltipContent>{deliverableClicksLabel(clicks)}</TooltipContent>
    </Tooltip>
  );
}
