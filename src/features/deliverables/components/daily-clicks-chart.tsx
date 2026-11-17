"use client";

import {
  Bar,
  BarChart,
  type BarShapeProps,
  CartesianGrid,
  Rectangle,
  XAxis,
  YAxis,
} from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { dailyClicksScaleMax } from "@/features/deliverables/components/daily-clicks-scale";
import { clicksCountLabel } from "@/features/deliverables/tracked-link-clicks";
import type { DailyClicks } from "@/features/deliverables/tracked-link-daily-clicks";

const chartConfig = {
  clicks: { label: "Clicks", color: "var(--chart-1)" },
  empty: {
    label: "No clicks",
    color: "color-mix(in oklch, var(--muted-foreground) 40%, transparent)",
  },
  grid: {
    label: "Scale",
    color: "color-mix(in oklch, var(--muted-foreground) 15%, transparent)",
  },
  baseline: {
    label: "Baseline",
    color: "color-mix(in oklch, var(--muted-foreground) 28%, transparent)",
  },
  cursor: {
    label: "Hovered day",
    color: "color-mix(in oklch, var(--muted-foreground) 18%, transparent)",
  },
} satisfies ChartConfig;

const BAR_RADIUS: [number, number, number, number] = [2, 2, 0, 0];
const MIN_BAR_HEIGHT = 2;
const BASELINE_STROKE = 1;
const TODAY_OPACITY = 0.6;
const DATE_LABEL_STEP = 7;

export function DailyClicksChart({
  days,
  locale,
}: {
  days: DailyClicks[];
  locale: string;
}) {
  const dayFormat = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const formatDay = (day: string) => dayFormat.format(new Date(day));
  const today = days.at(-1)?.day;
  const dateTicks = days
    .filter(
      (_day, index) =>
        index === days.length - 1 ||
        (index % DATE_LABEL_STEP === 0 &&
          days.length - 1 - index >= DATE_LABEL_STEP / 2),
    )
    .map((day) => day.day);
  const scaleMax = dailyClicksScaleMax(
    Math.max(0, ...days.map((day) => day.clicks)),
  );
  const scaleMid = scaleMax / 2;
  const todayIndex = days.length - 1;

  const renderDay = ({
    x,
    y,
    width,
    height,
    index,
    payload,
  }: BarShapeProps) => {
    const empty = (payload as DailyClicks).clicks === 0;
    const baseline = y + height - BASELINE_STROKE / 2;
    const barHeight = Math.max(height, MIN_BAR_HEIGHT);
    return (
      <Rectangle
        x={x}
        y={baseline - barHeight}
        width={width}
        height={barHeight}
        radius={empty ? 0 : BAR_RADIUS}
        fill={empty ? "var(--color-empty)" : "var(--color-clicks)"}
        opacity={index === todayIndex ? TODAY_OPACITY : 1}
      />
    );
  };

  return (
    <div>
      <p aria-hidden className="mb-2 text-xs text-muted-foreground">
        Daily clicks, last 28 days
      </p>
      <ChartContainer
        config={chartConfig}
        role="figure"
        aria-label="Daily clicks, last 28 days"
        className="aspect-auto h-[220px] w-full rounded-md has-[.recharts-surface:focus-visible]:ring-2 has-[.recharts-surface:focus-visible]:ring-ring/50 has-[.recharts-surface:focus-visible]:ring-offset-2 has-[.recharts-surface:focus-visible]:ring-offset-background [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-(--color-cursor) [&_.recharts-yAxis_text]:text-[10px] [&_.recharts-yAxis_text]:tabular-nums"
      >
        <BarChart
          accessibilityLayer
          data={days}
          margin={{ top: 10, right: 12, bottom: 0, left: 0 }}
          barCategoryGap="20%"
        >
          <CartesianGrid
            vertical={false}
            horizontalValues={[scaleMid, scaleMax]}
            strokeDasharray="3 3"
            stroke="var(--color-grid)"
          />
          <YAxis
            domain={[0, scaleMax]}
            ticks={
              Number.isInteger(scaleMid)
                ? [0, scaleMid, scaleMax]
                : [0, scaleMax]
            }
            interval={0}
            width={52}
            tickLine={false}
            axisLine={false}
            tickMargin={4}
            tickFormatter={(value: number) => value.toLocaleString("en-US")}
          />
          <XAxis
            dataKey="day"
            ticks={dateTicks}
            interval={0}
            tickLine={false}
            axisLine={{
              stroke: "var(--color-baseline)",
              strokeWidth: BASELINE_STROKE,
            }}
            tickMargin={6}
            tickFormatter={(day: string) =>
              day === today ? "Today" : formatDay(day)
            }
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                hideIndicator
                labelFormatter={(_label, payload) => {
                  const datum = payload?.[0]?.payload as
                    | DailyClicks
                    | undefined;
                  return datum ? formatDay(datum.day) : null;
                }}
                formatter={(_value, _name, item) => {
                  const datum = item.payload as DailyClicks;
                  return (
                    <div className="flex flex-col gap-1 leading-none">
                      <span className="font-medium text-foreground tabular-nums">
                        {clicksCountLabel(datum.clicks)}
                      </span>
                      {datum.excluded > 0 && (
                        <span className="text-muted-foreground tabular-nums">
                          {datum.excluded.toLocaleString("en-US")} excluded as
                          bots
                        </span>
                      )}
                    </div>
                  );
                }}
              />
            }
          />
          <Bar
            dataKey="clicks"
            fill="var(--color-clicks)"
            radius={BAR_RADIUS}
            shape={renderDay}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
    </div>
  );
}
