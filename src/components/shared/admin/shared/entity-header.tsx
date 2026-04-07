import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface EntityHeaderProps {
  id: string;
  name: string;
  slug: string;
  type: string;
  createdAt: Date | string;
  stats?: { label: string; value: string | number }[];
}

export function EntityHeader({
  name,
  slug,
  type,
  createdAt,
  stats,
}: EntityHeaderProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3.5">
        <div
          className={cn(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border/60",
            type === "brand"
              ? "bg-orange-500/10 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"
              : "bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400",
          )}
        >
          <span className="text-base font-bold">
            {name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
            <Badge variant="outline">{type}</Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            /{slug} · {format(new Date(createdAt), "MMM d, yyyy")}
          </p>
        </div>
      </div>
      {stats && stats.length > 0 && (
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          {stats.map((stat, i) => (
            <div key={stat.label} className="flex items-center gap-1.5">
              {i > 0 && (
                <span className="text-border mr-2.5" aria-hidden>
                  ·
                </span>
              )}
              <span className="font-mono font-medium text-foreground">
                {stat.value}
              </span>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
