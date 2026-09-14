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
  description?: React.ReactNode;
  action?: React.ReactNode;
  /**
   * "page" is the full-height treatment for a page or tab's sole content
   * (icon media, generous padding). "panel" is the compact bordered box for
   * empty sections inside a larger layout (dashboard cards, table bodies):
   * a smaller icon media, title, and optional description, sized down so it
   * doesn't balloon row or card height.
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
      <Empty className={cn("gap-3 border border-solid p-6", className)}>
        <EmptyHeader className="gap-1.5">
          {Icon && (
            <EmptyMedia
              variant="icon"
              className="mb-0 size-9 [&_svg:not([class*='size-'])]:size-4"
            >
              <Icon />
            </EmptyMedia>
          )}
          <EmptyTitle className="text-sm font-medium tracking-normal">
            {message}
          </EmptyTitle>
          {description && (
            <EmptyDescription className="text-xs">
              {description}
            </EmptyDescription>
          )}
        </EmptyHeader>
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
