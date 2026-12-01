import {
  Archive,
  ArrowRight,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  Clock,
  Contrast,
  type LucideIcon,
  TriangleAlert,
} from "lucide-react";
import { StatusFlip } from "@/components/shared/motion";
import {
  resolveStatusVisual,
  toneVisual,
} from "@/components/shared/status-badge-variants";
import {
  findStatusDefinition,
  type StatusIcon,
  type StatusKind,
} from "@/components/shared/status-registry";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const ICONS: Record<StatusIcon, LucideIcon> = {
  dashed: CircleDashed,
  half: Contrast,
  check: CircleCheck,
  slash: CircleSlash,
  archive: Archive,
  clock: Clock,
  alert: TriangleAlert,
  arrow: ArrowRight,
};

interface StatusBadgeProps {
  status: string;
  kind?: StatusKind;
  className?: string;
}

function toSentenceCase(status: string): string {
  const words = status.replace(/_/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function StatusBadge({ status, kind, className }: StatusBadgeProps) {
  const definition = findStatusDefinition(kind, status);
  const visual = definition
    ? toneVisual(definition.tone)
    : resolveStatusVisual(status);
  const iconName = definition?.icon ?? visual.icon;
  const Icon = ICONS[iconName];

  return (
    <Badge
      variant={visual.variant}
      className={cn("pl-[7px]", className)}
      title={definition?.meaning}
    >
      <StatusFlip
        flipKey={status.toLowerCase()}
        className="inline-flex items-center gap-[5px]"
      >
        <Icon
          aria-hidden
          data-status-icon={iconName}
          strokeWidth={2.5}
          className={cn("size-3 shrink-0", visual.iconClass)}
        />
        {definition?.label ?? toSentenceCase(status)}
      </StatusFlip>
    </Badge>
  );
}
