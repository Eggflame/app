"use client";

import { cn } from "@/lib/utils";
import type { LifecycleStage } from "./lifecycle-stages";
import { StageDot } from "./settlement-rail";

export function LifecycleBar({ stages }: { stages: LifecycleStage[] }) {
  return (
    <section className="rounded-lg border px-4 py-3">
      <ol className="flex flex-col gap-2.5 sm:flex-row sm:gap-2">
        {stages.map((stage, index) => (
          <li
            key={stage.key}
            className="flex min-w-0 items-start gap-2 sm:flex-1"
          >
            <StageDot
              state={stage.state === "stopped" ? "error" : stage.state}
            />
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-[13px] leading-tight font-medium",
                  stage.state === "pending" && "text-muted-foreground",
                  stage.state === "stopped" && "text-destructive",
                )}
              >
                {stage.label}
              </p>
              {(stage.state === "stopped" || stage.fact) && (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {stage.state === "stopped" ? "Cancelled here" : stage.fact}
                </p>
              )}
            </div>
            {index < stages.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  "mt-2 hidden h-px w-4 shrink-0 sm:block",
                  stage.state === "done" ? "bg-success/40" : "bg-border",
                )}
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
