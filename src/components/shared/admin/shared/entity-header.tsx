import { Calendar, Hash } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface EntityHeaderProps {
  id: string;
  name: string;
  slug: string;
  type: string;
  createdAt: Date | string;
}

export function EntityHeader({
  name,
  slug,
  type,
  createdAt,
}: EntityHeaderProps) {
  return (
    <div className="flex items-center gap-5">
      <div
        className={cn(
          "relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl",
          "bg-gradient-to-br from-primary/20 via-primary/10 to-primary/5",
          "text-primary ring-1 ring-primary/15",
          "dark:from-primary/25 dark:via-primary/15 dark:to-primary/5 dark:ring-primary/20",
        )}
      >
        <span className="text-lg font-bold tracking-tight">
          {name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight truncate">{name}</h1>
          <Badge
            variant="secondary"
            className="shrink-0 text-[11px] uppercase tracking-wider font-semibold px-2 py-0"
          >
            {type}
          </Badge>
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Hash className="h-3 w-3" />
            {slug}
          </span>
          <span className="text-border">·</span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            {formatDate(createdAt)}
          </span>
        </div>
      </div>
    </div>
  );
}
