"use client";

import { useEffect } from "react";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { releasablePayoutGate } from "@/features/eligibility/eligibility";
import type { EnrichedPayout } from "@/features/payouts/db";
import { formatCurrency } from "@/lib/format";
import { ReleaseSinglePayoutButton } from "./release-single-payout-button";
import { RetrySelfBilledInvoiceButton } from "./retry-self-billed-invoice-button";

function getPayoutStatus(payout: EnrichedPayout, invoicePaid: boolean) {
  if (payout.transfer) return "released";
  if (invoicePaid) return "pending";
  return "awaiting_payment";
}

interface CampaignPayoutsCardProps {
  payouts: EnrichedPayout[];
  invoicePaid: boolean;
  invoiceStatus: string | null;
  campaignStatus: string;
}

export function CampaignPayoutsCard({
  payouts,
  invoicePaid,
  invoiceStatus,
  campaignStatus,
}: CampaignPayoutsCardProps) {
  // Honors deep-links from /admin/payouts: when the URL is
  // `…#payout-<id>`, scroll that row into view and pulse it briefly.
  // Full tab auto-select from `?tab=payouts` is handled separately by
  // the URL-tab hook (#119) — until that lands the admin still has to
  // click the Payouts tab once for the row to be visible.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash.startsWith("payout-")) return;
    const el = document.getElementById(hash);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-primary/60", "transition");
    const t = window.setTimeout(() => {
      el.classList.remove("ring-2", "ring-primary/60");
    }, 1500);
    return () => window.clearTimeout(t);
  }, []);

  if (payouts.length === 0) {
    return (
      <SectionShell
        title="Payouts"
        description="Payouts will appear here once the campaign is activated."
      >
        <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
          No payout records yet.
        </div>
      </SectionShell>
    );
  }

  const allReleased = payouts.every((p) => p.transfer);

  return (
    <SectionShell
      title="Payouts"
      description={
        allReleased
          ? "All payouts have been released."
          : invoicePaid
            ? "Invoice is paid. Release payouts to creators."
            : "Payouts unlock once the invoice is paid."
      }
    >
      <ul className="divide-y rounded-lg border">
        {payouts.map((payout) => {
          const status = getPayoutStatus(payout, invoicePaid);
          const amount = payout.lineItem?.amount ?? 0;
          const gate = releasablePayoutGate({
            payout: { stripeTransferId: payout.stripeTransferId },
            invoice: { stripeInvoiceStatus: invoiceStatus },
            campaign: { status: campaignStatus },
            lineItem: payout.lineItem ? { amount } : null,
          });
          // Already-released payouts get a "released" status badge instead
          // of a disabled button — no need to surface the gate at all.
          const showRelease = !payout.transfer;

          return (
            <li
              key={payout.id}
              id={`payout-${payout.id}`}
              className="flex items-center justify-between gap-4 px-4 py-3 text-sm scroll-mt-24"
            >
              <div className="min-w-0">
                <p className="font-medium truncate">{payout.creator.name}</p>
                {payout.lineItem && (
                  <p className="text-xs font-mono tabular-nums text-muted-foreground">
                    {formatCurrency(amount)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={status} />
                {showRelease &&
                  (gate.allowed ? (
                    <ReleaseSinglePayoutButton
                      payoutId={payout.id}
                      creatorName={payout.creator.name}
                      amountFormatted={formatCurrency(amount)}
                    />
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span>
                          <ReleaseSinglePayoutButton
                            payoutId={payout.id}
                            creatorName={payout.creator.name}
                            amountFormatted={formatCurrency(amount)}
                            disabled
                          />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{gate.reason}</TooltipContent>
                    </Tooltip>
                  ))}
                {payout.selfBillingStatus === "failed" && (
                  <RetrySelfBilledInvoiceButton payoutId={payout.id} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </SectionShell>
  );
}
