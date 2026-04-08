import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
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
    <div className="flex items-center gap-4">
      <div
        className={cn(
          "flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-border/60",
          "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary",
        )}
      >
        <span className="text-xl font-bold">
          {name.slice(0, 2).toUpperCase()}
        </span>
      </div>
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-3xl font-bold tracking-tight">{name}</h1>
          <Badge variant="secondary">{type}</Badge>
        </div>
        <p className="text-muted-foreground text-sm mt-0.5">
          /{slug} · {format(new Date(createdAt), "MMM d, yyyy")}
        </p>
      </div>
    </div>
  );
}
