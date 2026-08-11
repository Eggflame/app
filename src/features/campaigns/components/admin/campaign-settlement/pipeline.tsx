"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { CampaignStatus } from "@/features/campaigns/status";
import { cn } from "@/lib/utils";
import { willAutoRelease } from "./derive-row-action";
import type { SettlementRow } from "./types";

type StageState = "done" | "current" | "pending" | "error" | "loading";

export function Pipeline({
  row,
  campaignStatus,
  releasing,
  eligible,
}: {
  row: SettlementRow;
  campaignStatus: CampaignStatus;
  releasing: boolean;
  eligible: boolean;
}) {
  const campaignActive = campaignStatus === "active";
  const cancelled = campaignStatus === "cancelled";
  const approved = row.deliverable?.status === "approved";
  const released = Boolean(row.payout?.transferId);
  const selfBilling = row.payout?.selfBilling ?? "pending";

  const approveStage: StageState = approved
    ? "done"
    : campaignActive
      ? "current"
      : "pending";
  const releaseStage: StageState = releasing
    ? "loading"
    : released
      ? "done"
      : eligible
        ? "current"
        : "pending";
  const selfBillStage: StageState =
    selfBilling === "issued"
      ? "done"
      : selfBilling === "failed"
        ? "error"
        : "pending";

  return (
    <div className="relative flex w-fit">
      <span className="absolute inset-x-7 top-[9px] flex h-px" aria-hidden>
        <RailSegment done={Boolean(approved)} />
        <RailSegment done={released} />
      </span>
      <Stage
        state={approveStage}
        label="Approved"
        tip={
          approved
            ? "Deliverable approved"
            : campaignActive
              ? willAutoRelease(row)
                ? "Approving releases the payout immediately"
                : "Approve to start the payout"
              : "Not approved"
        }
      />
      <Stage
        state={releaseStage}
        label="Released"
        tip={
          released
            ? "Payout released"
            : releasing
              ? "Transferring…"
              : cancelled
                ? "Payout removed when the campaign was cancelled"
                : !approved
                  ? "Releases after the deliverable is approved"
                  : row.invoicePaid
                    ? "Releasing transfers the payout via Stripe"
                    : "Releases once the brand invoice is paid"
        }
      />
      <Stage
        state={selfBillStage}
        label="Self-billed"
        tip={
          selfBilling === "issued"
            ? "Self-billed invoice issued"
            : selfBilling === "failed"
              ? "Self-billed invoice failed. Retry to reissue it."
              : "Issues automatically after release"
        }
      />
    </div>
  );
}

function RailSegment({ done }: { done: boolean }) {
  return (
    <span className="relative h-full flex-1 overflow-hidden bg-border">
      <motion.span
        className="absolute inset-0 origin-left bg-success/70"
        initial={false}
        animate={{ scaleX: done ? 1 : 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      />
    </span>
  );
}

function Stage({
  state,
  label,
  tip,
}: {
  state: StageState;
  label: string;
  tip: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${tip}`}
          onClick={() => setOpen(true)}
          className="relative z-10 flex w-14 cursor-default flex-col items-center gap-1 outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="rounded-full bg-background">
            <span
              className={cn(
                "flex size-[18px] items-center justify-center rounded-full ring-1 transition-colors duration-300",
                state === "done" &&
                  "bg-success/15 text-success ring-success/40",
                (state === "current" || state === "loading") &&
                  "bg-primary/10 text-primary ring-primary/40",
                state === "pending" && "text-muted-foreground ring-border",
                state === "error" &&
                  "bg-destructive/15 text-destructive ring-destructive/50",
              )}
            >
              {state === "done" ? (
                <DrawnCheck />
              ) : state === "loading" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : state === "error" ? (
                <AlertTriangle className="size-2.5" />
              ) : (
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    state === "current" ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </span>
          </span>
          <span
            className={cn(
              "text-[10px] leading-none",
              state === "error" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {label}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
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
