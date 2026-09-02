"use client";

import { AlertTriangle, ArrowUpRight, Clock, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { SettlementStages } from "./settlement-stages";

export type StageDotState =
  | "done"
  | "current"
  | "waiting"
  | "pending"
  | "error"
  | "loading";

export function SettlementRail({
  stages,
  amountLabel,
  releasing,
  retrying,
  onRelease,
  onRetry,
}: {
  stages: SettlementStages;
  amountLabel: string;
  releasing: boolean;
  retrying: boolean;
  onRelease: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col">
      <RailStage state={stages.approved.state} label="Approved">
        {stages.approved.fact && <Fact>{stages.approved.fact}</Fact>}
      </RailStage>
      <RailStage state={stages.released.state} label="Released">
        <ReleasedFact
          stage={stages.released}
          amountLabel={amountLabel}
          releasing={releasing}
          onRelease={onRelease}
        />
      </RailStage>
      <RailStage state={stages.selfBilled.state} label="Self-billed" isLast>
        <SelfBilledFact
          stage={stages.selfBilled}
          retrying={retrying}
          onRetry={onRetry}
        />
      </RailStage>
    </div>
  );
}

function ReleasedFact({
  stage,
  amountLabel,
  releasing,
  onRelease,
}: {
  stage: SettlementStages["released"];
  amountLabel: string;
  releasing: boolean;
  onRelease: () => void;
}) {
  if (stage.state === "done") {
    return (
      <>
        <Fact>{stage.fact}</Fact>
        {stage.transferUrl && (
          <RailLink href={stage.transferUrl}>Stripe transfer</RailLink>
        )}
      </>
    );
  }
  if (stage.state === "waiting") {
    return (
      <p className="text-[13px] leading-snug text-muted-foreground">
        {stage.amountFragment} · waiting on the{" "}
        {stage.invoiceHref ? (
          <Link
            href={stage.invoiceHref}
            className="underline-offset-4 hover:text-foreground hover:underline"
          >
            brand invoice
          </Link>
        ) : (
          "brand invoice"
        )}
      </p>
    );
  }
  if (stage.state === "current") {
    return (
      <>
        <Fact>{stage.fact}</Fact>
        {stage.releasable ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-1.5 h-7 text-xs"
            disabled={releasing}
            onClick={onRelease}
          >
            {releasing && <Loader2 className="size-3 animate-spin" />}
            Release {amountLabel}
          </Button>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="mt-1.5 inline-block">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled
                >
                  Release {amountLabel}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{stage.ineligibleReason}</TooltipContent>
          </Tooltip>
        )}
      </>
    );
  }
  return <Fact>{stage.fact}</Fact>;
}

function SelfBilledFact({
  stage,
  retrying,
  onRetry,
}: {
  stage: SettlementStages["selfBilled"];
  retrying: boolean;
  onRetry: () => void;
}) {
  if (stage.state === "done") {
    const label = stage.invoiceNumber
      ? `Invoice ${stage.invoiceNumber}`
      : "Self-billed invoice";
    return stage.invoiceUrl ? (
      <RailLink href={stage.invoiceUrl}>{label}</RailLink>
    ) : (
      <Fact>{label}</Fact>
    );
  }
  if (stage.state === "error") {
    return (
      <>
        <Fact tone="destructive">{stage.fact}</Fact>
        <Button
          variant="outline"
          size="sm"
          className="mt-1.5 h-7 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={retrying}
          onClick={onRetry}
        >
          {retrying && <Loader2 className="size-3 animate-spin" />}
          Retry invoice
        </Button>
      </>
    );
  }
  return <Fact>{stage.fact}</Fact>;
}

function RailStage({
  state,
  label,
  isLast,
  children,
}: {
  state: StageDotState;
  label: string;
  isLast?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <StageDot state={state} />
        {!isLast && (
          <span className="my-1 min-h-4 w-px flex-1">
            <span
              className={cn(
                "block h-full w-full",
                state === "done" ? "bg-success/50" : "bg-border",
              )}
            />
          </span>
        )}
      </div>
      <div className={cn("min-w-0 flex-1", !isLast && "pb-4")}>
        <p className="text-[13px] leading-none font-medium">{label}</p>
        <div className="mt-1.5">{children}</div>
      </div>
    </div>
  );
}

export function StageDot({ state }: { state: StageDotState }) {
  return (
    <span
      className={cn(
        "flex size-[17px] shrink-0 items-center justify-center rounded-full ring-1",
        state === "done" && "bg-success/15 text-success ring-success/40",
        (state === "current" || state === "loading") &&
          "bg-primary/10 text-primary ring-primary/40",
        state === "waiting" && "bg-info/10 text-info ring-info/40",
        state === "pending" && "text-muted-foreground ring-border",
        state === "error" &&
          "bg-destructive/15 text-destructive ring-destructive/50",
      )}
    >
      {state === "done" && <DrawnCheck />}
      {state === "current" && (
        <span className="size-1.5 rounded-full bg-primary" />
      )}
      {state === "waiting" && (
        <Clock className="size-2.5 animate-[wait-pulse_2.4s_ease-in-out_infinite] motion-reduce:animate-none" />
      )}
      {state === "error" && <AlertTriangle className="size-2.5" />}
      {state === "loading" && <Loader2 className="size-2.5 animate-spin" />}
    </span>
  );
}

function DrawnCheck() {
  return (
    <svg
      viewBox="0 0 12 12"
      className="size-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <motion.path
        d="M2 6.5L4.8 9L10 3.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      />
    </svg>
  );
}

function Fact({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "destructive";
}) {
  return (
    <p
      className={cn(
        "text-[13px] leading-snug",
        tone === "destructive" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {children}
    </p>
  );
}

function RailLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="mt-0.5 flex w-fit items-center gap-0.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </a>
  );
}
