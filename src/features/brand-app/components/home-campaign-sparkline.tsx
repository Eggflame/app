import { dailyClicksScaleMax } from "@/features/deliverables/components/daily-clicks-scale";
import type { CampaignChartPeriod } from "../campaign-period";
import { formatUtcShortDay, type SparklineDay } from "../home";

interface HomeCampaignSparklineProps {
  days: SparklineDay[];
  period: CampaignChartPeriod | null;
  locale: string;
}

const VIEW_WIDTH = 192;
const VIEW_HEIGHT = 36;
const BAR_GAP = 1.5;
const MIN_ZERO_HEIGHT = 1.5;

export function HomeCampaignSparkline({
  days,
  period,
  locale,
}: HomeCampaignSparklineProps) {
  if (days.length === 0 || !period) return null;

  const peak = Math.max(0, ...days.map((d) => d.clicks));
  const scaleMax = dailyClicksScaleMax(peak);
  const step = VIEW_WIDTH / days.length;
  const barWidth = Math.max(1.5, step - BAR_GAP);
  const baselineY = VIEW_HEIGHT - 1;
  const plotHeight = baselineY - 2;

  return (
    <div className="w-full max-w-[210px]">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className="h-9 w-full overflow-visible"
        role="img"
        aria-label="Daily clicks across campaign period"
      >
        <line
          x1={0}
          y1={baselineY}
          x2={VIEW_WIDTH}
          y2={baselineY}
          stroke="var(--border)"
          strokeWidth={1}
        />
        {days.map((point, index) => {
          if (point.isFuture) return null;
          const x = index * step + (step - barWidth) / 2;
          if (point.clicks === 0) {
            return (
              <rect
                key={point.day}
                x={x}
                y={baselineY - MIN_ZERO_HEIGHT}
                width={barWidth}
                height={MIN_ZERO_HEIGHT}
                rx={0.5}
                fill="var(--muted-foreground)"
                opacity={0.22}
              />
            );
          }
          const height = Math.max(2.5, (point.clicks / scaleMax) * plotHeight);
          return (
            <rect
              key={point.day}
              x={x}
              y={baselineY - height}
              width={barWidth}
              height={height}
              rx={1}
              fill="var(--foreground)"
              opacity={point.isToday ? 0.5 : 0.78}
            />
          );
        })}
      </svg>
      <div className="mt-1 flex items-center justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
        <span>{formatUtcShortDay(period.start, locale)}</span>
        <span>{formatUtcShortDay(period.end, locale)}</span>
      </div>
    </div>
  );
}
