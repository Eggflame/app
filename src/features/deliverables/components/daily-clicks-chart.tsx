"use client";

import type * as React from "react";
import { Bar, BarChart, Rectangle, XAxis } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { clicksCountLabel } from "@/features/deliverables/tracked-link-clicks";
import type { DailyClicks } from "@/features/deliverables/tracked-link-daily-clicks";

const chartConfig = {
  clicks: { label: "Clicks", color: "var(--chart-1)" },
  track: {
    label: "Day",
    color: "color-mix(in oklch, var(--muted-foreground) 20%, transparent)",
  },
  cursor: {
    label: "Hovered day",
    color: "color-mix(in oklch, var(--muted-foreground) 40%, transparent)",
  },
} satisfies ChartConfig;

const BAR_RADIUS: [number, number, number, number] = [2, 2, 0, 0];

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
  const edges = [days[0]?.day, days.at(-1)?.day].filter(
    (day): day is string => day !== undefined,
  );

  return (
    <ChartContainer
      config={chartConfig}
      role="figure"
      aria-label="Daily clicks, last 28 days"
      className="aspect-auto h-28 w-full rounded-md has-[.recharts-surface:focus-visible]:ring-2 has-[.recharts-surface:focus-visible]:ring-ring/50 has-[.recharts-surface:focus-visible]:ring-offset-2 has-[.recharts-surface:focus-visible]:ring-offset-background [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-(--color-cursor)"
    >
      <BarChart
        accessibilityLayer
        data={days}
        margin={{ top: 4, right: 12, bottom: 0, left: 12 }}
        barCategoryGap="20%"
      >
        <XAxis
          dataKey="day"
          ticks={edges}
          interval={0}
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          tickFormatter={formatDay}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              hideIndicator
              labelFormatter={(_label, payload) => {
                const datum = payload?.[0]?.payload as DailyClicks | undefined;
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
          shape={(props: React.ComponentProps<typeof Rectangle>) => (
            <Rectangle {...props} radius={BAR_RADIUS} />
          )}
          background={{ fill: "var(--color-track)", radius: 2 }}
          isAnimationActive={false}
        />
      </BarChart>
    </ChartContainer>
  );
}
