"use client";

import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { StatusBadge } from "@/components/shared/status-badge";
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
}

export function CampaignPayoutsCard({
  payouts,
  invoicePaid,
}: CampaignPayoutsCardProps) {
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
          const canRelease = invoicePaid && !payout.transfer && amount > 0;

          return (
            <li
              key={payout.id}
              className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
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
                {canRelease && (
                  <ReleaseSinglePayoutButton
                    payoutId={payout.id}
                    creatorName={payout.creator.name}
                    amountFormatted={formatCurrency(amount)}
                  />
                )}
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
