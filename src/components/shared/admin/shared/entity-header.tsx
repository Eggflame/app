import Link from "next/link";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/shared/page-title";
import { StatusBadge } from "@/components/shared/status-badge";
import type { StatusKind } from "@/components/shared/status-registry";

export function EntityHeader({
  name,
  nameHref,
  status,
  statusKind,
  fact,
  createdAt,
  titleAction,
  actions,
}: {
  name: string;
  nameHref?: string;
  status?: string;
  statusKind?: StatusKind;
  fact?: ReactNode;
  createdAt?: string;
  titleAction?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <PageTitle className="truncate">
            {nameHref ? (
              <Link href={nameHref} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </PageTitle>
          {titleAction}
          {status && (
            <span data-testid="detail-status" className="flex">
              <StatusBadge status={status} kind={statusKind} />
            </span>
          )}
        </div>
        {(fact || createdAt) && (
          <div className="mt-1 flex items-center gap-2 text-small text-muted-foreground">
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
