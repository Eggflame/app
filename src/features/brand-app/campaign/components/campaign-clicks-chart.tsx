"use client";

import type * as React from "react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { PlatformLabel } from "@/components/shared/platform-icon";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import {
  type BrandChartDay,
  type PublishMarker,
  segmentFillOpacity,
  type TrackedDeliverableSeries,
} from "@/features/brand-app/campaign/view-model";
import { clicksCountLabel } from "@/features/deliverables/tracked-link-clicks";

const SEGMENT_GAP = 1.5;
const TOP_RADIUS = 2.5;
const Y_AXIS_WIDTH = 44;
const CHART_RIGHT_MARGIN = 8;
const DEFAULT_CHART_WIDTH = 320;
export const MIN_X_AXIS_LABEL_GAP_PX = 64;

export function minEdgeGapDays(
  dayCount: number,
  plotWidthPx: number,
  minGapPx = MIN_X_AXIS_LABEL_GAP_PX,
): number {
  if (dayCount <= 1 || plotWidthPx <= 0) return Number.POSITIVE_INFINITY;
  return Math.ceil(minGapPx / (plotWidthPx / dayCount));
}

export function getXAxisEdgeLabelVisibility({
  dayCount,
  todayIndex,
  plotWidthPx,
  minGapPx = MIN_X_AXIS_LABEL_GAP_PX,
}: {
  dayCount: number;
  todayIndex: number;
  plotWidthPx: number;
  minGapPx?: number;
}): { showStartLabel: boolean; showEndLabel: boolean } {
  if (dayCount <= 0) return { showStartLabel: false, showEndLabel: false };
  const lastIndex = dayCount - 1;
  if (lastIndex === 0) {
    return { showStartLabel: todayIndex !== 0, showEndLabel: false };
  }
  const minEdgeGap = minEdgeGapDays(dayCount, plotWidthPx, minGapPx);
  const showStartLabel =
    todayIndex !== 0 && (todayIndex < 0 || todayIndex >= minEdgeGap);
  const showEndLabel =
    todayIndex !== lastIndex &&
    (todayIndex < 0
      ? lastIndex >= minEdgeGap
      : lastIndex - todayIndex >= minEdgeGap);
  return { showStartLabel, showEndLabel };
}

type FlatChartDatum = {
  day: string;
  isToday: boolean;
  isFuture: boolean;
  publishedMarkers: PublishMarker[];
  [seriesKey: `s_${string}`]: number;
};

function seriesKey(deliverableId: string): `s_${string}` {
  return `s_${deliverableId}`;
}

