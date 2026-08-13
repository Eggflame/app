import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";

export function EntityHeader({
  name,
  status,
  subtitle,
  titleAction,
  actions,
  menu,
}: {
  name: string;
  status?: string;
  subtitle?: ReactNode;
  titleAction?: ReactNode;
  actions?: ReactNode;
  menu?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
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
