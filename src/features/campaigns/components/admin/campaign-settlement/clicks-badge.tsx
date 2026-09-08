"use client";

import { MousePointerClick } from "lucide-react";
import { MetricChip } from "@/components/shared/metric-chip";
import type { DeliverableClicks } from "@/features/deliverables/tracked-link-clicks";
import {
  clicksCountLabel,
  deliverableClicksLabel,
} from "@/features/deliverables/tracked-link-clicks";

export function ClicksBadge({
  clicks,
}: {
  clicks: Extract<DeliverableClicks, { tracked: true }>;
}) {
  return (
    <MetricChip
      icon={MousePointerClick}
      label={clicksCountLabel(clicks.clicks)}
      tooltip={clicks.excluded > 0 ? deliverableClicksLabel(clicks) : undefined}
      active={clicks.clicks > 0}
    />
  );
}
