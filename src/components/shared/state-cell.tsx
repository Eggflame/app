import type * as React from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";

interface StateCellProps {
  status: string;
  children?: React.ReactNode;
  className?: string;
}

export function StateCell({ status, children, className }: StateCellProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <StatusBadge status={status} className="shrink-0" />
      {children ? (
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {children}
        </span>
      ) : null}
    </div>
  );
}
