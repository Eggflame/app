import type { LucideIcon } from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: LucideIcon;
  message: string;
  description?: string;
  action?: React.ReactNode;
  /**
   * "page" is the full-height treatment for a page or tab's sole content
   * (icon media, generous padding). "panel" is the compact bordered box for
   * empty sections inside a larger layout (dashboard cards, table bodies):
   * no icon media, just a centered message in a solid-bordered box.
   */
  variant?: "page" | "panel";
  className?: string;
}

/** Thin page/panel wrapper around shadcn's `Empty` primitive. */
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
      <Empty className={cn("gap-1 border border-solid py-8", className)}>
        <p className="text-muted-foreground text-sm">{message}</p>
        {description && (
          <p className="text-muted-foreground/70 text-xs">{description}</p>
        )}
        {action && <EmptyContent>{action}</EmptyContent>}
      </Empty>
    );
  }

  return (
    <Empty className={className}>
      <EmptyHeader>
        {Icon && (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{message}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
