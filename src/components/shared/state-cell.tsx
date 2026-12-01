import type * as React from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import type { StatusKind } from "@/components/shared/status-registry";
import { cn } from "@/lib/utils";

interface StateCellProps {
  status: string;
  kind?: StatusKind;
  children?: React.ReactNode;
  className?: string;
}

export function StateCell({
  status,
  kind,
  children,
  className,
}: StateCellProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <StatusBadge status={status} kind={kind} className="shrink-0" />
      {children ? (
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {children}
        </span>
      ) : null}
    </div>
  );
}
