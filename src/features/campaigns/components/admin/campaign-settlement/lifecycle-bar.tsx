"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { LifecycleStage } from "./lifecycle-stages";

export function LifecycleBar({ stages }: { stages: LifecycleStage[] }) {
  return (
    <ol aria-label="Campaign lifecycle" className="flex gap-1">
      {stages.map((stage) => (
        <Tooltip key={stage.key}>
          <TooltipTrigger asChild>
            <li
              aria-label={stageLabel(stage)}
              className="flex-1 cursor-default py-1"
            >
              <div
                className={cn(
                  "h-2 overflow-hidden rounded-full bg-muted",
                  stage.state === "current" && "bg-primary/15",
                  stage.state === "stopped" && "bg-destructive/60",
                )}
              >
                <div
                  className="h-full rounded-full bg-success transition-[width] duration-700 motion-reduce:transition-none"
                  style={{ width: `${stage.fraction * 100}%` }}
                />
              </div>
            </li>
          </TooltipTrigger>
          <TooltipContent>
            <p className="font-medium">{stageLabel(stage)}</p>
            {stage.details.map((line) => (
              <p key={line} className="text-muted-foreground">
                {line}
              </p>
            ))}
          </TooltipContent>
        </Tooltip>
      ))}
    </ol>
  );
}

function stageLabel(stage: LifecycleStage) {
  if (stage.state === "stopped") return `${stage.label} · cancelled here`;
  return stage.label;
}
