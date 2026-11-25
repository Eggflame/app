import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { QueueRow } from "@/components/shared/admin/dashboard/queue";
import { cn } from "@/lib/utils";

export function QueueList({ rows }: { rows: QueueRow[] }) {
  return (
    <ul className="divide-y rounded-lg border">
      {rows.map((row) => {
        const isInteractive = row.href !== null;
        const inner = (
          <div
            className={cn(
              "flex items-center gap-4 px-4 py-3 transition-colors",
              isInteractive && "group hover:bg-muted/40",
            )}
          >
            <ToneIcon icon={row.icon} tone={row.tone} />
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-sm font-medium leading-tight",
                  row.tone === "muted" && "text-muted-foreground",
                )}
              >
                {row.title}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {row.meta}
              </p>
            </div>
            {isInteractive ? (
              <ArrowRight className="size-4 shrink-0 text-muted-foreground/60 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-foreground" />
            ) : null}
          </div>
        );
        const isExternal = row.href?.startsWith("http") ?? false;
        return (
          <li key={row.key}>
            {isInteractive && row.href ? (
              isExternal ? (
                <a href={row.href} target="_blank" rel="noopener noreferrer">
                  {inner}
                </a>
              ) : (
                <Link href={row.href}>{inner}</Link>
              )
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ToneIcon({
  icon: Icon,
  tone,
}: {
  icon: LucideIcon;
  tone: "warning" | "neutral" | "muted";
}) {
  const styles =
    tone === "warning"
      ? "bg-warning-tint text-warning"
      : tone === "neutral"
        ? "bg-accent text-foreground"
        : "bg-muted text-muted-foreground";
  return (
    <div
      className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${styles}`}
    >
      <Icon className="size-4" />
    </div>
  );
}
