import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import type { BalanceRow } from "@/features/payouts/balance-segments";

export function BalanceSection({
  rows,
  unavailable,
}: {
  rows: BalanceRow[];
  unavailable: boolean;
}) {
  if (!unavailable && rows.length === 0) return null;

  return (
    <DashboardSection title="Balance">
      {unavailable ? (
        <p className="rounded-lg border px-4 py-3 text-sm text-muted-foreground">
          Stripe balance unavailable
        </p>
      ) : (
        <div className="space-y-6 rounded-lg border p-4">
          {rows.map((row) => (
            <BalanceRowView key={row.currency} row={row} />
          ))}
        </div>
      )}
    </DashboardSection>
  );
}

function BalanceRowView({ row }: { row: BalanceRow }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">{row.currency}</span>
        {row.convertHref ? (
          <a
            href={row.convertHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-info hover:underline"
          >
            Convert to EUR
          </a>
        ) : null}
      </div>

      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        {row.ready.pct > 0 ? (
          <div className="bg-info" style={{ width: `${row.ready.pct}%` }} />
        ) : null}
        {row.free.pct > 0 ? (
          <div className="bg-success" style={{ width: `${row.free.pct}%` }} />
        ) : null}
        {row.pending.pct > 0 ? (
          <div
            className="bg-muted-foreground/30"
            style={{ width: `${row.pending.pct}%` }}
          />
        ) : null}
      </div>

      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <BalanceLegendItem
          dotClassName="bg-info"
          label="Ready to release"
          value={row.ready.amountLabel}
        />
        <BalanceLegendItem
          dotClassName="bg-success"
          label="Free"
          value={row.free.amountLabel}
        />
        <BalanceLegendItem
          dotClassName="bg-muted-foreground/30"
          label="Pending"
          value={row.pending.amountLabel}
        />
      </dl>

      {row.shortfallLabel ? (
        <p className="text-xs font-medium text-warning">{row.shortfallLabel}</p>
      ) : null}
    </div>
  );
}

function BalanceLegendItem({
  dotClassName,
  label,
  value,
}: {
  dotClassName: string;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`size-1.5 rounded-full ${dotClassName}`} />
      <dt className="inline">{label}</dt>
      <dd className="inline font-medium text-foreground">{value}</dd>
    </div>
  );
}
