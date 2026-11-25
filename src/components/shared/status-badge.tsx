import { StatusFlip } from "@/components/shared/motion";
import { resolveStatusVisual } from "@/components/shared/status-badge-variants";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: string;
  className?: string;
}

function toSentenceCase(status: string): string {
  const words = status.replace(/_/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const { variant, dot } = resolveStatusVisual(status);

  return (
    <Badge variant={variant} className={className}>
      <StatusFlip
        flipKey={status.toLowerCase()}
        className="inline-flex items-center gap-1.5"
      >
        <span className={cn("size-1.5 rounded-full", dot)} />
        {toSentenceCase(status)}
      </StatusFlip>
    </Badge>
  );
}
