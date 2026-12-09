import type { Money, WorkSummary } from "@/features/creator-app/work";
import { formatCurrency } from "@/lib/format";
import { sumCents } from "@/lib/money";

export function formatTotalLines(
  totals: Money[],
  fallbackCurrency: string,
  locale: string,
): string[] {
  if (totals.length === 0)
    return [formatCurrency(sumCents(), fallbackCurrency, locale)];
  return totals.map(({ amount, currency }) =>
    formatCurrency(amount, currency, locale),
  );
}

export function formatTotals(
  totals: Money[],
  fallbackCurrency: string,
  locale: string,
) {
  return formatTotalLines(totals, fallbackCurrency, locale).join(" + ");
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
    <dl className="grid grid-cols-1 divide-y rounded-lg border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <Stat
        label="In progress"
        values={formatTotalLines(summary.inProgress.totals, currency, locale)}
        hint={`${plural(summary.inProgress.count, "deliverable")} awaiting payout`}
      />
      <Stat
        label="Paid out"
        values={formatTotalLines(summary.paidOut.totals, currency, locale)}
        hint={`${plural(summary.paidOut.count, "payout")} this year`}
      />
    </dl>
  );
}

function Stat({
  label,
  values,
  hint,
}: {
  label: string;
  values: string[];
  hint: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="stat flex flex-col">
        {values.map((value) => (
          <span key={value} className="whitespace-nowrap">
            {value}
          </span>
        ))}
      </dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}
