"use client";

import { Placeholder } from "@/components/shared/placeholder";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function CreatorsCell({ names }: { names: string[] }) {
  if (names.length === 0) return <Placeholder tone="muted" />;
  const shown = names.slice(0, 2);
  const rest = names.length - shown.length;
  const cell = (
    <span className="text-muted-foreground">
      {shown.join(", ")}
      {rest > 0 && (
        <span className="ml-1 text-muted-foreground/60">+{rest}</span>
      )}
    </span>
  );
  if (rest === 0) return cell;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-default">{cell}</span>
      </TooltipTrigger>
      <TooltipContent>{names.join(", ")}</TooltipContent>
    </Tooltip>
  );
}
