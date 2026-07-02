import { AlertTriangle, ArrowUpRight, Check } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Step, StepState } from "./types";

export function Timeline({ steps }: { steps: Step[] }) {
  // Decoupled sign-off means several steps can be `current` at once. Only one —
  // the first error, else the first current — earns the tinted highlight box so
  // the rail reads as "here is the one thing to do", not "several at once".
  const errorIndex = steps.findIndex((s) => s.state === "error");
  const currentIndex = steps.findIndex((s) => s.state === "current");
  const primaryIndex = errorIndex !== -1 ? errorIndex : currentIndex;

  return (
    <ol className="relative">
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const isPrimary = idx === primaryIndex;
        const lineColor = step.state === "done" ? "bg-success/60" : "bg-border";
        return (
          <li
            key={step.id}
            aria-current={isPrimary ? "step" : undefined}
            className={cn(
              "relative flex gap-4 pb-6 last:pb-0",
              isPrimary &&
                step.state === "current" &&
                "before:absolute before:-inset-x-3 before:-inset-y-1 before:rounded-lg before:bg-primary/[0.04] before:ring-1 before:ring-primary/15 before:-z-10",
              isPrimary &&
                step.state === "error" &&
                "before:absolute before:-inset-x-3 before:-inset-y-1 before:rounded-lg before:bg-destructive/[0.04] before:ring-1 before:ring-destructive/15 before:-z-10",
            )}
          >
            {!isLast && (
              <span
                className={cn(
                  "absolute left-[11px] top-6 bottom-0 w-px motion-safe:transition-colors motion-safe:duration-500",
                  lineColor,
                )}
              />
            )}
            <StepMarker state={step.state} index={idx + 1} />
            <div className="min-w-0 flex-1 pt-0.5">
              <StepHeader step={step} />
              {step.action && <div className="mt-2">{step.action}</div>}
              {step.children && <div className="mt-3">{step.children}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-2 pt-0.5">
              <StateChip state={step.state} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StepHeader({ step }: { step: Step }) {
  const labelClass = cn(
    "text-sm font-medium leading-tight",
    step.state === "current" && "text-foreground",
    step.state === "done" && "text-foreground",
    step.state === "pending" && "text-muted-foreground",
    step.state === "error" && "text-foreground",
  );

  if (step.linkHref) {
    return (
      <Link
        href={step.linkHref}
        target="_blank"
        rel="noreferrer"
        className="group/step -m-2 block rounded-md px-2 py-1 transition-colors hover:bg-muted/50 w-fit"
      >
        <div className="flex items-center gap-1.5">
          <p className={labelClass}>{step.label}</p>
          <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover/step:opacity-100" />
        </div>
        {step.meta && (
          <div className="mt-1 text-xs text-muted-foreground">{step.meta}</div>
        )}
      </Link>
    );
  }

  return (
    <>
      <p className={labelClass}>{step.label}</p>
      {step.meta && (
        <div className="mt-1 text-xs text-muted-foreground">{step.meta}</div>
      )}
    </>
  );
}

function StepMarker({ state, index }: { state: StepState; index: number }) {
  return (
    <div
      className={cn(
        "relative z-10 flex size-[22px] shrink-0 items-center justify-center rounded-full ring-1 bg-background motion-safe:transition-colors motion-safe:duration-300",
        state === "done" && "bg-success/15 text-success ring-success/40",
        state === "current" &&
          "bg-primary/15 text-primary ring-2 ring-primary/50",
        state === "pending" && "text-muted-foreground/60 ring-border",
        state === "error" &&
          "bg-destructive/15 text-destructive ring-2 ring-destructive/50",
      )}
    >
      {state === "current" && (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full bg-primary/40 motion-safe:animate-[soft-pulse_2.5s_ease-out_infinite]"
        />
      )}
      <span className="relative z-[1]">
        {state === "done" ? (
          <Check className="size-3" />
        ) : state === "error" ? (
          <AlertTriangle className="size-3" />
        ) : (
          <span className="text-[10px] font-semibold">{index}</span>
        )}
      </span>
    </div>
  );
}

function StateChip({ state }: { state: StepState }) {
  if (state === "error") {
    return (
      <span className="self-start rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-destructive motion-safe:animate-in motion-safe:fade-in">
        Action needed
      </span>
    );
  }
  return null;
}
