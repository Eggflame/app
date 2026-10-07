import type { Money, WorkSummary } from "@/features/creator-app/work";
import { formatCurrency } from "@/lib/format";

export function formatTotals(
  totals: Money[],
  fallbackCurrency: string,
  locale: string,
) {
  if (totals.length === 0) return formatCurrency(0, fallbackCurrency, locale);
  return totals
    .map(({ amount, currency }) => formatCurrency(amount, currency, locale))
    .join(" + ");
}

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function WorkStats({
  summary,
  currency,
  locale,
}: {
  summary: WorkSummary;
  currency: string;
  locale: string;
}) {
  return (
    <dl className="grid grid-cols-2 divide-x rounded-lg border">
      <Stat
        label="In progress"
        value={formatTotals(summary.inProgress.totals, currency, locale)}
        hint={`${plural(summary.inProgress.count, "deliverable")} awaiting payout`}
      />
      <Stat
        label="Paid out"
        value={formatTotals(summary.paidOut.totals, currency, locale)}
        hint={`${plural(summary.paidOut.count, "payout")} this year`}
      />
    </dl>
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-mono text-lg font-semibold tabular-nums">
        {value}
      </dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}
