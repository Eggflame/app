"use client";

import type * as React from "react";
import { useId } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  XAxis,
  YAxis,
} from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { BalanceRow } from "@/features/payouts/balance-segments";

const SERIES = ["ready", "free", "pending", "short"] as const;
type SeriesKey = (typeof SERIES)[number];

function ShortIcon() {
  return (
    <svg viewBox="0 0 10 10" className="size-2.5 shrink-0" aria-hidden="true">
      <rect
        x={1}
        y={1}
        width={8}
        height={8}
        rx={2}
        fill="none"
        stroke="var(--warning)"
        strokeWidth={1.5}
        strokeDasharray="2 2"
      />
      <line
        x1={1}
        y1={9}
        x2={9}
        y2={1}
        stroke="var(--warning)"
        strokeOpacity={0.6}
      />
    </svg>
  );
}

const PENDING_FILL =
  "color-mix(in oklch, var(--muted-foreground) 30%, transparent)";

function PendingIcon() {
  return (
    <svg viewBox="0 0 10 10" className="size-2.5 shrink-0" aria-hidden="true">
      <rect
        x={1}
        y={1}
        width={8}
        height={8}
        rx={2}
        fill={PENDING_FILL}
        stroke="var(--muted-foreground)"
        strokeWidth={1.5}
      />
    </svg>
  );
}

const chartConfig = {
  ready: { label: "Reserved for payouts", color: "var(--chart-2)" },
  free: { label: "Available", color: "var(--success)" },
  pending: { label: "Pending", color: PENDING_FILL, icon: PendingIcon },
  short: { label: "Short", color: "var(--warning)", icon: ShortIcon },
} satisfies ChartConfig;

type ChartDatum = Record<SeriesKey, number> & {
  currency: string;
  totalLabel: string;
  shortfallLabel: string | null;
  labels: Record<SeriesKey, string>;
};

const compactNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const SEGMENT_GAP = 2;
const SEGMENT_RADIUS = 4;
const Y_AXIS_WIDTH = 40;

function renderSegment(key: SeriesKey, patternId: string, props: unknown) {
  const seriesIndex = SERIES.indexOf(key);
  const isShort = key === "short";
  const outline = isShort
    ? "var(--warning)"
    : key === "pending"
      ? "var(--muted-foreground)"
      : undefined;
  {
    const { x, y, width, height, fill, payload, onMouseEnter, onMouseLeave } =
      props as {
        x: number;
        y: number;
        width: number;
        height: number;
        fill: string;
        payload: ChartDatum;
        onMouseEnter?: React.MouseEventHandler<SVGGElement>;
        onMouseLeave?: React.MouseEventHandler<SVGGElement>;
      };
    if (height <= 0) return <g />;
    const isBottom = SERIES.slice(0, seriesIndex).every(
      (k) => payload[k] === 0,
    );
    const isTop = SERIES.slice(seriesIndex + 1).every((k) => payload[k] === 0);
    const h = isBottom ? height : Math.max(height - SEGMENT_GAP, 0);
    const r = isTop ? Math.min(SEGMENT_RADIUS, h / 2) : 0;
    const d = [
      `M${x},${y + h}`,
      `V${y + r}`,
      `Q${x},${y} ${x + r},${y}`,
      `H${x + width - r}`,
      `Q${x + width},${y} ${x + width},${y + r}`,
      `V${y + h}`,
      "Z",
    ].join(" ");
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: hover-only chart segment, not a keyboard target (#886)
      <g data-segment onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        <rect x={x} y={y} width={width} height={height} fill="transparent" />
        <path
          d={d}
          fill={isShort ? `url(#${patternId})` : fill}
          stroke={outline}
          strokeWidth={outline ? 1 : undefined}
          strokeDasharray={isShort ? "3 3" : undefined}
          strokeLinejoin={isShort ? "round" : undefined}
          className="transition-[fill-opacity] duration-150"
        />
      </g>
    );
  }
}

