"use client";

import { ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  buildLifecycleSteps,
  LifecycleProgress,
} from "../campaign-settlement/money-strip";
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
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            <span>
              {state.invoice === "none" ? (
                "Not invoiced yet"
              ) : state.invoice === "paid" ? (
                <>Invoice paid {state.paidAt ? formatDate(state.paidAt) : ""}</>
              ) : state.invoice === "draft" ? (
                "Draft invoice"
              ) : state.invoice === "open" ? (
                <>Invoice due {formatDate(DUE_DATE)}</>
              ) : (
                <span className="text-destructive">
                  Invoice {state.invoice}
                </span>
              )}
            </span>
            {(state.invoice === "open" || state.invoice === "paid") && (
              <MetaLink href="https://invoice.stripe.com/i/mock">
                Customer invoice
              </MetaLink>
            )}
            {state.invoice !== "none" && (
              <MetaLink href="https://dashboard.stripe.com/invoices/in_mock">
                Stripe dashboard
              </MetaLink>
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
        <LifecycleProgress
          pulsing={releasingIds.length > 0}
          steps={buildLifecycleSteps({
            rowCount: state.creators.length,
            approvedCount: state.creators.filter((c) => c.approved).length,
            releasedCount: state.creators.filter((c) => c.released).length,
            issuedCount: state.creators.filter((c) => c.selfBilled === "issued")
              .length,
            invoiceCreated: state.invoice !== "none",
            invoiceSent: state.invoice !== "none" && state.invoice !== "draft",
            invoicePaid: state.invoice === "paid",
            completed: state.status === "completed",
          })}
        />
      </div>
    </section>
  );
}

function MetaLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </a>
  );
}
