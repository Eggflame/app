import { format } from "date-fns";
import { Wallet } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface PayoutSummaryCardProps {
  totalEarned: number;
  pendingAmount: number;
  recentPayouts: {
    date: Date | string;
    amount: number;
    campaignName: string | null;
  }[];
}

function formatEur(amountCents: number) {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function PayoutSummaryCard({
  totalEarned,
  pendingAmount,
  recentPayouts,
}: PayoutSummaryCardProps) {
  const hasPayouts = totalEarned > 0 || recentPayouts.length > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payouts</CardTitle>
      </CardHeader>
      <CardContent>
        {!hasPayouts ? (
          <EmptyState icon={Wallet} message="No payouts yet" />
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-2xl font-bold">{formatEur(totalEarned)}</p>
              <p className="text-xs text-muted-foreground">Total earned</p>
            </div>
            {pendingAmount > 0 && (
              <div className="rounded-md bg-muted px-3 py-2">
                <p className="text-sm font-medium">
                  {formatEur(pendingAmount)}{" "}
                  <span className="text-muted-foreground font-normal">
                    pending
                  </span>
                </p>
              </div>
            )}
            {recentPayouts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Recent payouts
                </p>
                {recentPayouts.map((payout) => (
                  <div
                    key={`${payout.campaignName}-${payout.amount}-${new Date(payout.date).getTime()}`}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span>
                        {format(new Date(payout.date), "MMM d, yyyy")}
                      </span>
                      {payout.campaignName && (
                        <span className="text-xs text-muted-foreground">
                          {payout.campaignName}
                        </span>
                      )}
                    </div>
                    <span className="font-medium">
                      {formatEur(payout.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
