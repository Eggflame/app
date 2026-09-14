"use client";

import { Bar, BarChart, XAxis, YAxis } from "recharts";
import { DashboardSection } from "@/components/shared/admin/dashboard/dashboard-section";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { BalanceRow } from "@/features/payouts/balance-segments";
import { formatCurrency } from "@/lib/format";

const chartConfig = {
  ready: { label: "Ready to release", color: "var(--info)" },
  free: { label: "Free", color: "var(--success)" },
  pending: { label: "Pending", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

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
  const data = [
    {
      currency: row.currency,
      ready: row.ready.amountCents,
      free: row.free.amountCents,
      pending: row.pending.amountCents,
    },
  ];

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

      <ChartContainer config={chartConfig} className="aspect-auto h-4 w-full">
        <BarChart
          layout="vertical"
          data={data}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          barSize={12}
        >
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="currency" hide />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                hideLabel
                formatter={(value, name) => (
                  <div className="flex w-full items-center gap-1.5">
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: `var(--color-${name})`,
                      }}
                    />
                    <span className="text-muted-foreground">
                      {chartConfig[name as keyof typeof chartConfig]?.label}
                    </span>
                    <span className="ml-auto font-medium text-foreground tabular-nums">
                      {formatCurrency(Number(value), row.currency)}
                    </span>
                  </div>
                )}
              />
            }
          />
          <Bar
            dataKey="ready"
            stackId="balance"
            fill="var(--color-ready)"
            radius={[4, 0, 0, 4]}
          />
          <Bar dataKey="free" stackId="balance" fill="var(--color-free)" />
          <Bar
            dataKey="pending"
            stackId="balance"
            fill="var(--color-pending)"
            fillOpacity={0.3}
            radius={[0, 4, 4, 0]}
          />
        </BarChart>
      </ChartContainer>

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
