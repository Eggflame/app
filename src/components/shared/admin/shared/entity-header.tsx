import Link from "next/link";
import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";

export function EntityHeader({
  name,
  nameHref,
  status,
  archived = false,
  fact,
  createdAt,
  titleAction,
  actions,
}: {
  name: string;
  nameHref?: string;
  status?: string;
  archived?: boolean;
  fact?: ReactNode;
  createdAt?: string;
  titleAction?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
          <div className="flex min-w-0 max-w-full items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
              {nameHref ? (
                <Link href={nameHref} className="hover:underline">
                  {name}
                </Link>
              ) : (
                name
              )}
            </h1>
            {titleAction}
          </div>
          {(status || archived) && (
            <div className="flex items-center gap-2">
              {status && (
                <span data-testid="detail-status" className="flex">
                  <StatusBadge status={status} />
                </span>
              )}
              {archived && (
                <span data-testid="detail-archived" className="flex">
                  <Badge variant="secondary">Archived</Badge>
                </span>
              )}
            </div>
          )}
        </div>
        {(fact || createdAt) && (
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            {fact}
            {fact && createdAt && (
              <span className="text-muted-foreground">·</span>
            )}
            {createdAt && <span>Created {createdAt}</span>}
          </div>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
