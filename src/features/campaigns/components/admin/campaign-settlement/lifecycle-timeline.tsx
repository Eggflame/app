"use client";

import { cn } from "@/lib/utils";
import type { LifecycleStage, LifecycleStageState } from "./lifecycle-stages";
import { RailStage, type StageDotState } from "./settlement-rail";

const DOT_STATE: Record<LifecycleStageState, StageDotState> = {
  done: "done",
  current: "current",
  waiting: "waiting",
  pending: "pending",
  stopped: "error",
};

export function LifecycleTimeline({ stages }: { stages: LifecycleStage[] }) {
  return (
    <ol aria-label="Campaign lifecycle" className="flex flex-col">
      {stages.map((stage, index) => (
        <li key={stage.key}>
          <RailStage
            state={DOT_STATE[stage.state]}
            label={stage.label}
            muted={stage.state === "pending"}
            isLast={index === stages.length - 1}
          >
            {stage.caption && (
              <p
                className={cn(
                  "text-[13px] leading-snug",
                  stage.state === "stopped"
                    ? "text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {stage.caption}
              </p>
            )}
          </RailStage>
        </li>
      ))}
    </ol>
  );
}