export function CampaignClicksChart({
  days,
  trackedDeliverables,
  hiddenIds,
  selectedDeliverableId,
  scaleMax,
  locale,
}: {
  days: readonly BrandChartDay[];
  trackedDeliverables: readonly TrackedDeliverableSeries[];
  hiddenIds: ReadonlySet<string>;
  selectedDeliverableId: string | null;
  scaleMax: number;
  locale: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(DEFAULT_CHART_WIDTH);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = (width: number) => {
      const rounded = Math.round(width);
      if (rounded > 0) {
        setChartWidth((prev) => (prev === rounded ? prev : rounded));
      }
    };

    updateWidth(el.getBoundingClientRect().width);

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visibleSeries = useMemo(
    () => trackedDeliverables.filter((series) => !hiddenIds.has(series.id)),
    [trackedDeliverables, hiddenIds],
  );

  const dayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    [locale],
  );

  const formatDay = (day: string) =>
    dayFormatter.format(new Date(`${day}T00:00:00.000Z`));

  const chartConfig = useMemo<ChartConfig>(() => {
    const config: ChartConfig = {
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
        color: "color-mix(in oklch, var(--muted-foreground) 14%, transparent)",
      },
    };
    for (const series of trackedDeliverables) {
      config[seriesKey(series.id)] = {
        label: series.creatorName,
        color: series.color,
      };
    }
    return config;
  }, [trackedDeliverables]);

  const data = useMemo<FlatChartDatum[]>(
    () =>
      days.map((entry) => {
        const flat: FlatChartDatum = {
          day: entry.day,
          isToday: entry.isToday,
          isFuture: entry.isFuture,
          publishedMarkers: entry.publishedMarkers,
        };
        for (const series of visibleSeries) {
          flat[seriesKey(series.id)] = entry.isFuture
            ? 0
            : (entry.clicksByDeliverable[series.id] ?? 0);
        }
        return flat;
      }),
    [days, visibleSeries],
  );

  const dayByKey = useMemo(
    () => new Map(days.map((entry, index) => [entry.day, { entry, index }])),
    [days],
  );

  const todayIndex = useMemo(
    () => days.findIndex((entry) => entry.isToday),
    [days],
  );

  const edgeLabelVisibility = useMemo(
    () =>
      getXAxisEdgeLabelVisibility({
        dayCount: days.length,
        todayIndex,
        plotWidthPx: Math.max(
          0,
          chartWidth - Y_AXIS_WIDTH - CHART_RIGHT_MARGIN,
        ),
      }),
    [days.length, todayIndex, chartWidth],
  );

  const hasAnyVisibleMarker = useMemo(
    () =>
      days.some((entry) =>
        entry.publishedMarkers.some(
          (marker) =>
            marker.color === null || !hiddenIds.has(marker.deliverableId),
        ),
      ),
    [days, hiddenIds],
  );

  const isBeforeStart = useMemo(
    () => days.length > 0 && days.every((entry) => entry.isFuture),
    [days],
  );

  const scaleMid = scaleMax / 2;

  const renderSegment = (
    series: TrackedDeliverableSeries,
    seriesIdx: number,
    props: unknown,
  ) => {
    const key = seriesKey(series.id);
    {
      const { x, y, width, height, payload } = props as {
        x: number;
        y: number;
        width: number;
        height: number;
        payload: FlatChartDatum;
      };
      if (height <= 0 || width <= 0 || payload.isFuture) return <g />;

      const isBottom = visibleSeries
        .slice(0, seriesIdx)
        .every((prev) => (payload[seriesKey(prev.id)] ?? 0) === 0);
      const isTop = visibleSeries
        .slice(seriesIdx + 1)
        .every((next) => (payload[seriesKey(next.id)] ?? 0) === 0);

      const h = isBottom ? height : Math.max(height - SEGMENT_GAP, 1);
      const r = isTop ? Math.min(TOP_RADIUS, width / 2, h / 2) : 0;

      const d = [
        `M${x},${y + h}`,
        `V${y + r}`,
        `Q${x},${y} ${x + r},${y}`,
        `H${x + width - r}`,
        `Q${x + width},${y} ${x + width},${y + r}`,
        `V${y + h}`,
        "Z",
      ].join(" ");

      const opacity = segmentFillOpacity({
        deliverableId: series.id,
        day: payload,
        selectedDeliverableId,
      });

      return (
        <path
          d={d}
          fill={`var(--color-${key})`}
          fillOpacity={opacity}
          className="transition-[fill-opacity] duration-150"
        />
      );
    }
  };

  const renderXAxisTick = (props: {
    x?: number | string;
    y?: number | string;
    payload?: { value?: string };
  }): React.ReactElement<SVGElement> => {
    const x = Number(props.x ?? 0);
    const y = Number(props.y ?? 0);
    const day = props.payload?.value;
    const match = day ? dayByKey.get(day) : undefined;
    if (!match) return <g />;

    const { entry, index } = match;
    const lastIndex = days.length - 1;
    const isStart = index === 0;
    const isEnd = index === lastIndex;
    const isToday = entry.isToday;

    const showStartLabel = isStart && edgeLabelVisibility.showStartLabel;
    const showEndLabel = isEnd && edgeLabelVisibility.showEndLabel;

    let label: string | null = null;
    let textAnchor: "start" | "middle" | "end" = "middle";
    if (isToday) {
      label = "Today";
      textAnchor = isStart ? "start" : isEnd ? "end" : "middle";
    } else if (showStartLabel) {
      label = formatDay(entry.day);
      textAnchor = "start";
    } else if (showEndLabel) {
      label = formatDay(entry.day);
      textAnchor = "end";
    }

    const visibleMarkers = entry.publishedMarkers.filter(
      (marker) => marker.color === null || !hiddenIds.has(marker.deliverableId),
    );

    return (
      <g>
        {visibleMarkers.map((marker, markerIndex) => {
          const offset = (markerIndex - (visibleMarkers.length - 1) / 2) * 7;
          const dimmed =
            selectedDeliverableId !== null &&
            selectedDeliverableId !== marker.deliverableId;
          const cx = x + offset;
          const cy = y + 8;
          return (
            <rect
              key={marker.deliverableId}
              x={cx - 2.75}
              y={cy - 2.75}
              width={5.5}
              height={5.5}
              rx={0.5}
              transform={`rotate(45 ${cx} ${cy})`}
              fill={marker.color ?? "var(--muted-foreground)"}
              fillOpacity={dimmed ? 0.25 : 0.95}
              className="transition-[fill-opacity] duration-150"
            />
          );
        })}
        {label && (
          <text
            x={x}
            y={y + 28}
            textAnchor={textAnchor}
            className={
              isToday
                ? "fill-foreground text-micro font-medium"
                : "fill-muted-foreground text-micro font-mono tabular-nums"
            }
          >
            {label}
          </text>
        )}
      </g>
    );
  };

  return (
    <div ref={containerRef}>
      <ChartContainer
        config={chartConfig}
        role="figure"
        aria-label="Daily clicks over the campaign period"
        className="aspect-auto h-[240px] w-full rounded-md has-[.recharts-surface:focus-visible]:ring-2 has-[.recharts-surface:focus-visible]:ring-ring/50 has-[.recharts-surface:focus-visible]:ring-offset-2 has-[.recharts-surface:focus-visible]:ring-offset-background [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-(--color-cursor) [&_.recharts-yAxis_text]:font-mono [&_.recharts-yAxis_text]:text-micro [&_.recharts-yAxis_text]:tabular-nums"
      >
        <BarChart
          accessibilityLayer
          data={data}
          margin={{ top: 10, right: CHART_RIGHT_MARGIN, bottom: 4, left: 0 }}
          barCategoryGap="22%"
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
            width={Y_AXIS_WIDTH}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(value: number) => value.toLocaleString("en-US")}
          />
          <XAxis
            dataKey="day"
            interval={0}
            height={42}
            tickLine={false}
            axisLine={{
              stroke: "var(--color-baseline)",
              strokeWidth: 1,
            }}
            tick={renderXAxisTick}
          />
          <ChartTooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const datum = payload[0]?.payload as FlatChartDatum | undefined;
              if (!datum || datum.isFuture) return null;

              const rows = visibleSeries
                .map((series) => ({
                  series,
                  clicks: datum[seriesKey(series.id)] ?? 0,
                }))
                .filter((row) => row.clicks > 0);
              const total = rows.reduce((sum, row) => sum + row.clicks, 0);
              const publishedToday = datum.publishedMarkers.filter(
                (marker) =>
                  marker.color === null || !hiddenIds.has(marker.deliverableId),
              );

              return (
                <div className="grid min-w-44 gap-2 rounded-lg border border-border/60 bg-popover px-3 py-2 text-xs text-popover-foreground shadow-xl">
                  <div className="flex items-center justify-between gap-4 font-medium">
                    <span>
                      {formatDay(datum.day)}
                      {datum.isToday ? " · Today" : ""}
                    </span>
                    <span className="font-mono tabular-nums">
                      {clicksCountLabel(total)}
                    </span>
                  </div>
                  {rows.length > 0 && (
                    <div className="grid gap-1">
                      {rows.map(({ series, clicks }) => (
                        <div
                          key={series.id}
                          className="flex items-center justify-between gap-4"
                        >
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span
                              className="size-2 shrink-0 rounded-[2px]"
                              style={{ backgroundColor: series.color }}
                              aria-hidden
                            />
                            <span className="truncate">
                              {series.creatorName}
                            </span>
                            {series.channel && (
                              <PlatformLabel platform={series.channel} />
                            )}
                          </span>
                          <span className="font-mono font-medium tabular-nums text-foreground">
                            {clicks.toLocaleString("en-US")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {publishedToday.length > 0 && (
                    <div className="border-t border-border/60 pt-1.5 text-muted-foreground">
                      {publishedToday.map((marker) => (
                        <div
                          key={marker.deliverableId}
                          className="flex items-center gap-1.5"
                        >
                          <span
                            className="inline-block size-1.5 shrink-0 rotate-45"
                            style={{
                              backgroundColor:
                                marker.color ?? "var(--muted-foreground)",
                            }}
                            aria-hidden
                          />
                          <span>Published: {marker.creatorName}</span>
                          {marker.channel && (
                            <PlatformLabel platform={marker.channel} />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          />
          {visibleSeries.map((series, index) => (
            <Bar
              key={series.id}
              dataKey={seriesKey(series.id)}
              stackId="clicks"
              fill={`var(--color-${seriesKey(series.id)})`}
              shape={(props: unknown) => renderSegment(series, index, props)}
              activeBar={false}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ChartContainer>
      {hasAnyVisibleMarker && (
        <div
          className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"
          style={{ paddingLeft: Y_AXIS_WIDTH }}
        >
          <span
            className="inline-block size-1.5 rotate-45 bg-muted-foreground/80"
            aria-hidden
          />
          <span>A post went live</span>
        </div>
      )}
      {isBeforeStart && days[0] && (
        <p
          className="mt-1 text-xs text-muted-foreground"
          style={{ paddingLeft: Y_AXIS_WIDTH }}
        >
          Starts {formatDay(days[0].day)}. Daily clicks will appear here once
          the campaign begins.
        </p>
      )}
    </div>
  );
}
