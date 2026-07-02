"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { CampaignStatus } from "@/features/campaigns/status";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { InvoiceSummary, SettlementRow } from "./types";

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
  rows,
  subtotal,
  currency,
  platformFeeAmount,
  invoice,
  invoiceTotal,
  campaignStatus,
}: {
  rows: SettlementRow[];
  subtotal: number;
  currency: string;
  platformFeeAmount: number;
  invoice: InvoiceSummary | null;
  invoiceTotal: number;
  campaignStatus: CampaignStatus;
}) {
  const releasedTotal = rows
    .filter((r) => r.payout?.transferId)
    .reduce((sum, r) => sum + r.amountCents, 0);
  const settled = rows.filter(
    (r) => r.payout?.transferId && r.payout.selfBilling === "issued",
  ).length;

  const moneyIn = useCountUp(invoiceTotal);
  const released = useCountUp(releasedTotal);
  const fee = useCountUp(platformFeeAmount);

  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;
  const invoicePaid = invoiceStatus === "paid";

  return (
    <section className="rounded-lg border">
      <div className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Money in
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatCurrency(moneyIn, invoice?.currency ?? currency)}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            <span>
              {!invoice ? (
                "Not invoiced yet"
              ) : invoicePaid ? (
                <>
                  Invoice paid{" "}
                  {invoice.stripeInvoicePaidAt
                    ? formatDate(invoice.stripeInvoicePaidAt)
                    : ""}
                </>
              ) : invoiceStatus === "draft" ? (
                "Draft invoice"
              ) : invoiceStatus === "open" ? (
                <>
                  Invoice due{" "}
                  {invoice.stripeInvoiceDueDate
                    ? formatDate(invoice.stripeInvoiceDueDate)
                    : "soon"}
                </>
              ) : (
                <span className="text-destructive">
                  Invoice {invoiceStatus}
                </span>
              )}
            </span>
            {invoice?.stripeInvoiceHostedUrl && (
              <MetaLink href={invoice.stripeInvoiceHostedUrl}>
                Customer invoice
              </MetaLink>
            )}
            {invoice && (
              <MetaLink href={invoice.stripeDashboardUrl}>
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
                released > 0 && released === subtotal && "text-success",
              )}
            >
              {formatCurrency(released, currency)}
            </span>
            <span className="text-muted-foreground/60">
              {" / "}
              {formatCurrency(subtotal, currency)}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {settled} of {rows.length} creators settled
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Our share
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatCurrency(fee, currency)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {platformFeeAmount === 0
              ? "No platform fee"
              : invoicePaid
                ? `Collected ${
                    invoice?.stripeInvoicePaidAt
                      ? formatDate(invoice.stripeInvoicePaidAt)
                      : ""
                  }`
                : "Collected with the invoice"}
          </p>
        </div>
      </div>

      <div className="border-t px-4 py-3">
        <LifecycleProgress
          steps={buildLifecycleSteps({
            rowCount: rows.length,
            approvedCount: rows.filter(
              (r) => r.deliverable?.status === "approved",
            ).length,
            releasedCount: rows.filter((r) => r.payout?.transferId).length,
            issuedCount: rows.filter((r) => r.payout?.selfBilling === "issued")
              .length,
            invoiceCreated: Boolean(invoice),
            invoiceSent: Boolean(invoiceStatus) && invoiceStatus !== "draft",
            invoicePaid,
            completed: campaignStatus === "completed",
          })}
        />
      </div>
    </section>
  );
}

type LifecycleStep = { label: string; fraction: number };

function buildLifecycleSteps({
  rowCount,
  approvedCount,
  releasedCount,
  issuedCount,
  invoiceCreated,
  invoiceSent,
  invoicePaid,
  completed,
}: {
  rowCount: number;
  approvedCount: number;
  releasedCount: number;
  issuedCount: number;
  invoiceCreated: boolean;
  invoiceSent: boolean;
  invoicePaid: boolean;
  completed: boolean;
}): LifecycleStep[] {
  const frac = (n: number) => (rowCount > 0 ? n / rowCount : 0);
  const counted = (singular: string, plural: string, n: number) =>
    rowCount === 1 ? singular : `${plural} ${n}/${rowCount}`;

  const steps: LifecycleStep[] = [
    { label: "Campaign activated", fraction: 1 },
    { label: "Invoice created", fraction: invoiceCreated ? 1 : 0 },
    { label: "Invoice finalized & sent", fraction: invoiceSent ? 1 : 0 },
    {
      label: counted(
        "Deliverable approved",
        "Deliverables approved",
        approvedCount,
      ),
      fraction: frac(approvedCount),
    },
    { label: "Invoice paid", fraction: invoicePaid ? 1 : 0 },
    {
      label: counted("Payout released", "Payouts released", releasedCount),
      fraction: frac(releasedCount),
    },
    {
      label: counted(
        "Self-billed invoice issued",
        "Self-billed invoices issued",
        issuedCount,
      ),
      fraction: frac(issuedCount),
    },
    { label: "Campaign completed", fraction: completed ? 1 : 0 },
  ];

  // Steps are orderless (e.g. deliverables can be approved before or after the
  // invoice is sent/paid) — sort by progress so completed steps always group
  // at the front of the bar instead of leaving gaps between them.
  return [...steps].sort((a, b) => b.fraction - a.fraction);
}

function LifecycleProgress({ steps }: { steps: LifecycleStep[] }) {
  return (
    <div className="flex h-2 gap-1">
      {steps.map((step) => (
        <Tooltip key={step.label}>
          <TooltipTrigger asChild>
            <div className="h-full flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full bg-success transition-[width] duration-700",
                  step.fraction === 0 && "opacity-0",
                )}
                style={{ width: `${Math.min(1, step.fraction) * 100}%` }}
              />
            </div>
          </TooltipTrigger>
          <TooltipContent>{step.label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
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
    <Link
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 underline-offset-4 transition-colors hover:text-foreground hover:underline"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </Link>
  );
}
