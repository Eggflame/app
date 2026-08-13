import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function EntityHeader({
  name,
  status,
  type,
  subtitle,
  titleAction,
  actions,
  menu,
}: {
  name: string;
  status?: string;
  type?: string;
  subtitle?: ReactNode;
  titleAction?: ReactNode;
  actions?: ReactNode;
  menu?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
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
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
            {name}
          </h1>
          {titleAction}
          {status && (
            <span data-testid="detail-status">
              <StatusBadge status={status} />
            </span>
          )}
          {type && (
            <Badge
              variant="secondary"
              className="shrink-0 text-[10px] uppercase tracking-[0.08em] font-medium px-1.5 py-0 h-[18px]"
            >
              {type}
            </Badge>
          )}
        </div>
        {subtitle && (
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            {subtitle}
          </div>
        )}
      </div>
      {(actions || menu) && (
        <div className="flex items-center gap-2">
          {actions}
          {menu}
        </div>
      )}
    </div>
  );
}
