"use client";

import { useEffect, useRef, useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  CAMPAIGN_CURRENCY,
  DUE_DATE,
  invoiceTotal,
  lineTotal,
  releasedTotal,
  settledCount,
  type V2State,
} from "./state";

function useCountUp(value: number, duration = 700): number {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const from = prevRef.current;
    prevRef.current = value;
    if (from === value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(Math.round(from + (value - from) * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return display;
}

export function MoneyStrip({
  state,
  releasingIds,
}: {
  state: V2State;
  releasingIds: string[];
}) {
  const total = lineTotal(state);
  const released = useCountUp(releasedTotal(state));
  const invoiceAmount = useCountUp(invoiceTotal(state));
  const fee = useCountUp(state.platformFee);
  const settled = settledCount(state);

  return (
    <section className="rounded-lg border">
      <div className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Money in
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatCurrency(invoiceAmount, CAMPAIGN_CURRENCY)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {state.invoice === "none" ? (
              "Not invoiced yet"
            ) : state.invoice === "paid" ? (
              <>Invoice paid {state.paidAt ? formatDate(state.paidAt) : ""}</>
            ) : state.invoice === "draft" ? (
              "Draft invoice"
            ) : state.invoice === "open" ? (
              <>Invoice due {formatDate(DUE_DATE)}</>
            ) : (
              <span className="text-destructive">Invoice {state.invoice}</span>
            )}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Money out
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            <span
              className={cn(
                "transition-colors duration-500",
                released > 0 && released === total && "text-success",
              )}
            >
              {formatCurrency(released, CAMPAIGN_CURRENCY)}
            </span>
            <span className="text-muted-foreground/60">
              {" / "}
              {formatCurrency(total, CAMPAIGN_CURRENCY)}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {settled} of {state.creators.length} creators settled
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Our share
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatCurrency(fee, CAMPAIGN_CURRENCY)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {state.platformFee === 0
              ? "No platform fee"
              : state.invoice === "paid"
                ? `Collected ${state.paidAt ? formatDate(state.paidAt) : ""}`
                : "Collected with the invoice"}
          </p>
        </div>
      </div>

      <div className="border-t px-4 py-3">
        <div className="flex h-1.5 gap-1" aria-hidden>
          {state.creators.length === 0 ? (
            <div className="h-full flex-1 rounded-full bg-muted" />
          ) : (
            state.creators.map((c) => (
              <Tooltip key={c.id}>
                <TooltipTrigger asChild>
                  <div
                    className={cn(
                      "h-full min-w-2 rounded-full transition-colors duration-700",
                      releasingIds.includes(c.id)
                        ? "bg-success/40"
                        : c.released
                          ? "bg-success"
                          : c.approved
                            ? "bg-muted-foreground/40"
                            : "bg-muted",
                    )}
                    style={{ flexGrow: c.amount, flexBasis: 0 }}
                  />
                </TooltipTrigger>
                <TooltipContent>
                  {c.name} · {formatCurrency(c.amount, CAMPAIGN_CURRENCY)} ·{" "}
                  {c.released
                    ? "Released"
                    : c.approved
                      ? "Approved, awaiting release"
                      : "Awaiting approval"}
                </TooltipContent>
              </Tooltip>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
