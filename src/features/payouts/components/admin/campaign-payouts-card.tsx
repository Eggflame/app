"use client";

import { StatusBadge } from "@/components/shared/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { EnrichedPayout } from "@/features/payouts/db";
import { ReleaseSinglePayoutButton } from "./release-single-payout-button";

function formatCurrency(amountCents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
  }).format(amountCents / 100);
}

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
      <Card>
        <CardHeader>
          <CardTitle>Payouts</CardTitle>
          <CardDescription>
            No payout records for this campaign yet.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const allReleased = payouts.every((p) => p.transfer);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payouts</CardTitle>
        <CardDescription>
          {allReleased
            ? "All payouts have been released."
            : invoicePaid
              ? "Invoice is paid. You can release payouts to creators."
              : "Payouts will become available after the invoice is paid."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {payouts.map((payout) => {
            const status = getPayoutStatus(payout, invoicePaid);
            const amount = payout.lineItem?.amount ?? 0;
            const canRelease = invoicePaid && !payout.transfer && amount > 0;

            return (
              <div
                key={payout.id}
                className="flex items-center justify-between text-sm border-b pb-3 last:border-0 last:pb-0"
              >
                <div className="flex items-center gap-3">
                  <div>
                    <span className="font-medium">{payout.creator.name}</span>
                    {payout.lineItem && (
                      <span className="text-muted-foreground ml-2">
                        {formatCurrency(amount)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={status} />
                  {canRelease && (
                    <ReleaseSinglePayoutButton
                      payoutId={payout.id}
                      creatorName={payout.creator.name}
                      amountFormatted={formatCurrency(amount)}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
