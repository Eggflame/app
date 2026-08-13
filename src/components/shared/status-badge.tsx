import { StatusFlip } from "@/components/shared/motion";
import { resolveStatusVisual } from "@/components/shared/status-badge-variants";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const { variant, dot } = resolveStatusVisual(status);

  return (
    <Badge variant={variant} className={cn("capitalize", className)}>
      <StatusFlip
        flipKey={status.toLowerCase()}
        className="inline-flex items-center gap-1.5"
      >
        <span className={cn("size-1.5 rounded-full", dot)} />
        {status.replace(/_/g, " ")}
      </StatusFlip>
    </Badge>
  );
}