export function BalanceChart({ rows }: { rows: BalanceRow[] }) {
  const patternId = `balance-short-hatch-${useId().replace(/:/g, "")}`;
  const data: ChartDatum[] = rows.map((row) => ({
    currency: row.currency,
    ready: row.ready.amount,
    short: row.short.amount,
    free: row.free.amount,
    pending: row.pending.amount,
    totalLabel: row.totalLabel,
    shortfallLabel: row.shortfallLabel,
    labels: {
      ready: row.ready.amountLabel,
      short: row.short.amountLabel,
      free: row.free.amountLabel,
      pending: row.pending.amountLabel,
    },
  }));
  const hasShort = rows.some((row) => row.short.amount > 0);
  const notes = rows.flatMap((row) =>
    row.settlingNotes.map((note) =>
      rows.length > 1 ? `${row.currency}: ${note}` : note,
    ),
  );

  function renderCapLabel(props: unknown) {
    const { x, y, width, index, offset } = props as {
      x: number;
      y: number;
      width: number;
      index: number;
      offset?: number;
    };
    const datum = data[index];
    if (!datum) return null;
    const isShort = datum.shortfallLabel != null;
    return (
      <text
        x={x + width / 2}
        y={y - (offset ?? 8)}
        textAnchor="middle"
        className={
          isShort ? "fill-warning font-medium" : "fill-foreground font-medium"
        }
      >
        {isShort ? datum.shortfallLabel : datum.totalLabel}
      </text>
    );
  }

  return (
    <>
      <ChartContainer
        config={chartConfig}
        className="aspect-auto h-56 w-full [&:has([data-segment]:hover)_[data-segment]:not(:hover)_path]:[fill-opacity:0.4]"
      >
        <BarChart
          accessibilityLayer
          data={data}
          barSize={56}
          margin={{ top: 20, right: 8, bottom: 0, left: 0 }}
        >
          <defs>
            <pattern
              id={patternId}
              patternUnits="userSpaceOnUse"
              width="6"
              height="6"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--warning)"
                strokeWidth="1.5"
                strokeOpacity="0.55"
              />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="currency"
            tickLine={false}
            tickMargin={10}
            axisLine={false}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={Y_AXIS_WIDTH}
            tickFormatter={(value: number) => compactNumber.format(value)}
          />
          <ChartTooltip
            shared={false}
            cursor={false}
            content={
              <ChartTooltipContent
                labelFormatter={(_label, payload) =>
                  (payload?.[0]?.payload as ChartDatum | undefined)?.currency ??
                  null
                }
                formatter={(_value, name, item) => {
                  const key = name as SeriesKey;
                  const datum = item.payload as ChartDatum;
                  return (
                    <>
                      <div
                        className="size-2.5 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: item.color }}
                      />
                      <div className="flex flex-1 flex-col gap-1 leading-none">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-muted-foreground">
                            {chartConfig[key].label}
                          </span>
                          <span className="font-medium text-foreground tabular-nums">
                            {datum.labels[key]}
                          </span>
                        </div>
                        {key === "short" ? (
                          <span className="block text-muted-foreground">
                            Reserved payouts exceed the available balance
                          </span>
                        ) : null}
                      </div>
                    </>
                  );
                }}
              />
            }
          />
          <ChartLegend
            content={<ChartLegendContent />}
            wrapperStyle={{ paddingLeft: Y_AXIS_WIDTH }}
            itemSorter={null}
          />
          <Bar
            dataKey="ready"
            stackId="balance"
            fill="var(--color-ready)"
            shape={(props: unknown) => renderSegment("ready", patternId, props)}
            activeBar={false}
            isAnimationActive={false}
          />
          <Bar
            dataKey="free"
            stackId="balance"
            fill="var(--color-free)"
            shape={(props: unknown) => renderSegment("free", patternId, props)}
            activeBar={false}
            isAnimationActive={false}
          />
          <Bar
            dataKey="pending"
            stackId="balance"
            fill="var(--color-pending)"
            shape={(props: unknown) =>
              renderSegment("pending", patternId, props)
            }
            activeBar={false}
            isAnimationActive={false}
          />
          <Bar
            dataKey="short"
            stackId="balance"
            fill={`url(#${patternId})`}
            shape={(props: unknown) => renderSegment("short", patternId, props)}
            activeBar={false}
            isAnimationActive={false}
            legendType={hasShort ? "square" : "none"}
          >
            <LabelList content={renderCapLabel} position="top" offset={8} />
          </Bar>
        </BarChart>
      </ChartContainer>
      {notes.length > 0 ? (
        <ul
          className="space-y-0.5 pt-3 pr-2 text-center text-muted-foreground text-xs"
          style={{ paddingLeft: Y_AXIS_WIDTH }}
        >
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
