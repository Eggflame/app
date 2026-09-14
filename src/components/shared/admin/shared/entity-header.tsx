import Link from "next/link";
import { isValidElement, type ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";

function factKey(item: ReactNode): string {
  if (isValidElement(item) && item.key != null) return String(item.key);
  return String(item);
}

export function EntityHeader({
  name,
  nameHref,
  status,
  fact,
  createdAt,
  titleAction,
  actions,
}: {
  name: string;
  nameHref?: string;
  status?: string;
  fact?: ReactNode | ReactNode[];
  createdAt?: string;
  titleAction?: ReactNode;
  actions?: ReactNode;
}) {
  const facts = (Array.isArray(fact) ? fact : [fact]).filter(
    (item): item is ReactNode => item != null && item !== false,
  );
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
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
          {status && (
            <span data-testid="detail-status">
              <StatusBadge status={status} />
            </span>
          )}
        </div>
        {(facts.length > 0 || createdAt) && (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            {facts.map((item, position) => (
              <span key={factKey(item)} className="flex items-center gap-2">
                {position > 0 && (
                  <span className="text-muted-foreground">·</span>
                )}
                {item}
              </span>
            ))}
            {facts.length > 0 && createdAt && (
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
