"use client";

import { Placeholder } from "@/components/shared/placeholder";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function CreatorsCell({ names }: { names: string[] }) {
  if (names.length === 0) return <Placeholder tone="muted" />;
  const shown = names.slice(0, 2);
  const rest = names.length - shown.length;
  const cell = (
    <div
      className={cn(
        "truncate text-muted-foreground",
        rest > 0 && "cursor-default",
      )}
      title={rest === 0 ? names.join(", ") : undefined}
    >
      {shown.join(", ")}
      {rest > 0 && (
        <span className="ml-1 text-muted-foreground/60">+{rest}</span>
      )}
    </div>
  );
  if (rest === 0) return cell;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{cell}</TooltipTrigger>
      <TooltipContent>{names.join(", ")}</TooltipContent>
    </Tooltip>
  );
}
