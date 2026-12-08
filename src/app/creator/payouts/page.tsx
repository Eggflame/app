// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { PayoutsIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { PageTitle } from "@/components/shared/page-title";
import { PayoutsTable } from "@/features/creator-app/components/payouts-table";
import { formatTotals } from "@/features/creator-app/components/work-stats";
import { getReleasedPayouts } from "@/features/creator-app/db";
import {
  paidThisYear,
  sumByCurrency,
  toPayoutRows,
} from "@/features/creator-app/work";
import { requireCreator } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function CreatorPayoutsPage() {
  const { creator } = await requireCreator();
  const [payouts, locale] = await Promise.all([
    getReleasedPayouts(creator.id),
    getLocale(),
  ]);
  const rows = toPayoutRows(payouts);
  const yearTotals = sumByCurrency(
    paidThisYear(rows, new Date()).map((row) => row.amount),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <PageTitle>Payouts</PageTitle>
        {rows.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Paid out this year{" "}
            <span className="ml-1 font-mono text-sm font-semibold text-foreground tabular-nums">
              {formatTotals(yearTotals, creator.currency, locale)}
            </span>
          </p>
        )}
      </div>
      {rows.length > 0 ? (
        <PayoutsTable rows={rows} locale={locale} />
      ) : (
        <EmptyState
          variant="panel"
          icon={PayoutsIcon}
          message="No payouts yet"
          description="Payouts appear here once your approved work is paid."
        />
      )}
    </div>
  );
}
