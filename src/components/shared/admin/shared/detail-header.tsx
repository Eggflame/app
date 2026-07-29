import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";

export function DetailHeader({
  name,
  status,
  subtitle,
  actions,
  titleAction,
  showAvatar = true,
}: {
  name: string;
  status?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  titleAction?: ReactNode;
  showAvatar?: boolean;
}) {
  return (
    <div className="flex items-center gap-4">
      {showAvatar && (
        <div
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-xl",
            "bg-primary/10 ring-1 ring-primary/15",
            "dark:bg-primary/15 dark:ring-primary/20",
          )}
        >
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            {name.slice(0, 2).toUpperCase()}
          </span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1
            className={cn(
              "font-semibold tracking-tight truncate leading-tight",
              showAvatar ? "text-[18px]" : "text-2xl",
            )}
          >
            {name}
          </h1>
          {titleAction}
          {status && (
            <span data-testid="detail-status">
              <StatusBadge status={status} />
            </span>
          )}
        </div>
        {subtitle && (
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            {subtitle}
          </div>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
