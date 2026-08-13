import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: LucideIcon;
  message: string;
  description?: string;
  action?: React.ReactNode;
  /**
   * "page" is the full-height treatment for a page or tab's sole content
   * (icon in a circle, generous padding). "panel" is the compact bordered
   * box for empty sections inside a larger layout (dashboard cards, table
   * bodies) - no icon circle, just centered muted text.
   */
  variant?: "page" | "panel";
  className?: string;
}

export function EmptyState({
  icon: Icon,
  message,
  description,
  action,
  variant = "page",
  className,
}: EmptyStateProps) {
  if (variant === "panel") {
    return (
      <div
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border py-8 text-center",
          className,
        )}
      >
        <p className="text-muted-foreground text-sm">{message}</p>
        {description && (
          <p className="text-muted-foreground/70 text-xs">{description}</p>
        )}
        {action && <div className="mt-2">{action}</div>}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-12",
        className,
      )}
    >
      {Icon && (
        <div className="flex size-12 items-center justify-center rounded-full border border-border/50 bg-muted/50">
          <Icon className="size-5 text-muted-foreground" />
        </div>
      )}
      <div className="space-y-1 text-center">
        <p className="font-medium text-muted-foreground text-sm">{message}</p>
        {description && (
          <p className="max-w-xs text-muted-foreground/70 text-xs">
            {description}
          </p>
        )}
      </div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
