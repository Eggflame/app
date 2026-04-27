import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface EntityHeaderProps {
  id: string;
  name: string;
  slug: string;
  type?: string;
  createdAt: Date | string;
}

export function EntityHeader({
  name,
  slug,
  type,
  createdAt,
}: EntityHeaderProps) {
  return (
    <div className="flex items-center gap-4">
      <div
        className={cn(
          "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
          "bg-primary/10 text-primary ring-1 ring-primary/15",
          "dark:bg-primary/15 dark:ring-primary/20",
        )}
      >
        <span className="text-[15px] font-semibold tracking-tight">
          {name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
            {name}
          </h1>
          {type && (
            <Badge
              variant="secondary"
              className="shrink-0 text-[10px] uppercase tracking-[0.08em] font-medium px-1.5 py-0 h-[18px]"
            >
              {type}
            </Badge>
          )}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
          <span className="font-mono text-foreground/70">{slug}</span>
          <span className="text-border">·</span>
          <span>Created {formatDate(createdAt)}</span>
        </div>
      </div>
    </div>
  );
}
